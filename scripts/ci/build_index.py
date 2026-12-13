#!/usr/bin/env python3
"""Генерация и проверка specs/index/ — plain-text индекса корпуса для ИИ-агентов.

Индекс состоит из JSONL-файлов (по записи на строку, UTF-8, LF) и
`meta.json`. Он не заменяет артефакты: `preview` — анонс, источник истины —
файл по `path` и `lines`. `--check` сравнивает сгенерированное с коммитом и
падает при дрейфе (как `build_manifest.py --check`).
"""

from __future__ import annotations

import argparse
import difflib
import hashlib
import json
import sys
from pathlib import Path

from _yaml import yaml

from _common import default_root, fix_log, rel
from fragment_model import FacetContractError, build_model

INDEX_REL = "specs/index"
PROTOCOL_REL = "specs/AGENTS.md"
ROLE_ORDER = ("use-case", "user-story", "requirement", "business-rule", "contract", "adr", "test")
SLICE_BUDGET = 12
ARTIFACT_TYPES = {"FR", "NFR", "BR", "US", "UC", "TC", "ADR", "C4", "DOMAIN", "GATES", "THREAT"}
# Версия формата индекса: одна пара значений на запись в meta.json и на лог,
# чтобы строка отчёта не разошлась с фактическими байтами. Читатель принимает
# индекс при `min_reader <= READER_MAX_FORMAT` (см. crates/sdd-mcp/src/corpus/mod.rs).
FORMAT_VERSION = 1
MIN_READER = 1


