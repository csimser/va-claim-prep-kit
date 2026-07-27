#!/usr/bin/env python3
"""
================================================================================
fetch_38cfr.py  —  Download the VA Schedule for Rating Disabilities locally
================================================================================

WHAT THIS DOES:
  Downloads 38 CFR Part 4 (the VA Schedule for Rating Disabilities, "VASRD")
  from the official government Electronic CFR (eCFR) so Claude Code can read it
  from your own disk instead of searching the web for every condition.

  38 CFR Part 4 is public U.S. government data — free to download and use.

WHY:
  Having the rating schedule as local files makes the analysis step faster,
  cheaper in tokens, more consistent, and workable offline.

HOW IT WORKS (and why it is written this way):
  The eCFR API will not return all of Part 4 in one request — Part 4 is very
  large and the whole-part endpoint returns a 503 (this was tested, it is not a
  guess). It also rejects "today's date" if today is later than the title's most
  recent published issue date. So this script:

    1. Asks the API which issue date Title 38 is actually available for.
    2. Downloads the Title 38 structure and walks it to list every section
       inside Part 4 (about 100 sections).
    3. Downloads each section individually — which works reliably — into
       38cfr_part4/, plus a combined single file for convenience.

--------------------------------------------------------------------------------
HONEST NOTES:
  - The eCFR is the authoritative, continuously-updated source. This script
    pulls from its public API. Government endpoints do change; if the download
    fails, read the FALLBACK instructions it prints, or just let Claude Code
    search ecfr.gov live during analysis. The kit works either way.
  - Regulations change. Whatever you download is a DATED SNAPSHOT. For any real
    filing, the current official text at https://www.ecfr.gov is what governs.
    Re-run this before relying on an old copy.
  - This script only downloads public regulation text. It sends no personal
    information anywhere. It does not read your records.
--------------------------------------------------------------------------------

USAGE:
  python3 fetch_38cfr.py

  Saves into a folder called `38cfr_part4` next to this script.
================================================================================
"""

import os
import re
import sys
import json
import time
import urllib.error
import urllib.parse
import urllib.request

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(SCRIPT_DIR, "38cfr_part4")

API_ROOT = "https://www.ecfr.gov/api/versioner/v1"
API_DOCS = "https://www.ecfr.gov/developers/documentation/api/v1"
PART4_WEB = "https://www.ecfr.gov/current/title-38/chapter-I/part-4"

TITLE = "38"
CHAPTER = "I"
PART = "4"

USER_AGENT = "Mozilla/5.0 (VA Claim Prep Kit; local personal use)"

# Two different timeouts on purpose. The structure document is ~1 MB and is
# worth waiting on; an individual section is small, so if it has not answered
# in 45s the server is throttling or stalling us and waiting longer just burns
# the user's afternoon.
TIMEOUT = 120
SECTION_TIMEOUT = 45

# Circuit breaker. If this many sections fail in a row, the server is refusing
# us, not hiccupping. Stop, keep what was downloaded, and print the fallback
# instructions -- rather than grinding through 100 more timeouts.
MAX_CONSECUTIVE_FAILURES = 6

# The eCFR throttles rapid sequential requests. Measured behaviour: a burst of
# back-to-back section requests starts returning 429/503 after a handful, even
# though each of those same sections downloads fine on its own a moment later.
# So: pause between requests, back off generously, and sweep the failures again
# at the end. Being slow and finishing beats being fast and losing sections.
RETRIES = 4
BACKOFF = 4.0         # seconds, multiplied by the attempt number
PAUSE = 1.0           # between successful requests

# Retry sweeps for whatever failed the first time round. Measured behaviour:
# the sections that get refused are the BIGGEST ones (§ 4.71a, the
# musculoskeletal schedule, is ~124 KB), and those are also the ones a veteran
# is most likely to actually need. One sweep recovered 4 of 6; the two biggest
# needed longer. So sweep several times with a longer wait each round.
SWEEP_ROUNDS = 3
SWEEP_PAUSE = 5.0     # base wait; round N waits SWEEP_PAUSE * N

