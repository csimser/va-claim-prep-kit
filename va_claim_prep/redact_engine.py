#!/usr/bin/env python3
"""
redact_engine.py: interactive PDF redaction for medical records.

This file contains no personal information.
Every identifier is typed in at runtime, held in memory only, and is never
written to disk, logged, or embedded in the output. The script makes no
network calls.

It locates its own folder and creates the two folders it needs next to
itself. There are no paths to edit.

Reads : <folder containing this script>/originals/*.pdf   (read-only)
Writes: <folder containing this script>/redacted_output/*.pdf

Runs on Windows, macOS, and Linux/WSL. It needs Python 3, Tesseract, and
the pip packages listed in REDACT_README.md.

Usage:  python3 redact.py
        va-claim-prep redact
"""

import io
import os
import re
import sys
import math
import getpass
import textwrap
import unicodedata
import itertools
from pathlib import Path
from datetime import date

# ---------------------------------------------------------------------------
# Self-setup. Nothing here to edit.
#
# The script finds its own location and puts both folders next to itself, so
# it works from any directory on any operating system. Copy redact.py wherever
# you like. The folders follow it.
#
#     <wherever redact.py lives>/
#         redact.py
#         originals/          <- you put your PDFs here
#         redacted_output/    <- results land here
#
# Both folders are created automatically on the first run.
# ---------------------------------------------------------------------------

from va_claim_prep.paths import kit_root

SCRIPT_DIR = str(kit_root())

BASE_DIR   = Path(SCRIPT_DIR)
INPUT_DIR  = BASE_DIR / "originals"
OUTPUT_DIR = BASE_DIR / "redacted_output"


# ---------------------------------------------------------------------------
# Optional tuning. The defaults are what the accuracy numbers in
# REDACT_README.md were measured with. The script runs correctly without
# changing any of these.
#
# No personal data here.
# ---------------------------------------------------------------------------

# A page is sent through OCR if it has no extractable text at all, or if it
# has very little text AND a large image covering it. Low character count
# alone is NOT enough -- a short genuine text page (a policy handout, a lab
# result stub) must not be misclassified as a scan.
TEXT_PAGE_MIN_CHARS = 100
SCAN_IMAGE_COVERAGE = 0.40  # fraction of the page an image must cover

OCR_DPI            = 300    # OCR accuracy; 300 is the sweet spot for tesseract
OCR_MIN_CONF       = 30     # discard OCR words below this confidence
BOX_PADDING_PT     = 1.5    # grow each black box slightly to cover glyph edges

# --- OCR preprocessing (see preprocess_for_ocr) ----------------------------
# Poor-quality typed scans were a real source of misses. Cleaning the raster
# before tesseract sees it is the single highest-leverage fix.
OCR_PREPROCESS     = True
OCR_PRE_GRAYSCALE  = True
# Global contrast stretching is OFF by default and that is deliberate. On a
# document page ~97% of pixels are background, so autocontrast's percentile
# endpoints both sit inside the paper -- the stretch spreads paper GRAIN
# across the full range, and the local threshold below then faithfully
# resolves that amplified grain into speckle. Measured on the fixtures it
# was the single biggest cause of OCR going backwards. Sauvola is already
# locally adaptive, so it needs no help with contrast.
# Turn these on only if you also turn OCR_PRE_BINARIZE off.
OCR_PRE_AUTOCONTRAST = False
OCR_PRE_CONTRAST   = 1.0    # >1.0 boosts contrast; 1.0 disables
OCR_PRE_DENOISE    = True   # 3x3 median; kills scanner speckle
# Binarization uses Sauvola (local, per neighborhood), never global Otsu.
# A document page is ~97% background, so its histogram is not bimodal and
# a global threshold lands inside the background noise distribution --
# measured on the fixtures, that turns a faint-but-readable scan into a
# field of black speckle and destroys the OCR result. Sauvola thresholds
# against the local mean and standard deviation instead, so pale text on
# clean paper stays text and clean paper stays blank.
OCR_PRE_BINARIZE   = True
OCR_SAUVOLA_WINDOW = 41     # odd; roughly 2-3x the stroke height at OCR_DPI
OCR_SAUVOLA_K      = 0.2    # higher = more conservative about calling ink
# If binarization produces an implausible amount of ink the result is junk,
# so it is discarded and the grayscale image is used instead.
OCR_BIN_MAX_INK    = 0.35
OCR_BIN_MIN_INK    = 0.0002
OCR_PRE_DESKEW     = True
OCR_DESKEW_MAX_DEG = 4.0    # search +/- this many degrees
OCR_DESKEW_STEP    = 0.25
OCR_DESKEW_MIN_DEG = 0.20   # below this, don't bother resampling

# Each scanned page is OCR'd once per entry here and the hits are unioned.
# An entry is (image_source, psm):
#   "pre" = the cleaned image from preprocess_for_ocr, "raw" = plain grayscale
#   psm 3 = automatic page segmentation, psm 6 = one uniform block of text
#
# Image source and PSM are separate knobs on purpose. Measured on the
# degraded fixtures in test_redact.py, psm 3 hugely outperforms psm 6 on
# sparse or noisy layouts, so psm 3 is the default on both image sources;
# cleaning helps on some pages and hurts on others, which is exactly why
# both are run. psm 6 is cheap (~2s vs ~26s) if you want to add it back for
# dense tabular forms:  OCR_PASSES = [("pre", 3), ("raw", 3), ("pre", 6)]
OCR_PASSES = [
    ("pre", 3),
    ("raw", 3),
]
OCR_LOW_CONF_PAGE  = 65     # mean word confidence below this flags the page

# --- Fuzzy matching --------------------------------------------------------
# Levenshtein distance 1 against the entered name/ID values, so OCR misreads
# ("rn" -> "m", "5" -> "S") still get caught. Deliberately conservative.
FUZZY_ENABLED      = True
FUZZY_MIN_LEN      = 5      # never fuzzy-match an ID key shorter than this
FUZZY_NAME_MIN_LEN = 4      # name parts are allowed one character shorter
FUZZY_MAX_WINDOW   = 3      # names and IDs are at most a few tokens
# Distance 1 alone cannot catch the commonest OCR failure of all, "rn" read
# as "m" -- that is two edits. Folding known confusable glyph groups to a
# canonical form catches it without loosening the distance budget. Applied
# only to all-alphabetic targets, so SSNs and IDs are untouched by it.
FUZZY_CONFUSABLES  = True
# Only these target categories are fuzzy-eligible. Dates are excluded on
# purpose: distance 1 from a DOB hits every neighboring date in the chart.
FUZZY_LABEL_PREFIXES = ("name", "extra-name", "ssn", "edipi", "addr-street",
                        "addr-city")

# Flattening rasterizes every output page so nothing survives underneath the
# black boxes -- no text objects, no annotations, no hidden layers.
FLATTEN_OUTPUT     = True
FLATTEN_DPI        = 200
FLATTEN_JPEG_Q     = 80
FLATTEN_GRAYSCALE  = False  # True roughly halves output size on scanned records

SANITIZE_FILENAMES = True   # strip entered identifiers out of output filenames
SKIP_EXISTING      = False  # True = resume a partial run
MAX_WINDOW         = 6      # longest multi-word phrase the matcher will join
MIN_KEY_CHARS      = 5      # reject match keys shorter than this as unsafe
MIN_NAME_CHARS     = 4      # name parts may go one shorter than MIN_KEY_CHARS

# Name parts that are also ordinary English or clinical words. Matching one
# of these as a whole word is CORRECT per the matching rule but will also
# black out every innocent use ("gray matter", "no acute distress"), so the
# script stops and asks rather than silently shredding the record.
COMMON_WORD_NAMES = {
    "gray", "grey", "brown", "white", "black", "green", "young", "long",
    "short", "small", "best", "rich", "moody", "chest", "mole", "back",
    "bone", "cross", "hall", "hill", "wood", "stone", "park", "bell",
    "drew", "will", "may", "june", "april", "mark", "rose", "lily", "iris",
    "colon", "sharp", "strong", "tender", "gross", "flat", "plain", "case",
    "ford", "fields", "field", "waters", "rivers", "banks", "price", "cost",
    "days", "weeks", "bill", "art", "dean", "major", "minor", "senior",
}

# --- Generic (no personal data) pattern toggles ----------------------------
GENERIC_PHONE      = True
GENERIC_PHONE_BARE10 = True  # bare 10-digit runs; catches unformatted numbers
GENERIC_ZIP        = True    # \b\d{5}(-\d{4})?\b -- see note in the report:
                             # this WILL also hit unrelated 5-digit numbers.

MONTHS = ["January", "February", "March", "April", "May", "June",
          "July", "August", "September", "October", "November", "December"]

# Street-word equivalences, used to generate address spellings. Not personal
# data -- just a dictionary of postal abbreviations.
STREET_EQUIV = [
    ("st", "street"), ("rd", "road"), ("ave", "avenue"), ("dr", "drive"),
    ("ln", "lane"), ("blvd", "boulevard"), ("ct", "court"), ("cir", "circle"),
    ("pl", "place"), ("ter", "terrace"), ("pkwy", "parkway"),
    ("hwy", "highway"), ("apt", "apartment"), ("ste", "suite"),
    ("n", "north"), ("s", "south"), ("e", "east"), ("w", "west"),
    ("ne", "northeast"), ("nw", "northwest"), ("se", "southeast"),
    ("sw", "southwest"),
]
_STREET_MAP = {}
for _a, _b in STREET_EQUIV:
    _STREET_MAP.setdefault(_a, set()).update({_a, _b})
    _STREET_MAP.setdefault(_b, set()).update({_a, _b})


