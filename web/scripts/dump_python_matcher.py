#!/usr/bin/env python3
"""Dump Python matcher results for the 99 fixture cases and Gray modes."""

import io
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

import test_redact as tr  # noqa: E402
import redact  # noqa: E402


def boxed_for(line, targets):
    hits = redact.scan_words(tr.tokenize(line), targets)
    boxed, _ = tr.covered_text(line, hits)
    return boxed


def gray_targets(answer):
    answers = ["Gray", "Quinlan", "Beauregard", answer,
               "", "", tr.F_DOB, tr.F_EDIPI,
               tr.F_STREET, tr.F_CITY, tr.F_STATE, tr.F_ZIP, ""]
    it = iter(answers)
    buf, real = io.StringIO(), sys.stdout
    sys.stdout = buf
    try:
        return redact.collect_targets(reader=lambda _p="": next(it),
                                      secret_reader=lambda _p="": tr.F_SSN)
    finally:
        sys.stdout = real


def main():
    targets, _ = tr.fake_targets(quiet=True)
    cases = []
    for group, desc, line, secret in tr.build_cases():
        hits = redact.scan_words(tr.tokenize(line), targets)
        boxed, _ = tr.covered_text(line, hits)
        cases.append({
            "group": group,
            "desc": desc,
            "line": line,
            "secret": secret,
            "boxed": boxed,
            "labels": sorted({h[1] for h in hits}),
        })

    filler = []
    for line in tr.FILLER + tr.EMAIL_FILLER:
        filler.append({"line": line, "boxed": boxed_for(line, targets)})

    surname = [
        "Mr. Gray was seen in clinic today.",
        "Patient Gray, Quinlan reports improvement.",
        "GRAY, QUINLAN B",
    ]
    clinical = [
        "Diffuse gray matter volume loss noted on MRI.",
        "This finding falls in a gray area diagnostically.",
        "Skin appears grayish and diaphoretic.",
        "X-ray of the lumbar spine was unremarkable.",
        "Periventricular gray matter signal change.",
    ]
    gray = {}
    for mode, answer in (("redact every occurrence", "a"),
                         ("only capitalized", "c")):
        t = gray_targets(answer)
        gray[mode] = {
            "surname": [{"line": line, "boxed": boxed_for(line, t)} for line in surname],
            "clinical": [{"line": line, "boxed": boxed_for(line, t)} for line in clinical],
        }

    json.dump(
        {"cases": cases, "filler": filler, "gray": gray},
        sys.stdout,
        indent=2,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
