package main

import (
	"context"
	"crypto/rand"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestApprovedProfilesOnly(t *testing.T) {
	for _, bad := range []string{
		"http://remote.invalid:8080/ignite", "https://host.invalid:443/other",
		"https://host.invalid:443/ignite?anything", "https://host.invalid:443/ignite#x",
		"https://user@host.invalid:443/ignite", "http://localhost:8080/ignite",
		"http://127.0.0.1:0/ignite", "https://host.invalid/ignite",
	} {
		if validEndpoint(bad, true) {
			t.Error("unexpected URL accepted")
		}
	}
	if validEndpoint("http://127.0.0.1:8080/ignite", false) {
		t.Error("HTTP without opt-in")
	}
	c := settings{ID: "one", Name: "Test", Endpoint: "http://127.0.0.1:8080/ignite", LocalTest: true, ExpectedState: "ACTIVE", ExpectedServers: 1}
	if _, err := sources([]settings{c, c}, nil); err == nil {
		t.Error("duplicate profile IDs")
	}
	if _, err := sources([]settings{c}, map[string]login{"one": {}}); err == nil {
		t.Error("login over HTTP")
	}
	var conf []settings
	if decodeSettings(strings.NewReader(`[{"unexpected":"field"}]`), &conf) == nil {
		t.Error("unexpected setting")
	}
	if decodeSettings(strings.NewReader("[] []"), &conf) == nil {
		t.Error("trailing input")
	}
}

func transient(t *testing.T) string {
	t.Helper()
	data := make([]byte, 24)
	if _, err := rand.Read(data); err != nil {
		t.Fatal(err)
	}
	return hex.EncodeToString(data)
}

func TestHTTPSReadOnlyFlow(t *testing.T) {
	auth := login{User: transient(t), Password: transient(t)}
	session := transient(t)
	var calls atomic.Int32
	want := []string{"version", "state", "top", "metadata", "size", "cache"}
	remote := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.URL.RequestURI() != "/ignite" || r.TLS == nil || r.ParseForm() != nil {
			t.Error("expected form POST over HTTPS at exact path")
		}
		if r.PostForm.Get("ignite.login") != auth.User || r.PostForm.Get("ignite.password") != auth.Password {
			t.Error("missing credentials")
		}
		cmd := r.PostForm.Get("cmd")
		idx := int(calls.Add(1)) - 1
		if idx >= len(want) || cmd != want[idx] {
			t.Error("unexpected command")
			return
		}
		for key := range r.PostForm {
			switch key {
			case "cmd", "ignite.login", "ignite.password":
			case "attr", "mtr", "caches":
				if cmd != "top" {
					t.Error("unexpected topology parameters")
				}
			case "cacheName":
				if (cmd != "size" && cmd != "cache") || r.PostForm.Get(key) != "a/b & c" {
					t.Error("wrong cache")
				}
			default:
				t.Error("unexpected form field")
			}
		}
		res := map[string]string{
			"version": `"2.17.0"`, "state": `"ACTIVE_READ_ONLY"`,
			"top": `[{"nodeId":"s","attributes":{"org.apache.ignite.cache.client":false,"ignored":"` + session + `"},"caches":[{"name":"a/b & c"}]},
					{"nodeId":"c","attributes":{"org.apache.ignite.cache.client":true},"tcpAddresses":["unused.invalid"]}]`,
			"metadata": `[{"cacheName":"a/b & c","types":["Order"]}]`,
			"size":     "73", "cache": `{"reads":5}`,
		}[cmd]
		fmt.Fprintf(w, `{"successStatus":0,"sessionToken":%q,"response":%s}`, session, res)
	}))
	remote.Config.ErrorLog = log.New(io.Discard, "", 0)
	remote.StartTLS()
	defer remote.Close()
	settings := []settings{{ID: "test", Name: "Test", Endpoint: remote.URL + "/ignite", ExpectedState: "ACTIVE", ExpectedServers: 1}}
	live, err := sources(settings, map[string]login{"test": auth})
	if err != nil {
		t.Fatal(err)
	}
	src := live[0]
	if p := src.observe(context.Background()); p.Reachable || p.Current != nil || !strings.Contains(p.Failure, tlsError) {
		t.Fatal("untrusted certificate was not rejected")
	}
	roots := x509.NewCertPool()
	roots.AddCert(remote.Certificate())
	src.client.Transport.(*http.Transport).TLSClientConfig.RootCAs = roots
	h := dashboard(local, demoSource{}, src)
	call := func(path string, code int) []byte {
		t.Helper()
		req := httptest.NewRequest("GET", path, nil)
		req.Host = local
		req.Header.Set("X-ClusterGauge", "read")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != code {
			t.Fatalf("expected status %d got %d", code, rec.Code)
		}
		for _, s := range []string{auth.User, auth.Password, session, "unused.invalid", "sessionToken", "tcpAddresses", "attributes"} {
			if strings.Contains(rec.Body.String(), s) {
				t.Fatal("unexpected data disclosed")
			}
		}
		return rec.Body.Bytes()
	}
	const path = "/api/profiles/test/"
	call("/api/fleet", 200)
	call(path+"caches/orders", 404)
	call(path+"other", 404)
	call("/api/profiles/missing/snapshot", 404)
	if request(h, "GET", path+"snapshot", local, "").Code != 403 || calls.Load() != 0 {
		t.Fatal("unexpected connection")
	}
	var p Profile
	if json.Unmarshal(call(path+"snapshot", 200), &p) != nil || p.Current == nil {
		t.Fatal("missing reading")
	}
	s := p.Current
	if s.State != "ACTIVE_READ_ONLY" || len(s.Nodes) != 2 || s.Nodes[0].Role != "server" || s.Nodes[1].Role != "client" ||
		s.Complete || len(s.Caches) != 1 || s.Caches[0].Schema != "Order" || calls.Load() != 4 {
		t.Fatal("bad observation")
	}
	call(path+"caches/other", 404)
	var size CacheSize
	if json.Unmarshal(call(path+"caches/"+s.Caches[0].Selection, 200), &size) != nil ||
		size.Entries == nil || size.Entries.Value != 73 || size.Reads == nil || size.Reads.Value != 5 || calls.Load() != 6 {
		t.Fatal("selected size or metric missing")
	}
}

