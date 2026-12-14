#!/usr/bin/env python3
"""Find P0 requirements without a test or an explicit coverage waiver.

Reads ``tools/sdd-migration/test-coverage.json`` (produced by
``build_traceability.py`` from `Validates:` annotations) and the requirement
YAMLs. A P0 requirement is covered when at least one test annotation maps to it,
or waived when its ``tbd`` list contains a ``TBD-cov*`` entry.

Usage:
    python3 tools/sdd-migration/find-uncovered-p0.py [--waive] [--json]
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

import yaml

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SPECS = ROOT / "specs"
COVERAGE = HERE / "test-coverage.json"
OPEN_QUESTIONS = SPECS / "open-questions.md"

WAIVER_PREFIX = "TBD-cov"


def waiver_id(area: str) -> str:
    token = re.sub(r"[^a-z]", "", area.lower()) or "general"
    return f"{WAIVER_PREFIX}{token}1"


def load_requirements() -> list[tuple[Path, dict[str, Any]]]:
    rows: list[tuple[Path, dict[str, Any]]] = []
    for pattern in ("fun-req/REQ-FR-*.yaml", "nonfun-req/REQ-NFR-*.yaml"):
        for path in sorted(SPECS.glob(pattern)):
            document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
            rows.append((path, document))
    return rows


def uncovered() -> list[tuple[Path, dict[str, Any]]]:
    coverage = (
        json.loads(COVERAGE.read_text(encoding="utf-8"))["coverage"]
        if COVERAGE.exists()
        else {}
    )
    result: list[tuple[Path, dict[str, Any]]] = []
    for path, document in load_requirements():
        if document.get("priority") != "P0":
            continue
        if coverage.get(document["id"]):
            continue
        if any(str(tbd).startswith(WAIVER_PREFIX) for tbd in document.get("tbd") or []):
            continue
        result.append((path, document))
    return result


def register_waivers(items: list[tuple[Path, dict[str, Any]]]) -> dict[str, int]:
    added: dict[str, int] = {}
    for path, document in items:
        area = document.get("area") or (
            document["id"].split("-", 2)[2].split(".")[0]
            if document["id"].startswith("REQ-NFR-")
            else "general"
        )
        waiver = waiver_id(area)
        document.setdefault("tbd", [])
        if waiver not in document["tbd"]:
            document["tbd"].append(waiver)
            path.write_text(
                yaml.safe_dump(
                    document, allow_unicode=True, sort_keys=False, width=1000
                ),
                encoding="utf-8",
            )
            added[waiver] = added.get(waiver, 0) + 1
    return added


def ensure_open_questions(waivers: dict[str, int]) -> None:
    if not waivers or not OPEN_QUESTIONS.exists():
        return
    text = OPEN_QUESTIONS.read_text(encoding="utf-8")
    rows = []
    for waiver in sorted(waivers):
        if f"`{waiver}`" in text:
            continue
        rows.append(
            f"| `{waiver}` | Покрытие P0-требований тестами в области не подтверждено: добавить `Validates:`-аннотации или закрыть разрыв. | [qa/gates.yaml](qa/gates.yaml) | P0 требования области | qa-lead | `open` |"
        )
    if not rows:
        return
    anchor = "\nПравила:\n"
    text = text.replace(anchor, "\n".join(rows) + "\n" + anchor, 1)
    OPEN_QUESTIONS.write_text(text, encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--waive", action="store_true", help="Append TBD coverage waivers."
    )
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    items = uncovered()
    added: dict[str, int] = {}
    if args.waive and items:
        added = register_waivers(items)
        ensure_open_questions(added)
        items = uncovered()

    report = {
        "uncovered": [
            {
                "id": document["id"],
                "path": path.relative_to(ROOT).as_posix(),
                "priority": document.get("priority"),
            }
            for path, document in items
        ],
        "waivers_added": added,
    }
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(f"P0 uncovered: {len(report['uncovered'])}")
        for item in report["uncovered"][:20]:
            print(f"  - {item['id']} ({item['path']})")
        if added:
            print(f"waivers added: {added}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
