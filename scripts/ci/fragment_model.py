#!/usr/bin/env python3
"""Структурная модель фрагментов артефактов specs/.

Фрагмент — структурный узел артефакта (секция, сценарий, критерий приёмки,
операция контракта, строка таблицы), а не фиксированное символьное окно:
границы берутся из AST YAML, разметки Gherkin/Markdown или OpenAPI/AsyncAPI.

Стратегия фрагментации задаётся `_contract.yaml` каталога; при её отсутствии
или неразобранном файле используется fallback `kind: file`.
"""

from __future__ import annotations

import hashlib
import os
import re
import sys
from pathlib import Path

from _yaml import yaml

from _common import fix_log, plain_cell, preview, rel, slugify, term_dictionary, tokens_of
from spec_model import (
    collect_artifacts,
    collect_contracts,
    find_ids,
    load_contracts,
    status_column,
    table_records,
)

ROOT_DOCS = (
    ("specs/vision.md", "VISION"),
    ("specs/glossary.md", "GLOSSARY"),
    ("specs/known-issues.md", "KI"),
    ("specs/open-questions.md", "TBD"),
)
GAP_RE = re.compile(r"^(?:TBD-[A-Za-z0-9-]+|KI-\d{3})$")
REGISTRY_RE = re.compile(r"^(?:VF\d+(?:\.\d+)?|G\d+|P\d+|D\d+|A\d+)$")
HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*$")
SCENARIO_RE = re.compile(r"^\s*(?:Сценарий|Scenario|Пример|Example)\s*:\s*(.+)$")
RULE_RE = re.compile(r"^\s*(?:Правило|Rule)\s*:\s*(.+)$")
BACKGROUND_RE = re.compile(r"^\s*(?:Предыстория|Background)\s*:?\s*(.*)$")
TAG_RE = re.compile(r"^\s*@")
SEPARATOR_CELL = re.compile(r"^:?-{2,}:?$")
PREFIX_RE = re.compile(r"^(?:REQ-FR|REQ-NFR|US|UC|TC|BR|ADR)-")


def debug(message: str, **fields) -> None:
    """Диагностика извлечения: только при LOG_LEVEL=debug или DEBUG_FIX=1."""
    if os.environ.get("LOG_LEVEL", "").lower() != "debug" and not os.environ.get("DEBUG_FIX"):
        return
    details = " ".join(f"{key}={value}" for key, value in fields.items())
    print(f"[fragments] {message}{' ' + details if details else ''}", file=sys.stderr)


def identifier(value: str) -> str:
    """Ключ фрагмента из идентификатора: регистр и точки сохраняются."""
    cleaned = re.sub(r"[^\w.-]+", "-", value, flags=re.UNICODE).strip("-")
    return cleaned or "fragment"


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def contract_for(contracts: dict[str, dict], path_rel: str) -> dict:
    return contracts.get(str(Path(path_rel).parent.as_posix()), {})


def lines_of(path: Path) -> list[str]:
    return path.read_text(encoding="utf-8").splitlines()


def make_fragment(
    path: Path,
    root: Path,
    artifact: str,
    lines: list[str],
    kind: str,
    fid: str,
    start: int,
    end: int,
    refs: list[str] | None = None,
) -> dict:
    start = max(1, min(start, len(lines)))
    end = max(start, min(end, len(lines)))
    text = "\n".join(lines[start - 1 : end])
    found = [value for value in find_ids(text) if value != artifact]
    if refs:
        found.extend(refs)
    gaps = sorted({value for value in found if GAP_RE.match(value)})
    terms, terms_total, terms_capped = term_dictionary(text)
    if terms_capped:
        debug("terms_capped", key=f"{artifact}#{fid}", terms_total=terms_total, capped=terms_capped)
    return {
        "key": f"{artifact}#{fid}",
        "artifact": artifact,
        "kind": kind,
        "path": rel(path, root),
        "lines": [start, end],
        "sha": sha256_text(text),
        "terms": terms,
        "terms_total": terms_total,
        "terms_capped": terms_capped,
        "preview": preview(text),
        "refs": sorted(set(found)),
        "gaps": gaps,
        "tokens": tokens_of(text),
    }


def fallback_fragments(path: Path, root: Path, artifact: str, reason: str) -> list[dict]:
    lines = lines_of(path)
    debug("fallback", artifact=artifact, reason=reason)
    if not lines:
        return []
    return [make_fragment(path, root, artifact, lines, "file", "file", 1, len(lines))]


# --- DSL / block / DMN (монолитные архитектурные форматы) -------------------

DSL_DEF_RE = re.compile(
    r'^\s*(?:(?P<var>[A-Za-z_]\w*)\s*=\s*)?'
    r'(?P<kind>person|softwareSystem|container|component|deploymentNode)\s+"(?P<name>[^"]*)"'
)
DSL_GROUP_RE = re.compile(r'^\s*group\s+"(?P<name>[^"]*)"\s*\{')
DSL_VIEW_RE = re.compile(
    r'^\s*(?P<kind>systemContext|container|component|deployment)\s+\S*\s*"(?P<name>[^"]*)"\s*\{'
)
DSL_ENV_RE = re.compile(r'^\s*deploymentEnvironment\s+"(?P<name>[^"]*)"\s*\{')
DSL_REL_RE = re.compile(r'^\s*(?P<src>[A-Za-z_]\w*)\s*->\s*(?P<dst>[A-Za-z_]\w*)')

PUML_DEF_RE = re.compile(
    r'^\s*(?P<kind>package|class|enum|interface|abstract|state|participant|actor|'
    r'database|component|node|rectangle|cloud|queue|usecase)\s+(?P<name>[^\s{]+)'
)
PUML_MSG_RE = re.compile(
    r'^\s*(?:\[\*\]|[A-Za-z_][\w-]*)\s*(?:->|-->|<-|<--)\s*(?:\[\*\]|[A-Za-z_][\w-]*)\s*:'
)
PUML_NOTE_RE = re.compile(r'^\s*(?:hnote|rnote|note)\b')
PUML_END_NOTE_RE = re.compile(r'^\s*end\s*(?:h|r)?note\b')
DBML_DEF_RE = re.compile(r'^\s*(?P<kind>Table|Enum|Ref|Project|TableGroup)\s+(?P<name>[^\s{]+)')
DBML_REF_RE = re.compile(
    r'^\s*Ref(?:<[^>]*>)?(?:\s+[\w-]+)?\s*:\s*(?P<left>[^\s<>]+)\s*[<>-]+\s*(?P<right>[^\s<>]+)'
)
DMN_DECISION_RE = re.compile(r"<decision\b[^>]*/>|<decision\b[^>]*>.*?</decision>", re.S)

