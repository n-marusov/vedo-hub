"""Единая модель артефактов specs/ для manifest и проверки ссылок.

Модуль собирает метаданные артефактов (YAML front matter, Gherkin-шапки,
PlantUML-комментарии, ADR) и пространство идентификаторов: артефакты,
контракты, доменные события, KI, TBD, ID из vision.md.
"""

from __future__ import annotations

import hashlib
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

from _yaml import yaml

from _common import default_root, package_root, package_template_root, plain_cell, rel
from _yamlio import UniqueKeyLoader

ARTIFACT_PATTERNS = (
    ("specs/user-stories/*.feature", "US"),
    ("specs/qa/*.feature", "TC"),
    ("specs/use-cases/*.puml", "UC"),
    ("specs/fun-req/*.yaml", "FR"),
    ("specs/nonfun-req/*.yaml", "NFR"),
    ("specs/business-rules/*.yaml", "BR"),
    ("specs/adr/*.md", "ADR"),
)

DEFAULT_INDEX_EXCLUDE = ("README.md", "_*")


def _read_contracts(root: Path) -> dict[str, dict]:
    """Контракты каталогов по относительному пути каталога.

    Битый YAML — ошибка корпуса: молчаливый пропуск контракта убирал бы
    объявленные артефакты из индекса и манифеста без следа.
    """
    contracts: dict[str, dict] = {}
    for path in sorted(root.glob("specs/**/_contract.yaml")):
        try:
            doc = yaml.safe_load(path.read_text(encoding="utf-8"))
        except yaml.YAMLError as exc:
            reason = str(exc).splitlines()[0] if str(exc) else exc.__class__.__name__
            print(f"ERROR контракт не разобран: {rel(path, root)} — {reason}", file=sys.stderr)
            raise SystemExit(1) from exc
        if isinstance(doc, dict):
            contracts[rel(path.parent, root)] = doc
    return contracts


def load_contracts(root: Path) -> dict[str, dict]:
    """Контракты каталогов; для fixture-корпуса добавляет контракты шаблона.

    Корпус шаблона — `template/specs` рядом со `scripts/ci` (отдельный клон
    шаблона) или там, откуда этот пакет установлен в проект-потребитель.
    """
    contracts = _read_contracts(root)
    for template_root in (package_template_root(), package_root()):
        if not (template_root / "specs").is_dir() or template_root.resolve() == root.resolve():
            continue
        for key, doc in _read_contracts(template_root).items():
            contracts.setdefault(key, doc)
    return contracts

KNOWN_EXT = re.compile(r"\.(?:yaml|yml|feature|puml|md|proto|dmn|dsl|ttl|dbml|json)$", re.I)
ID_RE = re.compile(
    r"(?<![A-Za-z0-9_])"
    r"(?P<id>(?:US|UC|TC|BR|ADR|REQ-FR|REQ-NFR)-[A-Za-z0-9]+(?:[.\-][A-Za-z0-9]+)*"
    r"|VF\d+(?:\.\d+)?|G\d+|P\d+|D\d+|A\d+|KI-\d{3}|TBD-[A-Za-z0-9]+)"
)
VISION_ID_RE = re.compile(r"^(?:VF\d+(?:\.\d+)?|G\d+|P\d+|D\d+|A\d+)$")
SOURCE_KEYS = (
    "source",
    "related",
    "events",
    "functions",
    "function",
    "goals",
    "problems",
    "businessRules",
    "requirements",
    "traceability",
)
TAG_PREFIXES = ("US-", "UC-", "TC-", "BR-", "ADR-", "REQ-FR-", "REQ-NFR-")


def normalize_id(value: str) -> str:
    return KNOWN_EXT.sub("", plain_cell(value).strip("`*_.,;:()[]{}\"'"))


def find_ids(text: str) -> list[str]:
    result = []
    for match in ID_RE.finditer(text):
        value = normalize_id(match.group("id"))
        if value:
            result.append(value)
    return result


def unique(values) -> list[str]:
    return sorted({value for value in values if value})


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _load_yaml(path: Path):
    return list(yaml.load_all(path.read_text(encoding="utf-8"), Loader=UniqueKeyLoader))


