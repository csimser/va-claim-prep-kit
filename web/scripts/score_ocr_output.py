#!/usr/bin/env python3
"""Score a flattened OCR output PDF against the 99 synthetic cases."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

import test_redact as tr  # noqa: E402
import redact  # noqa: E402


def main():
    path = Path(sys.argv[1])
    fitz, pytesseract, Image, _draw, have_tess = redact.load_deps()
    if not have_tess:
        raise SystemExit("tesseract is required to score OCR output")
    pages = tr.ocr_pages_text(fitz, pytesseract, Image, path)
    cases = tr.build_cases()
    groups = {}
    misses = []
    ok = 0
    for i, (group, desc, line, secret) in enumerate(cases):
        remaining = redact.norm(pages[i]) if i < len(pages) else ""
        caught = redact.norm(secret) not in remaining
        sev = tr.SEVERITY_NAMES[(i + 1) % len(tr.SEVERITY_NAMES)]
        bucket = groups.setdefault(sev, [0, 0])
        bucket[1] += 1
        if caught:
            bucket[0] += 1
            ok += 1
        else:
            misses.append({"group": group, "desc": desc, "severity": sev, "secret": secret})
    print(json.dumps({
        "caught": ok,
        "total": len(cases),
        "bySeverity": {k: {"caught": v[0], "total": v[1]} for k, v in groups.items()},
        "misses": misses,
        "nativeTesseract": "score uses the system tesseract only to read the flattened output",
    }))


if __name__ == "__main__":
    main()
