# ClusterGauge

**[Download v0.1.0](https://github.com/vasylskliarov/clustergauge/releases/tag/v0.1.0)** · [Release notes](docs/v0.1.0.md) · [Platform checks](docs/preview-checks.md#platform-matrix)

**Portable, read-only diagnostics for GridGain Community Edition and Apache Ignite.** Check which cluster differs from its expected state, inspect a cache and compare two snapshots from the same source.

The offline demo shows two synthetic clusters. Atlas East has all six expected servers. Boreal West has five, reports `ACTIVE_READ_ONLY` and has a reset reads counter on `west-01`. Local integration checks cover GridGain CE 8.9.39 and Apache Ignite 2.17.0.

Created by [**Vasyl Skliarov**](https://github.com/vasylskliarov) · [LinkedIn](https://www.linkedin.com/in/skliarov/) · [X](https://x.com/VasylSkliarov) · [Dev email](mailto:skliarov.dev@gmail.com)

[Watch the 19-second demo](marketing/walkthrough.webm) · [Website](https://vasylskliarov.github.io/clustergauge/) · [Get help](SUPPORT.md)

## Run the offline demo

**From a v0.1.0 ZIP** — no installer, Go, Java or Node.js required.

1. Open [the v0.1.0 release](https://github.com/vasylskliarov/clustergauge/releases/tag/v0.1.0). Under **Assets**, download the ZIP for your computer and [SHA256SUMS](https://github.com/vasylskliarov/clustergauge/releases/download/v0.1.0/SHA256SUMS). The two source code archives require a separate build.
2. In the download folder, use the command below for your system. Replace `name.zip` with the full ZIP filename. Match the entire SHA-256 hash to the line for that filename in `SHA256SUMS`. Stop if it differs.
3. Extract all files. Open `ClusterGauge.exe` on Windows or run `./ClusterGauge` in the extracted folder on macOS or Linux.
4. Keep the terminal open. If the browser stays closed, copy the full local URL printed in the terminal into your browser. Press Ctrl+C to stop.

| System | ZIP filename ending | Check one ZIP |
| --- | --- | --- |
| macOS | Apple silicon `darwin-arm64.zip` or Intel `darwin-amd64.zip` | `shasum -a 256 name.zip` |
| Windows x64 | `windows-amd64.zip` | PowerShell `Get-FileHash .\name.zip -Algorithm SHA256` |
| Linux | x64 `linux-amd64.zip` or ARM64 `linux-arm64.zip` | `sha256sum name.zip` |

**All builds are unsigned. The macOS builds are not notarized.** If your system blocks the app, stop and follow your application policy. Windows 11 and SmartScreen have not been tested. See the [platform matrix](docs/preview-checks.md#platform-matrix) for the exact environments used.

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

### Adapter limitations

The adapters are experimental. Results cover the local test configurations below. Production and OpenShift deployments remain untested. The checks did not cover a remote network, a production certificate authority, mutual TLS, a least-privilege account or a multi-server cluster. The application restricts what it requests. The operator controls the actual account privileges. Thin does not return cache metrics or schemas in this implementation. Live coverage is partial.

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

For a pre-approved CE connector that already uses [TLS](https://www.gridgain.com/docs/gridgain8/latest/administrators-guide/security/ssl-tls) and [built-in Ignite authentication](https://www.gridgain.com/docs/gridgain8/latest/administrators-guide/security/authentication), set `"endpoint": "thin+tls://cluster.example.invalid:10800"` with the approved hostname and port. Supply its login through `-auth-stdin`. TLS 1.2 or newer, a trusted chain and a matching DNS name or IP address are required. The client uses the system trust roots. It does not retry plaintext or switch addresses after a TLS failure. Client certificates and enterprise authentication providers are outside the scope of v0.1.0.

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

### Verify the v0.1.0 release

[GitHub Actions run 49248060798](https://github.com/vasylskliarov/clustergauge/actions/runs/49248060798) packaged the five ZIPs twice, compared the manifests and passed one set to five native jobs. The downloaded release ZIPs and `SHA256SUMS` matched the hashes logged by the jobs. See [how to verify the complete set](docs/preview-checks.md#verify-the-published-files).

Each job checked the version and launched its matching executable with `-open=false`. It checked the embedded UI files, two demo profiles and one selected cache count over loopback HTTP. All five passed on Windows Server 2025 x64, macOS Apple silicon and Intel, and Linux ARM64 and x64. Desktop browser launch and OS security prompts require separate checks.

### Build and check local packages

Use Go 1.26.12 and run `python3 scripts/package.py`. It writes standalone binaries to `dist/` and five ZIPs, `PROVENANCE.json` and `SHA256SUMS` to `dist/v0.1.0/`. The provenance record includes tool versions and source and binary hashes. Use the same Go, Python and zlib versions for repeat builds. A local build can produce a different manifest.

Run `python3 scripts/smoke-archive.py` with the full local set present to verify the checksums and start the matching ZIP. Run `sh scripts/smoke-linux.sh` for the isolated Linux check in the local CE image. The [workflow](.github/workflows/checks.yml) runs the Ignite fixture. The GridGain CE container tests run separately.

### Preview the website

Run `npm run preview:marketing` with Node.js 20 or later and open the address it prints. The static [site](marketing/) contains a synthetic cluster diagram, screenshots and an optional video. The [public site](https://vasylskliarov.github.io/clustergauge/) is served from a separate branch. The local preview may differ. See [contributing](CONTRIBUTING.md) to refresh the assets.

## Local verification

These local checks used a pre-release build and disposable fixtures. The [verification record](docs/preview-checks.md) lists the commands and reports the hosted checks of the published ZIPs separately.

| Target | Evidence |
| --- | --- |
| macOS arm64, Chrome at 1280×720 | Demo and disposable integration launched locally. Mouse, keyboard, switching, filtering and comparisons checked. |
| GridGain CE 8.9.39, OpenJDK 17, Linux arm64 container | Go thin and bundled Java client agreed on ACTIVE state, the server UUID and visible names. A second configuration exposed two empty caches, primary count zero and REST. No CE desktop browser or remote thin test. |
| Ignite 2.17.0, local HTTP | Two independent single-server clusters, one with a client. Compared version, active state, topology, two visible caches per cluster and zero primary entries with the Java API. |
| CE 8.9.39 secure thin, REST disabled | Java and Go matched INACTIVE and ACTIVE states, the server UUID, the two cache names and 37 primary orders. Incorrect password, untrusted certificate and hostname mismatch rejected. The isolated server held 37 synthetic orders and 3 products. |
| HTTPS form credentials, denied, missing fields, timeout, redirect, counter reset | Local test servers or synthetic data only. No authenticated Apache Ignite installation tested. |
| Linux arm64 archive | Non-root UID 65534, network disabled, read-only root filesystem. Checked checksum, extraction, startup, embedded files, fleet and selected count over loopback. No graphical browser used on Linux. |
| Other Ignite versions and multi-server REST behavior | Unverified. No Ignite 3 support claimed. |

[Support](SUPPORT.md) · [Contributing](CONTRIBUTING.md) · [Review checklist](docs/release-review.md)

[Project brief and milestones](PROJECT.md) · [Implementation and acceptance criteria](CODEX_TASK.md) · [Codex working instructions](AGENTS.md) · [Apache License 2.0](LICENSE)

Independent project, unaffiliated with GridGain Systems or the Apache Software Foundation. Product names identify compatibility targets.
