import json
from pathlib import Path
import tempfile
import unittest

from prepare_railway import prepare
from prerelease import NODE_IMAGE, PHASES, sha256


class RailwayContextTest(unittest.TestCase):
    def test_copies_only_the_eligible_pair_and_pins_the_runtime(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "ci"
            source.mkdir()
            archive = source / "runtime.tar"
            archive.write_bytes(b"approved fixture")
            (source / "private.log").write_bytes(b"fixture log")
            candidate = "a" * 40
            report = {
                "candidateSha": candidate, "eligible": True, "phases": dict.fromkeys(PHASES, "passed"),
                "runtimeTarSha256": sha256(archive),
                "nextServerConditions": {"candidateSha": candidate, "tarSha256": sha256(archive), "findings": []},
            }
            (source / "release-report.json").write_text(json.dumps(report))
            destination = root / "upload"

            with self.assertRaises(ValueError):
                prepare("b" * 40, source, destination)
            self.assertFalse(destination.exists())
            prepare(candidate, source, destination)
            self.assertEqual({path.name for path in destination.iterdir()}, {
                "runtime.tar", "release-report.json", "Dockerfile", ".dockerignore",
            })
            self.assertEqual(sha256(destination / "runtime.tar"), report["runtimeTarSha256"])
            dockerfile = (destination / "Dockerfile").read_text()
            self.assertIn(f"FROM {NODE_IMAGE}", dockerfile)
            self.assertIn('CMD ["node", "apps/web/server.js"]', dockerfile)
            self.assertIn("USER 65534:65534", dockerfile)
            with self.assertRaises(FileExistsError):
                prepare(candidate, source, destination)

            archive.write_bytes(b"changed artifact")
            with self.assertRaises(ValueError):
                prepare(candidate, source, root / "changed")
