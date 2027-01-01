#!/usr/bin/env python3
"""
test_fetch_38cfr.py: small live smoke test for fetch_38cfr.py.

Checks that the eCFR titles endpoint, Title 38 structure, and one Part 4
section download and decode to plain text. Does not download the full part.

If the network or the eCFR API is unreachable, the test prints SKIP and
exits 0 so an offline machine is not treated as a failed kit install.

Usage:
  python3 test_fetch_38cfr.py
"""

import sys
import urllib.error

import fetch_38cfr as fetch


def skip(reason):
    print(f"SKIP: {reason}")
    print("Offline smoke test skipped. Re-run when the network is available.")
    return 0


def main():
    print("fetch_38cfr.py smoke test")
    try:
        date = fetch.get_issue_date()
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        return skip(f"could not reach eCFR titles endpoint ({e})")

    if not date:
        # get_issue_date already prints the request failure. Treat a missing
        # date after a connection-style failure as offline; a reachable API
        # that returns no Title 38 date is a real failure.
        raw, why = fetch.fetch_retry(
            f"{fetch.API_ROOT}/titles", tries=1, timeout=15, label="")
        if raw is None:
            return skip(why or "eCFR titles endpoint unreachable")
        print("FAIL: eCFR responded but Title 38 issue date was missing")
        return 1

    sections = fetch.get_part4_sections(date)
    if not sections:
        print("FAIL: could not list Part 4 sections")
        return 1
    print(f"  listed {len(sections)} Part 4 nodes for issue date {date}")

    ident, label, node_type = sections[0]
    url = fetch.section_url(date, ident, node_type)
    raw, why = fetch.fetch_retry(url, tries=2, timeout=fetch.SECTION_TIMEOUT,
                                 label=f"section {ident}")
    if not raw:
        print(f"FAIL: section download failed: {why}")
        return 1

    text = raw.decode("utf-8", "replace")
    if raw.startswith(b"\x1f\x8b"):
        print("FAIL: response is still gzip-compressed")
        return 1
    if "<" not in text[:200]:
        print("FAIL: decoded body does not look like XML")
        return 1
    if ident not in text and "DIV" not in text:
        print("FAIL: decoded XML does not look like a CFR section")
        return 1

    print(f"  downloaded {node_type} {ident} ({len(raw)} bytes decoded)")
    print(f"  label: {label.strip()}")
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
