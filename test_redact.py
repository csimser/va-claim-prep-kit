#!/usr/bin/env python3
"""
test_redact.py -- fixture test harness for redact.py.

Every value in this file is fake. Nothing here touches real records in
originals/. The harness builds its own synthetic PDFs in
test_fixtures/, redacts them into test_output/, and measures catch rate.

Three levels of test:

  1. matcher   -- feed a tokenized line straight to scan_words(). Fast, and
                  it isolates detection logic from PDF/OCR noise.
  2. text PDF  -- real PDF with a real text layer, redacted end to end with
                  flattening off, then the output text layer is re-extracted
                  and checked to prove the value is gone, not just covered.
  3. scan PDF  -- text rendered to a deliberately degraded raster (low
                  contrast, blur, noise, skew), embedded as an image-only
                  page, redacted through the OCR path, then the output raster
                  is re-OCR'd to confirm the value is gone. Run twice, with
                  and without preprocessing, to measure what #6 bought.

Usage:
  python3 test_redact.py                 # levels 1 and 2
  python3 test_redact.py --ocr           # levels 1, 2, and 3 (slower)
  python3 test_redact.py --ocr-only      # level 3 only
  python3 test_redact.py --preproc=on    # level 3, preprocessing on
  python3 test_redact.py --preproc=off   # level 3, preprocessing off
  python3 test_redact.py --groups=ssn    # limit to named case groups

Exit status is 0 only when every required check passes. Level 1 and level 2
must catch every case, and the clinical filler lines must stay unredacted.
In OCR mode, every case in the selected OCR run must also pass. A missing
Tesseract binary is a failure when OCR was requested.
"""

import io
import re
import sys
import math
import random
import shutil
from pathlib import Path

import redact
from redact import norm

BASE = Path(__file__).resolve().parent
FIX_DIR = BASE / "test_fixtures"
OUT_DIR = BASE / "test_output"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

# ---------------------------------------------------------------------------
# FAKE identity. Not a real person. 555 phone numbers and 123-45-6789 are
# reserved placeholders; the EDIPI and address are invented.
# ---------------------------------------------------------------------------
F_LAST   = "Testerman"
F_FIRST  = "Quinlan"
F_MIDDLE = "Beauregard"
F_DOB    = "06/07/1985"          # -> 07 Jun 1985 / 07JUN1985 / 19850607
F_SSN    = "123-45-6789"
F_EDIPI  = "9876543210"
F_FMP    = "20"
F_STREET = "742 Evergreen Ter"
F_CITY   = "Shelbyville"
F_STATE  = "OR"
F_ZIP    = "97477"

# Clinical filler that must NOT be redacted. Deliberately full of numbers
# that look date-ish and dose-ish, to catch over-matching.
# (gaussian blur radius, contrast multiplier, max skew degrees)
SEVERITY = [
    (0.6, 0.75, 0.8),   # mild     -- a decent photocopy
    (1.0, 0.50, 1.5),   # moderate -- a tired office scanner
    (1.4, 0.36, 2.2),   # severe   -- faded fax, the case that was missing
]
SEVERITY_NAMES = ["mild", "moderate", "severe"]

FILLER = [
    "Patient reports 6 out of 10 low back pain, worse with prolonged sitting.",
    "Metformin 500 mg PO BID. Lisinopril 10 mg daily. Ibuprofen 800 mg PRN.",
    "Vitals: BP 128/82, HR 72, RR 16, SpO2 98% on room air, temp 98.6 F.",
    "Range of motion: flexion 60 degrees, extension 15 degrees, no crepitus.",
    "Follow up in 6 weeks. Return precautions discussed and understood.",
    "Encounter 03/14/2026. Provider: staff physician, outpatient clinic 4.",
]

EMAIL_FILLER = [
    "Ask the front desk at the clinic.",
    "The form version is 2.0 and stays current.",
    "Write the word email on the cover sheet.",
    "Meet at noon near the lab.",
]


# ---------------------------------------------------------------------------
# Test cases: (group, description, line_of_text, sensitive_substring)
# The sensitive substring is what must end up fully covered / removed.
# ---------------------------------------------------------------------------

