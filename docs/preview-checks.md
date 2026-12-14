# Local preview checks

Verified on December 14, 2026. This is an unsigned local build. Nothing was uploaded to a release service or registry.

## Source and packaging

The working copy contained unpublished files. A temporary Git index captured tracked and non-ignored new source files. `git checkout-index --all` populated a fresh directory with no `node_modules`, `bin` or `dist`. The original Git index and HEAD were left untouched. The checks below ran in the clean source copy on macOS arm64 with Go 1.20.2, Node.js 24.22.3, JDK 21, Maven 3.9.9, Python 3.9.6 and zlib 1.2.12. The hosted workflow has not run.

```sh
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
(cd dist/preview && shasum -a 256 -c SHA256SUMS)
python3 scripts/smoke-archive.py
python3 scripts/package.py --target darwin-arm64
python3 scripts/smoke-archive.py --directory dist/smoke --expect darwin-arm64
```

- Generated JavaScript matched the source snapshot. Seven model tests and eleven Go tests passed, including the no-downgrade test. Three container-only Go tests skipped in this run and passed in their separate fixtures.
- Chrome 158 at 1280×720 passed the mouse and keyboard flows, delayed cache response, snapshot isolation, stale and denied readings and refresh recovery. Two local Ignite 2.17.0 clusters matched their Java references before and after the browser checks.
- Each preview ZIP contains only the executable, `LICENSE` and `START.txt`. The five ZIPs, `PROVENANCE.json` and `SHA256SUMS` were each compared with `cmp` against a separate build in the original directory. All matched byte for byte. Reproducibility across toolchain versions has not been tested.
- The macOS arm64 ZIP was extracted with `unzip`. Its executable matched the build and started in demo mode with `./ClusterGauge -open=false`.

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
| TLS and login | The CE built-in provider accepted the authenticated thin connections from Java and Go. Both clients matched INACTIVE and ACTIVE states and the same server UUID. Java before and after matched the two names (`orders`, `products`) and selected `orders` primary count of zero. The initial inventory contained no entry counts. A wrong password returned reachable, denied and no snapshot. Untrusted and wrong-name certificates failed validation. A separate Go test checked that TLS failure caused no plaintext retry. |
| Linux ZIP smoke | UID 65534, read-only container root, no external network. The checksum, extraction, executable bit, startup, embedded page and script, two demo profiles and selected count passed. This was an HTTP smoke check without a Linux browser. |

The embedded Java fixture activates its own fresh secured node after the inactive check. No cache records are written. Its work directory lives on temporary memory storage. Authentication uses the built-in initial account only inside the temporary isolated node. It does not establish least-privilege access on a configured deployment. The app limits its own operations to reads. No external cluster, OpenShift, nonempty authenticated cache, deployment CA, mutual TLS or enterprise provider was tested.

## Remaining acceptance checks

Windows x64, Linux x64 and macOS x64 were built only. There was no authorized Windows test environment. The native CI matrix is defined but has not executed on GitHub. The macOS ARM64 matrix commands passed locally. Clean-machine GUI startup, signed distribution and independent review remain open. See [release review](release-review.md). The checksums establish byte integrity when compared against a trusted copy. They do not establish publisher identity.
