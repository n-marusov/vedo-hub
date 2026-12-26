#!/usr/bin/env python3
"""Validate traceability relations, P0 coverage, and US↔UC coverage.

Checks:
    - every relation endpoint is a declared artifact and its path exists;
    - no duplicate (type, from, to) relations;
    - every P0 requirement has a test annotation or a `TBD-cov*` waiver;
    - every user story has at least one `refines` edge to a use case, or a
      documented waiver in ``traceability-waivers.yaml``;
    - every use case has at least one incoming `refines` edge from a user story,
      or a documented waiver in ``traceability-waivers.yaml``.

The validator prints missing US↔UC entries and the waiver list. It exits
non-zero when any gap is unwaived or another problem is found.

Usage:
    python3 tools/sdd-migration/check_traceability.py
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import yaml

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SPECS = ROOT / "specs"
TRACEABILITY = SPECS / "traceability.yaml"
COVERAGE = HERE / "test-coverage.json"
WAIVERS = HERE / "traceability-waivers.yaml"

RELATION_TYPES = {
    "derives",
    "refines",
    "constrained-by",
    "decided-by",
    "implemented-by",
    "verified-by",
}
WAIVER_PREFIX = "TBD-cov"
US_UC_WAIVER_KINDS = {"US": "us", "UC": "uc"}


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


def us_uc_coverage(document: dict[str, Any]) -> dict[str, Any]:
    """Collect declared US/UC files and US→UC `refines` edges."""
    us_ids = {
        path.stem for path in sorted((SPECS / "user-stories").glob("US-*.feature"))
    }
    uc_ids = {path.stem for path in sorted((SPECS / "use-cases").glob("UC-*.puml"))}
    us_to_uc: dict[str, set[str]] = {us_id: set() for us_id in us_ids}
    uc_from_us: dict[str, set[str]] = {uc_id: set() for uc_id in uc_ids}
    edges = 0
    for relation in document.get("relations") or []:
        if relation.get("type") != "refines":
            continue
        source = (relation.get("from") or {}).get("id")
        target = (relation.get("to") or {}).get("id")
        if source in us_to_uc and target in uc_from_us:
            if target not in us_to_uc[source]:
                edges += 1
            us_to_uc[source].add(target)
            uc_from_us[target].add(source)
    return {
        "us_ids": us_ids,
        "uc_ids": uc_ids,
        "us_to_uc": us_to_uc,
        "uc_from_us": uc_from_us,
        "edges": edges,
    }


def load_waivers(path: Path) -> tuple[dict[str, dict[str, str]], list[str]]:
    """Load documented US↔UC waivers keyed by artifact ID."""
    if not path.exists():
        return {}, []
    document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    entries = document.get("waivers") if isinstance(document, dict) else None
    if entries is None:
        entries = []
    if not isinstance(entries, list):
        return {}, [f"waivers file {path}: `waivers` must be a list"]

    waivers: dict[str, dict[str, str]] = {}
    problems: list[str] = []
    for index, entry in enumerate(entries):
        label = f"waivers[{index}]"
        if not isinstance(entry, dict):
            problems.append(f"{label}: waiver must be a mapping")
            continue
        waiver_id = entry.get("id")
        if not isinstance(waiver_id, str) or not waiver_id:
            problems.append(f"{label}: missing waiver `id`")
            continue
        prefix = waiver_id.split("-", 1)[0]
        inferred_kind = US_UC_WAIVER_KINDS.get(prefix)
        if inferred_kind is None:
            problems.append(
                f"{label}: `id` must start with US- or UC-, got {waiver_id!r}"
            )
            continue
        kind = entry.get("kind", inferred_kind)
        if kind != inferred_kind:
            problems.append(
                f"{label}: kind {kind!r} does not match waiver id {waiver_id!r}"
            )
            continue
        reason = entry.get("reason")
        if not isinstance(reason, str) or not reason.strip():
            problems.append(f"{label}: waiver {waiver_id} needs a non-empty `reason`")
            continue
        if waiver_id in waivers:
            problems.append(f"{label}: duplicate waiver for {waiver_id}")
            continue
        waivers[waiver_id] = {
            "id": waiver_id,
            "kind": kind,
            "reason": reason.strip(),
            **{
                key: str(entry[key])
                for key in ("owner", "date")
                if entry.get(key) is not None
            },
        }
    return waivers, problems


def apply_waivers(
    missing: list[str], waivers: dict[str, dict[str, str]], kind: str
) -> tuple[list[str], list[str]]:
    unwaived: list[str] = []
    waived: list[str] = []
    for artifact_id in missing:
        waiver = waivers.get(artifact_id)
        if waiver and waiver.get("kind") == kind:
            waived.append(artifact_id)
        else:
            unwaived.append(artifact_id)
    return unwaived, waived


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--traceability", default=str(TRACEABILITY))
    parser.add_argument("--waivers", default=str(WAIVERS))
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

    waivers, waiver_problems = load_waivers(Path(args.waivers))
    problems.extend(waiver_problems)
    coverage_report = us_uc_coverage(document)
    us_ids = coverage_report["us_ids"]
    uc_ids = coverage_report["uc_ids"]
    missing_us = sorted(
        us_id for us_id in us_ids if not coverage_report["us_to_uc"][us_id]
    )
    missing_uc = sorted(
        uc_id for uc_id in uc_ids if not coverage_report["uc_from_us"][uc_id]
    )
    unwaived_us, waived_us = apply_waivers(missing_us, waivers, "us")
    unwaived_uc, waived_uc = apply_waivers(missing_uc, waivers, "uc")
    problems.extend(f"US without UC edge: {us_id}" for us_id in unwaived_us)
    problems.extend(f"UC without incoming US edge: {uc_id}" for uc_id in unwaived_uc)

    for us_id in waived_us:
        print(f"[INFO] US without UC edge (waived): {us_id}", file=sys.stderr)
    for uc_id in waived_uc:
        print(f"[INFO] UC without incoming US edge (waived): {uc_id}", file=sys.stderr)
    if waivers:
        print(f"[INFO] US↔UC waivers ({len(waivers)}):", file=sys.stderr)
        for waiver_id in sorted(waivers):
            waiver = waivers[waiver_id]
            print(
                f"[INFO]   {waiver_id}: {waiver['reason']}",
                file=sys.stderr,
            )
    else:
        print("[INFO] US↔UC waivers: none", file=sys.stderr)

    known_missing = {*missing_us, *missing_uc}
    stale_waivers = sorted(set(waivers) - known_missing)
    for waiver_id in stale_waivers:
        print(
            f"[WARN] stale US↔UC waiver (no current gap): {waiver_id}",
            file=sys.stderr,
        )

    for problem in problems:
        print(f"[ERROR] {problem}", file=sys.stderr)
    print(
        json.dumps(
            {
                "relations": len(document.get("relations") or []),
                "declared_ids": len(known),
                "us": len(us_ids),
                "uc": len(uc_ids),
                "us_uc_edges": coverage_report["edges"],
                "missing_us_uc": unwaived_us,
                "missing_uc_us": unwaived_uc,
                "waived_us_uc": [*waived_us, *waived_uc],
                "waivers": sorted(waivers),
                "stale_waivers": stale_waivers,
                "uncovered_p0": len(uncovered),
                "problems": len(problems),
            },
            ensure_ascii=False,
        )
    )
    return 0 if not problems else 1


if __name__ == "__main__":
    raise SystemExit(main())
