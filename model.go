package main

import "time"

// Profile binds observations to both a logical cluster and its configured source.
// A failed observation can retain the last good sample without changing its state.
type Profile struct {
	ID              string     `json:"id"`
	Name            string     `json:"name"`
	Endpoint        string     `json:"endpoint"`
	ExpectedServers int        `json:"expectedServers"`
	ExpectedState   string     `json:"expectedState"`
	Environment     string     `json:"environment,omitempty"`
	Live            bool       `json:"live,omitempty"`
	Pending         bool       `json:"pending,omitempty"`
	Reachable       bool       `json:"reachable"`
	Access          string     `json:"access"` // granted, denied, unknown
	Failure         string     `json:"failure,omitempty"`
	Current         *Snapshot  `json:"current"`
	History         []Snapshot `json:"history"`
}

type Snapshot struct {
	ProfileID string    `json:"profileId"`
	Endpoint  string    `json:"endpoint"`
	Captured  time.Time `json:"captured"`
	Version   string    `json:"version"`
	State     string    `json:"state"`
	Nodes     []Node    `json:"nodes"`
	Caches    []Cache   `json:"caches"`
	Complete  bool      `json:"complete"`
	Coverage  *Coverage `json:"coverage,omitempty"`
}

type Coverage struct {
	State              string `json:"state"`
	Topology           string `json:"topology"`
	Metadata           string `json:"metadata"`
	InventoryAvailable bool   `json:"inventoryAvailable"`
}

type Node struct {
	ID   string `json:"id"`
	Role string `json:"role"`
}

type Cache struct {
	Selection string   `json:"selection,omitempty"`
	Name      string   `json:"name"`
	Schema    string   `json:"schema,omitempty"`
	Metrics   string   `json:"metrics"`
	Reads     *Reading `json:"reads,omitempty"`
	// Only previously sampled counts belong in history. Collecting metadata
	// for the current snapshot never triggers a size request.
	Entries *Reading `json:"entries,omitempty"`
}

type Reading struct {
	Value int64  `json:"value"`
	Scope string `json:"scope"`
}

type CacheSize struct {
	ProfileID    string   `json:"profileId"`
	Endpoint     string   `json:"endpoint"`
	Cache        string   `json:"cache"`
	Entries      *Reading `json:"entries"`
	SizeStatus   string   `json:"sizeStatus,omitempty"`
	MetricStatus string   `json:"metricStatus,omitempty"`
	Reads        *Reading `json:"reads,omitempty"`
}
