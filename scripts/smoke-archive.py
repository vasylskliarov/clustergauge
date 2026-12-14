"""Run the matching preview ZIP natively. No redirects, proxies or external services."""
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


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def native_target():
    system = platform.system().lower()
    machine = platform.machine().lower()
    arch = {"aarch64": "arm64", "x86_64": "amd64"}.get(machine, machine)
    return system + "-" + arch


def extract(directory, tmp, target):
    manifest = (directory / "SHA256SUMS").read_text(encoding="ascii").splitlines()
    name = f"clustergauge-preview-{target}.zip"
    archive = directory / name
    provenance = directory / "PROVENANCE.json"
    for path in (archive, provenance):
        digest = sha256(path.read_bytes()).hexdigest()
        require([line for line in manifest if line.endswith("  " + path.name)] ==
                [digest + "  " + path.name], "Checksum mismatch for " + path.name)
    binary = tmp / ("ClusterGauge.exe" if os.name == "nt" else "ClusterGauge")
    with ZipFile(archive) as package:
        require(package.namelist() == [binary.name, "LICENSE", "START.txt"], "Unexpected ZIP contents")
        mode = package.getinfo(binary.name).external_attr >> 16
        require(mode == 0o100755, "Unexpected executable mode")
        package.extractall(tmp)
    record = json.loads(provenance.read_bytes())
    require(sha256(binary.read_bytes()).hexdigest() == record["executables_sha256"][target],
            "Executable hash mismatch")
    if os.name != "nt":
        binary.chmod(mode & 0o777)  # Python's zipfile skips Unix mode bits.
    return binary


def smoke(tmp, binary):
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
    parser.add_argument("--directory", type=Path, default=Path("dist/preview"))
    parser.add_argument("--expect", default=native_target())
    args = parser.parse_args()
    require(native_target() == args.expect, f"Expected {args.expect}, got {native_target()}")
    with tempfile.TemporaryDirectory(prefix="clustergauge check ") as folder:
        work = Path(folder)
        smoke(work, extract(args.directory, work, args.expect))
    print("PASS", args.expect, "ZIP, hashes, launch, embedded UI, fleet and selected count")
