# Contributing to ClusterGauge

Start with the [project brief](PROJECT.md) and [local and hosted checks](docs/preview-checks.md). ClusterGauge is an independent Apache-2.0 project maintained by [Vasyl Skliarov](https://github.com/vasylskliarov).

## Make a small change

1. Use Go 1.26.12, Node.js 20 or later, npm and Chrome. Run `npm ci --ignore-scripts`. Edit TypeScript in `src/`, then run `npm run build`. Include the generated JavaScript in `web/` so the Go binary can be built offline.
2. Keep the demo free of external requests. Use synthetic data and a fresh, explicitly authorized local fixture for integration checks. Keep destinations explicit and read operations narrowly scoped. Never add discovery, general commands, cluster mutations or key and value access.
3. Test freshness, denied access, incomplete observations, endpoint isolation and keyboard access whenever affected. Run the relevant commands below. Mention which checks you ran, any skips and the exact environment in your pull request.
4. Review the diff for secrets, private identifiers, test data, generated archives and unrelated changes. Do not commit credentials, local settings or files under `bin/` or `dist/`.

```sh
npm run build
npm test
go vet ./...
go test -race ./...
go build -o bin/clustergauge .
npm run test:browser
npm run test:marketing
```

On Windows, build `bin/clustergauge.exe`. The optional integration tests require the [isolated test setup](README.md#development-and-checks). Only the secure Java fixture seeds two synthetic caches on its own fresh container node. ClusterGauge itself must never perform that initialization.

## Static site

Run `npm run preview:marketing` and open the printed loopback URL. The site uses the project prefix `/clustergauge/`. All assets live directly in `marketing/`. No cluster or installation is needed to serve the site with Node.js. The [public site](https://vasylskliarov.github.io/clustergauge/) is deployed separately. The local preview may still show pre-release copy. For the current downloads and runner results, refer to the [release verification record](docs/preview-checks.md).

- `npm run test:marketing -- --screenshots` saves desktop and mobile review images under `bin/review/`. Add `--social` to regenerate the 1200×630 share card from the page.
- `npm run test:browser -- --screenshots` updates the three synthetic app captures in `marketing/`. Check the README links and captions after a change.
- For an optional new silent video, set `PLAYWRIGHT_BROWSERS_PATH` to an absolute directory inside `bin/`, run `node node_modules/playwright-core/cli.js install ffmpeg`, then `npm run test:browser -- --record` in the same shell. Use the demo only. Check the transcript, playback and file size before including the result. Run the complete browser test separately.

See [support](SUPPORT.md) for safe bug reports and the private security contact.
