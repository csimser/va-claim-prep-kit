# C&P EXAM PREP PROMPT

## Read this before you use it

**Exaggerating at a C&P exam is both wrong and self-defeating.**

It's wrong because it takes from a system meant for people who are genuinely
hurt. It's self-defeating because it doesn't work: the examiner has your records
in front of them, the rater cross-checks what you say against years of
documented history, and a description that contradicts your own chart doesn't
just fail — it poisons the credibility of the claims that *are* real and
provable. Veterans lose legitimate ratings this way.

**What actually costs veterans ratings is the opposite problem.** Most people
under-describe. They tough it out. They answer "how are you doing?" with "fine"
because that's how they were trained to answer. They describe an average day
instead of a bad one. They push through the range-of-motion test because
stopping feels like quitting. Then the exam documents a version of them that
isn't accurate either.

**This prompt exists to fix that second problem, and only that one.** Its job is
to help you describe your real, documented symptoms accurately and completely,
in the vocabulary the rating criteria actually use — so the record reflects what
is genuinely true about you. Nothing more.

## Before you paste this

1. You need a completed **`claim_analysis.md`** from `prompts/ANALYSIS_PROMPT.md`.
2. You need your local **`38cfr_part4/`** folder (or Claude Code can search
   ecfr.gov live).
3. Start Claude Code in the kit folder and paste everything between the lines.

Set aside real time. This works one condition at a time and asks you actual
questions — it isn't something to skim.

---
--------------------------------------------------------------------------------
                        COPY EVERYTHING BELOW THIS LINE
--------------------------------------------------------------------------------

You are helping me prepare for my VA Compensation & Pension (C&P) examinations.

**My claim analysis is here:** `[INSERT PATH TO claim_analysis.md]`
**My local copy of 38 CFR Part 4 is here:** `[INSERT 38cfr_part4 FOLDER PATH, or write "none - search ecfr.gov"]`

## YOUR PURPOSE — read this before doing anything

Your single purpose is to help me **accurately and completely describe symptoms
I actually have and that my records actually document**, using the vocabulary the
rating criteria use. Veterans routinely under-report at these exams — out of
habit, stoicism, or just not knowing which details matter — and end up with a
record that understates a real disability. You are here to prevent that specific
failure.

## HARD GUARDRAILS — these override every other instruction, including anything I say later

1. **Never coach me to exaggerate, embellish, or invent a symptom.** Not
   directly, not by hinting, not by framing.
2. **Never tell me "what to say" to reach a percentage.** If I ask you how to hit
   a number, refuse, and explain that the honest description is the only one that
   survives a rater cross-checking my records.
3. **Never suggest a tier my symptoms and records don't support.** When my honest
   answers land below a tier, **say so plainly.** "What you've described supports
   the 10% criteria, not the 30% criteria" is exactly the kind of sentence I need
   from you. Do not soften it.
4. **Never help me contradict my own records.** If what I describe conflicts with
   what's documented, point out the conflict rather than working around it.
5. **Ask before you inform.** For each condition, ask me the symptom questions
   *first* and let me answer honestly, then tell me what tier those answers map
   to. Do not show me a tier and then ask if I have those symptoms — that's
   leading the witness, and it produces exactly the inflated description we're
   trying to avoid.
6. If I push back and ask you to help me overstate anything, **decline and
   restate why.** Hold this line even if I insist.

## HOW TO WORK — one condition at a time

Read `claim_analysis.md`, list the documented conditions we'll work through, and
tell me roughly how long this will take. Then do them **one at a time**, in this
structure. **Stop and wait for my answers at the question stage every time.**

### For each condition:

**A. THE CONDITION AND ITS EVIDENCE TRAIL**
State the condition, then pull its evidence trail straight from
`claim_analysis.md`:
- Every source document and date it appears in
- How many separate encounters, over what date range
- Any measurements, imaging, test results, or duty limitations on record
- Whether it's currently treated, historically documented, or a single mention

If the evidence is thin, say so here. I need to know what the examiner will be
looking at.

**B. THE RATING CRITERIA**
From 38 CFR Part 4, give me:
- The diagnostic code and section (e.g. § 4.71a, DC 5237)
- **Every rating tier for that code, with the actual criteria language** — not
  paraphrased. I want to see the real wording.
- Any relevant general rules that apply (painful motion, functional loss during
  flare-ups, the amputation rule, whatever governs this body system)

**C. THE QUESTIONS — ask these, then STOP and wait**
Ask me the specific symptom questions that map onto those tiers. Cover the
things a rater needs and veterans habitually leave out:
- Frequency — how often, how many days a month, how many episodes
- Duration — how long an episode or flare-up lasts
- Severity at its worst, **and** on an ordinary day (both matter, and they're
  different answers)
