"""Build one Q10 candidate with a pinned SWC and no installed sharp/libvips."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import tarfile

from prerelease import NODE_IMAGE, sha256

LOCK_SHA = "b937aaf87610a502c3e01865b5af110bbc988918f37d67bc3c215da285a590f5"
SWC = "@next/swc-linux-x64-gnu"
SWC_VERSION = "16.4.6"
SWC_PATH = "node_modules/" + SWC
SWC_BINARY = "next-swc.linux-x64-gnu.node"
SWC_FILES = {"package.json", "README.md", SWC_BINARY}
FORBIDDEN = re.compile(
    r"(?:^|/)(?:sharp|@img/sharp[^/]*|libvips[^/]*|sharp[^/]*\.(?:node|so|dll|dylib|wasm|tgz))(?=/|$)",
    re.IGNORECASE,
)
PLATFORM_CHECK = """node -e 'const assert=require("node:assert/strict");
assert.equal(process.platform + "/" + process.arch + "/" + process.version, "linux/x64/v24.14.1");
assert.ok(process.report.getReport().header.glibcVersionRuntime)'
test "$(npm --version)" = 11.11.0"""
INSTALL = PLATFORM_CHECK + "\nnpm ci --omit=optional --ignore-scripts --no-audit --no-fund"
BUILD = PLATFORM_CHECK + """
node --input-type=commonjs -e '
const assert = require("node:assert/strict");
assert.equal(require.resolve("@next/swc-linux-x64-gnu"), "/build/node_modules/@next/swc-linux-x64-gnu/next-swc.linux-x64-gnu.node");
require("@next/swc-linux-x64-gnu");
require("next/dist/build/swc").loadBindings().then(binding => assert.equal(binding.isWasm, false));
'
LAPLACE_BUILD_STANDALONE=1 npm run build
"""


def lock_entries(path):
    if sha256(path) != LOCK_SHA:
        raise ValueError("lockfile SHA-256 differs from the reviewed input")
    return json.loads(path.read_bytes())["packages"]


def unpack_swc(tar_path, destination, integrity):
    with tar_path.open("rb") as stream:
        sha512 = hashlib.file_digest(stream, "sha512").digest()
    if "sha512-" + base64.b64encode(sha512).decode("ascii") != integrity:
        raise ValueError("SWC tarball integrity mismatch")
    with tarfile.open(tar_path, "r:gz") as source:
        members = source.getmembers()
        if (len(members) != len(SWC_FILES)
                or {m.name for m in members} != {"package/" + name for name in SWC_FILES}
                or not all(m.isfile() for m in members)):
            raise ValueError("unexpected SWC tarball members")
        manifest = json.load(source.extractfile("package/package.json"))
        identity = ("name", "version", "license", "main", "os", "cpu", "libc")
        if tuple(manifest[k] for k in identity) != (
            SWC, SWC_VERSION, "MIT", SWC_BINARY, ["linux"], ["x64"], ["glibc"],
        ):
            raise ValueError("unexpected SWC manifest identity")
        with source.extractfile("package/" + SWC_BINARY) as entry:
            header = entry.read(20)
            if not (header[:6] == b"\x7fELF\x02\x01" and header[18:20] == b"\x3e\x00"):
                raise ValueError("SWC binary is not little-endian x86-64 ELF")
        destination.mkdir(parents=True)
        for name in sorted(SWC_FILES):
            with source.extractfile("package/" + name) as entry, (destination / name).open("xb") as out:
                shutil.copyfileobj(entry, out)
    return {"tarSha256": sha256(tar_path), "binarySha256": sha256(destination / SWC_BINARY)}


def inspect_tree(root):
    """Inventory physical package manifests and reject known sharp/libvips paths and aliases."""
    def unreadable(error):
        raise error

    inventory = {}
    for folder, dirs, files in root.walk(on_error=unreadable):
        for name in dirs + files:
            entry = folder / name
            path = entry.relative_to(root).as_posix()
            if FORBIDDEN.search(path):
                raise ValueError(f"sharp/libvips path in build tree: {path}")
            if path.endswith(("node_modules/next/next-swc-fallback", "node_modules/next/wasm")) or (
                "/node_modules/@next/swc-wasm-" in "/" + path
            ):
                raise ValueError(f"unexpected SWC fallback in build tree: {path}")
            if entry.is_symlink():
                if not entry.resolve(strict=True).is_relative_to(root):
                    raise ValueError(f"link leaves build tree: {path}")
                continue
            if name != "package.json" or not entry.is_file():
                continue
            manifest = json.loads(entry.read_bytes())
            if FORBIDDEN.search(manifest.get("name", "")):
                raise ValueError(f"sharp/libvips package identity at: {path}")
            if "node_modules/" in path:
                inventory[path] = sha256(entry)
    if "node_modules/next/package.json" not in inventory:
        raise ValueError("Next install missing from the build tree")
    digest = hashlib.sha256(json.dumps(inventory, sort_keys=True).encode()).hexdigest()
    return {"installedManifestCount": len(inventory), "manifestInventorySha256": digest}


def container_args(source, network, script):
    return [
        "docker", "run", "--rm", "--pull=never", "--platform=linux/amd64",
        "--network", network, "--user", f"{os.getuid()}:{os.getgid()}",
        "--read-only", "--tmpfs", "/tmp:rw,nosuid,nodev,mode=1777,size=2g",
        "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
        "--mount", f"type=bind,source={source},target=/build", "--workdir", "/build",
        "--env", "HOME=/tmp", "--env", "npm_config_cache=/tmp/npm-cache",
        "--env", "npm_config_userconfig=/tmp/npm-user.conf",
        "--env", "npm_config_globalconfig=/tmp/npm-global.conf",
        "--env", "npm_config_registry=https://registry.npmjs.org/",
        "--env", "CI=1", "--env", "NEXT_TELEMETRY_DISABLED=1",
        "--env", "NEXT_DISABLE_SWC_WASM=1", "--env", "NEXT_IGNORE_INCORRECT_LOCKFILE=1",
        NODE_IMAGE, "sh", "-ec", script,
    ]


def run(candidate, checkout, output, swc_tar):
    if platform.system() != "Linux" or platform.machine() != "x86_64" or os.getuid() == 0:
        raise ValueError("use a non-root Linux x86_64 Docker executor")
    if not re.fullmatch(r"[a-f0-9]{40}", candidate) or output.is_relative_to(checkout):
        raise ValueError("use a full candidate SHA and a new output outside the checkout")
    # The control checkout can differ from the candidate. Only the archive is mounted.
    output.mkdir(mode=0o700)
    src = output / "src"
    src.mkdir()
    report = {"candidateSha": candidate, "image": NODE_IMAGE, "state": "archive"}
    try:
        archive = output / "source.tar"
        subprocess.run(
            ["git", "-C", str(checkout), "archive", "--format=tar", "-o", str(archive), candidate],
            check=True, timeout=60,
        )
        with tarfile.open(archive, "r:") as source:
            if source.pax_headers.get("comment") != candidate:
                raise ValueError("archive candidate commit mismatch")
            source.extractall(src, filter="data")
        report["sourceSha256"] = sha256(archive)
        lockfile = src / "package-lock.json"
        entries = lock_entries(lockfile)
        report["lockfileSha256"] = LOCK_SHA
        report["resolvedSharpFamily"] = sorted(p for p in entries if FORBIDDEN.search(p))
        report["state"] = "install"
        with (output / "install.log").open("wb") as log:
            subprocess.run(container_args(src, "bridge", INSTALL), check=True, timeout=600, stdout=log, stderr=log)
        lock_entries(lockfile)
        report["state"] = "verify-inputs"
        report["beforeSwc"] = inspect_tree(src)
        report["swc"] = unpack_swc(swc_tar, src / SWC_PATH, entries[SWC_PATH]["integrity"])
        report["beforeBuild"] = inspect_tree(src)
        report["state"] = "offline-build"
        with (output / "build.log").open("wb") as log:
            subprocess.run(container_args(src, "none", BUILD), check=True, timeout=900, stdout=log, stderr=log)
        report["state"] = "verify-output"
        lock_entries(lockfile)
        report["afterBuild"] = inspect_tree(src)
        if report["swc"]["binarySha256"] != sha256(src / SWC_PATH / SWC_BINARY):
            raise ValueError("build modified the verified SWC binary")
        server = src / "apps/web/.next/standalone/apps/web/server.js"
        report["standaloneEntrypointSha256"] = sha256(server)
        report["state"] = "build-and-audit-passed"
    finally:
        result = json.dumps(report, indent=2) + "\n"
        (output / "report.json").write_text(result, encoding="utf-8")
        print(result, end="")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidate")
    parser.add_argument("checkout", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("swc_tar", type=Path)
    args = parser.parse_args()
    run(args.candidate, args.checkout.resolve(), args.output.resolve(), args.swc_tar.resolve())
