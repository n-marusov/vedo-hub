#!/usr/bin/env python3
"""Проверка сквозной трассируемости артефактов specs/.

Собирает все объявленные идентификаторы (vision, US/UC/TC, требования, BR,
ADR, доменные события, контракты) и проверяет, что ссылки в traceability.yaml
и в машинно-читаемых артефактах не висят в воздухе.
"""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path

from _common import Report, cli_root, is_placeholder, is_text, iter_files, migration_map_ids, rel
from _yamlio import load_yaml

VISION_IDS = re.compile(r"(?<![A-Za-z0-9])(?:G\d+|P\d+|D\d+|A\d+|VF\d+(?:\.\d+)?)(?![A-Za-z0-9])")
FEATURE_ID = re.compile(r"@((?:US|TC|REQ-FR|REQ-NFR|BR|ADR|UC)-[A-Za-z0-9_.\-]+)")
ARTIFACT_ID = re.compile(
    r"^(?:VF\d+(?:\.\d+)?|G\d+|P\d+|D\d+|A\d+|US-[A-Za-z0-9_.\-]+|UC-[A-Za-z0-9_.\-]+"
    r"|REQ-FR-[A-Za-z0-9_.\-]+|REQ-NFR-[A-Za-z0-9_.\-]+|BR-[A-Za-z0-9_.\-]+"
    r"|ADR-[A-Za-z0-9_.\-]+|TC-[A-Za-z0-9_.\-]+)$"
)
REFERENCE_FIELDS = {
    "source",
    "related",
    "events",
    "functions",
    "goals",
    "problems",
    "businessRules",
    "requirements",
    "tests",
    "traceability",
    "useCase",
    "userStory",
}
RELATION_TYPES = {
    "derives",
    "refines",
    "constrained-by",
    "decided-by",
    "implemented-by",
    "verified-by",
}
LEGACY_TTL = ".ai-factory/traceability/traceability.ttl"
LEGACY_SUBDIRS = ("requirements", "user-stories", "use-cases")


def debug(message: str, **context) -> None:
    """Диагностика исправления: печатается только при DEBUG_FIX=1."""
    if not os.environ.get("DEBUG_FIX"):
        return
    details = " ".join(f"{key}={value}" for key, value in context.items())
    suffix = f" {details}" if details else ""
    print(f"[FIX:traceability] {message}{suffix}", file=sys.stderr)


def collect_strings(node, key=None):
    if isinstance(node, dict):
        for item_key, value in node.items():
            yield from collect_strings(value, item_key)
    elif isinstance(node, list):
        for value in node:
            yield from collect_strings(value, key)
    elif isinstance(node, str) and key in REFERENCE_FIELDS:
        yield node


def legacy_root_arg(argv: list[str]) -> str | None:
    """Путь легаси-корпуса из явного флага; None — легаси-режим не запрошен.

    `--legacy` — алиас «взять TRACEABILITY_ROOT». Сам env var без флага
    легаси-режим не включает: иначе унаследованная переменная окружения (shell,
    CI) молча подменяла бы проверку specs/traceability.yaml заглушкой.
    """
    explicit: str | None = None
    use_env = False
    for index, arg in enumerate(argv):
        if arg == "--legacy-root" and index + 1 < len(argv):
            explicit = argv[index + 1]
        elif arg.startswith("--legacy-root="):
            explicit = arg.split("=", 1)[1]
        elif arg == "--legacy":
            use_env = True
    if explicit is not None:
        return explicit
    if use_env:
        return os.environ.get("TRACEABILITY_ROOT", "")
    return None


