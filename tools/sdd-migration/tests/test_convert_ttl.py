"""Tests for the legacy TTL converter's requirement/test link resolution."""

from __future__ import annotations

import json
from pathlib import Path

import yaml

import convert_ttl

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "ttl"
LEGACY_REQUIREMENT = "REQ-FUN.API.alpha"
MAPPED_REQUIREMENT = "REQ-FR-api.contract.alpha"


def run_convert(
    tmp_path: Path, ttl_fixture: str, requirements: list[str] | None = None
) -> tuple[int, dict, list[dict]]:
    ttl = tmp_path / "traceability.ttl"
    ttl.write_text(
        (FIXTURES / ttl_fixture).read_text(encoding="utf-8"), encoding="utf-8"
    )
    traceability = tmp_path / "specs" / "traceability.yaml"
    traceability.parent.mkdir(parents=True, exist_ok=True)
    traceability.write_text(
        yaml.safe_dump(
            {
                "version": 1,
                "relations": [
                    {
                        "type": "refines",
                        "from": {"id": requirement},
                        "to": {"id": "US-alpha"},
                    }
                    for requirement in (requirements or [MAPPED_REQUIREMENT])
                ],
            },
            allow_unicode=True,
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    mapping = tmp_path / "migration-map.yaml"
    mapping.write_text(
        yaml.safe_dump(
            {
                "entries": [
                    {
                        "legacy_ids": [LEGACY_REQUIREMENT],
                        "target_ids": [MAPPED_REQUIREMENT],
                    }
                ]
            },
            allow_unicode=True,
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    log_dir = tmp_path / "logs"
    exit_code = convert_ttl.main(
        [
            "--ttl",
            str(ttl),
            "--traceability",
            str(traceability),
            "--archive",
            str(tmp_path / "archive" / "traceability.ttl"),
            "--map",
            str(mapping),
            "--log-dir",
            str(log_dir),
        ]
    )
    document = yaml.safe_load(traceability.read_text(encoding="utf-8"))
    records = [
        json.loads(line)
        for path in sorted(log_dir.glob("*.jsonl"))
        for line in path.read_text(encoding="utf-8").splitlines()
    ]
    return exit_code, document, records


def test_validates_object_resolves_in_its_own_namespace(tmp_path: Path) -> None:
    exit_code, document, records = run_convert(tmp_path, "traceability-strict.ttl")
    legacy = document["legacy"]
    assert exit_code == 0
    assert legacy["verifiedBy"] == [
        {"requirement": MAPPED_REQUIREMENT, "test_path": "tests/test_alpha.py"}
    ]
    assert legacy["unresolvedValidates"] == 0
    assert [record for record in records if record["level"] == "ERROR"] == []


def test_all_links_unresolved_is_an_error(tmp_path: Path) -> None:
    exit_code, document, records = run_convert(
        tmp_path, "traceability-all-unresolved.ttl"
    )
    legacy = document["legacy"]
    assert legacy["verifiedBy"] == []
    assert legacy["unresolvedValidates"] == 1
    assert exit_code != 0
    errors = [record for record in records if record["level"] == "ERROR"]
    assert [record["event"] for record in errors] == ["ttl.validates_all_unresolved"]


def test_regex_fallback_resolves_namespaced_objects(tmp_path: Path) -> None:
    exit_code, document, records = run_convert(tmp_path, "traceability-malformed.ttl")
    assert exit_code == 0
    assert [record["event"] for record in records if record["level"] == "WARN"] == [
        "ttl.rdflib_failed"
    ]
    assert document["legacy"]["verifiedBy"] == [
        {"requirement": MAPPED_REQUIREMENT, "test_path": "tests/test_alpha.py"}
    ]