QUOTED_RE = re.compile(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'')


def _code_of(line: str) -> str:
    """Строка без строковых литералов и комментариев — для подсчёта скобок."""
    text = QUOTED_RE.sub('""', line)
    if text.lstrip().startswith("'"):
        return ""
    return text.split("//", 1)[0]


def _block_end(lines: list[str], start: int) -> int:
    """Конец блока по балансу скобок; start — 0-based индекс строки."""
    depth = 0
    opened = False
    for index in range(start, len(lines)):
        for char in _code_of(lines[index]):
            if char == "{":
                depth += 1
                opened = True
            elif char == "}":
                depth -= 1
        if opened and depth <= 0:
            return index + 1
    return len(lines)


def _trim_end(lines: list[str], start: int, end: int) -> int:
    """Отбрасывает хвостовые пустые строки и комментарии из диапазона фрагмента."""
    end = min(end, len(lines))
    while end > start and (not lines[end - 1].strip() or lines[end - 1].lstrip().startswith("#")):
        end -= 1
    return max(start, end)


def _unique_key(used: set[str], key: str) -> str:
    candidate = key
    suffix = 2
    while candidate in used:
        candidate = f"{key}-{suffix}"
        suffix += 1
    used.add(candidate)
    return candidate


def _dsl_fragments(path: Path, root: Path, artifact: str) -> list[dict]:
    lines = lines_of(path)
    fragments: list[dict] = []
    used: set[str] = set()
    first_definition = len(lines)
    for index, line in enumerate(lines):
        match = DSL_DEF_RE.match(line)
        group = DSL_GROUP_RE.match(line)
        view = DSL_VIEW_RE.match(line)
        env = DSL_ENV_RE.match(line)
        if not (match or group or view or env):
            continue
        first_definition = min(first_definition, index)
        if match:
            kind = "element"
            label = match.group("var") or match.group("name")
        elif view:
            kind = "view"
            label = view.group("name")
        elif env:
            kind = "view"
            label = env.group("name")
        else:
            kind = "section"
            label = group.group("name")
        end = _block_end(lines, index) if "{" in line else index + 1
        key = _unique_key(used, f"{kind}-{slugify(label)}")
        fragments.append(make_fragment(path, root, artifact, lines, kind, key, index + 1, end))
    relationship_runs: list[tuple[int, int, str]] = []
    index = 0
    while index < len(lines):
        rel = DSL_REL_RE.match(lines[index])
        if not rel:
            index += 1
            continue
        start = index
        source = rel.group("src")
        while index + 1 < len(lines):
            follow = DSL_REL_RE.match(lines[index + 1])
            if not follow or follow.group("src") != source:
                break
            index += 1
        relationship_runs.append((start, index, source))
        index += 1
    for start, end, source in relationship_runs:
        key = _unique_key(used, f"relationships-{slugify(source)}")
        fragments.append(make_fragment(path, root, artifact, lines, "relationship", key, start + 1, end + 1))
    if first_definition > 0:
        fragments.insert(0, make_fragment(path, root, artifact, lines, "header", "header", 1, min(first_definition, len(lines))))
    return fragments or fallback_fragments(path, root, artifact, "dsl:empty")


def _puml_fragments(path: Path, root: Path, artifact: str) -> list[dict]:
    lines = lines_of(path)
    fragments: list[dict] = []
    used: set[str] = set()
    first_structured = len(lines)
    index = 0
    while index < len(lines):
        line = lines[index]
        match = PUML_DEF_RE.match(line)
        if match:
            first_structured = min(first_structured, index)
            end = _block_end(lines, index) if "{" in line else index + 1
            kind = "table" if match.group("kind") == "class" else "section"
            key = _unique_key(used, f"{kind}-{slugify(match.group('name'))}")
            fragments.append(make_fragment(path, root, artifact, lines, kind, key, index + 1, end))
            index = end
            continue
        if PUML_NOTE_RE.match(line):
            first_structured = min(first_structured, index)
            start = index
            # Многострочная заметка не содержит `:` и строкового литерала;
            # `note "…" as N1` — однострочная плавающая заметка.
            multiline = ":" not in line and '"' not in line
            if multiline:
                index += 1
                while index < len(lines) and not PUML_END_NOTE_RE.match(lines[index]):
                    index += 1
                end = min(index + 1, len(lines))
            else:
                end = index + 1
            key = _unique_key(used, f"note-{start + 1}")
            fragments.append(make_fragment(path, root, artifact, lines, "section", key, start + 1, end))
            index = end
            continue
        if PUML_MSG_RE.match(line):
            first_structured = min(first_structured, index)
            start = index
            while index + 1 < len(lines) and PUML_MSG_RE.match(lines[index + 1]):
                index += 1
            key = _unique_key(used, f"messages-{start + 1}")
            fragments.append(make_fragment(path, root, artifact, lines, "relationship", key, start + 1, index + 1))
        index += 1
    if first_structured > 0:
        fragments.insert(
            0,
            make_fragment(path, root, artifact, lines, "header", "header", 1, min(first_structured, len(lines))),
        )
    return fragments or fallback_fragments(path, root, artifact, "puml:empty")


def _ttl_fragments(path: Path, root: Path, artifact: str) -> list[dict]:
    lines = lines_of(path)
    fragments: list[dict] = []
    used: set[str] = set()
    start = 0
    for index in range(len(lines) + 1):
        blank = index == len(lines) or not lines[index].strip()
        if not blank:
            continue
        if start >= index:
            start = index + 1
            continue
        block = [line for line in lines[start:index] if line.strip() and not line.lstrip().startswith("#")]
        if block:
            subject = re.split(r"\s", block[0].strip(), maxsplit=1)[0]
            key = _unique_key(used, f"section-{slugify(subject)}")
            fragments.append(make_fragment(path, root, artifact, lines, "section", key, start + 1, index))
        start = index + 1
    return fragments or fallback_fragments(path, root, artifact, "ttl:empty")


