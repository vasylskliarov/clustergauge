"""Check rejection paths without launching a binary or modifying dist/."""
import importlib.util
import json
import shutil
import tempfile
import unittest
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("smoke", ROOT / "scripts/smoke-archive.py")
smoke = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(smoke)


class DistributionTests(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.folder = Path(work.name)
        self.source = ROOT / "dist" / smoke.VERSION
        shutil.copytree(self.source, self.folder, dirs_exist_ok=True)
        self.manifest = self.folder / "SHA256SUMS"
        self.digest = sha256(self.manifest.read_bytes()).hexdigest()

    def test_matching_set(self):
        record = smoke.verify(self.folder, self.digest)
        self.assertEqual(set(record["executables_sha256"]), set(smoke.TARGETS))
        for path, digest in record["inputs_sha256"].items():
            self.assertEqual(sha256((ROOT / path).read_bytes()).hexdigest(), digest)

    def test_replaced_manifest(self):
        lines = self.manifest.read_bytes().splitlines(keepends=True)
        self.manifest.write_bytes(b"".join(reversed(lines)))
        with self.assertRaisesRegex(RuntimeError, "differs from the build job"):
            smoke.verify(self.folder, self.digest)

    def test_modified_other_platform_zip(self):
        target = next(t for t in smoke.TARGETS if t != smoke.native_target())
        with (self.folder / f"clustergauge-{smoke.VERSION}-{target}.zip").open("ab") as out:
            out.write(b"changed")
        with self.assertRaisesRegex(RuntimeError, "Checksum mismatch"):
            smoke.verify(self.folder, self.digest)

    def test_extracted_executable_hash(self):
        record = json.loads((self.folder / "PROVENANCE.json").read_bytes())
        target = smoke.native_target()
        record["executables_sha256"][target] = "0" * 64
        with self.assertRaisesRegex(RuntimeError, "Executable hash mismatch"):
            smoke.extract(self.folder, self.folder, target, record)


if __name__ == "__main__":
    unittest.main()
