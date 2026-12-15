"""BDD-named tests for the inventory count guard."""

from __future__ import annotations

import inventory


class RecordingLogger:
    """Structured-logger stand-in that keeps every event in memory."""

    def __init__(self) -> None:
        self.errors = 0
        self.events: list[tuple[str, dict]] = []

    def _record(self, level: str, event: str, **fields: object) -> None:
        if level == "ERROR":
            self.errors += 1
        self.events.append((level, {"event": event, **fields}))

    def debug(self, event: str, **fields: object) -> None:
        self._record("DEBUG", event, **fields)

    def info(self, event: str, **fields: object) -> None:
        self._record("INFO", event, **fields)

    def warning(self, event: str, **fields: object) -> None:
        self._record("WARN", event, **fields)

    def warn(self, event: str, **fields: object) -> None:
        self.warning(event, **fields)

    def error(self, event: str, **fields: object) -> None:
        self._record("ERROR", event, **fields)

    def count(self, event: str) -> int:
        return sum(1 for _level, payload in self.events if payload["event"] == event)


def expected_totals(**overrides: int) -> dict:
    """Build a totals payload that matches EXPECTED_COUNTS, then apply overrides."""
    by_type = {
        kind: expected
        for kind, expected in inventory.EXPECTED_COUNTS.items()
        if not kind.endswith(("_ids", "_total"))
    }
    by_type.update(overrides)
    logical_ids = {
        kind[: -len("_ids")]: expected
        for kind, expected in inventory.EXPECTED_COUNTS.items()
        if kind.endswith("_ids")
    }
    return {"by_type": by_type, "logical_ids": logical_ids}


def test_matching_totals_pass_the_inventory_check() -> None:
    logger = RecordingLogger()

    assert inventory.verify_counts(expected_totals(), logger) is True
    assert logger.errors == 0


def test_leftover_adr_bucket_fails_the_inventory_check() -> None:
    logger = RecordingLogger()

    assert inventory.verify_counts(expected_totals(adr_other=1), logger) is False
    assert logger.count("count.mismatch") == 1
    payload = next(p for _lvl, p in logger.events if p["event"] == "count.mismatch")
    assert payload["artifact"] == "adr_other"
    assert payload["expected"] == 0
    assert payload["actual"] == 1


def test_leftover_requirement_bucket_fails_the_inventory_check() -> None:
    logger = RecordingLogger()

    assert (
        inventory.verify_counts(expected_totals(requirement_other=2), logger) is False
    )
    payload = next(p for _lvl, p in logger.events if p["event"] == "count.mismatch")
    assert payload["artifact"] == "requirement_other"
    assert payload["actual"] == 2
