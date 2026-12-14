"""Build portable binaries, deterministic ZIPs and an unsigned input manifest."""
import argparse
import json
import os
import platform
import re
import subprocess
import zlib
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
VERSION = (ROOT / "VERSION").read_text(encoding="ascii").strip()
GO = "go1.26.12"
TARGETS = ("darwin-amd64", "darwin-arm64", "linux-amd64", "linux-arm64", "windows-amd64")
FLAGS = ["-trimpath", "-buildvcs=false"]


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def build(target):
    system, arch = target.split("-")
    suffix = ".exe" if system == "windows" else ""
    binary = DIST / ("clustergauge-" + target + suffix)
    env = dict(os.environ, CGO_ENABLED="0", GOOS=system, GOARCH=arch,
               GOTOOLCHAIN="local", GOFLAGS="", GOENV="off", GOWORK="off", GOAMD64="v1", GOARM64="v8.0")
    subprocess.run(["go", "build", *FLAGS, "-o", binary, "."], env=env, cwd=ROOT, check=True)
    return binary


def make_archive(out, target, binary):
    archive = out / f"clustergauge-{VERSION}-{target}.zip"
    members = (
        ("ClusterGauge" + binary.suffix, binary, 0o755),
        ("LICENSE", ROOT / "LICENSE", 0o644),
        ("START.txt", ROOT / "docs" / "START.txt", 0o644),
    )
    with ZipFile(archive, "w") as package:
        for name, source, mode in members:
            entry = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = (0o100000 | mode) << 16
            package.writestr(entry, source.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(archive) as package:
        if package.testzip() is not None:
            raise ValueError("Invalid ZIP archive")
    return archive


def provenance(out, binaries):
    # Identify the bytes used for this build even when there is no commit yet.
    files = [ROOT / f for f in ("VERSION", "LICENSE", "docs/START.txt", "go.mod", "scripts/package.py")]
    files += [p for p in ROOT.glob("*.go") if not p.name.endswith("_test.go")]
    files += [p for p in (ROOT / "web").iterdir() if p.is_file()]
    data = {
        "project": "ClusterGauge", "version": VERSION,
        "author": "Vasyl Skliarov",
        "repository": "https://github.com/vasylskliarov/clustergauge",
        "go": GO,
        "python": platform.python_version(), "zlib": zlib.ZLIB_RUNTIME_VERSION,
        "flags": FLAGS, "CGO_ENABLED": "0",
        "inputs_sha256": {p.relative_to(ROOT).as_posix(): digest(p) for p in files},
        "executables_sha256": {target: digest(p) for target, p in binaries.items()},
    }
    path = out / "PROVENANCE.json"
    path.write_bytes((json.dumps(data, indent=2, sort_keys=True) + "\n").encode())
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--binaries-only", action="store_true")
    args = parser.parse_args()
    if not re.fullmatch(r"v[0-9]+[.][0-9]+[.][0-9]+", VERSION):
        parser.error("Invalid VERSION")
    env = dict(os.environ, GOTOOLCHAIN="local", GOENV="off", GOWORK="off", GOFLAGS="")
    installed = subprocess.check_output(["go", "env", "GOVERSION"], cwd=ROOT, env=env, text=True).strip()
    if installed != GO:
        parser.error(f"Packaging requires {GO}, found {installed}")
    if VERSION not in (ROOT / "docs/START.txt").read_text().splitlines()[0].split():
        parser.error("START.txt has a different version")
    DIST.mkdir(exist_ok=True)
    binaries = {target: build(target) for target in TARGETS}
    if args.binaries_only:
        return
    out = DIST / VERSION
    out.mkdir(exist_ok=True)
    paths = [make_archive(out, target, binary) for target, binary in binaries.items()]
    paths.append(provenance(out, binaries))
    manifest = "".join(f"{digest(p)}  {p.name}\n" for p in paths)
    (out / "SHA256SUMS").write_bytes(manifest.encode("ascii"))
    print(manifest, end="")


if __name__ == "__main__":
    main()
