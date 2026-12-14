# ClusterGauge

**v0.1.0 release candidate** · [Release notes](docs/v0.1.0.md) · [Platform checks](docs/preview-checks.md)

**Portable, read-only diagnostics for GridGain Community Edition and Apache Ignite.** Check which cluster differs from its expected state, inspect a cache and compare two snapshots from the same source.

The offline demo shows two synthetic clusters. Atlas East has all six expected servers. Boreal West has five, reports `ACTIVE_READ_ONLY` and has a reset reads counter on `west-01`. Local integration checks cover GridGain CE 8.9.39 and Apache Ignite 2.17.0.

Created by [**Vasyl Skliarov**](https://github.com/vasylskliarov) · [LinkedIn](https://www.linkedin.com/in/skliarov/) · [X](https://x.com/VasylSkliarov) · [Dev email](mailto:skliarov.dev@gmail.com)

[Watch the 19-second demo](marketing/walkthrough.webm) · [Tested platforms](#local-verification) · [Get help](SUPPORT.md)

## Run the offline demo

**From a v0.1.0 ZIP** (unsigned local candidate)

1. Choose the archive for your OS and processor, such as `clustergauge-v0.1.0-darwin-arm64.zip`. Apple Silicon uses `darwin-arm64`. Most Windows PCs use `windows-amd64`. Compare the ZIP's SHA-256 with the matching line in `SHA256SUMS` and extract all files.
2. Launch `ClusterGauge.exe` on Windows or run `./ClusterGauge` in the extracted folder on macOS or Linux. The app requires no installer, Go, Java or Node.js. Follow your workstation's application policy.
3. The browser opens the offline dashboard. If needed, copy the complete local URL printed in the terminal. Keep that terminal open. Press Ctrl+C to stop.

Apple Silicon and Linux ARM64 have local launch evidence. Windows x64, Intel Mac and Linux x64 are build targets awaiting execution. If your OS blocks the unsigned app, follow your application policy and stop.

To verify a ZIP before opening it, use a trusted copy of `SHA256SUMS`. In the archive folder run `shasum -a 256 name.zip` on macOS, `sha256sum name.zip` on Linux or `Get-FileHash .\name.zip -Algorithm SHA256` in Windows PowerShell. Replace `name.zip` with the actual filename. Compare the complete hash with the line for that file. Stop if it differs.

**From source**, install [Go 1.26.12](https://go.dev/dl/). Open Terminal or PowerShell in the folder containing `go.mod` and run

```sh
go run .
```

ClusterGauge opens your default browser. If it does not open, copy the printed `http://127.0.0.1:<port>/` address. Use `go run . -open=false` for manual launch. Press Ctrl+C in the terminal to stop the demo.

For a standalone executable on macOS, build once with `go build -o bin/clustergauge .` and run `./bin/clustergauge`. The Go binary embeds the compiled interface, icons and styles. The demo runs offline without Node.js, an Ignite installation or a network connection.

![Fleet overview with six of six Atlas East servers and five of six Boreal West servers](marketing/fleet.png)

## Walk through an incident

1. Open **Atlas East → Nodes** and count six servers and one client. Switch to **Boreal West** in the sidebar. The overview shows the reported and expected states separately.
2. Open **Caches**, press `/` and type `order`. Search filters visible names locally. Select **orders → Load entry count**. The [cache details](marketing/cache.png) show 12,430 primary entries across the cluster and 120 reads on one node. Boreal West's eight visible caches are a separate measurement.
3. Close the dialog with **Esc** and open **Changes**. Compare **Last healthy** with **Current**. Server `west-06` left, the reported state changed and the `orders` reads counter fell from 42,800 to 120. The reset suppresses the rate. The sampled entry count fell by 5,570. Discovery is partial, so the missing `audit_log` row only tells us that the cache is no longer visible.
4. Choose **Earlier** and **Last healthy** to see a node join and a newly visible cache. Use **Tab** to move between controls and **Enter** to open a view. With a snapshot selector focused, type the first letter of an option to select it.

![Comparison of Boreal West snapshots including the departed node, reset and sampled entry counts](marketing/changes.png)

## What the demo records

- Each profile has two historical fixtures. **Refresh** observes the same simulated conditions with a new timestamp. All times are UTC. A sample becomes stale after five minutes or a failed refresh.
- **Save snapshot** keeps a copy in the current tab, up to 12 per profile. Refresh to compare with that copy. Reloading or closing the page clears saved copies. Only snapshots with matching profile and endpoint can be compared.
- Each cache reports its available schema and metrics. **Load entry count** requests a single selected cache. Counts are comparable when both snapshots contain samples with the same scope. A missing count is unavailable, never assumed to be zero.
- The dashboard binds only to IPv4 loopback on a system-assigned port. It has no host discovery, write commands, SQL console, key or value browser, telemetry or exports.

## Choose a transport

| Test target | Setting | Coverage |
| --- | --- | --- |
| GridGain CE 8.9.39, stock modules | Experimental `thin://` for local disposable nodes | State, server and client IDs, visible cache names and a selected primary count. No version, schema or metrics. Plaintext is loopback-only. |
| GridGain CE 8.9.39, TLS and built-in authentication | Experimental `thin+tls://` | Same read-only operations. Verified login, INACTIVE and ACTIVE states, one server UUID, two visible caches and 37 selected primary entries in a networkless container. |
| GridGain CE 8.9.39 with existing HTTP module | REST | Version, explicit state, topology, visible caches, available types, selected size and node-local reads. |
| Apache Ignite 2.17.x with existing HTTP module | REST | Same REST operations. Tested version 2.17.0. |

The stock [Community Edition image](https://hub.docker.com/r/gridgain/community/tags) accepted the [Java thin client](https://www.gridgain.com/docs/gridgain8/latest/developers-guide/thin-clients/java-thin-client) on 10800 in our isolated check. There was no HTTP listener on 8080. The Go binary implements a small subset of the binary protocol directly. It never follows node addresses or retries other ports. It requires the cluster API and cluster groups feature bits. A successful handshake does not establish a product version or edition.

### Limits of this preview

The adapters are experimental. Results cover the local test configurations below. No remote network, OpenShift, production certificate authority, mutual TLS, least-privilege account or multi-server deployment was verified. The application restricts what it requests. The operator controls the actual account privileges. Thin does not return cache metrics or schemas in this implementation. Live coverage is partial.

## Check approved endpoints

Live mode requires an explicitly selected settings file. For REST, use only endpoints where it is already available. Save the following structure in `profiles.local.json` and replace the reserved address with the exact approved URL, including the port and `/ignite` path.

```json
[
  {
    "id": "lab",
    "name": "Integration lab",
    "environment": "Test",
    "endpoint": "https://cluster.example.invalid:8443/ignite",
    "expectedServers": 6,
    "expectedState": "ACTIVE"
  }
]
```

For a pre-approved CE connector that already uses [TLS](https://www.gridgain.com/docs/gridgain8/latest/administrators-guide/security/ssl-tls) and [built-in Ignite authentication](https://www.gridgain.com/docs/gridgain8/latest/administrators-guide/security/authentication), set `"endpoint": "thin+tls://cluster.example.invalid:10800"` with the approved hostname and port. Supply its login through `-auth-stdin`. TLS 1.2 or newer, a trusted chain and a matching DNS name or IP address are required. The client uses the system trust roots. It does not retry plaintext or switch addresses after a TLS failure. Client certificates and enterprise authentication providers are outside this preview.

To try a pre-approved disposable local CE thin connector, use its exact numeric loopback URL, for example `"endpoint": "thin://127.0.0.1:10800"`, with `"localTest": true` and the correct expected server count. Plain thin connections are restricted to loopback. No credentials are accepted for them.

Run `./bin/clustergauge -profiles profiles.local.json` or `go run . -profiles profiles.local.json`. The initial page lists up to 12 profiles without contacting a cluster. **Refresh** on a profile queries that endpoint. **Refresh** on the fleet screen checks all listed endpoints. Use separate, stable IDs for independent clusters. Edit the local file and restart to change profiles.

- TLS certificate and hostname verification are mandatory for HTTPS. Redirects and proxies are disabled. HTTP requires both a numeric loopback address and `"localTest": true` for a disposable test instance. Authentication over HTTP is rejected.
- For secure thin or HTTPS login, `-auth-stdin` reads one JSON object from a pipe supplied by a trusted credential provider. Its keys are profile IDs. Each value has `user` and `password` strings. End the input with EOF. Keep secrets out of files, URLs and command arguments. The backend sends login data only to the matching profile over verified TLS, using the binary handshake for thin or form fields for HTTPS. Returned session tokens are discarded.
- The adapter for [GridGain REST](https://www.gridgain.com/docs/gridgain8/latest/developers-guide/restapi) and [Ignite REST](https://ignite.apache.org/docs/ignite2/latest/restapi) reads `version`, `state`, `top` and `metadata`. It retains node IDs and client flags, visible cache names and type names. Inventory is marked partial. The browser never receives raw node attributes. Boolean state signals and missing role flags remain unknown.
- **Load size and metrics** sends `size` and `cache` only for the selected visible cache. The size is a primary entry count. Node-local reads lack a confirmed node identity, so the adapter suppresses rates. Zero reads may mean statistics are disabled. No per-node counts are summed.
- Use **Save snapshot**, then **Refresh** and open **Changes**. Load the same cache before saving and after refreshing to compare sizes. Saved observations remain in the current tab until page reload. Keep one dashboard tab active per live session. A newer observation invalidates older cache selections.

## Development and checks

The TypeScript sources are in `src/`. Compiled JavaScript is kept in `web/` so a Go build works offline. To edit the frontend or run the browser checks, use Node.js 20 or later, npm and an installed Google Chrome. Install the two development dependencies once with `npm ci --ignore-scripts`. Rebuild the Go binary after changing embedded files.

```sh
npm run build
go test -v ./...
go vet ./...
npm test
go build -o bin/clustergauge .
npm run test:browser
npm run test:marketing
```

The browser test launches the local binary with `-open=false`, uses a temporary Chrome profile at 1280×720 and stops the server when done. Run `npm run test:browser -- --screenshots` to refresh the three screenshots.

On macOS or Linux with JDK 21 and Maven, `npm run test:ignite` starts two isolated loopback-only Ignite 2.17.0 clusters, compares the dashboard with the Java API and shuts them down. Maven retrieves test dependencies from Maven Central into `bin/ignite/` on the first run. The test accepts no external endpoint.

For the CE test, use a local Docker daemon and Go. The two containers run sequentially with networking disabled. Each client runs inside its test container on loopback. The first container uses stock modules. The second starts with two empty caches and the optional HTTP module. The script checks the edition, compares the bundled Java client with Go and removes its own containers. It does not require a trial or license key.

```sh
docker pull gridgain/community:8.9.39-openjdk17
sh tests/gridgain/check.sh
sh tests/gridgain/secure.sh
```

The separate secure fixture uses the built-in CE authentication provider, an in-memory test certificate and an ephemeral persistent data region on tmpfs. The embedded Java fixture first reports INACTIVE, then activates only its own isolated node. Its test-only Java process seeds 37 synthetic orders and 3 products. Java and Go compare the server UUID, state, visible names and the primary count of 37 for `orders`. The app never reads the records. A wrong password must return a denial. An untrusted chain and a mismatched host must both fail before login. ClusterGauge has no activation command.

### Verify the v0.1.0 candidate

Use exactly Go 1.26.12. Run `python3 scripts/package.py` to build five archives, `PROVENANCE.json` and `SHA256SUMS` in `dist/v0.1.0/`. Standalone executables are in `dist/`. Run `./ClusterGauge -version` from the extracted folder to confirm the version. The provenance file records build inputs, tool versions and binary hashes. Reproduce the archives with the same Go, Python and zlib versions. On macOS run `(cd dist/v0.1.0 && shasum -a 256 -c SHA256SUMS)`. On Linux use `sha256sum -c SHA256SUMS` in that directory. These checksums verify file integrity and are not a digital signature. Run `sh scripts/smoke-linux.sh` to test the native Linux ZIP in the local CE image without starting Java. Run `python3 scripts/smoke-archive.py` with the entire set present to verify all checksums and launch the matching ZIP on the current computer.

The [CI workflow](.github/workflows/checks.yml) builds on Linux, checks repeatability and passes a single candidate set to the five native jobs. Each job checks the manifest digest from the build job, all file hashes, the native executable and its version, then opens the local HTTP dashboard without rebuilding. A future CI run will keep this artifact for seven days. The [previous PR run](https://github.com/vasylskliarov/clustergauge/actions/runs/49245265976) launched five independently built preview ZIPs but failed its Ignite check. This candidate awaits a fresh hosted run with the corrected fixture lifecycle. Docker checks run separately.

### Preview the website

Run `npm run preview:marketing` with Node.js 20 or later and open the address it prints. The static [site](marketing/) contains a synthetic cluster diagram, screenshots and an optional video. The URL in its metadata is reserved for a future deployment. See [contributing](CONTRIBUTING.md) to refresh the assets.

## Local verification

See the [preview check record](docs/preview-checks.md) for exact commands, fixture coverage and outstanding checks.

| Target | Evidence |
| --- | --- |
| macOS arm64, Chrome at 1280×720 | Demo and disposable integration launched locally. Mouse, keyboard, switching, filtering and comparisons checked. |
| GridGain CE 8.9.39, OpenJDK 17, Linux arm64 container | Go thin and bundled Java client agreed on ACTIVE state, the server UUID and visible names. A second configuration exposed two empty caches, primary count zero and REST. No CE desktop browser or remote thin test. |
| Ignite 2.17.0, local HTTP | Two independent single-server clusters, one with a client. Compared version, active state, topology, two visible caches per cluster and zero primary entries with the Java API. |
| CE 8.9.39 secure thin | Java and Go matched INACTIVE and ACTIVE states, the server UUID, the two cache names and 37 primary orders. Incorrect password, untrusted certificate and hostname mismatch rejected. The isolated server held 37 synthetic orders and 3 products. |
| HTTPS form credentials, denied, missing fields, timeout, redirect, counter reset | Local test servers or synthetic data only. No authenticated Apache Ignite installation tested. |
| Linux arm64 archive | Non-root UID 65534, network disabled, read-only root filesystem. Checked checksum, extraction, startup, embedded files, fleet and selected count over loopback. No graphical browser used on Linux. |
| Windows x64, macOS x64 and Linux x64 | Cross-compiled only. No clean-machine acceptance run. |
| Other Ignite versions, multi-server REST behavior and hosted CI for v0.1.0 | Unverified. No Ignite 3 support claimed. |

[Support](SUPPORT.md) · [Contributing](CONTRIBUTING.md) · [Review checklist](docs/release-review.md)

[Project brief and milestones](PROJECT.md) · [Implementation and acceptance criteria](CODEX_TASK.md) · [Codex working instructions](AGENTS.md) · [Apache License 2.0](LICENSE)

Independent project, unaffiliated with GridGain Systems or the Apache Software Foundation. Product names identify compatibility targets.
