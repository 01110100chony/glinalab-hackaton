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


def repack(source, destination):
    with source.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != UPSTREAM_SHA256:
            raise ValueError("Next upstream archive digest mismatch")

    manifest_found = False
    with tarfile.open(source, "r|gz") as upstream, tarfile.open(destination, "x:", format=tarfile.PAX_FORMAT) as package:
        for member in upstream:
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
    if not manifest_found:
        raise ValueError("Next package lacks a manifest")


def materialize(root, upstream):
    lock = json.loads((root / "package-lock.json").read_bytes())
    next_entry = lock["packages"]["node_modules/next"]
    app = lock["packages"]["apps/web"]
    if (app["dependencies"]["next"] != "file:../../" + PACKAGE
            or next_entry["version"] != "16.4.6" or next_entry["license"] != "MIT"
            or next_entry["resolved"] != "file:" + PACKAGE
            or "sharp" in next_entry["optionalDependencies"]):
        raise ValueError("Lockfile does not select the approved Next variant")
    expected = next_entry["integrity"]
    destination = root / PACKAGE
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
        repack(upstream, candidate)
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
