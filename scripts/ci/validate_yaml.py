#!/usr/bin/env python3
"""Структурная валидация YAML-артефактов specs/.

Проверяет синтаксис, отсутствие повторяющихся ключей и схему реестров:
traceability.yaml, domain-events.yaml, qa/gates.yaml, security/*.threat-model.yaml,
а также обязательные поля артефактов требований (REQ-FR, REQ-NFR, BR).
"""

from __future__ import annotations

import re
import sys

from _common import (
    Report,
    cli_root,
    is_placeholder,
    is_text,
    iter_files,
    rel,
    require_enum,
    require_keys,
    require_text,
)
from _yamlio import load_yaml

RELATION_TYPES = {
    "derives",
    "refines",
    "constrained-by",
    "decided-by",
    "implemented-by",
    "verified-by",
}
RELATION_STATUSES = {"proposed", "approved", "verified", "stale"}
REQUIREMENT_STATUSES = {"proposed", "approved", "implemented", "verified", "deleted"}
PRIORITIES = {"P0", "P1", "P2"}
BR_TYPES = {"fact", "action", "integrity", "auth", "derivation"}
STRIDE = {
    "spoofing",
    "tampering",
    "repudiation",
    "information-disclosure",
    "denial-of-service",
    "elevation-of-privilege",
}
THREAT_STATUSES = {"open", "mitigated", "accepted", "transferred"}
IMPACT_LEVELS = {"low", "medium", "high"}

FR_NAME = re.compile(r"^REQ-FR-[a-z0-9-]+\.[a-z0-9-]+\.[a-z0-9-]+$")
NFR_NAME = re.compile(r"^REQ-NFR-[a-z0-9-]+\.[a-z0-9-]+\.[a-z0-9-]+$")
BR_NAME = re.compile(r"^BR-[a-z0-9-]+\.[a-z0-9-]+$")
ACK_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def first_doc(path, root, report):
    docs = load_yaml(path, root, report)
    if docs is None:
        return None
    if len(docs) != 1 or not isinstance(docs[0], dict):
        report.error(rel(path, root), "ожидается один YAML-документ с mapping в корне")
        return None
    return docs[0]


def check_traceability(doc, path, root, report):
    require_enum(doc.get("version"), {1}, path, report, "version")
    relations = doc.get("relations")
    if not isinstance(relations, list):
        report.error(path, "relations: ожидается список")
        return
    for index, relation in enumerate(relations):
        label = f"relations[{index}]"
        if not isinstance(relation, dict):
            report.error(path, f"{label}: ожидается mapping")
            continue
        require_enum(
            relation.get("type"), RELATION_TYPES, path, report, f"{label}.type"
        )
        require_enum(
            relation.get("status"), RELATION_STATUSES, path, report, f"{label}.status"
        )
        for side in ("from", "to"):
            node = relation.get(side)
            if not isinstance(node, dict):
                report.error(path, f"{label}.{side}: ожидается mapping")
                continue
            require_text(node.get("id"), path, report, f"{label}.{side}.id")
            require_text(node.get("path"), path, report, f"{label}.{side}.path")
            target = node.get("path")
            if is_text(target) and not is_placeholder(target):
                if not (root / target).exists():
                    report.error(
                        path, f"{label}.{side}.path: файл не найден — {target}"
                    )


def check_domain_events(doc, path, root, report):
    require_enum(doc.get("version"), {1}, path, report, "version")
    events = doc.get("events")
    if not isinstance(events, list) or not events:
        report.error(path, "events: ожидается непустой список")
        return
    names: set[str] = set()
    for index, event in enumerate(events):
        label = f"events[{index}]"
        if not isinstance(event, dict):
            report.error(path, f"{label}: ожидается mapping")
            continue
        name = event.get("name")
        require_text(name, path, report, f"{label}.name")
        if is_text(name) and not is_placeholder(name):
            if name in names:
                report.error(path, f"{label}.name: повторяющееся событие {name!r}")
            names.add(name)
        require_text(event.get("trigger"), path, report, f"{label}.trigger")
        require_text(event.get("producer"), path, report, f"{label}.producer")
        require_keys(event, ("consumers", "payload"), path, report, label)
    cascades = doc.get("cascades", [])
    if not isinstance(cascades, list):
        report.error(path, "cascades: ожидается список")
        return
    for index, cascade in enumerate(cascades):
        label = f"cascades[{index}]"
        if not isinstance(cascade, dict):
            report.error(path, f"{label}: ожидается mapping")
            continue
        source = cascade.get("from")
        targets = cascade.get("to")
        require_text(source, path, report, f"{label}.from")
        if not isinstance(targets, list) or not targets:
            report.error(path, f"{label}.to: ожидается непустой список")
            continue
        for value in [source, *targets]:
            if is_text(value) and not is_placeholder(value) and value not in names:
                report.error(path, f"{label}: неизвестное событие {value!r}")


