# redact.py: PDF redaction for medical records

Part of the VA Claim Prep Kit. Start at `README.md` for the workflow, and
see `SETUP_GUIDE.md` to install the dependencies. This file documents the
redaction tool.

Redact and check the output before the analysis step. When Claude Code
analyzes records, their content is sent to Anthropic's servers. The
analysis needs conditions and dates. It does not need SSN, name, or DOB.

```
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
  - It can miss typed text on poor scans, and it can miss stamps, barcodes,
    letterhead, member IDs, QR codes, and other people's information.
  - You are responsible for the result. Open and inspect every page of
    every output file before sharing, uploading, or sending it. One missed
    page is a full disclosure of private information.

Privacy:
  - This script runs on the local computer. The information you enter and
    the documents it processes are not transmitted to the internet, a
    server, or a third party. Reading, OCR, matching, and redaction happen
    on the machine only.
  - Values typed at the prompts stay in memory for that run. They are not
    written to disk.
  - This privacy statement covers this script only. If you later feed
    records into an online service or AI tool, that is a separate action
    that may transmit data. Redact and check the output first.

Not legal advice:
This tool helps prepare documents. It does not replace an accredited
Veterans Service Officer (VSO) or an attorney. For denied or complex
claims, get qualified help.

No warranty:
Provided as-is, with no warranty of any kind. The author is not
responsible for personal information this tool fails to redact. You are
responsible for checking all output before sharing it.

By running this script you acknowledge that you are responsible for
checking the output before sharing it.
================================================================================
```

The same disclaimer prints at the start of every run. You must type
`I UNDERSTAND` to proceed. It prints again at the end after the summary.

**Open every output page before you share or upload a file.**

## Quick start

1. Install the requirements for your operating system. `SETUP_GUIDE.md`
   is the full walkthrough. A virtual environment is recommended.
2. Put the kit files in one folder.
3. Run:

   ```
   va-claim-prep redact
   ```

   `python3 redact.py` still works.

The first run creates folders next to the script and prints where to put
the PDFs.

```
<kit folder>/
    redact.py
    originals/          <- put PDF documents here
    redacted_output/    <- redacted copies land here
```

The script locates itself with
`os.path.dirname(os.path.abspath(__file__))`. Paths are not hard-coded.

### What a run looks like

1. The disclaimer prints. You type `I UNDERSTAND`.
2. `originals/` and `redacted_output/` are created if they do not exist.
3. If `originals/` has no PDFs, the script prints the full path, tells you
   to put documents there, and exits.
4. If PDFs are there, it lists them, then prompts for the values to redact.
5. It processes each file and prints a per-page report.
6. It prints the summary, the reminder to check every page, and the
   disclaimer again.

## Install

The script runs on Windows, macOS, and Linux. It needs:

- Python 3
- Tesseract, required for scanned pages
- the pip packages `pymupdf`, `pytesseract`, `pillow`, and `numpy`

`numpy` is used by OCR preprocessing. Without it, the script falls back
to a simpler path and catch rate on poor scans drops.

WSL is the supported Windows path in this kit. Mac and Linux users do not
need WSL.

A virtual environment is recommended on every OS. `SETUP_GUIDE.md` shows
the commands.

### Windows

Recommended: WSL. Follow `SETUP_GUIDE.md`.

Microsoft's WSL install guide:
https://learn.microsoft.com/windows/wsl/install

Native Windows also works, but Tesseract has to be installed and added to
`PATH` by hand:

1. Install Python 3 from https://www.python.org/downloads/ and enable
   "Add python.exe to PATH" in the installer.
2. Install Tesseract from the UB Mannheim build:
   https://github.com/UB-Mannheim/tesseract/wiki
   Note the install folder, typically `C:\Program Files\Tesseract-OCR`.
3. Add the Tesseract folder to PATH: Start, search "environment
   variables", Edit the system environment variables, Environment
   Variables, Path, Edit, New, paste the folder, OK. Close and reopen the
   terminal.
