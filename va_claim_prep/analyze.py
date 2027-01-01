"""Fill the analysis prompt and collect MY CONTEXT. No identifiers stored."""

from pathlib import Path

from va_claim_prep.paths import (
    analysis_path,
    context_path,
    kit_root,
    originals_dir,
    prompts_dir,
    redacted_dir,
    rules_dir,
)

CONTEXT_FIELDS = (
    ("branch", "Branch"),
    ("rank", "Rank / rate"),
    ("years", "Years of service"),
    ("separation", "Separation / retirement date"),
    ("bdd", "Filing BDD? (yes / no / already separated)"),
    ("existing", "Already service-connected? (conditions and percentages, or none)"),
    ("deployments", "Deployments (where and when)"),
    ("exposures", "Known exposures, or none known"),
    ("duties", "MOS / rate / job duties"),
    ("conditions", "Rough list of what you are dealing with"),
)

FORBIDDEN_CONTEXT_KEYS = (
    "ssn", "social", "dob", "birth", "name", "address", "edipi", "dod id",
)

PLACEHOLDERS = (
    "[INSERT YOUR REDACTED RECORDS FOLDER PATH]",
    '[INSERT 38cfr_part4 FOLDER PATH, or write "none - search ecfr.gov"]',
)


class AnalyzeError(Exception):
    """Raised when analysis cannot start safely."""


def _is_originals_path(path, root):
    try:
        resolved = Path(path).resolve()
    except OSError:
        resolved = Path(path)
    originals = originals_dir(root).resolve()
    return resolved == originals or originals in resolved.parents


def redacted_pdfs(folder):
    folder = Path(folder)
    if not folder.is_dir():
        return []
    return sorted(
        p for p in folder.iterdir()
        if p.is_file() and p.suffix.lower() == ".pdf"
    )


def validate_records_folder(records, root=None):
    root = Path(root) if root else kit_root()
    records = Path(records)
    if _is_originals_path(records, root):
        raise AnalyzeError(
            "Refusing to analyze originals/. Use redacted_output/ after you "
            "have checked every page."
        )
    pdfs = redacted_pdfs(records)
    if not pdfs:
        raise AnalyzeError(
            f"No PDF files found in {records}. Redact records first, then "
            "check every output page."
        )
    return pdfs


def rules_folder_value(root=None):
    root = Path(root) if root else kit_root()
    folder = rules_dir(root)
    if folder.is_dir() and any(folder.glob("*.xml")):
        return str(folder)
    return "none - search ecfr.gov"


def collect_context(reader=input):
    """Ask for MY CONTEXT fields. Does not ask for identifiers."""
    answers = {}
    print("MY CONTEXT")
    print("  Do not enter SSN, date of birth, name, or address here.")
    for key, label in CONTEXT_FIELDS:
        answers[key] = reader(f"  {label}: ").strip()
    return answers


def format_context(answers):
    lines = [
        "# MY CONTEXT",
        "",
        "This file holds claim-prep notes only. Do not put identifiers here.",
        "",
    ]
    for key, label in CONTEXT_FIELDS:
        lines.append(f"{label}: {answers.get(key, '')}")
    lines.append("")
    lines.append("Rough list of what I am dealing with:")
    lines.append(answers.get("conditions", ""))
    lines.append("")
    return "\n".join(lines)


def write_context(answers, root=None):
    path = context_path(root)
    path.write_text(format_context(answers), encoding="utf-8")
    return path


def fill_analysis_prompt(records, rules, root=None):
    root = Path(root) if root else kit_root()
    src = prompts_dir(root) / "ANALYSIS_PROMPT.md"
    text = src.read_text(encoding="utf-8")
    text = text.replace(PLACEHOLDERS[0], str(records))
    text = text.replace(PLACEHOLDERS[1], str(rules))
    leftover = [p for p in PLACEHOLDERS if p in text]
    if leftover:
        raise AnalyzeError("Filled prompt still contains a placeholder.")
    return text


def write_filled_analysis(text, root=None):
    root = Path(root) if root else kit_root()
    out = prompts_dir(root) / "ANALYSIS_PROMPT.filled.md"
    out.write_text(text, encoding="utf-8")
    return out


def run_analyze(root=None, records=None, reader=input, launch=False,
                claude_runner=None):
    root = Path(root) if root else kit_root()
    records = Path(records) if records else redacted_dir(root)
    pdfs = validate_records_folder(records, root)
    print(f"Using {len(pdfs)} redacted PDF(s) in {records}")
    print("Check every redacted page before analysis. The analysis sends")
    print("record text to Anthropic through Claude Code.")

    answers = collect_context(reader=reader)
    context_file = write_context(answers, root)
    rules = rules_folder_value(root)
    filled = fill_analysis_prompt(records, rules, root)
    filled_path = write_filled_analysis(filled, root)

    print(f"Wrote context notes to {context_file}")
    print(f"Wrote filled prompt to {filled_path}")
    print(f"Analysis output will be {analysis_path(root)}")
    print("Start Claude Code in the kit folder and paste the filled prompt,")
    print("or approve launching Claude Code if it is installed.")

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
