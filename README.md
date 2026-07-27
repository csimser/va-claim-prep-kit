# VA Claim Prep Kit

A toolkit for veterans to organize their medical records, understand the VA
rating system, prepare a disability claim, and get ready for C&P exams — using
Claude Code to do the heavy lifting on your own computer.

Built by a veteran who went through the process. Shared so the next person's
version is easier.

---

## READ THIS FIRST — HONEST LIMITS

This kit helps you **organize evidence** and **prepare to advocate for
yourself**. It does NOT do any of the following, and you should not expect it
to:

- **It is NOT a lawyer or an accredited Veterans Service Officer (VSO), and it
  does not replace one.** For filing — and especially for denied, appealed, or
  complex claims — work with a real accredited VSO (free) or a VA-accredited
  attorney. At best this kit helps you walk in better prepared. Find an
  accredited representative at https://www.va.gov/get-help-from-accredited-representative/

- **It does NOT guarantee any rating, or any outcome. Nobody can.** Anyone who
  promises you a specific percentage is lying to you. Rating decisions are made
  by VA raters applying 38 CFR to your evidence and your exam results. No tool,
  no prompt, and no forum post controls that.

- **It does NOT build your claim for you.** The strongest parts of any claim are
  the specific, honest, human details only YOU can provide — what happened, when,
  how it affects your work and your daily life, what you can no longer do. A tool
  can organize evidence. It cannot testify for you.

- **HONESTY IS THE WHOLE GAME.** A tightly documented, truthful claim beats an
  inflated one every single time. The VA pulls and cross-checks your records
  independently. Anything you claim that your records contradict damages the
  credibility of your **entire** claim, including the parts that are real and
  provable. Never exaggerate. Never fabricate. Claim what is real, and document
  it well.

- **Your conditions are real and worth getting TREATMENT for, regardless of any
  rating.** If something hurts, if you can't sleep, if you're struggling — get
  care for it because you deserve to feel better, not because of a percentage.
  The rating is paperwork. Your health is not. Ongoing treatment also happens to
  be the best documentation there is, but that is the second reason, not the
  first.