4. Create a virtual environment and install the Python packages:

   ```powershell
   python -m venv %USERPROFILE%\venvs\va-claim-prep-kit
   %USERPROFILE%\venvs\va-claim-prep-kit\Scripts\activate
   pip install -r requirements.txt
   pip install -e .
   ```

### Mac

```bash
brew install tesseract
python3 -m venv ~/.venvs/va-claim-prep-kit
source ~/.venvs/va-claim-prep-kit/bin/activate
python3 -m pip install -r requirements.txt
python3 -m pip install -e .
```

Homebrew: https://brew.sh

### Linux / WSL

```bash
sudo apt update
sudo apt install -y tesseract-ocr python3-venv
python3 -m venv ~/.venvs/va-claim-prep-kit
source ~/.venvs/va-claim-prep-kit/bin/activate
python3 -m pip install -r requirements.txt
python3 -m pip install -e .
```

### Verify the install

```bash
tesseract --version
python3 -c "import pymupdf, pytesseract, PIL; print('ok')"
```

Tesseract is required for scanned records with no text layer. Without it,
those pages pass through unredacted, and the script says so.

### WSL File Explorer hint

If the script detects WSL, the empty-folder message also prints the
Windows form of the path (`\\wsl.localhost\Ubuntu\home\...`) so you can
paste it into File Explorer. On Mac, Linux, and native Windows you get
the normal path.

## Run

```bash
va-claim-prep redact
```

`python3 redact.py` still works.

It prompts for:

| Prompt | Notes |
|---|---|
| Last name, first name, middle | Each matched as a whole word, every occurrence, plus common orderings (`Last, First`, `First Last`, `Last First`, `First M Last`, and similar) |
| DOB | One entry generates about 26 formats. See below. |
| SSN | Hidden with `getpass`. Dashed, plain, and spaced forms, plus FMP forms. |
| DOD ID / EDIPI | Same FMP handling. |
| Street, city, state, ZIP | Street suffixes expanded both ways (`St` and `Street`). |
| Extra name spellings | Maiden names, known misspellings, initials. |

Nothing typed is written to disk, logged, or transmitted. The script
makes no network calls. Values exist only in memory for the run.

Text-layer pages are fast. Scanned pages run two OCR passes and take a
few seconds per page. A large scanned record can take an hour or more.

## What it searches for

DOB: one entry expands to common renderings. Month names match without
regard to case.

```
MM/DD/YYYY  M/D/YYYY  MM-DD-YYYY  M-D-YYYY  MM.DD.YYYY  MMDDYYYY
YYYYMMDD    YYYY-MM-DD  YYYY/MM/DD
07 Jun 1985   7 Jun 1985   07 June 1985   07JUN1985   07-Jun-1985
Jun 07, 1985  June 7, 1985  JUNE 7 1985   Jun. 7, 1985
MM/DD/YY
```

`M/D/YY` forms are excluded. They fold to as few as four characters and
would redact ordinary numbers. The `MIN_KEY_CHARS = 5` floor enforces
this.

FMP (Family Member Prefix): the 2-digit prefix is matched in either
position against both the SSN (dashed and undashed) and the DOD ID, with
any separator. The prefix and identifier are boxed together.

```
20/123-45-6789    20 123456789   20-123456789   20123456789
123-45-6789/20    123456789 20   123456789-20   12345678920
```

The fused, no-separator case is anchored. Leading digits count as an FMP
only when the remaining digits are exactly the entered 9-digit SSN or
10-digit DOD ID.

Labelled and fused SSNs: legacy military records write `SPONSOR SSN`,
`SPONSOR/SSN`, `SSAN`, `SVC SSN`, and OCR often fuses the label, colon,
digits, and FMP into one token. Two mechanisms cover this:

1. Label patterns matching `SPONSOR` / `SPONSORS` / `SVC` / `SERVICE` /
   `MBR` / `MEMBER` / `PT` / `PATIENT` / `VET` plus `SSN` / `SSAN`, with
   optional FMP on either side.
