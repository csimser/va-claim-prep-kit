# redact.py — PDF redaction for medical records

> Part of the **VA Claim Prep Kit**. Start at [`README.md`](README.md) for the
> full workflow, and see [`SETUP_GUIDE.md`](SETUP_GUIDE.md) to install the
> dependencies. This file documents the redaction tool specifically.
>
> **Redact and verify BEFORE you run the analysis step.** When Claude Code
> analyzes your records, their content is sent to Anthropic's servers. The
> analysis needs your conditions and dates — not your SSN, name, or DOB.

```
================================================================================
                            IMPORTANT — READ THIS
================================================================================

WHAT THIS TOOL DOES:
This script attempts to find and redact typed/printed personal information
(names, SSN, DOD ID, date of birth, phone numbers, addresses) from your
medical record PDFs. In testing it catches roughly 99% of TYPED PII.

WHAT IT DOES NOT DO — YOU MUST READ THIS:
  - It does NOT guarantee complete redaction. Running this script does not make
    a document safe to share.
  - It CANNOT read handwriting. Any handwritten names, notes, or signatures will
    NOT be redacted. You must redact those by hand.
  - It can miss typed text on poor-quality scans where the text is unreadable to
    OCR, and it can miss stamps, barcodes, letterhead, member IDs, QR codes, and
    other people's information.
  - YOU are responsible for the final result. You MUST open and visually inspect
    EVERY PAGE of EVERY output file before sharing, uploading, or sending it to
    anyone. A single missed page is a full disclosure of your private
    information.

PRIVACY — WHERE YOUR DATA GOES:
  - This redaction script runs ENTIRELY on your local computer. The information
    you enter and the documents it processes are NOT transmitted anywhere — not
    to the internet, not to any server, not to any third party. All processing
    (reading, OCR, matching, and redaction) happens on your machine only.
  - The information you type when prompted is held in memory for that run only.
    It is never written to disk or saved.
  - NOTE: This privacy statement covers THIS SCRIPT ONLY. If you later feed your
    records into any online service or AI tool, that is a separate action that
    may transmit your data. Redact and verify FIRST.

NOT LEGAL ADVICE:
This tool helps you prepare documents. It does not replace an accredited
Veterans Service Officer (VSO) or an attorney. For denied or complex claims,
seek qualified help.

NO WARRANTY:
Provided as-is, with no warranty of any kind. The author is not responsible for
any personal information this tool fails to redact. You are solely responsible
for verifying all output before sharing it.

By running this script you acknowledge that you are responsible for verifying
the output before sharing it.
================================================================================
```

The same disclaimer is printed at the start of every run — you must type
`I UNDERSTAND` to proceed — and again at the end after the summary.

---

## Quick start

1. Install the requirements for your operating system (below).
2. Put `redact.py` in any folder you like.
3. Run it:

   ```
   python3 redact.py
   ```

The first run creates its own folders next to the script and tells you exactly
where to put your PDFs. **There are no file paths to edit — ever.**

```
<wherever you put redact.py>/
    redact.py
    originals/          <- put your PDF documents here
    redacted_output/    <- redacted copies land here
```

Move the script somewhere else and the folders follow it. It locates itself
with `os.path.dirname(os.path.abspath(__file__))`; nothing is hard-coded.

### What a run looks like

1. The disclaimer prints. You type `I UNDERSTAND`.
2. `originals/` and `redacted_output/` are created if they do not exist.
3. If `originals/` has no PDFs, the script prints the exact full path to it,
   tells you to put your documents there and run again, and exits. Nothing else
   happens.
4. If PDFs are there, it lists them, then prompts for the values to redact.
5. It processes each file, printing a per-page report as it goes.
6. It prints the summary, the verify-every-page reminder, and the disclaimer
   again.

---

## Install

**The Python script itself is cross-platform.** It runs on Windows, macOS and
Linux. It needs only:

- Python 3
- Tesseract (OCR — required for scanned pages)
- Poppler (PDF rendering support)
- the pip packages `pymupdf pytesseract pdf2image pillow`

`numpy` is optional but recommended; without it the OCR preprocessing falls
back to a simpler path.

**WSL is one option, not a requirement.** It is the easiest route for Windows
users because the install is two commands. Mac and Linux users do not need it
and should ignore it entirely.

### Windows

**Recommended: use WSL (Windows Subsystem for Linux).**

Open PowerShell as Administrator and run:

```powershell
wsl --install
```