# ---------------------------------------------------------------------------
# Disclaimer
#
# Printed in full at the start of every run, before anything else happens,
# so it is seen even on the first run with empty folders, and again at the
# end after the summary. Keep the meaning and the acknowledgement gate.
# ---------------------------------------------------------------------------

DISCLAIMER = """\
================================================================================
Read this first
================================================================================

What this tool does:
This script looks for typed or printed personal information (names, SSN,
DOD ID, date of birth, phone numbers, addresses) in medical record PDFs
and redacts matches. On the synthetic test fixtures shipped with this kit,
the matcher and text-layer PDF checks currently catch 99 of 99 cases.
That figure is a fixture result. It is not a measurement on real records.

What it does not do:
  - It does not guarantee complete redaction. Running this script does not
    make a document safe to share.
  - It cannot read handwriting. Handwritten names, notes, or signatures
    are not redacted. You have to cover those yourself.
  - It can miss typed text on poor-quality scans where OCR cannot read the
    text, and it can miss stamps, barcodes, letterhead, member IDs, QR
    codes, and other people's information.
  - You are responsible for the final result. Open and visually inspect
    every page of every output file before sharing, uploading, or sending
    it to anyone. A single missed page is a full disclosure of private
    information.

Privacy, and where the data goes:
  - This redaction script runs on the local computer. The information you
    enter and the documents it processes are not transmitted to the
    internet, a server, or a third party. Reading, OCR, matching, and
    redaction happen on the machine only.
  - The information you type when prompted is held in memory for that run
    only. It is never written to disk or saved.
  - This privacy statement covers this script only. If you later feed
    records into an online service or AI tool, that is a separate action
    that may transmit data. Redact and check the output first.

Not legal advice:
This tool helps prepare documents. It does not replace an accredited
Veterans Service Officer (VSO) or an attorney. For denied or complex
claims, seek qualified help.

No warranty:
Provided as-is, with no warranty of any kind. The author is not
responsible for personal information this tool fails to redact. You are
responsible for checking all output before sharing it.

By running this script you acknowledge that you are responsible for
checking the output before sharing it.
================================================================================"""

# Repeated inside the end-of-run summary block.
HANDWRITING_REMINDER = ("Reminder: this did not catch handwriting and is not "
                        "guaranteed complete. Open and check every page "
                        "yourself before sharing.")

ACK_PHRASE = "I UNDERSTAND"
ACK_ATTEMPTS = 3


def print_disclaimer():
    """Print the disclaimer verbatim."""
    print()
    print(DISCLAIMER)
    print()


def require_acknowledgement(reader=input):
    """Refuse to go any further until the user types the acknowledgement.

    Nothing has happened at this point -- no folders read, no files opened --
    so exiting is free and a typo costs only a re-run.
    """
    for _ in range(ACK_ATTEMPTS):
        try:
            ans = reader(f'Type {ACK_PHRASE} to continue: ').strip()
        except EOFError:
            ans = ""
        if ans.upper() == ACK_PHRASE:
            print()
            return True
        print(f'  You must type exactly: {ACK_PHRASE}')
    print("\nNot acknowledged. Exiting without processing anything.")
    return False


# ---------------------------------------------------------------------------
# Platform helpers
#
# The script itself is fully cross-platform. The only OS-specific thing it
# ever does is print an EXTRA path hint for WSL users, because a folder
# inside WSL is not visible at its Linux path from Windows File Explorer.
# ---------------------------------------------------------------------------

def running_under_wsl():
    """True only when this is Linux running inside Windows Subsystem for Linux."""
    if os.environ.get("WSL_DISTRO_NAME") or os.environ.get("WSL_INTEROP"):
        return True
    try:
        with open("/proc/version", "r", encoding="utf-8", errors="ignore") as fh:
            return "microsoft" in fh.read().lower()
    except OSError:
        return False


def windows_path_for_wsl(path):
    """The same folder written the way Windows File Explorer understands it.

    Two cases:
      - the folder lives inside the WSL filesystem  -> \\\\wsl.localhost\\<distro>\\...
      - the folder lives on a mounted Windows drive -> C:\\...
    Returns None if it cannot be worked out.
    """
    p = str(Path(path).resolve())

    mnt = re.match(r"^/mnt/([a-zA-Z])(/.*)?$", p)
    if mnt:
        drive = mnt.group(1).upper()
        rest = (mnt.group(2) or "").replace("/", "\\")
        return f"{drive}:{rest}" if rest else f"{drive}:\\"

    distro = os.environ.get("WSL_DISTRO_NAME")
    if not distro:
        try:
            with open("/etc/os-release", "r", encoding="utf-8",
                      errors="ignore") as fh:
                for line in fh:
                    if line.startswith("NAME="):
                        distro = line.split("=", 1)[1].strip().strip('"')
                        break
        except OSError:
            pass
    if not distro:
        return None
    return "\\\\wsl.localhost\\" + distro + p.replace("/", "\\")


def ensure_folders():
    """Create the input and output folders next to the script if missing.

    Returns (input_dir, output_dir).
    """
    INPUT_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    return INPUT_DIR, OUTPUT_DIR


def report_empty_input(input_dir):
    """Tell the user exactly where to put their PDFs, then stop."""
    print("=" * 72)
    print("  No PDF documents found")
    print("=" * 72)
    print()
    print("  This folder has been created for you and is empty:")
    print()
    print(f"    {input_dir}")

    if running_under_wsl():
        win = windows_path_for_wsl(input_dir)
        if win:
            print()
            print("  You are running under WSL. To reach that same folder from")
            print("  Windows, paste this into the File Explorer address bar:")
            print()
            print(f"    {win}")

    print()
    print("  Put your PDF documents in the folder above, then run this script")
    print("  again.")
    print()


# ---------------------------------------------------------------------------
# Generic patterns -- contain no personal data and always apply.
#
# Entries are (compiled_regex, label, single_token_only).
#
# single_token_only exists because the matcher joins a word window with no
# separator: two adjacent 5-digit numbers would fuse into a fake 10-digit
# "phone", and two adjacent short numbers into a fake ZIP. Patterns that are
# nothing but a run of digits are therefore restricted to one token.
#
# ORDER MATTERS: the FMP-composite forms are listed before the bare SSN so a
# window holding "123-45-6789/20" is labelled as the composite and the whole
# thing is boxed, rather than matching the SSN alone and leaving "/20" bare.
# ---------------------------------------------------------------------------

_FMP_SEP = r"[\s/\-]?"

# Field labels that introduce a social security number on military and VA
# forms. SSAN is the older term and still appears on legacy records.
_SSN_LABEL = (r"(?i)\b(?:SPONSOR|SPONSORS|SPONSOR'S|SVC|SERVICE|MBR|MEMBER|"
              r"PT|PATIENT|EMPLOYEE|VET|VETERAN)?[\s/.\-]{0,3}SS(?:AN|N)")

def _build_generic_patterns():
    pats = [
        # -- SSN with a Family Member Prefix in either position ------------
        (re.compile(r"(?<!\d)\d{2}" + _FMP_SEP + r"\d{3}-\d{2}-\d{4}(?!\d)"),
         "SSN-pattern+fmp", False),
        (re.compile(r"(?<!\d)\d{3}-\d{2}-\d{4}" + _FMP_SEP + r"\d{2}(?!\d)"),
         "SSN-pattern+fmp", False),

        # -- SSN ------------------------------------------------------------
        (re.compile(r"\d{3}-\d{2}-\d{4}"), "SSN-pattern", False),
        (re.compile(r"[X*x#]{3}-[X*x#]{2}-\d{4}"), "masked-SSN", False),

        # -- labelled SSN, including the fused no-whitespace case ----------
        # Older military records write SPONSOR SSN / SPONSOR/SSN / SSAN /
        # SVC SSN, and OCR frequently fuses the label, the colon and the
        # digits into a single token. The digits are matched here WITHOUT
        # requiring separators, and with an optional 2-digit FMP on either
        # side, so the whole label+number blob is boxed as one unit.
        (re.compile(_SSN_LABEL + r"[:#/\s.\-]{0,3}(?:\d{2}[\s/\-]?)?"
                    r"\d{3}[\s\-]?\d{2}[\s\-]?\d{4}(?:[\s/\-]?\d{2})?(?!\d)"),
         "SSN-labeled", False),
    ]

    if GENERIC_PHONE:
        pats += [
            # DSN / military dialling, with or without the 3-digit prefix
            (re.compile(r"(?i)\bDSN[:#\s]{0,3}(?:\d{3}[\s.\-]?)?\d{3}[\s.\-]?\d{4}"),
             "phone-DSN", False),
            # (XXX) XXX-XXXX  -- the space often vanishes when tokens are joined
            (re.compile(r"(?<![\d\-])(?:\+?1[\s.\-]?)?\(\d{3}\)\s?\d{3}[\s.\-]?\d{4}(?![\d\-])"),
             "phone", False),
            # XXX-XXX-XXXX and XXX.XXX.XXXX
            (re.compile(r"(?<![\d\-.])(?:\+?1[\s.\-]?)?\d{3}[.\-]\d{3}[.\-]\d{4}(?![\d\-])"),
             "phone", False),
            # +1 XXX XXX XXXX (explicit country code, any separator)
            (re.compile(r"(?<![\d\-])\+1[\s.\-]?\d{3}[\s.\-]?\d{3}[\s.\-]?\d{4}(?![\d\-])"),
             "phone", False),
        ]
        if GENERIC_PHONE_BARE10:
            # Bare 10-digit run. Single token only -- see note above.
            pats.append((re.compile(r"(?<!\d)\d{10}(?!\d)"), "phone-10digit", True))

    if GENERIC_ZIP:
        pats.append((re.compile(r"\b\d{5}(?:-\d{4})?\b"), "zip-generic", True))

    return pats


