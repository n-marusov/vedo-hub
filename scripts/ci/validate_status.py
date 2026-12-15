#!/usr/bin/env python3
"""Проверка обязательных полей и допустимых значений метаданных артефактов.

Источник истины для обязательных полей и перечислений — `_contract.yaml`
каталога; константы ниже используются как fallback, когда контракта нет.
"""

from __future__ import annotations

import sys

from _yaml import yaml

from _common import Report, cli_root, fix_log, rel
from _yamlio import UniqueKeyLoader
from spec_model import collect_artifacts

REQUIRED = {
    "FR": ("id", "title", "status", "class", "priority"),
    "NFR": ("id", "title", "status", "class", "priority"),
    "BR": ("id", "type", "status", "priority"),
}
LIFECYCLE = {"proposed", "approved", "implemented", "verified", "deleted"}
MATURITY = {"as is", "to be"}
PRIORITIES = {
    "FR": {"P0", "P1", "P2"},
    "NFR": {"P0", "P1", "P2"},
    "BR": {"High", "Medium", "Low"},
}
BR_TYPES = {"fact", "action", "integrity", "auth", "derivation"}
ADR_STATUSES = {"ЧЕРНОВИК", "ПРЕДЛОЖЕНО", "ПРИНЯТО", "УСТАРЕЛО", "ЗАМЕНЕНО"}
CONTRACT_DIRS = {
    "FR": "fun-req",
    "NFR": "nonfun-req",
    "BR": "business-rules",
    "ADR": "adr",
}


def load_contract(root, dirname: str) -> dict:
    """Читает `_contract.yaml` каталога; пустой mapping при отсутствии/ошибке."""
    path = root / "specs" / dirname / "_contract.yaml"
    if not path.exists():
        return {}
    try:
        doc = yaml.load(path.read_text(encoding="utf-8"), Loader=UniqueKeyLoader)
    except yaml.YAMLError as exc:
        fix_log(
            "validate_status: контракт не разобран",
            path=rel(path, root),
            error=str(exc).splitlines()[0],
        )
        return {}
    return doc if isinstance(doc, dict) else {}


def build_settings(root) -> dict:
    """Объединяет значения контрактов с fallback-константами."""
    settings: dict[str, dict] = {}
    for kind, dirname in CONTRACT_DIRS.items():
        doc = load_contract(root, dirname)
        enums = doc.get("enums") or {}
        settings[kind] = {
            "required": tuple(doc.get("required_fields") or REQUIRED.get(kind, ())),
            "status": set(
                enums.get("status") or (ADR_STATUSES if kind == "ADR" else LIFECYCLE)
            ),
            "class": set(enums.get("class") or MATURITY),
            "priority": set(enums.get("priority") or PRIORITIES.get(kind, ())),
            "types": set(enums.get("type") or BR_TYPES),
            "source": f"specs/{dirname}/_contract.yaml" if doc else "fallback",
        }
        fix_log("validate_status: settings", type=kind, source=settings[kind]["source"])
    return settings


def check_front_matter(item: dict, root, report: Report, settings: dict):
    path = root / item["path"]
    docs = list(yaml.load_all(path.read_text(encoding="utf-8"), Loader=UniqueKeyLoader))
    doc = docs[0] if docs and isinstance(docs[0], dict) else {}
    rules = settings[item["type"]]
    for key in rules["required"]:
        if key not in doc:
            report.error(item["path"], f"отсутствует обязательное поле {key!r}")
    if doc.get("status") not in rules["status"]:
        report.error(
            item["path"],
            f"status: {doc.get('status')!r} не из {sorted(rules['status'])}",
        )
    if "class" in doc and doc.get("class") not in rules["class"]:
        report.error(
            item["path"], f"class: {doc.get('class')!r} не из {sorted(rules['class'])}"
        )
    if doc.get("priority") not in rules["priority"]:
        report.error(
            item["path"],
            f"priority: {doc.get('priority')!r} не из {sorted(rules['priority'])}",
        )
    if item["type"] == "BR" and doc.get("type") not in rules["types"]:
        report.error(
            item["path"], f"type: {doc.get('type')!r} не из {sorted(rules['types'])}"
        )
    if (
        item["type"] in {"FR", "NFR"}
        and "function" in doc
        and not isinstance(doc["function"], list)
    ):
        report.error(item["path"], "function: ожидается список ID")
    if doc.get("class") == "as is" and doc.get("status") == "proposed":
        report.error(
            item["path"],
            "class 'as is' при status 'proposed' — lifecycle не отражает фактическое поведение",
        )
    if doc.get("class") == "to be" and doc.get("status") in {"implemented", "verified"}:
        report.error(
            item["path"],
            f"class 'to be' при status {doc.get('status')!r} — целевое поведение не может быть реализовано",
        )


def check_feature(item: dict, report: Report):
    if not item.get("priority"):
        report.error(item["path"], "не найден тег приоритета @P0/@P1/@P2")
    if not item.get("maturity"):
        report.error(item["path"], "не найдено поле «Класс: as is|to be»")


def check_adr(item: dict, report: Report, settings: dict):
    allowed = settings["ADR"]["status"]
    if item.get("status") not in allowed:
        report.error(
            item["path"], f"статус {item.get('status')!r} не из {sorted(allowed)}"
        )


def main() -> int:
    root = cli_root()
    report = Report("статусы и обязательные поля")
    artifacts = collect_artifacts(root)
    settings = build_settings(root)
    fix_log("validate_status: start", artifacts=len(artifacts))
    seen: dict[str, str] = {}
    for item in artifacts:
        report.checked += 1
        owner = seen.get(item["id"])
        if owner and owner != item["path"]:
            report.error(
                item["path"], f"идентификатор {item['id']} уже объявлен в {owner}"
            )
        seen[item["id"]] = item["path"]
        if item["type"] == "BR" and item["path"].endswith(".dmn"):
            continue
        if item["type"] in REQUIRED:
            check_front_matter(item, root, report, settings)
        elif item["type"] in {"US", "TC", "UC"}:
            check_feature(item, report)
        elif item["type"] == "ADR":
            check_adr(item, report, settings)
    result = report.finish()
    fix_log(
        "validate_status: done",
        errors=len(report.errors),
        warnings=len(report.warnings),
    )
    return result


if __name__ == "__main__":
    sys.exit(main())
