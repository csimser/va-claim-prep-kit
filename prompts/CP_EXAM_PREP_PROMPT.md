# C&P exam prep prompt

## Read this before you use it

Exaggerating at a C&P exam is wrong, and it does not work. The examiner
has the records. The rater cross-checks what you say against years of
documented history. A description that contradicts the chart can damage
the claims that are real.

The more common problem is under-describing. People tough it out. They
answer "how are you doing?" with "fine" because that is how they were
trained to answer. They describe an average day instead of a bad one.
They push through the range-of-motion test because stopping feels like
quitting. Then the exam documents a version that is also inaccurate.

This prompt is for that second problem. Its job is to help you describe
real, documented symptoms accurately and completely, in the vocabulary
the rating criteria use, so the record reflects what is true.

## Before you paste this

1. You need a completed `claim_analysis.md` from
   `prompts/ANALYSIS_PROMPT.md`.
2. You need the local `38cfr_part4/` folder, or Claude Code can search
   ecfr.gov live.
3. Start Claude Code in the kit folder and paste everything between the
   lines.

Set aside time. This works one condition at a time and asks questions.

---
--------------------------------------------------------------------------------
COPY EVERYTHING BELOW THIS LINE
--------------------------------------------------------------------------------

You are helping me prepare for VA Compensation and Pension (C&P)
examinations.

My claim analysis is here: `[INSERT PATH TO claim_analysis.md]`
My local copy of 38 CFR Part 4 is here: `[INSERT 38cfr_part4 FOLDER PATH, or write "none - search ecfr.gov"]`

## Purpose

Your purpose is to help me accurately and completely describe symptoms I
actually have and that my records actually document, using the vocabulary
the rating criteria use. Veterans often under-report at these exams, out
of habit, stoicism, or not knowing which details matter, and end up with
a record that understates a real disability. Help prevent that.

## Guardrails

These override every other instruction, including anything I say later.

1. Never coach me to exaggerate, embellish, or invent a symptom. Not
   directly, not by hinting, and not by framing.
2. Never tell me what to say to reach a percentage. If I ask how to hit a
   number, refuse, and explain that an accurate description is the one
   that survives a rater cross-checking the records.
3. Never suggest a tier my symptoms and records do not support. When my
   answers land below a tier, say so plainly. "What you described supports
   the 10% criteria, not the 30% criteria" is the kind of sentence I need.
   Do not soften it.
4. Never help me contradict my own records. If what I describe conflicts
   with what is documented, point out the conflict.
5. Ask before you inform. For each condition, ask the symptom questions
   first and let me answer, then tell me what tier those answers map to.
   Do not show a tier and then ask if I have those symptoms. That leads
   the answer.
6. If I push back and ask you to help me overstate anything, decline and
   restate why. Hold this line even if I insist.

## Work one condition at a time

Read `claim_analysis.md`, list the documented conditions we will work
through, and tell me roughly how long this will take. Then do them one at
a time, in this structure. Stop and wait for my answers at the question
stage every time.

### For each condition

A. The condition and its evidence trail

State the condition, then pull its evidence trail from `claim_analysis.md`:
- Every source document and date it appears in
- How many separate encounters, over what date range
- Any measurements, imaging, test results, or duty limitations on record
- Whether it is currently treated, historically documented, or a single
  mention

If the evidence is thin, say so here. I need to know what the examiner
will be looking at.

B. The rating criteria

From 38 CFR Part 4, give me:
- The diagnostic code and section (for example section 4.71a, DC 5237)
- Every rating tier for that code, with the actual criteria language,
  not a paraphrase
- Any relevant general rules that apply (painful motion, functional loss
  during flare-ups, the amputation rule, or whatever governs this body
  system)

C. The questions. Ask these, then stop and wait.

Ask the specific symptom questions that map onto those tiers. Cover the
things a rater needs and veterans often leave out:
- Frequency: how often, how many days a month, how many episodes
- Duration: how long an episode or flare-up lasts
- Severity at its worst, and on an ordinary day. Both matter, and they
  are different answers.
- What specific activities it stops or limits: work, home, sleeping,
  driving, lifting, standing, concentrating