GENERIC_PATTERNS = _build_generic_patterns()

EMAIL_PATTERN = re.compile(
    r"[A-Za-z0-9]+(?:\s*[._%+\-]\s*[A-Za-z0-9]+)*\s*"
    r"(?:@|\(\s*at\s*\)|\[\s*at\s*\])\s*"
    r"[A-Za-z0-9]+(?:\s*[.\-]\s*[A-Za-z0-9]+)+",
    re.I,
)


def configure_generic_patterns():
    """Rebuild the generic pattern list after changing a toggle."""
    global GENERIC_PATTERNS
    GENERIC_PATTERNS = _build_generic_patterns()


# ---------------------------------------------------------------------------
# Dependency check
# ---------------------------------------------------------------------------

def load_deps():
    missing = []
    fitz = pytesseract = Image = ImageDraw = None
    try:
        import pymupdf as fitz
    except ImportError:
        try:
            import fitz  # older PyMuPDF import name
        except ImportError:
            missing.append("pymupdf")
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        missing.append("pillow")
    try:
        import pytesseract
    except ImportError:
        missing.append("pytesseract")

    if missing:
        print("Missing Python packages: " + ", ".join(missing))
        print("\n  Install Tesseract for your OS, then install the Python packages.")
        print("  Ubuntu / WSL: sudo apt install -y tesseract-ocr python3-venv")
        print("  Mac:          brew install tesseract")
        print("  Then:         python3 -m pip install -r requirements.txt")
        print("  See SETUP_GUIDE.md for the virtualenv steps.\n")
        sys.exit(1)

    have_tesseract = True
    try:
        pytesseract.get_tesseract_version()
    except Exception:
        have_tesseract = False

    return fitz, pytesseract, Image, ImageDraw, have_tesseract


# ---------------------------------------------------------------------------
# Normalization + matching
# ---------------------------------------------------------------------------

def norm(s):
    """Fold to a comparison key: lowercase alphanumerics only.

    This makes 'Doe, Jane' and 'DOE  JANE' and 'Doe,Jane' all collapse to
    the same key, and makes '123-45-6789' and '123456789' identical -- so
    separators, casing and punctuation drift in OCR output stop mattering.

    It is also what makes FMP handling cheap: '20/123-45-6789',
    '20 123456789', '20-123456789' and '20123456789' all fold to the single
    key '20123456789', so one pattern covers every separator.
    """
    s = unicodedata.normalize("NFKD", s)
    return "".join(c.lower() for c in s if c.isalnum())


def norm_cs(s):
    """Same fold, but case-preserving. Used only for the opt-in
    case-sensitive matching of common-word name parts."""
    s = unicodedata.normalize("NFKD", s)
    return "".join(c for c in s if c.isalnum())


def digits_of(s):
    """Every digit in the string, in order, with everything else dropped."""
    return "".join(c for c in s if c.isdigit())


def dob_variants(y, m, d):
    """Every common rendering of one date. No date is hard-coded -- y/m/d
    come from what the user typed at the prompt.

    Case is irrelevant: norm() lowercases, so 'JUN', 'Jun' and 'jun' all
    fold to the same key.
    """
    mon_full = MONTHS[m - 1]
    mon_abbr = mon_full[:3]
    v = [
        # numeric, month first
        f"{m:02d}/{d:02d}/{y}", f"{m}/{d}/{y}",
        f"{m:02d}-{d:02d}-{y}", f"{m}-{d}-{y}",
        f"{m:02d}.{d:02d}.{y}", f"{m}.{d}.{y}",
        f"{m:02d}{d:02d}{y}",                      # MMDDYYYY fused
        # numeric, year first
        f"{y}{m:02d}{d:02d}",                      # YYYYMMDD
        f"{y}-{m:02d}-{d:02d}", f"{y}/{m:02d}/{d:02d}", f"{y}.{m:02d}.{d:02d}",
        # day-month-year with a month name
        f"{d:02d} {mon_abbr} {y}", f"{d} {mon_abbr} {y}",
        f"{d:02d}-{mon_abbr}-{y}", f"{d}-{mon_abbr}-{y}",
        f"{d:02d}/{mon_abbr}/{y}",
        f"{d:02d}{mon_abbr}{y}", f"{d}{mon_abbr}{y}",   # DDMMMYYYY fused
        f"{d:02d} {mon_full} {y}", f"{d} {mon_full} {y}",
        f"{d:02d}{mon_full}{y}",
        # month-name first
        f"{mon_full} {d}, {y}", f"{mon_full} {d:02d}, {y}",
        f"{mon_full} {d} {y}",
        f"{mon_abbr} {d}, {y}", f"{mon_abbr} {d:02d}, {y}",
        f"{mon_abbr}. {d}, {y}", f"{mon_abbr}. {d:02d}, {y}",
        f"{mon_abbr} {d} {y}",
        # two-digit year, month first only
        f"{m:02d}/{d:02d}/{str(y)[2:]}",
        f"{m:02d}-{d:02d}-{str(y)[2:]}",
    ]
    # Deliberately omitted: M/D/YY forms. They normalize to as few as four
    # characters (e.g. "1/1/00" -> "1100"), which collides with ordinary
    # numbers in clinical text and causes mass false-positive redaction.
    # The MIN_KEY_CHARS floor in Targets.add() enforces this regardless.
    #
    # Also omitted: DD/MM/YYYY. On US records it would silently redact an
    # unrelated date whenever the day is 12 or lower.
    return v


def parse_dob(raw):
    raw = raw.strip()
    for pat, order in (
        (r"^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$", "mdy"),
        (r"^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$", "ymd"),
        (r"^(\d{4})(\d{2})(\d{2})$",                 "ymd"),
    ):
        mt = re.match(pat, raw)
        if mt:
            a, b, c = (int(x) for x in mt.groups())
            y, m, d = (c, a, b) if order == "mdy" else (a, b, c)
            try:
                date(y, m, d)
                return y, m, d
            except ValueError:
                return None
    return None


# Digit-for-letter substitutions a scanner actually makes, plus the
# multi-glyph groups that a single-character edit distance cannot express.
_CONF_TRANS = str.maketrans({"0": "o", "1": "l", "2": "z", "3": "e",
                             "5": "s", "6": "g", "8": "b", "9": "g"})
_CONF_PAIRS = (("rn", "m"), ("vv", "w"), ("cl", "d"), ("nn", "m"))


def confusable_key(k):
    """Canonical form that collapses look-alike glyph groups.

    'harnrner' (OCR read each 'm' as 'rn') and 'hammer' both fold to
    'hammer', so they compare equal. '5andt0n' folds to 'sandton'.
    """
    k = k.translate(_CONF_TRANS)
    for a, b in _CONF_PAIRS:
        k = k.replace(a, b)
    return k


def within_distance_1(a, b):
    """True when a and b differ by exactly one substitution, insertion or
    deletion. Linear time, no dependency on a Levenshtein library.

    Exact equality returns False -- exact matches are handled by the dict
    lookup and must not be reported as fuzzy.
    """
    la, lb = len(a), len(b)
    if abs(la - lb) > 1:
        return False

    if la == lb:
        diff = 0
        for x, y in zip(a, b):
            if x != y:
                diff += 1
                if diff > 1:
                    return False
        return diff == 1

    # one insertion / deletion: walk both, allow a single skip in the longer
    if la > lb:
        a, b, la, lb = b, a, lb, la
    i = j = skipped = 0
    while i < la and j < lb:
        if a[i] == b[j]:
            i += 1
            j += 1
        else:
            if skipped:
                return False
            skipped = 1
            j += 1
    return True


