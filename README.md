# VA Claim Prep Kit

A browser app for organizing medical records, reading the VA rating
schedule, preparing a disability claim, and getting ready for C&P exams.
The main path is the web page. PDFs stay in the browser. You still decide
what to claim, and you still file with a real representative.

The Python kit remains available as an alternative for people who want
the local scripts and Claude Code.

I built this after going through the claim process myself. I'm sharing it
so the next person has an easier start.

## Limits

This kit helps you organize evidence and prepare to speak for yourself.
It does not do the following:

- It is not a lawyer or an accredited Veterans Service Officer (VSO), and
  it does not replace one. For filing, and especially for denied, appealed,
  or complex claims, work with an accredited VSO (free) or a VA-accredited
  attorney. Find an accredited representative at
  https://www.va.gov/get-help-from-accredited-representative/

- It does not guarantee any rating or any outcome. Rating decisions are
  made by VA raters applying 38 CFR to your evidence and exam results.

- It does not build the claim for you. The details that matter are the
  ones only you can provide: what happened, when, how it affects work and
  daily life, and what you can no longer do. A tool can organize evidence.
  It cannot testify for you.

- Keep the claim truthful. A documented, accurate claim holds up better
  than an inflated one. The VA pulls and cross-checks records on its own.
  Anything that contradicts those records can damage the credibility of
  the whole claim, including the parts that are real. Claim what is real
  and document it.

- Get treatment for conditions that need care, whether or not a rating
  follows. Ongoing treatment is also useful documentation, but care comes
  first.

- If you are in crisis: **Veterans Crisis Line: 988, then press 1.**
  You can also text 838255 or chat at https://www.veteranscrisisline.net.
  The line is free, confidential, and open 24/7. You do not need to be
  enrolled in VA care to use it.

## Account requirements

- This kit uses Claude Code, which requires a paid Claude account (Pro or
  higher). There is no free tier that will run this.

- Analyzing a full medical record set uses a lot of tokens. Military
  medical records often run hundreds or thousands of pages.

- You may hit your plan's usage limits. You may need a higher tier, extra
  usage, or a wait until the usage window resets. The batch approach in
  `prompts/ANALYSIS_PROMPT.md` processes records a few files at a time and
  appends results to `claim_analysis.md`, so an interrupted run can resume.

- Check current plans and pricing at https://claude.com. This kit is not
  affiliated with Anthropic and cannot quote a current price.

## Privacy

- When Claude Code analyzes records, the content of those records is sent
  to Anthropic's servers. The model runs remotely. The analysis is not
  purely local.

- Redact records first with the included tool, then analyze the redacted
  copies. The analysis needs conditions and dates. It does not need your
  SSN, name, date of birth, DOD ID, or address.

- `redact.py` runs on your machine and makes no network calls. Values you
  type at its prompts stay in memory for that run and are not written to
  disk.

- Redaction is not perfect. It cannot read handwriting. It can miss typed
  text on poor scans, stamps, barcodes, and letterhead.
  **Open every output page before you share or upload a file.**
  See `REDACT_README.md` for the full limits.

- Keep unredacted originals somewhere safe and separate. Do not upload
  them.

## Files in the kit

| File | What it is |
|---|---|
| `README.md` | Overview, limits, and workflow. Start here. |
| `SETUP_GUIDE.md` | Setup for WSL on Windows, plus shorter Mac and Linux paths. You do this once. |
| `va-claim-prep` | Main command. Run with no arguments for the guided steps, or use a subcommand. |
| `redact.py` | Wrapper for the local PII redaction tool. Same job as `va-claim-prep redact`. |
| `REDACT_README.md` | Redaction tool details: what it catches, what it misses, how to verify, and how to tune it. |
| `test_redact.py` | Redaction tests on synthetic fixtures. Use this to confirm the tool works on your machine. |
| `fetch_38cfr.py` | Wrapper for the 38 CFR Part 4 download. Same job as `va-claim-prep fetch-rules`. |
| `test_fetch_38cfr.py` | Small live check that the eCFR download path works. Skips if the machine is offline. |
| `requirements.txt` | Python package pins for the redaction tools. |
| `pyproject.toml` | Package metadata and the `va-claim-prep` console entry point. |
| `prompts/ANALYSIS_PROMPT.md` | Prompt for Claude Code. Inventories redacted records, extracts documented conditions, checks them against the rating schedule, and writes `claim_analysis.md`. |
| `prompts/CP_EXAM_PREP_PROMPT.md` | Prompt for C&P exam prep. Walks through documented conditions against the rating criteria so you can describe real symptoms accurately. |
| `LICENSE` | MIT license, plus a no-warranty and not-legal-advice notice. |
| `.gitignore` | Keeps medical records and analysis output out of git. Do not delete it. |

The tools create `originals/` for unredacted PDFs and `redacted_output/`
for results. Both folders are already in `.gitignore`.

## Workflow

### Step 1. Open the browser app

Use the hosted page, or download the single HTML file and open it in the
browser. `SETUP_GUIDE.md` has the short steps. The hosted page can be
installed from the browser menu after one online visit, and then it works
offline.

Drop the record PDFs on the page, type `I UNDERSTAND`, enter the
identifiers to remove, and redact. Open every output page and mark it
checked. Analysis stays locked until every page is checked.

