#!/usr/bin/env python3
"""Build the single-file offline HTML release artifact."""

import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "web"
BUILT = WEB / "test_output" / "va-claim-prep.html"
OUT = ROOT / "offline" / "va-claim-prep.html"


def main():
    subprocess.check_call(["node", "scripts/build_single_html.mjs"], cwd=WEB)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(BUILT, OUT)
    print(OUT, OUT.stat().st_size)


if __name__ == "__main__":
    main()