class Targets:
    """Holds the runtime-entered identifiers. Memory only -- never persisted."""

    def __init__(self):
        self.literals = []          # (raw_string, label) for reporting
        self._keys = {}             # normalized key -> label
        self._patterns = []         # (compiled regex, label) matched with fullmatch
        self._fuzzy_by_len = {}     # len -> [(key, label)]
        self._confusable = []       # [(confusable_key, label)] alpha targets
        self._digit_ids = []        # [(digit_string, label)] for containment
        self._case_keys = {}        # case-SENSITIVE key -> label
        self._name_parts = []       # substring rules for names inside longer tokens
        self.categories = []        # human-readable list of what we searched

    # -- construction -------------------------------------------------
    def add(self, raw, label, quiet=False, min_chars=None):
        if not raw:
            return False
        raw = raw.strip()
        k = norm(raw)
        floor = MIN_KEY_CHARS if min_chars is None else min_chars
        if len(k) < floor:
            if not quiet:
                print(f"    ! skipped {label!r}: too short to match safely "
                      f"(would cause mass false positives)")
            return False
        self.literals.append((raw, label))
        self._keys.setdefault(k, label)

        fuzzy_floor = (FUZZY_NAME_MIN_LEN if self._is_name(label)
                       else FUZZY_MIN_LEN)
        if FUZZY_ENABLED and len(k) >= fuzzy_floor and self._fuzzy_ok(label):
            self._fuzzy_by_len.setdefault(len(k), []).append((k, label))
            if FUZZY_CONFUSABLES and k.isalpha():
                self._confusable.append((confusable_key(k), label))
        return True

    def add_case_sensitive(self, raw, label):
        """Match only where the capitalization matches too.

        Offered for name parts that are also ordinary words: 'Gray' the
        surname gets redacted, 'gray matter' does not. Strictly less safe
        than matching every occurrence, so it is never the default.
        """
        if not raw:
            return False
        k = norm_cs(raw.strip())
        if not k:
            return False
        self.literals.append((raw.strip(), label))
        self._case_keys.setdefault(k, label)
        return True

    def add_digit_id(self, digits, label):
        """Register an identifier to be found by DIGIT CONTAINMENT.

        The matcher strips every non-digit from a token or window and asks
        whether the entered identifier appears in what is left. That is what
        catches 'SPONSOR/SSN:123456789', 'SSAN123-45-6789' and any other
        blob where OCR fused the label, punctuation or FMP into the number.
        Containment must cover the FULL 9 or 10 digit identifier -- a
        partial run never matches -- so unrelated long numbers are safe.
        """
        if digits and digits.isdigit():
            self._digit_ids.append((digits, label))

    def add_key_pattern(self, regex, label):
        """Register a regex matched (with fullmatch) against a NORMALIZED
        window key. Used for 'entered ID plus an unknown 2-digit FMP'."""
        self._patterns.append((regex, label))

    def add_category(self, name):
        if name not in self.categories:
            self.categories.append(name)

    @staticmethod
    def _fuzzy_ok(label):
        return any(label.startswith(p) for p in FUZZY_LABEL_PREFIXES)

    @staticmethod
    def _is_name(label):
        return label.startswith("name") or label.startswith("extra-name")

    # -- lookup -------------------------------------------------------
    def lookup(self, key):
        lab = self._keys.get(key)
        if lab is not None:
            return lab
        for regex, label in self._patterns:
            if regex.fullmatch(key):
                return label
        return None

    def lookup_case(self, ckey):
        return self._case_keys.get(ckey)

    def add_name_substring(self, part, label, mode, common):
        raw = part.strip()
        key = norm(raw)
        if len(key) < 4:
            return
        self._name_parts.append((key, raw, label, mode, common))

    def substring_lookup(self, raw):
        key = norm(raw)
        ckey = norm_cs(raw)
        if not key:
            return None
        for part_key, part_raw, label, mode, common in self._name_parts:
            if len(key) <= len(part_key) or part_key not in key:
                continue
            if common and not _identifier_like(raw, key, self._name_parts, part_key):
                continue
            if mode == "capitalized":
                titled = part_raw[:1].upper() + part_raw[1:].lower()
                if norm_cs(titled) not in ckey and norm_cs(part_raw.upper()) not in ckey:
                    continue
            return label + "-inside"
        return None

    def digit_lookup(self, digits):
        """Label if the digits of this token/window CONTAIN a full entered
        identifier. Containment, not equality -- that is the whole point."""
        if not digits or not self._digit_ids:
            return None
        for ident, label in self._digit_ids:
            if len(digits) >= len(ident) and ident in digits:
                return label
        return None

    def fuzzy_lookup(self, key):
        """Return a label if key is within edit distance 1 of a fuzzy-eligible
        target. Length-bucketed so the common case is a couple of comparisons."""
        n = len(key)
        if n < FUZZY_MIN_LEN:
            return None
        for cand_len in (n - 1, n, n + 1):
            for tkey, label in self._fuzzy_by_len.get(cand_len, ()):
                if within_distance_1(key, tkey):
                    return label
        # Second chance through the confusable folding, which absorbs the
        # multi-glyph misreads (rn/m, vv/w, cl/d) that cost two edits.
        if self._confusable:
            ck = confusable_key(key)
            if len(ck) >= FUZZY_MIN_LEN:
                for tkey, label in self._confusable:
                    if abs(len(ck) - len(tkey)) > 1:
                        continue
                    if ck == tkey or within_distance_1(ck, tkey):
                        return label
        return None

    def __len__(self):
        return len(self._keys)

    def shortest(self):
        return min((len(k) for k in self._keys), default=0)


# ---------------------------------------------------------------------------
# Runtime-built target sets (FMP, names, addresses)
# ---------------------------------------------------------------------------

def add_fmp_forms(t, digits, label):
    """Match the identifier with a 2-digit Family Member Prefix attached in
    EITHER position, with any separator, including none.

    Because norm() has already stripped separators, '20/123-45-6789',
    '20 123456789', '20-123456789' and '20123456789' are all the single key
    '20123456789'. Two anchored patterns therefore cover all eight cases
    (2 positions x 4 separators).

    The patterns are anchored with fullmatch, which is what makes the
    no-separator case safe: '20123456789' only matches when the digits that
    remain after removing the two leading ones are EXACTLY the entered
    identifier. An unrelated 11-digit number cannot be caught by accident.
    """
    d = re.escape(digits)
    t.add_key_pattern(re.compile(r"\d{2}" + d), label + "+fmp")   # FMP leading
    t.add_key_pattern(re.compile(d + r"\d{2}"), label + "+fmp")   # FMP trailing


def _identifier_like(raw, key, parts, self_key):
    if re.search(r"[@\d_]", raw):
        return True
    if re.search(r"[A-Za-z0-9][.\-][A-Za-z0-9]", raw):
        return True
    return any(part_key != self_key and part_key in key for part_key, *_ in parts)


def add_name_part(t, part, label, reader):
    """Register one name part, stopping to ask when it is risky.

    Two risks, both of which destroy a record silently if ignored:
      - a very short part ("Ng", "Le") matches all over the text;
      - a part that is also an ordinary word ("Gray", "Young") matches every
        innocent clinical use of that word.
    Whole-word matching prevents SUBSTRING damage ("sleeve", "birthmark")
    but it cannot tell the surname Gray from the adjective gray -- both are
    the standalone word. So the user decides, and the safe option is default.
    """
    k = norm(part)
    if not k:
        return False

    if len(k) <= 3:
        print(f"\n    !! {part!r} is only {len(k)} characters.")
        print("       A part this short will match inside ordinary text and")
        print("       can black out large parts of the record.")
        ans = reader("       Include it anyway? [y/N] : ").strip().lower()
        if ans != "y":
            print("       skipped.")
            return False
        return t.add(part, label, quiet=True, min_chars=1)

    if k in COMMON_WORD_NAMES:
        print(f"\n    !! {part!r} is also an ordinary word.")
        print("       Matching every occurrence will also redact innocent")
        print("       uses such as clinical descriptions containing it.")
        print("       [a] redact EVERY occurrence            (safest, default)")
        print("       [c] redact only capitalized occurrences")
        print("       [s] skip this part entirely")
        ans = reader("       Choice [A/c/s] : ").strip().lower()
        if ans == "s":
            print("       skipped.")
            return False
        if ans == "c":
            t.add_case_sensitive(part[:1].upper() + part[1:], label)
            t.add_case_sensitive(part.upper(), label)
            t.add_name_substring(part, label, "capitalized", True)
            print(f"       matching {part!r} only where capitalized.")
            return True
        print("       matching every occurrence.")
        added = t.add(part, label, min_chars=MIN_NAME_CHARS)
        if added:
            t.add_name_substring(part, label, "all", True)
        return added

    added = t.add(part, label, min_chars=MIN_NAME_CHARS)
    if added:
        t.add_name_substring(part, label, "all", False)
    return added


def name_variants(first, middle, last):
    """Full-name orderings built from the parts. Many of these fold to the
    same normalized key; the Targets dict dedupes them."""
    out = []
    f, mi, l = first.strip(), middle.strip(), last.strip()
    m1 = mi[0] if mi else ""
    if f and l:
        out += [f"{l}, {f}", f"{f} {l}", f"{l} {f}", f"{l},{f}"]
        if mi:
            out += [f"{l}, {f} {mi}", f"{f} {mi} {l}",
                    f"{l}, {f} {m1}", f"{f} {m1} {l}",
                    f"{l}, {f} {m1}.", f"{f} {m1}. {l}",
                    f"{l} {f} {mi}"]
    return out


def street_variants(street):
    """Expand postal abbreviations both directions ('123 Main St' <->
    '123 Main Street'). Capped so a long address cannot explode."""
    tokens = re.split(r"(\s+)", street.strip())
    options, expandable = [], 0
    for tok in tokens:
        bare = tok.strip().strip(".,").lower()
        alts = _STREET_MAP.get(bare)
        if alts and expandable < 3:
            expandable += 1
            options.append(sorted(alts))
        else:
            options.append([tok])
    out = []
    for combo in itertools.islice(itertools.product(*options), 16):
        out.append("".join(combo))
    return out


