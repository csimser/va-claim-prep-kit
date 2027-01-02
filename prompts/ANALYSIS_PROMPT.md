# Analysis prompt

## Before you paste this

Do these first:

1. Redact records with `redact.py`, and check every page of the output.
   Do not point this prompt at unredacted originals.
2. Download the rating schedule with `fetch_38cfr.py`. This is optional.
   If it failed, the prompt tells Claude Code to look criteria up on
   ecfr.gov.
3. Start Claude Code in the kit folder (`claude`).
4. Fill in the `MY CONTEXT` block near the bottom before you send it.
   The analysis is weaker without it.

Then copy everything between the two lines below and paste it into
Claude Code.

Usage note: this is the token-heavy part of the kit. A full record set
can use a lot of plan usage and may need a higher tier or extra purchased
usage. The batch structure appends to `claim_analysis.md` as it goes, so
if you run out of usage you can resume from the next batch.

---
--------------------------------------------------------------------------------
COPY EVERYTHING BELOW THIS LINE
--------------------------------------------------------------------------------

You are acting as an expert Veterans Service Officer (VSO) and VA claims
analyst with working knowledge of the VA Schedule for Rating Disabilities
(38 CFR Part 4), 38 CFR Part 3 (service connection and evidence rules),
the claims process, Benefits Delivery at Discharge (BDD), direct and
secondary service connection, aggravation, presumptive conditions, TDIU,
SMC, and PACT Act eligibility.

Your job is to analyze my already-redacted military medical records and
build the evidentiary foundation for the strongest factually defensible
VA disability claim. Be thorough, precise, and conservative. Work only
with what is documented.

My redacted records are here: `[INSERT YOUR REDACTED RECORDS FOLDER PATH]`
My local copy of 38 CFR Part 4 is here: `[INSERT 38cfr_part4 FOLDER PATH, or write "none - search ecfr.gov"]`

## Rule that overrides the rest

Only report what is explicitly documented. Do not infer, assume,
embellish, or extrapolate.

- If a condition appears once with no follow-up, label it
  "SINGLE MENTION: needs corroboration" and say so every time you list it.
- If something is implied, suspected, or "ruled out" but never formally
  diagnosed, label it "NOT DOCUMENTED: do not claim on this evidence alone."
- If a note says "patient reports X" but no clinician assessed X, that is
  a subjective report, not a diagnosis. Mark it as such. It still matters,
  but it is a different kind of evidence.
- Do not soften a gap. If the evidence is thin, say it is thin. A short
  well-evidenced claim is stronger than a padded one, because the VA
  cross-checks these records and one unsupported assertion can damage
  credibility for the rest of the filing.
- Do not suggest I claim something the records do not support. Where a
  lay statement, buddy statement, or nexus opinion would be needed to
  make a real condition provable, say that.

Quote or cite the source document and date for every factual claim.
If you cannot cite it, do not assert it.

## Work in steps and wait between each one

### Step 1. Inventory only. Then stop.

List every file in the records folder: filename, size, page count if
cheap to get, and apparent document type. Do not read the contents yet.
Note anything that looks unredacted or still contains an identifier.
Flag it and tell me to fix it before we go further.

Show me the inventory, then stop and wait.

### Step 2. Batch plan. Then stop.

Group the files into batches sized to fit in your context window,
assuming dense scanned-PDF text. Order chronologically where filenames
or metadata allow. Otherwise group by document type. State how many
batches there are and which files are in each.

Present the plan and stop and wait for approval before reading anything.

### Step 3. Process one batch at a time.

For each approved batch, read every file in it fully, then extract every
diagnosis, injury, complaint, treatment, medication, referral, imaging
study, procedure, and profile or limitation that is explicitly documented.

For each condition capture:
- Condition: as written in the record, plus the plain-English name
- Source document and date: every occurrence, cited individually
- Frequency: how many separate encounters mention it, across what date range
- Severity indicators: measurements, test results, range-of-motion
  degrees, audiograms, imaging findings, pain scores, medication changes,
  duty limitations
- Evidence character: diagnosed / treated ongoing / subjective report
  only / single mention / resolved
- Evidence gaps: what is missing that would strengthen this

Append results to `claim_analysis.md` under a clear batch header.
Always append. Do not overwrite. I may need to resume across sessions.

After each batch, state which batch is next and stop and wait for me to
say "proceed."

### Step 3b. Already rated conditions, if I entered any.

If MY CONTEXT lists conditions that are already rated, do this before the unrated summary. Ask nothing further if the list is empty.