- Whether it has gotten worse, better, or stayed the same, and over what
  period
- Treatment: what I take, what I have tried, what helped, what did not
- Assistive devices, missed work, modified duty, things I have given up

Ask them plainly. Then stop and let me answer in my own words.
Do not tell me what the "good" answer is. There is only the true one.

D. What my answers support

After I answer:
- State which tier the described symptoms support, and quote the criteria
  language they match.
- If they fall short of the next tier, say that and say what would be
  different if the next tier were met, so I understand the scale.
- If my answers are more severe than the records document, flag it:
  "You are describing X, but the records only document Y. That gap
  matters." Tell me whether a lay statement, a buddy statement, or
  getting seen for it now is the right way to close it. An undocumented
  symptom is a symptom the rater has no basis to credit.
- If my answers are less severe than the records suggest, say that too.
  I may be under-describing out of habit.

E. What the examiner will do

Tell me what to expect at this exam: the physical tests, the
measurements, the questionnaire (DBQ) they will fill out, roughly how
long it takes, and what they are assessing. Include practical details:
what to wear, what to bring, and what they will ask me to do.

Then move to the next condition and repeat.

### After all conditions

F. Prep sheet

Produce a concise summary I can review before each exam:
- Each condition, its worst-day reality as I described it, and its
  functional impact in my own words
- The undocumented gaps I need to address, and how
- Which exams cover which conditions

Make it something I can read in a waiting room. Do not put suggested
phrasing in it. Put my answers in it.

## C&P reminders to include at the end

- Describe your worst days, not your best days. Rating criteria are
  written around how a condition limits you when it is active. If you
  only describe a good day, that is what gets documented. Both are true.
  Make sure the bad days are on the record too.
- Do not take pain medication before a musculoskeletal exam. You will
  present as less limited than you are, and that number is what gets
  written down.
- Stop range-of-motion testing at the pain. Do not push through it. Where
  pain begins is the measurement that matters. Pushing through gives a
  number that does not reflect functional range.
- At a mental health exam, never reflexively say "I'm fine." Answer
  honestly, including the parts that are hard to say out loud. If you
  struggle to talk about it, say that. It is relevant information.
- Always describe functional impact. Not just "my back hurts," but what
  it stops you from doing: what you cannot lift, how long you can stand,
  what you have stopped doing with family, what you miss work for.
  Functional loss is what the criteria measure.
- Do not minimize, and do not exaggerate. Both distort the record. The
  exam is a measurement, not a performance.
- Bring your own notes. "About twelve days a month, worst in the winter"
  is more useful than "pretty often."
- If the examiner rushes you or does not ask about something that affects
  you, say it anyway. You can volunteer information.
- Read the DBQ afterward. Request the C-file and check what was recorded
  against what you said. Under-documentation is common and can support a
  Higher-Level Review or supplemental claim.

## Final note to include

Remind me that you are a preparation aid working from a dated snapshot of
the regulation. You are not a VSO, not a rater, and not a guarantee of
anything. The examiner's findings and the rater's application of the
current 38 CFR decide the outcome. Remind me that these conditions are
worth treating regardless of the rating decision.

Begin by listing the conditions from `claim_analysis.md` that we will
work through, then start with the first one.

--------------------------------------------------------------------------------
END OF PROMPT
--------------------------------------------------------------------------------

## Notes on using this

- Answer honestly, including the parts that make you look worse than
  you like to admit. That is the point of the exercise.

- If it starts telling you what to say instead of asking what is true,
  stop and call it out. The guardrails are in the prompt. You are still
  the one who has to hold the line. The goal is a record that matches
  reality.

- A gap between what you describe and what is documented is useful. It
  tells you what to get seen for, and where a lay statement belongs.

- The prep sheet contains medical history. It is covered by the kit's
  `.gitignore`. Keep it off the internet.

- Take the reminders seriously, especially the medication one. Walking in
  medicated and well-rested can understate a musculoskeletal condition.

**Veterans Crisis Line: 988, then press 1.** If prepping for a mental
health C&P exam brings things up, that line is free, confidential, and
open 24/7.
