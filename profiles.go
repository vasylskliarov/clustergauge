package main

import (
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
)

// Settings are deliberately separate from observations and authentication.
// The browser can request only a named, preconfigured profile.
type settings struct {
	ID              string `json:"id"`
	Name            string `json:"name"`
	Environment     string `json:"environment"`
	Endpoint        string `json:"endpoint"`
	ExpectedServers int    `json:"expectedServers"`
	ExpectedState   string `json:"expectedState"`
	LocalTest       bool   `json:"localTest"`
}

type login struct {
	User     string `json:"user"`
	Password string `json:"password"`
}

var (
	validID     = regexp.MustCompile(`^[a-z][a-z0-9-]{0,39}$`)
	hostName    = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9.-]*$`)
	badSettings = errors.New("invalid profile settings or authentication input")
)

func knownState(s string) bool {
	return s == "ACTIVE" || s == "ACTIVE_READ_ONLY" || s == "INACTIVE"
}

func validEndpoint(raw string, local bool) bool {
	u, err := url.Parse(raw)
	if err != nil || len(raw) > 512 || u.User != nil || u.Hostname() == "" || strings.Contains(u.Host, "%") {
		return false
	}
	port, err := strconv.Atoi(u.Port())
	if err != nil || port < 1 || port > 65535 {
		return false
	}
	ip := net.ParseIP(u.Hostname())
	if u.Scheme == "thin" {
		return local && ip != nil && ip.IsLoopback() && raw == "thin://"+u.Host
	}
	if u.Scheme == "thin+tls" {
		return (ip != nil || hostName.MatchString(u.Hostname())) && raw == "thin+tls://"+u.Host
	}
	if u.Path != "/ignite" || raw != u.Scheme+"://"+u.Host+"/ignite" {
		return false
	}
	if u.Scheme == "http" {
		return local && ip != nil && ip.IsLoopback()
	}
	return u.Scheme == "https" && (ip != nil || hostName.MatchString(u.Hostname()))
}

func decodeSettings(r io.Reader, dest any) error {
	const max = 64 << 10
	b, err := io.ReadAll(io.LimitReader(r, max+1))
	if err != nil || len(b) > max {
		return badSettings
	}
	d := json.NewDecoder(strings.NewReader(string(b)))
	d.DisallowUnknownFields()
	if d.Decode(dest) != nil || d.Decode(new(any)) != io.EOF {
		return badSettings
	}
	return nil
}

func readProfiles(path string, auth bool) ([]*igniteSource, error) {
	if path == "" && !auth {
		return nil, nil
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, badSettings
	}
	defer f.Close()
	var conf []settings
	if decodeSettings(f, &conf) != nil || len(conf) < 1 || len(conf) > 12 {
		return nil, badSettings
	}
	var logins map[string]login
	if auth {
		info, err := os.Stdin.Stat()
		if err != nil || info.Mode()&os.ModeNamedPipe == 0 || decodeSettings(os.Stdin, &logins) != nil || len(logins) == 0 {
			return nil, badSettings
		}
	}
	return sources(conf, logins)
}

func sources(conf []settings, logins map[string]login) ([]*igniteSource, error) {
	var out []*igniteSource
	seen := make(map[string]bool)
	for _, c := range conf {
		if !validID.MatchString(c.ID) || c.ID == "fleet" || seen[c.ID] ||
			strings.TrimSpace(c.Name) == "" || len(c.Name) > 80 || len(c.Environment) > 40 ||
			!knownState(c.ExpectedState) || c.ExpectedServers < 1 || c.ExpectedServers > 10000 ||
			!validEndpoint(c.Endpoint, c.LocalTest) {
			return nil, badSettings
		}
		seen[c.ID] = true
		l, ok := logins[c.ID]
		secureThin := strings.HasPrefix(c.Endpoint, "thin+tls://")
		if secureThin && !ok {
			return nil, badSettings
		}
		if ok && ((!secureThin && !strings.HasPrefix(c.Endpoint, "https://")) || l.User == "" || l.Password == "") {
			return nil, badSettings
		}
		p := Profile{ID: c.ID, Name: c.Name, Environment: c.Environment, Endpoint: c.Endpoint,
			ExpectedServers: c.ExpectedServers, ExpectedState: c.ExpectedState, Access: "unknown",
			Pending: true, Live: true, History: []Snapshot{}}
		out = append(out, newIgnite(p, l))
	}
	for id := range logins {
		if !seen[id] {
			return nil, badSettings
		}
	}
	return out, nil
}
