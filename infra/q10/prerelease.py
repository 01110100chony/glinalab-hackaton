#!/usr/bin/env python3
"""Prepare and verify one exact Linux release candidate without publishing it."""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import platform
import re
import shutil
import subprocess
import sys
import tarfile

NODE_IMAGE = "node@sha256:e484ae3f1e3c378021c967fd42254f343c302a9263e412280eac32bf5bca7008"
LIMIT = 512 * 1024 * 1024
SMOKE = {"health": 200, "index": 200, "staticChunk": 200, "lease": 201, "afterRestart": 503}
PHASES = ("source", "lockfile", "materialize", "install", "build", "stage", "archive", "physical", "next-server", "smoke", "memory")
CONTROL = Path(__file__).resolve().parents[2]
SENSITIVE = re.compile(r"(?i)(?:^|/)(?:\.git|\.npmrc|\.env(?:\.[^/]+)?|[^/]+\.(?:map|pem|key|pfx|p12|keystore|sqlite(?:-(?:wal|shm|journal))?))(?:/|$)")
SHA256 = re.compile(r"[a-f0-9]{64}")

SMOKE_IN_CONTAINER = """
set -eu
test "$(node -p 'process.platform + "/" + process.arch + "/" + process.version')" = linux/x64/v24.14.1
test "$(cat /sys/fs/cgroup/memory.max)" = 536870912
test "$(cat /sys/fs/cgroup/memory.swap.max)" = 0
cd /runtime
node /smoke.mjs /runtime
printf 'q10-memory %s %s %s\\n' "$(cat /sys/fs/cgroup/memory.max)" \
  "$(cat /sys/fs/cgroup/memory.peak)" "$(awk '$1 == "oom_kill" { print $2 }' /sys/fs/cgroup/memory.events)"
"""


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify_promotion_pair(candidate, output):
    archive = output / "runtime.tar"
    report_path = output / "release-report.json"
    if any(path.is_symlink() or not path.is_file() for path in (archive, report_path)):
        raise ValueError("promotion requires two regular files")
    report = json.loads(report_path.read_bytes())
    archive_digest = sha256(archive)
    if (report.get("eligible") is not True or report.get("candidateSha") != candidate
            or report.get("phases") != dict.fromkeys(PHASES, "passed")
            or report.get("runtimeTarSha256") != archive_digest
            or report.get("nextServerConditions") != {"candidateSha": candidate, "tarSha256": archive_digest, "findings": []}):
        raise ValueError("promotion pair does not match the eligible candidate")


def extract_runtime(archive, destination):
    """Check all member paths before extraction and reject aliases to other roots."""
    with tarfile.open(archive, "r:") as source:
        entries = {}
        for item in source:
            name = item.name
            parts = name.split("/")
            if (parts[0] != "runtime" or any(part in ("", ".", "..") for part in parts)
                    or any(char in name for char in ("\\", ":", "\n", "\r"))
                    or SENSITIVE.search(name) or name in entries):
                raise ValueError("runtime archive member rejected")
            if not (item.isdir() or item.isfile() or item.issym()):
                raise ValueError("runtime archive member type rejected")
            entries[name] = item
        if "runtime" not in entries or not entries["runtime"].isdir():
            raise ValueError("runtime archive root missing")
        for name, item in entries.items():
            path = PurePosixPath(name)
            for parent in path.parents:
                ancestor = entries.get(str(parent))
                if ancestor and not ancestor.isdir():
                    raise ValueError("runtime member has non-directory ancestor")
            if item.issym():
                target = item.linkname
                if not target or "\\" in target or ":" in target or PurePosixPath(target).is_absolute():
                    raise ValueError("runtime link target rejected")
                # A path inside the extraction directory can still leave its runtime subtree.
                resolved = (destination / path.parent / target).resolve()
                if not resolved.is_relative_to(destination / "runtime"):
                    raise ValueError("runtime link leaves its subtree")
        destination.mkdir()
        source.extractall(destination, filter="data")
    runtime = destination / "runtime"
    for member in entries.values():
        if member.issym():
            target = (destination / member.name).resolve(strict=True)
            if not target.is_relative_to(runtime):
                raise ValueError("runtime link resolves outside its subtree")
    return runtime