def build_cases():
    y, m, d = 1985, 6, 7
    mon_a, mon_f = "Jun", "June"
    C = []

    def add(group, desc, payload, secret=None):
        C.append((group, desc, payload, secret if secret is not None else payload))

    # -- 1. DOB formats -------------------------------------------------
    dob_forms = [
        ("MM/DD/YYYY",      f"{m:02d}/{d:02d}/{y}"),
        ("M/D/YYYY",        f"{m}/{d}/{y}"),
        ("MM-DD-YYYY",      f"{m:02d}-{d:02d}-{y}"),
        ("M-D-YYYY",        f"{m}-{d}-{y}"),
        ("MM.DD.YYYY",      f"{m:02d}.{d:02d}.{y}"),
        ("YYYYMMDD",        f"{y}{m:02d}{d:02d}"),
        ("YYYY-MM-DD",      f"{y}-{m:02d}-{d:02d}"),
        ("DD Mon YYYY",     f"{d:02d} {mon_a} {y}"),
        ("DD Mon YYYY low", f"{d:02d} {mon_a.lower()} {y}"),
        ("DD MON YYYY up",  f"{d:02d} {mon_a.upper()} {y}"),
        ("DD Month YYYY",   f"{d:02d} {mon_f} {y}"),
        ("Mon DD, YYYY",    f"{mon_a} {d:02d}, {y}"),
        ("Month DD, YYYY",  f"{mon_f} {d}, {y}"),
        ("MONTH DD, YYYY",  f"{mon_f.upper()} {d}, {y}"),
        ("DDMMMYYYY",       f"{d:02d}{mon_a.upper()}{y}"),
        ("DDMonYYYY",       f"{d:02d}{mon_a}{y}"),
        ("MMDDYYYY fused",  f"{m:02d}{d:02d}{y}"),
        ("MM/DD/YY",        f"{m:02d}/{d:02d}/{str(y)[2:]}"),
    ]
    for name, s in dob_forms:
        add("DOB", name, f"Date of Birth: {s}", s)

    # -- 2. SSN / DOD ID with FMP, both positions -----------------------
    ssn_d, ssn_p = F_SSN, F_SSN.replace("-", "")
    for base, tag in ((ssn_d, "SSN dashed"), (ssn_p, "SSN plain")):
        add("SSN", f"{tag} bare", f"SSN: {base}", base)
        for sep, sepname in ((" ", "space"), ("/", "slash"), ("-", "dash"),
                             ("", "none")):
            if sep == "-" and tag == "SSN dashed":
                sepname = "dash"
            add("FMP-trail", f"{tag} + FMP trailing ({sepname})",
                f"SSN/FMP: {base}{sep}{F_FMP}", f"{base}{sep}{F_FMP}")
            add("FMP-lead", f"{tag} + FMP leading ({sepname})",
                f"FMP/SSN: {F_FMP}{sep}{base}", f"{F_FMP}{sep}{base}")

    add("EDIPI", "DOD ID bare", f"DOD ID: {F_EDIPI}", F_EDIPI)
    for sep, sepname in ((" ", "space"), ("/", "slash"), ("-", "dash"),
                         ("", "none")):
        add("FMP-trail", f"EDIPI + FMP trailing ({sepname})",
            f"EDIPI: {F_EDIPI}{sep}{F_FMP}", f"{F_EDIPI}{sep}{F_FMP}")
        add("FMP-lead", f"EDIPI + FMP leading ({sepname})",
            f"EDIPI: {F_FMP}{sep}{F_EDIPI}", f"{F_FMP}{sep}{F_EDIPI}")

    # -- 2b. Label-fused SSN / DOD ID (legacy military forms) -----------
    labelled = [
        ("SPONSOR SSN spaced",      f"SPONSOR SSN {ssn_d}"),
        ("SPONSOR SSN undashed",    f"SPONSOR SSN {ssn_p}"),
        ("SPONSOR/SSN: fused",      f"SPONSOR/SSN:{ssn_p}"),
        ("SPONSOR/SSN: fused dash", f"SPONSOR/SSN:{ssn_d}"),
        ("SPONSORS SSN",            f"SPONSORS SSN {ssn_d}"),
        ("SSN: fused",              f"SSN:{ssn_p}"),
        ("SSAN spaced",             f"SSAN {ssn_d}"),
        ("SSAN fused",              f"SSAN{ssn_p}"),
        ("SPONSOR SSAN",            f"SPONSOR SSAN {ssn_d}"),
        ("SVC SSN",                 f"SVC SSN {ssn_d}"),
        ("SVC SSN fused undashed",  f"SVC SSN{ssn_p}"),
        ("lowercase sponsor ssn",   f"sponsor ssn {ssn_d}"),
    ]
    for name, s in labelled:
        add("SSN-label", name, f"Record header -- {s} -- filed 2019.", s)

    # label + FMP fused together with the number
    for name, s in [
        ("SPONSOR SSN + FMP trail",  f"SPONSOR SSN {ssn_p} {F_FMP}"),
        ("SPONSOR/SSN: FMP fused",   f"SPONSOR/SSN:{ssn_p}{F_FMP}"),
        ("SSAN + FMP lead fused",    f"SSAN {F_FMP}{ssn_p}"),
        ("SPONSOR SSN/FMP dashed",   f"SPONSOR SSN {ssn_d}/{F_FMP}"),
        ("SSN: FMP lead slash",      f"SSN:{F_FMP}/{ssn_d}"),
    ]:
        add("SSN-label-FMP", name, f"Header {s} end.", s)

    add("EDIPI-label", "DOD ID fused label", f"DODID:{F_EDIPI}", f"DODID:{F_EDIPI}")
    add("EDIPI-label", "EDIPI fused + FMP", f"EDIPI:{F_EDIPI}{F_FMP}",
        f"EDIPI:{F_EDIPI}{F_FMP}")

    # -- 3. Phones ------------------------------------------------------
    phones = [
        ("(XXX) XXX-XXXX",  "(555) 123-4567"),
        ("(XXX)XXX-XXXX",   "(555)123-4567"),
        ("XXX-XXX-XXXX",    "555-123-4567"),
        ("XXX.XXX.XXXX",    "555.123.4567"),
        ("XXXXXXXXXX",      "5551234567"),
        ("+1 XXX-XXX-XXXX", "+1 555-123-4567"),
        ("+1XXXXXXXXXX",    "+15551234567"),
        ("+1 (XXX) XXX-XXXX", "+1 (555) 123-4567"),
        ("DSN XXX-XXXX",    "DSN 312-4567"),
        ("DSN XXX-XXX-XXXX", "DSN 312-555-4567"),
    ]
    for name, s in phones:
        add("Phone", name, f"Contact number {s} for scheduling.", s)

    # -- 4. Address -----------------------------------------------------
    add("Address", "street as entered", f"Home address: {F_STREET}", F_STREET)
    add("Address", "street expanded suffix",
        "Home address: 742 Evergreen Terrace", "742 Evergreen Terrace")
    add("Address", "street lowercase", f"home address: {F_STREET.lower()}",
        F_STREET.lower())
    add("Address", "city", f"City of residence: {F_CITY}", F_CITY)
    add("Address", "city uppercase", f"CITY: {F_CITY.upper()}", F_CITY.upper())
    add("Address", "city, state zip", f"{F_CITY}, {F_STATE} {F_ZIP}",
        f"{F_CITY}, {F_STATE} {F_ZIP}")
    add("Address", "zip alone", f"ZIP {F_ZIP}", F_ZIP)
    add("Address", "zip+4 generic", "Mail code 04103-1234", "04103-1234")
    add("Address", "unrelated ZIP (generic pattern)",
        "Lot number 88214 on the specimen label.", "88214")
    add("Address", "full one line",
        f"{F_STREET}, {F_CITY}, {F_STATE} {F_ZIP}",
        f"{F_STREET}, {F_CITY}, {F_STATE} {F_ZIP}")

    # -- 5. Names -------------------------------------------------------
    add("Name", "last name standalone", f"Mr. {F_LAST} was seen today.", F_LAST)
    add("Name", "last name uppercase", f"PT: {F_LAST.upper()}", F_LAST.upper())
    add("Name", "last name with comma", f"{F_LAST}, presenting complaint:", F_LAST)
    add("Name", "first name standalone",
        f"{F_FIRST} tolerated the procedure well.", F_FIRST)
    add("Name", "Last, First", f"Patient: {F_LAST}, {F_FIRST}",
        f"{F_LAST}, {F_FIRST}")
    add("Name", "First Last", f"Patient: {F_FIRST} {F_LAST}",
        f"{F_FIRST} {F_LAST}")
    add("Name", "Last, First Middle",
        f"{F_LAST}, {F_FIRST} {F_MIDDLE}", f"{F_LAST}, {F_FIRST} {F_MIDDLE}")
    add("Name", "First M Last", f"{F_FIRST} {F_MIDDLE[0]}. {F_LAST}",
        f"{F_FIRST} {F_MIDDLE[0]}. {F_LAST}")
    add("Name", "LAST,FIRST no space", f"{F_LAST.upper()},{F_FIRST.upper()}",
        f"{F_LAST.upper()},{F_FIRST.upper()}")

    # -- 7. Fuzzy (simulated OCR damage) --------------------------------
    add("Fuzzy", "last name, rn->m style misread", "Mr. Tesferman was seen.",
        "Tesferman")
    add("Fuzzy", "last name, dropped char", "Mr. Testerrnan reports pain.",
        "Testerrnan")
    add("Fuzzy", "first name, one substitution", "Quinlon tolerated it well.",
        "Quinlon")
    add("Fuzzy", "SSN digit misread", "SSN: 123-45-6788", "123-45-6788")
    add("Fuzzy", "SSN S-for-5 misread", "SSN: 123-4S-6789", "123-4S-6789")
    add("Fuzzy", "EDIPI extra digit", "DOD ID: 98765432100", "98765432100")

    emails = [
        ("firstlast", f"{F_FIRST.lower()}{F_LAST.lower()}@example.com"),
        ("first.last", f"{F_FIRST.lower()}.{F_LAST.lower()}@example.com"),
        ("flast", f"{F_FIRST[0].lower()}{F_LAST.lower()}@example.com"),
        ("first_last year", f"{F_FIRST.lower()}_{F_LAST.lower()}2006@example.com"),
        ("spaces around at and dots",
         f"{F_FIRST.lower()} . {F_LAST.lower()} @ example . com"),
        ("at word", f"{F_FIRST.lower()}.{F_LAST.lower()} (at) example.com"),
        ("split after at sign", f"{F_FIRST.lower()}.{F_LAST.lower()}@ example.com"),
    ]
    for name, secret in emails:
        add("Email", name, f"Email {secret} for records.", secret)

    add("Username", "initial plus last",
        f"Portal login {F_FIRST[0].lower()}{F_LAST.lower()} was reset.",
        f"{F_FIRST[0].lower()}{F_LAST.lower()}")
    add("Username", "first and last fused",
        f"Username {F_FIRST.lower()}{F_LAST.lower()} is active.",
        f"{F_FIRST.lower()}{F_LAST.lower()}")
    add("Username", "last name with year",
        f"Account {F_LAST.lower()}_2006 needs review.",
        f"{F_LAST.lower()}_2006")

    return C


