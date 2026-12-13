#!/usr/bin/env python3
"""Валидация DMN 1.3-моделей бизнес-правил: XML, решения, таблицы, уникальность id."""

from __future__ import annotations

import sys
import xml.etree.ElementTree as ET

from _common import Report, cli_root, iter_files, rel

HIT_POLICIES = {
    "UNIQUE",
    "FIRST",
    "PRIORITY",
    "ANY",
    "COLLECT",
    "RULE ORDER",
    "OUTPUT ORDER",
}


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def namespace(tag: str) -> str:
    return tag[1:].split("}", 1)[0] if tag.startswith("{") else ""


def main() -> int:
    root = cli_root()
    report = Report("dmn-модели")

    for path in iter_files(root, "specs/**/*.dmn"):
        file_rel = rel(path, root)
        report.checked += 1
        try:
            tree = ET.parse(path)
        except ET.ParseError as exc:
            report.error(file_rel, f"XML: {exc}")
            continue
        element = tree.getroot()
        if local_name(element.tag) != "definitions":
            report.error(file_rel, "корневой элемент должен быть definitions")
            continue
        if "DMN" not in namespace(element.tag):
            report.error(file_rel, "пространство имён корня не DMN")

        ids: dict[str, int] = {}
        for node in element.iter():
            node_id = node.get("id")
            if not node_id:
                if local_name(node.tag) in {"decision", "decisionTable", "input", "output", "rule"}:
                    report.error(file_rel, f"элемент {local_name(node.tag)} без id")
                continue
            if node_id in ids:
                report.error(file_rel, f"повторяющийся id {node_id!r}")
            ids[node_id] = ids.get(node_id, 0) + 1

        decisions = [node for node in element.iter() if local_name(node.tag) == "decision"]
        if not decisions:
            report.error(file_rel, "нет ни одного decision")
        for decision in decisions:
            name = decision.get("name")
            if not name or not name.strip():
                report.error(file_rel, f"decision {decision.get('id')!r}: пустое имя")
            tables = [node for node in decision.iter() if local_name(node.tag) == "decisionTable"]
            if not tables:
                report.error(file_rel, f"decision {decision.get('id')!r}: нет decisionTable")
                continue
            for table in tables:
                policy = table.get("hitPolicy")
                if policy and policy not in HIT_POLICIES:
                    report.error(file_rel, f"decisionTable {table.get('id')!r}: hitPolicy {policy!r}")
                for child_name, minimum in (("input", 1), ("output", 1), ("rule", 1)):
                    count = sum(1 for node in table if local_name(node.tag) == child_name)
                    if count < minimum:
                        report.error(file_rel, f"decisionTable {table.get('id')!r}: нет {child_name}")

    return report.finish()


if __name__ == "__main__":
    sys.exit(main())
