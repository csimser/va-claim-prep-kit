#!/usr/bin/env python3
"""Thin wrapper. The redaction engine lives in va_claim_prep.redact_engine."""

import sys

from va_claim_prep._bootstrap import ensure_kit_on_path

ensure_kit_on_path()

from va_claim_prep import redact_engine as _engine

if __name__ == "__main__":
    try:
        _engine.main()
    except KeyboardInterrupt:
        print("\nInterrupted. Nothing was written for the file in progress.")
        sys.exit(130)
else:
    sys.modules[__name__] = _engine
