# ClusterGauge project brief

## Checked configurations

The default launch remains the offline demo. The local GridGain Community Edition check and the Apache Ignite check use separate, disposable fixtures.

| Target | Verified locally | Still open |
| --- | --- | --- |
| GridGain CE 8.9.39 | Go thin and bundled Java client, optional REST, plus a separate TLS fixture with built-in login, INACTIVE and ACTIVE states, two seeded caches and an orders primary count of 37 | External deployments, OpenShift, multi-server authenticated clusters, other editions and versions |
| Apache Ignite 2.17.0 | Go REST adapter in Chrome with two independent clusters, each with one server | Multiple servers per cluster, TLS and login on a real deployment |

See the [v0.1.0 release](https://github.com/vasylskliarov/clustergauge/releases/tag/v0.1.0) and [launch instructions](README.md#run-the-offline-demo). GridGain CE 8.9.39 is the primary v0.1.0 target. The build toolchain is Go 1.26.12. Apache Ignite 2.17.0 is an additional REST target. The [platform matrix](docs/preview-checks.md#platform-matrix) distinguishes earlier local tests from the five native launches of the published ZIPs on GitHub Actions. The following milestones describe the original Ignite scope.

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