def legacy_report(root: Path, legacy_root: str) -> int:
    """Проверка легаси-корпуса до Task 27 (миграция SDD): TTL и три каталога.

    Легаси-корпус ещё не переведён в YAML: достоверный источник — TTL-граф,
    который проверяет `tools/scripts/traceability-validator.sh`. Здесь
    подтверждается только наличие TTL-моста и легаси-каталогов; отчёт и код
    возврата собственные, SDD-проверка от него не зависит.
    """
    print("[INFO] legacy mode: TTL bridge active (real check: tools/scripts/traceability-validator.sh)")
    ttl = root / LEGACY_TTL
    if not ttl.exists():
        print(f"[ERROR] legacy TTL not found: {rel(ttl, root)}", file=sys.stderr)
        return 1
    print(f"[INFO] legacy TTL: {rel(ttl, root)}")
    if not legacy_root.strip():
        print("[WARN] legacy root not provided; pass --legacy-root or set TRACEABILITY_ROOT", file=sys.stderr)
        return 0
    missing = [name for name in LEGACY_SUBDIRS if not (Path(legacy_root) / name).is_dir()]
    if missing:
        print(f"[ERROR] legacy root is missing: {', '.join(missing)}", file=sys.stderr)
        return 1
    print(f"[INFO] legacy corpus: {', '.join(LEGACY_SUBDIRS)}")
    return 0


def specs_report(root: Path) -> int:
    """Отчёт по SDD-реестру: объявления, ссылки и связи specs/traceability.yaml."""
    report = Report("трассируемость")
    universe: set[str] = set()
    bridge = migration_map_ids(root)
    if bridge:
        universe |= bridge
        debug("ID-мост миграции подключён", ids=len(bridge))
    owners: dict[str, str] = {}
    references: list[tuple[str, list[str]]] = []

    def declare(path: str, values):
        for value in values:
            if not is_text(value) or is_placeholder(value):
                continue
            owner = owners.get(value)
            if owner is not None and owner != path:
                report.error(path, f"идентификатор {value!r} уже объявлен в {owner}")
                continue
            owners[value] = path
            universe.add(value)

    debug("проверка запущена", root=root)
    collect_declarations(root, report, declare, references)
    debug("объявления собраны", universe=len(universe), references=len(references))
    check_references(report, references, universe)
    debug("ссылки проверены", universe=len(universe), errors=len(report.errors))
    trace_path = root / "specs/traceability.yaml"
    if not trace_path.exists():
        report.error(rel(trace_path, root), "реестр не найден")
        return report.finish()
    check_registry(root, report, trace_path, universe)
    return report.finish()


def collect_declarations(root: Path, report: Report, declare, references) -> None:
    """Проход 1: объявления; все ID собираются до проверки ссылок.

    Иначе ссылка на артефакт из более позднего каталога (nonfun-req -> BR,
    BR-action.* -> BR-integrity.*) выглядит висячей.
    """
    vision = root / "specs/vision.md"
    if vision.exists():
        declare(rel(vision, root), VISION_IDS.findall(vision.read_text(encoding="utf-8")))

    for pattern in ("specs/user-stories/*.feature", "specs/qa/*.feature"):
        for path in iter_files(root, pattern):
            if path.name.startswith("_"):
                continue
            file_rel = rel(path, root)
            text = path.read_text(encoding="utf-8")
            # Файл .feature объявляет только собственный идентификатор (имя файла);
            # теги @US-/@UC-/@TC-/@REQ-FR-/@REQ-NFR-/@BR-/@ADR- — это ссылки.
            declare(file_rel, [path.stem])
            references.append((file_rel, FEATURE_ID.findall(text)))
    for path in iter_files(root, "specs/use-cases/*.puml"):
        if path.name.startswith("_"):
            continue
        declare(rel(path, root), [path.stem])
    for path in iter_files(root, "specs/adr/*.md"):
        if path.name.startswith("_") or path.name == "README.md":
            continue
        declare(rel(path, root), [path.stem])

    for pattern in (
        "specs/fun-req/*.yaml",
        "specs/nonfun-req/*.yaml",
        "specs/business-rules/*.yaml",
    ):
        for path in iter_files(root, pattern):
            if path.name.startswith("_"):
                continue
            docs = load_yaml(path, root, report)
            if not docs:
                continue
            for doc in docs:
                if not isinstance(doc, dict):
                    continue
                file_rel = rel(path, root)
                declare(file_rel, [path.stem, doc.get("id")])
                references.append((file_rel, list(collect_strings(doc))))

    events_path = root / "specs/domain/domain-events.yaml"
    if events_path.exists():
        docs = load_yaml(events_path, root, report)
        for doc in docs or []:
            if isinstance(doc, dict):
                declare(rel(events_path, root), [
                    event.get("name") for event in doc.get("events") or [] if isinstance(event, dict)
                ])

    index_path = root / "specs/contracts/INDEX.yaml"
    if index_path.exists():
        docs = load_yaml(index_path, root, report)
        for doc in docs or []:
            if isinstance(doc, list):
                declare(rel(index_path, root), [
                    entry.get("id") for entry in doc if isinstance(entry, dict)
                ])