# ---------------------------------------------------------------------------
# Targets built from the fake values, via the real collect_targets() prompts
# ---------------------------------------------------------------------------

def fake_targets(quiet=True):
    answers = [
        F_LAST, F_FIRST, F_MIDDLE,   # names
        "", "",                      # optional printed full names
        F_DOB,                       # dob
        F_EDIPI,                     # dod id
        F_STREET, F_CITY, F_STATE, F_ZIP,
        "",                          # no extra spellings
    ]
    it = iter(answers)

    def reader(_prompt=""):
        return next(it)

    def secret(_prompt=""):
        return F_SSN

    if quiet:
        buf, real = io.StringIO(), sys.stdout
        sys.stdout = buf
        try:
            t = redact.collect_targets(reader=reader, secret_reader=secret)
        finally:
            sys.stdout = real
        return t, buf.getvalue()
    return redact.collect_targets(reader=reader, secret_reader=secret), ""


# ---------------------------------------------------------------------------
# Level 1: matcher-only
# ---------------------------------------------------------------------------

def tokenize(line):
    """Approximate how a PDF/OCR word list looks: whitespace-split tokens with
    fake monospace geometry."""
    words, x = [], 0.0
    for tok in line.split():
        w = len(tok) * 6.0
        words.append((x, 100.0, x + w, 112.0, tok))
        x += w + 6.0
    return words


