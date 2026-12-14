package main

import (
	"fmt"
	"time"
)

// The demo source is immutable. Refreshing re-observes the same synthetic
// conditions. The two historical snapshots stay fixed throughout a run.
type demoSource struct {
	start time.Time
}

func (d demoSource) fleet(now time.Time) []Profile {
	profiles := []Profile{
		{ID: "east", Name: "Atlas East", Endpoint: "demo://atlas-east"},
		{ID: "west", Name: "Boreal West", Endpoint: "demo://boreal-west"},
	}
	for i := range profiles {
		p := &profiles[i]
		p.ExpectedServers, p.ExpectedState = 6, "ACTIVE"
		p.Reachable, p.Access = true, "granted"
		current := sample(*p, now, 2)
		p.Current = &current
		p.History = []Snapshot{
			sample(*p, d.start.Add(-60*time.Minute), 0),
			sample(*p, d.start.Add(-30*time.Minute), 1),
		}
	}
	return profiles
}

func sample(p Profile, at time.Time, phase int) Snapshot {
	s := Snapshot{ProfileID: p.ID, Endpoint: p.Endpoint, Captured: at.UTC(),
		Version: "2.17.0", State: "ACTIVE", Complete: true}
	servers := 6
	if phase == 0 {
		servers = 5
	}
	if p.ID == "west" && phase == 2 {
		servers, s.State, s.Complete = 5, "ACTIVE_READ_ONLY", false
	}
	for i := 1; i <= servers; i++ {
		s.Nodes = append(s.Nodes, Node{fmt.Sprintf("%s-%02d", p.ID, i), "server"})
	}
	s.Nodes = append(s.Nodes, Node{p.ID + "-client-01", "client"})

	reads := []int64{31000, 42800, 58940}
	if p.ID == "west" {
		reads[2] = 120
	}
	s.Caches = []Cache{
		{Name: "orders", Schema: "Order", Metrics: "available",
			Reads: &Reading{reads[phase], p.ID + "-01"}},
		{Name: "customers", Schema: "Customer", Metrics: "disabled"},
		{Name: "inventory", Schema: "StockItem", Metrics: "available",
			Reads: &Reading{[]int64{8700, 10300, 13900}[phase], p.ID + "-02"}},
		{Name: "order_history", Schema: "OrderEvent", Metrics: "unavailable"},
		{Name: "payments", Schema: "Payment", Metrics: "disabled"},
		{Name: "products", Schema: "Product", Metrics: "unavailable"},
		{Name: "sessions", Metrics: "disabled"},
	}
	if phase != 2 {
		s.Caches[0].Entries = &Reading{[]int64{15200, 18000}[phase], "Cluster · primary entries"}
	}
	if phase != 0 {
		s.Caches = append(s.Caches, Cache{Name: "shipments", Schema: "Shipment", Metrics: "disabled"})
	}
	if s.Complete {
		s.Caches = append(s.Caches, Cache{Name: "audit_log", Metrics: "unavailable"})
	}
	if p.ID == "east" {
		s.Caches = append(s.Caches, Cache{Name: "pricing", Schema: "Price", Metrics: "disabled"},
			Cache{Name: "regions", Metrics: "disabled"}, Cache{Name: "events", Metrics: "unavailable"})
	}
	return s
}

// Only one explicitly selected, visible cache can be inspected per request.
func (d demoSource) size(id, name string) (CacheSize, bool) {
	for _, p := range d.fleet(d.start) {
		if p.ID != id {
			continue
		}
		for _, c := range p.Current.Caches {
			if c.Name != name {
				continue
			}
			result := CacheSize{ProfileID: id, Endpoint: p.Endpoint, Cache: name}
			counts := map[string]int64{
				"orders": 24860, "customers": 7290, "inventory": 10804, "order_history": 42600,
				"payments": 5061, "products": 2301, "shipments": 610, "audit_log": 8307,
				"pricing": 622, "regions": 18, "events": 740,
			}
			if n, available := counts[name]; available {
				if id == "west" {
					n /= 2
				}
				result.Entries = &Reading{n, "Cluster · primary entries"}
			}
			return result, true
		}
	}
	return CacheSize{}, false
}