def _dbml_fragments(path: Path, root: Path, artifact: str) -> list[dict]:
    lines = lines_of(path)
    fragments: list[dict] = []
    used: set[str] = set()
    index = 0
    while index < len(lines):
        ref = DBML_REF_RE.match(lines[index])
        if ref:
            key = _unique_key(used, f"relationship-{slugify(ref.group('left'))}-{slugify(ref.group('right'))}")
            fragments.append(make_fragment(path, root, artifact, lines, "relationship", key, index + 1, index + 1))
            index += 1
            continue
        match = DBML_DEF_RE.match(lines[index])
        if not match:
            index += 1
            continue
        end = _block_end(lines, index) if "{" in lines[index] else index + 1
        kind = "table" if match.group("kind") in {"Table", "Enum"} else "section"
        key = _unique_key(used, f"{kind}-{slugify(match.group('name'))}")
        fragments.append(make_fragment(path, root, artifact, lines, kind, key, index + 1, end))
        index = end
    return fragments or fallback_fragments(path, root, artifact, "dbml:empty")


def _node_scalar(node, field: str) -> str | None:
    if not isinstance(node, yaml.MappingNode):
        return None
    for key, value in node.value:
        if isinstance(key, yaml.ScalarNode) and key.value == field and isinstance(value, yaml.ScalarNode):
            return value.value
    return None


def _yaml_block_kind(top_key: str) -> str:
    return {
        "events": "event",
        "cascades": "event",
        "gates": "gate",
        "threats": "threat",
    }.get(top_key, "section")


def _yaml_node_fragments(path: Path, root: Path, artifact: str) -> list[dict]:
    text = "\n".join(lines_of(path))
    try:
        node = yaml.compose(text, Loader=yaml.SafeLoader)
    except yaml.YAMLError:
        node = None
    if not isinstance(node, yaml.MappingNode):
        return fallback_fragments(path, root, artifact, "yaml-node:root")
    lines = lines_of(path)
    fragments: list[dict] = []
    used: set[str] = set()
    first_structured = len(lines)
    for key_node, value_node in node.value:
        if not isinstance(key_node, yaml.ScalarNode):
            continue
        top_key = key_node.value
        if isinstance(value_node, yaml.SequenceNode):
            for item in value_node.value:
                if not isinstance(item, yaml.MappingNode):
                    continue
                start = item.start_mark.line + 1
                end = _trim_end(lines, start, max(start, item.end_mark.line))
                label = _node_scalar(item, "id") or _node_scalar(item, "name") or f"{top_key}-{start}"
                kind = _yaml_block_kind(top_key)
                key = _unique_key(used, f"{kind}-{slugify(label)}")
                fragments.append(make_fragment(path, root, artifact, lines, kind, key, start, end))
                first_structured = min(first_structured, start - 1)
        elif isinstance(value_node, yaml.MappingNode):
            start = value_node.start_mark.line + 1
            end = _trim_end(lines, start, max(start, value_node.end_mark.line))
            kind = _yaml_block_kind(top_key)
            key = _unique_key(used, f"{kind}-{slugify(top_key)}")
            fragments.append(make_fragment(path, root, artifact, lines, kind, key, start, end))
            first_structured = min(first_structured, start - 1)
    if fragments and first_structured > 0:
        fragments.insert(0, make_fragment(path, root, artifact, lines, "header", "header", 1, first_structured))
    return fragments or fallback_fragments(path, root, artifact, "yaml-node:empty")


def _dmn_fragments(path: Path, root: Path, artifact: str) -> list[dict]:
    text = "\n".join(lines_of(path))
    lines = lines_of(path)
    fragments: list[dict] = []
    used: set[str] = set()
    for match in DMN_DECISION_RE.finditer(text):
        block = match.group(0)
        name = re.search(r'\bname="([^"]+)"', block)
        node_id = re.search(r'\bid="([^"]+)"', block)
        label = (name or node_id)
        key = _unique_key(used, f"decision-{slugify(label.group(1) if label else 'decision')}")
        start = text[: match.start()].count("\n") + 1
        end = start + block.count("\n")
        fragments.append(make_fragment(path, root, artifact, lines, "decision", key, start, end))
    return fragments or fallback_fragments(path, root, artifact, "dmn:empty")


def block_fragments(path: Path, root: Path, artifact: str) -> list[dict]:
    suffix = path.suffix.lower()
    if suffix == ".dsl":
        return _dsl_fragments(path, root, artifact)
    if suffix == ".puml":
        return _puml_fragments(path, root, artifact)
    if suffix == ".ttl":
        return _ttl_fragments(path, root, artifact)
    if suffix == ".dbml":
        return _dbml_fragments(path, root, artifact)
    if suffix in {".yaml", ".yml"}:
        return _yaml_node_fragments(path, root, artifact)
    return fallback_fragments(path, root, artifact, f"block:{suffix or 'none'}")


# --- YAML (FR/NFR/BR) -------------------------------------------------------


def map_get(node, key: str):
    if not isinstance(node, yaml.MappingNode):
        return None
    for key_node, value_node in node.value:
        if isinstance(key_node, yaml.ScalarNode) and key_node.value == key:
            return value_node
    return None


def pointer_get(node, pointer: str):
    if pointer in ("", "/"):
        return node
    current = node
    for raw in pointer.strip("/").split("/"):
        token = raw.replace("~1", "/").replace("~0", "~")
        if token == "*":
            return current
        if isinstance(current, yaml.MappingNode):
            current = map_get(current, token)
        elif isinstance(current, yaml.SequenceNode) and token.isdigit():
            index = int(token)
            current = current.value[index] if index < len(current.value) else None
        else:
            current = None
        if current is None:
            return None
    return current


def node_end_line(node) -> int:
    """Последняя строка (1-based) структурного узла."""
    if isinstance(node, yaml.MappingNode) and node.value:
        return max(node_end_line(value) for _, value in node.value)
    if isinstance(node, yaml.SequenceNode) and node.value:
        return max(node_end_line(item) for item in node.value)
    return max(node.start_mark.line, node.end_mark.line - 1) + 1