2. Digit extraction: every non-digit is stripped from each token and each
   small word window, and the result is checked for the full entered SSN
   or DOD ID. `SPONSOR/SSN:20123456789` reduces to `20123456789`, which
   contains the 9-digit SSN, so the whole token is boxed.

Containment must cover the full 9-digit SSN or 10-digit DOD ID. A partial
run does not match. When a fused label and number match, the whole token
is redacted, including the label.

Names: each part (first, middle, last) is matched as a whole word,
without regard to case, in any order or combination. Word boundaries come
from tokenization, so `Lee` does not match `sleeve` and `Mark` does not
match `birthmark`. Fuzzy matching applies at distance 1 with a minimum
length of 4 for name parts.

Two runtime guards:

- A name part of 3 characters or fewer stops and asks before it is
  included.
- A name part that is also an ordinary word (`Gray`, `Young`, `Brown`,
  `May`, and others) stops and offers three choices: redact every
  occurrence (default), redact only capitalized occurrences, or skip the
  part. Whole-word matching cannot tell the surname Gray from the
  adjective gray. See the measured trade-off under Tests.

Phone numbers (generic, no entry needed): `(XXX) XXX-XXXX`,
`XXX-XXX-XXXX`, `XXX.XXX.XXXX`, bare `XXXXXXXXXX`, `+1` variants, and
`DSN` forms.

ZIP (generic, `GENERIC_ZIP = True`): `\b\d{5}(-\d{4})?\b`. This also
blacks out unrelated 5-digit numbers such as specimen IDs, lot numbers,
and accession numbers. That is the intended trade. Set
`GENERIC_ZIP = False` to turn it off.

Fuzzy matching (`FUZZY_ENABLED = True`): names and IDs also match at
Levenshtein distance 1, minimum 5 characters, so a one-character OCR miss
can still be caught. Distance 1 cannot express `rn` read as `m`, which is
two edits, so alphabetic targets get a second comparison through a
confusable folding of `rn`/`m`, `vv`/`w`, `cl`/`d`, `0`/`o`, `1`/`l`,
`5`/`s`. Dates are excluded from fuzzy matching. Distance 1 from a DOB
hits neighboring dates in the record.

Every fuzzy hit is listed in the final report with file, page, and the
matched text. Console only. Never written to disk.

## OCR quality

Scanned pages are preprocessed before Tesseract sees them
(`preprocess_for_ocr`):

grayscale, 3x3 median denoise, Sauvola local binarization, then
projection-profile deskew.

Binarization is Sauvola (local), not global Otsu. A document page is
about 97% background, so a global threshold tends to turn a faint scan
into speckle. Global contrast stretching is off for the same reason.

Deskew rotates the image for OCR only. Matched word boxes are mapped back
through the inverse rotation and drawn on the unrotated page.

Two passes run per page and the hits are unioned (`OCR_PASSES`): `--psm 3`
on the cleaned image and `--psm 3` on the raw grayscale. Cleaning helps
on some pages and hurts on others, which is why both run. Drop one entry
from `OCR_PASSES` to cut the time, at some cost in catch rate.

None of this helps with handwriting. It is aimed at typed text in poor
scans.

## Tests

```bash
python3 test_redact.py                    # matcher and text-layer PDF
python3 test_redact.py --ocr              # also run the OCR level
python3 test_redact.py --ocr-only         # OCR level only
python3 test_redact.py --preproc=on       # OCR level, preprocessing on
python3 test_redact.py --preproc=off      # OCR level, no preprocessing
python3 test_redact.py --ocr --groups=ssn-label,ssn
```

The OCR level runs a real OCR pass per case, so it is slow. Use
`--groups=` to re-check one area.

`test_redact.py` exits 0 only when the required checks pass. Levels 1 and
2 must catch every case, and the clinical filler lines must stay
unredacted. In OCR mode, misses also produce a nonzero exit.

Current results on synthetic fixtures, measured with Tesseract 5.3.4 and
PyMuPDF 2.3:

- Matcher: 99/99
- Text-layer PDF: 99/99
- Over-redaction on case lines: 0
- Clinical filler false positives: 0

