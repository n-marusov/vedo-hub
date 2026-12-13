#!/usr/bin/env python3
"""Валидация JSON-артефактов и JSON Schema 2020-12 в specs/."""

from __future__ import annotations

import json
import sys

from _common import Report, cli_root, is_text, iter_files, rel

from jsonschema import Draft202012Validator
from jsonschema.exceptions import SchemaError

METASCHEMA = "https://json-schema.org/draft/2020-12/schema"


def main() -> int:
    root = cli_root()
    report = Report("json-артефакты")
    seen_ids: dict[str, str] = {}

    for path in iter_files(root, "specs/**/*.json"):
        file_rel = rel(path, root)
        report.checked += 1
        try:
            document = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            report.error(file_rel, f"JSON: {exc}")
            continue
        if not path.name.endswith(".schema.json"):
            continue
        if not isinstance(document, dict):
            report.error(file_rel, "JSON Schema должен быть объектом")
            continue
        schema_uri = document.get("$schema")
        if not (is_text(schema_uri) and schema_uri.rstrip("#") == METASCHEMA):
            report.error(file_rel, f"$schema должен быть {METASCHEMA}")
        schema_id = document.get("$id")
        if not is_text(schema_id):
            report.error(file_rel, "нет $id")
        else:
            if not schema_id.startswith(("http://", "https://")):
                report.error(file_rel, "$id должен быть абсолютным URI")
            owner = seen_ids.get(schema_id)
            if owner:
                report.error(file_rel, f"$id {schema_id!r} уже использован в {owner}")
            seen_ids[schema_id] = file_rel
        try:
            Draft202012Validator.check_schema(document)
        except SchemaError as exc:
            report.error(file_rel, f"JSON Schema: {exc.message}")

    return report.finish()


if __name__ == "__main__":
    sys.exit(main())