def node_span(node) -> tuple[int, int]:
    return node.start_mark.line + 1, node_end_line(node)


YAML_HEADER_BOUNDARY = {"/description", "/statement", "/source", "/acceptanceCriteria"}


def yaml_fragments(path: Path, root: Path, artifact: str, contract: dict) -> list[dict]:
    lines = lines_of(path)
    text = "\n".join(lines)
    try:
        document = yaml.compose(text, Loader=yaml.SafeLoader)
    except yaml.YAMLError as exc:
        debug("yaml: не разобран", artifact=artifact, error=str(exc).splitlines()[0])
        return fallback_fragments(path, root, artifact, "yaml-error")
    if not isinstance(document, yaml.MappingNode):
        return fallback_fragments(path, root, artifact, "yaml-not-mapping")

    units = (contract.get("fragments") or {}).get("units") or []
    produced: list[tuple[str, str, int, int]] = []
    boundary = len(lines) + 1
    for unit in units:
        kind = unit.get("kind")
        if kind == "header":
            continue
        if kind in {"description", "statement", "document"} and unit.get("pointer"):
            node = pointer_get(document, unit["pointer"])
            if node is not None:
                start, end = node_span(node)
                produced.append((kind, slugify(kind), start, end))
        elif kind == "criterion":
            sequence = pointer_get(document, unit.get("pointer", ""))
            if isinstance(sequence, yaml.SequenceNode):
                key_field = unit.get("key_field") or "id"
                for index, item in enumerate(sequence.value, start=1):
                    key_node = map_get(item, key_field)
                    label = key_node.value if isinstance(key_node, yaml.ScalarNode) else f"criterion-{index}"
                    start, end = node_span(item)
                    produced.append(("criterion", slugify(label), start, end))
        elif kind == "refs":
            pointers = unit.get("pointers") or ([unit["pointer"]] if unit.get("pointer") else [])
            for pointer in pointers:
                node = pointer_get(document, pointer)
                if node is None:
                    continue
                start, end = node_span(node)
                produced.append(("refs", f"refs-{slugify(pointer.strip('/').split('/')[-1])}", start, end))
        pointers = unit.get("pointers") or ([unit["pointer"]] if unit.get("pointer") else [])
        for pointer in pointers:
            if pointer in YAML_HEADER_BOUNDARY:
                node = pointer_get(document, pointer)
                if node is not None:
                    boundary = min(boundary, node_span(node)[0])

    fragments = [make_fragment(path, root, artifact, lines, "header", "header", 1, boundary - 1)]
    seen: dict[str, int] = {}
    for kind, fid, start, end in produced:
        count = seen.get(fid, 0)
        seen[fid] = count + 1
        unique = fid if count == 0 else f"{fid}-{count + 1}"
        fragments.append(make_fragment(path, root, artifact, lines, kind, unique, start, end))
    debug("yaml", artifact=artifact, fragments=len(fragments))
    return fragments


# --- Gherkin (US/TC) -------------------------------------------------------


def gherkin_blocks(lines: list[str]) -> list[dict]:
    blocks: list[dict] = []
    pending_tags: list[int] = []
    for number, line in enumerate(lines, start=1):
        if TAG_RE.match(line):
            pending_tags.append(number)
            continue
        match = SCENARIO_RE.match(line)
        kind = "scenario"
        if not match:
            match = RULE_RE.match(line)
            kind = "rule"
        if match:
            start = pending_tags[0] if pending_tags else number
            blocks.append({"kind": kind, "title": match.group(1).strip(), "start": start, "line": number})
            pending_tags = []
            continue
        match = BACKGROUND_RE.match(line)
        if match:
            blocks.append({"kind": "background", "title": match.group(1).strip() or "background", "start": number, "line": number})
            pending_tags = []
            continue
        if line.strip():
            pending_tags = []
    for index, block in enumerate(blocks):
        block["end"] = blocks[index + 1]["start"] - 1 if index + 1 < len(blocks) else len(lines)
    return blocks


def gherkin_fragments(path: Path, root: Path, artifact: str, contract: dict) -> list[dict]:
    lines = lines_of(path)
    if not lines:
        return []
    blocks = gherkin_blocks(lines)
    if not blocks:
        return fallback_fragments(path, root, artifact, "gherkin-no-scenarios")
    header_end = blocks[0]["start"] - 1
    fragments = [make_fragment(path, root, artifact, lines, "header", "header", 1, header_end)]
    seen: dict[str, int] = {}
    for block in blocks:
        fid = slugify(block["title"]) or block["kind"]
        count = seen.get(fid, 0)
        seen[fid] = count + 1
        unique = fid if count == 0 else f"{fid}-{count + 1}"
        fragments.append(
            make_fragment(path, root, artifact, lines, block["kind"], unique, block["start"], block["end"])
        )
    debug("gherkin", artifact=artifact, blocks=len(blocks))
    return fragments


# --- Markdown (ADR/glossary/vision/KI/TBD) ---------------------------------


def markdown_headings(lines: list[str]) -> list[tuple[int, int, str]]:
    headings: list[tuple[int, int, str]] = []
    in_fence = False
    for number, line in enumerate(lines, start=1):
        if line.strip().startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        match = HEADING_RE.match(line)
        if match:
            headings.append((number, len(match.group(1)), match.group(2)))
    return headings


def looks_like_id(value: str) -> bool:
    return bool(re.search(r"\d", value) or "-" in value or re.fullmatch(r"[A-Z][A-Za-z0-9]+", value))


def table_rows(lines: list[str], id_field: int) -> list[tuple[int, list[str]]]:
    rows: list[tuple[int, list[str]]] = []
    for number, line in enumerate(lines, start=1):
        stripped = line.strip()
        if not stripped.startswith("|"):
            continue
        cells = [cell.strip() for cell in stripped.strip("|").split("|")]
        if not cells or all(SEPARATOR_CELL.match(cell) for cell in cells if cell):
            continue
        if id_field >= len(cells):
            continue
        value = cells[id_field].strip("`*_ ").strip()
        if not value or value.upper() == "ID" or not looks_like_id(value):
            continue
        rows.append((number, cells))
    return rows


