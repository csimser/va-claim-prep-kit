"""Fill the C&P exam prep prompt."""

from pathlib import Path

from va_claim_prep.analyze import AnalyzeError, rules_folder_value
from va_claim_prep.paths import analysis_path, kit_root, prompts_dir

PLACEHOLDERS = (
    "[INSERT PATH TO claim_analysis.md]",
    '[INSERT 38cfr_part4 FOLDER PATH, or write "none - search ecfr.gov"]',
)


def validate_analysis(path):
    path = Path(path)
    if not path.is_file():
        raise AnalyzeError(
            f"No claim analysis found at {path}. Run the analysis step first."
        )
    text = path.read_text(encoding="utf-8").strip()
    if not text:
        raise AnalyzeError(f"{path} is empty.")
    return path


def fill_exam_prompt(analysis, rules, root=None):
    root = Path(root) if root else kit_root()
    src = prompts_dir(root) / "CP_EXAM_PREP_PROMPT.md"
    text = src.read_text(encoding="utf-8")
    text = text.replace(PLACEHOLDERS[0], str(analysis))
    text = text.replace(PLACEHOLDERS[1], str(rules))
    leftover = [p for p in PLACEHOLDERS if p in text]
    if leftover:
        raise AnalyzeError("Filled exam prompt still contains a placeholder.")
    return text


def write_filled_exam(text, root=None):
    root = Path(root) if root else kit_root()
    out = prompts_dir(root) / "CP_EXAM_PREP_PROMPT.filled.md"
    out.write_text(text, encoding="utf-8")
    return out


def run_exam_prep(root=None, analysis=None, launch=False, claude_runner=None):
    root = Path(root) if root else kit_root()
    analysis = Path(analysis) if analysis else analysis_path(root)
    validate_analysis(analysis)
    rules = rules_folder_value(root)
    filled = fill_exam_prompt(analysis, rules, root)
    filled_path = write_filled_exam(filled, root)
    print(f"Wrote filled exam-prep prompt to {filled_path}")
    print("Describe your worst days, not your best ones.")
    print("Start Claude Code in the kit folder and paste the filled prompt.")
    if launch:
        runner = claude_runner
        if runner is None:
            import shutil
            import subprocess
            if shutil.which("claude"):
                runner = lambda: subprocess.call(["claude"], cwd=str(root))
        if runner:
            return runner()
        print("Claude Code was not found on PATH.")
        return 1
    return 0
