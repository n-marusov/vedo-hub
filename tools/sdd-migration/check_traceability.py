#!/usr/bin/env python3
"""Validate traceability relations and P0 coverage.

Checks:
    - every relation endpoint is a declared artifact and its path exists;
    - no duplicate (type, from, to) relations;
    - every P0 requirement has a test annotation or a `TBD-cov*` waiver.

Usage:
    python3 tools/sdd-migration/check_traceability.py
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SPECS = ROOT / "specs"
TRACEABILITY = SPECS / "traceability.yaml"
COVERAGE = HERE / "test-coverage.json"

RELATION_TYPES = {
    "derives",
    "refines",
    "constrained-by",
    "decided-by",
    "implemented-by",
    "verified-by",
}
WAIVER_PREFIX = "TBD-cov"


def declared_ids() -> set[str]:
    ids: set[str] = set()
    for pattern, getter in (
        ("fun-req/REQ-FR-*.yaml", lambda d: d.get("id")),
        ("nonfun-req/REQ-NFR-*.yaml", lambda d: d.get("id")),
        ("business-rules/BR-*.yaml", lambda d: d.get("id")),
    ):
        for path in SPECS.glob(pattern):
            document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
            value = getter(document)
            if value:
                ids.add(value)
    for pattern in (
        "user-stories/US-*.feature",
        "use-cases/UC-*.puml",
        "adr/ADR-*.md",
        "qa/TC-*.feature",
    ):
        for path in SPECS.glob(pattern):
            ids.add(path.stem)
    vision = SPECS / "vision.md"
    if vision.exists():
        import re

        text = vision.read_text(encoding="utf-8")
        ids.update(
            re.findall(r"(?<![A-Za-z0-9])(?:VF\d+(?:\.\d+)?|G\d+|P\d+|D\d+|A\d+)", text)
        )
    return ids


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--traceability", default=str(TRACEABILITY))
    args = parser.parse_args(argv)

    problems: list[str] = []
    path = Path(args.traceability)
    if not path.exists():
        print(f"ERROR [config] traceability not found: {path}", file=sys.stderr)
        return 2
    document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    known = declared_ids()
    seen: set[tuple[str, str, str]] = set()

    for index, relation in enumerate(document.get("relations") or []):
        kind = relation.get("type")
        if kind not in RELATION_TYPES:
            problems.append(f"relations[{index}]: invalid type {kind!r}")
        endpoints = []
        for side in ("from", "to"):
            node = relation.get(side) or {}
            node_id = node.get("id")
            node_path = node.get("path")
            endpoints.append(node_id)
            if node_id not in known:
                problems.append(f"relations[{index}].{side}: unknown id {node_id!r}")
            if not node_path or not (ROOT / node_path).exists():
                problems.append(
                    f"relations[{index}].{side}: missing path {node_path!r}"
                )
        if len(endpoints) == 2:
            key = (str(kind), endpoints[0], endpoints[1])
            if key in seen:
                problems.append(f"relations[{index}]: duplicate relation {key}")
            seen.add(key)

    coverage = (
        json.loads(COVERAGE.read_text(encoding="utf-8"))["coverage"]
        if COVERAGE.exists()
        else {}
    )
    uncovered: list[str] = []
    for pattern in ("fun-req/REQ-FR-*.yaml", "nonfun-req/REQ-NFR-*.yaml"):
        for req_path in sorted(SPECS.glob(pattern)):
            requirement = yaml.safe_load(req_path.read_text(encoding="utf-8")) or {}
            if requirement.get("priority") != "P0":
                continue
            if coverage.get(requirement.get("id")):
                continue
            if any(
                str(tbd).startswith(WAIVER_PREFIX)
                for tbd in requirement.get("tbd") or []
            ):
                continue
            uncovered.append(requirement.get("id"))

    for req_id in uncovered:
        problems.append(f"P0 requirement without test or waiver: {req_id}")
    for problem in problems:
        print(f"[ERROR] {problem}", file=sys.stderr)
    print(
        json.dumps(
            {
                "relations": len(document.get("relations") or []),
                "declared_ids": len(known),
                "uncovered_p0": len(uncovered),
                "problems": len(problems),
            },
            ensure_ascii=False,
        )
    )
    return 0 if not problems else 1


if __name__ == "__main__":
    raise SystemExit(main())