def markdown_fragments(path: Path, root: Path, artifact: str, contract: dict) -> list[dict]:
    lines = lines_of(path)
    if not lines:
        return []
    headings = markdown_headings(lines)
    units = (contract.get("fragments") or {}).get("units") or [{"kind": "header"}]
    headings_by_level = {level: [] for level in range(1, 7)}
    for number, level, title in headings:
        headings_by_level[level].append((number, title))

    fragments: list[dict] = []
    h1 = next((number for number, level, _ in headings if level == 1), None)
    if h1:
        following = [number for number, level, _ in headings if level > 1 and number > h1]
        header_end = (min(following) - 1) if following else len(lines)
        fragments.append(make_fragment(path, root, artifact, lines, "header", "header", h1, header_end))

    seen: dict[str, int] = {}
    for unit in units:
        kind = unit.get("kind")
        if kind == "heading":
            level = int(unit.get("level") or 2)
            for number, title in headings_by_level.get(level, []):
                later = [n for n, lv, _ in headings if n > number and lv <= level]
                end = (min(later) - 1) if later else len(lines)
                fid = slugify(title) or f"section-{number}"
                count = seen.get(fid, 0)
                seen[fid] = count + 1
                unique = fid if count == 0 else f"{fid}-{count + 1}"
                fragments.append(make_fragment(path, root, artifact, lines, "heading", unique, number, end))
        elif kind == "table-row":
            id_field = int(unit.get("id_field") or 0)
            for number, cells in table_rows(lines, id_field):
                fid = slugify(cells[id_field].strip("`*_ "))
                if not fid:
                    continue
                count = seen.get(fid, 0)
                seen[fid] = count + 1
                unique = fid if count == 0 else f"{fid}-{count + 1}"
                fragments.append(make_fragment(path, root, artifact, lines, "table-row", unique, number, number))
    debug("markdown", artifact=artifact, fragments=len(fragments))
    return fragments or fallback_fragments(path, root, artifact, "markdown-empty")


# --- Contracts (OpenAPI/AsyncAPI) -----------------------------------------


def compose_file(path: Path):
    try:
        return yaml.compose(path.read_text(encoding="utf-8"), Loader=yaml.SafeLoader)
    except yaml.YAMLError:
        return None


def scalar_field(node, key: str) -> str | None:
    value = map_get(node, key)
    return value.value if isinstance(value, yaml.ScalarNode) else None


def string_list(node, key: str) -> list[str]:
    value = map_get(node, key)
    if isinstance(value, yaml.SequenceNode):
        return [item.value for item in value.value if isinstance(item, yaml.ScalarNode)]
    return []


def channel_address(root_node, reference: str | None) -> str | None:
    if not reference or not reference.startswith("#/"):
        return None
    node = pointer_get(root_node, reference[1:])
    return scalar_field(node, "address") if node is not None else None


SERVICE_RE = re.compile(r"^\s*service\s+([A-Za-z_]\w*)\s*\{")
RPC_RE = re.compile(r"^\s*rpc\s+([A-Za-z_]\w*)\s*\(")
MESSAGE_RE = re.compile(r"^\s*message\s+([A-Za-z_]\w*)\s*\{")


def brace_span(lines: list[str], start: int) -> tuple[int, int]:
    """Границы блока по балансу фигурных скобок (1-based, включительно)."""
    depth = 0
    opened = False
    for number in range(start, len(lines) + 1):
        depth += lines[number - 1].count("{")
        depth -= lines[number - 1].count("}")
        opened = opened or "{" in lines[number - 1]
        if opened and depth <= 0:
            return start, number
    return start, len(lines)


def statement_span(lines: list[str], start: int) -> tuple[int, int]:
    for number in range(start, len(lines) + 1):
        if ";" in lines[number - 1]:
            return start, number
    return start, start


def proto_fragments(
    path: Path, root: Path, contract_id: str, entry: dict, lines: list[str]
) -> tuple[list[dict], list[dict]]:
    """Фрагменты gRPC-контракта: service/rpc → operations, message → messages."""
    requirements = list(entry.get("requirements") or [])
    declarations = [
        number
        for number, line in enumerate(lines, start=1)
        if SERVICE_RE.match(line) or MESSAGE_RE.match(line)
    ]
    contract_end = max(1, declarations[0] - 1) if declarations else len(lines)
    fragments = [
        make_fragment(path, root, contract_id, lines, "contract", "contract", 1, contract_end, requirements)
    ]
    operations: list[dict] = []
    service: str | None = None
    for number, line in enumerate(lines, start=1):
        service_match = SERVICE_RE.match(line)
        if service_match:
            service = service_match.group(1)
        rpc_match = RPC_RE.match(line)
        if rpc_match:
            name = rpc_match.group(1)
            start, end = statement_span(lines, number)
            fragments.append(
                make_fragment(path, root, contract_id, lines, "operation", identifier(name), start, end, requirements)
            )
            operations.append(
                {
                    "contract": contract_id,
                    "operation": name,
                    "method": "RPC",
                    "route": service or "",
                    "path": rel(path, root),
                    "lines": [start, end],
                    "requirements": requirements,
                    "key": f"{contract_id}#{identifier(name)}",
                    "tokens": tokens_of("\n".join(lines[start - 1 : end])),
                }
            )
        message_match = MESSAGE_RE.match(line)
        if message_match:
            name = message_match.group(1)
            start, end = brace_span(lines, number)
            fragments.append(
                make_fragment(path, root, contract_id, lines, "message", name, start, end, requirements)
            )
            operations.append(
                {
                    "contract": contract_id,
                    "operation": name,
                    "method": "MESSAGE",
                    "route": service or "",
                    "path": rel(path, root),
                    "lines": [start, end],
                    "requirements": requirements,
                    "key": f"{contract_id}#{name}",
                    "tokens": tokens_of("\n".join(lines[start - 1 : end])),
                }
            )
    debug("proto", contract=contract_id, fragments=len(fragments), operations=len(operations))
    return fragments, operations


