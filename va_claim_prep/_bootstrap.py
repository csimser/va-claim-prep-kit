"""Make the kit root importable when a wrapper is run from a clone."""

import sys
from pathlib import Path


def ensure_kit_on_path():
    root = Path(__file__).resolve().parent.parent
    root_str = str(root)
    if root_str not in sys.path:
        sys.path.insert(0, root_str)
    return root
