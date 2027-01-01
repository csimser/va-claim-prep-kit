#!/usr/bin/env python3
"""
fetch_38cfr.py: download the VA Schedule for Rating Disabilities locally.

Downloads 38 CFR Part 4 from the official eCFR so Claude Code can read it
from disk. Part 4 is public U.S. government data.

A local copy makes the analysis step faster, cheaper in tokens, and usable
without a live lookup for every condition.

How the download works:
  The eCFR full-text endpoints require a compressed response. A request with
  no Accept-Encoding header returns HTTP 406. This script asks for gzip or
  deflate and decodes the body to plain XML before saving it.

  The API also rejects "today's date" when today is later than Title 38's
  most recent published issue date. So the script:

    1. Asks which issue date Title 38 is available for.
    2. Downloads the Title 38 structure and lists every section in Part 4
       (about 100 sections, plus the appendices).
    3. Downloads each section into 38cfr_part4/, plus one combined file.

Notes:
  - The eCFR is the official source. Endpoints change. If the download
    fails, use the fallback instructions the script prints, or have Claude
    Code look criteria up on ecfr.gov during analysis.
  - Whatever you download is a dated snapshot. For a filing, the current
    text at https://www.ecfr.gov governs. Re-run this before relying on an
    old copy.
  - This script downloads public regulation text only. It sends no personal
    information and does not read your records.

Usage:
  python3 fetch_38cfr.py

Saves into a folder called 38cfr_part4 next to this script.
"""

import gzip
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib

from va_claim_prep.paths import kit_root

SCRIPT_DIR = str(kit_root())
OUT_DIR = os.path.join(SCRIPT_DIR, "38cfr_part4")

API_ROOT = "https://www.ecfr.gov/api/versioner/v1"
API_DOCS = "https://www.ecfr.gov/developers/documentation/api/v1"
PART4_WEB = "https://www.ecfr.gov/current/title-38/chapter-I/part-4"

TITLE = "38"
CHAPTER = "I"
PART = "4"

USER_AGENT = "Mozilla/5.0 (VA Claim Prep Kit; local personal use)"
# The full-text endpoints reject requests that do not allow compression.
ACCEPT_ENCODING = "gzip, deflate"

# Two timeouts: the structure document is about 1 MB and is worth waiting
# on. A single section is small, so 45s without an answer usually means
# the server is throttling.
TIMEOUT = 120
SECTION_TIMEOUT = 45

# If this many sections fail in a row, stop, keep what downloaded, and
# print the fallback instructions.
MAX_CONSECUTIVE_FAILURES = 6

# The eCFR throttles rapid sequential requests. A burst of back-to-back
# section requests can return 429/503 even when the same sections download
# a moment later. Pause between requests, back off, and sweep failures at
# the end.
RETRIES = 4
BACKOFF = 4.0         # seconds, multiplied by the attempt number
PAUSE = 1.0           # between successful requests

# Sections that fail first are often the largest ones, including section
# 4.71a. Sweep more than once, with a longer wait each round.
SWEEP_ROUNDS = 3
SWEEP_PAUSE = 5.0     # base wait; round N waits SWEEP_PAUSE * N

# Labels marked [Reserved] have no content. A failed download of one of
# those is not a missing rating rule.
RESERVED_MARKER = "[Reserved]"


# ---------------------------------------------------------------------------
# HTTP
# ---------------------------------------------------------------------------

def decode_body(raw, encoding):
    """Return plain response bytes for gzip, deflate, or identity."""
    enc = (encoding or "").lower().strip()
    if enc in ("gzip", "x-gzip") or raw.startswith(b"\x1f\x8b"):
        return gzip.decompress(raw)
    if enc == "deflate":
        try:
            return zlib.decompress(raw)
        except zlib.error:
            return zlib.decompress(raw, -zlib.MAX_WBITS)
    return raw


def fetch(url, timeout=TIMEOUT):
    """GET a URL and return decoded bytes. Raises on failure."""
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept-Encoding": ACCEPT_ENCODING,
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        encoding = resp.headers.get("Content-Encoding")
    return decode_body(raw, encoding)


