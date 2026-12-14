"""Tests for the ADR reference rewriter (specs/traceability.yaml cutover)."""

from __future__ import annotations

from pathlib import Path

import check_adr_refs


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