def covered_text(line, hits):
    """Which tokens of `line` were covered by at least one hit rect."""
    words = tokenize(line)
    boxed = set()
    for (x0, y0, x1, y1), _label, _t in hits:
        for i, w in enumerate(words):
            if abs(w[0] - x0) < 0.01 and abs(w[2] - x1) < 0.01:
                boxed.add(i)
    return [words[i][4] for i in sorted(boxed)], [w[4] for w in words]


def run_matcher_tests(targets, cases):
    results = []
    for group, desc, line, secret in cases:
        hits = redact.scan_words(tokenize(line), targets)
        boxed, all_tokens = covered_text(line, hits)
        boxed_key = norm("".join(boxed))
        need = norm(secret)
        ok = need in boxed_key if need else False

        # Over-redaction: tokens boxed that contain none of the secret.
        # Field labels are excluded -- boxing "SPONSOR SSN:" along with the
        # number is intended, and it is not clinical data.
        LABELS = {"ssn", "ssan", "sponsor", "sponsors", "svc", "service",
                  "fmp", "edipi", "dodid", "dod", "id", "ssnfmp", "fmpssn",
                  "sponsorssn", "sponsorssan", "svcssn", "dateofbirth",
                  "date", "of", "birth", "record", "header", "end", "filed"}
        secret_toks = {norm(t) for t in secret.split() if norm(t)}
        over = [t for t in boxed
                if norm(t) and norm(t) not in LABELS
                and not any(norm(t) in s or s in norm(t)
                            for s in secret_toks)]
        labels = sorted({h[1] for h in hits})
        results.append({
            "group": group, "desc": desc, "line": line, "secret": secret,
            "ok": ok, "over": over, "labels": labels, "boxed": boxed,
        })
    return results


