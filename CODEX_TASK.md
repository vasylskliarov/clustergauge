# ClusterGauge — portable Apache Ignite 2.17 diagnostics

## Additional disposable compatibility checks

| Fixture | Reproduction | Evidence |
| --- | --- | --- |
| GridGain Community Edition 8.9.39, stock modules | `sh tests/gridgain/check.sh` after pulling `gridgain/community:8.9.39-openjdk17` | Thin on container loopback, state and server ID, empty visible inventory. No HTTP listener. |
| Same CE version with two empty synthetic caches and optional HTTP | Second isolated container in the same script | Thin and REST observations checked against the bundled Java client. |
| CE 8.9.39 with TLS and built-in authentication | `sh tests/gridgain/secure.sh` | Java and Go agreed on INACTIVE and ACTIVE states, server UUID, two visible synthetic caches and 37 primary orders. Wrong password, untrusted certificate and wrong hostname rejected. |
| Apache Ignite 2.17.0 | `npm run test:ignite` after building the binary | Loopback REST and browser comparison with the Java API. |

The native thin subset is experimental. Plaintext requires numeric loopback and explicit local-test opt-in. Secure profiles use `thin+tls://` and require a verified certificate, matching hostname and credentials from a pipe. The Java reference is test-only. No trial, commercial edition, production endpoint or external cluster is part of these checks.

GridGain CE is the primary v0.1.0 target. Only the disposable Java test server activates its own fresh isolated node and seeds 37 orders and 3 products. The Go app contains no seeding or activation command. Real deployments and OpenShift remain unverified. See the [platform matrix](docs/preview-checks.md#platform-matrix) and [release review](docs/release-review.md) for exact scope, platform checks and outstanding work.

## Original Ignite requirements

Build a standalone read-only developer tool. First answer: “Is the cluster in the expected state, what changed since my last known-good snapshot, and which cache or node should I inspect next?” This is not an Ignite administration console. Do not connect to employer systems or use employer data, hosts, code or credentials. Only synthetic fixtures and explicitly authorized disposable test clusters. No publication in this assignment.

## Platform and UI
- Go backend, standard net/http, embedded TypeScript/CSS UI via go:embed, existing browser, one binary per OS/architecture without admin rights or installation where application policy permits. Windows x64 first for clean standard-user acceptance; actually run on macOS and Linux before claiming support. Loopback only, explicit manual-URL fallback and offline demo with no external dependencies.
- Connect using a user-entered URL for an already approved Ignite HTTP/HTTPS REST endpoint. Do not discover, scan, or auto-connect to other hosts/ports. Do not ask to enable an endpoint, weaken TLS, or open network access on an existing server. Prefer HTTPS with cert validation and approved authentication; HTTP only for explicitly local disposable demo/test. Keep credentials/session tokens in memory, use form submissions on the backend where supported, never expose those to browser JS, URLs, logs, or exports. No redirects that forward credentials, no arbitrary command proxy, no CORS. Validate local Host and Origin, use timeouts, bounded response sizes and concurrency.
- Overview: Ignite version, cluster state as reported, node count/topology, snapshot time, source/coverage and stale errors. Search/filter discovered caches; details distinguish typed schema, cache metrics and cluster/node scope. Cache count/entry size query only when choosing a specific cache, not per keypress or periodic cluster-wide scans. Show clearly when metrics are disabled/unavailable or discovery is incomplete.
- Signature workflow: compare two snapshots of the same endpoint/cluster selected by the user. Highlight node joins/departures, known state changes, visible cache changes, and comparable cache-size/metric deltas. Do not label limited discovery as a deleted cache. Treat counters as rates only over valid comparable samples; suppress rates for resets or changed scope. Do not sum per-node entry counts into a cluster total or count replicas as unique without proven semantics. Optionally export a deliberately redacted summary locally, opt-in; no keys/values, credentials or raw environment dumps.

## Sources and API coverage
- Target Apache Ignite 2.17.x first, do not imply compatibility with Ignite 3. Reference https://ignite.apache.org/docs/ignite2/latest/restapi . Where exposed, test version, topology (top), read-only cluster state, metadata, size and per-cache metrics (cache); use an explicit whitelist of fixed requests. Stats availability/scope depend on node/configuration; avoid claiming metadata is total inventory unless verified. Test the configured mode and the exact response shape in 2.17, and distinguish transport errors from response.successStatus and unknowns. Do not misrepresent boolean state signals as three-way state; implement the documented explicit state endpoint or show the available evidence accurately.
- Optional later, only where permitted and implemented against disposable test instances: fixed read-only SQL queries of selected fields in SYS.CACHES, SYS.CACHE_GROUPS and selected node metrics via an approved client/endpoint. Docs https://ignite.apache.org/docs/ignite2/latest/monitoring-metrics/system-views . This is not assumed part of basic REST mode. No arbitrary SQL console, key/value browsing, writes/deletes/cache clear, rebalance, changing cluster state, task execution, metrics enablement or config changes in MVP. “Operations” here means refresh, filter, compare, and (opt-in) export.
- Show API capability matrix (present / not exposed / denied / not implemented). REST access may not give per-partition distribution, WAL, baseline, detailed configuration, persistence info or rich performance metrics. Treat unsupported items as future adapters after verification, never invent coverage.

## Acceptance sequence
1. Build the local offline vertical slice: healthy six-node snapshot and a comparison showing one node disappeared, a changed cluster state and a metric reset. Add cache search and one selected cache view, screenshot and README run instructions. Same view-model for fixtures and real adapter.
2. Isolated Ignite 2.17 test: provision only disposable nodes, compare UI snapshots against official tooling, test happy path and unsupported fields, permission denied and not-enabled endpoints, HTTPS and auth, timeouts, stale snapshots, and proof no mutations/payload reads.
3. Tests: Go unit/integration/e2e, browser keyboard and 1280×720 usability, clean OS launch on verified builds, documented version/rights/scopes and exact expectations. No production claims until proven.

## Multi-cluster UX (MVP)
- Sidebar: manually added connection profiles (display name, explicit endpoint, optional environment label, expected state and expected server count/range). One profile per logical cluster. Persist non-secret settings locally; keep credentials in memory. No auto-discovery, silent failover or request forwarding between profiles.
- Start screen: one row per profile with reported state, observed vs expected server-node count, visible user-cache count and last successful refresh. Report reachability, authorization and freshness independently; explicitly flag incomplete inventory and missing data.
- Click through Overview → Nodes / Caches / Changes. Separate server and client nodes where supported. Count of visible caches is not count of entries; request the latter only for the selected cache. Human-readable findings such as “reachable, 5 of 6 expected server nodes visible.”
- Keep readings and snapshots strictly isolated per profile and endpoint. Default comparison is current vs earlier snapshot from that same cluster. No cross-cluster normalization or arbitrary database operations.
- Start with two synthetic profiles so users can see both healthy and degraded clusters. Verify stale replies cannot overwrite a different profile after switching, offline and denied do not display as inactive, and the entire flow is usable by mouse and keyboard.
- Public positioning: “ClusterGauge: portable diagnostics for Apache Ignite 2.x.” First tested target is 2.17.x. Use Apache Ignite only as a compatibility description, not in the product name; no affiliation implied.
