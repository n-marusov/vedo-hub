"""BDD-named tests for the migration register validator."""

from __future__ import annotations

from pathlib import Path

import yaml

import validate_map

VOCABULARY = Path(__file__).resolve().parents[1] / "vocabulary.yaml"
SCHEMA = Path(__file__).resolve().parents[1] / "migration-map.schema.json"


def write_map(tmp_path: Path, entries: list[dict]) -> Path:
    path = tmp_path / "migration-map.yaml"
    path.write_text(
        yaml.safe_dump(
            {
                "schema_version": 1,
                "generated_for": "test",
                "entries": entries,
            },
            allow_unicode=True,
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    return path


def run_map_file(tmp_path: Path, map_path: Path) -> int:
    return validate_map.main(
        [
            "--schema-only",
            "--map",
            str(map_path),
            "--schema",
            str(SCHEMA),
            "--vocabulary",
            str(VOCABULARY),
            "--log-dir",
            str(tmp_path / "logs"),
        ]
    )


def test_empty_map_document_warns_and_does_not_raise(tmp_path: Path) -> None:
    """An empty YAML file parses to None; the run must report it, not crash."""
    map_path = tmp_path / "migration-map.yaml"
    map_path.write_text("", encoding="utf-8")

    exit_code = run_map_file(tmp_path, map_path)

    assert exit_code in (0, 1)
    logs = [path for path in (tmp_path / "logs").rglob("*") if path.is_file()]
    body = "".join(path.read_text(encoding="utf-8", errors="ignore") for path in logs)
    assert "map.empty_document" in body


def run_schema_only(tmp_path: Path, entries: list[dict]) -> int:
    return validate_map.main(
        [
            "--schema-only",
            "--map",
            str(write_map(tmp_path, entries)),
            "--schema",
            str(SCHEMA),
            "--vocabulary",
            str(VOCABULARY),
            "--log-dir",
            str(tmp_path / "logs"),
        ]
    )


def converted_entry(**overrides: object) -> dict:
    entry = {
        "legacy_path": "requirements/REQ-FUN.API.example.md",
        "legacy_ids": ["REQ-FUN.API.example"],
        "target_path": "specs/fun-req/REQ-FR-api.contract.example.yaml",
        "target_ids": ["REQ-FR-api.contract.example"],
        "disposition": "converted",
        "owner": "specs-maintainer",
    }
    entry.update(overrides)
    return entry


def test_valid_converted_row_passes_schema_validation(tmp_path: Path) -> None:
    assert run_schema_only(tmp_path, [converted_entry()]) == 0


def test_duplicate_target_id_fails_validation(tmp_path: Path) -> None:
    first = converted_entry()
    second = converted_entry(legacy_path="requirements/REQ-FUN.API.other.md")
    assert run_schema_only(tmp_path, [first, second]) == 1


def test_invalid_target_id_pattern_fails_validation(tmp_path: Path) -> None:
    entry = converted_entry(target_ids=["REQ-FUN.API.legacy-shape"])
    assert run_schema_only(tmp_path, [entry]) == 1


def test_unlisted_l1_domain_fails_validation(tmp_path: Path) -> None:
    entry = converted_entry(
        target_path="specs/user-stories/US-unknown.classes.example.feature",
        target_ids=["US-unknown.classes.example"],
    )
    assert run_schema_only(tmp_path, [entry]) == 1


def test_unknown_disposition_fails_validation(tmp_path: Path) -> None:
    entry = converted_entry(disposition="rewritten")
    assert run_schema_only(tmp_path, [entry]) == 1


def test_converted_row_without_target_path_fails_validation(tmp_path: Path) -> None:
    entry = converted_entry()
    entry.pop("target_path")
    assert run_schema_only(tmp_path, [entry]) == 1


def test_archived_row_without_notes_fails_validation(tmp_path: Path) -> None:
    entry = {
        "legacy_path": "ui/gui-tree.yaml",
        "legacy_ids": ["gui-tree"],
        "disposition": "archived",
        "owner": "platform-owner",
    }
    assert run_schema_only(tmp_path, [entry]) == 1


def test_archived_row_with_notes_passes_schema_validation(tmp_path: Path) -> None:
    entry = {
        "legacy_path": "ui/gui-tree.yaml",
        "legacy_ids": ["gui-tree"],
        "disposition": "archived",
        "owner": "platform-owner",
        "notes": "Moved to design/gui-tree.yaml",
    }
    assert run_schema_only(tmp_path, [entry]) == 0


def test_merged_row_requires_target_path_and_notes(tmp_path: Path) -> None:
    entry = {
        "legacy_path": "c4/container.md",
        "legacy_ids": ["container"],
        "target_path": "specs/c4/workspace.dsl",
        "disposition": "merged",
        "owner": "domain-architect",
    }
    assert run_schema_only(tmp_path, [entry]) == 1
    entry["notes"] = "Structurizr DSL view"
    assert run_schema_only(tmp_path, [entry]) == 0


def test_split_rows_repeating_legacy_path_pass(tmp_path: Path) -> None:
    first = converted_entry(disposition="split")
    second = converted_entry(
        target_path="specs/nonfun-req/REQ-NFR-security.functional-suitability.example.yaml",
        target_ids=["REQ-NFR-security.functional-suitability.example"],
        disposition="split",
    )
    assert run_schema_only(tmp_path, [first, second]) == 0


def test_repeated_legacy_path_without_split_fails_validation(tmp_path: Path) -> None:
    first = converted_entry()
    second = converted_entry(
        target_path="specs/nonfun-req/REQ-NFR-security.functional-suitability.example.yaml",
        target_ids=["REQ-NFR-security.functional-suitability.example"],
    )
    assert run_schema_only(tmp_path, [first, second]) == 1


def test_explicit_ids_mode_accepts_valid_identifiers(tmp_path: Path) -> None:
    import check_ids

    vocabulary = check_ids.load_vocabulary(VOCABULARY)
    assert check_ids.validate_identifier("US-editor.classes.create", vocabulary) == []
    assert (
        check_ids.validate_identifier("REQ-FR-api.contract.example", vocabulary) == []
    )
    assert check_ids.validate_identifier("BR-integrity.write-path", vocabulary) == []


def test_unknown_target_class_is_reported(tmp_path: Path) -> None:
    import check_ids

    vocabulary = check_ids.load_vocabulary(VOCABULARY)
    problems = check_ids.validate_identifier("REQ-FUN.API.legacy", vocabulary)
    assert problems and "does not match any ID grammar" in problems[0]
