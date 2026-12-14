"""Tests for the ADR reference rewriter (specs/traceability.yaml cutover)."""

from __future__ import annotations

from pathlib import Path

import check_adr_refs

UNRESOLVED_REQUIREMENTS = (
    "REQ-FUN.API.templates-catalog",
    "REQ-FUN.API.templates-definition",
    "REQ-FUN.API.templates-import",
    "REQ-FUN.API.templates-versioning",
)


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

    def warning(self, event: str, **fields: object) -> None:
        self.warn(event, **fields)

    def warn(self, event: str, **fields: object) -> None:
        self._record("WARN", event, **fields)

    def error(self, event: str, **fields: object) -> None:
        self._record("ERROR", event, **fields)


def write_source_block_adr(tmp_path: Path, ids: list[str]) -> Path:
    path = tmp_path / "ADR-DES.SAMPLE.unresolved.md"
    block = "\n".join(ids)
    path.write_text(
        "# ADR-DES.SAMPLE.unresolved\n\n## Требование-источник\n\n```text\n"
        f"{block}\n```\n\n## Решение\n\nРешение принято.\n",
        encoding="utf-8",
    )
    return path


def write_adr(tmp_path: Path, source_bullet: str) -> Path:
    path = tmp_path / "ADR-DES.SAMPLE.adr.md"
    path.write_text(
        "# ADR-DES.SAMPLE.adr\n\n## Требование-источник\n\n"
        f"{source_bullet}\n\n## Решение\n\nРешение принято.\n",
        encoding="utf-8",
    )
    return path


def test_legacy_requirement_path_becomes_a_link(tmp_path: Path) -> None:
    path = write_adr(
        tmp_path, "- `specs/requirements/REQ-USR.UI.landing.md` — требования"
    )
    check_adr_refs.rewrite_adr(
        path,
        {},
        {"REQ-FR-ui.experience.landing"},
        {"REQ-USR.UI.landing": "specs/fun-req/REQ-FR-ui.experience.landing.yaml"},
    )
    text = path.read_text(encoding="utf-8")
    assert (
        "[REQ-FR-ui.experience.landing.yaml](../fun-req/REQ-FR-ui.experience.landing.yaml)"
        in text
    )
    assert "specs/requirements/" not in text


def test_unknown_requirement_path_is_left_alone(tmp_path: Path) -> None:
    bullet = "- `specs/requirements/REQ-USR.UI.unknown.md` — требования"
    path = write_adr(tmp_path, bullet)
    check_adr_refs.rewrite_adr(path, {}, {"REQ-USR.UI.unknown"}, {})
    assert bullet in path.read_text(encoding="utf-8")


def test_legacy_ttl_reference_is_rewritten(tmp_path: Path) -> None:
    path = write_adr(tmp_path, "- Antora docs и traceability.ttl требуют обновления.")
    check_adr_refs.rewrite_adr(path, {}, set(), {})
    text = path.read_text(encoding="utf-8")
    assert "Antora docs и specs/traceability.yaml" in text
    assert "и traceability.ttl" not in text


def test_each_unresolved_requirement_keeps_its_own_placeholder(tmp_path: Path) -> None:
    path = write_source_block_adr(tmp_path, list(UNRESOLVED_REQUIREMENTS))
    replaced, unresolved, originals = check_adr_refs.rewrite_adr(path, {}, set(), {})
    assert (replaced, unresolved) == (0, 4)
    assert len(originals) == 4
    assert sorted(originals.values()) == sorted(UNRESOLVED_REQUIREMENTS)
    text = path.read_text(encoding="utf-8")
    assert "TBD-api7" not in text
    for placeholder in originals:
        assert placeholder.startswith("TBD-")
        assert text.count(placeholder) == 1
    check_adr_refs.rewrite_adr(path, {}, set(), {})
    assert path.read_text(encoding="utf-8") == text


def test_unresolved_reference_rows_record_the_original_id() -> None:
    logger = RecordingLogger()
    rows = check_adr_refs.resolve(
        "ADR-DES.SAMPLE.unresolved.md",
        ["REQ-FUN.API.templates-catalog", "REQ-FUN.API.templates-import"],
        {},
        set(),
        set(),
        logger,
    )
    assert [row["disposition"] for row in rows] == ["tbd", "tbd"]
    assert rows[0]["source_id"].startswith("TBD-")
    assert rows[0]["source_id"] != rows[1]["source_id"]
    assert rows[0]["unresolved_original"] == "REQ-FUN.API.templates-catalog"
    assert rows[1]["unresolved_original"] == "REQ-FUN.API.templates-import"
    assert all(row["target_id"] != "TBD-api7" for row in rows)


def test_placeholder_row_keeps_the_legacy_id_of_its_duplicate() -> None:
    logger = RecordingLogger()
    legacy_id = "REQ-FUN.API.templates-import"
    rows = check_adr_refs.resolve(
        "ADR-DES.SAMPLE.unresolved.md",
        [check_adr_refs.unresolved_placeholder(legacy_id), legacy_id],
        {},
        set(),
        set(),
        logger,
    )
    assert len(rows) == 1
    assert rows[0]["unresolved_original"] == legacy_id


def test_known_extensions_resolve_to_one_registry_row() -> None:
    logger = RecordingLogger()
    text = (
        "**Требования-источники:**\n\n```text\nREQ-FR-x\n```\n\n"
        "- `specs/requirements/REQ-FR-x.md` — требования\n"
        "- [REQ-FR-x.yaml](../fun-req/REQ-FR-x.yaml) — требования\n"
        "- [REQ-FR-x.puml](../c4/REQ-FR-x.puml) — схема\n"
        "- [REQ-FR-x.feature](../features/REQ-FR-x.feature) — приёмка\n"
    )
    declared = check_adr_refs.source_block_ids(text)
    prose = [
        value for value in check_adr_refs.ID_RE.findall(text) if value not in declared
    ]
    rows = check_adr_refs.resolve(
        "ADR-DES.SAMPLE.yaml-target.md",
        declared + prose,
        {},
        {"REQ-FR-x"},
        set(),
        logger,
    )
    assert declared == ["REQ-FR-x"]
    assert [row["disposition"] for row in rows] == ["resolved"]
    assert rows[0]["source_id"] == "REQ-FR-x"
    assert rows[0]["target_id"] == "REQ-FR-x"
    assert logger.errors == 0


def test_rewrite_is_idempotent(tmp_path: Path) -> None:
    path = write_adr(
        tmp_path, "- `specs/requirements/REQ-USR.UI.landing.md` — требования"
    )
    maps = {"REQ-USR.UI.landing": "specs/fun-req/REQ-FR-ui.experience.landing.yaml"}
    targets = {"REQ-FR-ui.experience.landing"}
    check_adr_refs.rewrite_adr(path, {}, targets, maps)
    once = path.read_text(encoding="utf-8")
    check_adr_refs.rewrite_adr(path, {}, targets, maps)
    assert path.read_text(encoding="utf-8") == once
