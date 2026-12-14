package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	present  = "Present"
	denied   = "Denied"
	absent   = "Not exposed"
	invalid  = "Invalid response"
	timeout  = "Timed out"
	offline  = "Offline"
	tlsError = "TLS validation failed"
	maxBody  = 2 << 20
)

type igniteSource struct {
	profile   Profile // immutable definition, no credentials
	auth      login
	tlsConfig *tls.Config
	client    *http.Client
	mu        sync.Mutex
	last      *Snapshot
}

func newIgnite(p Profile, auth login) *igniteSource {
	config := &tls.Config{MinVersion: tls.VersionTLS12}
	return &igniteSource{profile: p, auth: auth, tlsConfig: config, client: &http.Client{
		Transport: &http.Transport{
			Proxy: nil, MaxConnsPerHost: 2, IdleConnTimeout: 30 * time.Second,
			MaxResponseHeaderBytes: 32 << 10,
			TLSClientConfig:        config,
		},
		Timeout:       3 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

// Only these six forms can leave the process. Never include query parameters,
// follow returned addresses or propagate remote errors/session data to the UI.
func (src *igniteSource) read(ctx context.Context, command, cache string, dest any) string {
	form := url.Values{"cmd": {command}}
	switch command {
	case "version", "state", "metadata":
	case "top":
		form.Set("attr", "true")
		form.Set("mtr", "false")
		form.Set("caches", "true")
	case "size", "cache":
		if cache == "" {
			return invalid
		}
		form.Set("cacheName", cache)
	default:
		return invalid
	}
	if src.auth.User != "" {
		form.Set("ignite.login", src.auth.User)
		form.Set("ignite.password", src.auth.Password)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, src.profile.Endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return invalid
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := src.client.Do(req)
	if err != nil {
		var cert *tls.CertificateVerificationError
		var netErr net.Error
		switch {
		case errors.As(err, &cert):
			return tlsError
		case errors.As(err, &netErr) && netErr.Timeout():
			return timeout
		default:
			return offline
		}
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case 401, 403:
		return denied
	case 404, 405, 501:
		return absent
	case 200:
	default:
		return "HTTP " + strconv.Itoa(res.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, maxBody+1))
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) {
			return timeout
		}
		return invalid
	}
	if len(body) > maxBody {
		return "Response too large"
	}
	var envelope struct {
		Status   *int            `json:"successStatus"`
		Response json.RawMessage `json:"response"`
	}
	if json.Unmarshal(body, &envelope) != nil || envelope.Status == nil {
		return invalid
	}
	switch *envelope.Status {
	case 2, 3:
		return denied
	case 0:
	default:
		return "Ignite request failed"
	}
	if string(envelope.Response) == "null" || json.Unmarshal(envelope.Response, dest) != nil {
		return invalid
	}
	return present
}

// Drop all topology attributes except the explicit 2.17 client-mode flag.
type topologyNode struct {
	ID         string `json:"nodeId"`
	Attributes struct {
		Client *bool `json:"org.apache.ignite.cache.client"`
	} `json:"attributes"`
	Caches []struct {
		Name string `json:"name"`
	} `json:"caches"`
}
type metadata struct {
	Name  string   `json:"cacheName"`
	Types []string `json:"types"`
}

var supported = regexp.MustCompile(`^2\.17\.[0-9]+$`)

func selection(s *Snapshot, index int) string {
	return strconv.FormatInt(s.Captured.UnixNano(), 10) + "-" + strconv.Itoa(index)
}

func (src *igniteSource) observe(ctx context.Context) Profile {
	src.mu.Lock()
	defer src.mu.Unlock()
	src.last = nil
	p := src.profile
	p.Pending = false
	if isThin(p.Endpoint) {
		return src.observeThin(ctx, p)
	}
	s := &Snapshot{ProfileID: p.ID, Endpoint: p.Endpoint, State: "UNKNOWN",
		Nodes: []Node{}, Caches: []Cache{}, Coverage: &Coverage{}}
	result := src.read(ctx, "version", "", &s.Version)
	p.Reachable = result != offline && result != timeout && result != tlsError
	if result != present {
		if result == denied {
			p.Access = "denied"
		}
		p.Failure = "Version check · " + result
		return p
	}
	p.Access = "granted"
	if !supported.MatchString(s.Version) && s.Version != "8.9.39" {
		p.Failure = "Unsupported version. Expected Ignite 2.17.x or GridGain 8.9.39."
		return p
	}
	var state string
	cov := s.Coverage
	cov.State = src.read(ctx, "state", "", &state)
	if cov.State == present {
		if knownState(state) {
			s.State = state
		} else {
			cov.State = invalid
		}
	}
	var nodes []topologyNode
	cov.Topology = src.read(ctx, "top", "", &nodes)
	caches := map[string]string{}
	if cov.Topology == present {
		seen := map[string]bool{}
		for _, n := range nodes {
			if n.ID == "" || seen[n.ID] || len(n.ID) > 128 {
				cov.Topology = invalid
				break
			}
			seen[n.ID] = true
		}
		if len(nodes) == 0 {
			cov.Topology = invalid
		}
	}
	if cov.Topology == present {
		for _, n := range nodes {
			role := "unknown"
			if client := n.Attributes.Client; client != nil {
				if *client {
					role = "client"
				} else {
					role = "server"
				}
			}
			s.Nodes = append(s.Nodes, Node{n.ID, role})
			if n.Caches != nil && role == "server" {
				cov.InventoryAvailable = true
			}
			for _, c := range n.Caches {
				if c.Name != "" {
					caches[c.Name] = ""
				}
			}
		}
	}
	var meta []metadata
	cov.Metadata = src.read(ctx, "metadata", "", &meta)
	if cov.Metadata == present {
		cov.InventoryAvailable = true
		for _, m := range meta {
			if m.Name != "" {
				caches[m.Name] = strings.Join(m.Types, ", ")
			}
		}
	}
	if cov.State == denied && cov.Topology == denied {
		p.Access = "denied"
		p.Failure = "State and topology access denied"
		return p
	}
	s.Captured = time.Now().UTC()
	names := make([]string, 0, len(caches))
	for name := range caches {
		names = append(names, name)
	}
	sort.Strings(names)
	for i, name := range names {
		// Use a snapshot-local reference, never the remote cache name in a URL.
		s.Caches = append(s.Caches, Cache{Name: name, Schema: caches[name], Metrics: "on request",
			Selection: selection(s, i)})
	}
	p.Current = s
	src.last = s
	return p
}

func (src *igniteSource) inspect(ctx context.Context, selection string) (CacheSize, bool) {
	src.mu.Lock()
	defer src.mu.Unlock()
	if src.last == nil || selection == "" {
		return CacheSize{}, false
	}
	for _, c := range src.last.Caches {
		if c.Selection != selection {
			continue
		}
		size := CacheSize{ProfileID: src.profile.ID, Endpoint: src.profile.Endpoint, Cache: c.Name}
		if isThin(src.profile.Endpoint) {
			return src.thinCount(ctx, size), true
		}
		var n int64
		size.SizeStatus = src.read(ctx, "size", c.Name, &n)
		if size.SizeStatus == present {
			if n >= 0 && n <= 1<<53-1 {
				size.Entries = &Reading{n, "Cluster · primary entries"}
			} else {
				size.SizeStatus = invalid
			}
		}
		var counters struct {
			Reads *int64 `json:"reads"`
		}
		size.MetricStatus = src.read(ctx, "cache", c.Name, &counters)
		if size.MetricStatus == present {
			if counters.Reads == nil || *counters.Reads < 0 {
				size.MetricStatus = invalid
			} else {
				size.Reads = &Reading{*counters.Reads, "Local node · identity unknown"}
				if *counters.Reads == 0 {
					size.MetricStatus = "Zero reported · may be disabled"
				}
			}
		}
		return size, true
	}
	return CacheSize{}, false
}