# Sections whose label says [Reserved] have no content by definition -- failing
# to download one is not a real loss and should not be reported as if it were.
RESERVED_MARKER = "[Reserved]"


# ---------------------------------------------------------------------------
# HTTP
# ---------------------------------------------------------------------------

def fetch(url, timeout=TIMEOUT):
    """GET a URL, returning bytes. Raises on failure."""
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def fetch_retry(url, tries=RETRIES, label="", timeout=TIMEOUT):
    """GET with patient retries.

    Returns (bytes, None) on success or (None, reason) on failure. The reason
    is always returned rather than swallowed -- a silent "FAILED" tells the
    user nothing about whether to retry, wait, or give up.
    """
    last = "unknown error"
    for attempt in range(1, tries + 1):
        try:
            return fetch(url, timeout=timeout), None
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code} {e.reason}"
            # 429 (throttled) and 5xx are worth retrying. Other 4xx are not --
            # a 404 will still be a 404 in four seconds.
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
# Step 1 — which date is Title 38 actually available for?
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
# Step 2 — list every section inside Part 4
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
        # Appendices are captured too: Part 4 has appendices A/B/C which are
        # the diagnostic-code cross-reference tables, genuinely useful here.
        if node.get("type") in ("section", "appendix"):
            ident = node.get("identifier")
            if ident:
                sections.append((str(ident), node.get("label", ""), node["type"]))
        for child in node.get("children") or []:
            walk(child)

    walk(part)
    return sections


# ---------------------------------------------------------------------------
# Step 3 — download each section
# ---------------------------------------------------------------------------

def safe_filename(ident):
    """'4.71a' -> '4.71a'; keeps things filesystem-safe on every OS."""
    return re.sub(r"[^A-Za-z0-9._-]", "_", ident)


def section_url(date, ident, node_type):
    params = {"chapter": CHAPTER, "part": PART}
    params["appendix" if node_type == "appendix" else "section"] = ident
    return (f"{API_ROOT}/full/{date}/title-{TITLE}.xml?"
            + urllib.parse.urlencode(params))