def check_gates(doc, path, root, report):
    require_enum(doc.get("version"), {1}, path, report, "version")
    gates = doc.get("gates")
    if not isinstance(gates, list) or not gates:
        report.error(path, "gates: ожидается непустой список")
        return
    ids: set[str] = set()
    for index, gate in enumerate(gates):
        label = f"gates[{index}]"
        if not isinstance(gate, dict):
            report.error(path, f"{label}: ожидается mapping")
            continue
        gate_id = gate.get("id")
        require_text(gate_id, path, report, f"{label}.id")
        if is_text(gate_id):
            if gate_id in ids:
                report.error(path, f"{label}.id: повторяющийся гейт {gate_id!r}")
            ids.add(gate_id)
        require_text(gate.get("stage"), path, report, f"{label}.stage")
        if not isinstance(gate.get("blocking"), bool):
            report.error(path, f"{label}.blocking: ожидается boolean")
        checks = gate.get("checks")
        if not isinstance(checks, list) or not checks:
            report.error(path, f"{label}.checks: ожидается непустой список")
            continue
        for check_index, check in enumerate(checks):
            check_label = f"{label}.checks[{check_index}]"
            if not isinstance(check, dict):
                report.error(path, f"{check_label}: ожидается mapping")
                continue
            require_text(check.get("name"), path, report, f"{check_label}.name")
            require_text(check.get("target"), path, report, f"{check_label}.target")
            if not any(key in check for key in ("command", "source")):
                report.error(path, f"{check_label}: нужен command или source")


def check_threat_model(doc, path, report):
    require_enum(doc.get("version"), {1}, path, report, "version")
    scope = doc.get("scope")
    if not isinstance(scope, dict):
        report.error(path, "scope: ожидается mapping")
    else:
        require_text(scope.get("name"), path, report, "scope.name")
    asset_ids: set[str] = set()
    for index, asset in enumerate(doc.get("assets") or []):
        label = f"assets[{index}]"
        if not isinstance(asset, dict):
            report.error(path, f"{label}: ожидается mapping")
            continue
        asset_id = asset.get("id")
        require_text(asset_id, path, report, f"{label}.id")
        if is_text(asset_id):
            if asset_id in asset_ids:
                report.error(path, f"{label}.id: повторяющийся актив {asset_id!r}")
            asset_ids.add(asset_id)
        require_text(asset.get("name"), path, report, f"{label}.name")
    threat_ids: set[str] = set()
    for index, threat in enumerate(doc.get("threats") or []):
        label = f"threats[{index}]"
        if not isinstance(threat, dict):
            report.error(path, f"{label}: ожидается mapping")
            continue
        threat_id = threat.get("id")
        require_text(threat_id, path, report, f"{label}.id")
        if is_text(threat_id):
            if threat_id in threat_ids:
                report.error(path, f"{label}.id: повторяющаяся угроза {threat_id!r}")
            threat_ids.add(threat_id)
        require_enum(threat.get("category"), STRIDE, path, report, f"{label}.category")
        require_enum(
            threat.get("likelihood"), IMPACT_LEVELS, path, report, f"{label}.likelihood"
        )
        require_enum(
            threat.get("impact"), IMPACT_LEVELS, path, report, f"{label}.impact"
        )
        require_enum(
            threat.get("status"), THREAT_STATUSES, path, report, f"{label}.status"
        )
        require_text(threat.get("description"), path, report, f"{label}.description")
        mitigations = threat.get("mitigations")
        if not isinstance(mitigations, list) or not mitigations:
            report.error(path, f"{label}.mitigations: ожидается непустой список")
        asset = threat.get("asset")
        if is_text(asset) and not is_placeholder(asset) and asset not in asset_ids:
            report.error(path, f"{label}.asset: неизвестный актив {asset!r}")
        for key, prefix in (("requirements", "REQ-NFR-"), ("tests", "TC-")):
            values = threat.get(key) or []
            if not isinstance(values, list):
                report.error(path, f"{label}.{key}: ожидается список")
                continue
            for value in values:
                if (
                    is_text(value)
                    and not is_placeholder(value)
                    and not value.startswith(prefix)
                ):
                    report.error(path, f"{label}.{key}: {value!r} не {prefix}*")


def check_impact_acks(doc, path, report):
    """Схема `specs/impact-acks.yaml`: id, reason, by, date."""
    if not isinstance(doc, list):
        report.error(path, "ожидается список ack-записей")
        return
    seen: set[str] = set()
    for index, entry in enumerate(doc):
        label = f"impact-acks[{index}]"
        if not isinstance(entry, dict):
            report.error(path, f"{label}: ожидается mapping")
            continue
        extra = set(entry) - {"id", "reason", "by", "date"}
        if extra:
            report.error(path, f"{label}: неизвестные поля {sorted(extra)}")
        require_keys(entry, ("id", "reason", "by", "date"), path, report, label)
        for key in ("id", "reason", "by"):
            require_text(entry.get(key), path, report, f"{label}.{key}")
        ack_id = entry.get("id")
        if is_text(ack_id):
            if ack_id in seen:
                report.error(path, f"{label}.id: повторяющийся ack {ack_id!r}")
            seen.add(ack_id)
        date = entry.get("date")
        if not is_text(date) or not ACK_DATE.match(date):
            report.error(path, f"{label}.date: ожидается YYYY-MM-DD, получено {date!r}")


