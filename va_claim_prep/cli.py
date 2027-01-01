"""Command-line entry point for the kit."""

import argparse
import subprocess
import sys
from pathlib import Path

from va_claim_prep._bootstrap import ensure_kit_on_path
from va_claim_prep.analyze import AnalyzeError, run_analyze
from va_claim_prep.check import print_check
from va_claim_prep.exam_prep import run_exam_prep
from va_claim_prep.paths import kit_root
from va_claim_prep.wizard import run_wizard

ensure_kit_on_path()


def _run_module_main(module_name):
    module = __import__(module_name, fromlist=["main"])
    return module.main()


def cmd_redact(_args):
    from va_claim_prep import redact_engine
    try:
        redact_engine.main()
    except KeyboardInterrupt:
        print("\nInterrupted. Nothing was written for the file in progress.")
        return 130
    return 0


def cmd_fetch(_args):
    from va_claim_prep import fetch_engine
    try:
        return fetch_engine.main()
    except KeyboardInterrupt:
        print("\nInterrupted. Partial downloads are still in 38cfr_part4/.")
        return 130


def cmd_test(args):
    root = kit_root()
    cmd = [sys.executable, str(root / "test_redact.py")]
    if args.ocr:
        cmd.append("--ocr")
    return subprocess.call(cmd, cwd=str(root))


def cmd_analyze(args):
    try:
        return run_analyze(
            records=args.records,
            launch=args.launch,
        )
    except AnalyzeError as e:
        print(str(e))
        return 1


def cmd_exam_prep(args):
    try:
        return run_exam_prep(
            analysis=args.analysis,
            launch=args.launch,
        )
    except AnalyzeError as e:
        print(str(e))
        return 1


def build_parser():
    parser = argparse.ArgumentParser(
        prog="va-claim-prep",
        description="VA Claim Prep Kit. Run with no command for the guided steps.",
    )
    sub = parser.add_subparsers(dest="command")

    sub.add_parser("check", help="Check Python, Tesseract, and packages")
    sub.add_parser("redact", help="Redact PDFs in originals/")
    sub.add_parser("fetch-rules", help="Download 38 CFR Part 4")

    p_analyze = sub.add_parser("analyze", help="Fill the analysis prompt")
    p_analyze.add_argument(
        "--records",
        help="Folder of redacted PDFs. Default: redacted_output/",
    )
    p_analyze.add_argument(
        "--launch",
        action="store_true",
        help="Start Claude Code after writing the filled prompt",
    )

    p_exam = sub.add_parser("exam-prep", help="Fill the C&P exam prep prompt")
    p_exam.add_argument(
        "--analysis",
        help="Path to claim_analysis.md",
    )
    p_exam.add_argument(
        "--launch",
        action="store_true",
        help="Start Claude Code after writing the filled prompt",
    )

    p_test = sub.add_parser("test", help="Run the redaction fixture tests")
    p_test.add_argument(
        "--ocr",
        action="store_true",
        help="Also run the OCR fixture tests",
    )
    return parser


def main(argv=None):
    parser = build_parser()
    args = parser.parse_args(argv)
    if not args.command:
        return run_wizard()
    if args.command == "check":
        return print_check()
    if args.command == "redact":
        return cmd_redact(args)
    if args.command == "fetch-rules":
        return cmd_fetch(args)
    if args.command == "analyze":
        return cmd_analyze(args)
    if args.command == "exam-prep":
        return cmd_exam_prep(args)
    if args.command == "test":
        return cmd_test(args)
    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