def fetch_retry(url, tries=RETRIES, label="", timeout=TIMEOUT):
    """GET with retries.

    Returns (bytes, None) on success or (None, reason) on failure. The
    reason is returned so the user can tell whether to retry, wait, or stop.
    """
    last = "unknown error"
    for attempt in range(1, tries + 1):
        try:
            return fetch(url, timeout=timeout), None
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code} {e.reason}"
            # 429 and 5xx are worth retrying. Other 4xx codes are not.
            if 400 <= e.code < 500 and e.code != 429:
                break
        except urllib.error.URLError as e:
            last = f"connection error: {e.reason}"
        except Exception as e:                      # noqa: BLE001 - report anything
            last = f"error: {e}"
        if attempt < tries:
            time.sleep(BACKOFF * attempt)
    if label:
        print(f"    ! {label}: {last}")
    return None, last


# ---------------------------------------------------------------------------
# Step 1: which date is Title 38 available for?
# ---------------------------------------------------------------------------

def get_issue_date():
    """Return the newest date the API will serve Title 38 for, or None.

    Using today's date fails whenever today is ahead of the last published
    issue date, which is most of the time.
    """
    raw, _ = fetch_retry(f"{API_ROOT}/titles", label="titles endpoint")
    if not raw:
        return None
    try:
        data = json.loads(raw.decode("utf-8", "replace"))
    except json.JSONDecodeError:
        print("    ! titles endpoint did not return valid JSON")
        return None

    titles = data.get("titles", data)
    if not isinstance(titles, list):
        return None

    for t in titles:
        if str(t.get("number")) == TITLE:
            date = t.get("latest_issue_date") or t.get("up_to_date_as_of")
            if date:
                print(f"  Title {TITLE} latest issue date: {date}")
                if t.get("up_to_date_as_of") and t.get("up_to_date_as_of") != date:
                    print(f"  (eCFR content current through {t['up_to_date_as_of']})")
            return date
    return None


# ---------------------------------------------------------------------------
# Step 2: list every section inside Part 4
# ---------------------------------------------------------------------------

def get_part4_sections(date):
    """Return [(identifier, label), ...] for every section under Part 4."""
    url = f"{API_ROOT}/structure/{date}/title-{TITLE}.json"
    raw, _ = fetch_retry(url, label="structure endpoint")
    if not raw:
        return []
    try:
        tree = json.loads(raw.decode("utf-8", "replace"))
    except json.JSONDecodeError:
        print("    ! structure endpoint did not return valid JSON")
        return []

    def find_part(node):
        if node.get("type") == "part" and str(node.get("identifier")) == PART:
            return node
        for child in node.get("children") or []:
            hit = find_part(child)
            if hit:
                return hit
        return None

    part = find_part(tree)
    if not part:
        print(f"    ! Part {PART} not found in the Title {TITLE} structure")
        return []

    sections = []

    def walk(node):
        # Appendices A/B/C are the diagnostic-code tables for Part 4.
        if node.get("type") in ("section", "appendix"):
            ident = node.get("identifier")
            if ident:
                sections.append((str(ident), node.get("label", ""), node["type"]))
        for child in node.get("children") or []:
            walk(child)

    walk(part)
    return sections


# ---------------------------------------------------------------------------
# Step 3: download each section
# ---------------------------------------------------------------------------

def safe_filename(ident):
    """'4.71a' -> '4.71a'; keeps the name filesystem-safe on every OS."""
    return re.sub(r"[^A-Za-z0-9._-]", "_", ident)


def plain_label(label):
    """Keep manifest and console labels free of typographic dashes."""
    text = (label or "").replace("\u2014", "-").replace("\u2013", "-")
    text = text.replace("\u2012", "-").replace("\u2015", "-")
    return " ".join(text.split())


def section_url(date, ident, node_type):
    params = {"chapter": CHAPTER, "part": PART}
    params["appendix" if node_type == "appendix" else "section"] = ident
    return (f"{API_ROOT}/full/{date}/title-{TITLE}.xml?"
            + urllib.parse.urlencode(params))


def _get_one(date, ident, label, node_type):
    """Download a single section or appendix. Returns (True, text) or (False, why)."""
    kind = "appendix" if node_type == "appendix" else "section"
    out_path = os.path.join(OUT_DIR, f"{kind}-{safe_filename(ident)}.xml")

    raw, why = fetch_retry(section_url(date, ident, node_type),
                           timeout=SECTION_TIMEOUT)
    if raw and len(raw) > 100:
        with open(out_path, "wb") as fh:
            fh.write(raw)
        return True, raw.decode("utf-8", "replace")
    return False, (why or "response too small to be real content")