Reboot when prompted, let Ubuntu finish setting itself up (it asks for a
username and password), then open the **Ubuntu** app and follow the
**Linux / WSL** instructions below.

Microsoft's full guide: <https://learn.microsoft.com/windows/wsl/install>

**Alternative: native Windows (no WSL).** This works, but it is more involved
because Tesseract and Poppler are not installable with a single command and
must be added to your `PATH` by hand:

1. Install Python 3 from <https://www.python.org/downloads/> — tick
   **"Add python.exe to PATH"** in the installer.
2. Install Tesseract from the UB Mannheim build:
   <https://github.com/UB-Mannheim/tesseract/wiki>. Note the install folder
   (typically `C:\Program Files\Tesseract-OCR`).
3. Download Poppler for Windows:
   <https://github.com/oschwartz10612/poppler-windows/releases>. Unzip it
   somewhere permanent and note its `Library\bin` folder.
4. Add **both** folders to your `PATH`:
   Start → search "environment variables" → *Edit the system environment
   variables* → **Environment Variables…** → select **Path** → **Edit** →
   **New** → paste the folder → OK. Close and reopen your terminal.
5. Install the Python packages:

   ```powershell
   pip install pymupdf pytesseract pdf2image pillow numpy
   ```

### Mac

```bash
brew install tesseract poppler
pip install pymupdf pytesseract pdf2image pillow
```