- **If you are in crisis: the Veterans Crisis Line is 988, then press 1.**
  (Or text 838255, or chat at https://www.veteranscrisisline.net.) It is free,
  confidential, available 24/7, and you do not need to be enrolled in VA care to
  use it. Please use it.

---

## ACCOUNT REQUIREMENTS — what this actually costs

Read this before you start, so nothing is a surprise partway through.

- **This kit uses Claude Code, which requires a PAID Claude account (Pro or
  higher).** There is no free tier that will run this. If you do not already
  have a paid subscription, you will need one.

- **Analyzing a full medical record set is token-intensive.** Military medical
  records routinely run hundreds or thousands of pages. Reading, extracting, and
  cross-referencing all of that against the rating schedule consumes a lot of
  usage.

- **You may hit your plan's usage limits, and may need a higher tier or extra
  usage to finish the full analysis in one pass.** Expect this rather than being
  blindsided by it. Depending on the size of your record set, you may need to
  upgrade your plan, purchase additional usage, or simply wait for your usage
  window to reset and continue where you left off.

- **The batch approach in `prompts/ANALYSIS_PROMPT.md` exists partly for this
  reason.** It processes your records a few files at a time and appends results
  to `claim_analysis.md`, so an interrupted run is resumable instead of lost.
  That helps a great deal — but a large record set can still require an upgraded
  plan or additional usage to get all the way through.

- **Check current plans and pricing at https://claude.com** — this kit is not
  affiliated with Anthropic, cannot quote you a price, and any number written
  here would be out of date. Go look at the current plans yourself.

Budget accordingly, and know that you can stop, top up, and resume.

---

## PRIVACY — read this too

- **When Claude Code analyzes your records, the CONTENT of those records is sent
  to Anthropic's servers to be processed. It is not purely local.** This is how
  Claude Code works — the model runs remotely. Understand that before you point
  it at anything.

- **REDACT your records FIRST with the included tool, then analyze the redacted
  copies.** The analysis needs your *conditions and dates*. It does not need
  your SSN, your name, your date of birth, your DOD ID, or your address. Strip
  those out and the analysis is just as good.

- **`redact.py` runs entirely on your machine and transmits nothing.** It makes
  no network calls. What you type at its prompts is held in memory for that run
  only and is never written to disk.

- **But it is NOT perfect, and you must verify.** It cannot read handwriting. It
  can miss typed text on poor scans, stamps, barcodes, and letterhead. **You must
  open and visually check every page of every redacted file before you trust it
  or share it with anything or anyone.** See `REDACT_README.md` for its full
  limits.

- Keep your unredacted originals somewhere safe and separate. Never upload them
  anywhere.

---

## WHAT'S IN THE KIT

| File | What it is |
|---|---|
| `README.md` | This file. The overview and the honest framing above. Start here. |
| `SETUP_GUIDE.md` | Zero to running: WSL (Windows), Node.js, Claude Code, and the redaction dependencies. You do this once. Mac and Linux have shorter paths. |
| `redact.py` | The local PII redaction tool. Removes typed name, SSN, DOB, DOD ID, phone, and address from your record PDFs, entirely on your machine. You verify every page. |
| `REDACT_README.md` | Full documentation for `redact.py` — what it catches, what it misses, how to verify, and how to tune it. Read this before trusting output. |
| `test_redact.py` | The redaction tool's test suite, run against synthetic fake-identity fixtures. Lets you confirm the tool works on your machine without touching real records. |
| `fetch_38cfr.py` | Downloads 38 CFR Part 4 (the VA rating schedule) from the official eCFR government API into a local `38cfr_part4/` folder, so the analysis can read it locally. |
| `prompts/ANALYSIS_PROMPT.md` | The master prompt. Turns Claude Code into a VSO-style analyst that inventories your redacted records, extracts every documented condition, cross-references the rating schedule, and produces `claim_analysis.md`. |
| `prompts/CP_EXAM_PREP_PROMPT.md` | The C&P exam prep prompt. Walks you condition by condition through the actual rating criteria so you can describe your real symptoms accurately — never so you can inflate them. |
| `LICENSE` | MIT, plus a no-warranty / not-legal-advice note. |
| `.gitignore` | Protects you from accidentally committing your own medical records or PII to a public repository. Do not delete it. |

Two folders get created for you when you run the tools: `originals/` (your
unredacted PDFs go here) and `redacted_output/` (results land here). Both are
already in `.gitignore`.

---

## THE WORKFLOW

### Step 1 — SET UP (once)
Follow `SETUP_GUIDE.md`. Install WSL if you're on Windows, then Node.js, Claude
Code, and the redaction dependencies. Roughly 30–60 minutes, mostly waiting on
downloads. Confirm you have a paid Claude account before you start.

### Step 2 — GATHER your records
Request your complete military medical record. Depending on your situation that
means MHS GENESIS, your MTF's records office, TRICARE, a records request to the
NPRC, and/or your VA health records via https://www.va.gov/health-care/get-medical-records/
Put every PDF in one place. More complete is better — gaps in the record are the
single most common reason a real condition doesn't get rated.

### Step 3 — REDACT and VERIFY
Put your PDFs in the `originals/` folder and run:
```
python3 redact.py
```
It prints a disclaimer, asks you to type `I UNDERSTAND`, prompts for the
identifiers to remove, and writes redacted copies to `redacted_output/`.

**Then verify.** Open every output file and look at every page — especially
handwriting, signatures, poor-quality scans, and anything the run's report
flagged as low-confidence or fuzzy-matched. This step is not optional and it is
not something the tool can do for you. Keep your unredacted originals safe and
separate.

### Step 4 — FETCH the rating schedule
```
python3 fetch_38cfr.py
```
Downloads 38 CFR Part 4 into `38cfr_part4/` — about 100 files, one per section.

Give it time: it's paced so the government server doesn't throttle it, which
means roughly 5 minutes on a good day and 20+ minutes on a bad one. Run it in
its own terminal and go do something else.

**If it fails or stops early, that's fine and it's not your setup.** It keeps
whatever it downloaded, lists what's missing in `38cfr_part4/MANIFEST.md`, and
prints fallback instructions. You can re-run it later, or just skip it — Claude
Code can look the criteria up on ecfr.gov live during the analysis instead. It's
slower and uses more tokens that way, but it works.

### Step 5 — ANALYZE
Start Claude Code in the kit folder, then paste the contents of
`prompts/ANALYSIS_PROMPT.md`. Fill in the `MY CONTEXT` block first (branch,
rank, years, separation date, BDD status, deployments and exposures, and your
own honest rough list of what you're dealing with).

Point it at your **`redacted_output/` folder — never your originals.**

It will inventory your files and stop, propose a batch plan and stop, then work
through the batches one at a time, appending to `claim_analysis.md`. Approve each
step. This is the token-intensive part; see ACCOUNT REQUIREMENTS above.

### Step 6 — DECIDE what to claim
Read the analysis. **You** decide what to claim, and you decide honestly. Add
the human details the records can't capture — what happened, what you can't do
anymore, what a bad day actually looks like. This is where you, not the tool, do
the real work. Cut anything the records don't support. A shorter honest claim is
stronger than a long padded one.

### Step 7 — FILE with a VSO
Take `claim_analysis.md` and your evidence to an **accredited VSO** and file
through them. They are free, they do this every day, and they catch things you
will miss. If you're still in and eligible, file **BDD 180–90 days before
separation**. Add your dependents. Flag any qualifying exposures for PACT Act
consideration.

### Step 8 — PREP for your C&P exams
When exams get scheduled, use `prompts/CP_EXAM_PREP_PROMPT.md`. It walks you
through each documented condition against the actual rating criteria so you can
describe your real symptoms accurately and completely.

The universal rules: describe your **worst** days honestly, not your best ones;
don't take pain medication before a musculoskeletal exam; stop range-of-motion
**at the pain**, don't push through it; at a mental health exam never say "I'm
fine" out of reflex; and always describe **functional impact** — what the
condition stops you from doing at work and at home.

Do not exaggerate. It is wrong, and it is self-defeating: examiners and raters
read your whole record, and one inflated claim taints the rest.

### Step 9 — READ your own results
After your exams, request your C-file and your completed DBQs and actually read
them against your notes. Examiners under-document things — it happens constantly
and it is usually not malice. If something real was missed or recorded wrong,
that is grounds for a Higher-Level Review or a supplemental claim. **A low first
decision is not the end of the process.** Go back to your VSO with the specific
discrepancy.

---

## DISCLAIMER

Provided **as-is, with no warranty of any kind**, express or implied.

This kit is **not legal advice and not medical advice**. It is not affiliated
with, endorsed by, or connected to the Department of Veterans Affairs, any
Veterans Service Organization, or Anthropic.

The author is not responsible for claim outcomes, for any personal information a
tool in this kit fails to redact, or for how anyone chooses to use it.

**You are responsible for verifying your own redacted files before sharing them,
and you are responsible for the accuracy and honesty of your own claim.**

The rating criteria discussion produced by these prompts is a research aid, not
a legal determination. The current official text at https://www.ecfr.gov governs,
and an accredited VSO or attorney is who should read it with you.

---

Be honest. Document what's real. Get treatment for what's wrong. Get a real VSO.

**Veterans Crisis Line: 988, then press 1.**
