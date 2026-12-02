from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest

from prerelease import LIMIT, SMOKE, extract_runtime, physical_summary, smoke_summary


class RuntimeArchiveTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.archive = self.root / "runtime.tar"
        self.destination = self.root / "extract"

    def pack(self, *members):
        with tarfile.open(self.archive, "w:") as archive:
            root = tarfile.TarInfo("runtime")
            root.type = tarfile.DIRTYPE
            archive.addfile(root)
            for name, data, kind in members:
                entry = tarfile.TarInfo(name)
                entry.type = kind
                if kind == tarfile.REGTYPE:
                    entry.size = len(data)
                    archive.addfile(entry, io.BytesIO(data))
                else:
                    entry.linkname = data
                    archive.addfile(entry)

    def test_preserves_bytes_and_notice(self):
        self.pack(("runtime/THIRD-PARTY-NOTICES/LICENSE", b"MIT fixture\n", tarfile.REGTYPE))
        runtime = extract_runtime(self.archive, self.destination)
        self.assertEqual((runtime / "THIRD-PARTY-NOTICES/LICENSE").read_bytes(), b"MIT fixture\n")

    def test_rejects_unsafe_paths_before_writing(self):
        for name in ("other/package.json", "runtime/../secrets", "runtime/.env.local",
                     "runtime/.npmrc", "runtime/server.js.map", "runtime/local.sqlite"):
            with self.subTest(name=name):
                self.pack((name, b"fixture", tarfile.REGTYPE))
                with self.assertRaises(ValueError):
                    extract_runtime(self.archive, self.destination)
                self.assertFalse(self.destination.exists())

    def test_rejects_duplicate_members_and_children_of_aliases(self):
        first = ("runtime/alias", "assets", tarfile.SYMTYPE)
        for duplicate in (first, ("runtime/alias/member", b"data", tarfile.REGTYPE)):
            self.pack(first, duplicate)
            with self.assertRaises(ValueError):
                extract_runtime(self.archive, self.destination)
            self.assertFalse(self.destination.exists())

    def test_rejects_link_outside_runtime(self):
        for link in ("../outside", "/etc/passwd", "C:/outside"):
            self.pack(("runtime/alias", link, tarfile.SYMTYPE))
            with self.assertRaises(ValueError):
                extract_runtime(self.archive, self.destination)
            self.assertFalse(self.destination.exists())

    def test_summary_omits_raw_content(self):
        fixture = {
            "platform": "linux", "arch": "x64", "inventorySha256": "a" * 64, "contentSha256": "b" * 64,
            "packageCount": 1, "notices": [], "fonts": [], "native": [], "reviewedAttributions": [],
            "findings": [{"code": "unknown-component", "path": "private/path"}, {"code": "\nunsafe"}],
        }
        report = physical_summary(fixture)
        self.assertEqual(report["findings"], {"other": 1, "unknown-component": 1})
        self.assertNotIn("private/path", json.dumps(report))
        fixture["platform"] = "win32"
        with self.assertRaises(ValueError):
            physical_summary(fixture)

    def test_attribution_evidence_distinguishes_empty_missing_and_private_values(self):
        from prerelease import attribution_evidence, sha256
        marker = self.root / "node_modules/client-only/index.js"
        marker.parent.mkdir(parents=True)
        marker.touch()
        server = self.root / "apps/web/server.js"
        server.parent.mkdir(parents=True)
        server.write_text('const nextConfig = {"cacheHandlers":{"demo":"private/path"},"experimental":{"optimizeCss":false}};\n')
        evidence = attribution_evidence(self.root)
        self.assertEqual(evidence["sha256"]["node_modules/client-only/index.js"], sha256(marker))
        self.assertIsNone(evidence["sha256"]["node_modules/client-only/error.js"])
        self.assertEqual(evidence["configuration"], {"customCacheHandlers": True, "optimizeCss": False})
        self.assertNotIn("private/path", json.dumps(evidence))

    def test_attribution_byte_matches_require_exact_sets_and_notice_digests(self):
        from unittest.mock import patch
        from prerelease import CONTROL, attribution_evidence, sha256

        def write(path, data=b"fixture"):
            target = self.root / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            return target

        marker = write("node_modules/client-only/index.js", b"")
        write("node_modules/client-only/package.json")
        bundle = write("node_modules/next/dist/compiled/next-server/app.js")
        notice = write("THIRD-PARTY-NOTICES/q10/notices/next-server@16.4.6/demo/LICENSE")
        bundle_pin = {"bundles": {"app.js": {"sha256": sha256(bundle)}}}
        notice_pin = {"notices": [{"path": "demo/LICENSE", "sha256": sha256(notice)}]}
        original = Path.read_bytes

        def read_bytes(path):
            if path == CONTROL / "infra/q10/next-server-map-inventory.json":
                return json.dumps(bundle_pin).encode()
            if path == CONTROL / "infra/q10/next-server-attribution-evidence.json":
                return json.dumps(notice_pin).encode()
            return original(path)

        with patch.object(Path, "read_bytes", read_bytes):
            evidence = attribution_evidence(self.root)["byteMatches"]
            self.assertEqual(evidence, {"clientOnly": False, "nextServerBundles": True, "nextServerNotices": True})
            bundle.write_bytes(b"different")
            evidence = attribution_evidence(self.root)["byteMatches"]
            self.assertFalse(evidence["nextServerBundles"])
            self.assertTrue(evidence["nextServerNotices"])
            bundle.write_bytes(b"fixture")
            notice.write_bytes(b"different")
            evidence = attribution_evidence(self.root)["byteMatches"]
            self.assertTrue(evidence["nextServerBundles"])
            self.assertFalse(evidence["nextServerNotices"])
            write(str(bundle.parent.relative_to(self.root)) + "/extra.js")
            marker.write_bytes(b"unexpected")
            evidence = attribution_evidence(self.root)["byteMatches"]
            self.assertEqual(evidence, {"clientOnly": False, "nextServerBundles": False, "nextServerNotices": False})

    def test_next_server_attribution_requires_the_react_loadable_notice(self):
        from prerelease import CONTROL, attribution_evidence

        versioned = CONTROL / "infra/q10/notices/next-server@16.4.6"
        expected = json.loads((CONTROL / "infra/q10/next-server-attribution-evidence.json").read_bytes())["notices"]
        staged = self.root / "THIRD-PARTY-NOTICES/q10/notices/next-server@16.4.6"
        for row in expected:
            path = staged / row["path"]
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes((versioned / row["path"]).read_bytes())
        notice = staged / "adaptations/react-loadable@5.5.0/LICENSE"
        self.assertTrue(attribution_evidence(self.root)["byteMatches"]["nextServerNotices"])
        notice.unlink()
        self.assertFalse(attribution_evidence(self.root)["byteMatches"]["nextServerNotices"])

    def test_smoke_observations_require_the_restart_result(self):
        log = json.dumps(SMOKE, separators=(",", ":")) + f"\nq10-memory {LIMIT} 1234 0\nraw message"
        report = smoke_summary(log)
        self.assertEqual(report, {"http": SMOKE, "memory": {"limitBytes": LIMIT, "peakBytes": 1234, "oomKills": 0}})
        self.assertNotIn("http", smoke_summary(log.replace('"afterRestart":503', '"afterRestart":201')))
        self.assertNotIn("memory", smoke_summary(log.replace("1234", "undefined")))

    def test_promotion_pair_requires_the_eligible_sha_and_exact_tar(self):
        from prerelease import PHASES, sha256, verify_promotion_pair

        candidate = "a" * 40
        self.archive.write_bytes(b"tar from the successful pre-release")
        report_path = self.root / "release-report.json"
        report = {"eligible": True, "candidateSha": candidate, "phases": dict.fromkeys(PHASES, "passed"),
                  "runtimeTarSha256": sha256(self.archive),
                  "nextServerConditions": {"candidateSha": candidate, "tarSha256": sha256(self.archive), "findings": []}}

        def save(value):
            report_path.write_text(json.dumps(value), encoding="utf8")

        save(report)
        verify_promotion_pair(candidate, self.root)
        for override in ({"eligible": False}, {"candidateSha": "b" * 40}, {"nextServerConditions": None},
                         {"phases": {**report["phases"], "physical": "failed"}},
                         {"nextServerConditions": {**report["nextServerConditions"], "tarSha256": "b" * 64}}):
            save({**report, **override})
            with self.assertRaises(ValueError):
                verify_promotion_pair(candidate, self.root)
        save(report)
        self.archive.write_bytes(b"different tar")
        with self.assertRaises(ValueError):
            verify_promotion_pair(candidate, self.root)
        self.archive.unlink()
        with self.assertRaises(ValueError):
            verify_promotion_pair(candidate, self.root)

    def test_source_failure_reports_step_without_stderr(self):
        from unittest.mock import patch
        from prerelease import prerelease

        candidate = "a" * 40
        checkout = self.root / "checkout"
        checkout.mkdir()

        def runner(args, *, cwd, env, stdout, stderr, timeout, check):
            if args[0] == "git":
                stdout.write((candidate + "\n").encode())
            elif args[0] == "node":
                stdout.write(b"linux/x64/v24.14.1\n")
            else:
                self.assertEqual(args, ["npm", "--version"])
                stderr.write(b"private stderr")
                return subprocess.CompletedProcess(args, 1)
            return subprocess.CompletedProcess(args, 0)

        with patch("prerelease.platform.system", return_value="Linux"), \
                patch("prerelease.platform.machine", return_value="x86_64"), \
                patch("prerelease.subprocess.run", side_effect=runner), \
                redirect_stdout(io.StringIO()) as printed:
            report = prerelease(candidate, checkout, self.root / "out")
        self.assertFalse(report["eligible"])
        self.assertEqual(report["sourceStep"], "npm")
        self.assertEqual(report["phases"]["source"], "failed")
        self.assertEqual(set(report["phases"].values()), {"failed", "skipped"})
        self.assertNotIn("private stderr", printed.getvalue())

    def test_lockfile_and_physical_fail_independently_and_materialization_gates_install(self):
        from unittest.mock import patch
        from prerelease import prerelease, sha256

        candidate = "a" * 40
        checkout = self.root / "checkout"
        checkout.mkdir()

        for failed_gate in ("lockfile", "physical", "materialize", "next-server"):
            with self.subTest(gate=failed_gate):
                output = self.root / failed_gate

                def runner(args, *, cwd, env, stdout, stderr, timeout, check):
                    name = Path(stdout.name).stem
                    if name == "source":
                        stdout.write((candidate + "\n").encode())
                    elif name == "node":
                        stdout.write(b"linux/x64/v24.14.1\n")
                    elif name == "npm":
                        user = Path(env["npm_config_userconfig"])
                        glob = Path(env["npm_config_globalconfig"])
                        self.assertNotEqual(user, glob)
                        self.assertEqual(user.parent, output)
                        self.assertEqual(glob.parent, output)
                        self.assertEqual(user.read_bytes(), b"")
                        self.assertEqual(glob.read_bytes(), b"")
                        stdout.write(b"11.11.0\n")
                    elif name == "git-archive":
                        with tarfile.open(output / "source.tar", "w:", pax_headers={"comment": candidate}) as tar:
                            for file in ("package-lock.json", "scripts/smoke-web-runtime.mjs"):
                                info = tarfile.TarInfo(file)
                                info.size = 2
                                tar.addfile(info, io.BytesIO(b"{}"))
                    elif name == "materialize":
                        self.assertEqual(args, ["python3", "-B", "scripts/materialize-next.py"])
                        if failed_gate != name:
                            archive = cwd / "vendor" / "next-16.4.6-no-sharp.tar"
                            archive.parent.mkdir()
                            archive.write_bytes(b"verified Next distribution")
                    elif name == "install":
                        self.assertTrue((cwd / "vendor" / "next-16.4.6-no-sharp.tar").is_file())
                    elif name == "stage":
                        target = Path(args[-1])
                        target.mkdir()
                        (target / "runtime-inventory.json").write_text("{}")
                    elif name == "next-server-externals":
                        self.assertEqual(args[-3], "--runtime-evidence")
                        self.assertEqual(Path(args[-2]), cwd / "node_modules/next")
                        self.assertEqual(Path(args[-1]), output / "extracted" / "runtime")
                        stdout.write(b'{"callsByBundle":{},"resolvedFiles":{}}')
                    elif name == "physical":
                        self.assertEqual(Path(args[-2]), output / "extracted" / "runtime")
                        report = {
                            "platform": "linux", "arch": "x64", "contentSha256": "b" * 64,
                            "inventorySha256": sha256(Path(args[-2]) / "runtime-inventory.json"),
                            "packageCount": 1, "notices": [], "fonts": [], "native": [], "reviewedAttributions": [],
                            "findings": [{"code": "unknown-component"}] if failed_gate == name else [],
                        }
                        stdout.write(json.dumps(report).encode())
                    elif name == "next-server":
                        checked_candidate, checked_tar, report_path = args[-3:]
                        self.assertEqual(checked_candidate, candidate)
                        self.assertEqual(Path(checked_tar), output / "runtime.tar")
                        input_report = json.loads(Path(report_path).read_bytes())
                        digest = sha256(Path(checked_tar))
                        self.assertEqual(input_report["candidateSha"], candidate)
                        self.assertEqual(input_report["runtimeTarSha256"], digest)
                        findings = ["literal-externals-or-owners"] if failed_gate == name else []
                        stdout.write(json.dumps({"candidateSha": candidate, "tarSha256": digest, "findings": findings}).encode())
                    elif name == "smoke":
                        self.assertEqual(args[args.index("--memory") + 1], str(LIMIT))
                        self.assertEqual(args[args.index("--network") + 1], "none")
                        line = json.dumps(SMOKE, separators=(",", ":")) + f"\nq10-memory {LIMIT} 1234 0\n"
                        stdout.write(line.encode())
                    return subprocess.CompletedProcess(args, int(name == failed_gate))

                with patch("prerelease.platform.system", return_value="Linux"), \
                        patch("prerelease.platform.machine", return_value="x86_64"), \
                        patch("prerelease.subprocess.run", side_effect=runner), \
                        redirect_stdout(io.StringIO()):
                    report = prerelease(candidate, checkout, output)
                self.assertFalse(report["eligible"])
                self.assertNotIn("sourceStep", report)
                self.assertEqual(report["phases"][failed_gate], "failed")
                if failed_gate == "materialize":
                    self.assertEqual(report["phases"]["install"], "skipped")
                    self.assertEqual(report["phases"]["physical"], "skipped")
                    self.assertNotIn("nextDistributionSha256", report)
                    continue
                self.assertEqual(report["phases"]["materialize"], "passed")
                self.assertEqual(report["nextDistributionSha256"], sha256(output / "src/vendor/next-16.4.6-no-sharp.tar"))
                self.assertEqual(report["phases"]["physical" if failed_gate == "lockfile" else "lockfile"], "passed")
                self.assertEqual(report["phases"]["smoke"], "passed")
                self.assertEqual(report["phases"]["memory"], "passed")
                self.assertEqual(report["nextServerExternals"], {
                    "status": "passed", "evidence": {"callsByBundle": {}, "resolvedFiles": {}},
                })

if __name__ == "__main__":
    unittest.main()
