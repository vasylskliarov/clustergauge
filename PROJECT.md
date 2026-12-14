# ClusterGauge project brief

## User and goal

An engineer on an approved workstation should be able to answer three questions quickly: Which configured cluster is not in the expected state? Which node or cache should I inspect? What changed since my last good snapshot?

## First experience

1. Launch the OS-specific binary. It opens the dashboard on loopback.
2. Open Demo, or add an approved Apache Ignite 2.17.x REST URL by hand.
3. The fleet view shows each profile separately: reachability, reported state, observed/expected server nodes, visible caches and freshness. Access denied, offline, inactive and stale are different states.
4. Open a profile and drill into Nodes, Caches or Changes. Show entry count on request for one cache, separately from the number of visible caches. Save and compare snapshots from the same profile and endpoint only.

## Milestones

| Stage | Deliverable | Exit criterion |
| --- | --- | --- |
| 1 | Offline visual prototype | Two synthetic clusters; one differs from expectations. Switch cluster, search caches, inspect one cache and compare snapshots by mouse and keyboard. |
| 2 | Read-only REST adapter | Test against disposable Ignite 2.17.x only; compare results with official tools and label unavailable or incomplete data. |
| 3 | Release readiness | Clean-machine launch checks on Windows, macOS, Linux; test suite, CI, installation guide for non-Go users, screenshots and a demo walkthrough. Document what was not tested. |

No administration, arbitrary SQL, cache keys or values, cluster auto-discovery, telemetry, always-on service, employer systems or employer data. Exports, if implemented, are local, opt-in and redacted. The repository is public under [Apache License 2.0](LICENSE). Review any code or artifacts before publishing them.

The backend is Go and serves an embedded frontend in the existing browser; new runtime dependencies and desktop wrappers need a concrete justification. System views and richer adapters are later work, not initial release promises.
