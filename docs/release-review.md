# ClusterGauge v0.1.0 release review

Maintainer — [Vasyl Skliarov](https://github.com/vasylskliarov). The [published release](https://github.com/vasylskliarov/clustergauge/releases/tag/v0.1.0) points to [`e916325`](https://github.com/vasylskliarov/clustergauge/commit/e916325f1beedbe397f11c99657aa70b38987e8c). [Run 49248060798](https://github.com/vasylskliarov/clustergauge/actions/runs/49248060798) tested the pull request merge revision `7ec10c7`. The [file verification record](preview-checks.md#verify-the-published-files) ties the release to that run by matching hashes.

## Verified scope

- The five published ZIPs passed [native startup checks](preview-checks.md#platform-matrix). Desktop acceptance remains separate. Windows 11 and SmartScreen were not tested. The builds are unsigned and macOS builds are not notarized.
- GridGain Community Edition 8.9.39 is the primary experimental target. The secure Thin Client check used TLS and built-in login on one isolated server with REST disabled. The disposable Java fixture seeded 37 orders and 3 products. REST requires an existing HTTP module. Apache Ignite 2.17.0 is the secondary REST target.
- Do not claim production support, OpenShift, native desktop wrappers, zero-configuration network access, universal cache discovery, server-side read-only permissions, signed binaries or compatibility with other editions.
- The app never activates a cluster. Only the Java fixture activates its own fresh server in a networkless, disposable container. Authentication uses the initial test identity inside the container. No live endpoint or external secrets are needed.

## Files for review

| Group | Paths | Review focus |
| --- | --- | --- |
| Application | `VERSION`, `go.mod`, top-level Go sources, `src/`, `web/`, `tsconfig.json` | Boundaries between profiles, read-only protocol subset, client-side snapshot history and credential handling |
| Fixtures and tests | Go test files, `tests/`, `package.json`, `package-lock.json` | Synthetic data, isolated lifecycle, browser assertions, wrong password and certificate failures |
| Packaging and CI | `.gitattributes`, `.github/workflows/checks.yml`, `scripts/` | Native execution, reproducibility, ZIP modes, provenance and transfer of test artifacts within Actions |
| Documentation | `README.md`, `PROJECT.md`, `CODEX_TASK.md`, `docs/`, `SUPPORT.md`, `CONTRIBUTING.md` | Plain-language launch steps, limits, evidence and support |
| Website | `marketing/` | Standalone Pages content with synthetic data only, local assets, author credit and no analytics |

Keep `bin/`, `dist/`, user settings, scratch copies and developer credentials outside the source commit. The original `LICENSE` and Git identity remain unchanged.

## Checklist for future releases

1. Review the complete file list, including new files. Compare the working snapshot with the reviewed diff. Re-run the [verification commands](preview-checks.md) on the chosen revision. Build with exactly Go 1.26.12. Verify the release version with `ClusterGauge -version`. Keep local builds separate from the files transferred to the native jobs.
2. Verify each target with an observed [native runner](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) log and a clean desktop launch where applicable. The build job hands off one immutable [workflow artifact](https://github.com/actions/upload-artifact) to all five runners. Compare the printed manifest SHA-256 and native ZIP hashes with the actual release files. Use only the set that passed those jobs. A local set might differ from a hosted build. Check Windows separately with a standard user and the default browser.
3. Rebuild twice using the same toolchain. Compare the complete `SHA256SUMS`, verify the archives and `PROVENANCE.json`, and record the reviewed commit ID alongside them. The JSON maps source and executable bytes to SHA-256 digests. This record is unsigned.
4. Compare the [site source](../marketing/) with the [public site](https://vasylskliarov.github.io/clustergauge/). Review the download link, version, checksums, canonical URL and social preview for the proposed release. The site is deployed separately.
5. Obtain explicit approval for any publication or external handoff. The workflow has read-only repository permissions. When run, it retains the build files in Actions for seven days for native checks. It does not create a release or deploy Pages. Review the release notes against the observed results before publishing. See the [v0.1.0 notes](v0.1.0.md) for an example.
