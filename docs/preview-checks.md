# ClusterGauge v0.1.0 verification

[Release downloads](https://github.com/vasylskliarov/clustergauge/releases/tag/v0.1.0) · [GitHub Actions run 49248060798](https://github.com/vasylskliarov/clustergauge/actions/runs/49248060798) · [Launch instructions](../README.md#run-the-offline-demo)

## Platform matrix

On December 14, 2026, all five native jobs passed. The SHA-256 hashes of the five published ZIPs and the checksum manifest matched the values printed by these jobs. The local column records pre-release checks, including cross-compilation on an Apple silicon Mac.

| Target | ZIP suffix | Earlier local checks | Published ZIP on GitHub Actions |
| --- | --- | --- | --- |
| macOS Apple silicon | `darwin-arm64` | Native launch, HTTP and Chrome | [Passed on macOS ARM64](https://github.com/vasylskliarov/clustergauge/actions/runs/49248060798/job/151512157639) |
| macOS Intel | `darwin-amd64` | Cross-build and checksum | [Passed on macOS Intel](https://github.com/vasylskliarov/clustergauge/actions/runs/49248060798/job/151512157897) |
| Linux ARM64 | `linux-arm64` | Container launch and HTTP as UID 65534 without external networking | [Passed on Linux ARM64](https://github.com/vasylskliarov/clustergauge/actions/runs/49248060798/job/151512157781) |
| Linux x64 | `linux-amd64` | Cross-build and checksum | [Passed on Linux x64](https://github.com/vasylskliarov/clustergauge/actions/runs/49248060798/job/151512157751) |
| Windows x64 | `windows-amd64` | Cross-build and checksum | [Passed on Windows Server 2025 x64](https://github.com/vasylskliarov/clustergauge/actions/runs/49248060798/job/151512157651) |

The [build job](https://github.com/vasylskliarov/clustergauge/actions/runs/49248060798/job/151510888424) ran the browser and Ignite tests, packaged twice with Go 1.26.12 and compared the manifests. It sent one set of files to the five runners. Each [native check](../scripts/smoke-archive.py) verified the manifest digest, all six listed hashes, and the matching executable's hash and version. It launched that executable with `-open=false` and checked embedded UI files, both demo profiles and the selected `orders` count over loopback HTTP. No native job rebuilt the app or exercised desktop browser launch.

## Verify the published files

For a single ZIP, follow the [per-platform instructions](../README.md#run-the-offline-demo). For the full check, put the five [v0.1.0 ZIPs](https://github.com/vasylskliarov/clustergauge/releases/tag/v0.1.0), [PROVENANCE.json](https://github.com/vasylskliarov/clustergauge/releases/download/v0.1.0/PROVENANCE.json) and [SHA256SUMS](https://github.com/vasylskliarov/clustergauge/releases/download/v0.1.0/SHA256SUMS) in one directory. Use the original filenames. GitHub's two source archives are outside this set.

1. In that directory run `shasum -a 256 SHA256SUMS` on macOS or `sha256sum SHA256SUMS` on Linux. In PowerShell use `Get-FileHash .\SHA256SUMS -Algorithm SHA256`. Compare the entire result with the manifest hash recorded in the jobs above, ignoring letter case. Stop on a mismatch.
2. On macOS run `shasum -a 256 -c SHA256SUMS`. On Linux run `sha256sum -c SHA256SUMS`. Expect six `OK` lines, one for each ZIP and one for the provenance file. In PowerShell, use `Get-FileHash` on each listed file and compare the hash to its line in the manifest.

**SHA-256 of the published SHA256SUMS**

```text
e2770a67c00129732d71388e5c8910ff254e9e1f619ef80e9a622947b2232367
```

All six entries passed when checked against the downloaded files. The archive contents also matched the hashes in `PROVENANCE.json` for each executable, `LICENSE` and `docs/START.txt` (packaged as `START.txt`). These checks establish byte integrity against the reference hashes. The binaries are unsigned and the macOS builds are not notarized.

## Earlier local build

The following commands and manifest digest refer only to the pre-release build. The working copy contained unpublished files. A temporary Git index captured tracked and non-ignored new source files. `git checkout-index --all` populated a fresh directory with no `node_modules`, `bin` or `dist`. The original Git index and HEAD were left untouched. The checks below ran in the clean source copy on macOS arm64 with [Go 1.26.12](https://go.dev/doc/devel/release#go1.26.12), Node.js 24.22.3, JDK 21, Maven 3.9.9, Python 3.9.6 and zlib 1.2.12. The [official Go archive](https://go.dev/dl/) for darwin-arm64 was verified against SHA-256 `8b4ad658d0e26c675a8ea1577dd19720e0abaa71d1b74745fb780e271889674d` before extraction in a local tools directory. No system toolchain was replaced.

```sh
export GOTOOLCHAIN=local
go version
npm ci --ignore-scripts
npm run build
git diff --exit-code -- web/
npm test
go vet ./...
go test -race -v ./...
go build -o bin/clustergauge .
npm run test:browser
npm run test:marketing
npm run test:ignite
python3 scripts/package.py
(cd dist/v0.1.0 && shasum -a 256 -c SHA256SUMS)
python3 -B tests/test_distribution.py -v
python3 scripts/smoke-archive.py --expect darwin-arm64 --manifest-sha256 75b5c95f03bd2b5b611c91f180f4637982a24bbd06a7aec143b9b3478a7c1f05
```

- Generated JavaScript matched the source snapshot. Seven model tests, four fixture lifecycle tests and eleven Go tests passed, including the no-downgrade test. Three container-only Go tests skipped in this run and passed in their separate fixtures.
- Chrome 158 at 1280×720 passed the mouse and keyboard flows, delayed cache response, snapshot isolation, stale and denied readings and refresh recovery. Two local Ignite 2.17.0 clusters matched their Java references before and after the browser checks.
- Each v0.1.0 ZIP contains only the executable, `LICENSE` and `START.txt`. The five ZIPs, `PROVENANCE.json` and `SHA256SUMS` were each compared with `cmp` against a separate build in the original directory. All matched byte for byte. Reproducibility across toolchain versions has not been tested.
- The macOS arm64 ZIP was extracted with `unzip`. Its executable matched the build and started in demo mode with `./ClusterGauge -open=false`.

Use the [published digest](#verify-the-published-files) for release downloads. Four distribution tests covered source hashes and rejected an altered manifest, a changed ZIP for a different platform and a mismatched extracted binary. The [workflow](../.github/workflows/checks.yml) also passed `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12 .github/workflows/checks.yml` locally.

### Earlier preview evidence

[Run 49245265976](https://github.com/vasylskliarov/clustergauge/actions/runs/49245265976) used separate preview builds and failed during [Ignite fixture teardown](https://github.com/vasylskliarov/clustergauge/actions/runs/49245265976/job/151501473967). The fixture now reports early exits and closed pipes while preserving the original assertion. The [release verification job](https://github.com/vasylskliarov/clustergauge/actions/runs/49248060798/job/151510888424) passed with the Ignite integration test enabled.

## Website and media

The local test server used `/clustergauge/`. The browser tests covered 1440×960 and 390×844, including a reduced-motion mobile run. They checked keyboard navigation, the two synthetic cluster diagrams, screenshot switching and enlargement, video playback on demand, Escape, focus restoration, the startup link, document width, local assets, canonical URL and Open Graph image. The share card measured 1200×630. The [public Pages site](https://vasylskliarov.github.io/clustergauge/) was also checked in Chrome at both widths after deployment. These are desktop browser viewports. Physical mobile devices remain untested.

The following commands refreshed local media and review screenshots in the working directory. The silent 1280×720 recording runs about 19 seconds and uses only demo profiles. FFmpeg is needed only to regenerate the video.

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/bin/playwright"
node node_modules/playwright-core/cli.js install ffmpeg
npm run test:browser -- --record
npm run test:marketing -- --screenshots --social
```

## Docker checks

The local Docker Desktop daemon used Linux arm64. Integration tests run with container networking disabled, with the client and test node in the same namespace. The public image tag was `gridgain/community:8.9.39-openjdk17`. The pull reported digest `sha256:89f192d0f6b6ce4884994f6702278764ff79fc22c2c5f711d051c6e6da7ffbe2`.

```sh
docker pull --platform linux/arm64 gridgain/community:8.9.39-openjdk17
sh tests/gridgain/check.sh
sh tests/gridgain/secure.sh
sh scripts/smoke-linux.sh
```

| Check | Observed result |
| --- | --- |
| Stock CE | Version 8.9.39, one ACTIVE server and zero visible caches. Thin matched Java. HTTP had no listener. |
| Optional HTTP and two empty caches | Thin, REST and Java agreed on the node and visibility. The selected primary count was zero. |
| TLS and login with REST disabled | The CE built-in provider accepted the authenticated thin connections from Java and Go. Both clients matched INACTIVE and ACTIVE states and the same server UUID. Java before and after matched the two names (`orders`, `products`) and selected `orders` primary count of 37. The server also confirmed three entries in `products` before and after the app check. The initial inventory contained no entry counts. A wrong password returned reachable, denied and no snapshot. Untrusted and wrong-name certificates failed validation. A separate Go test checked that TLS failure caused no plaintext retry. |
| Linux ZIP smoke | UID 65534, read-only container root, no external network. The checksum, extraction, executable bit, startup, embedded page and script, two demo profiles and selected count passed. This was an HTTP smoke check without a Linux browser. |

The embedded Java fixture activates its own fresh secured node after the inactive check. Only the embedded Java fixture seeds integer pairs into its own two initially empty caches. It accepts no endpoint and requires a new working directory. ClusterGauge reads only the requested aggregate. Its work directory lives on temporary memory storage. Authentication uses the built-in initial account only inside the temporary isolated node. It does not establish least-privilege access on a configured deployment. The app limits its own operations to reads. No external cluster, OpenShift, multi-server authenticated cluster, deployment CA, mutual TLS or enterprise provider was tested.

## Remaining acceptance checks

Windows 11, SmartScreen, standard-user desktop startup on a clean machine and managed-device policies remain untested. The hosted jobs do not establish production or OpenShift compatibility. Review the [release checklist](release-review.md) before extending any platform claim.
