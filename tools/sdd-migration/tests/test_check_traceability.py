"""Tests for US↔UC coverage checks and documented waivers."""

from __future__ import annotations

import json
from pathlib import Path

import yaml

import check_traceability


def write_corpus(tmp_path: Path, relations: list[dict]) -> Path:
    specs = tmp_path / "specs"
    for directory in ("user-stories", "use-cases", "fun-req", "nonfun-req"):
        (specs / directory).mkdir(parents=True)
    (specs / "user-stories" / "US-demo.flow.example.feature").write_text(
        "# language: ru\n", encoding="utf-8"
    )
    (specs / "use-cases" / "UC-demo.flow.example.puml").write_text(
        "@startuml\n@enduml\n", encoding="utf-8"
    )
    (specs / "vision.md").write_text("# Vision\n", encoding="utf-8")
    traceability = specs / "traceability.yaml"
    traceability.write_text(
        yaml.safe_dump({"version": 1, "relations": relations}, sort_keys=False),
        encoding="utf-8",
    )
    return traceability


def configure(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setattr(check_traceability, "ROOT", tmp_path)
    monkeypatch.setattr(check_traceability, "SPECS", tmp_path / "specs")
    monkeypatch.setattr(
        check_traceability, "COVERAGE", tmp_path / "missing-coverage.json"
    )


def run_main(traceability: Path, waivers: Path) -> int:
    return check_traceability.main(
        ["--traceability", str(traceability), "--waivers", str(waivers)]
    )


def test_missing_us_and_uc_edges_fail(monkeypatch, tmp_path, capsys) -> None:
    configure(monkeypatch, tmp_path)
    traceability = write_corpus(tmp_path, [])
    code = run_main(traceability, tmp_path / "waivers.yaml")
    captured = capsys.readouterr()
    report = json.loads(captured.out)
    assert code == 1
    assert report["missing_us_uc"] == ["US-demo.flow.example"]
    assert report["missing_uc_us"] == ["UC-demo.flow.example"]
    assert "US without UC edge: US-demo.flow.example" in captured.err
    assert "UC without incoming US edge: UC-demo.flow.example" in captured.err
    assert "US↔UC waivers: none" in captured.err


def test_documented_waivers_accept_gaps(monkeypatch, tmp_path, capsys) -> None:
    configure(monkeypatch, tmp_path)
    traceability = write_corpus(tmp_path, [])
    waivers = tmp_path / "waivers.yaml"
    waivers.write_text(
        yaml.safe_dump(
            {
                "schema_version": 1,
                "waivers": [
                    {
                        "id": "US-demo.flow.example",
                        "reason": "tracked in KI-999",
                    },
                    {
                        "id": "UC-demo.flow.example",
                        "kind": "uc",
                        "reason": "tracked in KI-999",
                    },
                ],
            },
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    code = run_main(traceability, waivers)
    captured = capsys.readouterr()
    report = json.loads(captured.out)
    assert code == 0
    assert report["missing_us_uc"] == []
    assert report["missing_uc_us"] == []
    assert report["waived_us_uc"] == [
        "US-demo.flow.example",
        "UC-demo.flow.example",
    ]
    assert "US↔UC waivers (2):" in captured.err
    assert "tracked in KI-999" in captured.err


def test_waiver_without_reason_is_a_problem(monkeypatch, tmp_path, capsys) -> None:
    configure(monkeypatch, tmp_path)
    traceability = write_corpus(tmp_path, [])
    waivers = tmp_path / "waivers.yaml"
    waivers.write_text(
        yaml.safe_dump(
            {
                "schema_version": 1,
                "waivers": [{"id": "US-demo.flow.example", "reason": "  "}],
            },
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    code = run_main(traceability, waivers)
    captured = capsys.readouterr()
    assert code == 1
    assert "needs a non-empty `reason`" in captured.err
