#!/usr/bin/env python3
"""Гейт полноты change set по `specs/_contract.yaml#impact_policy`.

Строит замыкание изменённых артефактов по политике (`must`/`review`), сравнивает
с изменёнными файлами и явными ack из `specs/impact-acks.yaml`. Пропущенная
`must`-зависимость — FAIL; `review` — WARN. В CI джоба MR стартует с
`--warn-only`, блокировка включается отдельным решением.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

from _common import Report, cli_root, rel
from _yamlio import load_yaml
from validate_contract_links import POLICY_EDGE_TYPES, POLICY_SEVERITIES

ACK_FILE = "specs/impact-acks.yaml"
CATALOG_FILE = "specs/index/catalog.jsonl"
GRAPH_FILE = "specs/index/graph.jsonl"
CONTRACT_FILE = "specs/_contract.yaml"
IGNORED_SUFFIXES = (
    "_contract.yaml",
    "README.md",
    "AGENTS.md",
    "manifest.json",
    "traceability.yaml",
    "impact-acks.yaml",
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Гейт полноты change set по impact_policy")
    parser.add_argument("--base", default=None, help="git-ref базы MR (diff base)")
    parser.add_argument("--changed", nargs="+", default=None, help="явные изменённые пути")
    parser.add_argument("--warn-only", action="store_true", help="не падать на пропущенных must")
    parser.add_argument("--depth", type=int, default=None, help="предел обхода (по умолчанию без предела)")
    known, _ = parser.parse_known_args()
    return known


def load_policy(root: Path, report: Report) -> dict:
    path = root / CONTRACT_FILE
    if not path.is_file():
        report.warn(CONTRACT_FILE, "contract.policy_missing: impact_policy не найдена — гейт не применим")
        return {}
    docs = load_yaml(path, root, report)
    if not docs or not isinstance(docs[0], dict):
        return {}
    policy = docs[0].get("impact_policy")
    if not isinstance(policy, dict) or not policy:
        report.warn(CONTRACT_FILE, "contract.policy_missing: impact_policy не задана — гейт не применим")
        return {}
    return policy


def load_jsonl(path: Path, report: Report) -> list[dict] | None:
    if not path.is_file():
        report.error(rel(path.parent.parent, path.parent), f"индекс не найден — {rel(path, path.parent.parent)}")
        return None
    records: list[dict] = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            record = json.loads(line)
        except json.JSONDecodeError as exc:
            report.error(rel(path, path.parent.parent), f"строка {number}: {exc}")
            return None
        if isinstance(record, dict):
            records.append(record)
    return records


def git_paths(root: Path, command: list[str], report: Report) -> set[str] | None:
    result = subprocess.run(command, cwd=root, capture_output=True, text=True, encoding="utf-8")
    if result.returncode != 0:
        detail = (result.stderr.strip().splitlines() or ["нет вывода"])[0]
        report.error("git", f"impact.git_unavailable: {detail}")
        return None
    return {line.strip() for line in result.stdout.splitlines() if line.strip()}


def resolve_changes(root: Path, args: argparse.Namespace, report: Report) -> list[str] | None:
    if args.changed is not None:
        paths: set[str] = set()
        for value in args.changed:
            candidate = Path(value)
            if not candidate.is_absolute():
                candidate = root / candidate
            try:
                paths.add(candidate.resolve().relative_to(root.resolve()).as_posix())
            except ValueError:
                paths.add(Path(value).as_posix())
        return sorted(paths)
    # `--relative`: без него git печатает пути от корня репозитория
    # (`template/specs/...`), и при корпусе во вложенном каталоге ни один путь
    # не совпадает с `specs/...` — гейт молча видит пустой change set.
    corpus = "specs"
    commands = [
        ["git", "diff", "--name-only", "--relative", args.base or "HEAD", "--", corpus],
        ["git", "ls-files", "--others", "--exclude-standard", "--", corpus],
    ]
    changed: set[str] = set()
    for command in commands:
        paths = git_paths(root, command, report)
        if paths is not None:
            changed |= paths
    if not changed and report.errors:
        return None
    return sorted(changed)


def load_acks(root: Path, report: Report) -> dict[str, dict]:
    path = root / ACK_FILE
    if not path.is_file():
        return {}
    docs = load_yaml(path, root, report)
    if not docs:
        return {}
    if len(docs) != 1 or not isinstance(docs[0], list):
        report.error(ACK_FILE, "ожидается один YAML-документ со списком ack")
        return {}
    acks: dict[str, dict] = {}
    for index, entry in enumerate(docs[0]):
        if not isinstance(entry, dict):
            report.error(ACK_FILE, f"[{index}]: ожидается mapping")
            continue
        ack_id = entry.get("id")
        if not isinstance(ack_id, str) or not ack_id.strip():
            report.error(ACK_FILE, f"[{index}].id: ожидается непустой ID")
            continue
        acks[ack_id] = entry
    return acks


def closure(
    changed: dict[str, dict],
    catalog: dict[str, dict],
    graph: list[dict],
    policy: dict,
    depth: int | None,
) -> dict[str, dict]:
    """BFS по правилам политики; порядок рёбер (type, from, to)."""
    nodes: dict[str, dict] = {
        record_id: {"severity": "must", "distance": 0, "via": None}
        for record_id in sorted(changed)
    }
    visited = set(nodes)
    frontier = sorted(changed)
    distance = 0
    while frontier and (depth is None or distance < depth):
        distance += 1
        candidates: list[tuple[str, str, str, str, str]] = []
        for node_id in frontier:
            record_type = (catalog.get(node_id) or {}).get("type")
            entry = policy.get(record_type) if record_type else None
            if not isinstance(entry, dict):
                continue
            for severity in POLICY_SEVERITIES:
                for rule in entry.get(severity) or []:
                    if not isinstance(rule, dict):
                        continue
                    direction = rule.get("direction")
                    edge = rule.get("edge")
                    if direction not in ("in", "out") or edge not in POLICY_EDGE_TYPES:
                        continue
                    for item in graph:
                        if item.get("type") != edge:
                            continue
                        if direction == "out" and item.get("from") == node_id:
                            target = item.get("to")
                        elif direction == "in" and item.get("to") == node_id:
                            target = item.get("from")
                        else:
                            continue
                        if target in visited or target not in catalog:
                            continue
                        candidates.append((edge, item.get("from"), item.get("to"), target, severity))
        candidates.sort()
        discovered: list[tuple[str, str, str, str, str]] = []
        seen: set[str] = set()
        for candidate in candidates:
            target = candidate[3]
            if target in visited or target in seen:
                continue
            seen.add(target)
            discovered.append(candidate)
        for edge, source, target_node, target, severity in discovered:
            visited.add(target)
            nodes[target] = {
                "severity": severity,
                "distance": distance,
                "via": {"edge": edge, "from": source, "to": target_node},
            }
        frontier = sorted(candidate[3] for candidate in discovered)
    return nodes


def main() -> int:
    args = parse_args()
    root = cli_root()
    report = Report("полнота change set")
    policy = load_policy(root, report)
    catalog_records = load_jsonl(root / CATALOG_FILE, report)
    graph = load_jsonl(root / GRAPH_FILE, report)
    if catalog_records is None or graph is None:
        return report.finish()

    catalog = {record["id"]: record for record in catalog_records if isinstance(record.get("id"), str)}
    by_path: dict[str, dict] = {}
    for record in catalog.values():
        path = record.get("path")
        if isinstance(path, str) and path not in by_path:
            by_path[path] = record

    changed_paths = resolve_changes(root, args, report)
    if changed_paths is None:
        return report.finish()

    changed: dict[str, dict] = {}
    # Индекс адресует артефакты от корня корпуса (`specs/...`), и git-пути
    # приводятся к тому же виду (`--relative`), поэтому пересчёта префикса нет.
    for path in changed_paths:
        if not path.startswith("specs/"):
            continue
        if path.endswith(IGNORED_SUFFIXES):
            continue
        record = by_path.get(path)
        if record is None:
            report.warn(path, f"impact.unknown_id path={path} — файл не входит в индекс")
            continue
        changed[record["id"]] = record

    acks = load_acks(root, report)
    affected = closure(changed, catalog, graph, policy, args.depth)
    required = {
        record_id: info
        for record_id, info in affected.items()
        if record_id not in changed and record_id not in acks
    }
    blocking = sorted(record_id for record_id, info in required.items() if info["severity"] == "must")
    review = sorted(record_id for record_id, info in required.items() if info["severity"] == "review")
    unused = sorted(set(acks) - set(affected))

    for record_id in blocking:
        info = required[record_id]
        record = catalog.get(record_id) or {}
        message = (
            f"impact.missing id={record_id} path={record.get('path')} "
            f"via={info['via']['edge']} from={info['via']['from']}"
        )
        if args.warn_only:
            report.warn(record.get("path") or CONTRACT_FILE, message)
        else:
            report.error(record.get("path") or CONTRACT_FILE, message)
    for record_id in review:
        info = required[record_id]
        record = catalog.get(record_id) or {}
        report.warn(
            record.get("path") or CONTRACT_FILE,
            f"impact.review id={record_id} via={info['via']['edge']} from={info['via']['from']}",
        )
    for record_id in unused:
        report.warn(ACK_FILE, f"impact.ack_unused id={record_id}")

    print(
        f"INFO impact.gate changed={len(changed)} required={len(required)} "
        f"missing={len(blocking)} acked={len(acks)} warn_only={args.warn_only}"
    )
    return report.finish()


if __name__ == "__main__":
    sys.exit(main())
