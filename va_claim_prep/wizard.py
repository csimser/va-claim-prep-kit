"""Guided steps. Every step can be skipped. Progress stores flags only."""

from va_claim_prep.analyze import AnalyzeError, run_analyze
from va_claim_prep.check import print_check
from va_claim_prep.exam_prep import run_exam_prep
from va_claim_prep.paths import kit_root
from va_claim_prep.progress import load_progress, mark


def _ask_skip(reader, label):
    ans = reader(f"{label} [Enter to run, s to skip]: ").strip().lower()
    return ans == "s"


def run_wizard(reader=input, analyze_runner=None, exam_runner=None,
               check_runner=None, redact_runner=None, fetch_runner=None):
    root = kit_root()
    progress = load_progress(root)
    print("VA Claim Prep Kit")
    print(f"Kit folder: {root}")
    print("Each step can be skipped. Progress stores step flags only.")
    print("Veterans Crisis Line: 988, then press 1.")
    print()

    if not _ask_skip(reader, "Step 1. Setup check"):
        runner = check_runner or print_check
        runner()
        mark("check_done", root)
    else:
        print("Skipped setup check.")

    if not _ask_skip(reader, "Step 2. Redact records"):
        print("Put PDFs in originals/, then the redaction tool will start.")
        print("Open every output page before you share or upload a file.")
        if redact_runner:
            redact_runner()
        else:
            from va_claim_prep import redact_engine
            redact_engine.main()
        mark("redact_done", root)
    else:
        print("Skipped redaction.")

    if not _ask_skip(reader, "Step 3. Download the rating schedule"):
        if fetch_runner:
            fetch_runner()
        else:
            from va_claim_prep import fetch_engine
            fetch_engine.main()
        mark("fetch_done", root)
    else:
        print("Skipped rating-schedule download.")

    if not _ask_skip(reader, "Step 4. Prepare the analysis prompt"):
        try:
            runner = analyze_runner or (lambda: run_analyze(reader=reader))
            runner()
            mark("analyze_done", root)
        except AnalyzeError as e:
            print(str(e))
    else:
        print("Skipped analysis prep.")

    if not _ask_skip(reader, "Step 5. Prepare the exam-prep prompt"):
        try:
            runner = exam_runner or run_exam_prep
            runner()
            mark("exam_prep_done", root)
        except AnalyzeError as e:
            print(str(e))
    else:
        print("Skipped exam prep.")

    progress = load_progress(root)
    print()
    print("Progress:")
    for key, value in progress.items():
        print(f"  {key}: {'done' if value else 'not done'}")
    print("File the claim with an accredited VSO.")
    return 0
