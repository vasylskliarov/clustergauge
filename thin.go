package main

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"sort"
	"strings"
	"time"
	"unicode/utf16"
	"unicode/utf8"
)

// Experimental CE adapter. One connection to the configured socket,
// no address discovery, affinity routing, retries or protocol downgrade.
type thinConn struct {
	net.Conn
	id uint64
}

var (
	le         = binary.LittleEndian
	badFrame   = errors.New("unsupported thin response")
	thinDenied = errors.New("thin access denied")
)

const (
	thinState    = 5000
	thinNodes    = 5100
	thinNames    = 1050
	thinSize     = 1020
	thinFeatures = 1<<2 | 1<<4 // 8.9.39 CLUSTER_API and CLUSTER_GROUPS
)

func (c *thinConn) frame(data []byte) ([]byte, error) {
	buf := le.AppendUint32(nil, uint32(len(data)))
	if _, err := c.Write(append(buf, data...)); err != nil {
		return nil, err
	}
	if _, err := io.ReadFull(c, buf); err != nil {
		return nil, err
	}
	n := le.Uint32(buf)
	if n == 0 || n > maxBody {
		return nil, badFrame
	}
	result := make([]byte, n)
	_, err := io.ReadFull(c, result)
	return result, err
}

func isThin(endpoint string) bool {
	return strings.HasPrefix(endpoint, "thin://") || strings.HasPrefix(endpoint, "thin+tls://")
}

func (src *igniteSource) connectThin(ctx context.Context) (*thinConn, error) {
	endpoint := src.profile.Endpoint
	u, err := url.Parse(endpoint)
	if err != nil || !isThin(endpoint) || !validEndpoint(endpoint, true) {
		return nil, badFrame
	}
	dial := net.Dialer{Timeout: 3 * time.Second}
	var conn net.Conn
	if u.Scheme == "thin+tls" {
		if src.auth.User == "" || src.auth.Password == "" {
			return nil, thinDenied
		}
		config := src.tlsConfig.Clone()
		config.ServerName = u.Hostname()
		secure := tls.Dialer{NetDialer: &dial, Config: config}
		conn, err = secure.DialContext(ctx, "tcp", u.Host)
	} else {
		if src.auth != (login{}) {
			return nil, thinDenied
		}
		conn, err = dial.DialContext(ctx, "tcp", u.Host)
	}
	if err != nil {
		return nil, err
	}
	c := &thinConn{Conn: conn}
	deadline := time.Now().Add(5 * time.Second)
	if d, ok := ctx.Deadline(); ok && d.Before(deadline) {
		deadline = d
	}
	if err = c.SetDeadline(deadline); err != nil {
		c.Close()
		return nil, err
	}
	// Version 1.7.0, thin client, one byte of feature bits. No user attributes.
	hello := []byte{1, 1, 0, 7, 0, 0, 0, 2, 12, 1, 0, 0, 0, thinFeatures}
	// Credentials are appended only after TLS verified the peer's chain and name.
	if u.Scheme == "thin+tls" {
		for _, v := range []string{src.auth.User, src.auth.Password} {
			hello = le.AppendUint32(append(hello, 9), uint32(len(v)))
			hello = append(hello, v...)
		}
	}
	b, err := c.frame(hello)
	if err != nil {
		c.Close()
		return nil, err
	}
	if len(b) >= 16 && b[0] == 0 && b[7] == 9 && uint64(le.Uint32(b[8:]))+16 == uint64(len(b)) {
		switch le.Uint32(b[len(b)-4:]) {
		case 1012, 2000:
			c.Close()
			return nil, thinDenied
		}
	}
	if len(b) < 7 || b[0] != 1 || b[1] != 12 || le.Uint32(b[2:]) < 1 ||
		le.Uint32(b[2:]) > uint32(len(b)-6) || b[6]&thinFeatures != thinFeatures {
		c.Close()
		return nil, badFrame
	}
	return c, nil
}

func (c *thinConn) read(op uint16, arg []byte) ([]byte, error) {
	switch op {
	case thinState, thinNames:
		if len(arg) != 0 {
			return nil, badFrame
		}
	case thinNodes:
		if len(arg) != 15 {
			return nil, badFrame
		}
	case thinSize:
		if len(arg) != 10 {
			return nil, badFrame
		}
	default:
		return nil, badFrame
	}
	c.id++
	body := le.AppendUint64(le.AppendUint16(nil, op), c.id)
	resp, err := c.frame(append(body, arg...))
	if err != nil {
		return nil, err
	}
	if len(resp) < 10 || le.Uint64(resp) != c.id {
		return nil, badFrame
	}
	flags := le.Uint16(resp[8:])
	resp = resp[10:]
	if flags&2 != 0 { // topology version attached
		if len(resp) < 12 {
			return nil, badFrame
		}
		resp = resp[12:]
	}
	if flags&1 != 0 {
		if len(resp) >= 4 && le.Uint32(resp) == 1012 {
			return nil, thinDenied
		}
		return nil, badFrame
	}
	if flags & ^uint16(2) != 0 {
		return nil, badFrame
	}
	return resp, nil
}