def contract_fragments(
    path: Path, root: Path, contract_id: str, entry: dict, contract: dict
) -> tuple[list[dict], list[dict]]:
    lines = lines_of(path)
    if path.suffix == ".proto":
        return proto_fragments(path, root, contract_id, entry, lines)
    document = compose_file(path)
    if not isinstance(document, yaml.MappingNode):
        return fallback_fragments(path, root, contract_id, "contract-not-yaml"), []

    fragments: list[dict] = []
    operations: list[dict] = []
    requirements = list(entry.get("requirements") or [])

    is_openapi = map_get(document, "openapi") is not None
    marker = "paths" if is_openapi else "channels"
    marker_node = map_get(document, marker)
    contract_end = (marker_node.start_mark.line) if marker_node is not None else 1
    fragments.append(
        make_fragment(path, root, contract_id, lines, "contract", "contract", 1, max(1, contract_end), requirements)
    )

    if is_openapi:
        paths_node = map_get(document, "paths")
        if isinstance(paths_node, yaml.MappingNode):
            for path_node, item_node in paths_node.value:
                route = path_node.value
                if not isinstance(item_node, yaml.MappingNode):
                    continue
                for method_node, operation_node in item_node.value:
                    method = method_node.value
                    if method not in {"get", "post", "put", "patch", "delete", "head", "options"}:
                        continue
                    operation_id = scalar_field(operation_node, "operationId") or f"{method}-{route}"
                    reqs = sorted(set(requirements) | set(string_list(operation_node, "x-requirements")))
                    start, end = node_span(operation_node)
                    fragments.append(
                        make_fragment(path, root, contract_id, lines, "operation", identifier(operation_id), start, end, reqs)
                    )
                    operations.append(
                        {
                            "contract": contract_id,
                            "operation": operation_id,
                            "method": method.upper(),
                            "route": route,
                            "path": rel(path, root),
                            "lines": [start, end],
                            "requirements": reqs,
                            "key": f"{contract_id}#{identifier(operation_id)}",
                            "tokens": tokens_of("\n".join(lines[start - 1 : end])),
                        }
                    )
    else:
        operations_node = map_get(document, "operations")
        if isinstance(operations_node, yaml.MappingNode):
            for name_node, operation_node in operations_node.value:
                name = name_node.value
                channel_node = map_get(operation_node, "channel")
                reference = scalar_field(channel_node, "$ref") if channel_node is not None else None
                route = channel_address(document, reference) or ""
                reqs = sorted(set(requirements) | set(string_list(operation_node, "x-requirements")))
                start, end = node_span(operation_node)
                fragments.append(
                    make_fragment(path, root, contract_id, lines, "operation", identifier(name), start, end, reqs)
                )
                operations.append(
                    {
                        "contract": contract_id,
                        "operation": name,
                        "method": scalar_field(operation_node, "action") or "",
                        "route": route,
                        "path": rel(path, root),
                        "lines": [start, end],
                        "requirements": reqs,
                        "key": f"{contract_id}#{slugify(name)}",
                        "tokens": tokens_of("\n".join(lines[start - 1 : end])),
                    }
                )
        messages_node = pointer_get(document, "/components/messages")
        channels = {
            item.get("name"): item.get("channel")
            for item in entry.get("messages") or []
            if isinstance(item, dict)
        }
        if isinstance(messages_node, yaml.MappingNode):
            for name_node, message_node in messages_node.value:
                name = name_node.value
                reqs = sorted(set(requirements) | set(string_list(message_node, "x-requirements")))
                start, end = node_span(message_node)
                fragments.append(
                    make_fragment(path, root, contract_id, lines, "message", name, start, end, reqs)
                )
                operations.append(
                    {
                        "contract": contract_id,
                        "operation": name,
                        "method": "MESSAGE",
                        "route": channels.get(name) or scalar_field(message_node, "channel") or "",
                        "path": rel(path, root),
                        "lines": [start, end],
                        "requirements": reqs,
                        "key": f"{contract_id}#{name}",
                        "tokens": tokens_of("\n".join(lines[start - 1 : end])),
                    }
                )
    debug("contract", contract=contract_id, fragments=len(fragments), operations=len(operations))
    return fragments, operations


# --- Facets -----------------------------------------------------------------


def id_segments(artifact_id: str) -> list[str]:
    return [part for part in PREFIX_RE.sub("", artifact_id).split(".") if part]


def comment_field(text: str, label: str) -> str | None:
    match = re.search(rf"^[#']\s*{re.escape(label)}:\s*(.+)$", text, re.M)
    return match.group(1).strip() if match else None


def bold_field(text: str, label: str) -> str | None:
    match = re.search(rf"\*\*{re.escape(label)}:\*\*\s*(.+)$", text, re.M)
    return match.group(1).strip() if match else None


class FacetContractError(Exception):
    """Фасет каталога имеет форму, которую не принимает контракт `specs/index`."""


def _json_kind(value) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, (int, float)):
        return "number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, list):
        return "array"
    return "object"


def _check_facets(root: Path, path: Path, facets: dict) -> None:
    """Не выпускать `catalog.jsonl`, который читатель отвергает целиком.

    Числовой `priority`/`domain` — ошибка артефакта, а не индекса: читатель
    вернёт `INCONSISTENT_INDEX` на весь корпус.
    """
    contract = (
        ("status", "string|null"),
        ("class", "string|null"),
        ("priority", "string|null"),
        ("domain", "string|array<string>|null"),
        ("subdomain", "string|array<string>|null"),
    )
    location = rel(path, root)
    for field, expected in contract:
        value = facets.get(field)
        list_allowed = field in {"domain", "subdomain"}
        valid = value is None or isinstance(value, str)
        if list_allowed and isinstance(value, list):
            valid = all(isinstance(item, str) for item in value)
        if valid:
            continue
        found = _json_kind(value)
        fix_log(
            "фасет каталога не соответствует контракту specs/index",
            path=location,
            field=field,
            found=found,
        )
        raise FacetContractError(
            f"{location}: {field}: ожидается {expected}, найдено {found}. "
            "Заключите значение в кавычки."
        )
    fix_log("фасеты соответствуют контракту", path=location)