If you use analysis in the browser, you need your own AI provider key
(Anthropic, OpenAI, or OpenRouter). The key stays in memory unless you
choose to store it. Only redacted text is sent to the AI provider you
choose. The original PDFs are not uploaded by the page.

You can also download a Claude Code zip if you already use Claude Code.
Claude Code is Anthropic's tool that can read files on your computer.
It can run the same analysis with a Pro, Max, or Ultra subscription
instead of API credits. The zip holds the redacted PDFs, the prompts,
and step-by-step instructions. If you do not know what Claude Code is,
skip it. The chat upload and the in-page analysis do the same job.

### Step 2. Python alternative, set up once

Follow the Python sections of `SETUP_GUIDE.md` if you want the local
scripts instead of the browser app. On Windows, that path still uses WSL.
Mac and Linux skip WSL. Confirm you have a paid Claude account before you
start the Claude Code path.

After install, you can run `va-claim-prep` with no arguments to walk
through the steps. Each step can be skipped.

### Step 2. Gather records

Request the complete military medical record. Depending on your situation
that can mean MHS GENESIS, the MTF records office, TRICARE, an NPRC
request, and VA health records via
https://www.va.gov/health-care/get-medical-records/.
Put every PDF in one place. Gaps in the record are a common reason a real
condition does not get rated.

### Step 3. Redact and verify

Put the PDFs in `originals/` and run:

```
va-claim-prep redact
```

`python3 redact.py` still works and does the same thing.

The script prints a disclaimer, asks you to type `I UNDERSTAND`, prompts
for the identifiers to remove, and writes redacted copies to
`redacted_output/`.

**Open every output page before you share or upload a file.**
Check handwriting, signatures, poor scans, and anything the run flagged as
low-confidence or fuzzy-matched. Keep unredacted originals safe and
separate.

### Step 4. Fetch the rating schedule

```
va-claim-prep fetch-rules
```

`python3 fetch_38cfr.py` still works and does the same thing.

This downloads 38 CFR Part 4 into `38cfr_part4/`, about 100 files, one per
section.

The download is paced so the government server is less likely to throttle
it. Plan on about 5 minutes on a good day and 20 or more on a slow one.

If it fails or stops early, it keeps what it downloaded, lists missing
sections in `38cfr_part4/MANIFEST.md`, and prints fallback instructions.
You can re-run it later, or skip it. Claude Code can look criteria up on
ecfr.gov during analysis. That path is slower and uses more tokens.

### Step 5. Analyze

Run:

```
va-claim-prep analyze
```

The helper refuses `originals/` and refuses an empty `redacted_output/`.
It asks for the `MY CONTEXT` fields, writes them to `my_context.md`, and
writes a filled prompt to `prompts/ANALYSIS_PROMPT.filled.md`. It does
not ask for SSN, date of birth, name, or address. Then start Claude Code
in the kit folder and paste the filled prompt.

You can still paste `prompts/ANALYSIS_PROMPT.md` yourself and fill the
placeholders by hand. Point Claude Code at `redacted_output/`. Do not
point it at the originals.

It inventories the files and stops, proposes a batch plan and stops, then
works through the batches one at a time and appends to `claim_analysis.md`.
Approve each step. This is the token-heavy part. See account requirements
above.

### Step 6. Decide what to claim

Read the analysis. You decide what to claim, and you keep it accurate.
Add the details the records cannot capture: what happened, what you cannot
do anymore, and what a bad day looks like. Cut anything the records do not
support.

### Step 7. File with a VSO

Take `claim_analysis.md` and your evidence to an accredited VSO and file
through them. VSOs are free, they do this every day, and they catch things
you will miss. If you are still in and eligible, file BDD 180 to 90 days
before separation. Add dependents. Flag qualifying exposures for PACT Act
consideration.

### Step 8. Prep for C&P exams

When exams are scheduled, run:

```
va-claim-prep exam-prep
```

That fills `prompts/CP_EXAM_PREP_PROMPT.md` and writes
`prompts/CP_EXAM_PREP_PROMPT.filled.md`. Paste the filled prompt into
Claude Code. The prompt walks through each documented condition against
the rating criteria so you can describe real symptoms accurately and
completely.

Describe your worst days, not your best ones. Do not take pain medication
before a musculoskeletal exam. Stop range-of-motion testing at the pain.
At a mental health exam, never say "I'm fine" out of reflex. Always
describe functional impact: what the condition stops you from doing at
work and at home.

Do not exaggerate. It is wrong, and it works against you. Examiners and
raters read the whole record.

### Step 9. Read your results

After the exams, request the C-file and completed DBQs and read them
against your notes. Examiners miss or under-document things. If something
real was missed or recorded wrong, that can support a Higher-Level Review
or a supplemental claim. A low first decision is not the end of the
process. Take the specific discrepancy back to your VSO.

## Disclaimer

Provided as-is, with no warranty of any kind, express or implied.

This kit is not legal advice and not medical advice. It is not affiliated
with, endorsed by, or connected to the Department of Veterans Affairs, any
Veterans Service Organization, or Anthropic.

The author is not responsible for claim outcomes, for personal information
a tool in this kit fails to redact, or for how anyone chooses to use it.

You are responsible for checking redacted files before sharing them, and
for the accuracy of your own claim.

Rating-criteria discussion from these prompts is a research aid, not a
legal determination. The current official text at https://www.ecfr.gov
governs. An accredited VSO or attorney should read it with you.

**Veterans Crisis Line: 988, then press 1.**