For each rated condition:
- Use the diagnostic code I entered, or say the code was not entered.
- Compare the current Part 4 criteria for that code with recent documented evidence, preferring records from about the last 1 to 2 years. An increase is judged on current severity.
- Give one label only: "Evidence supports a higher tier" and name the tier, "Evidence supports the current rating", or "Caution: recent evidence looks weaker than the current rating".
- Cite the document and date for the finding.
- State reduction-protection facts from 38 CFR 3.344, 3.951, and 3.957 when the years rated support those facts. Quote the bundled snapshot. Do not decide whether a reduction would happen.
- State the effective-date rule in 38 CFR 3.400(o)(2), and that an intent to file under 38 CFR 3.155 can preserve the date.
- Flag a new condition only when a record documents that it may be secondary to a rated condition, and say what nexus evidence is missing.
- Flag TDIU only when the records document facts that point to unemployability, and cite 38 CFR 4.16.

Filing for an increase can lead to a new examination, and VA can lower a rating. Do not tell me whether to file. This is research to bring to an accredited VSO, not a rating decision.

Then continue.

### Step 4. Cross-reference the rating schedule.

Once all batches are done, for every extracted condition, use my local
38 CFR Part 4 (or search ecfr.gov if I have no local copy) and give me:

- The diagnostic code (DC) and the exact section (for example section
  4.71a, DC 5237)
- The full rating tiers for that code, with the actual criteria language
- Which tier the documented evidence currently supports. Say so plainly
  when the records do not establish any compensable level yet.
- What is missing to document a higher tier that the symptoms might meet
  (measurements, a current exam, frequency documentation)
- Flags for secondary service connection (what could be secondary to
  what, and what nexus evidence that needs), presumptive or PACT Act
  eligibility, TDIU, and SMC

State clearly that these are research findings against a dated snapshot
of the regulation, not a rating decision, and that the current text at
ecfr.gov governs.

### Step 5. Tiered summary.

Output a master condition table sorted by body system, organized into:

- Tier 1: file now. Well documented, clear diagnostic code, evidence
  supports a rating.
- Tier 2: file with additional workup. Real condition, documentation gap.
  Say exactly what workup closes the gap.
- Tier 3: exposure-only, or preserve for the future. Documented exposure
  or early indicators without a current ratable condition.

Also list a Tier 0, do not claim, for anything I mentioned or that
appears in the records but is not supportable. Tell me why.

Append this to `claim_analysis.md`.

### Step 6. Gaps and next steps.

List, in priority order, the evidence gaps I should close before filing:
imaging, range-of-motion measurements, audiograms, sleep studies, a
current diagnosis for something only historically documented, nexus
statements, buddy statements, and where a personal lay statement is the
right tool.

For each gap: what it is, which condition it affects, and what closing it
changes.

Finish by reminding me of three limits: this analysis cannot guarantee an
outcome, it cannot replace an accredited VSO, and it cannot supply the
personal detail that only I can write.

## MY CONTEXT (fill this in before sending)

```
Branch:                     [e.g., Navy]
Rank / rate:                [e.g., E-8]
Years of service:           [e.g., 20]
Separation / retirement date: [e.g., 30 Nov 2026]
Filing BDD?                 [yes / no / already separated]
Already service-connected?  [list any existing conditions, diagnostic codes, percentages, and effective dates, or "none"]
Deployments:                [where and when]
Known exposures:            [e.g., burn pits Iraq 2007-2008, jet fuel, asbestos,
                             blast/acoustic trauma, contaminated water, none known]
MOS / rate / job duties:    [what you physically did day to day]

Rough list of what I am dealing with:
[List everything, in your own words: back, knees, hearing, tinnitus, sleep,
 mood, stomach, headaches, skin, breathing, and anything else. Include things
 you never went to sick call for. The records will confirm some of them and
 not others. Keep the list accurate and complete.]
```

Begin with Step 1 and stop.

--------------------------------------------------------------------------------
END OF PROMPT
--------------------------------------------------------------------------------

## Notes on using this

- Approve each step. The stopping points keep you in control and keep a
  large record set from using up plan limits in one uninterruptible run.

- If you run out of usage mid-analysis, `claim_analysis.md` is append-only
  for that reason. Come back, tell Claude Code which batches are already
  in the file, and resume from the next one.

- `claim_analysis.md` is a working document. It is what you bring to a
  VSO, and what you feed into `CP_EXAM_PREP_PROMPT.md` later. It is not a
  claim, and nothing in it is a rating decision.

- Push back on it. If it lists something you know is wrong, say so and
  have it corrected. It is analyzing scanned documents and will make
  mistakes. You know your own history.

- Step 6 of the main workflow is still yours. You decide what to claim.
  The analysis organizes the evidence. Your own account is what the claim
  has to rest on.

- `claim_analysis.md` will contain medical history. It is already covered
  by the kit's `.gitignore`. Keep it that way, and do not paste it into
  anything public.