def run_common_word_name_test():
    """Last name 'Gray' -- a real surname that is also an ordinary word.

    Runs the two runtime choices the script offers and reports what each
    actually does, including which innocent clinical phrases it destroys.
    """
    SURNAME_USES = [
        ("Mr. Gray was seen in clinic today.", True),
        ("Patient Gray, Quinlan reports improvement.", True),
        ("GRAY, QUINLAN B", True),
    ]
    CLINICAL_USES = [
        "Diffuse gray matter volume loss noted on MRI.",
        "This finding falls in a gray area diagnostically.",
        "Skin appears grayish and diaphoretic.",
        "X-ray of the lumbar spine was unremarkable.",
        "Periventricular gray matter signal change.",
    ]

    out = {}
    for mode, answer in (("redact every occurrence", "a"),
                         ("only capitalized", "c")):
        answers = ["Gray", "Quinlan", "Beauregard", answer,
                   "", "", F_DOB, F_EDIPI,
                   F_STREET, F_CITY, F_STATE, F_ZIP, ""]
        it = iter(answers)
        buf, real = io.StringIO(), sys.stdout
        sys.stdout = buf
        try:
            t = redact.collect_targets(reader=lambda _p="": next(it),
                                       secret_reader=lambda _p="": F_SSN)
        finally:
            sys.stdout = real

        caught = sum(bool(redact.scan_words(tokenize(s), t)) == want
                     for s, want in SURNAME_USES)
        damaged = []
        for line in CLINICAL_USES:
            hits = redact.scan_words(tokenize(line), t)
            if hits:
                boxed, _ = covered_text(line, hits)
                damaged.append((line, boxed))
        out[mode] = (caught, len(SURNAME_USES), damaged)
    return out, CLINICAL_USES


def run_filler_test(targets):
    """No filler line may produce any redaction at all."""
    bad = []
    for line in FILLER + EMAIL_FILLER:
        hits = redact.scan_words(tokenize(line), targets)
        if hits:
            boxed, _ = covered_text(line, hits)
            bad.append((line, sorted({h[1] for h in hits}), boxed))
    return bad


# ---------------------------------------------------------------------------
# Level 2 + 3: fixture PDFs
# ---------------------------------------------------------------------------

def build_text_pdf(fitz, cases, path):
    """One case per page so a hit on one page cannot mask a miss on another."""
    doc = fitz.open()
    for i, (group, desc, line, secret) in enumerate(cases, start=1):
        page = doc.new_page(width=612, height=792)
        page.insert_text((54, 70), f"CASE {i:03d}  [{group}]  {desc}",
                         fontsize=10, fontname="helv")
        page.insert_text((54, 110), FILLER[i % len(FILLER)],
                         fontsize=10, fontname="helv")
        page.insert_text((54, 150), line, fontsize=12, fontname="helv")
        page.insert_text((54, 190), FILLER[(i + 3) % len(FILLER)],
                         fontsize=10, fontname="helv")
    doc.save(path)
    doc.close()


