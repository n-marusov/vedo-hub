"""Tests for cross-artifact traceability edge resolution."""

from __future__ import annotations

from pathlib import Path

import build_traceability

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "traceability"


class SilentLogger:
    def __init__(self) -> None:
        self.errors = 0
        self.events: list[tuple[str, dict]] = []

    def _record(self, level: str, event: str, **fields) -> None:
        if level == "ERROR":
            self.errors += 1
        self.events.append((level, {"event": event, **fields}))

    def debug(self, event: str, **fields) -> None:
        self._record("DEBUG", event, **fields)

    def info(self, event: str, **fields) -> None:
        self._record("INFO", event, **fields)

    def warning(self, event: str, **fields) -> None:
        self.warn(event, **fields)

    def warn(self, event: str, **fields) -> None:
        self._record("WARN", event, **fields)

    def error(self, event: str, **fields) -> None:
        self._record("ERROR", event, **fields)

    def close(self) -> None:
        pass


def build() -> tuple[list[dict], SilentLogger]:
    logger = SilentLogger()
    relations, _counts, _coverage = build_traceability.build(FIXTURES, {}, logger)
    return relations, logger


def test_edge_to_later_declared_business_rule_is_kept() -> None:
    relations, _logger = build()
    edge = [
        relation
        for relation in relations
        if relation["type"] == "constrained-by"
        and relation["from"]["id"] == "REQ-FR-alpha.feature"
        and relation["to"]["id"] == "BR-zeta.policy"
    ]
    assert len(edge) == 1
    assert edge[0]["from"]["path"] == "specs/fun-req/REQ-FR-alpha.feature.yaml"
    assert edge[0]["to"]["path"] == "specs/business-rules/BR-zeta.policy.yaml"


def test_missing_endpoint_is_reported_not_emitted() -> None:
    relations, logger = build()
    assert [
        relation
        for relation in relations
        if relation["to"]["id"] == "BR-omega.absent"
        or relation["from"]["id"] == "BR-omega.absent"
    ] == []
    dropped = [
        fields
        for _level, fields in logger.events
        if fields["event"] == "trace.dropped_edge"
        and fields.get("to") == "BR-omega.absent"
    ]
    assert len(dropped) == 1
    assert dropped[0]["from"] == "REQ-FR-alpha.missing-rule"
    assert dropped[0]["reason"] == "unregistered_endpoint"


def test_placeholder_in_related_is_not_an_edge() -> None:
    """A TBD waiver is not an artifact: it must not become an edge or a drop warning."""
    relations, logger = build()
    assert [
        r for r in relations if "TBD-process3" in {r["from"]["id"], r["to"]["id"]}
    ] == []
    placeholder_events = [
        fields
        for _level, fields in logger.events
        if fields.get("event") == "trace.dropped_edge"
        and "TBD-process3" in {fields.get("from"), fields.get("to")}
    ]
    assert placeholder_events == []
