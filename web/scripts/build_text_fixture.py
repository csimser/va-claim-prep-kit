#!/usr/bin/env python3
"""Write the 99-page text-layer fixture PDF used by the browser tests."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

import test_redact as tr  # noqa: E402
import redact  # noqa: E402


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "web" / "test_output" / "fixture_text.pdf")
    out.parent.mkdir(parents=True, exist_ok=True)
    fitz, *_ = redact.load_deps()
    tr.build_text_pdf(fitz, tr.build_cases(), out)
    print(out)


if __name__ == "__main__":
    main()