func (c *thinConn) nodes(role string) ([]Node, uint64, error) {
	// Request IDs only, with one explicit server/client projection.
	arg := make([]byte, 15)
	arg[8] = 1
	arg[12] = 2
	if role == "server" {
		arg[14] = 1
	}
	b, err := c.read(thinNodes, arg)
	if err != nil {
		return nil, 0, err
	}
	if len(b) < 13 || b[0] != 1 || uint64(le.Uint32(b[9:]))*16 != uint64(len(b)-13) {
		return nil, 0, badFrame
	}
	version := le.Uint64(b[1:])
	out := []Node{}
	for b = b[13:]; len(b) > 0; b = b[16:] {
		hi, lo := le.Uint64(b), le.Uint64(b[8:])
		id := fmt.Sprintf("%08x-%04x-%04x-%04x-%012x", hi>>32, (hi>>16)&65535, hi&65535, lo>>48, lo&0xffffffffffff)
		out = append(out, Node{id, role})
	}
	return out, version, nil
}

func decodeNames(b []byte) ([]string, error) {
	if len(b) < 4 {
		return nil, badFrame
	}
	count := le.Uint32(b)
	b = b[4:]
	var names []string
	for i := uint32(0); i < count; i++ {
		if len(b) < 5 || b[0] != 9 {
			return nil, badFrame
		}
		n := le.Uint32(b[1:])
		b = b[5:]
		if n == 0 || n > uint32(len(b)) || !utf8.Valid(b[:n]) || bytes.IndexByte(b[:n], 0) >= 0 {
			return nil, badFrame
		}
		names = append(names, string(b[:n]))
		b = b[n:]
	}
	if len(b) != 0 {
		return nil, badFrame
	}
	sort.Strings(names)
	return names, nil
}

func thinFailure(err error) string {
	var n net.Error
	var cert *tls.CertificateVerificationError
	switch {
	case err == nil:
		return present
	case errors.Is(err, thinDenied):
		return denied
	case errors.As(err, &cert):
		return tlsError
	case errors.As(err, &n) && n.Timeout():
		return timeout
	default:
		return "Unavailable"
	}
}

func (src *igniteSource) observeThin(ctx context.Context, p Profile) Profile {
	c, err := src.connectThin(ctx)
	if err != nil {
		p.Failure = "Thin connection · " + thinFailure(err)
		p.Reachable = errors.Is(err, badFrame) || errors.Is(err, thinDenied)
		if errors.Is(err, thinDenied) {
			p.Access = "denied"
		}
		return p
	}
	defer c.Close()
	p.Reachable = true
	s := &Snapshot{ProfileID: p.ID, Endpoint: p.Endpoint, State: "UNKNOWN", Version: "Not exposed", Nodes: []Node{}, Caches: []Cache{},
		Coverage: &Coverage{Metadata: absent}}
	b, err := c.read(thinState, nil)
	s.Coverage.State = thinFailure(err)
	if err == nil {
		if len(b) == 1 && b[0] < 3 {
			s.State = []string{"INACTIVE", "ACTIVE", "ACTIVE_READ_ONLY"}[b[0]]
		} else {
			s.Coverage.State = invalid
		}
	}
	servers, sv, se := c.nodes("server")
	clients, cv, ce := c.nodes("client")
	switch {
	case se != nil:
		s.Coverage.Topology = thinFailure(se)
	case ce != nil:
		s.Coverage.Topology = thinFailure(ce)
	case sv != cv || len(servers) == 0:
		s.Coverage.Topology = "Inconsistent topology"
	default:
		s.Nodes = append(servers, clients...)
		s.Coverage.Topology = present
	}
	b, err = c.read(thinNames, nil)
	s.Captured = time.Now().UTC()
	if err == nil {
		if names, parseErr := decodeNames(b); parseErr == nil {
			s.Coverage.InventoryAvailable = true
			for i, name := range names {
				s.Caches = append(s.Caches, Cache{Name: name, Selection: selection(s, i), Metrics: "not exposed"})
			}
		}
	}
	if s.Coverage.State == denied && s.Coverage.Topology == denied {
		p.Access = "denied"
		p.Failure = "State and topology access denied"
		return p
	}
	p.Access = "granted"
	p.Current = s
	src.last = s
	return p
}

func (src *igniteSource) thinCount(ctx context.Context, result CacheSize) CacheSize {
	result.MetricStatus = absent
	conn, err := src.connectThin(ctx)
	if err != nil {
		result.SizeStatus = thinFailure(err)
		return result
	}
	defer conn.Close()
	var hash uint32
	for _, ch := range utf16.Encode([]rune(result.Cache)) {
		hash = hash*31 + uint32(ch)
	}
	// Java cache ID, no flags, one peek mode (PRIMARY).
	arg := append(le.AppendUint32(nil, hash), 0, 1, 0, 0, 0, 2)
	b, err := conn.read(thinSize, arg)
	result.SizeStatus = thinFailure(err)
	if err == nil {
		if len(b) == 8 && le.Uint64(b) < 1<<53 {
			result.Entries = &Reading{int64(le.Uint64(b)), "Cluster · primary entries"}
		} else {
			result.SizeStatus = invalid
		}
	}
	return result
}
