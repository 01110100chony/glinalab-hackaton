#!/usr/bin/env python3
"""Prepare an upload context for an eligible Q10 artifact without deploying it."""

import argparse
from pathlib import Path
import re
import shutil

from prerelease import NODE_IMAGE, verify_promotion_pair


def prepare(candidate, source, destination):
    if not re.fullmatch(r"[0-9a-f]{40}", candidate):
        raise ValueError("Informe o SHA completo e minúsculo do candidato.")
    verify_promotion_pair(candidate, source)
    destination.mkdir(mode=0o700)
    for name in ("release-report.json", "runtime.tar"):
        shutil.copyfile(source / name, destination / name)
    verify_promotion_pair(candidate, destination)

    (destination / "Dockerfile").write_text(
        f'FROM {NODE_IMAGE}\n'
        f'LABEL org.opencontainers.image.revision="{candidate}"\n'
        'ENV HOSTNAME=0.0.0.0 NODE_ENV=production NEXT_TELEMETRY_DISABLED=1\n'
        'ADD runtime.tar /opt/lapllace/\n'
        'WORKDIR /opt/lapllace/runtime\n'
        'USER 65534:65534\n'
        'CMD ["node", "apps/web/server.js"]\n',
        encoding="ascii", newline="\n",
    )
    (destination / ".dockerignore").write_text("*\n!runtime.tar\n!Dockerfile\n", encoding="ascii", newline="\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument("candidate")
    parser.add_argument("source", type=Path, help="Exclusively the artifact of the successful Q10 run")
    parser.add_argument("destination", type=Path, help="A new empty upload context path")
    args = parser.parse_args()
    try:
        prepare(args.candidate, args.source, args.destination)
    except (OSError, ValueError, AttributeError) as error:
        parser.exit(1, f"Contexto de promoção recusado ({type(error).__name__}).\n")
    print("Contexto local verificado. Deploy ainda pendente.")
