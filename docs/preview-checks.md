# ClusterGauge v0.1.0 candidate checks

Verified on December 14, 2026. This is an unsigned local build. Nothing was uploaded to a release service or registry.

## Source and packaging

The working copy contained unpublished files. A temporary Git index captured tracked and non-ignored new source files. `git checkout-index --all` populated a fresh directory with no `node_modules`, `bin` or `dist`. The original Git index and HEAD were left untouched. The checks below ran in the clean source copy on macOS arm64 with [Go 1.26.12](https://go.dev/doc/devel/release#go1.26.12), Node.js 24.22.3, JDK 21, Maven 3.9.9, Python 3.9.6 and zlib 1.2.12. No hosted workflow run has been observed for this candidate. The [official Go archive](https://go.dev/dl/) for darwin-arm64 was verified against SHA-256 `8b4ad658d0e26c675a8ea1577dd19720e0abaa71d1b74745fb780e271889674d` before extraction in a local tools directory. No system toolchain was replaced.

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

The manifest digest above belongs only to this local candidate. A rebuilt set must use the authenticated manifest digest from its own build. Four distribution tests verified source hashes and rejection of an altered manifest, a changed ZIP for a different platform and a mismatched extracted binary. The local [workflow](../.github/workflows/checks.yml) passed `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12 .github/workflows/checks.yml`. Static validation supplies no runner results.

## Platform matrix

| Target | Local v0.1.0 artifact | Hosted v0.1.0 | Outstanding |
| --- | --- | --- | --- |
| macOS ARM64 | Extracted, version, HTTP and browser flow | Pending | Clean machine and signing |
| Linux ARM64 | Extracted, version and HTTP under UID 65534 without external networking | Pending | Desktop browser |
| macOS Intel | Cross-compiled, checksum verified | Pending | Native launch and browser |
| Linux x64 | Cross-compiled, checksum verified | Pending | Native launch and browser |
| Windows x64 | Cross-compiled, checksum verified | Pending | Standard-user launch and browser |

### Earlier preview evidence

The [previous PR run](https://github.com/vasylskliarov/clustergauge/actions/runs/49245265976) passed native ZIP startup on all five runners. Each runner built its own preview with Go 1.27.5. These were different files from this Go 1.26.12 candidate. The overall run failed. The [Ignite step](https://github.com/vasylskliarov/clustergauge/actions/runs/49245265976/job/151501473967) reported an unhandled stdin write to a closed pipe at teardown. The original startup failure cannot be determined from that log.

The local fix closes stdin once with EOF, reports fixture diagnostics and exit code or signal, and preserves the original assertion as the error cause. Maven diagnostics go to stderr. Regression tests include an early exit, a broken pipe during an assertion, a late nonzero exit and clean shutdown with unchanged reference data. The full integration test stays enabled. A fresh run on the patched commit is required.

### Candidate workflow

The CI build compares two package runs, then transfers one set of five archives, their provenance record and `SHA256SUMS` using the [artifact ID](https://github.com/actions/download-artifact). Each native job verifies the same manifest digest passed directly by the build job and all six hashes before extracting the matching executable. The launch test checks its hash, version, embedded UI, two demo profiles and selected count. There is no native recompilation or release step. Only the exact set from a successful observed run may be described as tested by CI.

## Website and media

The site is local and served at `/clustergauge/`. The browser tests covered 1440×960 and 390×844, including a reduced-motion mobile run. They checked keyboard navigation, the two synthetic cluster diagrams, screenshot switching and enlargement, video playback on demand, Escape, focus restoration, the startup link, document width, local assets, canonical URL and Open Graph image. The share card measured 1200×630. This is viewport emulation in desktop Chrome, without physical mobile devices or a public Pages deployment.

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
| TLS and login | The CE built-in provider accepted the authenticated thin connections from Java and Go. Both clients matched INACTIVE and ACTIVE states and the same server UUID. Java before and after matched the two names (`orders`, `products`) and selected `orders` primary count of 37. The server also confirmed three entries in `products` before and after the app check. The initial inventory contained no entry counts. A wrong password returned reachable, denied and no snapshot. Untrusted and wrong-name certificates failed validation. A separate Go test checked that TLS failure caused no plaintext retry. |
| Linux ZIP smoke | UID 65534, read-only container root, no external network. The checksum, extraction, executable bit, startup, embedded page and script, two demo profiles and selected count passed. This was an HTTP smoke check without a Linux browser. |

The embedded Java fixture activates its own fresh secured node after the inactive check. Only the embedded Java fixture seeds integer pairs into its own two initially empty caches. It accepts no endpoint and requires a new working directory. ClusterGauge reads only the requested aggregate. Its work directory lives on temporary memory storage. Authentication uses the built-in initial account only inside the temporary isolated node. It does not establish least-privilege access on a configured deployment. The app limits its own operations to reads. No external cluster, OpenShift, multi-server authenticated cluster, deployment CA, mutual TLS or enterprise provider was tested.

## Remaining acceptance checks

Windows x64, Linux x64 and macOS x64 were built only. There was no authorized Windows test environment. The shared v0.1.0 artifact has not been exercised on GitHub. The macOS ARM64 launch command passed locally. Clean-machine GUI startup, signed distribution and independent review remain open. See [release review](release-review.md). The checksums establish byte integrity when compared against a trusted copy. They do not establish publisher identity.
