"""Паритет Python-генератора и закоммиченного индекса с `schemas/index.schema.json`.

Схема — единый контракт читателя (Rust) и продюсеров (Rust/Python). Негативные
контроли доказывают, что проверка не тавтологична: удалённое обязательное поле,
`null` в non-nullable поле и недопустимые `lines` обязаны отклоняться.
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

import pytest

CI_DIR = Path(__file__).resolve().parents[1]
ROOT = CI_DIR.parents[1]
FIXTURE = CI_DIR / "tests" / "fixtures" / "spec-corpus"
SCHEMA_PATH = CI_DIR / "schemas" / "index.schema.json"

sys.path.insert(0, str(CI_DIR))

import build_index  # noqa: E402


def jsonschema_module():
    return pytest.importorskip("jsonschema")


def schema() -> dict:
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def def_name(document: dict, name: str) -> str | None:
    """`$defs`-имя для файла индекса по `x-index-files` (поддерживает `*`)."""
    for entry in document["x-index-files"]:
        pattern = entry["file"]
        if "*" in pattern:
            prefix, suffix = pattern.split("*", 1)
            if name.startswith(prefix) and name.endswith(suffix):
                return entry["schema"]
        elif name == pattern:
            return entry["schema"]
    return None


def validate_files(files: dict[str, str]) -> None:
    jsonschema = jsonschema_module()
    document = schema()
    jsonschema.Draft202012Validator.check_schema(document)
    for name, content in files.items():
        target = def_name(document, name)
        assert target is not None, f"{name}: нет схемы в x-index-files"
        if name == "meta.json":
            records = [json.loads(content)]
        elif name.endswith(".jsonl"):
            records = [json.loads(line) for line in content.splitlines() if line.strip()]
        else:
            continue
        validator = jsonschema.Draft202012Validator(document["$defs"][target])
        for index, record in enumerate(records, 1):
            errors = sorted(validator.iter_errors(record), key=lambda item: list(item.path))
            assert not errors, f"{name}:{index}: {errors[0].message}"


def first_record(files: dict[str, str], name: str) -> dict:
    for line in files[name].splitlines():
        if line.strip():
            return json.loads(line)
    raise AssertionError(f"{name}: пусто")


def validator_for(def_name_: str):
    jsonschema = jsonschema_module()
    return jsonschema.Draft202012Validator(schema()["$defs"][def_name_])


def test_schema_is_valid() -> None:
    jsonschema_module().Draft202012Validator.check_schema(schema())


def test_generated_index_satisfies_schema() -> None:
    validate_files(build_index.build(FIXTURE))


def test_repo_index_satisfies_schema() -> None:
    index_dir = ROOT / "specs" / "index"
    files = {
        path.relative_to(index_dir).as_posix(): path.read_text(encoding="utf-8")
        for path in sorted(index_dir.rglob("*"))
        if path.is_file() and (path.name == "meta.json" or path.suffix == ".jsonl")
    }
    assert files, "specs/index пуст"
    validate_files(files)


def test_missing_field_fails_validation() -> None:
    record = first_record(build_index.build(FIXTURE), "catalog.jsonl")
    record.pop("type")
    assert list(validator_for("CatalogRecord").iter_errors(record))


def test_null_value_fails_validation() -> None:
    record = first_record(build_index.build(FIXTURE), "catalog.jsonl")
    record["type"] = None
    assert list(validator_for("CatalogRecord").iter_errors(record))


def test_invalid_lines_fail_validation() -> None:
    record = first_record(build_index.build(FIXTURE), "fragments.jsonl")
    record["lines"] = [0, 0]
    assert list(validator_for("FragmentRecord").iter_errors(record))


def corpus_copy(tmp_path: Path) -> Path:
    root = tmp_path / "corpus"
    shutil.copytree(FIXTURE, root)
    return root


def numeric_facet_fails_generation(tmp_path: Path, field: str, old: str, new: str, capsys) -> None:
    root = corpus_copy(tmp_path)
    path = root / "specs" / "fun-req" / "REQ-FR-orders.create.submit.yaml"
    text = path.read_text(encoding="utf-8").replace(old, new, 1)
    path.write_text(text, encoding="utf-8", newline="\n")

    code = build_index.main(["--root", str(root)])
    stderr = capsys.readouterr().err
    assert code == 1, f"генерация должна падать, а не выпускать нечитаемый индекс: {stderr}"
    assert "INVALID_CONTENT" in stderr, stderr
    assert field in stderr, stderr
    assert "REQ-FR-orders.create.submit.yaml" in stderr, stderr


def test_numeric_priority_fails_generation(tmp_path: Path, capsys) -> None:
    numeric_facet_fails_generation(tmp_path, "priority", "priority: P0", "priority: 1", capsys)


def test_numeric_domain_fails_generation(tmp_path: Path, capsys) -> None:
    numeric_facet_fails_generation(tmp_path, "domain", "domain: orders", "domain: 42", capsys)


def test_numeric_status_fails_generation(tmp_path: Path, capsys) -> None:
    numeric_facet_fails_generation(tmp_path, "status", "status: approved", "status: 1", capsys)


def test_numeric_class_fails_generation(tmp_path: Path, capsys) -> None:
    numeric_facet_fails_generation(tmp_path, "class", 'class: "to be"', "class: 1", capsys)


def test_numeric_contract_status_fails_generation(tmp_path: Path, capsys) -> None:
    root = corpus_copy(tmp_path)
    path = root / "specs" / "contracts" / "INDEX.yaml"
    text = path.read_text(encoding="utf-8").replace("status: implemented", "status: 1", 1)
    path.write_text(text, encoding="utf-8", newline="\n")

    code = build_index.main(["--root", str(root)])
    stderr = capsys.readouterr().err
    assert code == 1, f"генерация должна падать: {stderr}"
    assert "INVALID_CONTENT" in stderr, stderr
    assert "status" in stderr, stderr
    assert "INDEX.yaml" in stderr, stderr


def test_fragment_has_terms_total_and_cap() -> None:
    record = first_record(build_index.build(FIXTURE), "fragments.jsonl")
    assert isinstance(record.get("terms_total"), int), record
    assert isinstance(record.get("terms_capped"), bool), record
    assert record["terms_total"] >= len(record["terms"]) or record["terms_capped"]
    assert not list(validator_for("FragmentRecord").iter_errors(record))

    missing = dict(record)
    missing.pop("terms_total")
    missing.pop("terms_capped")
    assert list(validator_for("FragmentRecord").iter_errors(missing))