func TestFailureEvidence(t *testing.T) {
	for _, tc := range []struct {
		name           string
		code           int
		body, expected string
		reachable      bool
	}{
		{"denied", 403, "", denied, true},
		{"unauthorized", 401, "", denied, true},
		{"not exposed", 404, "", absent, true},
		{"authorization", 200, `{"successStatus":2}`, denied, true},
		{"security", 200, `{"successStatus":3}`, denied, true},
		{"ignite error", 200, `{"successStatus":1,"error":"private"}`, "Ignite request failed", true},
		{"no status", 200, `{"response":true}`, invalid, true},
		{"null", 200, `{"successStatus":0,"response":null}`, invalid, true},
		{"wrong version", 200, `{"successStatus":0,"response":"3.0.0"}`, "Unsupported version", true},
		{"limit", 200, strings.Repeat("x", maxBody+1), "too large", true},
		{"redirect", 307, "", "HTTP 307", true},
		{"timeout", 200, "", timeout, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var calls atomic.Int32
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls.Add(1)
				if tc.name == "timeout" {
					time.Sleep(100 * time.Millisecond)
				}
				if tc.code == 307 {
					w.Header().Set("Location", "/other")
				}
				w.WriteHeader(tc.code)
				io.WriteString(w, tc.body)
			}))
			defer srv.Close()
			src := newIgnite(Profile{Endpoint: srv.URL + "/ignite", Access: "unknown"}, login{})
			if tc.name == "timeout" {
				src.client.Timeout = 20 * time.Millisecond
			}
			p := src.observe(context.Background())
			if p.Current != nil || !strings.Contains(p.Failure, tc.expected) || p.Reachable != tc.reachable ||
				(p.Access == "denied") != (tc.expected == denied) || calls.Load() > 1 || strings.Contains(p.Failure, "private") {
				t.Fatalf("unexpected status: %s / %s", p.Access, p.Failure)
			}
		})
	}
}

func TestIncompleteObservations(t *testing.T) {
	for _, state := range []string{`"INACTIVE"`, "true"} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			resp := map[string]string{"version": `"2.17.0"`, "state": state, "top": `[{"nodeId":"a"}]`}[r.FormValue("cmd")]
			if resp == "" {
				w.WriteHeader(403)
				return
			}
			fmt.Fprintf(w, `{"successStatus":0,"response":%s}`, resp)
		}))
		src := newIgnite(Profile{Endpoint: srv.URL + "/ignite"}, login{})
		p := src.observe(context.Background())
		s := p.Current
		if s == nil || s.Nodes[0].Role != "unknown" || s.Coverage.Metadata != denied || s.Coverage.InventoryAvailable {
			t.Fatal("invented data")
		}
		if (state == "true" && s.State != "UNKNOWN") || (state != "true" && s.State != "INACTIVE") {
			t.Fatal("incorrect state")
		}
		srv.Close()
		if p = src.observe(context.Background()); p.Reachable || p.Current != nil || !strings.Contains(p.Failure, offline) {
			t.Fatal("expected offline")
		}
	}
}