def degrade(Image, img, seed):
    """Make a clean render look like a mediocre real-world scan.

    Calibrated to stay comfortably human-readable -- the point is to model a
    poor photocopy of TYPED text, which is the case the preprocessing is
    supposed to rescue. An earlier version buried the page in noise until
    even a person could not read it; that measured nothing useful.

    Severity cycles mild / moderate / severe across pages so the report can
    show WHERE preprocessing earns its keep, rather than depending on one
    arbitrary difficulty setting.
    """
    from PIL import ImageFilter, ImageEnhance
    rnd = random.Random(seed)
    blur, contrast, skew = SEVERITY[seed % len(SEVERITY)]
    img = img.convert("L")
    img = img.rotate(rnd.uniform(-skew, skew), resample=Image.BICUBIC,
                     fillcolor=255)
    img = img.filter(ImageFilter.GaussianBlur(radius=blur))
    img = ImageEnhance.Contrast(img).enhance(contrast)
    img = ImageEnhance.Brightness(img).enhance(1.08)

    try:
        import numpy as np
        rng = np.random.default_rng(seed)
        arr = np.asarray(img, dtype=np.float32)
        # fine per-pixel sensor grain
        arr += rng.normal(0, 5.0, arr.shape)
        # slow background drift, like an uneven scanner lamp
        h, w = arr.shape
        yy = np.linspace(0, 1, h)[:, None]
        xx = np.linspace(0, 1, w)[None, :]
        arr -= 14.0 * (0.5 - xx) * rnd.uniform(-1, 1)
        arr -= 10.0 * yy * rnd.uniform(0, 1)
        img = Image.fromarray(np.clip(arr, 0, 255).astype("uint8"), mode="L")
    except ImportError:
        pass
    return img.convert("RGB")


def build_scan_pdf(fitz, Image, ImageDraw, cases, path, dpi=200):
    """Image-only PDF: no text layer at all, so the OCR path is forced."""
    from PIL import ImageFont
    W, H = int(8.5 * dpi), int(11 * dpi)
    font = ImageFont.truetype(FONT, int(dpi * 0.15))
    small = ImageFont.truetype(FONT, int(dpi * 0.12))

    doc = fitz.open()
    for i, (group, desc, line, secret) in enumerate(cases, start=1):
        img = Image.new("RGB", (W, H), "white")
        dr = ImageDraw.Draw(img)
        dr.text((dpi, dpi * 0.8), f"CASE {i:03d}  [{group}]  {desc}",
                font=small, fill="black")
        dr.text((dpi, dpi * 1.4), FILLER[i % len(FILLER)], font=small,
                fill="black")
        dr.text((dpi, dpi * 2.0), line, font=font, fill="black")
        dr.text((dpi, dpi * 2.6), FILLER[(i + 3) % len(FILLER)], font=small,
                fill="black")
        img = degrade(Image, img, seed=i)

        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=55)
        page = doc.new_page(width=612, height=792)
        page.insert_image(page.rect, stream=buf.getvalue())
    doc.save(path)
    doc.close()


def extract_pages_text(fitz, path):
    doc = fitz.open(path)
    out = [p.get_text("text") for p in doc]
    doc.close()
    return out


def ocr_pages_text(fitz, pytesseract, Image, path):
    doc = fitz.open(path)
    out = []
    for page in doc:
        pix = page.get_pixmap(dpi=250, colorspace=fitz.csRGB)
        img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        out.append(pytesseract.image_to_string(img, config="--psm 6"))
    doc.close()
    return out


# ---------------------------------------------------------------------------
# Reporting
# ---------------------------------------------------------------------------

