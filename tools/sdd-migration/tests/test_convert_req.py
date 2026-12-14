"""Tests for requirement emission that must survive regeneration."""

from __future__ import annotations

from pathlib import Path

import yaml

import convert_req


class SilentLogger:
    def debug(self, event: str, **fields) -> None:
        pass

    def info(self, event: str, **fields) -> None:
        pass

    def warning(self, event: str, **fields) -> None:
        pass

    def warn(self, event: str, **fields) -> None:
        pass

    def error(self, event: str, **fields) -> None:
        pass


def test_existing_coverage_waiver_survives_regeneration(tmp_path: Path) -> None:
    path = tmp_path / "REQ-FR-sample.yaml"
    path.write_text(
        yaml.safe_dump(
            {"id": "REQ-FR-sample", "tbd": ["TBD-covgeneral1"]},
            allow_unicode=True,
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    document = {"id": "REQ-FR-sample", "tbd": ["TBD-process3"]}
    convert_req.emit(document, path, False, SilentLogger())
    written = yaml.safe_load(path.read_text(encoding="utf-8"))
    assert written["tbd"] == ["TBD-process3", "TBD-covgeneral1"]


def test_regeneration_without_waivers_keeps_document_tbd(tmp_path: Path) -> None:
    path = tmp_path / "REQ-FR-sample.yaml"
    document = {"id": "REQ-FR-sample", "tbd": ["TBD-process3"]}
    convert_req.emit(document, path, False, SilentLogger())
    written = yaml.safe_load(path.read_text(encoding="utf-8"))
    assert written["tbd"] == ["TBD-process3"]
