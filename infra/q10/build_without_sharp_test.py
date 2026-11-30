import base64
import hashlib
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

from build_without_sharp import (
    BUILD, INSTALL, SWC, SWC_BINARY, SWC_PATH, SWC_VERSION,
    container_args, inspect_tree, lock_entries, unpack_swc,
)


class BuildWithoutSharpTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.tree = (self.root / "src").resolve()
        next_package = self.tree / "node_modules/next/package.json"
        next_package.parent.mkdir(parents=True)
        next_package.write_text('{"name":"next"}', encoding="utf-8")

    def pack_swc(self, *, path="package/README.md", version=SWC_VERSION):
        source = self.root / "swc.tgz"
        manifest = dict(name=SWC, version=version, license="MIT", main=SWC_BINARY,
                        os=["linux"], cpu=["x64"], libc=["glibc"])
        payloads = [
            ("package/package.json", json.dumps(manifest).encode()),
            (path, b"fixture"),
            ("package/" + SWC_BINARY, b"\x7fELF\x02\x01" + bytes(12) + b"\x3e\x00"),
        ]
        with tarfile.open(source, "w:gz") as target:
            for name, payload in payloads:
                entry = tarfile.TarInfo(name)
                entry.size = len(payload)
                target.addfile(entry, io.BytesIO(payload))
        digest = base64.b64encode(hashlib.sha512(source.read_bytes()).digest()).decode()
        return source, "sha512-" + digest

    def test_omission_inventory_rejects_physical_family_and_aliases(self):
        self.assertEqual(inspect_tree(self.tree)["installedManifestCount"], 1)
        for path, content in (
            ("node_modules/@img/sharp-linux-x64/lib.sharp.node", ""),
            ("apps/web/.next/standalone/libvips.so.42", ""),
            ("node_modules/renamed/package.json", '{"name":"sharp"}'),
            ("node_modules/next/next-swc-fallback/untracked", ""),
        ):
            with self.subTest(path=path):
                file = self.tree / path
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text(content, encoding="utf-8")
                with self.assertRaises(ValueError):
                    inspect_tree(self.tree)
                file.unlink()
                file.parent.rmdir()

    def test_swc_integrity_layout_identity_and_elf(self):
        candidate = self.tree / SWC_PATH
        for error, kwargs, wrong_integrity in (
            ("integrity", {}, "sha512-unexpected"),
            ("members", {"path": "../README.md"}, None),
            ("identity", {"version": "0.0.0"}, None),
        ):
            with self.subTest(error=error):
                source, digest = self.pack_swc(**kwargs)
                with self.assertRaisesRegex(ValueError, error):
                    unpack_swc(source, candidate, wrong_integrity or digest)
                self.assertFalse(candidate.exists())
        source, digest = self.pack_swc()
        evidence = unpack_swc(source, candidate, digest)
        self.assertEqual(evidence["binarySha256"], hashlib.sha256((candidate / SWC_BINARY).read_bytes()).hexdigest())
        self.assertEqual(inspect_tree(self.tree)["installedManifestCount"], 2)

    def test_lockfile_change_is_rejected(self):
        candidate = self.tree / "package-lock.json"
        candidate.write_text('{"packages":{}}', encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "lockfile SHA-256"):
            lock_entries(candidate)

    def test_build_container_cannot_pull_or_use_external_network(self):
        with patch("build_without_sharp.os.getuid", return_value=1000, create=True), \
                patch("build_without_sharp.os.getgid", return_value=1000, create=True):
            install = container_args(self.tree, "bridge", INSTALL)
            build = container_args(self.tree, "none", BUILD)
        self.assertIn("--omit=optional --ignore-scripts", install[-1])
        self.assertEqual(build[build.index("--network") + 1], "none")
        self.assertIn("--pull=never", build)
        self.assertIn("loadBindings()", build[-1])
        self.assertIn("NEXT_IGNORE_INCORRECT_LOCKFILE=1", build)


if __name__ == "__main__":
    unittest.main()
