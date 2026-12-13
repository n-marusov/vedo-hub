#!/usr/bin/env python3
"""Валидация реестра контрактов specs/contracts/INDEX.yaml.

Проверяет схему записей, SemVer, уникальность id, существование спецификаций
и согласованность реестра с каталогами rest/events/schemas/grpc.
"""

from __future__ import annotations

import re
import sys

from _common import (
    Report,
    cli_root,
    is_placeholder,
    is_text,
    rel,
    require_enum,
    require_keys,
    require_text,
)
from _yamlio import load_yaml
from spec_model import contract_path_base

SEMVER = re.compile(
    r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)"
    r"(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$"
)
FORMATS = {
    "proto",
    "openapi-3.1",
    "asyncapi-3.0",
    "json-schema-2020-12",
    "custom-yaml",
}
STATUSES = {"implemented", "planned"}
SPEC_DIRS = {
    "rest": ("openapi-3.1", re.compile(r".+\.openapi\.yaml$")),
    "events": ("asyncapi-3.0", re.compile(r".+\.asyncapi\.yaml$")),
    "schemas": ("json-schema-2020-12", re.compile(r".+\.schema\.json$")),
    "grpc": ("proto", re.compile(r".+\.proto$")),
}
REQUIRED = ("id", "name", "type", "format", "version", "from", "to", "status", "source_paths", "traceability")


def main() -> int:
    root = cli_root()
    report = Report("реестр контрактов")
    base = contract_path_base(root)
    index_path = root / "specs/contracts/INDEX.yaml"
    file_rel = rel(index_path, root)

    if not index_path.exists():
        report.error(file_rel, "реестр не найден")
        return report.finish()

    docs = load_yaml(index_path, root, report)
    if docs is None:
        return report.finish()
    if len(docs) != 1 or not isinstance(docs[0], list):
        report.error(file_rel, "ожидается один YAML-документ со списком контрактов")
        return report.finish()

    entries = docs[0]
    if not entries:
        report.error(file_rel, "реестр пуст")
        return report.finish()

    ids: set[str] = set()
    registered: dict[str, str] = {}
    for index, entry in enumerate(entries):
        label = f"[{index}]"
        report.checked += 1
        if not isinstance(entry, dict):
            report.error(file_rel, f"{label}: ожидается mapping")
            continue
        require_keys(entry, REQUIRED, file_rel, report, label)
        contract_id = entry.get("id")
        require_text(contract_id, file_rel, report, f"{label}.id")
        if is_text(contract_id):
            if contract_id in ids:
                report.error(file_rel, f"{label}.id: повторяющийся контракт {contract_id!r}")
            ids.add(contract_id)
        for key in ("name", "type", "from", "to"):
            require_text(entry.get(key), file_rel, report, f"{label}.{key}")
        require_enum(entry.get("format"), FORMATS, file_rel, report, f"{label}.format")
        require_enum(entry.get("status"), STATUSES, file_rel, report, f"{label}.status")

        version = entry.get("version")
        if version is not None:
            if not (is_text(version) and SEMVER.match(version)):
                report.error(file_rel, f"{label}.version: ожидается SemVer или null, получено {version!r}")
        elif entry.get("status") == "implemented":
            report.error(file_rel, f"{label}.version: у implemented-контракта версия обязательна")

        for key in ("source_paths", "traceability"):
            value = entry.get(key)
            if not isinstance(value, list):
                report.error(file_rel, f"{label}.{key}: ожидается список")
        if isinstance(entry.get("traceability"), list) and not entry["traceability"]:
            report.error(file_rel, f"{label}.traceability: список связей пуст")

        spec_path = entry.get("spec_path")
        if spec_path is None:
            continue
        if not is_text(spec_path):
            report.error(file_rel, f"{label}.spec_path: ожидается строка или null")
            continue
        if is_placeholder(spec_path):
            continue
        full = base / spec_path
        if not full.exists():
            report.error(file_rel, f"{label}.spec_path: файл не найден — {spec_path}")
            continue
        registered[rel(full, root)] = entry.get("format")
        suffix = spec_path.rsplit("/", 1)[-1]
        for directory, (fmt, pattern) in SPEC_DIRS.items():
            if f"/{directory}/" in f"/{spec_path}":
                if not pattern.match(suffix):
                    report.error(file_rel, f"{label}.spec_path: имя не соответствует шаблону {directory}/<name>{pattern.pattern[2:]}")
                if entry.get("format") != fmt:
                    report.error(file_rel, f"{label}.format: для {directory}/ ожидается {fmt}")

    for directory, (fmt, pattern) in SPEC_DIRS.items():
        for path in sorted((root / "specs/contracts" / directory).glob("*")):
            if not path.is_file() or path.name in {"README.md"} or path.name.startswith("_template"):
                continue
            if not pattern.match(path.name):
                report.error(rel(path, root), f"имя не соответствует шаблону контрактов {directory}/")
                continue
            path_rel = rel(path, root)
            if path_rel not in registered:
                report.error(path_rel, "спецификация не зарегистрирована в INDEX.yaml")

    return report.finish()


if __name__ == "__main__":
    sys.exit(main())