def _collect_ids(node) -> list[str]:
    if isinstance(node, dict):
        values = []
        for key, value in node.items():
            if key in SOURCE_KEYS:
                values.extend(_collect_ids(value))
        return values
    if isinstance(node, list):
        values = []
        for item in node:
            values.extend(_collect_ids(item))
        return values
    if isinstance(node, str):
        return find_ids(node)
    return []


def _comment_field(text: str, label: str) -> str | None:
    pattern = re.compile(rf"^[#']\s*{re.escape(label)}:\s*(.+)$", re.M)
    match = pattern.search(text)
    return match.group(1).strip() if match else None


def _first_sentence(value: str, limit: int = 180) -> str:
    text = " ".join(str(value).split())
    head = re.split(r"(?<=[.!?])\s", text, maxsplit=1)[0]
    return head[:limit]


def _yaml_metadata(path: Path) -> dict:
    docs = _load_yaml(path)
    doc = docs[0] if docs and isinstance(docs[0], dict) else {}
    title = doc.get("title") or doc.get("statement") or ""
    topics = doc.get("topics")
    return {
        "title": _first_sentence(title) if title else None,
        "status": doc.get("status"),
        "maturity": doc.get("class"),
        "priority": doc.get("priority"),
        "topics": sorted({value for value in topics if isinstance(value, str) and value}) if isinstance(topics, list) else [],
        "sources": unique(_collect_ids(doc)),
    }


def _feature_metadata(path: Path, kind: str) -> dict:
    text = path.read_text(encoding="utf-8")
    header, _, body = text.partition("\n@")
    title_match = re.search(r"^Функция:\s*\S+\s+(.+)$", text, re.M)
    tags = re.findall(r"@([A-Za-z0-9_.\-]+)", body or "")
    priority = next((tag for tag in tags if re.fullmatch(r"P[0-2]", tag)), None)
    maturity = _comment_field(header, "Класс")
    if kind == "TC" and not maturity:
        maturity = "to be" if "target" in tags else "as is"
    sources = find_ids(header)
    sources.extend(tag for tag in tags if tag.startswith(TAG_PREFIXES))
    return {
        "title": title_match.group(1).strip() if title_match else None,
        "status": None,
        "maturity": maturity,
        "priority": priority,
        "sources": unique(sources),
    }