(`brew` is Homebrew — <https://brew.sh> if you do not have it.)

### Linux / WSL

```bash
sudo apt update
sudo apt install -y tesseract-ocr poppler-utils
pip install pymupdf pytesseract pdf2image pillow
```

### Verify the install

```bash
tesseract --version
python3 -c "import fitz, pytesseract, PIL; print('ok')"
```

`tesseract` is **required** for scanned records with no text layer. Without it
those pages are passed through unredacted, and the script says so loudly rather
than pretending they were handled.

### A note on the WSL File Explorer hint

If — and only if — the script detects it is running inside WSL, the
empty-folder message also prints the Windows form of the path
(`\\wsl.localhost\Ubuntu\home\...`) so you can paste it into File Explorer and
drag your PDFs in. **This hint applies to WSL users only.** On Mac, Linux and
native Windows you just get the normal path, because the normal path is already
the one your file manager understands.

---

## Run

```bash
python3 redact.py
```

It prompts for:

| Prompt | Notes |
|---|---|
| Last name, First name, Middle | each matched **standalone** as a whole word, every occurrence, plus every ordering (`Last, First`, `First Last`, `Last First`, `First M Last`, …) |
| DOB | one entry generates ~26 formats — see below |
| SSN | hidden via `getpass`; dashed / plain / spaced, **plus FMP forms** |
| DOD ID / EDIPI | same FMP handling |
| Street, City, State, ZIP | street suffixes expanded both ways (`St` ⇄ `Street`) |
| Extra name spellings | maiden names, known misspellings, initials |

Nothing you type is written to disk, logged, or transmitted — the script makes
no network calls. Values exist only in memory for the duration of the run.

Speed depends on how many pages need OCR. Text-layer pages are near-instant;
scanned pages run two OCR passes each and take a few seconds per page, so a
large scanned record can take an hour or more.

## What it searches for

**DOB** — one entry expands to every common rendering, month names matched
case-insensitively:

```
MM/DD/YYYY  M/D/YYYY  MM-DD-YYYY  M-D-YYYY  MM.DD.YYYY  MMDDYYYY
YYYYMMDD    YYYY-MM-DD  YYYY/MM/DD
07 Jun 1985   7 Jun 1985   07 June 1985   07JUN1985   07-Jun-1985
Jun 07, 1985  June 7, 1985  JUNE 7 1985   Jun. 7, 1985
MM/DD/YY
```

`M/D/YY` forms are deliberately excluded — they fold to as few as four
characters and would redact ordinary numbers all over the chart. The
`MIN_KEY_CHARS = 5` floor enforces this.

**FMP (Family Member Prefix)** — the 2-digit prefix is matched in *either*
position against both the SSN (dashed and undashed) and the DOD ID, with any
separator, and the prefix and identifier are boxed **together** so no fragment
is left showing:

```
20/123-45-6789    20 123456789   20-123456789   20123456789
123-45-6789/20    123456789 20   123456789-20   12345678920
```

The fused, no-separator case is anchored: leading digits are only treated as an
FMP when the remaining digits are *exactly* the entered 9-digit SSN or 10-digit
DOD ID, so an unrelated long number cannot be swept up.

**Labelled and fused SSNs** — legacy military records write `SPONSOR SSN`,
`SPONSOR/SSN`, `SSAN` (the older term), `SVC SSN`, and OCR routinely fuses the
label, the colon, the digits and the FMP into one token. Two mechanisms cover
this:

1. Label patterns matching `SPONSOR`/`SPONSORS`/`SVC`/`SERVICE`/`MBR`/`MEMBER`/
   `PT`/`PATIENT`/`VET` + `SSN`/`SSAN`, with no whitespace required before the
   number and an optional FMP on either side.
2. **Digit extraction** — every non-digit is stripped from each token and each
   small word-window, and the result is checked for *containment* of the
   entered SSN or DOD ID. This needs no separator, label or format to be
   anticipated: `SPONSOR/SSN:20123456789` reduces to `20123456789`, which
   contains the 9-digit SSN, so the whole token is boxed.

Containment must cover the **full** 9-digit SSN or 10-digit DOD ID — a partial
run never matches — so unrelated long numbers are not swept up. When a fused
label+number token matches, the entire token is redacted, label included; that
leaves no fragment of the number visible and costs nothing, since a field label
is not clinical data.

**Names — every occurrence.** Each part (first, middle, last) is matched on its
own as a whole word, case-insensitive, anywhere it appears in any order or
combination. Word boundaries come from tokenisation, so `Lee` does not match
`sleeve` and `Mark` does not match `birthmark`. Fuzzy matching applies at
distance 1 with a minimum length of 4 for name parts.

Two runtime guards, because whole-word matching alone is not enough:

- A name part of **3 characters or fewer** stops and asks before being included.
- A name part that is also an **ordinary word** (`Gray`, `Young`, `Brown`,
  `May`, …) stops and offers three choices: redact every occurrence (default,
  safest), redact only capitalised occurrences, or skip the part. Whole-word
  matching cannot tell the surname *Gray* from the adjective *gray* — both are
  the standalone word — so this is a judgement the script refuses to make
  silently. See the measured trade-off under **Tests**.

**Phone numbers** (generic, no entry needed) — `(XXX) XXX-XXXX`,
`XXX-XXX-XXXX`, `XXX.XXX.XXXX`, bare `XXXXXXXXXX`, `+1` variants, and `DSN`
forms.

**ZIP** (generic, `GENERIC_ZIP = True`) — `\b\d{5}(-\d{4})?\b`. This **will**
also black out unrelated 5-digit numbers (specimen IDs, lot numbers, accession
numbers). That is the intended trade; set `GENERIC_ZIP = False` to turn it off.

**Fuzzy matching** (`FUZZY_ENABLED = True`) — names and IDs are also matched at
Levenshtein distance 1, minimum 5 characters, so a name misread by one
character and a `5` read as `S` in an SSN still get caught. Distance 1 cannot express the commonest
OCR failure of all (`rn` read as `m` — two edits), so alphabetic targets get a
second comparison through a confusable folding of `rn`↔`m`, `vv`↔`w`, `cl`↔`d`,
`0`↔`o`, `1`↔`l`, `5`↔`s`. Dates are excluded from fuzzy matching on purpose:
distance 1 from a DOB hits every neighbouring date in the record.

Every fuzzy hit is listed individually in the final report — file, page, and
the text that matched — so you can confirm each one. Console only; never
written to disk.

## OCR quality

Scanned pages are preprocessed before tesseract sees them
(`preprocess_for_ocr`, the function to tune):

grayscale → 3×3 median denoise → Sauvola local binarization → projection-profile
deskew.

Binarization is **Sauvola** (local, per-neighbourhood), never global Otsu: a
document page is ~97% background, so its histogram is not bimodal and a global
threshold lands inside the background noise and turns a faint-but-readable scan
into a field of black speckle. Global contrast stretching is off for the same
reason.

Deskew rotates the image for OCR only; matched word boxes are mapped back
through the inverse rotation and drawn on the *unrotated* page, so the output
looks the same as the input.

Two passes run per page and their hits are unioned (`OCR_PASSES`): `--psm 3`
(auto-segmentation) on the cleaned image and `--psm 3` on the raw grayscale.
Cleaning helps on some pages and hurts on others, which is exactly why both are
run. Drop one entry from `OCR_PASSES` to halve the time at some cost in catch
rate.

None of this helps with handwriting. It is aimed squarely at typed text in
poor-quality scans.

## Tests

```bash
python3 test_redact.py                    # matcher + text-layer PDF, ~20 seconds
python3 test_redact.py --preproc=on       # degraded-scan OCR level, one config
python3 test_redact.py --preproc=off      # ... the no-preprocessing baseline
python3 test_redact.py --preproc=on --groups=ssn-label,ssn   # just those groups
```

The OCR level runs a real OCR pass per case, so it is slow — use `--groups=` to
re-verify one area without waiting for all 99 cases.

Current results — 99 cases, matcher and text-layer PDF both **99/99 (100%)**,
with 0 over-redaction and 0 false positives on clinical filler.

Degraded-scan OCR level, by scan quality:

| Scan quality | no preprocessing | preprocessing ON |
|---|---|---|
| mild | 100% | 100% |
| moderate | 100% | 100% |
| severe | 81.5% | 92.6% |
| overall | 93.8% | 97.5% |

**The common-word surname trade-off**, measured with last name `Gray` against
5 innocent clinical phrases and 3 genuine surname uses:

| Mode | Surname caught | Clinical phrases damaged |
|---|---|---|
| redact every occurrence (default) | 3/3 | 3/5 — `gray matter` ×2, `gray area` |
| only capitalised | 3/3 | 0/5 |

Whole-word matching does protect substrings — `grayish` and `X-ray` survive in
both modes. What it cannot do is distinguish the surname from the adjective
when both stand alone. Pick the mode at the prompt.

Everything in `test_redact.py` is fake — an invented name, `123-45-6789`, 555
phone numbers, an invented address. It builds its own PDFs and never opens your
`originals/` folder.

## No personal data in this file or the script

Both are safe to share. Every identifier is entered at runtime.
Verify at any time:

```bash
grep -niE "yourlastname|[0-9]{3}-[0-9]{2}-[0-9]{4}" redact.py
```

Only regex patterns and format strings should appear.

## Optional config knobs — you don't need to touch these

There are **no paths to configure**. The folders are found automatically. Every
setting below is tuning only, and the defaults are what the accuracy numbers
above were measured with. They live in the `OPTIONAL` block near the top of
`redact.py`.

| Setting | Default | Purpose |
|---|---|---|
| `FLATTEN_OUTPUT` | `True` | Rasterize output so nothing survives under a black box |
| `FLATTEN_DPI` | `200` | Output resolution; raise for fine print |
| `FLATTEN_GRAYSCALE` | `False` | `True` roughly halves output size |
| `OCR_DPI` | `300` | Lower = faster, less accurate |
| `OCR_MIN_CONF` | `30` | Lower catches more, over-redacts more |
| `OCR_PREPROCESS` | `True` | Clean the raster before tesseract (see above) |
| `OCR_PRE_DESKEW` | `True` | Straighten tilted scans; boxes are mapped back |
| `OCR_PASSES` | `[("pre",3),("raw",3)]` | Two passes per page; drop one to halve the time |
| `OCR_LOW_CONF_PAGE` | `65` | Mean word confidence below this flags the page |
| `FUZZY_ENABLED` | `True` | Distance-1 matching on names and IDs |
| `FUZZY_MIN_LEN` | `5` | Never fuzzy-match anything shorter |
| `FUZZY_CONFUSABLES` | `True` | Also fold `rn`/`m`, `vv`/`w`, `cl`/`d`, `0`/`o` … |
| `GENERIC_PHONE` | `True` | Phone-number patterns |
| `GENERIC_PHONE_BARE10` | `True` | Bare 10-digit runs (single token only) |
| `GENERIC_ZIP` | `True` | `\d{5}(-\d{4})?` — **over-matches by design** |
| `MIN_KEY_CHARS` | `5` | Rejects match keys short enough to cause false positives |
| `SKIP_EXISTING` | `False` | `True` resumes an interrupted run |
| `SANITIZE_FILENAMES` | `True` | Your filenames contain your name |

## Known limits

Automated redaction is a first pass, not a guarantee. It will not catch
handwriting, signatures, letterhead, barcodes/QR codes, stamps, insurance or
member IDs, provider or dependent names, or text that OCR misread badly enough
to fall outside distance 1. Phone numbers and addresses are covered, but only in
the formats listed above.

The final report tells you where to look first: pages flagged for low OCR
confidence, files with zero matches, and every fuzzy match individually.
Those flags narrow the search; they do not replace it.

**Open every output page before sharing anything.**
