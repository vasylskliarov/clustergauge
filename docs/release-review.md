# ClusterGauge preview review

Prepared for local review by Vasyl Skliarov. No publication, tag, signature or hosted runner result is implied. The public repository is [vasylskliarov/clustergauge](https://github.com/vasylskliarov/clustergauge). The local changes include previously untracked source files. A diff of tracked files alone misses most of the implementation.

## Candidate scope

- Start with the offline demo on macOS Apple Silicon. Linux ARM64 has a headless runtime check only. Retain other ZIPs as build evidence until they have been run on their target systems.
- Describe GridGain Community Edition 8.9.39 as the primary experimental target. The tested secure Thin configuration is a local, isolated single server with built-in login and two empty caches. REST requires an existing HTTP module. Apache Ignite 2.17.0 is the secondary REST target.
- Do not claim production support, OpenShift, native desktop wrappers, zero-configuration network access, universal cache discovery, server-side read-only permissions, signed binaries or compatibility with other editions.
- The app never activates a cluster. Only the Java fixture activates its own fresh server in a networkless, disposable container. Authentication uses the initial test identity inside the container. No live endpoint or external secrets are needed.

## Files for review

| Group | Paths | Review focus |
| --- | --- | --- |
| Application | `go.mod`, top-level Go sources, `src/`, `web/`, `tsconfig.json` | Boundaries between profiles, read-only protocol subset, client-side snapshot history and credential handling |
| Fixtures and tests | Go test files, `tests/`, `package.json`, `package-lock.json` | Synthetic data, isolated lifecycle, browser assertions, wrong password and certificate failures |
| Packaging and CI | `.gitattributes`, `.github/workflows/checks.yml`, `scripts/` | Native execution, reproducibility, ZIP modes, provenance and no deployment or upload steps |
| Documentation | `README.md`, `PROJECT.md`, `CODEX_TASK.md`, `docs/`, `SUPPORT.md`, `CONTRIBUTING.md` | Plain-language launch steps, limits, evidence and support |
| Website | `marketing/` | Standalone Pages content with synthetic data only, local assets, author credit and no analytics |

Keep `bin/`, `dist/`, user settings, scratch copies and developer credentials outside the source commit. The original `LICENSE` and Git identity remain unchanged.

## Independent checks before distribution

1. Review the complete file list, including new files. Compare the working snapshot with the reviewed diff. Re-run the [verification commands](preview-checks.md) on the chosen revision. Use a current supported Go patch release for distribution and record its exact version. The local build is for review only.
2. Verify each target with an observed [native runner](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) log and a clean desktop launch where applicable. The workflow builds a new ZIP per runner. A passing job does not attest to a ZIP made elsewhere. Run `python3 scripts/smoke-archive.py` against the exact proposed package too. Check Windows separately with a standard user and the default browser.
3. Rebuild twice using the same toolchain. Compare the complete `SHA256SUMS`, verify the archives and `PROVENANCE.json`, and record the reviewed commit ID alongside them. The JSON maps source and executable bytes to SHA-256 digests. It is an unsigned record, not a signed attestation. No commit ID was assigned to the local working copy.
4. Review the [website](../marketing/) at the project path. The canonical and social URLs target `https://vasylskliarov.github.io/clustergauge/`. Check those public paths only after an authorized deployment. Replace preview availability text and link to reviewed packages only when they exist. Publish only the static directory, never a repository root or test output.
5. Obtain explicit approval for any publication or external handoff. The included workflow has read-only repository permissions and contains no release, deployment or artifact upload.
