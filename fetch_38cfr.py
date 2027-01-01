#!/usr/bin/env python3
"""Thin wrapper. The download engine lives in va_claim_prep.fetch_engine."""

import sys

from va_claim_prep._bootstrap import ensure_kit_on_path

ensure_kit_on_path()

from va_claim_prep import fetch_engine as _engine

if __name__ == "__main__":
    try:
        sys.exit(_engine.main())
    except KeyboardInterrupt:
        print("\nInterrupted. Partial downloads are still in 38cfr_part4/.")
        sys.exit(130)
else:
    sys.modules[__name__] = _engine
