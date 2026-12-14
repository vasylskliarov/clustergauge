package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestDemoSnapshots(t *testing.T) {
	start := time.Date(2026, 1, 6, 0, 10, 0, 0, time.UTC)
	demo := demoSource{start}
	fleet := demo.fleet(start)
	if len(fleet) != 2 {
		t.Fatalf("got %d profiles", len(fleet))
	}
	for _, p := range fleet {
		if !p.Reachable || p.Access != "granted" || len(p.History) != 2 {
			t.Fatalf("invalid profile: %s", p.ID)
		}
		for _, s := range append(p.History, *p.Current) {
			if s.ProfileID != p.ID || s.Endpoint != p.Endpoint {
				t.Fatal("reading from another source")
			}
		}
		base := p.History[1]
		if base.State != "ACTIVE" || len(base.Nodes) != 7 || base.Nodes[5].Role != "server" || base.Nodes[6].Role != "client" {
			t.Fatal("expected six servers and a separate client")
		}
		if !base.Captured.Before(p.Current.Captured) || !p.Current.Captured.Equal(start) {
			t.Fatal("incorrect sample times")
		}
		for _, cache := range p.Current.Caches {
			if cache.Entries != nil {
				t.Fatal("current cache inventory included an unrequested count")
			}
		}
	}
	east, west := fleet[0].Current, fleet[1].Current
	if len(east.Nodes) != 7 || len(east.Caches) != 12 || !east.Complete || east.State != "ACTIVE" {
		t.Fatal("east should meet expectations")
	}
	if len(west.Nodes) != 6 || len(west.Caches) != 8 || west.Complete || west.State != "ACTIVE_READ_ONLY" {
		t.Fatal("unexpected west topology, state or coverage")
	}
	if west.Caches[0].Reads.Value >= fleet[1].History[1].Caches[0].Reads.Value {
		t.Fatal("missing reads reset")
	}
	west.Caches[0].Reads.Value = -1
	updated := demo.fleet(start.Add(time.Minute))[1]
	if updated.Current.Caches[0].Reads.Value < 0 || !updated.Current.Captured.After(start) ||
		!updated.History[1].Captured.Equal(fleet[1].History[1].Captured) {
		t.Fatal("refresh must isolate readings and preserve historical times")
	}
}

const local = "127.0.0.1:12345"

func request(handler http.Handler, method, path, host, origin string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, nil)
	req.Host = host
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	return res
}

func TestEmbeddedDashboard(t *testing.T) {
	handler := dashboard(local, demoSource{time.Now()})
	for _, path := range []string{"/", "/app.js", "/model.js", "/mark.svg", "/style.css", "/api/fleet"} {
		res := request(handler, "GET", path, local, "http://"+local)
		if res.Code != 200 || res.Body.Len() == 0 || res.Body.Len() > 128*1024 {
			t.Errorf("failed to serve %s: %d, %d bytes", path, res.Code, res.Body.Len())
		}
		if res.Header().Get("Access-Control-Allow-Origin") != "" || !strings.Contains(res.Header().Get("Content-Security-Policy"), "default-src 'self'") {
			t.Errorf("unexpected origin policy for %s", path)
		}
	}
}

func TestSelectedCacheIsolation(t *testing.T) {
	handler := dashboard(local, demoSource{time.Now()})
	for _, test := range []struct {
		id, cache, endpoint string
		want                int64
	}{
		{"west", "orders", "demo://boreal-west", 12430},
		{"east", "orders", "demo://atlas-east", 24860},
		{"west", "sessions", "demo://boreal-west", -1},
	} {
		res := request(handler, "GET", "/api/profiles/"+test.id+"/caches/"+test.cache, local, "")
		var got CacheSize
		if err := json.Unmarshal(res.Body.Bytes(), &got); err != nil {
			t.Fatal(err)
		}
		if got.ProfileID != test.id || got.Endpoint != test.endpoint || got.Cache != test.cache {
			t.Fatal("incorrect source for selected cache")
		}
		if test.want < 0 {
			if got.Entries != nil {
				t.Fatal("unavailable count should be null")
			}
		} else if got.Entries == nil || got.Entries.Value != test.want {
			t.Errorf("unexpected count for %s", test.id)
		}
	}
}

func TestReadOnlyRoutes(t *testing.T) {
	handler := dashboard(local, demoSource{time.Now()})
	for _, test := range []struct {
		method, path, host, origin string
		status                     int
	}{
		{"GET", "/", "unexpected.invalid", "", 403},
		{"GET", "/api/fleet", local, "null", 403},
		{"GET", "/api/fleet", local, "http://127.0.0.1:12346", 403},
		{"POST", "/api/fleet", local, "", 405},
		{"DELETE", "/api/profiles/east/caches/orders", local, "", 405},
		{"GET", "/api/fleet?cmd=test", local, "", 404},
		{"GET", "/api/profiles/west/caches/pricing", local, "", 404},
		{"GET", "/api/profiles/west/caches/audit_log", local, "", 404},
		{"GET", "/api/profiles/other/caches/orders", local, "", 404},
		{"GET", "/api/profiles/east/caches/orders/keys", local, "", 404},
		{"GET", "/src/app.ts", local, "", 404},
	} {
		if got := request(handler, test.method, test.path, test.host, test.origin).Code; got != test.status {
			t.Errorf("%s %s got %d, want %d", test.method, test.path, got, test.status)
		}
	}
}