# ---------------------------------------------------------------------------
# Window matching
# ---------------------------------------------------------------------------

def is_composite_label(label):
    """Labels for which the LONGEST match must win rather than the shortest.

    These are values whose parts are individually matchable but which must be
    boxed as a unit: an identifier and its Family Member Prefix, or a full
    'street, city, state ZIP' line. Taking the shorter match would black out
    the identifier and leave the FMP -- or the city and ZIP but not the state
    between them -- sitting in the clear beside the box.
    """
    return label.endswith("+fmp") or label.startswith("addr-combined")


def match_generic(window, joined_raw):
    """Apply the generic patterns to a word window, but only accept a match
    that genuinely SPANS the window.

    A plain search() would fire on a six-word window merely because an SSN
    sits in the last token, blacking out the five unrelated words in front
    of it. Requiring the match to begin inside the first word and end inside
    the last word makes the accepted window the minimal one covering the
    pattern -- while still tolerating punctuation stuck to a token by OCR
    (e.g. "SSN:123-45-6789.").
    """
    bounds, pos = [], 0
    for w in window:
        bounds.append((pos, pos + len(w[4])))
        pos += len(w[4])
    first_end = bounds[0][1]
    last_start = bounds[-1][0]
    single = len(window) == 1

    for pat, name, single_only in GENERIC_PATTERNS:
        if single_only and not single:
            continue
        for m in pat.finditer(joined_raw):
            if m.start() < first_end and m.end() > last_start:
                return name
    return None


def scan_words(words, targets):
    """Slide a 1..MAX_WINDOW token window over the page's words.

    Returns [(rect_tuple, label, matched_text)]. Emits one rect PER WORD
    rather than a union rect, so a name wrapping across two lines does not
    black out the whole rectangle between them.

    Match resolution at each start position, in priority order:
      1. the LONGEST window matching a composite label (see
         is_composite_label): identifier + FMP, or a full address line.
      2. otherwise the SHORTEST exact match, so a name does not swallow the
         words around it.
      3. otherwise, if nothing matched exactly, a distance-1 fuzzy match.
         Fuzzy is a fallback only, never a competitor to an exact hit.
    """
    hits = []
    n = len(words)
    for i in range(n):
        shortest = None   # (size, label)
        comp_best = None  # (size, label) -- longest composite wins
        fuzzy = None      # (size, label)

        for size in range(1, MAX_WINDOW + 1):
            if i + size > n:
                break
            window = words[i:i + size]
            joined_raw = "".join(w[4] for w in window)
            key = norm(joined_raw)
            if not key:
                continue

            label = targets.lookup(key)
            if label is None:
                label = targets.lookup_case(norm_cs(joined_raw))
            if label is None:
                # Digit containment: catches label+number fusions such as
                # "SPONSOR/SSN:123456789" that no separator-based pattern
                # can anticipate.
                label = targets.digit_lookup(digits_of(joined_raw))
            if label is None:
                label = match_generic(window, joined_raw)
            if label is None and size == 1:
                label = targets.substring_lookup(window[0][4])

            if label:
                if is_composite_label(label):
                    comp_best = (size, label)     # keep the longest composite
                elif shortest is None:
                    shortest = (size, label)
            elif (FUZZY_ENABLED and shortest is None and fuzzy is None
                    and size <= FUZZY_MAX_WINDOW):
                fl = targets.fuzzy_lookup(key)
                if fl:
                    fuzzy = (size, "fuzzy:" + fl)

        chosen = comp_best or shortest or fuzzy
        if not chosen:
            continue
        size, label = chosen
        window = words[i:i + size]
        text = " ".join(w[4] for w in window)
        for w in window:
            hits.append(((w[0], w[1], w[2], w[3]), label, text))
    hits.extend(_email_hits(words))
    return _dedupe_hits(hits)


def _email_hits(words):
    joined = ""
    spans = []
    for word in words:
        if joined:
            joined += " "
        start = len(joined)
        joined += word[4]
        spans.append((start, len(joined), word))
    hits = []
    for match in EMAIL_PATTERN.finditer(joined):
        for start, end, word in spans:
            if start < match.end() and end > match.start():
                hits.append(((word[0], word[1], word[2], word[3]), "email", match.group(0)))
    return hits


def _dedupe_hits(hits):
    seen = set()
    out = []
    for hit in hits:
        key = (hit[0], hit[1])
        if key in seen:
            continue
        seen.add(key)
        out.append(hit)
    return out


# ---------------------------------------------------------------------------
# OCR image preprocessing
# ---------------------------------------------------------------------------

def _boxsum(np, integral, r):
    """Sum over a (2r+1)^2 window for every pixel, from a padded integral
    image. Constant time per pixel regardless of window size."""
    h, w = integral.shape[0] - 1, integral.shape[1] - 1
    y0 = np.clip(np.arange(h) - r, 0, h)
    y1 = np.clip(np.arange(h) + r + 1, 0, h)
    x0 = np.clip(np.arange(w) - r, 0, w)
    x1 = np.clip(np.arange(w) + r + 1, 0, w)
    a = integral[np.ix_(y1, x1)]
    b = integral[np.ix_(y0, x1)]
    c = integral[np.ix_(y1, x0)]
    d = integral[np.ix_(y0, x0)]
    counts = ((y1 - y0)[:, None] * (x1 - x0)[None, :]).astype(np.float64)
    return a - b - c + d, counts


