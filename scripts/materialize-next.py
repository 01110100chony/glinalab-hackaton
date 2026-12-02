"""Materialize the pinned Next distribution used by npm ci."""

import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import tarfile
from tempfile import TemporaryDirectory
from urllib.request import urlopen

UPSTREAM = "https://registry.npmjs.org/next/-/next-16.4.6.tgz"
UPSTREAM_SHA256 = "954cc114e2e4f57464f6d2f6640ec9b7a8e493ad4373c692b2d37d135da2806a"
UPSTREAM_MANIFEST_SHA256 = "ed29e68845a44d4cd30518dd0df0554fcf6f6ada99b81f4e8798d26dc6964f82"
DERIVATIVE_MANIFEST_SHA256 = "12e87f3f92b0cebab7fac137e83ca9517cceb552e8dfa464e0ba92b0a302f7b4"
PACKAGE = "vendor/next-16.4.6-no-sharp.tar"
MARKER_PACKAGE = "vendor/lapllace-client-boundary.tar"
MARKER_FILES = ("LICENSE", "error.js", "index.js", "package.json")
NEXT_MARKER = "package/dist/compiled/client-only/"
MANIFEST_ENTRY = "package/package.json"
MAX_UPSTREAM_BYTES = 51 * 1024 * 1024


def sri(path):
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha512").digest()
    return "sha512-" + base64.b64encode(digest).decode("ascii")


def download(path):
    with urlopen(UPSTREAM, timeout=45) as response, path.open("xb") as output:
        if response.geturl() != UPSTREAM:
            raise ValueError("Unexpected Next download origin")
        remaining = MAX_UPSTREAM_BYTES
        while chunk := response.read(1024 * 1024):
            remaining -= len(chunk)
            if remaining < 0:
                raise ValueError("Next download exceeds the approved size bound")
            output.write(chunk)


def add_marker(archive, prefix, marker):
    for name in MARKER_FILES:
        payload = (marker / name).read_bytes()
        member = tarfile.TarInfo(prefix + name)
        member.size = len(payload)
        member.mode = 0o644
        archive.addfile(member, io.BytesIO(payload))


def repack(source, destination, marker):
    with source.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != UPSTREAM_SHA256:
            raise ValueError("Next upstream archive digest mismatch")

    manifest_found = False
    marker_members = set()
    with tarfile.open(source, "r|gz") as upstream, tarfile.open(destination, "x:", format=tarfile.PAX_FORMAT) as package:
        for member in upstream:
            if member.name.startswith(NEXT_MARKER):
                if not member.isfile() or member.name in marker_members:
                    raise ValueError("Unexpected upstream client marker")
                marker_members.add(member.name)
                continue
            content = upstream.extractfile(member) if member.isfile() else None
            if member.name == MANIFEST_ENTRY:
                if manifest_found or content is None:
                    raise ValueError("Next manifest is missing or duplicated")
                payload = content.read()
                if hashlib.sha256(payload).hexdigest() != UPSTREAM_MANIFEST_SHA256:
                    raise ValueError("Next upstream manifest digest mismatch")
                manifest = json.loads(payload)
                if manifest["optionalDependencies"].pop("sharp") != "^0.35.5":
                    raise ValueError("Unexpected Next sharp dependency")
                payload = (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode()
                if hashlib.sha256(payload).hexdigest() != DERIVATIVE_MANIFEST_SHA256:
                    raise ValueError("Next derivative manifest digest mismatch")
                member.size = len(payload)
                content = io.BytesIO(payload)
                manifest_found = True
            package.addfile(member, content)
        if marker_members != {NEXT_MARKER + name for name in ("error.js", "index.js", "package.json")}:
            raise ValueError("Upstream client marker inventory changed")
        add_marker(package, NEXT_MARKER, marker)
    if not manifest_found:
        raise ValueError("Next package lacks a manifest")


def materialize(root, upstream):
    lock = json.loads((root / "package-lock.json").read_bytes())
    next_entry = lock["packages"]["node_modules/next"]
    app = lock["packages"]["apps/web"]
    marker_entry = lock["packages"]["node_modules/client-only"]
    if (lock["packages"][""]["dependencies"]["client-only"] != "file:" + MARKER_PACKAGE
            or marker_entry["name"] != "@lapllace/client-boundary" or marker_entry["version"] != "1.0.0"
            or marker_entry["license"] != "MIT" or marker_entry["resolved"] != "file:" + MARKER_PACKAGE
            or any(path.endswith("/node_modules/client-only") for path in lock["packages"])):
        raise ValueError("Lockfile does not select the reviewed client boundary")
    if (app["dependencies"]["next"] != "file:../../" + PACKAGE
            or next_entry["version"] != "16.4.6" or next_entry["license"] != "MIT"
            or next_entry["resolved"] != "file:" + PACKAGE
            or "sharp" in next_entry["optionalDependencies"]):
        raise ValueError("Lockfile does not select the approved Next variant")
    expected = next_entry["integrity"]
    destination = root / PACKAGE
    marker = root / "vendor/client-boundary"
    marker_archive = root / MARKER_PACKAGE
    if marker_archive.is_symlink() or marker_archive.parent.is_symlink():
        raise ValueError("Client boundary output path must not be a symlink")
    if not marker_archive.exists():
        with TemporaryDirectory(prefix="marker-", dir=marker_archive.parent) as temp:
            candidate = Path(temp) / "candidate.tar"
            with tarfile.open(candidate, "x:", format=tarfile.PAX_FORMAT) as archive:
                add_marker(archive, "package/", marker)
            if sri(candidate) != marker_entry["integrity"]:
                raise ValueError("Client boundary differs from lockfile integrity")
            marker_archive.hardlink_to(candidate)
    if not marker_archive.is_file() or sri(marker_archive) != marker_entry["integrity"]:
        raise ValueError("Existing client boundary tar differs from lockfile integrity")
    if destination.is_symlink() or destination.parent.is_symlink():
        raise ValueError("Next output path must not be a symlink")
    if destination.exists():
        if not destination.is_file() or sri(destination) != expected:
            raise ValueError("Existing Next tar differs from lockfile integrity")
        return
    destination.parent.mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="next-", dir=destination.parent) as temp:
        work = Path(temp)
        if upstream is None:
            upstream = work / "upstream.tgz"
            download(upstream)
        candidate = work / "candidate.tar"
        repack(upstream, candidate, marker)
        if sri(candidate) != expected:
            raise ValueError("Next variant differs from lockfile integrity")
        # Publish only a complete verified file, without replacing an existing path.
        destination.hardlink_to(candidate)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--source", type=Path, help="Use a local copy of the pinned npm upstream archive")
    args = parser.parse_args()
    materialize(args.root.resolve(), args.source)
    print("Next 16.4.6 package verified against lockfile integrity.")