def check_references(report: Report, references, universe: set[str]) -> None:
    """Проход 2: ссылки в машинно-читаемых артефактах и тегах Gherkin."""
    for file_rel, values in references:
        for value in values:
            if not is_text(value) or is_placeholder(value):
                continue
            if ARTIFACT_ID.match(value) and value not in universe:
                report.error(file_rel, f"ссылка на неизвестный идентификатор {value!r}")


def check_registry(root: Path, report: Report, trace_path: Path, universe: set[str]) -> None:
    """Связи реестра: тип, объявленность концов и наличие файлов-путей."""
    trace_rel = rel(trace_path, root)
    docs = load_yaml(trace_path, root, report)
    if not docs or not isinstance(docs[0], dict):
        return

    seen: set[tuple[str, str, str]] = set()
    relations = docs[0].get("relations") or []
    if not isinstance(relations, list):
        report.error(trace_rel, "relations: ожидается список")
        relations = []
    for index, relation in enumerate(relations):
        label = f"relations[{index}]"
        if not isinstance(relation, dict):
            report.error(trace_rel, f"{label}: ожидается mapping")
            continue
        report.checked += 1
        relation_type = relation.get("type")
        if relation_type not in RELATION_TYPES:
            report.error(trace_rel, f"{label}.type: недопустимый тип {relation_type!r}")
        endpoints = []
        for side in ("from", "to"):
            node = relation.get(side)
            if not isinstance(node, dict):
                report.error(trace_rel, f"{label}.{side}: ожидается mapping")
                continue
            node_id = node.get("id")
            node_path = node.get("path")
            endpoints.append(node_id if is_text(node_id) else "")
            if is_text(node_id) and not is_placeholder(node_id) and node_id not in universe:
                report.error(trace_rel, f"{label}.{side}.id: идентификатор {node_id!r} не объявлен ни в одном артефакте")
            if is_text(node_path) and not is_placeholder(node_path) and not (root / node_path).exists():
                report.error(trace_rel, f"{label}.{side}.path: файл не найден — {node_path}")
        if len(endpoints) == 2:
            key = (str(relation_type), endpoints[0], endpoints[1])
            if not any(is_placeholder(part) for part in key):
                if key in seen:
                    report.error(trace_rel, f"{label}: повторяющаяся связь {key}")
                seen.add(key)


def main() -> int:
    """SDD-реестр проверяется всегда; легаси-корпус — дополнительно, не вместо."""
    argv = sys.argv[1:]
    legacy_root = legacy_root_arg(argv)
    if legacy_root is None and os.environ.get("TRACEABILITY_ROOT"):
        print(
            "[WARN] TRACEABILITY_ROOT is ignored without --legacy/--legacy-root: "
            "the SDD traceability check always runs",
            file=sys.stderr,
        )
    root = cli_root(argv)
    exit_code = specs_report(root)
    if legacy_root is None:
        return exit_code
    return max(exit_code, legacy_report(root, legacy_root))


if __name__ == "__main__":
    sys.exit(main())