def download_sections(date, sections):
    """Download each section to its own file. Returns (ok_count, failures)."""
    ok, failures = 0, []
    total = len(sections)
    combined = {}          # identifier -> text, so the sweep can fill gaps
    consecutive = 0
    aborted = False

    for i, (ident, label, node_type) in enumerate(sections, 1):
        kind = "appendix" if node_type == "appendix" else "section"
        print(f"  [{i:3d}/{total}] {kind} {ident} ...", end=" ", flush=True)

        good, payload = _get_one(date, ident, label, node_type)
        if good:
            combined[ident] = f"<!-- {plain_label(label)} -->\n{payload}"
            print(f"{len(payload):,} chars")
            ok += 1
            consecutive = 0
        else:
            print(f"failed ({payload}); will retry at the end")
            failures.append((ident, label, node_type))
            consecutive += 1

        if consecutive >= MAX_CONSECUTIVE_FAILURES:
            print(f"\n  Stopping early: {consecutive} sections failed in a row.")
            print("  The eCFR server is refusing or throttling this connection.")
            print("  Keeping everything downloaded so far.")
            print("  Wait a while and run this again. It will re-download.")
            print("  The fallback options below work in the meantime.")
            for rest in sections[i:]:
                failures.append(rest)
            aborted = True
            break

        time.sleep(PAUSE)

    if failures and aborted:
        print("\n  Skipping the retry sweeps. The server is refusing requests now.")
    elif failures:
        for rnd in range(1, SWEEP_ROUNDS + 1):
            if not failures:
                break
            wait = SWEEP_PAUSE * rnd
            print(f"\n  Retry sweep {rnd} of {SWEEP_ROUNDS}: "
                  f"{len(failures)} section(s) left, waiting {wait:.0f}s first.")
            time.sleep(wait)
            still_failed = []
            for ident, label, node_type in failures:
                print(f"    retry {ident} ...", end=" ", flush=True)
                good, payload = _get_one(date, ident, label, node_type)
                if good:
                    combined[ident] = f"<!-- {plain_label(label)} -->\n{payload}"
                    print(f"recovered ({len(payload):,} chars)")
                    ok += 1
                else:
                    print(f"still failing ({payload})")
                    still_failed.append((ident, label, node_type))
                time.sleep(wait)
            failures = still_failed

    failures = [(f[0], f[1]) for f in failures]

    combined_parts = [combined[s[0]] for s in sections if s[0] in combined]

    if combined_parts:
        combined_path = os.path.join(OUT_DIR, f"38cfr_part4_COMBINED_{date}.xml")
        with open(combined_path, "w", encoding="utf-8") as fh:
            fh.write("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
            fh.write("<!-- 38 CFR Part 4 - Schedule for Rating Disabilities -->\n")
            fh.write(f"<!-- Snapshot of eCFR issue date {date} -->\n")
            fh.write("<PART4_SNAPSHOT>\n")
            fh.write("\n\n".join(combined_parts))
            fh.write("\n</PART4_SNAPSHOT>\n")
        size = os.path.getsize(combined_path)
        print(f"\n  Combined file: {os.path.basename(combined_path)} "
              f"({size:,} bytes)")

    return ok, failures


# ---------------------------------------------------------------------------
# Manifest and fallback text
# ---------------------------------------------------------------------------

def write_manifest(date, sections, ok, failures):
    path = os.path.join(OUT_DIR, "MANIFEST.md")
    lines = [
        "# 38 CFR Part 4 local snapshot",
        "",
        f"- eCFR issue date of this snapshot: {date}",
        f"- Sections and appendices downloaded: {ok} of {len(sections)}",
        f"- Source: {PART4_WEB}",
        "",
        "## Snapshot limits",
        "",
        "This is a dated snapshot of a regulation that changes. It is fine for",
        "organizing and understanding your evidence. For anything you file,",
        "the current official text at https://www.ecfr.gov governs.",
        "Re-run `fetch_38cfr.py` rather than trusting an old copy.",
        "",
        "Nothing here is legal advice. An accredited VSO should read these",
        "criteria with you. This file does not replace one.",
        "",
    ]
    if failures:
        real = [(i, l) for i, l in failures if RESERVED_MARKER not in l]
        reserved = [(i, l) for i, l in failures if RESERVED_MARKER in l]
        if real:
            lines += [
                "## Missing sections",
                "",
                "These sections have real content and did not download. Anything",
                "rated under them cannot be checked against this local copy:",
                "",
            ]
            lines += [f"- {i} {plain_label(l)}" for i, l in real]
            lines += [
                "",
                "Re-run `fetch_38cfr.py` (the eCFR throttles large sections),",
                f"read them at {PART4_WEB}, or tell Claude Code to look these",
                "up on ecfr.gov during the analysis.",
                "",
            ]
        if reserved:
            lines += ["## Reserved sections not downloaded", ""]
            lines += ["These labels are marked reserved and have no content.", ""]
            lines += [f"- {i} {plain_label(l)}" for i, l in reserved]
            lines += [""]
    lines += ["## Contents", ""]
    lines += [f"- `{s[2]}-{safe_filename(s[0])}.xml`: {plain_label(s[1])}" for s in sections]

    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    print(f"  Manifest: {path}")


def print_fallback():
    print("\nFallback options. The kit can still run without a local copy:")
    print("  1. Open this page in a browser and save Part 4 into the")
    print("     38cfr_part4 folder by hand:")
    print(f"       {PART4_WEB}")
    print("  2. Skip this step. In the analysis prompt, tell Claude Code to")
    print("     look up each diagnostic code on ecfr.gov. That path is slower")
    print("     and uses more tokens.")
    print(f"\n  Current API documentation: {API_DOCS}")


# ---------------------------------------------------------------------------

def main():
    print("=" * 72)
    print("Downloading 38 CFR Part 4 (VA Schedule for Rating Disabilities)")
    print("Source: eCFR, official U.S. government public data")
    print("=" * 72)

    os.makedirs(OUT_DIR, exist_ok=True)

    print("\nStep 1: asking eCFR which issue date Title 38 is available for")
    date = get_issue_date()
    if not date:
        print("\nCould not reach the eCFR API. This is usually a network problem")
        print("or a changed government endpoint.")
        print_fallback()
        return 1

    print(f"\nStep 2: listing every section in Part {PART}")
    sections = get_part4_sections(date)
    if not sections:
        print("\nCould not list Part 4 sections. The API structure may have changed.")
        print_fallback()
        return 1
    n_sec = sum(1 for s in sections if s[2] == "section")
    n_app = len(sections) - n_sec
    print(f"  Found {n_sec} sections and {n_app} appendices.")

    print(f"\nStep 3: downloading {len(sections)} files")
    print("  The script pauses between requests so the eCFR is less likely to")
    print("  throttle. Time depends on their server: about 5 minutes on a good")
    print("  day, 20 or more if it is throttling. Let it run.")
    print("  You can keep reading the rest of the kit while this runs.")
    ok, failures = download_sections(date, sections)

    write_manifest(date, sections, ok, failures)

    print("\n" + "=" * 72)
    if ok:
        print(f"Done. {ok} of {len(sections)} files saved to:")
        print(f"  {OUT_DIR}")
        if failures:
            real = [(i, l) for i, l in failures if RESERVED_MARKER not in l]
            reserved = len(failures) - len(real)
            print(f"\n{len(failures)} did not download. See MANIFEST.md.")
            if reserved:
                print(f"  {reserved} of those are marked [Reserved] and have")
                print("  no content.")
            if real:
                print("\n" + "!" * 72)
                print(f"  Warning: {len(real)} section(s) with real content are")
                print("  missing from your local copy:")
                for ident, label in real:
                    print(f"    - {plain_label(label)}")
                print("\n  Analysis will be incomplete for anything rated under")
                print("  these sections. Do one of the following:")
                print("    1. Re-run this script in a few minutes. The eCFR")
                print("       throttles, and the large sections drop first.")
                print("    2. Read them directly at:")
                print(f"       {PART4_WEB}")
                print("    3. Tell Claude Code to look these sections up on")
                print("       ecfr.gov during the analysis.")
                print("!" * 72)
        print("\nWhen you run the analysis prompt, give Claude Code this folder")
        print("path as your local copy of the rating schedule.")
    else:
        print("Nothing downloaded.")
        print_fallback()
    print("=" * 72)
    print(f"\nThis is a snapshot of eCFR issue date {date}.")
    print("Regulations change. For any filing, the current text at ecfr.gov")
    print("governs, and an accredited VSO should read it with you.")
    return 0 if ok else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\nInterrupted. Partial downloads are still in 38cfr_part4/.")
        sys.exit(130)