def check_requirement(doc, path, root, report, filename_re, kind):
    file_rel = rel(path, root)
    stem = path.stem
    doc_id = doc.get("id")
    require_text(doc_id, file_rel, report, "id")
    if is_text(doc_id) and doc_id != stem:
        report.error(file_rel, f"id {doc_id!r} не совпадает с именем файла {stem!r}")
    if not filename_re.match(stem):
        report.error(file_rel, "имя файла не соответствует формату идентификатора")
    require_enum(doc.get("status"), REQUIREMENT_STATUSES, file_rel, report, "status")
    require_enum(doc.get("class"), {"as is", "to be"}, file_rel, report, "class")
    require_enum(doc.get("priority"), PRIORITIES, file_rel, report, "priority")
    require_text(doc.get("title"), file_rel, report, "title")
    criteria = doc.get("acceptanceCriteria")
    if not isinstance(criteria, list) or not criteria:
        report.error(file_rel, "acceptanceCriteria: ожидается непустой список")
        return
    for index, criterion in enumerate(criteria):
        label = f"acceptanceCriteria[{index}]"
        if not isinstance(criterion, dict):
            report.error(file_rel, f"{label}: ожидается mapping")
            continue
        require_text(criterion.get("id"), file_rel, report, f"{label}.id")
        if kind == "fr":
            for key in ("given", "when", "then"):
                require_text(criterion.get(key), file_rel, report, f"{label}.{key}")
        else:
            for key in ("metric", "target", "verification"):
                require_text(criterion.get(key), file_rel, report, f"{label}.{key}")


def check_business_rule(doc, path, root, report):
    file_rel = rel(path, root)
    stem = path.stem
    require_text(doc.get("id"), file_rel, report, "id")
    if is_text(doc.get("id")) and doc.get("id") != stem:
        report.error(
            file_rel, f"id {doc.get('id')!r} не совпадает с именем файла {stem!r}"
        )
    if not BR_NAME.match(stem):
        report.error(file_rel, "имя файла не соответствует BR-<тип>.<тег>")
    require_enum(doc.get("type"), BR_TYPES, file_rel, report, "type")
    require_enum(doc.get("status"), REQUIREMENT_STATUSES, file_rel, report, "status")
    require_text(doc.get("statement"), file_rel, report, "statement")


def main() -> int:
    root = cli_root()
    report = Report("yaml-артефакты")

    for path in iter_files(root, "specs/**/*.yaml", "specs/**/*.yml"):
        if load_yaml(path, root, report) is not None:
            report.checked += 1

    schemas = (
        (root / "specs/traceability.yaml", check_traceability),
        (root / "specs/domain/domain-events.yaml", check_domain_events),
        (root / "specs/qa/gates.yaml", check_gates),
    )
    for path, checker in schemas:
        if not path.exists():
            report.error(rel(path, root), "реестр не найден")
            continue
        doc = first_doc(path, root, report)
        if doc is not None:
            checker(doc, rel(path, root), root, report)

    for path in iter_files(root, "specs/qa/security/*.threat-model.yaml"):
        doc = first_doc(path, root, report)
        if doc is not None:
            check_threat_model(doc, rel(path, root), report)

    acks_path = root / "specs/impact-acks.yaml"
    if acks_path.exists():
        docs = load_yaml(acks_path, root, report)
        if docs is not None:
            if len(docs) != 1:
                report.error(
                    rel(acks_path, root), "ожидается один YAML-документ со списком ack"
                )
            else:
                check_impact_acks(docs[0], rel(acks_path, root), report)

    for path in iter_files(root, "specs/fun-req/*.yaml"):
        if path.name.startswith("_"):
            continue
        doc = first_doc(path, root, report)
        if doc is not None:
            check_requirement(doc, path, root, report, FR_NAME, "fr")

    for path in iter_files(root, "specs/nonfun-req/*.yaml"):
        if path.name.startswith("_"):
            continue
        doc = first_doc(path, root, report)
        if doc is not None:
            check_requirement(doc, path, root, report, NFR_NAME, "nfr")

    for path in iter_files(root, "specs/business-rules/*.yaml"):
        if path.name.startswith("_"):
            continue
        doc = first_doc(path, root, report)
        if doc is not None:
            check_business_rule(doc, path, root, report)

    return report.finish()


if __name__ == "__main__":
    sys.exit(main())