def sauvola_threshold(Image, np, arr, window=None, k=None):
    """Local adaptive threshold: T = mean * (1 + k * (std/128 - 1)).

    Unlike a global threshold this adapts to a page whose background drifts
    (shadow down one edge, coffee stain, uneven scanner lamp) and, crucially,
    leaves genuinely blank areas blank instead of thresholding their noise
    into ink.

    The threshold MAP is computed on a downscaled copy and resized back up.
    The map varies slowly by construction -- it is a windowed mean and
    standard deviation -- so this is a close approximation, and it turns a
    ~3s per page cost into ~0.3s. The comparison itself is still done at full
    resolution, so no stroke detail is lost.
    """
    window = window or OCR_SAUVOLA_WINDOW
    k = OCR_SAUVOLA_K if k is None else k

    h, w = arr.shape
    scale = max(1, int(round(max(h, w) / 900.0)))
    if scale > 1:
        small = np.asarray(
            Image.fromarray(arr, mode="L").resize(
                (max(1, w // scale), max(1, h // scale)), Image.BILINEAR),
            dtype=np.uint8)
    else:
        small = arr
    r = max(1, (window // scale) // 2)

    a = small.astype(np.float64)
    integral = np.zeros((a.shape[0] + 1, a.shape[1] + 1), dtype=np.float64)
    integral[1:, 1:] = a.cumsum(axis=0).cumsum(axis=1)
    integral2 = np.zeros_like(integral)
    integral2[1:, 1:] = (a * a).cumsum(axis=0).cumsum(axis=1)

    s1, n = _boxsum(np, integral, r)
    s2, _ = _boxsum(np, integral2, r)
    mean = s1 / n
    var = np.maximum(s2 / n - mean * mean, 0.0)
    thresh = mean * (1.0 + k * (np.sqrt(var) / 128.0 - 1.0))

    if scale > 1:
        thresh = np.asarray(
            Image.fromarray(np.clip(thresh, 0, 255).astype(np.uint8),
                            mode="L").resize((w, h), Image.BILINEAR),
            dtype=np.float64)
    return arr.astype(np.float64) > thresh


def _ink_mask(np, arr):
    """Boolean 'this pixel is probably ink' mask that works on faint scans.

    A fixed cutoff at 128 fails on a washed-out page where the darkest text
    is only slightly darker than the paper. Keying off the page's own
    distribution instead makes the estimate contrast-independent.
    """
    lo = float(np.percentile(arr, 2))
    hi = float(np.percentile(arr, 98))
    if hi - lo < 8:                 # essentially blank page
        return np.zeros(arr.shape, dtype=bool)
    return arr < (lo + 0.45 * (hi - lo))


def _estimate_skew(Image, np, img):
    """Projection-profile skew estimate.

    Text lines produce a spiky row-ink profile when they are horizontal and a
    smooth one when they are tilted, so the angle maximising the profile's
    roughness is the deskew angle. Estimated on a downsampled copy -- the
    angle does not need full resolution and this keeps it to a few ms.
    """
    w, h = img.size
    scale = min(1.0, 800.0 / max(w, 1))
    small = img.resize((max(1, int(w * scale)), max(1, int(h * scale))),
                       Image.BILINEAR) if scale < 1.0 else img

    mask = _ink_mask(np, np.asarray(small, dtype=np.uint8))
    if not mask.any():
        return 0.0
    mimg = Image.fromarray(np.where(mask, 0, 255).astype(np.uint8), mode="L")

    best_angle, best_score = 0.0, -1.0
    steps = int(OCR_DESKEW_MAX_DEG / OCR_DESKEW_STEP)
    for j in range(-steps, steps + 1):
        angle = j * OCR_DESKEW_STEP
        rot = mimg.rotate(angle, resample=Image.BILINEAR, fillcolor=255) \
            if angle else mimg
        arr = np.asarray(rot, dtype=np.uint8)
        profile = (arr < 128).sum(axis=1).astype(np.float64)
        score = float(np.sum(np.diff(profile) ** 2))
        if score > best_score:
            best_score, best_angle = score, angle
    return best_angle


def preprocess_for_ocr(Image, img):
    """Clean a rendered page so tesseract has a fighting chance on a bad scan.

    grayscale, optional contrast, median denoise, Sauvola binarize, deskew.

    Returns (processed_image, to_original) where to_original maps a box in
    PROCESSED pixel space back to ORIGINAL pixel space. Every step except
    deskew is geometry-preserving, so to_original is the identity unless the
    page was rotated.

    Each stage is a separate config flag -- this is the function to tune when
    a particular batch of scans reads badly.
    """
    from PIL import ImageOps, ImageEnhance, ImageFilter

    out = img
    if OCR_PRE_GRAYSCALE and out.mode != "L":
        out = out.convert("L")
    if OCR_PRE_AUTOCONTRAST:
        out = ImageOps.autocontrast(out, cutoff=1)
    if OCR_PRE_CONTRAST and OCR_PRE_CONTRAST != 1.0:
        out = ImageEnhance.Contrast(out).enhance(OCR_PRE_CONTRAST)
    if OCR_PRE_DENOISE:
        out = out.filter(ImageFilter.MedianFilter(size=3))

    try:
        import numpy as np
    except ImportError:
        np = None

    if OCR_PRE_BINARIZE and np is not None and out.mode == "L":
        arr = np.asarray(out, dtype=np.uint8)
        paper = sauvola_threshold(Image, np, arr)
        ink_fraction = 1.0 - (paper.sum() / paper.size)
        # Sanity guard: a page of text is a few percent ink. Anything wildly
        # outside that means the threshold latched onto noise or wiped the
        # text out, so throw the binarization away rather than hand tesseract
        # a ruined image.
        if OCR_BIN_MIN_INK <= ink_fraction <= OCR_BIN_MAX_INK:
            out = Image.fromarray(np.where(paper, 255, 0).astype(np.uint8),
                                  mode="L")

    angle = 0.0
    if OCR_PRE_DESKEW and np is not None and out.mode == "L":
        angle = _estimate_skew(Image, np, out)
        if abs(angle) < OCR_DESKEW_MIN_DEG:
            angle = 0.0
        else:
            out = out.rotate(angle, resample=Image.BICUBIC, fillcolor=255)

    if not angle:
        return out, (lambda box: box)

    # PIL rotates counter-clockwise about the centre. In image coordinates
    # (y down) the forward map is [[cos, sin], [-sin, cos]]; the inverse is
    # its transpose. Map all four corners back and take the axis-aligned
    # bounding box, then pad by the sagitta so the box still covers the word
    # after the rotation is undone.
    cx, cy = img.size[0] / 2.0, img.size[1] / 2.0
    ca, sa = math.cos(math.radians(angle)), math.sin(math.radians(angle))

    def to_original(box):
        x0, y0, x1, y1 = box
        xs, ys = [], []
        for px, py in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
            dx, dy = px - cx, py - cy
            xs.append(cx + dx * ca - dy * sa)
            ys.append(cy + dx * sa + dy * ca)
        pad = abs(math.sin(math.radians(angle))) * max(x1 - x0, y1 - y0) / 2.0 + 1
        return (min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad)

    return out, to_original


def _ocr_words(pytesseract, img, psm, to_original):
    """Run one tesseract pass. Returns (words, mean_conf, kept_count)."""
    cfg = f"--psm {psm}"
    try:
        data = pytesseract.image_to_data(
            img, config=cfg, output_type=pytesseract.Output.DICT)
    except Exception:
        return [], 0.0, 0

    words, confs = [], []
    for i in range(len(data["text"])):
        txt = data["text"][i]
        if not txt or not txt.strip():
            continue
        try:
            conf = float(data["conf"][i])
        except (TypeError, ValueError):
            conf = -1.0
        if conf >= 0:
            confs.append(conf)
        if conf < OCR_MIN_CONF:
            continue
        x, y = data["left"][i], data["top"][i]
        w, h = data["width"][i], data["height"][i]
        box = to_original((x, y, x + w, y + h))
        words.append((box[0], box[1], box[2], box[3], txt.strip()))

    mean_conf = sum(confs) / len(confs) if confs else 0.0
    return words, mean_conf, len(words)


# ---------------------------------------------------------------------------
# Per-page redaction
# ---------------------------------------------------------------------------

def redact_text_page(fitz, page, targets):
    """True redaction of the text layer: PyMuPDF removes the underlying text
    objects, it does not merely cover them."""
    words = page.get_text("words")  # (x0,y0,x1,y1, word, block, line, wordno)
    hits = scan_words(words, targets)
    for (x0, y0, x1, y1), _label, _text in hits:
        r = fitz.Rect(x0, y0, x1, y1)
        r.x0 -= BOX_PADDING_PT
        r.y0 -= BOX_PADDING_PT
        r.x1 += BOX_PADDING_PT
        r.y1 += BOX_PADDING_PT
        page.add_redact_annot(r, fill=(0, 0, 0))
    if hits:
        try:
            page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_PIXELS)
        except (AttributeError, TypeError):
            page.apply_redactions()
    return hits


def redact_ocr_page(fitz, pytesseract, Image, ImageDraw, page, targets):
    """Render the page, OCR it, black out matched word boxes in the raster,
    and replace the page content with that raster. Pixels are destroyed.

    Returns (hits, mean_conf). One pass is run per OCR_PASSES entry and the
    hits are unioned. The passes fail on different things, so the union
    catches meaningfully more on poor scans than any single pass.
    """
    zoom = OCR_DPI / 72.0
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), colorspace=fitz.csRGB)
    img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)

    identity = lambda b: b
    raw = img.convert("L")
    prepped, to_orig = (preprocess_for_ocr(Image, img) if OCR_PREPROCESS
                        else (raw, identity))

    passes = []
    for source, psm in OCR_PASSES:
        if source == "pre":
            passes.append((prepped, psm, to_orig))
        else:
            passes.append((raw, psm, identity))

    hits, confs = [], []
    for pimg, psm, pmap in passes:
        words, mean_conf, kept = _ocr_words(pytesseract, pimg, psm, pmap)
        if kept:
            confs.append(mean_conf)
        # Each pass is scanned separately: interleaving two passes' word lists
        # would build windows out of tokens that are not adjacent on the page.
        hits.extend(scan_words(words, targets))

    if hits:
        draw = ImageDraw.Draw(img)
        pad = int(BOX_PADDING_PT * zoom)
        for (x0, y0, x1, y1), _label, _text in hits:
            draw.rectangle([x0 - pad, y0 - pad, x1 + pad, y1 + pad], fill=(0, 0, 0))

    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)

    # Replace the page outright. Overlaying the redacted raster is NOT enough:
    # the original, unredacted scan would remain embedded in the file and be
    # trivially recoverable. Blanking the content stream orphans the original
    # image object, and saving with garbage=4 then discards it.
    doc = page.parent
    try:
        page.clean_contents()
        for xref in page.get_contents():
            doc.update_stream(xref, b" ")
    except Exception:
        pass
    page.insert_image(page.rect, stream=buf.getvalue())
    return hits, (max(confs) if confs else 0.0)


def page_is_scanned(page, text_len):
    """True when the page's content is pixels rather than text.

    Requires either no text at all, or very little text plus an image large
    enough to be the page body. This keeps short-but-genuine text pages out
    of the OCR path.
    """
    if text_len == 0:
        return True
    if text_len >= TEXT_PAGE_MIN_CHARS:
        return False
    page_area = abs(page.rect.width * page.rect.height)
    if not page_area:
        return False
    try:
        infos = page.get_image_info()
    except Exception:
        return False
    for info in infos:
        b = info.get("bbox")
        if not b:
            continue
        area = abs((b[2] - b[0]) * (b[3] - b[1]))
        if area / page_area > SCAN_IMAGE_COVERAGE:
            return True
    return False


def flatten_doc(fitz, Image, doc):
    """Rasterize every page into a fresh document. Guarantees no text object,
    annotation, or hidden layer survives beneath a black box."""
    out = fitz.open()
    for page in doc:
        pix = page.get_pixmap(dpi=FLATTEN_DPI, colorspace=fitz.csRGB)
        img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        if FLATTEN_GRAYSCALE:
            img = img.convert("L")
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=FLATTEN_JPEG_Q)
        np_ = out.new_page(width=page.rect.width, height=page.rect.height)
        np_.insert_image(np_.rect, stream=buf.getvalue())
    return out


