"""Run the matching release ZIP natively. No redirects, proxies or external services."""
import argparse
import http.client
import json
import os
import platform
import re
import subprocess
import tempfile
import time
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
VERSION = (ROOT / "VERSION").read_text(encoding="ascii").strip()
TARGETS = ("darwin-amd64", "darwin-arm64", "linux-amd64", "linux-arm64", "windows-amd64")


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def native_target():
    system = platform.system().lower()
    machine = platform.machine().lower()
    arch = {"aarch64": "arm64", "x86_64": "amd64"}.get(machine, machine)
    return system + "-" + arch


def verify(directory, expected):
    manifest = (directory / "SHA256SUMS").read_bytes()
    actual = sha256(manifest).hexdigest()
    if expected is not None:
        require(actual == expected, "SHA256SUMS differs from the build job")
    print("SHA256SUMS", actual)
    names = [f"clustergauge-{VERSION}-{target}.zip" for target in TARGETS] + ["PROVENANCE.json"]
    lines = manifest.decode("ascii").splitlines()
    require(len(lines) == len(names), "Incomplete or extra checksum entries")
    for name in names:
        digest = sha256((directory / name).read_bytes()).hexdigest()
        require(digest + "  " + name in lines, "Checksum mismatch for " + name)
    record = json.loads((directory / "PROVENANCE.json").read_bytes())
    require(record["version"] == VERSION and record["go"] == "go1.26.12", "Unexpected build identity")
    return record


def extract(directory, tmp, target, record):
    archive = directory / f"clustergauge-{VERSION}-{target}.zip"
    print("Native ZIP", archive.name, sha256(archive.read_bytes()).hexdigest())
    binary = tmp / ("ClusterGauge.exe" if os.name == "nt" else "ClusterGauge")
    with ZipFile(archive) as package:
        require(package.namelist() == [binary.name, "LICENSE", "START.txt"], "Unexpected ZIP contents")
        mode = package.getinfo(binary.name).external_attr >> 16
        require(mode == 0o100755, "Unexpected executable mode")
        package.extractall(tmp)
    require(sha256(binary.read_bytes()).hexdigest() == record["executables_sha256"][target],
            "Executable hash mismatch")
    if os.name != "nt":
        binary.chmod(mode & 0o777)  # Python's zipfile skips Unix mode bits.
    return binary


def smoke(tmp, binary):
    identity = subprocess.check_output([str(binary), "-version"], cwd=tmp, timeout=10)
    require(identity.decode("ascii").strip() == "ClusterGauge " + VERSION, "Wrong executable version")
    log = tmp / "launch.txt"
    with log.open("wb") as output:
        process = subprocess.Popen([str(binary), "-open=false"], cwd=tmp, stdin=subprocess.DEVNULL,
                                   stdout=output, stderr=subprocess.STDOUT)
    try:
        deadline = time.monotonic() + 15
        while True:
            data = log.read_bytes()
            match = re.search(rb"Open http://127\.0\.0\.1:([0-9]{1,5})/", data)
            if match:
                break
            require(process.poll() is None and time.monotonic() < deadline, "Demo failed to start")
            time.sleep(0.1)
        require(b"Offline demo" in data, "Wrong launch mode")

        def get(path):
            client = http.client.HTTPConnection("127.0.0.1", int(match[1]), timeout=5)
            try:
                client.request("GET", path)
                response = client.getresponse()
                require(response.status == 200, "HTTP failure at " + path)
                return response.read()
            finally:
                client.close()

        require(b"ClusterGauge" in get("/") and b"Compare snapshots" in get("/app.js"), "UI absent")
        fleet = json.loads(get("/api/fleet"))
        require([(p["name"], p["current"]["state"]) for p in fleet] ==
                [("Atlas East", "ACTIVE"), ("Boreal West", "ACTIVE_READ_ONLY")], "Unexpected fleet")
        require(all("entries" not in c for p in fleet for c in p["current"]["caches"]), "Eager count")
        sample = json.loads(get("/api/profiles/west/caches/orders"))
        require((sample["profileId"], sample["cache"], sample["entries"]["value"]) ==
                ("west", "orders", 12430), "Wrong selected sample")
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, default=ROOT / "dist" / VERSION)
    parser.add_argument("--manifest-sha256", help="Exact SHA-256 of SHA256SUMS from the build job")
    parser.add_argument("--expect", choices=TARGETS, default=native_target())
    args = parser.parse_args()
    require(native_target() == args.expect, f"Expected {args.expect}, got {native_target()}")
    verified = verify(args.directory, args.manifest_sha256)
    with tempfile.TemporaryDirectory(prefix="clustergauge check ") as folder:
        work = Path(folder)
        smoke(work, extract(args.directory, work, args.expect, verified))
    print("PASS", args.expect, "ZIP, hashes, launch, embedded UI, fleet and selected count")
