#!/usr/bin/env python3
"""Unit tests for CLI helpers. No real records."""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from va_claim_prep.analyze import (
    AnalyzeError,
    fill_analysis_prompt,
    format_context,
    validate_records_folder,
    write_context,
)
from va_claim_prep.check import run_check
from va_claim_prep.exam_prep import fill_exam_prompt, validate_analysis
from va_claim_prep.progress import ALLOWED_KEYS, load_progress, save_progress
from va_claim_prep.wizard import run_wizard


class AnalyzeHelperTests(unittest.TestCase):
    def test_refuses_originals(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            originals = root / "originals"
            originals.mkdir()
            (originals / "record.pdf").write_bytes(b"%PDF-fake")
            with self.assertRaises(AnalyzeError) as ctx:
                validate_records_folder(originals, root)
            self.assertIn("originals/", str(ctx.exception))

    def test_refuses_empty_redacted_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            redacted = root / "redacted_output"
            redacted.mkdir()
            with self.assertRaises(AnalyzeError) as ctx:
                validate_records_folder(redacted, root)
            self.assertIn("No PDF files", str(ctx.exception))

    def test_filled_prompt_has_no_placeholders(self):
        records = ROOT / "redacted_output"
        text = fill_analysis_prompt(records, ROOT / "38cfr_part4", ROOT)
        self.assertNotIn("[INSERT YOUR REDACTED RECORDS FOLDER PATH]", text)
        self.assertNotIn("[INSERT 38cfr_part4 FOLDER PATH", text)
        self.assertIn(str(records), text)

    def test_context_file_has_no_identifier_prompts(self):
        answers = {
            "branch": "Navy",
            "rank": "E-6",
            "years": "12",
            "separation": "2026",
            "bdd": "no",
            "existing": "none",
            "deployments": "none",
            "exposures": "none known",
            "duties": "admin",
            "conditions": "knee pain",
        }
        text = format_context(answers)
        self.assertIn("Navy", text)
        self.assertNotIn("123-45-6789", text)
        prompt_labels = " ".join(label.lower() for _key, label in
                                 __import__("va_claim_prep.analyze",
                                            fromlist=["CONTEXT_FIELDS"]).CONTEXT_FIELDS)
        self.assertNotIn("ssn", prompt_labels)
        self.assertNotIn("date of birth", prompt_labels)
        self.assertNotIn("address", prompt_labels)
        with tempfile.TemporaryDirectory() as tmp:
            path = write_context(answers, Path(tmp))
            saved = path.read_text(encoding="utf-8")
            self.assertIn("Navy", saved)
            self.assertNotIn("123-45-6789", saved)


class ExamPrepHelperTests(unittest.TestCase):
    def test_missing_analysis_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(AnalyzeError):
                validate_analysis(Path(tmp) / "claim_analysis.md")

    def test_filled_exam_prompt_has_no_placeholders(self):
        analysis = ROOT / "claim_analysis.md"
        text = fill_exam_prompt(analysis, "none - search ecfr.gov", ROOT)
        self.assertNotIn("[INSERT PATH TO claim_analysis.md]", text)
        self.assertNotIn("[INSERT 38cfr_part4 FOLDER PATH", text)


class ProgressAndWizardTests(unittest.TestCase):
    def test_progress_file_stores_flags_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            save_progress({"check_done": True, "ssn": "nope"}, root)
            raw = json.loads((root / "va_claim_prep_progress.json").read_text())
            self.assertEqual(set(raw), set(ALLOWED_KEYS))
            self.assertTrue(raw["check_done"])
            self.assertNotIn("ssn", raw)
            loaded = load_progress(root)
            self.assertTrue(loaded["check_done"])

    def test_wizard_can_skip_every_step(self):
        answers = iter(["s", "s", "s", "s", "s"])
        with mock.patch("va_claim_prep.wizard.kit_root", return_value=ROOT):
            with mock.patch("va_claim_prep.wizard.mark"):
                with mock.patch("va_claim_prep.wizard.load_progress",
                                return_value={k: False for k in ALLOWED_KEYS}):
                    code = run_wizard(reader=lambda _p="": next(answers))
        self.assertEqual(code, 0)


class CheckHelperTests(unittest.TestCase):
    def test_check_reports_kit_folder(self):
        ok, lines = run_check(root=ROOT, claude_which=lambda _n: None)
        joined = "\n".join(lines)
        self.assertIn("Kit folder:", joined)
        self.assertIn("Claude Code: not found", joined)
        self.assertIsInstance(ok, bool)


if __name__ == "__main__":
    unittest.main()
