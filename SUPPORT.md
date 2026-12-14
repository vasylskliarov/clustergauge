# Getting help with ClusterGauge

Start with the [offline walkthrough](README.md#walk-through-an-incident). It needs no credentials or running cluster. The [verification record](docs/preview-checks.md) describes the versions and environments tested by the project.

| Symptom | What to check |
| --- | --- |
| No browser opened | Leave the terminal open. Copy the full local URL it printed, including the port, into a browser on the same computer. |
| The operating system blocks ClusterGauge | Stop and follow your application policy. The [v0.1.0 builds](docs/preview-checks.md#platform-matrix) are unsigned and the macOS builds are not notarized. Windows 11 and SmartScreen remain untested. Do not bypass warnings. |
| A configured profile says Unchecked | The app waits for a manual refresh. Check the approved profile and refresh only that profile. |
| TLS validation failed | Ask the operator to confirm the approved hostname, certificate chain and system trust. Do not disable verification or switch to plaintext. |
| Access denied | Ask the operator to check the account and permitted read operations. Avoid repeated login attempts. |
| Partial, stale or unknown | Check the last successful observation, inventory coverage and reported state separately. A missing measurement does not mean zero. |
| A saved snapshot disappeared | Snapshots are kept in one browser tab. A reload clears them. Comparisons require the same profile and endpoint. |

For a reproducible problem, use [GitHub issues](https://github.com/vasylskliarov/clustergauge/issues). Include OS, CPU, browser, build checksum, steps with synthetic data and expected versus observed behavior. Reproduce with the demo or a disposable test fixture when possible. Do not post endpoints, credentials, keys, cache contents, production screenshots or raw logs.

For a security concern contact [Vasyl Skliarov](mailto:skliarov.dev@gmail.com) privately with a short description and a synthetic reproduction. Keep sensitive details out of public issues. This is an independent open-source project without a support SLA.