def sanitize_name(filename, targets):
    """Strip entered identifiers out of the output filename -- the source
    filenames themselves often carry the patient name."""
    if not SANITIZE_FILENAMES:
        return filename
    stem, ext = os.path.splitext(filename)
    for raw, _label in sorted(targets.literals, key=lambda p: -len(p[0])):
        if len(raw) >= 4:
            stem = re.sub(re.escape(raw), "REDACTED", stem, flags=re.IGNORECASE)
    # also catch name tokens joined by _ or - in filenames
    for raw, label in targets.literals:
        if not label.startswith("name") and not label.startswith("extra"):
            continue
        for token in re.split(r"[,\s]+", raw):
            if len(token) >= 4:
                stem = re.sub(r"(?i)" + re.escape(token), "REDACTED", stem)
    stem = re.sub(r"REDACTED(\s*[_,-]?\s*REDACTED)+", "REDACTED", stem)
    stem = re.sub(r"\s{2,}", " ", stem).strip(" _-,")
    if stem.startswith("REDACTED") and len(stem) > 8 and stem[8] not in " _-":
        stem = "REDACTED " + stem[8:]
    return (stem or "document") + ext


# ---------------------------------------------------------------------------
# Prompting
# ---------------------------------------------------------------------------

def collect_targets(reader=input, secret_reader=getpass.getpass):
    """Prompt for every identifier at runtime. Nothing here is stored.

    reader/secret_reader are injectable so the fixture test harness can drive
    this with obviously-fake values. Real runs use input()/getpass().
    """
    print("=" * 72)
    print("  Enter the values to redact.")
    print("  They are held in memory for this run only. They are never written")
    print("  to disk, never logged, and never sent anywhere.")
    print("  Press Enter to skip any optional field.")
    print("=" * 72)

    t = Targets()

    # -- names ---------------------------------------------------------
    print("\n  Names")
    print("    Each part is matched on its own, as a whole word, anywhere it")
    print("    appears -- alone or in any combination or order.")
    last = reader("    Last name                       : ").strip()
    first = reader("    First name                      : ").strip()
    middle = reader("    Middle name or initial (opt)    : ").strip()

    for part, label, cat in ((last, "name-last", "last name"),
                             (first, "name-first", "first name"),
                             (middle, "name-middle", "middle name")):
        if not part:
            continue
        added = add_name_part(t, part, label, reader)
        if added:
            t.add_category(f"{cat} (standalone, whole word, "
                           f"every occurrence)")

    generated = 0
    for v in name_variants(first, middle, last):
        if t.add(v, "name-full", quiet=True):
            generated += 1
    if generated:
        t.add_category("full-name orderings (Last First / First Last / with middle)")
        print(f"    + generated {generated} full-name orderings")

    extra_full = reader('    Full name as printed, "Last, First Middle" (opt) : ').strip()
    if extra_full:
        t.add(extra_full, "name-full")
    extra_full2 = reader('    Full name as printed, "First Last" (opt)         : ').strip()
    if extra_full2:
        t.add(extra_full2, "name-full")

    # -- DOB -----------------------------------------------------------
    print("\n  Date of birth")
    while True:
        raw = reader("    Date of birth (MM/DD/YYYY)      : ").strip()
        if not raw:
            print("      ! required")
            continue
        parsed = parse_dob(raw)
        if not parsed:
            print("      ! could not parse; try 04/07/1985 or 1985-04-07")
            continue
        y, m, d = parsed
        added = 0
        for v in dob_variants(y, m, d):
            if t.add(v, "dob", quiet=True):
                added += 1
        distinct = len({norm(v) for v in dob_variants(y, m, d)
                        if len(norm(v)) >= MIN_KEY_CHARS})
        print(f"    + generated {distinct} distinct date formats "
              f"(numeric, month-name, fused, case-insensitive)")
        t.add_category("date of birth (all numeric / month-name / fused formats)")
        break

    # -- SSN -----------------------------------------------------------
    print("\n  Identifiers")
    while True:
        ssn = secret_reader("    SSN (hidden as you type)        : ").strip()
        digits = re.sub(r"\D", "", ssn)
        if len(digits) != 9:
            print("      ! need 9 digits")
            continue
        t.add(f"{digits[:3]}-{digits[3:5]}-{digits[5:]}", "ssn-dashed")
        t.add(digits, "ssn-plain")
        t.add(f"{digits[:3]} {digits[3:5]} {digits[5:]}", "ssn-spaced")
        add_fmp_forms(t, digits, "ssn")
        t.add_digit_id(digits, "ssn-digits")
        print("    + added dashed, plain and spaced forms (value not echoed)")
        print("    + added FMP forms: 2-digit prefix leading or trailing,")
        print("      with space / slash / dash / no separator")
        print("    + added digit-containment matching: catches the number even")
        print("      when fused with a label, e.g. SPONSOR/SSN or SSAN")
        t.add_category("SSN (dashed, plain, spaced, masked, with FMP either "
                       "side, and fused with SSN/SSAN/SPONSOR-style labels)")
        break

    edipi = reader("    DOD ID / EDIPI (opt)            : ").strip()
    if edipi:
        digits = re.sub(r"\D", "", edipi)
        if t.add(edipi, "edipi"):
            t.add_category("DOD ID / EDIPI (with FMP either side)")
        if digits and digits != norm(edipi):
            t.add(digits, "edipi", quiet=True)
        if digits:
            add_fmp_forms(t, digits, "edipi")
            t.add_digit_id(digits, "edipi-digits")
            print("    + added FMP and digit-containment forms for the DOD ID")

    # -- address -------------------------------------------------------
    print("\n  Address (leave blank to skip)")
    street = reader("    Street address                  : ").strip()
    city = reader("    City                            : ").strip()
    state = reader("    State (2-letter or full)        : ").strip()
    zipc = reader("    ZIP                             : ").strip()

    if street:
        n_added = sum(t.add(v, "addr-street", quiet=True)
                      for v in street_variants(street))
        t.add(street, "addr-street", quiet=True)
        print(f"    + street: {n_added} spelling variant(s) "
              f"(abbreviated and expanded)")
        t.add_category("street address")
    if city:
        if t.add(city, "addr-city"):
            t.add_category("city")
    if state:
        if not t.add(state, "addr-state"):
            print("      (a 2-letter state code alone is too short to match "
                  "safely; it is covered inside the city/state/ZIP forms)")
        else:
            t.add_category("state")
    if zipc:
        if t.add(zipc, "addr-zip"):
            t.add_category("ZIP (entered value)")
    # combined forms -- these survive the length floor even when the parts
    # individually do not
    for combo in (f"{city}, {state} {zipc}", f"{city} {state} {zipc}",
                  f"{city}, {state}", f"{street}, {city}, {state} {zipc}",
                  f"{street} {city} {state} {zipc}"):
        if len(combo.strip(" ,")) > 3:
            t.add(combo, "addr-combined", quiet=True)

    # -- extra spellings -----------------------------------------------
    print("\n  Additional name spellings (maiden, misspellings, initials-only,")
    print("  OCR variants). Press Enter on a blank line when done.")
    n = 0
    while True:
        extra = reader(f"    extra name {n + 1}: ").strip()
        if not extra:
            break
        t.add(extra, f"extra-name-{n + 1}")
        n += 1

    # -- generic categories, always on --------------------------------
    t.add_category("SSN-shaped patterns (any SSN, not just yours)")
    if GENERIC_PHONE:
        cat = "phone numbers ((XXX) XXX-XXXX, XXX-XXX-XXXX, XXX.XXX.XXXX, +1, DSN"
        cat += ", bare 10-digit)" if GENERIC_PHONE_BARE10 else ")"
        t.add_category(cat)
    if GENERIC_ZIP:
        t.add_category("generic ZIP pattern \\d{5}(-\\d{4})? "
                       "[may over-match other 5-digit numbers]")
    if FUZZY_ENABLED:
        cat = (f"fuzzy variants of names/IDs (edit distance 1, "
               f"min {FUZZY_MIN_LEN} chars")
        cat += "; plus OCR confusables rn/m, vv/w, cl/d, 0/o, 1/l, 5/s)" \
            if FUZZY_CONFUSABLES else ")"
        t.add_category(cat)
        t.add_category("NOT searched: handwriting, signatures, barcodes, "
                       "provider and dependent names, insurance/member IDs")

    print(f"\n  -> {len(t)} distinct match keys loaded "
          f"(shortest is {t.shortest()} characters).")
    if t.shortest() < 5:
        print("     Note: short keys can over-redact. Over-redaction is the")
        print("     safe direction, but check the output.")
    return t


# ---------------------------------------------------------------------------
# Processing
# ---------------------------------------------------------------------------

