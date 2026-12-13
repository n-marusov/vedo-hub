#!/usr/bin/env python3
"""Валидация Gherkin-артефактов (US/TC): синтаксис, сценарии, якорные теги."""

from __future__ import annotations

import re
import sys

from _common import Report, cli_root, iter_files, rel

try:
    from gherkin.errors import CompositeParserException
    from gherkin.parser import Parser
except ImportError as exc:  # pragma: no cover - защита от неполной установки
    print(f"FAIL gherkin: не установлен gherkin-official ({exc})", file=sys.stderr)
    sys.exit(2)

try:
    from gherkin.token_scanner import TokenScanner
except ImportError:  # pragma: no cover - в части версий сканер встроен в Parser
    TokenScanner = None


def parse_document(text: str):
    parser = Parser()
    try:
        return parser.parse(text)
    except TypeError:
        if TokenScanner is None:
            raise
        return parser.parse(TokenScanner(text))

LANGUAGE = re.compile(r"^#\s*language:\s*([A-Za-z-]+)\s*$", re.MULTILINE)
DIRECTORY_PREFIX = {"user-stories": "US-", "qa": "TC-"}
PRIORITY_TAGS = {"@P0", "@P1", "@P2"}
REQUIREMENT_TAGS = ("@REQ-FR-", "@REQ-NFR-", "@BR-")


def collect_tags(node) -> list[str]:
    tags: list[str] = []
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "tags" and isinstance(value, list):
                tags.extend(tag.get("name", "") for tag in value if isinstance(tag, dict))
            else:
                tags.extend(collect_tags(value))
    elif isinstance(node, list):
        for value in node:
            tags.extend(collect_tags(value))
    return [tag for tag in tags if tag]


def parse_error(exc) -> str:
    errors = getattr(exc, "errors", None)
    if errors:
        return "; ".join(getattr(item, "message", str(item)) for item in errors[:3])
    return str(exc)


def main() -> int:
    root = cli_root()
    report = Report("gherkin-артефакты")

    for path in iter_files(root, "specs/**/*.feature"):
        file_rel = rel(path, root)
        text = path.read_text(encoding="utf-8")
        report.checked += 1

        if not LANGUAGE.search(text):
            report.error(file_rel, "нет заголовка '# language: <dialect>'")
            continue
        try:
            document = parse_document(text)
        except CompositeParserException as exc:
            report.error(file_rel, parse_error(exc))
            continue
        except Exception as exc:  # noqa: BLE001 - парсер сообщает о разных классах ошибок
            report.error(file_rel, f"разбор не удался: {exc}")
            continue

        feature = document.get("feature") or {}
        if not feature:
            report.error(file_rel, "нет Feature")
            continue
        if not (feature.get("name") or "").strip():
            report.error(file_rel, "пустое имя Feature")

        scenarios = []
        for child in feature.get("children") or []:
            scenario = child.get("scenario") if isinstance(child, dict) else None
            if scenario:
                scenarios.append(scenario)
            rule = child.get("rule") if isinstance(child, dict) else None
            if isinstance(rule, dict):
                for nested in rule.get("children") or []:
                    nested_scenario = nested.get("scenario") if isinstance(nested, dict) else None
                    if nested_scenario:
                        scenarios.append(nested_scenario)
        if not scenarios:
            report.error(file_rel, "нет ни одного сценария")
            continue
        names = [scenario.get("name", "") for scenario in scenarios]
        duplicates = {name for name in names if names.count(name) > 1}
        for name in sorted(duplicates):
            report.error(file_rel, f"повторяющееся имя сценария {name!r}")

        if path.name.startswith("_template"):
            continue
        prefix = DIRECTORY_PREFIX.get(path.parent.name)
        tags = collect_tags(feature)
        if prefix and f"@{path.stem}" not in tags:
            report.error(file_rel, f"нет тега @{path.stem} (якорь файла)")
        if not PRIORITY_TAGS.intersection(tags):
            report.error(file_rel, "нет тега приоритета @P0/@P1/@P2")
        if path.parent.name == "qa":
            if not any(tag.startswith("@US-") for tag in tags):
                report.error(file_rel, "TC без US-якоря")
            if not any(tag.startswith(REQUIREMENT_TAGS) for tag in tags):
                report.error(file_rel, "TC без ссылки на требование (@REQ-FR-/@REQ-NFR-/@BR-)")

    return report.finish()


if __name__ == "__main__":
    sys.exit(main())