def smoke_summary(log):
    result = {}
    for line in log.splitlines():
        if line == json.dumps(SMOKE, separators=(",", ":")):
            result["http"] = SMOKE
        match = re.fullmatch(r"q10-memory ([0-9]+) ([0-9]+) ([0-9]+)", line)
        if match:
            limit, peak, oom_kills = map(int, match.groups())
            result["memory"] = {"limitBytes": limit, "peakBytes": peak, "oomKills": oom_kills}
    return result


def attribution_evidence(runtime):
    # Only fixed public component names and digests leave the runner.
    bundles = json.loads((CONTROL / "infra/q10/next-server-map-inventory.json").read_bytes())["bundles"]
    notices = json.loads((CONTROL / "infra/q10/next-server-attribution-evidence.json").read_bytes())["notices"]
    next_review = json.loads((CONTROL / "infra/q10/next-server-review.json").read_bytes())
    marker_root = "node_modules/client-only"
    embedded_marker_root = "node_modules/next/dist/compiled/client-only"
    bundle_root = "node_modules/next/dist/compiled/next-server"
    notice_root = "THIRD-PARTY-NOTICES/q10/notices/next-server@16.4.6"
    marker = {
        "package.json": "4d6342705767832f299b9a59c28e4275bcf02db19472732f93f67d979441df8f",
        "index.js": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    }
    expected = {f"{marker_root}/{name}": digest for name, digest in marker.items()}
    expected.update({f"{bundle_root}/{name}": row["sha256"] for name, row in bundles.items()})
    notice_expected = {f"{notice_root}/{row['path']}": row["sha256"] for row in notices}
    expected.update(notice_expected)
    expected.update({f"THIRD-PARTY-NOTICES/q10/notices/{name}": digest
                     for name, digest in next_review["bundles"][bundle_root]["notices"].items()})
    digests = {}
    marker_evidence_paths = [f"{marker_root}/error.js", f"{marker_root}/LICENSE", "node_modules/next/package.json",
                             "node_modules/styled-jsx/dist/index/index.js"]
    marker_evidence_paths.extend(f"{embedded_marker_root}/{name}" for name in ("package.json", "index.js", "error.js", "LICENSE"))
    for name in sorted([*expected, *marker_evidence_paths]):
        path = runtime / name
        if not path.resolve().is_relative_to(runtime.resolve()):
            raise ValueError("invalid attribution path")
        digests[name] = sha256(path) if not path.is_symlink() and path.is_file() else None

    def exact_files(directory, names):
        root = runtime / directory
        return (root.is_dir() and not root.is_symlink()
                and {path.name for path in root.iterdir()} == set(names)
                and all(digests[f"{directory}/{name}"] == expected[f"{directory}/{name}"] for name in names))

    result = {"sha256": digests, "byteMatches": {
        "clientOnly": exact_files(marker_root, marker),
        "nextServerBundles": exact_files(bundle_root, bundles),
        "nextServerNotices": all(digests[path] == digest for path, digest in notice_expected.items()),
    }}
    server = runtime / "apps/web/server.js"
    if server.is_file():
        for line in server.read_text(encoding="utf8").splitlines():
            if line.startswith("const nextConfig = "):
                try:
                    config = json.loads(line.removeprefix("const nextConfig = ").rstrip(";"))
                    result["configuration"] = {
                        "customCacheHandlers": bool(config.get("cacheHandler") or config.get("cacheHandlers")),
                        "optimizeCss": bool(config.get("experimental", {}).get("optimizeCss")),
                    }
                except (ValueError, AttributeError):
                    pass
                break
    return result


def physical_summary(report):
    if report["platform"] != "linux" or report["arch"] != "x64":
        raise ValueError("physical report is not Linux x64")
    result = {}
    for key in ("inventorySha256", "contentSha256"):
        value = report[key]
        if not isinstance(value, str) or not SHA256.fullmatch(value):
            raise ValueError("invalid runtime digest")
        result[key] = value
    if not isinstance(report["packageCount"], int) or report["packageCount"] <= 0:
        raise ValueError("invalid package count")
    result["packageCount"] = report["packageCount"]
    for key in ("notices", "fonts", "native", "reviewedAttributions"):
        result[key] = len(report[key])
    result["clientBoundaryReviewed"] = any(
        item.get("path") == "node_modules/client-only/package.json" and item.get("name") == "@lapllace/client-boundary"
        for item in report["reviewedAttributions"]
    )
    codes = (item["code"] for item in report["findings"])
    result["findings"] = dict(sorted(Counter(
        code if isinstance(code, str) and re.fullmatch(r"[a-z0-9-]{1,64}", code) else "other"
        for code in codes
    ).items()))
    return result