def artifact_facets(path: Path, item: dict, text: str) -> dict:
    segments = id_segments(item["id"])
    domain = segments[0] if len(segments) > 1 else None
    subdomain = segments[1] if len(segments) > 2 else None
    if item["type"] == "ADR":
        domain = bold_field(text, "Домен") or domain
        subdomain = bold_field(text, "Поддомен") or subdomain
    elif item["type"] == "UC":
        domain = comment_field(text, "Домен") or domain
        subdomain = comment_field(text, "Поддомен") or subdomain
    if item["type"] in {"FR", "NFR"}:
        try:
            doc = yaml.safe_load(text)
        except yaml.YAMLError:
            doc = None
        if isinstance(doc, dict):
            domain = doc.get("domain") or domain
            subdomain = doc.get("subdomain") or subdomain
    refs = sorted(set(item.get("sources") or []))
    capability = next((value for value in refs if value.startswith("VF")), None)
    facets = {
        "domain": domain,
        "subdomain": subdomain,
        "capability": capability,
        "status": item.get("status"),
        "class": item.get("maturity"),
        "priority": item.get("priority"),
        "topics": sorted(set(item.get("topics") or [])),
        "refs": refs,
    }
    return facets


def glossary_terms(root: Path) -> list[dict]:
    path = root / "specs/glossary.md"
    if not path.exists():
        return []
    lines = lines_of(path)
    terms: list[dict] = []
    current = None
    for number, line in enumerate(lines, start=1):
        match = HEADING_RE.match(line)
        if match and len(match.group(1)) >= 2:
            title = match.group(2)
            current = {"term": re.sub(r"\s*\([^)]*\)\s*$", "", title).strip(), "line": number, "aliases": [], "fragment": f"glossary#{slugify(title)}"}
            terms.append(current)
            continue
        alias_match = re.match(r"^>\s*aliases?:\s*(.+)$", line.strip(), re.I)
        if alias_match and current is not None:
            current["aliases"].extend(
                value.strip() for value in alias_match.group(1).split(",") if value.strip()
            )
    return [term for term in terms if term["aliases"]]


def aliases_with_ids(terms: list[dict], catalog: list[dict]) -> list[dict]:
    records = []
    for term in terms:
        needles = [term["term"], *term["aliases"]]
        ids = sorted(
            item["id"]
            for item in catalog
            if item["type"] != "GLOSSARY"
            and any(needle.lower() in (item.get("title") or "").lower() for needle in needles if len(needle) > 2)
        )
        records.append({"term": term["term"], "aliases": sorted(term["aliases"]), "ids": ids})
    return sorted(records, key=lambda item: item["term"])


def aspects_for(artifact_aliases: list[dict], title: str | None) -> list[str]:
    text = (title or "").lower()
    values = []
    for record in artifact_aliases:
        if any(alias.lower() in text for alias in [record["term"], *record["aliases"]] if len(alias) > 2):
            values.extend(record["aliases"])
    return sorted(set(values))


# --- Model ------------------------------------------------------------------


def load_contract_index(root: Path) -> dict[str, dict]:
    """Полные записи `specs/contracts/INDEX.yaml` по id (requirements/operations/messages)."""
    path = root / "specs/contracts/INDEX.yaml"
    if not path.exists():
        return {}
    entries: dict[str, dict] = {}
    try:
        documents = list(yaml.safe_load_all(path.read_text(encoding="utf-8")))
    except yaml.YAMLError:
        return {}
    for document in documents:
        if not isinstance(document, list):
            continue
        for item in document:
            if isinstance(item, dict) and item.get("id"):
                entries[item["id"]] = item
    return entries


def index_artifact(root: Path, item: dict, contracts: dict[str, dict]) -> tuple[dict, list[dict]]:
    path = root / item["path"]
    contract = contract_for(contracts, item["path"])
    strategy = (
        item.get("strategy")
        or ((contract.get("fragments") or {}).get("strategy"))
        or {
            "FR": "yaml",
            "NFR": "yaml",
            "BR": "yaml",
            "US": "gherkin",
            "TC": "gherkin",
            "ADR": "markdown",
        }.get(item["type"], "file")
    )
    lines = lines_of(path)
    text = "\n".join(lines)
    if strategy == "yaml":
        fragments = yaml_fragments(path, root, item["id"], contract)
    elif strategy == "gherkin":
        fragments = gherkin_fragments(path, root, item["id"], contract)
    elif strategy == "markdown":
        fragments = markdown_fragments(path, root, item["id"], contract)
    elif strategy == "contract":
        fragments, _ = contract_fragments(path, root, item["id"], item, contract)
    elif strategy == "dsl":
        fragments = _dsl_fragments(path, root, item["id"])
    elif strategy == "block":
        fragments = block_fragments(path, root, item["id"])
    elif strategy == "dmn":
        fragments = _dmn_fragments(path, root, item["id"])
    else:
        fragments = fallback_fragments(path, root, item["id"], f"strategy:{strategy}")
    record = {
        "id": item["id"],
        "type": item["type"],
        "title": item.get("title"),
        "path": item["path"],
        "sha256": item.get("sha256"),
        "fragments": [fragment["key"] for fragment in fragments],
        **artifact_facets(path, item, text),
    }
    return record, fragments


def index_root_doc(root: Path, path_rel: str, doc_type: str, contracts: dict[str, dict]) -> tuple[dict, list[dict]]:
    path = root / path_rel
    if not path.exists():
        return {}, []
    contract = contract_for(contracts, path_rel)
    artifact = path.stem
    fragment_cfg = contract.get("fragments") or {}
    strategy = fragment_cfg.get("strategy") or "markdown"
    fragments = markdown_fragments(path, root, artifact, contract) if strategy == "markdown" else fallback_fragments(path, root, artifact, "root-doc")
    lines = lines_of(path)
    title = next((line.lstrip("# ").strip() for line in lines if line.startswith("# ")), None)
    record = {
        "id": artifact,
        "type": doc_type,
        "title": title,
        "path": path_rel,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "domain": None,
        "subdomain": None,
        "capability": None,
        "status": None,
        "class": None,
        "priority": None,
        "topics": [],
        "refs": sorted({ref for fragment in fragments for ref in fragment["refs"]}),
        "fragments": [fragment["key"] for fragment in fragments],
    }
    return record, fragments