def process_all(deps, targets, pdfs, output_dir, have_tesseract=True,
                verbose=True):
    """Redact every PDF in `pdfs` into `output_dir`. Returns a report dict."""
    fitz, pytesseract, Image, ImageDraw = deps

    zero_match, partial, errors = [], [], []
    low_conf_pages, fuzzy_hits = [], []
    label_counts = {}
    grand_total = 0

    output_dir.mkdir(parents=True, exist_ok=True)

    for path in pdfs:
        out_path = output_dir / sanitize_name(path.name, targets)
        if SKIP_EXISTING and out_path.exists():
            if verbose:
                print(f"\n{path.name}\n  (skipped, output exists)")
            continue

        if verbose:
            print(f"\n{path.name}")
        try:
            doc = fitz.open(path)
        except Exception as e:
            print(f"  ERROR opening: {type(e).__name__}: {e}")
            errors.append((path.name, str(e)))
            continue

        file_total = 0
        ocr_skipped = 0
        try:
            for pno, page in enumerate(doc, start=1):
                text_len = len(page.get_text("text").strip())
                scanned = page_is_scanned(page, text_len)

                mode = "text"
                conf = None
                hits = redact_text_page(fitz, page, targets)

                if scanned:
                    if have_tesseract:
                        mode = "ocr" if text_len == 0 else "text+ocr"
                        ocr_hits, conf = redact_ocr_page(
                            fitz, pytesseract, Image, ImageDraw, page, targets)
                        hits = hits + ocr_hits
                    else:
                        mode = "text/OCR-SKIP"
                        ocr_skipped += 1

                for _rect, label, text in hits:
                    label_counts[label] = label_counts.get(label, 0) + 1
                    if label.startswith("fuzzy:"):
                        entry = (path.name, pno, label[6:], text)
                        if entry not in fuzzy_hits:
                            fuzzy_hits.append(entry)

                count = len(hits)
                file_total += count

                flags = []
                if mode == "text/OCR-SKIP":
                    flags.append("IMAGE CONTENT NOT REDACTED (no tesseract)")
                if conf is not None and 0 < conf < OCR_LOW_CONF_PAGE:
                    flags.append(f"LOW OCR CONFIDENCE ({conf:.0f}%)")
                    low_conf_pages.append((path.name, pno, conf))
                if count == 0:
                    flags.append("no matches")
                flag = ("   <- " + "; ".join(flags)) if flags else ""

                if verbose:
                    print(f"    page {pno:>4}/{len(doc):<4} [{mode:<13}] "
                          f"{count:>4} redaction(s){flag}")

            if FLATTEN_OUTPUT:
                flat = flatten_doc(fitz, Image, doc)
                flat.set_metadata({})
                try:
                    flat.del_xml_metadata()
                except Exception:
                    pass
                flat.save(out_path, garbage=4, deflate=True)
                flat.close()
            else:
                doc.set_metadata({})
                try:
                    doc.del_xml_metadata()
                except Exception:
                    pass
                doc.save(out_path, garbage=4, deflate=True)
        except Exception as e:
            print(f"  ERROR processing: {type(e).__name__}: {e}")
            errors.append((path.name, str(e)))
            doc.close()
            continue

        doc.close()
        grand_total += file_total
        if verbose:
            print(f"  -> {out_path.name}   [{file_total} total redaction(s)]")

        if file_total == 0:
            zero_match.append(path.name)
        if ocr_skipped:
            partial.append((path.name, ocr_skipped))

    return {
        "files": len(pdfs) - len(errors),
        "total": grand_total,
        "zero_match": zero_match,
        "partial": partial,
        "errors": errors,
        "low_conf_pages": low_conf_pages,
        "fuzzy_hits": fuzzy_hits,
        "label_counts": label_counts,
    }


def print_report(rep, targets, output_dir):
    print("\n" + "=" * 72)
    print("  Summary")
    print("=" * 72)
    print(f"  Files processed : {rep['files']}")
    print(f"  Total redactions: {rep['total']}")
    print(f"  Output folder   : {output_dir}")

    print("\n  Categories searched this run:")
    for c in targets.categories:
        print(f"    - {c}")

    if rep["label_counts"]:
        # One box per word, so a three-word name counts three.
        print("\n  Redaction boxes by category:")
        for label, n in sorted(rep["label_counts"].items(),
                               key=lambda kv: -kv[1]):
            print(f"    {n:>6}  {label}")

    # Names are the category most likely to over-match, so exact and fuzzy
    # are reported apart -- the fuzzy ones are the ones to scrutinise.
    name_exact = sum(n for lab, n in rep["label_counts"].items()
                     if lab.startswith(("name", "extra-name")))
    name_fuzzy = sum(n for lab, n in rep["label_counts"].items()
                     if lab.startswith(("fuzzy:name", "fuzzy:extra-name")))
    if name_exact or name_fuzzy:
        print("\n  Name redactions:")
        print(f"    exact match : {name_exact:>6}")
        print(f"    fuzzy match : {name_fuzzy:>6}   <- verify these")

    if rep["fuzzy_hits"]:
        print(f"\n  {len(rep['fuzzy_hits'])} fuzzy match(es). These are")
        print("     approximate. Check each one.")
        print("     These were within one character of an entered value, which")
        print("     is how OCR misreads get caught, and also how a false")
        print("     positive gets in. Shown here (console only, never written")
        print("     to disk) so you can confirm each one.")
        for fname, pno, label, text in rep["fuzzy_hits"][:200]:
            print(f"       {fname}  p{pno}  [{label}]  {text!r}")
        if len(rep["fuzzy_hits"]) > 200:
            print(f"       ... and {len(rep['fuzzy_hits']) - 200} more")

    if rep["low_conf_pages"]:
        print(f"\n  {len(rep['low_conf_pages'])} page(s) with low OCR")
        print("     confidence. These are the most likely place for a miss:")
        for fname, pno, conf in rep["low_conf_pages"][:60]:
            print(f"       {fname}  p{pno}  ({conf:.0f}%)")
        if len(rep["low_conf_pages"]) > 60:
            print(f"       ... and {len(rep['low_conf_pages']) - 60} more")

    if rep["zero_match"]:
        print(f"\n  {len(rep['zero_match'])} file(s) with zero matches.")
        print("     Manual review required:")
        for n in rep["zero_match"]:
            print(f"       {n}")
        print("     Zero matches usually means one of: an unexpected name")
        print("     spelling, poor scan quality defeating OCR, or genuinely")
        print("     no identifiers on the page. Do not assume it is clean.")

    if rep["partial"]:
        print(f"\n  {len(rep['partial'])} file(s) had pages skipped")
        print("     because OCR was not available:")
        for n, c in rep["partial"]:
            print(f"       {n}  ({c} page(s) NOT redacted)")

    if rep["errors"]:
        print(f"\n  {len(rep['errors'])} file(s) failed:")
        for n, e in rep["errors"]:
            print(f"       {n}: {e}")

    print("\n" + "-" * 72)
    print("  Before you share any of this: open every output file and look at")
    print("  every page. Automated redaction misses things: handwriting,")
    print("  signatures, letterhead, barcodes, QR codes, stamps, insurance and")
    print("  member IDs, phone numbers, addresses, dependents' and providers'")
    print("  names, and any text OCR read wrong. A single missed page is a")
    print("  full disclosure. Check every page, every time.")
    print()
    # Wrapped for the terminal only -- the wording is unchanged.
    print(textwrap.fill(HANDWRITING_REMINDER, width=72,
                        initial_indent="  ", subsequent_indent="  "))
    print("-" * 72 + "\n")


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def _enable_unicode_output():
    """Make sure the disclaimer prints on a console with a legacy code page.

    Windows terminals still default to cp1252 in places. Keep output
    printable if a console cannot encode a character.
    """
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass


def find_pdfs(input_dir):
    """Every PDF in the input folder, case-insensitively, sorted by name."""
    seen, pdfs = set(), []
    for p in sorted(input_dir.iterdir(), key=lambda q: q.name.lower()):
        if p.is_file() and p.suffix.lower() == ".pdf" and p.name not in seen:
            seen.add(p.name)
            pdfs.append(p)
    return pdfs


def main():
    _enable_unicode_output()

    # 1. Disclaimer FIRST -- before dependencies, before folders, before
    #    anything at all is read. It must be seen even on a first run where
    #    the folders do not exist yet.
    print_disclaimer()
    if not require_acknowledgement():
        sys.exit(1)

    fitz, pytesseract, Image, ImageDraw, have_tesseract = load_deps()

    # 2. Create the two folders next to the script. Nothing to configure.
    input_dir, output_dir = ensure_folders()

    # 3. If there is nothing to work on, say exactly where to put it and stop.
    pdfs = find_pdfs(input_dir)
    if not pdfs:
        report_empty_input(input_dir)
        sys.exit(0)

    # 4. Show what was found, by name, before asking for anything.
    print("=" * 72)
    print(f"  {len(pdfs)} PDF(s) found in: {input_dir}")
    print("=" * 72)
    for p in pdfs:
        print(f"    {p}")
    print(f"\n  Redacted copies will be written to: {output_dir}")
    print("  Your originals are opened read-only and are never modified.")

    if not have_tesseract:
        print("\nWarning: Tesseract was not found. Scanned pages cannot be")
        print("         redacted. Install it before running on real records:")
        print("           Linux / WSL : sudo apt install -y tesseract-ocr")
        print("           Mac         : brew install tesseract")
        print("           Windows     : install the Tesseract build and add it")
        print("                         to PATH (see REDACT_README.md)")
        if input("Continue anyway? [y/N] ").strip().lower() != "y":
            sys.exit(1)

    # 5. Prompt for the values to redact. Memory only, never written to disk.
    targets = collect_targets()

    print("\n" + "=" * 72)
    print("  Processing")
    print("=" * 72)

    # 6. Redact, then report per page.
    rep = process_all((fitz, pytesseract, Image, ImageDraw), targets, pdfs,
                      output_dir, have_tesseract=have_tesseract)
    print_report(rep, targets, output_dir)

    # 7. Disclaimer again at the end, after the summary.
    print_disclaimer()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nInterrupted. Nothing was written for the file in progress.")
        sys.exit(130)
