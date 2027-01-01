"""Environment checks for the kit."""

import shutil
import sys
from pathlib import Path

from va_claim_prep.paths import kit_root, originals_dir, redacted_dir, rules_dir


def _try_import(name):
    try:
        __import__(name)
        return True, ""
    except Exception as e:
        return False, str(e)


def run_check(root=None, claude_which=None):
    """Return (ok, lines). Does not print."""
    root = Path(root) if root else kit_root()
    lines = []
    ok = True

    py_ok = sys.version_info >= (3, 10)
    lines.append(
        f"Python {sys.version.split()[0]}: "
        + ("ok" if py_ok else "need 3.10 or newer")
    )
    if not py_ok:
        ok = False

    tess = shutil.which("tesseract")
    if tess:
        lines.append(f"Tesseract: found at {tess}")
    else:
        lines.append("Tesseract: not found. Scanned pages cannot be redacted.")
        ok = False

    for label, mod in (
        ("pymupdf", "pymupdf"),
        ("pytesseract", "pytesseract"),
        ("pillow", "PIL"),
        ("numpy", "numpy"),
    ):
        imported, err = _try_import(mod)
        if imported:
            lines.append(f"{label}: ok")
        else:
            # Older PyMuPDF installs may only expose the fitz name.
            if label == "pymupdf":
                imported, err = _try_import("fitz")
                if imported:
                    lines.append("pymupdf: ok (imported as fitz)")
                    continue
            lines.append(f"{label}: missing ({err})")
            ok = False

    which = claude_which if claude_which is not None else shutil.which
    claude = which("claude")
    if claude:
        lines.append(f"Claude Code: found at {claude}")
    else:
        lines.append("Claude Code: not found. Analysis still needs it later.")

    lines.append(f"Kit folder: {root}")
    lines.append(f"Originals folder: {originals_dir(root)}")
    lines.append(f"Redacted folder: {redacted_dir(root)}")
    rules = rules_dir(root)
    if rules.is_dir():
        lines.append(f"Rating schedule folder: {rules}")
    else:
        lines.append("Rating schedule folder: not downloaded yet")

    return ok, lines


def print_check(root=None):
    ok, lines = run_check(root=root)
    print("Setup check")
    for line in lines:
        print(f"  {line}")
    if ok:
        print("Required tools for redaction are present.")
        return 0
    print("Fix the missing items above before redacting real records.")
    return 1