def index_contract(root: Path, entry: dict, contracts: dict[str, dict]) -> tuple[dict, list[dict], list[dict]]:
    path_rel = entry.get("path")
    if not path_rel:
        return {}, [], []
    path = root / path_rel
    contract = contract_for(contracts, path_rel)
    fragments, operations = contract_fragments(path, root, entry["id"], entry, contract)
    record = {
        "id": entry["id"],
        "type": "CONTRACT",
        "title": entry.get("title"),
        "path": path_rel,
        "sha256": entry.get("sha256"),
        "domain": (entry.get("source_paths") or [None])[0],
        "subdomain": None,
        "capability": next((value for value in entry.get("requirements") or [] if value.startswith("VF")), None),
        "status": entry.get("status"),
        "class": None,
        "priority": None,
        "topics": sorted(set(entry.get("topics") or [])),
        "refs": sorted(set(entry.get("requirements") or [])),
        "fragments": [fragment["key"] for fragment in fragments],
    }
    return record, fragments, operations


def planned_contract_record(entry: dict) -> dict:
    """Запись каталога для planned-контракта без спецификации."""
    refs = sorted(set(entry.get("requirements") or []))
    return {
        "id": entry["id"],
        "type": "CONTRACT",
        "title": entry.get("name"),
        "path": None,
        "sha256": None,
        "fragments": [],
        "domain": (entry.get("source_paths") or [None])[0],
        "subdomain": None,
        "capability": next((value for value in refs if value.startswith("VF")), None),
        "status": entry.get("status"),
        "class": None,
        "priority": None,
        "topics": sorted(set(entry.get("topics") or [])),
        "refs": refs,
    }


def collect_gaps(root: Path, catalog: list[dict]) -> list[dict]:
    """Пробелы корпуса: TBD/KI, устаревшие связи, неверифицированные требования."""
    gaps: list[dict] = []
    known = {item["id"] for item in catalog}
    for path_rel, gap_type in (("specs/open-questions.md", "tbd"), ("specs/known-issues.md", "ki")):
        path = root / path_rel
        if not path.exists():
            continue
        text = path.read_text(encoding="utf-8")
        for header, rows in table_records(text):
            index = status_column(header, 3 if gap_type == "ki" else 4)
            for number, cells in rows:
                head = plain_cell(cells[0]).strip("`*_ ").strip()
                if gap_type == "tbd" and not head.startswith("TBD-"):
                    continue
                if gap_type == "ki" and not re.fullmatch(r"KI-\d{3}", head):
                    continue
                affects = sorted({value for value in find_ids(" ".join(cells[1:])) if value in known})
                status = cells[index].strip("`*_ ") if index < len(cells) else None
                gaps.append(
                    {"id": head, "type": gap_type, "path": path_rel, "lines": [number, number], "affects": affects, "status": status}
                )

    verified: set[str] = set()
    trace = root / "specs/traceability.yaml"
    if trace.exists():
        document = compose_file(trace)
        relations = map_get(document, "relations")
        if isinstance(relations, yaml.SequenceNode):
            for index, relation in enumerate(relations.value, start=1):
                kind = scalar_field(relation, "type")
                status = scalar_field(relation, "status")
                source = scalar_field(map_get(relation, "from"), "id")
                target = scalar_field(map_get(relation, "to"), "id")
                if kind == "verified-by" and status in {"verified", "approved"} and source:
                    verified.add(source)
                if status != "stale":
                    continue
                start, end = node_span(relation)
                gaps.append(
                    {
                        "id": f"STALE-{index}",
                        "type": "stale",
                        "path": "specs/traceability.yaml",
                        "lines": [start, end],
                        "affects": [value for value in (source, target) if value],
                        "status": "stale",
                    }
                )

    for item in catalog:
        if item["type"] not in {"FR", "NFR"}:
            continue
        if item.get("status") not in {"proposed", "approved", "implemented"}:
            continue
        if item["id"] in verified:
            continue
        gaps.append(
            {
                "id": f"UNVERIFIED-{item['id']}",
                "type": "unverified",
                "path": item["path"],
                "lines": [1, 1],
                "affects": [item["id"]],
                "status": "open",
            }
        )
    return sorted(gaps, key=lambda item: (item["type"], item["id"]))


def build_model(root: Path) -> dict:
    """Артефакты, фрагменты, операции контрактов и facets в одном проходе."""
    contracts = load_contracts(root)
    catalog: list[dict] = []
    fragments: list[dict] = []
    operations: list[dict] = []
    for item in collect_artifacts(root):
        record, produced = index_artifact(root, item, contracts)
        catalog.append(record)
        fragments.extend(produced)
    for path_rel, doc_type in ROOT_DOCS:
        record, produced = index_root_doc(root, path_rel, doc_type, contracts)
        if record:
            catalog.append(record)
            fragments.extend(produced)
    for entry in collect_contracts(root):
        merged = {**load_contract_index(root).get(entry["id"], {}), **entry}
        record, produced, ops = index_contract(root, merged, contracts)
        if not record:
            record = planned_contract_record(merged)
        catalog.append(record)
        fragments.extend(produced)
        operations.extend(ops)
    catalog.sort(key=lambda item: item["id"])
    for record in catalog:
        label = (
            "specs/contracts/INDEX.yaml"
            if record["type"] == "CONTRACT"
            else (record.get("path") or "specs/contracts/INDEX.yaml")
        )
        _check_facets(root, root / label, record)
    fragments.sort(key=lambda item: item["key"])
    operations.sort(key=lambda item: item["key"])
    allowed_refs = {item["id"] for item in catalog}
    for fragment in fragments:
        fragment["refs"] = [
            ref for ref in fragment["refs"] if ref in allowed_refs or GAP_RE.match(ref) or REGISTRY_RE.match(ref)
        ]
        fragment["gaps"] = sorted({ref for ref in fragment["refs"] if GAP_RE.match(ref)})
    terms = glossary_terms(root)
    aliases = aliases_with_ids(terms, catalog)
    gaps = collect_gaps(root, catalog)
    gaps_by_artifact: dict[str, list[str]] = {}
    for gap in gaps:
        for affected in gap["affects"]:
            gaps_by_artifact.setdefault(affected, []).append(gap["id"])
    for record in catalog:
        record["aliases"] = aspects_for(aliases, record.get("title"))
        record["gaps"] = sorted(gaps_by_artifact.get(record["id"], []))
    return {
        "catalog": catalog,
        "fragments": fragments,
        "operations": operations,
        "aliases": aliases,
        "gaps": gaps,
    }
