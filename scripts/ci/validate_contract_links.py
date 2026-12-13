#!/usr/bin/env python3
"""Проверка контрактов каталогов: `specs/_contract.yaml` и `specs/<dir>/_contract.yaml`.

Контракт — машинно-читаемое описание каталога для ИИ-агента: раскладка, ID,
обязательные поля, стратегия фрагментации и ссылки на протокол выборки, индекс
и генератор. Валидатор проверяет структуру и резолвинг всех ссылок, чтобы
контракт не расходился с файловой системой.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from _yaml import yaml

from _common import Report, cli_root, fix_log, rel, resolve_inside
from _yamlio import UniqueKeyLoader
from spec_model import DEFAULT_INDEX_EXCLUDE, index_pattern_matches, pattern_is_safe
from validate_traceability import RELATION_TYPES

STRATEGIES = {"yaml", "gherkin", "markdown", "contract", "file", "dsl", "block", "dmn"}
KINDS = {
    "header",
    "description",
    "statement",
    "criterion",
    "refs",
    "background",
    "scenario",
    "rule",
    "heading",
    "table-row",
    "contract",
    "operation",
    "message",
    "document",
    "file",
    "element",
    "relationship",
    "view",
    "section",
    "table",
    "decision",
    "event",
    "gate",
    "threat",
}
LINK_REQUIRED = ("readme", "protocol", "index", "generator")
UNIT_KEYS = {"kind", "pointer", "pointers", "key_field", "level", "id_field"}
TYPE_RE = re.compile(r"^[A-Z][A-Za-z0-9_-]*$")
TOPIC_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")
INTENT_NAME_RE = re.compile(r"^[a-z][a-z0-9-]*$")
# Известные бюджеты eval. Константа продублирована здесь, а не импортирована из
# `eval_index.py`: eval-скрипты в npm-пакет не входят, и импорт ломал `--init`
# в проекте-потребителе. Список совпадает с `crates/sdd-mcp/src/validate/
# contract_links/mod.rs#BUDGET_KEYS` и `specs/_contract.yaml#eval_budgets`.
BUDGET_KEYS = {"id", "term", "slice", "gaps", "codegen", "navigate", "answer", "index", "impact"}
RERANK_PROVIDERS = {"none", "embedding", "nli"}
# Типы артефактов, для которых допустима политика change set (совпадает с
# build_index.ARTIFACT_TYPES и `catalog.jsonl#type`).
POLICY_TYPES = {"FR", "NFR", "BR", "US", "UC", "TC", "ADR", "C4", "DOMAIN", "GATES", "THREAT"}
# Явные связи traceability плюс производное ребро `references` из refs
# (build_index.derived_edges): оба вида встречаются в graph.jsonl.
POLICY_EDGE_TYPES = set(RELATION_TYPES) | {"references"}
POLICY_SEVERITIES = ("must", "review")
POLICY_DIRECTIONS = {"in", "out"}


def load(path: Path, root: Path, report: Report) -> dict | None:
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        report.error(rel(path, root), f"не UTF-8: {exc}")
        return None
    try:
        doc = yaml.load(text, Loader=UniqueKeyLoader)
    except yaml.YAMLError as exc:
        report.error(rel(path, root), f"YAML: {exc}".replace("\n", " "))
        return None
    if not isinstance(doc, dict):
        report.error(rel(path, root), "ожидается mapping в корне")
        return None
    return doc


def check_link(base: Path, root: Path, file_rel: str, label: str, value, report: Report) -> bool:
    """Проверяет, что значение links/query — существующий путь внутри корня."""
    if not isinstance(value, str) or not value.strip():
        report.error(file_rel, f"{label}: ожидается непустой путь")
        return False
    target = resolve_inside(base, value, root)
    if target is None:
        report.error(file_rel, f"{label}: путь выходит за корень проекта — {value}")
        return False
    if not target.exists():
        report.error(file_rel, f"{label}: путь не найден — {value}")
        return False
    return True


def check_targets(base: Path, root: Path, file_rel: str, targets, report: Report) -> int:
    if targets is None:
        return 0
    if not isinstance(targets, list):
        report.error(file_rel, "targets: ожидается список glob-шаблонов")
        return 0
    checked = 0
    for pattern in targets:
        if not isinstance(pattern, str) or not pattern.strip():
            report.error(file_rel, "targets: ожидается непустая строка шаблона")
            continue
        matches = list(base.glob(pattern))
        if not matches:
            report.error(file_rel, f"targets: шаблон не даёт совпадений — {pattern}")
            continue
        for match in matches:
            try:
                match.resolve().relative_to(root.resolve())
            except ValueError:
                report.error(file_rel, f"targets: совпадение вне корня проекта — {match}")
                continue
            checked += 1
    return checked


def check_fragments(file_rel: str, fragments, report: Report) -> int:
    if not isinstance(fragments, dict):
        report.error(file_rel, "fragments: ожидается mapping")
        return 0
    strategy = fragments.get("strategy")
    if strategy not in STRATEGIES:
        report.error(file_rel, f"fragments.strategy: {strategy!r} не из {sorted(STRATEGIES)}")
    units = fragments.get("units")
    if not isinstance(units, list) or not units:
        report.error(file_rel, "fragments.units: ожидается непустой список")
        return 0
    for index, unit in enumerate(units):
        label = f"fragments.units[{index}]"
        if not isinstance(unit, dict):
            report.error(file_rel, f"{label}: ожидается mapping")
            continue
        extra = set(unit) - UNIT_KEYS
        if extra:
            report.error(file_rel, f"{label}: неизвестные поля {sorted(extra)}")
        if unit.get("kind") not in KINDS:
            report.error(file_rel, f"{label}.kind: {unit.get('kind')!r} не из {sorted(KINDS)}")
        for key in ("pointer",):
            value = unit.get(key)
            if value is not None and (not isinstance(value, str) or not value.startswith("/")):
                report.error(file_rel, f"{label}.{key}: ожидается JSON Pointer, начинающийся с '/'")
        for value in unit.get("pointers") or []:
            if not isinstance(value, str) or not value.startswith("/"):
                report.error(file_rel, f"{label}.pointers: ожидается JSON Pointer, начинающийся с '/'")
        level = unit.get("level")
        if level is not None and (not isinstance(level, int) or not 1 <= level <= 6):
            report.error(file_rel, f"{label}.level: ожидается целое 1..6")
    return len(units)


def check_index(base: Path, file_rel: str, index, report: Report) -> int:
    """Проверяет `index.artifacts`: glob-шаблоны, стратегии и типы."""
    if index is None:
        return 0
    if not isinstance(index, dict):
        report.error(file_rel, "index: ожидается mapping")
        return 0
    artifacts = index.get("artifacts")
    if not isinstance(artifacts, list) or not artifacts:
        report.error(file_rel, "index.artifacts: ожидается непустой список")
        return 0
    checked = 0
    raw_excludes = index.get("exclude")
    configured: list[str] = []
    if raw_excludes is not None:
        if not isinstance(raw_excludes, list):
            report.error(file_rel, "index.exclude: ожидается список")
        else:
            for position, value in enumerate(raw_excludes):
                if not isinstance(value, str) or not value.strip():
                    report.error(file_rel, f"index.exclude[{position}]: ожидается непустая строка")
                else:
                    configured.append(value)
    excludes = tuple(DEFAULT_INDEX_EXCLUDE) + tuple(configured)
    for position, entry in enumerate(artifacts):
        label = f"index.artifacts[{position}]"
        if isinstance(entry, str):
            pattern, strategy, kind = entry, None, None
        elif isinstance(entry, dict):
            pattern = entry.get("pattern")
            strategy = entry.get("strategy")
            kind = entry.get("type")
            extra = set(entry) - {"pattern", "strategy", "type", "optional"}
            if extra:
                report.error(file_rel, f"{label}: неизвестные поля {sorted(extra)}")
        else:
            report.error(file_rel, f"{label}: ожидается строка или mapping")
            continue
        if not isinstance(pattern, str) or not pattern.strip():
            report.error(file_rel, f"{label}.pattern: ожидается непустая строка")
            continue
        if not pattern_is_safe(pattern):
            report.error(file_rel, f"{label}.pattern: шаблон выходит за пределы каталога — {pattern}")
            continue
        if strategy is not None and strategy not in STRATEGIES:
            report.error(file_rel, f"{label}.strategy: {strategy!r} не из {sorted(STRATEGIES)}")
        if kind is not None and (not isinstance(kind, str) or not TYPE_RE.match(kind)):
            report.error(file_rel, f"{label}.type: {kind!r} не соответствует ^[A-Z][A-Za-z0-9_-]*$")
        matches = index_pattern_matches(base, pattern, excludes)
        if not matches and not (isinstance(entry, dict) and entry.get("optional")):
            report.error(file_rel, f"{label}: ни один файл не попадает в индекс по шаблону — {pattern}")
        checked += 1
    return checked


def check_enums(file_rel: str, enums, report: Report) -> None:
    if enums is None:
        return
    if not isinstance(enums, dict):
        report.error(file_rel, "enums: ожидается mapping")
        return
    for key, values in enums.items():
        if not isinstance(values, list) or not values:
            report.error(file_rel, f"enums.{key}: ожидается непустой список")
            continue
        for value in values:
            if not isinstance(value, str) or not value.strip():
                report.error(file_rel, f"enums.{key}: значения должны быть непустыми строками")


def check_fields(file_rel: str, fields, report: Report) -> None:
    if fields is None:
        return
    if not isinstance(fields, dict):
        report.error(file_rel, "fields: ожидается mapping")
        return
    for key, value in fields.items():
        if not isinstance(value, dict):
            report.error(file_rel, f"fields.{key}: ожидается mapping")
            continue
        if not isinstance(value.get("source"), str) or not value["source"].strip():
            report.error(file_rel, f"fields.{key}.source: ожидается непустая строка")


def check_eval_config(file_rel: str, doc: dict, report: Report) -> int:
    """Проверяет eval_stopwords, eval_weights, topics и бюджеты eval."""
    checked = 0
    stopwords = doc.get("eval_stopwords")
    if stopwords is not None:
        if not isinstance(stopwords, list):
            report.error(file_rel, "eval_stopwords: ожидается список строк")
        else:
            for index, word in enumerate(stopwords):
                if not isinstance(word, str) or not word.strip():
                    report.error(file_rel, f"eval_stopwords[{index}]: ожидается непустая строка")
                elif word != word.lower():
                    report.warn(file_rel, f"eval_stopwords[{index}]: {word!r} не в нижнем регистре")
                else:
                    checked += 1
    weights = doc.get("eval_weights")
    if weights is not None:
        if not isinstance(weights, dict):
            report.error(file_rel, "eval_weights: ожидается mapping вид-фрагмента → вес")
        else:
            for kind, value in weights.items():
                if not isinstance(value, (int, float)) or isinstance(value, bool) or value <= 0:
                    report.error(file_rel, f"eval_weights.{kind}: ожидается число > 0, получено {value!r}")
                elif kind not in KINDS:
                    report.warn(file_rel, f"eval_weights.{kind}: неизвестный вид фрагмента — вес не применяется")
                else:
                    checked += 1
    intents = doc.get("eval_intents")
    if intents is not None:
        if not isinstance(intents, list):
            report.error(file_rel, "eval_intents: ожидается список правил")
        else:
            for index, rule in enumerate(intents):
                label = f"eval_intents[{index}]"
                if not isinstance(rule, dict):
                    report.error(file_rel, f"{label}: ожидается mapping")
                    continue
                name = rule.get("name")
                if not isinstance(name, str) or not INTENT_NAME_RE.match(name):
                    report.error(file_rel, f"{label}.name: ожидается kebab-case имя, получено {name!r}")
                terms = rule.get("terms")
                if not isinstance(terms, list) or not terms:
                    report.error(file_rel, f"{label}.terms: ожидается непустой список строк")
                else:
                    for term_index, term in enumerate(terms):
                        if not isinstance(term, str) or not term.strip():
                            report.error(file_rel, f"{label}.terms[{term_index}]: ожидается непустая строка")
                types = rule.get("artifact_types")
                if not isinstance(types, list) or not types:
                    report.error(file_rel, f"{label}.artifact_types: ожидается непустой список строк")
                else:
                    for type_index, item in enumerate(types):
                        if not isinstance(item, str) or not item.strip():
                            report.error(file_rel, f"{label}.artifact_types[{type_index}]: ожидается непустая строка")
                kinds = rule.get("kinds")
                if kinds is not None:
                    if not isinstance(kinds, list):
                        report.error(file_rel, f"{label}.kinds: ожидается список строк")
                    else:
                        for kind_index, kind in enumerate(kinds):
                            if not isinstance(kind, str) or not kind.strip():
                                report.error(file_rel, f"{label}.kinds[{kind_index}]: ожидается непустая строка")
                require_overlap = rule.get("require_overlap")
                if require_overlap is not None and not isinstance(require_overlap, bool):
                    report.error(file_rel, f"{label}.require_overlap: ожидается boolean")
                max_fragments = rule.get("max_fragments")
                if max_fragments is not None and (
                    not isinstance(max_fragments, int)
                    or isinstance(max_fragments, bool)
                    or not 1 <= max_fragments <= 2
                ):
                    report.error(
                        file_rel,
                        f"{label}.max_fragments: ожидается целое 1..2, получено {max_fragments!r}",
                    )
                checked += 1
    topics = doc.get("topics")
    if topics is not None:
        if not isinstance(topics, list):
            report.error(file_rel, "topics: ожидается список тем")
        else:
            for index, topic in enumerate(topics):
                if not isinstance(topic, str) or not TOPIC_RE.match(topic):
                    report.error(file_rel, f"topics[{index}]: ожидается kebab-case тема, получено {topic!r}")
                else:
                    checked += 1
    budgets = doc.get("eval_budgets")
    if budgets is not None:
        if not isinstance(budgets, dict):
            report.error(file_rel, "eval_budgets: ожидается mapping")
        else:
            for name, value in budgets.items():
                if not isinstance(value, int) or isinstance(value, bool) or value < 1:
                    report.error(file_rel, f"eval_budgets.{name}: ожидается целое >= 1, получено {value!r}")
                elif name not in BUDGET_KEYS:
                    report.warn(file_rel, f"eval_budgets.{name}: неизвестный бюджет — eval его не читает")
                else:
                    checked += 1
    rerank = doc.get("rerank")
    if rerank is not None:
        if not isinstance(rerank, dict):
            report.error(file_rel, "rerank: ожидается mapping")
        else:
            extra = set(rerank) - {"enabled", "provider", "model"}
            if extra:
                report.error(file_rel, f"rerank: неизвестные поля {sorted(extra)}")
            if not isinstance(rerank.get("enabled", False), bool):
                report.error(file_rel, "rerank.enabled: ожидается boolean")
            if rerank.get("provider", "none") not in RERANK_PROVIDERS:
                report.error(file_rel, f"rerank.provider: {rerank.get('provider')!r} не из {sorted(RERANK_PROVIDERS)}")
            model = rerank.get("model")
            if model is not None and (not isinstance(model, str) or not model.strip()):
                report.error(file_rel, f"rerank.model: ожидается непустая строка или null, получено {model!r}")
            checked += 1
    if weights or budgets:
        print(
            f"INFO contract={file_rel} eval_weights={len(weights or {})} "
            f"budgets={len(budgets or {})} stopwords={len(stopwords or [])}"
        )
    return checked


def check_impact_policy(file_rel: str, doc: dict, is_root: bool, report: Report) -> int:
    """Проверяет `impact_policy`: типы артефактов, направления и типы рёбер."""
    policy = doc.get("impact_policy")
    if policy is None:
        if is_root:
            report.warn(file_rel, "contract.policy_missing: impact_policy не задана — change set в raw-режиме")
        return 0
    if not is_root:
        report.error(file_rel, "impact_policy: допустима только в корневом specs/_contract.yaml")
        return 0
    if not isinstance(policy, dict) or not policy:
        report.error(file_rel, "impact_policy: ожидается непустой mapping тип → {must, review}")
        return 0
    rules = 0
    for record_type, entry in policy.items():
        label = f"impact_policy.{record_type}"
        if record_type not in POLICY_TYPES:
            report.error(
                file_rel,
                f"{label}: contract.policy_unknown type={record_type!r} — ожидается тип из {sorted(POLICY_TYPES)}",
            )
            continue
        if not isinstance(entry, dict) or not entry:
            report.error(file_rel, f"{label}: ожидается непустой mapping с must/review")
            continue
        extra = set(entry) - set(POLICY_SEVERITIES)
        if extra:
            report.error(file_rel, f"{label}: неизвестные уровни {sorted(extra)}")
            continue
        for severity in POLICY_SEVERITIES:
            items = entry.get(severity)
            if items is None:
                continue
            if not isinstance(items, list) or not items:
                report.error(file_rel, f"{label}.{severity}: ожидается непустой список связей")
                continue
            for index, rule in enumerate(items):
                rule_label = f"{label}.{severity}[{index}]"
                if not isinstance(rule, dict):
                    report.error(file_rel, f"{rule_label}: ожидается mapping {{direction, edge}}")
                    continue
                extra_keys = set(rule) - {"direction", "edge"}
                if extra_keys:
                    report.error(file_rel, f"{rule_label}: неизвестные поля {sorted(extra_keys)}")
                    continue
                direction = rule.get("direction")
                edge = rule.get("edge")
                if direction not in POLICY_DIRECTIONS:
                    report.error(
                        file_rel,
                        f"{rule_label}.direction: ожидается in|out, получено {direction!r}",
                    )
                    continue
                if edge not in POLICY_EDGE_TYPES:
                    report.error(
                        file_rel,
                        f"{rule_label}.edge: contract.policy_unknown type={record_type} edge={edge!r} — "
                        f"ожидается тип из {sorted(POLICY_EDGE_TYPES)}",
                    )
                    continue
                rules += 1
    print(f"INFO contract={file_rel} contract.policy types={len(policy)} rules={rules}")
    return rules


def check_contract(path: Path, doc: dict, root: Path, report: Report) -> int:
    file_rel = rel(path, root)
    base = path.parent
    report.checked += 1
    links_checked = 0

    if doc.get("schema") != 1:
        report.error(file_rel, f"schema: ожидается 1, получено {doc.get('schema')!r}")
    for key in ("type", "dir", "fragments", "links"):
        if key not in doc:
            report.error(file_rel, f"отсутствует обязательное поле {key!r}")
    if not isinstance(doc.get("type"), str) or not TYPE_RE.match(doc["type"] or ""):
        report.error(file_rel, f"type: {doc.get('type')!r} не соответствует ^[A-Z][A-Za-z0-9_-]*$")
    if doc.get("dir") != rel(base, root):
        report.error(file_rel, f"dir: {doc.get('dir')!r} не совпадает с фактическим каталогом {rel(base, root)!r}")

    pattern = doc.get("id_pattern")
    if pattern is not None:
        if not isinstance(pattern, str):
            report.error(file_rel, "id_pattern: ожидается строка")
        else:
            try:
                re.compile(pattern)
            except re.error as exc:
                report.error(file_rel, f"id_pattern: не компилируется — {exc}")

    template = doc.get("template")
    if template is not None and check_link(base, root, file_rel, "template", template, report):
        links_checked += 1
    links_checked += check_targets(base, root, file_rel, doc.get("targets"), report)
    unit_count = check_fragments(file_rel, doc.get("fragments"), report)
    index_entries = check_index(base, file_rel, doc.get("index"), report)
    check_enums(file_rel, doc.get("enums"), report)
    check_fields(file_rel, doc.get("fields"), report)
    check_eval_config(file_rel, doc, report)
    is_root = path.resolve() == (root / "specs/_contract.yaml").resolve()
    check_impact_policy(file_rel, doc, is_root, report)
    impact_nodes = doc.get("impact_nodes")
    if impact_nodes is not None:
        if not is_root:
            report.error(file_rel, "impact_nodes: допустим только в корневом specs/_contract.yaml")
        elif not isinstance(impact_nodes, int) or isinstance(impact_nodes, bool) or impact_nodes < 1:
            report.error(file_rel, f"impact_nodes: ожидается целое >= 1, получено {impact_nodes!r}")
        else:
            print(f"INFO contract={file_rel} impact_nodes={impact_nodes}")

    query = doc.get("query") or {}
    if not isinstance(query, dict):
        report.error(file_rel, "query: ожидается mapping")
    else:
        if "owner" in query and check_link(root, root, file_rel, "query.owner", query["owner"], report):
            links_checked += 1
        for value in query.get("read_first") or []:
            if check_link(root, root, file_rel, "query.read_first", value, report):
                links_checked += 1
        budget = query.get("budget")
        if budget is not None and (not isinstance(budget, int) or budget < 1):
            report.error(file_rel, f"query.budget: ожидается целое >= 1, получено {budget!r}")

    links = doc.get("links")
    if not isinstance(links, dict):
        report.error(file_rel, "links: ожидается mapping")
    else:
        for key in LINK_REQUIRED:
            if key not in links:
                report.error(file_rel, f"links: отсутствует обязательная ссылка {key!r}")
        for label, value in links.items():
            if check_link(base, root, file_rel, f"links.{label}", value, report):
                links_checked += 1

    print(f"INFO contract={file_rel} type={doc.get('type')} fragments={unit_count} index={index_entries}")
    return links_checked


def main() -> int:
    root = cli_root()
    report = Report("контракты каталогов")
    links = 0
    paths = sorted(root.glob("specs/**/_contract.yaml"))
    fix_log("contract-links start", root=root, contracts=len(paths), budget_keys=len(BUDGET_KEYS))
    if not (root / "specs/_contract.yaml").exists():
        report.error("specs/", "корневой контракт _contract.yaml не найден")
    for path in paths:
        doc = load(path, root, report)
        if doc is not None:
            links += check_contract(path, doc, root, report)
    print(f"INFO checked contracts={report.checked} links={links}")
    code = report.finish()
    fix_log("contract-links done", code=code, errors=len(report.errors), warnings=len(report.warnings))
    return code


if __name__ == "__main__":
    sys.exit(main())
