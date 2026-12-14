package main

import (
	"bufio"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/binary"
	"fmt"
	"io"
	"math/big"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

// The test is deliberately opt-in. Its private key and the initial account
// exist only for the life of an isolated JVM and this test process.
func TestSecureCE(t *testing.T) {
	if os.Getenv("CLUSTERGAUGE_CE_TLS") != "8.9.39" {
		t.Skip("requires isolated CE TLS fixture")
	}
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{Subject: pkix.Name{CommonName: "localhost"}, SerialNumber: big.NewInt(1), NotBefore: time.Now().Add(-time.Minute), NotAfter: time.Now().Add(time.Hour), DNSNames: []string{"localhost"}, KeyUsage: x509.KeyUsageDigitalSignature | x509.KeyUsageKeyEncipherment, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	priv, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "java", "-Xms128m", "-Xmx512m", "-XX:ActiveProcessorCount=2",
		"-DIGNITE_UPDATE_NOTIFIER=false", "-Djava.net.preferIPv4Stack=true",
		"--add-opens=java.base/java.nio=ALL-UNNAMED", "--add-opens=java.base/sun.nio.ch=ALL-UNNAMED",
		"--add-opens=java.base/java.util=ALL-UNNAMED", "--add-opens=java.base/java.lang=ALL-UNNAMED",
		"--add-opens=java.base/java.io=ALL-UNNAMED", "--add-opens=java.base/java.lang.invoke=ALL-UNNAMED",
		"--add-opens=java.base/java.math=ALL-UNNAMED", "--add-opens=java.base/java.util.concurrent=ALL-UNNAMED",
		"-cp", "libs/*:/work", "SecureNode")
	in, err := cmd.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	cmd.Stderr = os.Stderr
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() {
		in.Close()
		if err := cmd.Wait(); err != nil {
			t.Errorf("fixture process: %v", err)
		}
	}()
	fmt.Fprintln(in, base64.StdEncoding.EncodeToString(der))
	fmt.Fprintln(in, base64.StdEncoding.EncodeToString(priv))
	reader := bufio.NewReader(out)
	readReference := func() []string {
		t.Helper()
		for {
			line, err := reader.ReadString('\n')
			if err != nil {
				t.Fatal("no fixture reference")
			}
			if strings.HasPrefix(line, "CE_REFERENCE ") {
				return strings.Fields(line)
			}
		}
	}
	initial := readReference()
	if len(initial) != 3 || initial[1] != "INACTIVE" {
		t.Fatal("expected one fresh inactive server")
	}
	fmt.Fprintln(in, "LOGIN")
	var n uint16
	if binary.Read(reader, binary.BigEndian, &n) != nil || n == 0 {
		t.Fatal("fixture account unavailable")
	}
	account := make([]byte, n)
	if _, err := io.ReadFull(reader, account); err != nil {
		t.Fatal(err)
	}
	trust := x509.NewCertPool()
	cert, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	trust.AddCert(cert)
	newSource := func(host string, trusted, correctLogin bool) *igniteSource {
		t.Helper()
		credentials := login{User: string(account), Password: string(account)}
		if !correctLogin {
			credentials.Password = transient(t)
		}
		conf := settings{ID: "secure", Name: "Secured CE", Endpoint: "thin+tls://" + host + ":10800",
			ExpectedServers: 1, ExpectedState: "ACTIVE"}
		list, err := sources([]settings{conf}, map[string]login{conf.ID: credentials})
		if err != nil {
			t.Fatal(err)
		}
		src := list[0]
		if trusted {
			src.tlsConfig.RootCAs = trust
		}
		return src
	}
	src := newSource("localhost", true, true)
	observe := func(ref []string) *Snapshot {
		t.Helper()
		p := src.observe(ctx)
		s := p.Current
		if s == nil || s.State != ref[1] || len(s.Nodes) != 1 ||
			s.Nodes[0].ID != ref[2] || s.Nodes[0].Role != "server" ||
			!p.Reachable || p.Access != "granted" || p.Failure != "" ||
			s.Coverage.State != present || s.Coverage.Topology != present {
			t.Fatal("authenticated reference mismatch", p.Failure)
		}
		t.Log("Go and Java thin TLS matched server UUID and state", s.State)
		return s
	}
	observe(initial)
	fmt.Fprintln(in, "START_FIXTURE")
	active := readReference()
	if len(active) != 5 || active[1] != "ACTIVE" || active[2] != initial[2] ||
		active[3] != "orders,products" || active[4] != "37" {
		t.Fatal("unexpected active Java fixture")
	}
	for _, tc := range []struct {
		host    string
		trusted bool
	}{
		{"localhost", false},
		{"127.0.0.1", true},
	} {
		p := newSource(tc.host, tc.trusted, true).observe(ctx)
		if p.Current != nil || !strings.Contains(p.Failure, tlsError) || p.Access != "unknown" {
			t.Fatal("expected TLS validation failure")
		}
		t.Logf("TLS rejected host=%s trusted=%t", tc.host, tc.trusted)
	}
	rejected := newSource("localhost", true, false).observe(ctx)
	if !rejected.Reachable || rejected.Current != nil || rejected.Access != "denied" ||
		rejected.Failure != "Thin connection · "+denied {
		t.Fatal("wrong password must yield reachable, denied and no snapshot", rejected.Failure)
	}
	t.Log("incorrect password rejected, no snapshot")
	s := observe(active)
	if !s.Coverage.InventoryAvailable || len(s.Caches) != 2 ||
		s.Caches[0].Name+","+s.Caches[1].Name != active[3] ||
		s.Caches[0].Entries != nil || s.Caches[1].Entries != nil {
		t.Fatal("unexpected inventory or automatic size sample")
	}
	count, ok := src.inspect(ctx, s.Caches[0].Selection)
	if !ok || count.Cache != "orders" || count.Entries == nil || count.SizeStatus != present ||
		fmt.Sprint(count.Entries.Value) != active[4] || count.Entries.Scope != "Cluster · primary entries" {
		t.Fatal("selected primary count differs from Java", count.SizeStatus)
	}
	fmt.Fprintln(in, "FINISH")
	if strings.Join(readReference(), " ") != strings.Join(active, " ") {
		t.Fatal("fixture changed during observation")
	}
	t.Log("Java before and after matched Go inventory and selected orders primary count", count.Entries.Value)
}