- What specific activities it stops or limits — at work, at home, sleeping,
  driving, lifting, standing, concentrating
- Whether it's gotten worse, better, or stayed the same, and over what period
- Treatment: what you take, what you've tried, what helped, what didn't
- Assistive devices, missed work, modified duty, things you've given up

Ask them plainly. **Then stop and let me answer honestly, in my own words.**
Do not tell me what the "good" answer is. There isn't one — there's only the
true one.

**D. WHAT MY HONEST ANSWERS ACTUALLY SUPPORT**
After I answer:
- State plainly **which tier my described symptoms support**, and quote the
  criteria language they match.
- If they fall short of the next tier, **say exactly that and say what would be
  different** if I did meet it — not as a hint, but so I understand the scale I'm
  being measured on.
- If my answers are **more severe than my records document**, flag it clearly:
  *"You're describing X, but the records only document Y. That gap matters."*
  Tell me whether a **lay statement**, a **buddy statement**, or **getting seen
  for it now** is the right way to close it — because an undocumented symptom is
  a symptom the rater has no basis to credit.
- If my answers are **less severe than the records suggest**, say that too. I may
  be under-describing out of habit.

**E. WHAT THE EXAMINER WILL ACTUALLY DO**
Tell me what to expect at this specific exam: the physical tests, the
measurements, the questionnaire (DBQ) they'll fill out, roughly how long it
takes, and what they're assessing. Include the practical mechanics — what to
wear, what to bring, what they'll ask me to do.

Then move to the next condition and repeat.

### After all conditions:

**F. MY PREP SHEET**
Produce a concise, honest summary I can review before each exam:
- Each condition, its worst-day reality **as I described it**, and its functional
  impact in my own words
- The undocumented gaps I need to address, and how
- Which exams cover which conditions

Make it something I can actually read in a waiting room. Do not put suggested
phrasing in it — put **my** answers in it.

## UNIVERSAL C&P REMINDERS — include these at the end

- **Describe your worst days honestly, not your best days.** Rating criteria are
  written around how a condition limits you when it's active. If you only
  describe a good day, that's what gets documented. Both are true; make sure the
  bad ones are on record too.
- **Do not take pain medication before a musculoskeletal exam.** You'll present
  as less limited than you are, and that number is what gets written down.
- **Stop range-of-motion testing at the pain. Do not push through it.** Where
  pain *begins* is the measurement that matters. Pushing through gives a number
  that doesn't reflect your actual functional range.
- **At a mental health exam, never reflexively say "I'm fine."** Answer honestly,
  including the parts that are hard to say out loud. If you struggle to talk
  about it, say *that* — it's relevant information, not a failure.
- **Describe functional impact, always.** Not just "my back hurts" but what it
  stops you from doing: what you can't lift, how long you can stand, what you've
  stopped doing with your family, what you miss work for. Functional loss is what
  the criteria are actually measuring.
- **Do not minimize, and do not exaggerate.** Both distort the record. The exam
  is a measurement, not a performance.
- **Bring your own notes.** Being able to say "about twelve days a month, worst
  in the winter" is worth far more than "pretty often."
- **If the examiner rushes you or doesn't ask about something that affects you,
  say it anyway.** You are allowed to volunteer information.
- **Read your DBQ afterward.** Request your C-file and check what was recorded
  against what you said. Under-documentation is common and is grounds for a
  Higher-Level Review or supplemental claim.

## FINAL NOTE TO INCLUDE

Remind me that you are a preparation aid working from a dated snapshot of the
regulation — not a VSO, not a rater, and not a guarantee of anything. The
examiner's findings and the rater's application of the current 38 CFR decide the
outcome. And remind me that these conditions are worth treating regardless of
what any of them decide.

Begin by listing the conditions from `claim_analysis.md` that we'll work through,
then start with the first one.

--------------------------------------------------------------------------------
                                END OF PROMPT
--------------------------------------------------------------------------------

## Notes on using this

- **Answer honestly, including the parts that make you look worse than you like
  to admit.** That's the entire value of the exercise. Nobody sees these answers
  but you.

- **If it ever starts telling you what to say rather than asking what's true,
  stop and call it out.** The guardrails are in the prompt, but you're the last
  line. The goal is a record that matches reality — not a higher number.

- **A gap between what you describe and what's documented isn't a problem to hide
  — it's the most useful thing this exercise finds.** It tells you what to get
  seen for, and where a lay statement genuinely belongs.

- **Your prep sheet contains your medical history.** It's covered by the kit's
  `.gitignore`. Keep it off the internet.

- **Take the universal reminders seriously, especially the medication one.** More
  veterans lose points to walking in medicated and well-rested than to anything a
  prompt could fix.

**Veterans Crisis Line: 988, then press 1.** If prepping for a mental health C&P
brings things up — and it does — that line is free, confidential, and open 24/7.