def _puml_metadata(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    comments = "\n".join(line for line in text.splitlines() if line.lstrip().startswith("'"))
    title = None
    directive = re.search(r"^\s*title\s+(.+)$", text, re.M)
    if directive:
        title = directive.group(1).strip()
    else:
        labelled = re.search(r"^'\s*(?:UC-[^:\n]+|Название|Наименование|Title)\s*:\s*(.+)$", comments, re.M)
        if labelled:
            title = labelled.group(1).strip()
    return {
        "title": title,
        "status": None,
        "maturity": _comment_field(comments, "Класс"),
        "priority": (_comment_field(comments, "Приоритет") or "").strip() or None,
        "sources": unique(find_ids(comments)),
    }


def _dsl_metadata(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    match = re.search(r'^\s*workspace\s+"([^"]+)"', text, re.M)
    return {
        "title": match.group(1).strip() if match else None,
        "status": None,
        "maturity": None,
        "priority": None,
        "sources": unique(find_ids(text)),
    }


def _xml_metadata(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    title = None
    try:
        root = ET.fromstring(text)
        for node in root.iter():
            if node.tag.rsplit("}", 1)[-1] == "decision" and node.get("name"):
                title = node.get("name")
                break
    except ET.ParseError:
        title = None
    return {
        "title": title,
        "status": None,
        "maturity": None,
        "priority": None,
        "sources": unique(find_ids(text)),
    }


def _generic_metadata(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    return {
        "title": None,
        "status": None,
        "maturity": None,
        "priority": None,
        "sources": unique(find_ids(text)),
    }


def _metadata_for(path: Path, kind: str) -> dict:
    suffix = path.suffix.lower()
    if suffix == ".dmn":
        return _xml_metadata(path)
    if suffix == ".dsl":
        return _dsl_metadata(path)
    if suffix == ".puml":
        return _puml_metadata(path)
    if suffix in {".yaml", ".yml"} and kind in {"FR", "NFR", "BR"}:
        return _yaml_metadata(path)
    return _generic_metadata(path)


def _adr_metadata(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    h1 = next((line for line in text.splitlines() if line.startswith("# ")), "")
    title = re.sub(r"^#\s*ADR-[^:]+:\s*", "", h1).strip() or None
    status_match = re.search(r"\*\*Статус:\*\*\s*(\S+)", text)
    section = ""
    match = re.search(r"##\s+Требование-источник\s*(.*?)(?=\n##\s|\Z)", text, re.S)
    if match:
        section = match.group(1)
    return {
        "title": title,
        "status": status_match.group(1) if status_match else None,
        "maturity": None,
        "priority": None,
        "sources": unique(find_ids(section)),
    }


METADATA_BY_TYPE = {
    "FR": _yaml_metadata,
    "NFR": _yaml_metadata,
    "BR": _yaml_metadata,
    "US": _feature_metadata,
    "TC": _feature_metadata,
    "UC": _puml_metadata,
    "ADR": _adr_metadata,
}


def _index_entries(contract: dict) -> list[tuple[str, str | None, str | None]]:
    """Записи `index.artifacts` контракта: (pattern, strategy, type)."""
    entries: list[tuple[str, str | None, str | None]] = []
    block = contract.get("index") or {}
    for entry in block.get("artifacts") or []:
        if isinstance(entry, str):
            entries.append((entry, None, None))
        elif isinstance(entry, dict) and isinstance(entry.get("pattern"), str):
            entries.append((entry["pattern"], entry.get("strategy"), entry.get("type")))
    return entries


def _strategy_for(path: Path, kind: str, explicit: str | None, contract_strategy: str | None) -> str:
    if explicit:
        return explicit
    suffix = path.suffix.lower()
    if suffix == ".dmn":
        return "dmn"
    if suffix == ".dsl":
        return "dsl"
    if suffix in {".puml", ".ttl", ".dbml"}:
        return "block"
    if contract_strategy:
        return contract_strategy
    if suffix in {".yaml", ".yml"} and kind in {"FR", "NFR", "BR"}:
        return "yaml"
    return "file"


def pattern_is_safe(pattern: str) -> bool:
    """Шаблон не выходит за пределы каталога контракта."""
    path = Path(pattern)
    return not path.is_absolute() and ".." not in path.parts


def index_pattern_matches(base: Path, pattern: str, excludes: tuple[str, ...]) -> list[Path]:
    if not pattern_is_safe(pattern):
        return []
    base_resolved = base.resolve()
    matches = []
    for path in sorted(base.glob(pattern)):
        if not path.is_file():
            continue
        if path.name.startswith("_") or any(path.match(exclude) for exclude in excludes):
            continue
        try:
            path.resolve().relative_to(base_resolved)
        except ValueError:
            continue
        matches.append(path)
    return matches


def collect_artifacts(root: Path) -> list[dict]:
    artifacts = []
    seen: set[str] = set()
    for pattern, kind in ARTIFACT_PATTERNS:
        for path in sorted(root.glob(pattern)):
            if not path.is_file() or path.name.startswith("_") or path.name == "README.md":
                continue
            metadata = METADATA_BY_TYPE[kind](path) if kind not in {"US", "TC"} else _feature_metadata(path, kind)
            path_rel = rel(path, root)
            if path_rel in seen:
                continue
            seen.add(path_rel)
            artifacts.append(
                {
                    "id": path.stem,
                    "type": kind,
                    "path": path_rel,
                    "sha256": sha256(path),
                    **metadata,
                }
            )
    for contract in load_contracts(root).values():
        block = contract.get("index") or {}
        entries = _index_entries(contract)
        if not entries:
            continue
        base_rel = contract.get("dir") or ""
        base = root / base_rel
        if not base.exists():
            continue
        excludes = tuple(DEFAULT_INDEX_EXCLUDE) + tuple(block.get("exclude") or [])
        contract_strategy = (contract.get("fragments") or {}).get("strategy")
        for pattern, strategy, type_override in entries:
            for path in index_pattern_matches(base, pattern, excludes):
                path_rel = rel(path, root)
                if path_rel in seen:
                    continue
                seen.add(path_rel)
                kind = type_override or contract.get("type") or "FILE"
                metadata = _metadata_for(path, kind)
                item = {
                    "id": path.stem,
                    "type": kind,
                    "path": path_rel,
                    "sha256": sha256(path),
                    **metadata,
                }
                chosen = _strategy_for(path, kind, strategy, contract_strategy)
                if chosen:
                    item["strategy"] = chosen
                artifacts.append(item)
    return sorted(artifacts, key=lambda item: item["id"])


def _table_rows(text: str):
    for line in text.splitlines():
        if line.startswith("|"):
            yield [cell.strip() for cell in line.strip().strip("|").split("|")]


SEPARATOR_CELL = re.compile(r"^:?-{2,}:?$")
STATUS_HEADERS = {"статус", "status", "состояние"}


def table_records(text: str) -> list[tuple[list[str], list[tuple[int, list[str]]]]]:
    """Таблицы Markdown как (заголовок, [(номер строки, ячейки)]).

    Позволяет читать колонки по имени, а не по позиции: реестры потребителей
    добавляют колонки (например, «Владелец»), не меняя смысл «Статус».
    """
    tables: list[tuple[list[str], list[tuple[int, list[str]]]]] = []
    header: list[str] | None = None
    rows: list[tuple[int, list[str]]] = []
    for number, line in enumerate(text.splitlines(), start=1):
        if not line.startswith("|"):
            if header is not None:
                tables.append((header, rows))
            header, rows = None, []
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if cells and all(SEPARATOR_CELL.match(cell) for cell in cells if cell):
            continue
        if header is None:
            header = cells
            continue
        rows.append((number, cells))
    if header is not None:
        tables.append((header, rows))
    return tables


def status_column(header: list[str], default: int) -> int:
    """Индекс колонки статуса по заголовку; default — для таблиц без шапки."""
    for index, cell in enumerate(header):
        if cell.strip("`*_ ").strip().lower() in STATUS_HEADERS:
            return index
    return default


def _status(cells: list[str], index: int) -> str | None:
    return normalize_id(cells[index]) if index < len(cells) else None


def collect_ki(root: Path) -> list[dict]:
    path = root / "specs/known-issues.md"
    if not path.exists():
        return []
    entries = []
    for header, rows in table_records(path.read_text(encoding="utf-8")):
        index = status_column(header, 3)
        for _, cells in rows:
            head = normalize_id(cells[0]) if cells else ""
            if not re.fullmatch(r"KI-\d{3}", head):
                continue
            entries.append(
                {
                    "id": head,
                    "type": "KI",
                    "path": rel(path, root),
                    "title": cells[1] if len(cells) > 1 else None,
                    "status": _status(cells, index),
                }
            )
    return entries


def collect_tbd(root: Path) -> list[dict]:
    path = root / "specs/open-questions.md"
    if not path.exists():
        return []
    entries = []
    for header, rows in table_records(path.read_text(encoding="utf-8")):
        index = status_column(header, 4)
        for _, cells in rows:
            head = normalize_id(cells[0]) if cells else ""
            if not head.startswith("TBD-"):
                continue
            entries.append(
                {
                    "id": head,
                    "type": "TBD",
                    "path": rel(path, root),
                    "title": _first_sentence(cells[1]) if len(cells) > 1 else None,
                    "status": _status(cells, index),
                }
            )
    return entries


def collect_vision(root: Path) -> list[dict]:
    path = root / "specs/vision.md"
    if not path.exists():
        return []
    text = path.read_text(encoding="utf-8")
    entries: dict[str, str | None] = {}
    for cells in _table_rows(text):
        if not cells:
            continue
        head = cells[0].strip("*").strip()
        match = re.match(r"^((?:VF\d+(?:\.\d+)?|G\d+|P\d+|D\d+|A\d+))\b(?:\s*[—:-]\s*(.+))?$", head)
        if match:
            entries.setdefault(match.group(1), match.group(2) or (cells[1] if len(cells) > 1 else None))
    for value in find_ids(text):
        if VISION_ID_RE.match(value):
            entries.setdefault(value, None)
    return [
        {"id": key, "type": "VISION", "path": rel(path, root), "title": title, "status": None}
        for key, title in sorted(entries.items())
    ]


def collect_events(root: Path) -> list[dict]:
    path = root / "specs/domain/domain-events.yaml"
    if not path.exists():
        return []
    docs = _load_yaml(path)
    entries = []
    for doc in docs:
        if not isinstance(doc, dict):
            continue
        for event in doc.get("events") or []:
            if isinstance(event, dict) and event.get("name"):
                entries.append(
                    {
                        "id": event["name"],
                        "type": "EVENT",
                        "path": rel(path, root),
                        "title": _first_sentence(event.get("trigger") or ""),
                        "status": None,
                    }
                )
    return sorted(entries, key=lambda item: item["id"])


def contract_path_base(root: Path) -> Path:
    """База для `spec_path`: корень репозитория или `specs/contracts`."""
    path = root / "specs/contracts/_contract.yaml"
    if path.exists():
        try:
            document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        except yaml.YAMLError:
            document = {}
        if isinstance(document, dict) and document.get("path_root") == "catalog":
            return root / "specs/contracts"
    return root


def collect_contracts(root: Path) -> list[dict]:
    path = root / "specs/contracts/INDEX.yaml"
    if not path.exists():
        return []
    base = contract_path_base(root)
    docs = _load_yaml(path)
    entries = []
    for doc in docs:
        if not isinstance(doc, list):
            continue
        for item in doc:
            if isinstance(item, dict) and item.get("id"):
                spec_path = item.get("spec_path")
                full = base / spec_path if spec_path else None
                entries.append(
                    {
                        "id": item["id"],
                        "type": "CONTRACT",
                        "path": rel(full, root) if full and full.exists() else None,
                        "sha256": sha256(full) if full and full.exists() else None,
                        "title": item.get("name"),
                        "status": item.get("status"),
                    }
                )
    return sorted(entries, key=lambda item: item["id"])


def collect_registrations(root: Path) -> list[dict]:
    return sorted(
        collect_ki(root) + collect_tbd(root) + collect_vision(root) + collect_events(root),
        key=lambda item: (item["type"], item["id"]),
    )


def known_ids(root: Path) -> set[str]:
    values = {item["id"] for item in collect_artifacts(root)}
    values.update(item["id"] for item in collect_contracts(root))
    values.update(item["id"] for item in collect_registrations(root))
    return values


def external_adr_ids(root: Path) -> set[str]:
    """ADR из внешнего реестра в specs/adr/README.md (применяются по ID, файлов нет)."""
    path = root / "specs/adr/README.md"
    if not path.exists():
        return set()
    text = path.read_text(encoding="utf-8")
    match = re.search(r"##\s+Применяемые внешние решения.*?(?=\n##\s)", text, re.S)
    return set(find_ids(match.group(0))) if match else set()


def build_manifest(root: Path) -> dict:
    # `strategy` нужен только генератору индекса; в публичном манифесте
    # форма записи остаётся однородной.
    artifacts = [
        {key: value for key, value in item.items() if key != "strategy"}
        for item in collect_artifacts(root)
    ]
    contracts = collect_contracts(root)
    registrations = collect_registrations(root)
    counts = {
        "artifacts": len(artifacts),
        "contracts": len(contracts),
        "registrations": len(registrations),
    }
    for kind, count in sorted(
        (kind, sum(1 for item in artifacts if item["type"] == kind))
        for kind in {item["type"] for item in artifacts}
    ):
        counts[kind] = count
    return {
        "schema": 1,
        "generator": "scripts/ci/build_manifest.py",
        "counts": counts,
        "artifacts": artifacts,
        "contracts": contracts,
        "registrations": registrations,
    }


if __name__ == "__main__":
    import json

    print(json.dumps(build_manifest(default_root()), ensure_ascii=False, indent=2))
