"""Normalize legacy repository paths to the current tree layout.

Used by the SDD migration tools when they read historical paths from the
legacy traceability TTL: the repository moved ``src/`` to ``apps/`` and the
Playwright suite moved from ``tests/e2e/playwright/`` to ``tests/e2e/specs/``.
"""

from __future__ import annotations

_PREFIX_MAP = (
    ("src/services/", "apps/services/"),
    ("src/cli/", "apps/vedo-cli/"),
    ("tests/e2e/playwright/tests/gui/pages/", "tests/e2e/specs/gui/smoke/"),
    ("tests/e2e/playwright/tests/api/", "tests/e2e/specs/api/"),
    ("tests/e2e/playwright/tests/", "tests/e2e/specs/"),
    ("tests/e2e/playwright/pages/", "tests/e2e/pages/"),
)


def normalize_test_path(path: str) -> str:
    """Map a legacy test path to its current location if a known prefix matches."""
    for legacy_prefix, current_prefix in _PREFIX_MAP:
        if path.startswith(legacy_prefix):
            return current_prefix + path[len(legacy_prefix) :]
    return path