def prerelease(candidate, checkout, output):
    if not re.fullmatch(r"[0-9a-f]{40}", candidate):
        raise ValueError("expected a full lowercase Git SHA")
    output = output.resolve()
    checkout = checkout.resolve()
    if output.is_relative_to(checkout):
        raise ValueError("output must be outside the candidate checkout")
    output.mkdir(mode=0o700)
    raw = output / "private-logs"
    raw.mkdir(mode=0o700)
    for name in ("home", "tmp", "src"):
        (output / name).mkdir(mode=0o700)
    # npm records config paths by source and rejects loading the same path twice.
    user_config = output / "npm-user.conf"
    global_config = output / "npm-global.conf"
    for config in (user_config, global_config):
        config.touch(mode=0o600, exist_ok=False)
    src = output / "src"
    phases = {name: "skipped" for name in PHASES}
    report = {"candidateSha": candidate, "target": "linux/x64", "phases": phases}
    env = {
        "PATH": os.environ["PATH"], "HOME": str(output / "home"), "TMPDIR": str(output / "tmp"),
        "LANG": "C.UTF-8", "CI": "true", "NEXT_TELEMETRY_DISABLED": "1",
        "npm_config_cache": str(output / "npm-cache"),
        "npm_config_userconfig": str(user_config), "npm_config_globalconfig": str(global_config),
        "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull,
    }

    def command(name, args, cwd=src, timeout=600, extra_env=None):
        with (raw / (name + ".log")).open("wb") as out, (raw / (name + ".stderr")).open("wb") as err:
            try:
                return subprocess.run(args, cwd=cwd, env=env | (extra_env or {}),
                                      stdout=out, stderr=err, timeout=timeout, check=False).returncode
            except (OSError, subprocess.TimeoutExpired):
                return 1

    def phase(name, args, **kwargs):
        code = command(name, args, **kwargs)
        phases[name] = "passed" if code == 0 else "failed"
        return code == 0

    active = "source"
    try:
        phases[active] = "failed"
        report["sourceStep"] = "platform"
        if platform.system() != "Linux" or platform.machine() != "x86_64":
            return report
        report["sourceStep"] = "checkout"
        if (command("source", ["git", "rev-parse", "HEAD"], cwd=checkout) != 0
                or (raw / "source.log").read_text().strip() != candidate):
            return report
        report["sourceStep"] = "node"
        if (command("node", ["node", "-p", 'process.platform + "/" + process.arch + "/" + process.version']) != 0
                or (raw / "node.log").read_text().strip() != "linux/x64/v24.14.1"):
            return report
        report["sourceStep"] = "npm"
        if (command("npm", ["npm", "--version"]) != 0
                or (raw / "npm.log").read_text().strip() != "11.11.0"):
            return report
        report.update(node="24.14.1", npm="11.11.0")
        report["sourceStep"] = "git-archive"
        source_tar = output / "source.tar"
        if command("git-archive", ["git", "archive", "--format=tar", f"--output={source_tar}", candidate], cwd=checkout) != 0:
            return report
        report["sourceStep"] = "archive-content"
        with tarfile.open(source_tar, "r:") as source:
            if source.pax_headers.get("comment") != candidate:
                raise ValueError("archive commit mismatch")
            source.extractall(src, filter="data")
        report["sourceSha256"] = sha256(source_tar)
        report["lockfileSha256"] = sha256(src / "package-lock.json")
        phases["source"] = "passed"
        del report["sourceStep"]

        phase("lockfile", ["npm", "run", "licenses:check"])
        active = "materialize"
        if not phase(active, ["python3", "-B", "scripts/materialize-next.py"]):
            return report
        report["nextDistributionSha256"] = sha256(src / "vendor" / "next-16.4.6-no-sharp.tar")
        active = "install"
        if not phase(active, ["npm", "ci", "--no-audit", "--no-fund"]):
            return report
        active = "build"
        if not phase(active, ["npm", "run", "build"], extra_env={"LAPLACE_BUILD_STANDALONE": "1", "LAPLACE_BUILD_SHA": candidate}):
            return report
        active = "stage"
        staged = output / "runtime"
        if not phase(active, ["node", "scripts/stage-web-runtime.mjs", str(staged)]):
            return report
        active = "archive"
        archive = output / "runtime.tar"
        with tarfile.open(archive, "w:", dereference=False) as target:
            target.add(staged, arcname="runtime")
        report["runtimeTarSha256"] = sha256(archive)
        runtime = extract_runtime(archive, output / "extracted")
        report["attributionEvidence"] = attribution_evidence(runtime)
        phases[active] = "passed"

        # Report literal external resolutions from the four pinned bundles without publishing the tar.
        probe_result = command("next-server-externals", [
            "node", str(CONTROL / "infra/q10/inspect-next-server.mjs"), "--runtime-evidence",
            str(src / "node_modules/next"), str(runtime),
        ], timeout=60)
        report["nextServerExternals"] = {"status": "failed"}
        if probe_result == 0:
            try:
                evidence = json.loads((raw / "next-server-externals.log").read_bytes())
            except (OSError, ValueError):
                pass
            else:
                report["nextServerExternals"] = {"status": "passed", "evidence": evidence}

        active = "physical"
        result = command(active, ["node", str(CONTROL / "infra/q10/check-runtime.mjs"), str(runtime), str(src)])
        phases[active] = "failed"
        try:
            physical = physical_summary(json.loads((raw / "physical.log").read_text(encoding="utf-8")))
        except (OSError, ValueError, TypeError, KeyError):
            physical = None
        if physical:
            report["physical"] = physical
            if (result == 0 and not physical["findings"]
                    and physical["inventorySha256"] == sha256(runtime / "runtime-inventory.json")):
                phases[active] = "passed"

        active = "next-server"
        condition_input = raw / "next-server-input.json"
        condition_input.write_text(json.dumps(report), encoding="utf-8")
        code = command(active, ["node", str(CONTROL / "infra/q10/next-server-final-conditions.mjs"),
                                candidate, str(archive), str(condition_input)], timeout=30)
        phases[active] = "failed"
        try:
            conditions = json.loads((raw / "next-server.log").read_bytes())
        except (OSError, ValueError):
            pass
        else:
            report["nextServerConditions"] = conditions
            if code == 0 and conditions == {"candidateSha": candidate, "tarSha256": report["runtimeTarSha256"], "findings": []}:
                phases[active] = "passed"

        active = "smoke"
        probe = output / "smoke.mjs"
        shutil.copyfile(src / "scripts/smoke-web-runtime.mjs", probe)
        smoke_code = command(active, [
            "docker", "run", "--rm", "--platform", "linux/amd64", "--network", "none",
            "--memory", str(LIMIT), "--memory-swap", str(LIMIT),
            "--read-only", "--tmpfs", "/tmp:rw,nosuid,nodev,mode=1777,size=64m",
            "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", "65534:65534",
            "--mount", f"type=bind,source={runtime},target=/runtime,readonly",
            "--mount", f"type=bind,source={probe},target=/smoke.mjs,readonly",
            NODE_IMAGE, "sh", "-c", SMOKE_IN_CONTAINER,
        ], timeout=120)
        observation = smoke_summary((raw / "smoke.log").read_text(encoding="utf-8", errors="replace"))
        report.update(observation)
        phases[active] = "passed" if smoke_code == 0 and "http" in observation else "failed"
        measured = observation.get("memory")
        phases["memory"] = "passed" if (
            smoke_code == 0 and measured and measured["limitBytes"] == LIMIT
            and 0 < measured["peakBytes"] <= LIMIT and measured["oomKills"] == 0
        ) else "failed"
        return report
    except (OSError, ValueError, RuntimeError, tarfile.TarError):
        phases[active] = "failed"
        return report
    finally:
        report["eligible"] = all(state == "passed" for state in phases.values())
        (output / "release-report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(report, indent=2))


def main():
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument("--verify-promotion", action="store_true")
    parser.add_argument("candidate")
    parser.add_argument("output", type=Path)
    parser.add_argument("checkout", type=Path, nargs="?")
    args = parser.parse_args()
    if args.verify_promotion:
        if args.checkout is not None or not re.fullmatch(r"[0-9a-f]{40}", args.candidate):
            parser.error("promotion verification expects a full SHA and the output directory")
        try:
            verify_promotion_pair(args.candidate, args.output)
        except (OSError, ValueError, AttributeError):
            print("Q10 promotion pair rejected", file=sys.stderr)
            return 1
        return 0
    if args.checkout is None:
        parser.error("the candidate checkout is required")
    return 0 if prerelease(args.candidate, args.checkout, args.output)["eligible"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
