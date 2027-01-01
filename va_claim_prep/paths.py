"""Kit folder locations.

Working folders stay next to the kit files, not inside the installed
package. The kit root is the folder that holds redact.py, prompts/, and
the other top-level files.
"""

from pathlib import Path


def kit_root():
    """Return the kit folder used for originals, output, and prompts."""
    cwd = Path.cwd().resolve()
    if (cwd / "prompts").is_dir() or (cwd / "redact.py").is_file():
        return cwd
    candidate = Path(__file__).resolve().parent.parent
    if (candidate / "prompts").is_dir() or (candidate / "redact.py").is_file():
        return candidate
    return cwd


def originals_dir(root=None):
    return (root or kit_root()) / "originals"


def redacted_dir(root=None):
    return (root or kit_root()) / "redacted_output"


def rules_dir(root=None):
    return (root or kit_root()) / "38cfr_part4"


def prompts_dir(root=None):
    return (root or kit_root()) / "prompts"


def context_path(root=None):
    return (root or kit_root()) / "my_context.md"


def progress_path(root=None):
    return (root or kit_root()) / "va_claim_prep_progress.json"


def analysis_path(root=None):
    return (root or kit_root()) / "claim_analysis.md"
