#!/usr/bin/env python3
"""Проверка ссылок на идентификаторы в авторских разделах specs/.

Структурные ссылки (YAML source/related, Gherkin-теги, traceability.yaml)
проверяет validate_traceability.py. Этот валидатор закрывает прозу, которую
он не читает: шапки US/TC, раздел «Требование-источник» ADR, глоссарий и
реестр открытых вопросов.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from _common import Report, cli_root, fix_log, rel
from spec_model import external_adr_ids, find_ids, known_ids

SCAN_PATTERNS = (
    "specs/user-stories/*.feature",
    "specs/qa/*.feature",
    "specs/adr/*.md",
    "specs/fun-req/*.yaml",
    "specs/nonfun-req/*.yaml",
    "specs/business-rules/*.yaml",
    "specs/glossary.md",
    "specs/open-questions.md",
)
PLACEHOLDERS = {
    "UC-TBD",
    "ADR-ID",
    "UC-ID",
    "US-remote",
    "US-local",
    "US-local.tray",
    "BR-REM",
}
LEGACY_TC = re.compile(r"TC-\d{3}$")
LEGACY_PLACEHOLDER = re.compile(r"TC-\dNN$")
PRIORITY_CONTEXT = re.compile(r"@P[0-2]\b|\bПриоритет\b|\bpriority\b|P[0-2]\s*\(")


def is_allowed(value: str, line: str, path_rel: str, universe: set[str], external: set[str]) -> bool:
    if value in universe or value in external or value in PLACEHOLDERS:
        return True
    if value == "P0" or (value in {"P1", "P2"} and PRIORITY_CONTEXT.search(line)):
        return True
    if value.startswith("TBD-") and any(known.startswith(value) for known in universe):
        return True
    if value.startswith("UC-") and "UC не создан" in line:
        return True
    if LEGACY_TC.match(value) and path_rel.startswith("specs/qa/"):
        return True
    if LEGACY_PLACEHOLDER.match(value):
        return True
    if value.startswith("ADR-LEVEL") or value.startswith("ADR-<"):
        return True
    return False


def scan_file(path: Path, root: Path, report: Report, universe: set[str], external: set[str]):
    path_rel = rel(path, root)
    in_fence = False
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if line.strip().startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence or "❌" in line:
            continue
        for value in find_ids(line):
            if not is_allowed(value, line, path_rel, universe, external):
                report.error(path_rel, f"строка {number}: ссылка на неизвестный идентификатор {value!r}")
    report.checked += 1


def migration_map_ids(root: Path) -> set[str]:
    """ID-мост миграции SDD: легаси- и целевые ID из реестра миграции.

    Пока корпус переезжает по фазам (ADR → US/UC → REQ), ADR ссылаются на
    идентификаторы, которые появятся в следующих фазах. Реестр миграции —
    единственный разрешённый источник таких «будущих» ID. После завершения
    миграции (Task 31) мост отключается вместе с реестром.
    """
    path = root / "tools/sdd-migration/migration-map.yaml"
    if not path.exists():
        return set()
    text = path.read_text(encoding="utf-8")
    ids: set[str] = set()
    for key in ("legacy_ids", "target_ids"):
        for block in re.findall(rf"{key}:\s*\n((?:\s*-\s*[^\n]+\n)+)", text):
            ids.update(re.findall(r"-\s*([A-Za-z0-9][A-Za-z0-9._-]*)", block))
    return ids


def main() -> int:
    root = cli_root()
    report = Report("ссылки в авторском тексте")
    universe = known_ids(root)
    bridge = migration_map_ids(root)
    if bridge:
        universe |= bridge
        fix_log("validate_references: migration bridge", ids=len(bridge))
    external = external_adr_ids(root)
    fix_log("validate_references: start", ids=len(universe), external_adr=len(external))
    seen: set[Path] = set()
    for pattern in SCAN_PATTERNS:
        for path in sorted(root.glob(pattern)):
            if path in seen or not path.is_file():
                continue
            seen.add(path)
            if path.name.startswith("_") or path.name == "README.md":
                continue
            scan_file(path, root, report, universe, external)
    result = report.finish()
    fix_log("validate_references: done", files=report.checked, errors=len(report.errors))
    return result


if __name__ == "__main__":
    sys.exit(main())
