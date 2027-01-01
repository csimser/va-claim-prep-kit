"""Wizard progress. Stores step flags only. No identifiers or record text."""

import json
from pathlib import Path

from va_claim_prep.paths import progress_path

ALLOWED_KEYS = (
    "check_done",
    "redact_done",
    "fetch_done",
    "analyze_done",
    "exam_prep_done",
)


def load_progress(root=None):
    path = progress_path(root)
    data = {key: False for key in ALLOWED_KEYS}
    if not path.is_file():
        return data
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return data
    if not isinstance(raw, dict):
        return data
    for key in ALLOWED_KEYS:
        data[key] = bool(raw.get(key))
    return data


def save_progress(data, root=None):
    path = progress_path(root)
    clean = {key: bool(data.get(key)) for key in ALLOWED_KEYS}
    path.write_text(json.dumps(clean, indent=2) + "\n", encoding="utf-8")
    return path


def mark(step, root=None):
    data = load_progress(root)
    if step in data:
        data[step] = True
        save_progress(data, root)
    return data
