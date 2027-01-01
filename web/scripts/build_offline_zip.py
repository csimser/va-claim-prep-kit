#!/usr/bin/env python3
"""Build the offline zip from the production web build and the launchers."""

import shutil
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "web"
DIST = WEB / "dist"
STAGE = ROOT / "offline_build"
OUT = ROOT / "offline" / "va-claim-prep-offline.zip"


def main():
    subprocess.check_call(["npm", "run", "build"], cwd=WEB)
    if STAGE.exists():
        shutil.rmtree(STAGE)
    shutil.copytree(DIST, STAGE)
    for name in ("start-linux.sh", "start-mac.command", "start-windows.bat", "README.txt"):
        shutil.copy2(ROOT / "offline" / name, STAGE / name)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    if OUT.exists():
        OUT.unlink()
    with zipfile.ZipFile(OUT, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for path in STAGE.rglob("*"):
            if path.is_file():
                zf.write(path, path.relative_to(STAGE).as_posix())
    print(OUT)


if __name__ == "__main__":
    main()