def summarize(title, results, key="ok"):
    groups = {}
    for r in results:
        g = groups.setdefault(r["group"], [0, 0])
        g[1] += 1
        if r[key]:
            g[0] += 1
    total_ok = sum(g[0] for g in groups.values())
    total = sum(g[1] for g in groups.values())

    print(f"\n{title}")
    print("-" * 72)
    for g in sorted(groups):
        ok, n = groups[g]
        bar = "PASS" if ok == n else "FAIL"
        print(f"  {g:<12} {ok:>3}/{n:<3}  {100.0 * ok / n:5.1f}%   {bar}")
    print(f"  {'TOTAL':<12} {total_ok:>3}/{total:<3}  "
          f"{100.0 * total_ok / max(total, 1):5.1f}%")

    misses = [r for r in results if not r[key]]
    if misses:
        print(f"\n  MISSES ({len(misses)}):")
        for r in misses:
            print(f"    [{r['group']}] {r['desc']}")
            print(f"        line   : {r['line']}")
            print(f"        needed : {r['secret']!r}")
            print(f"        boxed  : {r.get('boxed')}  labels={r.get('labels')}")
    return total_ok, total


def main():
    argv = set(sys.argv[1:])
    do_ocr = any(a.startswith("--ocr") or a.startswith("--preproc")
                 for a in argv)
    do_fast = not any(a == "--ocr-only" or a.startswith("--preproc")
                      for a in argv)

    fitz, pytesseract, Image, ImageDraw, have_tess = redact.load_deps()
    cases = build_cases()

    # --groups=A,B  restricts to named case groups. The OCR level is slow
    # (a page of real OCR per case), so this keeps a targeted re-verification
    # of one area inside a sane runtime.
    for a in argv:
        if a.startswith("--groups="):
            want = {g.strip().lower() for g in a.split("=", 1)[1].split(",")}
            cases = [c for c in cases if c[0].lower() in want]
            print(f"  (filtered to groups: {sorted(want)})")

    print("=" * 72)
    print("  redact.py fixture tests -- ALL VALUES FAKE")
    print("=" * 72)
    print(f"  cases: {len(cases)}")

    targets, setup_log = fake_targets(quiet=True)
    print(f"  match keys loaded: {len(targets)} "
          f"(shortest {targets.shortest()} chars)")
    print("\n  Categories the script reports it searched:")
    for c in targets.categories:
        print(f"    - {c}")
    skipped = [ln for ln in setup_log.splitlines() if "skipped" in ln or "too short" in ln]
    for ln in skipped:
        print(f"  {ln.strip()}")

    failed = False

    if do_fast:
        # ---- level 1 --------------------------------------------------
        res = run_matcher_tests(targets, cases)
        ok1, total1 = summarize("Level 1: matcher (scan_words on tokenized lines)",
                                res)
        if ok1 != total1:
            failed = True

        over = [r for r in res if r["over"]]
        print(f"\n  Over-redaction inside case lines: {len(over)} case(s)")
        for r in over[:12]:
            print(f"    [{r['group']}] {r['desc']}: extra tokens boxed "
                  f"{r['over']}")

        bad = run_filler_test(targets)
        print(f"\n  Clinical filler false positives: {len(bad)}/{len(FILLER) + len(EMAIL_FILLER)} "
              f"line(s)")
        for line, labels, boxed in bad:
            print(f"    {line}")
            print(f"      boxed={boxed} labels={labels}")
        if bad:
            failed = True

        # ---- common-word surname ------------------------------------
        modes, clinical = run_common_word_name_test()
        print("\n\nCommon-word surname, last name = \"Gray\"")
        print("-" * 72)
        print(f"  {len(clinical)} innocent clinical phrases tested, "
              f"3 genuine surname uses tested.\n")
        for mode, (caught, total, damaged) in modes.items():
            print(f"  mode: {mode}")
            print(f"    surname uses caught      : {caught}/{total}")
            print(f"    clinical phrases damaged : {len(damaged)}/"
                  f"{len(clinical)}")
            for line, boxed in damaged:
                print(f"        {line}")
                print(f"          -> blacked out: {boxed}")
            print()

        # ---- level 2 --------------------------------------------------
        FIX_DIR.mkdir(exist_ok=True)
        OUT_DIR.mkdir(exist_ok=True)
        text_pdf = FIX_DIR / "fixture_text.pdf"
        build_text_pdf(fitz, cases, text_pdf)

        flat_was = redact.FLATTEN_OUTPUT
        redact.FLATTEN_OUTPUT = False   # keep a text layer we can re-extract
        rep = redact.process_all((fitz, pytesseract, Image, ImageDraw),
                                 targets, [text_pdf], OUT_DIR,
                                 have_tesseract=have_tess, verbose=False)
        redact.FLATTEN_OUTPUT = flat_was

        out_pdf = OUT_DIR / redact.sanitize_name(text_pdf.name, targets)
        pages = extract_pages_text(fitz, out_pdf)
        res2 = []
        for i, (group, desc, line, secret) in enumerate(cases):
            remaining = norm(pages[i]) if i < len(pages) else ""
            res2.append({"group": group, "desc": desc, "line": line,
                         "secret": secret, "labels": [], "boxed": None,
                         "ok": norm(secret) not in remaining, "over": []})
        ok2, total2 = summarize(
            "Level 2: text-layer PDF, end to end (value removed from output)",
            res2)
        if ok2 != total2:
            failed = True
        print(f"\n  redactions applied: {rep['total']}  "
              f"fuzzy: {len(rep['fuzzy_hits'])}")

    # ---- level 3 ------------------------------------------------------
    if do_ocr:
        if not have_tess:
            print("\n  Tesseract is not available. OCR tests cannot run.")
            failed = True
        else:
            FIX_DIR.mkdir(exist_ok=True)
            OUT_DIR.mkdir(exist_ok=True)
            scan_pdf = FIX_DIR / "fixture_scan.pdf"
            build_scan_pdf(fitz, Image, ImageDraw, cases, scan_pdf)

            # --preproc=on / --preproc=off runs a single config so each
            # invocation stays inside one hard timeout.
            which = (False, True)
            if "--preproc=on" in argv:
                which = (True,)
            elif "--preproc=off" in argv:
                which = (False,)

            for pre_on in which:
                # Baseline is one raw pass. The default table uses two passes
                # with preprocessing on.
                redact.OCR_PREPROCESS = pre_on
                redact.OCR_PASSES = ([("pre", 3), ("raw", 3)] if pre_on
                                     else [("raw", 3)])
                sub = OUT_DIR / ("scan_pre_on" if pre_on else "scan_pre_off")
                if sub.exists():
                    shutil.rmtree(sub)
                sub.mkdir(parents=True)
                rep = redact.process_all(
                    (fitz, pytesseract, Image, ImageDraw), targets,
                    [scan_pdf], sub, have_tesseract=True, verbose=False)
                out_pdf = sub / redact.sanitize_name(scan_pdf.name, targets)
                pages = ocr_pages_text(fitz, pytesseract, Image, out_pdf)
                # Over-redaction probe: distinctive clinical words that appear
                # in the filler on every page and must survive untouched.
                probes = ["Metformin", "Lisinopril", "Ibuprofen", "crepitus",
                          "precautions", "outpatient"]
                probe_alive = probe_total = 0

                res3 = []
                for i, (group, desc, line, secret) in enumerate(cases):
                    remaining = norm(pages[i]) if i < len(pages) else ""
                    page_src = " ".join([FILLER[(i + 1) % len(FILLER)],
                                         FILLER[(i + 4) % len(FILLER)]])
                    for p in probes:
                        if p in page_src:
                            probe_total += 1
                            probe_alive += norm(p) in remaining
                    # page i was degraded with seed i+1 (build_scan_pdf is
                    # 1-based), so severity band follows the same cycle
                    sev = SEVERITY_NAMES[(i + 1) % len(SEVERITY)]
                    res3.append({"group": sev, "desc": f"[{group}] {desc}",
                                 "line": line,
                                 "secret": secret, "labels": [], "boxed": None,
                                 "ok": norm(secret) not in remaining,
                                 "over": []})
                tag = "preprocessing ON + 2 passes" if pre_on else \
                      "preprocessing OFF, single raw pass (baseline)"
                ok3, total3 = summarize(
                    f"Level 3: degraded scan by severity, {tag}", res3)
                if ok3 != total3:
                    failed = True
                print(f"\n  redactions applied: {rep['total']}  "
                      f"low-conf pages: {len(rep['low_conf_pages'])}  "
                      f"fuzzy: {len(rep['fuzzy_hits'])}")
                print(f"  clinical probe words still readable in output: "
                      f"{probe_alive}/{probe_total} "
                      f"({100.0 * probe_alive / max(probe_total, 1):.1f}%)  "
                      f"[lower = more over-redaction OR worse OCR]")

    print("\n" + "=" * 72)
    if failed:
        print("  One or more required checks failed.")
    else:
        print("  Required checks passed.")
    print("  Fixture tests only. Real records were never opened.")
    print("=" * 72)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