Degraded-scan OCR, same versions:

| Scan quality | Preprocessing off | Preprocessing on |
|---|---|---|
| mild | 33/33 (100%) | 33/33 (100%) |
| moderate | 33/33 (100%) | 33/33 (100%) |
| severe | 28/33 (84.8%) | 32/33 (97.0%) |
| overall | 94/99 (94.9%) | 98/99 (99.0%) |

The remaining miss with preprocessing on was a severe scan of
`JUNE 7, 1985`. OCR results vary with Tesseract version and scan quality.
These numbers are fixture results, not a measurement on real records.

Common-word surname trade-off, last name `Gray`, 5 innocent clinical
phrases and 3 genuine surname uses:

| Mode | Surname caught | Clinical phrases damaged |
|---|---|---|
| redact every occurrence (default) | 3/3 | 3/5 (`gray matter` twice, `gray area`) |
| only capitalized | 3/3 | 0/5 |

Whole-word matching still protects substrings: `grayish` and `X-ray`
survive in both modes. It cannot tell the surname from the adjective when
both stand alone. Pick the mode at the prompt.

Everything in `test_redact.py` is fake: an invented name, `123-45-6789`,
555 phone numbers, an invented address. It builds its own PDFs and never
opens `originals/`.

## No personal data in this file or the script

Both are safe to share. Every identifier is entered at runtime.
Check at any time:

```bash
grep -niE "yourlastname|[0-9]{3}-[0-9]{2}-[0-9]{4}" redact.py
```

Only regex patterns and format strings should appear.

## Optional config knobs

There are no paths to configure. The folders are found automatically.
The settings below are tuning only. Defaults are what the accuracy
numbers above were measured with. They live in the optional block near
the top of `redact.py`.

| Setting | Default | Purpose |
|---|---|---|
| `FLATTEN_OUTPUT` | `True` | Rasterize output so nothing survives under a black box |
| `FLATTEN_DPI` | `200` | Output resolution. Raise for fine print. |
| `FLATTEN_GRAYSCALE` | `False` | `True` roughly halves output size |
| `OCR_DPI` | `300` | Lower is faster and less accurate |
| `OCR_MIN_CONF` | `30` | Lower catches more and over-redacts more |
| `OCR_PREPROCESS` | `True` | Clean the raster before Tesseract |
| `OCR_PRE_DESKEW` | `True` | Straighten tilted scans. Boxes are mapped back. |
| `OCR_PASSES` | `[("pre",3),("raw",3)]` | Two passes per page. Drop one to cut the time. |
| `OCR_LOW_CONF_PAGE` | `65` | Mean word confidence below this flags the page |
| `FUZZY_ENABLED` | `True` | Distance-1 matching on names and IDs |
| `FUZZY_MIN_LEN` | `5` | Never fuzzy-match anything shorter |
| `FUZZY_CONFUSABLES` | `True` | Also fold `rn`/`m`, `vv`/`w`, `cl`/`d`, `0`/`o`, and similar pairs |
| `GENERIC_PHONE` | `True` | Phone-number patterns |
| `GENERIC_PHONE_BARE10` | `True` | Bare 10-digit runs, single token only |
| `GENERIC_ZIP` | `True` | `\d{5}(-\d{4})?`. Over-matches by design. |
| `MIN_KEY_CHARS` | `5` | Rejects match keys short enough to cause false positives |
| `SKIP_EXISTING` | `False` | `True` resumes an interrupted run |
| `SANITIZE_FILENAMES` | `True` | Strips entered identifiers out of output filenames |

## Known limits

Automated redaction is a first pass. It will not catch handwriting,
signatures, letterhead, barcodes, QR codes, stamps, insurance or member
IDs, provider or dependent names, or text that OCR misread badly enough
to fall outside distance 1. Phone numbers and addresses are covered only
in the formats listed above.

The final report shows where to look first: pages flagged for low OCR
confidence, files with zero matches, and every fuzzy match. Those flags
narrow the search. They do not replace a page-by-page check.

**Open every output page before you share or upload a file.**
