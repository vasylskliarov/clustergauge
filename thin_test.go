package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net"
	"os"
	"testing"
	"time"
)

func TestThinTLSProfile(t *testing.T) {
	c := settings{ID: "private", Name: "Test", Endpoint: "thin+tls://reader.example.invalid:10800", ExpectedState: "ACTIVE", ExpectedServers: 1}
	loginData := login{User: transient(t), Password: transient(t)}
	accounts := map[string]login{c.ID: loginData}
	if _, err := sources([]settings{c}, nil); err == nil {
		t.Fatal("missing login should fail before network access")
	}
	src, err := sources([]settings{c}, accounts)
	if err != nil {
		t.Fatal(err)
	}
	profile, err := json.Marshal(src[0].profile)
	if err != nil || bytes.Contains(profile, []byte(loginData.User)) || bytes.Contains(profile, []byte(loginData.Password)) {
		t.Fatal("unexpected profile data")
	}
	c.LocalTest = true
	for _, endpoint := range []string{
		"thin+tls://reader.example.invalid", "thin+tls://reader.example.invalid:10800/other",
		"thin+tls://reader.example.invalid:10800?mode=x", "thin+tls://user@reader.example.invalid:10800",
		"thin://127.0.0.1:10800", "thin://reader.example.invalid:10800",
	} {
		c.Endpoint = endpoint
		if _, err := sources([]settings{c}, accounts); err == nil {
			t.Fatal("accepted invalid endpoint or plaintext login")
		}
	}
}

func TestThinTLSNoDowngrade(t *testing.T) {
	ln, err := net.ListenTCP("tcp4", &net.TCPAddr{IP: net.IPv4(127, 0, 0, 1)})
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	auth := login{User: transient(t), Password: transient(t)}
	src := newIgnite(Profile{Endpoint: "thin+tls://" + ln.Addr().String()}, auth)
	done := make(chan Profile, 1)
	go func() { done <- src.observe(context.Background()) }()
	ln.SetDeadline(time.Now().Add(3 * time.Second))
	conn, err := ln.Accept()
	if err != nil {
		t.Fatal(err)
	}
	conn.SetDeadline(time.Now().Add(time.Second))
	buf := make([]byte, 8192)
	n, err := conn.Read(buf)
	if err != nil || n < 5 || buf[0] != 22 || bytes.Contains(buf[:n], []byte(auth.User)) || bytes.Contains(buf[:n], []byte(auth.Password)) {
		t.Fatal("expected only TLS handshake data")
	}
	conn.Close()
	select {
	case result := <-done:
		if result.Current != nil || result.Failure == "" {
			t.Fatal("failed TLS handshake was accepted")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("unexpected retry")
	}
	ln.SetDeadline(time.Now().Add(100 * time.Millisecond))
	if retry, err := ln.Accept(); err == nil {
		retry.Close()
		t.Fatal("TLS failure triggered a second connection")
	}
}

func TestThinLocalOnly(t *testing.T) {
	for _, raw := range []string{"thin://other.invalid:10800", "thin://127.0.0.1", "thin://127.0.0.1:10800/path", "thin://127.0.0.1:10800?x"} {
		if validEndpoint(raw, true) {
			t.Fatal("accepted non-fixture endpoint")
		}
	}
	if validEndpoint("thin://127.0.0.1:10800", false) {
		t.Fatal("missing opt-in")
	}
	for _, b := range [][]byte{nil, {1, 0, 0, 0}, {1, 0, 0, 0, 9, 255, 255, 255, 255}, {0, 0, 0, 0, 1}} {
		if _, err := decodeNames(b); err == nil {
			t.Fatal("accepted malformed names")
		}
	}
}

// Only the isolated docker test sets this marker. It takes no external address.
func TestDisposableCE(t *testing.T) {
	if os.Getenv("CLUSTERGAUGE_CE_FIXTURE") != "8.9.39" {
		t.Skip("requires the disposable Community Edition fixture")
	}
	conf := settings{ID: "ce", Name: "CE", Endpoint: "thin://127.0.0.1:10800", ExpectedState: "ACTIVE", ExpectedServers: 1, LocalTest: true}
	src, err := sources([]settings{conf}, nil)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	p := src[0].observe(ctx)
	s := p.Current
	if s == nil {
		t.Fatal(p.Failure)
	}
	if s.State != "ACTIVE" || len(s.Nodes) != 1 || s.Nodes[0].Role != "server" || !s.Coverage.InventoryAvailable {
		t.Fatalf("state=%s nodes=%v coverage=%+v", s.State, s.Nodes, *s.Coverage)
	}
	if s.Nodes[0].ID != os.Getenv("CLUSTERGAUGE_REFERENCE_NODE") {
		t.Fatal("node differs from Java")
	}
	t.Logf("Go thin: state=%s node=%s visible=%d", s.State, s.Nodes[0].ID, len(s.Caches))
	if os.Getenv("CLUSTERGAUGE_CE_CACHES") != "yes" {
		if len(s.Caches) != 0 {
			t.Fatal("expected empty default inventory")
		}
		return
	}
	if len(s.Caches) != 2 || s.Caches[0].Name != "orders" || s.Caches[1].Name != "products" {
		t.Fatal("expected two configured caches")
	}
	count, ok := src[0].inspect(ctx, s.Caches[0].Selection)
	if !ok || count.Entries == nil || count.Entries.Value != 0 {
		t.Fatal("unexpected primary count", count.SizeStatus)
	}
}

func TestDisposableCERest(t *testing.T) {
	if os.Getenv("CLUSTERGAUGE_CE_FIXTURE") != "8.9.39" || os.Getenv("CLUSTERGAUGE_CE_CACHES") != "yes" {
		t.Skip("requires CE optional REST fixture")
	}
	src := newIgnite(Profile{ID: "rest", Endpoint: "http://127.0.0.1:8080/ignite"}, login{})
	ctx := context.Background()
	p := src.observe(ctx)
	s := p.Current
	if s == nil {
		t.Fatal(p.Failure)
	}
	if s.Version != "8.9.39" || s.State != "ACTIVE" || len(s.Nodes) != 1 ||
		s.Nodes[0].Role != "server" || s.Nodes[0].ID != os.Getenv("CLUSTERGAUGE_REFERENCE_NODE") ||
		s.Coverage.Metadata != present || len(s.Caches) != 2 ||
		s.Caches[0].Name != "orders" || s.Caches[1].Name != "products" || s.Complete {
		t.Fatalf("unexpected observation: %s %s %v %+v", s.Version, s.State, s.Nodes, s.Coverage)
	}
	size, ok := src.inspect(ctx, s.Caches[0].Selection)
	if !ok || size.Entries == nil || size.Entries.Value != 0 || size.Reads == nil {
		t.Fatal("expected empty orders and a reads sample")
	}
	t.Logf("Go REST: version=%s state=%s node=%s visible=%d primary=%d reads=%d", s.Version, s.State, s.Nodes[0].ID, len(s.Caches), size.Entries.Value, size.Reads.Value)
}