def render_jsonl(records: list[dict]) -> str:
    return "".join(
        json.dumps(record, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"
        for record in records
    )


def render_json(record: dict) -> str:
    return json.dumps(record, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def relation_edges(root: Path) -> tuple[list[dict], list[dict]]:
    """Явные связи traceability.yaml и пары (from,to) для срезов."""
    path = root / "specs/traceability.yaml"
    if not path.exists():
        return [], []
    try:
        document = yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError as exc:
        fix_log("build_index: traceability не разобран", error=str(exc).splitlines()[0])
        return [], []
    edges: list[dict] = []
    relations: list[dict] = []
    for relation in (document or {}).get("relations") or []:
        if not isinstance(relation, dict):
            continue
        source = (relation.get("from") or {}).get("id")
        target = (relation.get("to") or {}).get("id")
        if not source or not target:
            continue
        edges.append(
            {"from": source, "type": relation.get("type"), "to": target, "status": relation.get("status"), "derived": False}
        )
        relations.append({"type": relation.get("type"), "from": source, "to": target, "status": relation.get("status")})
    return edges, relations


def derived_edges(catalog: list[dict], fragments: list[dict]) -> list[dict]:
    edges = []
    known = {item["id"] for item in catalog}
    for fragment in fragments:
        for ref in fragment["refs"]:
            if ref in known and ref != fragment["artifact"]:
                edges.append({"from": fragment["artifact"], "type": "references", "to": ref, "status": "derived", "derived": True})
    unique = {(edge["from"], edge["type"], edge["to"], edge["status"]) for edge in edges}
    return [dict(zip(("from", "type", "to", "status"), values), derived=True) for values in sorted(unique)]


def slice_roles(relations: list[dict], catalog: list[dict]) -> dict[str, list[tuple[str, str]]]:
    """Срез по use case: роль → идентификаторы, связанные с UC."""
    by_id = {item["id"]: item for item in catalog}
    edges = [(item["type"], item["from"], item["to"]) for item in relations]
    use_cases = [item["id"] for item in catalog if item["type"] == "UC"]
    slices: dict[str, list[tuple[str, str]]] = {}
    for use_case in use_cases:
        members: list[tuple[str, str]] = [("use-case", use_case)]
        stories = sorted(
            source for kind, source, target in edges if kind in {"derives", "refines"} and target == use_case and source.startswith("US-")
        )
        stories += sorted(
            item["id"]
            for item in catalog
            if item["type"] == "US" and item["id"].split("-", 1)[-1] == use_case.split("-", 1)[-1]
        )
        for story in sorted(set(stories)):
            members.append(("user-story", story))
        requirements = []
        requirements += sorted(
            target for kind, source, target in edges if source == use_case and target.startswith("REQ-")
        )
        requirements += sorted(
            item["id"]
            for item in catalog
            if item["type"] == "FR" and use_case in (item.get("refs") or [])
        )
        requirements = sorted({value for value in requirements if value.startswith("REQ-")})
        for requirement in requirements:
            members.append(("requirement", requirement))
        rules = sorted(
            {ref for requirement in requirements for ref in (by_id.get(requirement, {}).get("refs") or []) if ref.startswith("BR-")}
        )
        for rule in rules:
            members.append(("business-rule", rule))
        contracts = sorted(
            target for kind, source, target in edges if kind == "implemented-by" and source in set(requirements)
        )
        contracts += sorted(
            item["id"]
            for item in catalog
            if item["type"] == "CONTRACT" and set(item.get("refs") or []) & set(requirements)
        )
        for contract in sorted(set(contracts)):
            members.append(("contract", contract))
        nonfunctional = sorted(
            item["id"]
            for item in catalog
            if item["type"] == "NFR" and set(item.get("refs") or []) & set(requirements)
        )
        decisions = sorted(
            target for kind, source, target in edges if kind == "decided-by" and source in set(nonfunctional + requirements)
        )
        for decision in sorted(set(decisions)):
            members.append(("adr", decision))
        tests = sorted(
            target for kind, source, target in edges if kind == "verified-by" and source in set(requirements)
        )
        for test in sorted(set(tests)):
            members.append(("test", test))
        slices[use_case] = members
    return slices


def pack_slice(rows: list[dict], budget: int = SLICE_BUDGET) -> list[dict]:
    """Уложить срез в бюджет, сохранив по одному представителю каждой роли.

    Иначе первые N строк — это use-case + user-story + требования, а
    business-rule/contract/adr/test в бюджет не попадают.
    """
    if len(rows) <= budget:
        return rows
    groups: dict[str, list[dict]] = {}
    for row in rows:
        groups.setdefault(row["role"], []).append(row)
    order = [role for role in ROLE_ORDER if role in groups]
    order += sorted(set(groups) - set(ROLE_ORDER))
    selected: list[dict] = []
    for role in order:
        if len(selected) >= budget:
            break
        if groups[role]:
            selected.append(groups[role].pop(0))
    while len(selected) < budget:
        progressed = False
        for role in order:
            if len(selected) >= budget:
                break
            if groups[role]:
                selected.append(groups[role].pop(0))
                progressed = True
        if not progressed:
            break
    return sorted(selected, key=lambda row: (ROLE_ORDER.index(row["role"]) if row["role"] in ROLE_ORDER else 99, row["id"]))


def slice_records(slices: dict[str, list[tuple[str, str]]], catalog: list[dict], fragments: list[dict]) -> dict[str, list[dict]]:
    by_id = {item["id"]: item for item in catalog}
    preferred: dict[str, dict] = {}
    for fragment in fragments:
        current = preferred.get(fragment["artifact"])
        if current is None or fragment["kind"] == "header" and current["kind"] != "header":
            preferred[fragment["artifact"]] = fragment
    records: dict[str, list[dict]] = {}
    for use_case, members in slices.items():
        rows = []
        seen: set[tuple[str, str]] = set()
        for role, artifact in members:
            if (role, artifact) in seen or artifact not in by_id:
                continue
            seen.add((role, artifact))
            fragment = preferred.get(artifact)
            rows.append(
                {
                    "slice": use_case,
                    "role": role,
                    "id": artifact,
                    "fragment": fragment["key"] if fragment else None,
                    "path": by_id[artifact]["path"],
                    "lines": fragment["lines"] if fragment else [1, 1],
                    "tokens": fragment["tokens"] if fragment else 0,
                }
            )
        rows.sort(key=lambda row: (ROLE_ORDER.index(row["role"]) if row["role"] in ROLE_ORDER else 99, row["id"]))
        records[use_case] = pack_slice(rows)
    return records


def corpus_digest(catalog: list[dict]) -> str:
    lines = sorted(f"{item['path']}:{item.get('sha256')}" for item in catalog if item.get("path") and item.get("sha256"))
    return hashlib.sha256("\n".join(lines).encode("utf-8")).hexdigest()


def build(root: Path) -> dict[str, str]:
    model = build_model(root)
    catalog = model["catalog"]
    fragments = model["fragments"]
    operations = model["operations"]
    edges, relations = relation_edges(root)
    edges.extend(derived_edges(catalog, fragments))
    edges.sort(key=lambda edge: (edge["from"], edge["type"], edge["to"], edge["status"]))
    slices = slice_records(slice_roles(relations, catalog), catalog, fragments)

    by_type: dict[str, int] = {}
    by_kind: dict[str, int] = {}
    by_topic: dict[str, int] = {}
    for item in catalog:
        by_type[item["type"]] = by_type.get(item["type"], 0) + 1
        for topic in item.get("topics") or []:
            by_topic[topic] = by_topic.get(topic, 0) + 1
    for fragment in fragments:
        by_kind[fragment["kind"]] = by_kind.get(fragment["kind"], 0) + 1
    fallback_files = sum(1 for fragment in fragments if fragment["kind"] == "file")
    meta = {
        "schema": 1,
        "generator": "scripts/ci/build_index.py",
        "protocol": PROTOCOL_REL,
        "contract_schema": 1,
        "format_version": FORMAT_VERSION,
        "min_reader": MIN_READER,
        "corpus_sha256": corpus_digest(catalog),
        "counts": {
            "artifacts": sum(1 for item in catalog if item["type"] in ARTIFACT_TYPES),
            "contracts": sum(1 for item in catalog if item["type"] == "CONTRACT"),
            "root_docs": sum(
                1 for item in catalog if item["type"] not in ARTIFACT_TYPES | {"CONTRACT"}
            ),
            "records": len(catalog),
            "fragments": len(fragments),
            "aliases": len(model["aliases"]),
            "graph": len(edges),
            "gaps": len(model["gaps"]),
            "contract_operations": len(operations),
            "slices": len(slices),
        },
        "coverage": {
            "by_type": by_type,
            "by_kind": by_kind,
            "by_topic": by_topic,
            "fallback_files": fallback_files,
        },
        "tokens": {
            "total": sum(fragment["tokens"] for fragment in fragments),
            "max_fragment": max((fragment["tokens"] for fragment in fragments), default=0),
        },
    }

    files: dict[str, str] = {
        "meta.json": render_json(meta),
        "catalog.jsonl": render_jsonl(catalog),
        "fragments.jsonl": render_jsonl(fragments),
        "aliases.jsonl": render_jsonl(model["aliases"]),
        "graph.jsonl": render_jsonl(edges),
        "gaps.jsonl": render_jsonl(model["gaps"]),
        "contracts.jsonl": render_jsonl(operations),
    }
    for use_case, rows in sorted(slices.items()):
        files[f"slices/{use_case}.jsonl"] = render_jsonl(rows)

    print(
        f"INFO artifacts={len(catalog)} fragments={len(fragments)} slices={len(slices)} "
        f"gaps={len(model['gaps'])} contracts={len(operations)}"
    )
    print(f"INFO format format_version={FORMAT_VERSION} min_reader={MIN_READER}")
    print(f"INFO coverage by_type={sorted(by_type.items())} fallback_files={fallback_files}")
    capped = [fragment for fragment in fragments if fragment.get("terms_capped")]
    if capped:
        print(
            f"INFO [fragments] capped={len(capped)} "
            f"max_total={max(fragment['terms_total'] for fragment in capped)}"
        )
    fix_log("build_index: model", catalog=len(catalog), fragments=len(fragments))
    return files


def write(root: Path, files: dict[str, str]) -> int:
    target = root / INDEX_REL
    target.mkdir(parents=True, exist_ok=True)
    expected = {target / name for name in files}
    for name, content in files.items():
        path = target / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8", newline="\n")
        print(f"INFO wrote={rel(path, root)}")
    for path in sorted(target.rglob("*.jsonl")):
        if path not in expected:
            path.unlink()
            print(f"INFO removed_stale={rel(path, root)}")
    return 0


def check(root: Path, files: dict[str, str]) -> int:
    target = root / INDEX_REL
    expected = {target / name for name in files}
    errors = 0
    for name, content in files.items():
        path = target / name
        if not path.exists():
            print(f"ERROR отсутствует {rel(path, root)} (запустите build_index.py)", file=sys.stderr)
            errors += 1
            continue
        current = path.read_text(encoding="utf-8")
        if current == content:
            continue
        errors += 1
        print(f"ERROR дрейф {rel(path, root)} — перегенерируйте build_index.py", file=sys.stderr)
        diff = list(
            difflib.unified_diff(current.splitlines(), content.splitlines(), fromfile=rel(path, root), tofile="generated", lineterm="")
        )
        for line in diff[:40]:
            print(f"  {line}", file=sys.stderr)
    for path in sorted(target.rglob("*.jsonl")):
        if path not in expected:
            errors += 1
            print(f"ERROR лишний файл {rel(path, root)} — перегенерируйте build_index.py", file=sys.stderr)
    if errors:
        return 1
    print(f"OK индекс: файлов — {len(files)}")
    return 0


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Генерация specs/index/")
    parser.add_argument("--root", default=str(default_root()))
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    root = Path(args.root).resolve()
    try:
        files = build(root)
    except FacetContractError as exc:
        print(f"ERROR INVALID_CONTENT: {exc}", file=sys.stderr)
        return 1
    return check(root, files) if args.check else write(root, files)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