def _get_one(date, ident, label, node_type):
    """Download a single section/appendix. Returns (True, text) or (False, why)."""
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
    combined = {}          # identifier -> text, so the sweep can fill gaps in place
    consecutive = 0
    aborted = False

    for i, (ident, label, node_type) in enumerate(sections, 1):
        kind = "appendix" if node_type == "appendix" else "section"
        print(f"  [{i:3d}/{total}] {kind} {ident} ...", end=" ", flush=True)

        good, payload = _get_one(date, ident, label, node_type)
        if good:
            combined[ident] = f"<!-- {label} -->\n{payload}"
            print(f"{len(payload):,} chars")
            ok += 1
            consecutive = 0
        else:
            print(f"failed ({payload}) - will retry at the end")
            failures.append((ident, label, node_type))
            consecutive += 1

        if consecutive >= MAX_CONSECUTIVE_FAILURES:
            # The server is refusing us. Grinding through the remaining
            # sections would take an hour and fail every time.
            print(f"\n  STOPPING EARLY: {consecutive} sections failed in a row.")
            print("  The eCFR server is refusing or throttling this connection.")
            print("  Keeping everything downloaded so far.")
            print("  Wait a while and run this again — it will re-download, and")
            print("  the fallback options below work in the meantime.")
            for rest in sections[i:]:
                failures.append(rest)
            aborted = True
            break

        time.sleep(PAUSE)

    # --- Retry sweep --------------------------------------------------------
    # Nearly every failure above is throttling, not a missing section. A single
    # patient second pass reliably recovers them.
    if failures and aborted:
        print("\n  Skipping the retry sweeps — the server is refusing us right now.")
    elif failures:
        for rnd in range(1, SWEEP_ROUNDS + 1):
            if not failures:
                break
            wait = SWEEP_PAUSE * rnd
            print(f"\n  Retry sweep {rnd} of {SWEEP_ROUNDS} — "
                  f"{len(failures)} section(s) left, waiting {wait:.0f}s first "
                  f"to let throttling clear...")
            time.sleep(wait)
            still_failed = []
            for ident, label, node_type in failures:
                print(f"    retry {ident} ...", end=" ", flush=True)
                good, payload = _get_one(date, ident, label, node_type)
                if good:
                    combined[ident] = f"<!-- {label} -->\n{payload}"
                    print(f"recovered ({len(payload):,} chars)")
                    ok += 1
                else:
                    print(f"still failing ({payload})")
                    still_failed.append((ident, label, node_type))
                time.sleep(wait)
            failures = still_failed

    # Normalise to (identifier, label) -- every path above carries node_type
    # that the manifest does not need.
    failures = [(f[0], f[1]) for f in failures]

    # Rebuild in the regulation's own order, not download order.
    combined_parts = [combined[s[0]] for s in sections if s[0] in combined]

    if combined_parts:
        combined_path = os.path.join(OUT_DIR, f"38cfr_part4_COMBINED_{date}.xml")
        with open(combined_path, "w", encoding="utf-8") as fh:
            fh.write("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
            fh.write(f"<!-- 38 CFR Part 4 - Schedule for Rating Disabilities -->\n")
            fh.write(f"<!-- Snapshot of eCFR issue date {date} -->\n")
            fh.write("<PART4_SNAPSHOT>\n")
            fh.write("\n\n".join(combined_parts))
            fh.write("\n</PART4_SNAPSHOT>\n")
        size = os.path.getsize(combined_path)
        print(f"\n  Combined file: {os.path.basename(combined_path)} "
              f"({size:,} bytes)")

    return ok, failures


# ---------------------------------------------------------------------------
# Manifest + fallback text
# ---------------------------------------------------------------------------

def write_manifest(date, sections, ok, failures):
    path = os.path.join(OUT_DIR, "MANIFEST.md")
    lines = [
        "# 38 CFR Part 4 — local snapshot",
        "",
        f"- eCFR issue date of this snapshot: **{date}**",
        f"- Sections/appendices downloaded: **{ok} of {len(sections)}**",
        f"- Source: {PART4_WEB}",
        "",
        "## IMPORTANT",
        "",
        "This is a DATED SNAPSHOT of a regulation that changes. It is fine for",
        "organizing and understanding your evidence. For anything you actually",
        "file, the current official text at https://www.ecfr.gov governs.",
        "Re-run `fetch_38cfr.py` rather than trusting an old copy.",
        "",
        "Nothing here is legal advice. An accredited VSO reads these criteria",
        "for a living; this file does not replace one.",
        "",
    ]
    if failures:
        real = [(i, l) for i, l in failures if RESERVED_MARKER not in l]
        reserved = [(i, l) for i, l in failures if RESERVED_MARKER in l]
        if real:
            lines += [
                "## ⚠️ MISSING SECTIONS — your copy is incomplete",
                "",
                "These have real content and did NOT download. Anything rated",
                "under them cannot be checked against this local copy:",
                "",
            ]
            lines += [f"- **{i}** {l}" for i, l in real]
            lines += [
                "",
                "Fix by re-running `fetch_38cfr.py` (the eCFR throttles large",
                f"sections), reading them at {PART4_WEB}, or telling Claude Code",
                "to look these up on ecfr.gov during the analysis.",
                "",
            ]
        if reserved:
            lines += ["## Reserved sections not downloaded (no content — nothing lost)", ""]
            lines += [f"- {i} {l}" for i, l in reserved]
            lines += [""]
    lines += ["## Contents", ""]
    lines += [f"- `{s[2]}-{safe_filename(s[0])}.xml` — {s[1]}" for s in sections]

    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    print(f"  Manifest: {path}")


def print_fallback():
    print("\nFALLBACK OPTIONS — the kit works fine without a local copy:")
    print("  1. Open this in a browser and use its print/download option to")
    print("     save Part 4 into the 38cfr_part4 folder by hand:")
    print(f"       {PART4_WEB}")
    print("  2. OR skip this step entirely. In the analysis prompt, tell Claude")
    print("     Code to look up each condition's diagnostic code on ecfr.gov")
    print("     directly. It works — it is just slower and uses more tokens.")
    print(f"\n  Current API documentation: {API_DOCS}")


# ---------------------------------------------------------------------------

def main():
    print("=" * 72)
    print("Downloading 38 CFR Part 4 (VA Schedule for Rating Disabilities)")
    print("Source: eCFR (official U.S. government) — public domain data")
    print("=" * 72)

    os.makedirs(OUT_DIR, exist_ok=True)

    print("\nStep 1 — asking eCFR which issue date Title 38 is available for")
    date = get_issue_date()
    if not date:
        print("\nCOULD NOT REACH the eCFR API. This is usually a network problem")
        print("or a changed government endpoint — not a problem with your setup.")
        print_fallback()
        return 1

    print(f"\nStep 2 — listing every section in Part {PART}")
    sections = get_part4_sections(date)
    if not sections:
        print("\nCOULD NOT LIST Part 4 sections. The API structure may have changed.")
        print_fallback()
        return 1
    n_sec = sum(1 for s in sections if s[2] == "section")
    n_app = len(sections) - n_sec
    print(f"  Found {n_sec} sections and {n_app} appendices.")

    print(f"\nStep 3 — downloading {len(sections)} files")
    print("  Deliberately paced so the eCFR doesn't throttle us. How long this")
    print("  takes depends entirely on how busy their server is: about 5 minutes")
    print("  on a good day, 20+ if it is throttling. Both are normal. Let it run")
    print("  in its own terminal and go do something else.")
    print("  You do NOT need this to finish before reading the rest of the kit.")
    ok, failures = download_sections(date, sections)

    write_manifest(date, sections, ok, failures)

    print("\n" + "=" * 72)
    if ok:
        print(f"DONE. {ok} of {len(sections)} files saved to:")
        print(f"  {OUT_DIR}")
        if failures:
            # A missing [Reserved] section costs nothing -- it has no content.
            # A missing real section quietly degrades the analysis later, so
            # separate the two and make the real ones impossible to miss.
            real = [(i, l) for i, l in failures if RESERVED_MARKER not in l]
            reserved = len(failures) - len(real)
            print(f"\n{len(failures)} did not download — listed in MANIFEST.md.")
            if reserved:
                print(f"  {reserved} of those are [Reserved] (empty by "
                      f"definition — nothing lost).")
            if real:
                print("\n" + "!" * 72)
                print(f"  WARNING: {len(real)} REAL section(s) are MISSING from "
                      f"your local copy:")
                for ident, label in real:
                    print(f"    - {label}")
                print("\n  Your analysis will be incomplete for anything rated")
                print("  under these. Do one of the following:")
                print("    1. Re-run this script in a few minutes (the eCFR")
                print("       throttles; the big sections are the ones it drops).")
                print("    2. Or read them directly at:")
                print(f"       {PART4_WEB}")
                print("    3. Or tell Claude Code to look these specific")
                print("       sections up on ecfr.gov during the analysis.")
                print("!" * 72)
        print("\nWhen you run the analysis prompt, give Claude Code this folder")
        print("path as your local copy of the rating schedule.")
    else:
        print("NOTHING DOWNLOADED.")
        print_fallback()
    print("=" * 72)
    print(f"\nReminder: this is a snapshot of eCFR issue date {date}.")
    print("Regulations change. For any real filing the current text at")
    print("ecfr.gov governs, and an accredited VSO should read it with you.")
    return 0 if ok else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\nInterrupted. Partial downloads are still in 38cfr_part4/.")
        sys.exit(130)
