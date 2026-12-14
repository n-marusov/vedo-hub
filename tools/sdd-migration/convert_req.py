#!/usr/bin/env python3
"""Convert legacy requirements to SDD YAML (FR/NFR/BR).

Reads the migration register to obtain the target path and target ID for every
legacy requirement (including grouped files split into atomic sections), then
emits one YAML per atomic ID.

Usage:
    python3 tools/sdd-migration/convert_req.py --legacy-root "$SPECS_LEGACY"
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml

HERE = Path(__file__).resolve().parent
DEFAULT_MAP = HERE / "migration-map.yaml"
DEFAULT_VOCABULARY = HERE / "vocabulary.yaml"
DEFAULT_LOG_DIR = HERE / "logs"

META_ROW = re.compile(r"\|\s*\*\*(?P<key>[^*]+)\*\*\s*\|\s*(?P<value>[^|]*?)\s*\|")
HEADING = re.compile(r"^(?P<level>#{1,4})\s+(?P<title>.+)$", re.MULTILINE)
HEADING_LINE = re.compile(r"^(?P<marks>#{1,6})\s+(?P<title>.+?)\s*$")
SECTION_BREAK = re.compile(r"^#{1,2}\s", re.MULTILINE)
ID_CELL = re.compile(r"^\|\s*\*\*ID\*\*\s*\|")
STATUS_MAP = {
    "ЧЕРНОВИК": "proposed",
    "ПРЕДЛОЖЕНО": "proposed",
    "УТВЕРЖДЕНО": "approved",
    "ПРИНЯТО": "approved",
    "РЕАЛИЗОВАНО": "implemented",
    "ПРОВЕРЕНО": "verified",
    "УСТАРЕЛО": "deleted",
}
PRIORITY = re.compile(r"P[0-3]")
WAIVER_PREFIX = "TBD-cov"
METRIC = re.compile(
    r"\*\*(?P<name>Метрика|Пороговое значение|Метод верификации):\*\*\s*(?P<value>.+)"
)
LIMIT = re.compile(
    r"(?:≥|≤|>=|<=|>|<|=)\s*[0-9][0-9 ,.]*(?:%|мс|сек|мин|час|мин|ГБ|МБ|триплет|класс|польз|уровн|байт)?|"
    r"[0-9][0-9 ,.]*(?:%|мс|сек|мин|час|ГБ|МБ|триплет|класс|польз|уровн)"
)
LEVELS = {"DEBUG": 10, "INFO": 20, "WARN": 30, "ERROR": 40}
LEGACY_TEXT_FIXES = {
    "P95": "p95",
    "P99": "p99",
    "P50": "p50",
    "ADR-IMPL.PROCESS.gitlab-ci-cd-strategy": "ADR-DES.PROCESS.gitlab-ci-cd-strategy",
}
BR_PRIORITY = {"P0": "High", "P1": "Medium", "P2": "Low", "P3": "Low"}
DOMAIN_L1 = {
    "api": "api",
    "data": "abox",
    "infra": "admin",
    "security": "auth",
    "ui": "browse",
    "process": "git",
    "integration": "api",
    "stack": "admin",
    "ops": "admin",
    "docs": "support",
    "support": "support",
    "org": "org",
    "cross": "platform",
    "perf": "metrics",
}
DOMAIN_EVENT = {
    "api": "CommitCreated",
    "data": "OntologyImported",
    "infra": "BackupCreated",
    "security": "CommitCreated",
    "ui": "CommentAdded",
    "process": "CommitCreated",
    "integration": "OntologyPublished",
    "stack": "BackupCreated",
    "ops": "MigrationApplied",
    "docs": "OntologyPublished",
    "support": "SupportTicketCreated",
    "org": "GroupCreated",
    "cross": "CommitCreated",
    "perf": "CommitCreated",
}
THRESHOLD = re.compile(
    r"(?P<value>(?:≥|≤|>=|<=|>|<|=|не более|не менее|не выше|не ниже)\s*)?"
    r"(?P<number>[0-9][0-9\s.,]*)\s*(?P<unit>%|мс|сек|мин|час|ч|дн(?:ей|я)?|ГБ|МБ|ТБ|RPS|req/s|польз\w*|триплет\w*|класс\w*|уровн\w*|байт\w*|минут\w*)",
    re.IGNORECASE,
)
ID_TOKEN = re.compile(
    r"(?<![A-Za-z0-9_])((?:US|UC|TC|BR|ADR|REQ-FR|REQ-NFR|REQ-(?:BIZ|USR|FUN|NFR|CON))[-.][A-Za-z0-9_.\-]+)"
)
BR_REF = re.compile(r"(?<![A-Za-z0-9_.\-])(BR-[a-z0-9][a-z0-9.\-]*)")
DESCRIPTION_LIMIT = 2000
CHANNEL_BY_DOMAIN = {
    "api": "API",
    "admin": "CLI",
    "diagnostics": "CLI",
    "support": "Mixed",
}


class Logger:
    def __init__(self, log_path: Path, level_name: str) -> None:
        self.threshold = LEVELS.get(level_name.upper(), LEVELS["INFO"])
        log_path.parent.mkdir(parents=True, exist_ok=True)
        self._fh = log_path.open("w", encoding="utf-8")
        self.errors = 0

    def _emit(self, level: str, event: str, **fields: Any) -> None:
        if LEVELS[level] < self.threshold:
            return
        if level == "ERROR":
            self.errors += 1
        record = {
            "ts": datetime.now(UTC).isoformat(timespec="milliseconds"),
            "level": level,
            "event": event,
            **fields,
        }
        self._fh.write(json.dumps(record, ensure_ascii=False) + "\n")
        self._fh.flush()
        if level != "DEBUG":
            detail = " ".join(f"{k}={v}" for k, v in fields.items())
            print(f"[{level}] {event}{' ' + detail if detail else ''}")

    def debug(self, event: str, **fields: Any) -> None:
        self._emit("DEBUG", event, **fields)

    def info(self, event: str, **fields: Any) -> None:
        self._emit("INFO", event, **fields)

    def warning(self, event: str, **fields: Any) -> None:

        self.warn(event, **fields)

    def warn(self, event: str, **fields: Any) -> None:
        self._emit("WARN", event, **fields)

    def error(self, event: str, **fields: Any) -> None:
        self._emit("ERROR", event, **fields)

    def close(self) -> None:
        self._fh.close()


def meta(text: str) -> dict[str, str]:
    return {
        match.group("key").strip(): match.group("value").strip()
        for match in META_ROW.finditer(text)
    }


def section(text: str, *names: str) -> str:
    lines = text.splitlines()
    wanted = {name.lower() for name in names}
    collecting = False
    out: list[str] = []
    for line in lines:
        match = re.match(r"^(#{1,4})\s+(.+?)\s*$", line)
        if match:
            title = match.group(2).strip().lower()
            if collecting and len(match.group(1)) <= 3:
                break
            collecting = title in wanted
            continue
        if collecting:
            out.append(line)
    return "\n".join(out).strip()


def known_ids(register: dict[str, Any], vocabulary: dict[str, Any]) -> set[str]:
    known: set[str] = set()
    for entry in register.get("entries", []):
        known.update(entry.get("legacy_ids") or [])
        known.update(entry.get("target_ids") or [])
    root = HERE.parents[1] / "specs"
    for pattern in (
        "user-stories/*.feature",
        "use-cases/*.puml",
        "adr/ADR-*.md",
        "business-rules/BR-*.yaml",
        "fun-req/REQ-*.yaml",
        "nonfun-req/REQ-*.yaml",
    ):
        for path in root.glob(pattern):
            known.add(path.stem)
    return known


def sanitize_ids(text: str, known: set[str], logger: Logger) -> str:
    unknown: list[str] = []

    def replace(match: re.Match[str]) -> str:
        token = match.group(1).rstrip(".,;:")
        if token in known:
            return match.group(0)
        candidates = sorted(item for item in known if item.startswith(token))
        if candidates:
            return candidates[0]
        if token not in unknown:
            unknown.append(token)
        # A dangling legacy id would fail referential integrity and cannot be
        # repaired here; a registered waiver keeps the link visibly open while
        # the provenance stays in the JSONL log (`req.unknown_id`).
        return "TBD-req1"

    result = ID_TOKEN.sub(replace, text)
    for token in unknown:
        logger.warning("req.unknown_id", id=token)
    return result


def clean_prose(text: str) -> str:
    for old, new in LEGACY_TEXT_FIXES.items():
        text = text.replace(old, new)
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    text = re.sub(r"`([^`]*)`", r"\1", text)
    text = re.sub(r"^[\s>*\-#\ufeff]+", "", text, flags=re.MULTILINE)
    return " ".join(text.split())


def first_paragraph(text: str, limit: int = 400) -> str:
    for block in re.split(r"\n\s*\n", text):
        cleaned = clean_prose(block)
        if cleaned:
            return cleaned[:limit]
    return ""


def bullets(text: str) -> list[str]:
    return [
        clean_prose(line.lstrip("-* "))
        for line in text.splitlines()
        if line.strip().startswith(("- ", "* "))
    ]


def line_offsets(lines: list[str]) -> list[int]:
    offsets: list[int] = []
    position = 0
    for line in lines:
        offsets.append(position)
        position += len(line)
    return offsets


def section_start(
    lines: list[str],
    offsets: list[int],
    headings: list[int],
    logical_id: str,
) -> int | None:
    """Offset where the ID's own section begins, or None when it has none."""
    pattern = re.compile(
        r"(?<![A-Za-z0-9_.\-])" + re.escape(logical_id) + r"(?![A-Za-z0-9_.\-])"
    )
    for index, line in enumerate(lines):
        if not pattern.search(line):
            continue
        stripped = line.strip()
        if HEADING_LINE.match(stripped):
            return offsets[index]
        if ID_CELL.match(stripped):
            enclosing = [head for head in headings if head <= index]
            return offsets[enclosing[-1]] if enclosing else offsets[index]
    return None


HEADING_AT = re.compile(r"^(?P<marks>#{1,6})\s", re.MULTILINE)

TABLE_ROW = re.compile(r"^\|\s*(?P<id>[A-Za-z0-9_.\-]+)\s*\|(?P<rest>.*)\|\s*$")


def next_section_end(text: str, start: int) -> int:
    """Offset of the next heading at or above the level of `start`, or EOF.

    A profile (`#### R3`) owns only its own block: the shared summary and
    threshold tables that follow it belong to the parent section, so a fixed
    level-1/2 break would re-attach them to the last profile and leak foreign
    numbers into its normative values.
    """
    line_end = text.find("\n", start)
    head = text[start : line_end if line_end >= 0 else len(text)].strip()
    level = len(match.group("marks")) if (match := HEADING_AT.match(head)) else 1
    for match in HEADING_AT.finditer(text, start + 1):
        if len(match.group("marks")) <= level:
            return match.start()
    return len(text)


def table_row_for_id(text: str, legacy_id: str) -> list[str] | None:
    """Cells of the first table row whose first column is the legacy id."""
    for line in text.splitlines():
        stripped = line.strip()
        match = TABLE_ROW.match(stripped)
        if match and match.group("id") == legacy_id:
            return [cell.strip() for cell in stripped.strip("|").split("|")]
    return None


def chunk_map(text: str, ids: list[str]) -> dict[str, str]:
    """Slice the file into a chunk per logical ID (grouped files).

    Only a heading or an `| **ID** |` row opens a section. IDs that never
    appear that way are absent from the result, so the caller can skip them
    instead of handing the whole file to one requirement.
    """
    if len(ids) == 1:
        return {ids[0]: text}
    lines = text.splitlines(keepends=True)
    offsets = line_offsets(lines)
    headings = [
        index for index, line in enumerate(lines) if HEADING_LINE.match(line.strip())
    ]
    starts: dict[str, int] = {}
    for logical in ids:
        start = section_start(lines, offsets, headings, logical)
        if start is not None:
            starts[logical] = start
    ordered = sorted(starts.items(), key=lambda item: item[1])
    chunks: dict[str, str] = {}
    for order, (logical, start) in enumerate(ordered):
        end = next(
            (value for _other, value in ordered[order + 1 :] if value > start),
            None,
        )
        if end is None:
            end = next_section_end(text, start)
        chunks[logical] = text[start:end]
    return chunks


def map_status(value: str) -> str:
    return STATUS_MAP.get(value.strip().upper(), "proposed")


def map_priority(value: str, logger: Logger, rid: str) -> str:
    match = PRIORITY.search(value or "")
    if not match:
        logger.warning("req.missing_priority", id=rid, value=value)
        return "P2"
    priority = match.group(0)
    return "P2" if priority == "P3" else priority


def iso_quality(
    value: str, vocabulary: dict[str, Any], logger: Logger, rid: str
) -> str:
    declared = (value or "").strip()
    mapping = vocabulary.get("quality_attributes", {})
    if declared in mapping:
        return mapping[declared]
    if declared in {"—", "-", ""}:
        logger.warning("req.missing_quality", id=rid)
        return "functional-suitability"
    logger.warning("req.unknown_quality", id=rid, value=declared)
    return "functional-suitability"


def vision_for(domain: str, vocabulary: dict[str, Any]) -> str:
    return (vocabulary.get("domains", {}).get(domain) or {}).get("vision", "VF1")


def domain_for(area: str, vocabulary: dict[str, Any]) -> str:
    spec = (vocabulary.get("fr_area_map") or {}).get(area) or {}
    return spec.get("domain", "api")


def acceptance_items(text: str) -> list[str]:
    items: list[str] = []
    for line in text.splitlines():
        match = re.match(r"^\s*(?:\d+\.|[-*])\s+(.+)$", line)
        if match:
            items.append(clean_prose(match.group(1)))
    return items


def heading_title(text: str, logical_id: str) -> str:
    """Title carried by the heading that names the ID, e.g. `## R1: <id> — Title`."""
    pattern = re.compile(
        r"^#{1,6}\s+[^\n]*?"
        + re.escape(logical_id)
        + r"(?![A-Za-z0-9_.\-])(?P<rest>[^\n]*)$",
        re.MULTILINE,
    )
    for match in pattern.finditer(text):
        rest = re.sub(r"^[—–:\-|]+\s*", "", match.group("rest").strip())
        if rest:
            return clean_prose(rest)[:160]
    return ""


def first_prose_line(text: str) -> str:
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith(("|", "```", "<!--", "---")):
            continue
        if HEADING_LINE.match(stripped):
            continue
        return clean_prose(stripped)[:160]
    return ""


def first_heading_text(text: str) -> str:
    for line in text.splitlines():
        match = HEADING_LINE.match(line.strip())
        if match:
            return clean_prose(match.group("title"))[:160]
    return ""


def derive_title(chunk: str, logical_id: str, target_id: str, logger: Logger) -> str:
    title = heading_title(chunk, logical_id)
    if title:
        return title
    title = first_paragraph(section(chunk, "Назначение"), 160)
    if title:
        return title
    title = first_prose_line(chunk) or first_heading_text(chunk)
    if title:
        return title
    logger.warning("req.title_fallback", id=target_id)
    return target_id


def names_id(text: str, identifier: str) -> bool:
    """True when the text names the corpus artefact, with or without its suffix."""
    if identifier in text:
        return True
    stem = re.sub(r"\.(?:feature|puml)$", "", identifier)
    return stem != identifier and stem in text


def fact_ids(prose: str) -> list[tuple[str, str]]:
    facts: list[tuple[str, str]] = []
    for line in prose.splitlines():
        cleaned = clean_prose(line)
        if not cleaned:
            continue
        if LIMIT.search(cleaned):
            facts.append((cleaned[:180], cleaned[:220]))
        if len(facts) >= 4:
            break
    if not facts:
        paragraph = first_paragraph(prose, 220)
        if paragraph:
            facts.append((paragraph, paragraph[:200]))
    return facts


def build_fr(
    target_id: str,
    chunk: str,
    legacy_id: str,
    vocabulary: dict[str, Any],
    meta_all: dict[str, str],
    known: set[str],
    corpus: dict[str, dict[str, str]],
    logger: Logger,
) -> dict[str, Any]:
    level_area = legacy_id.split(".")[1] if legacy_id.startswith("REQ-") else "API"
    domain = domain_for(level_area, vocabulary)
    prose = section(chunk, "Назначение", "Требование") or chunk
    requirement = section(chunk, "Требование") or prose
    acceptance_text = section(chunk, "Критерии приёмки") or meta_all.get(
        "Критерии приёмки", ""
    )
    criteria = acceptance_items(acceptance_text)
    if not criteria:
        derived = [fact for _limit, fact in fact_ids(requirement)]
        conclusion = first_paragraph(requirement, 300)
        criteria = derived or ([conclusion] if conclusion else [])
    facts = []
    for index, (fact, source) in enumerate(fact_ids(requirement), start=1):
        facts.append({"id": f"F{index}", "fact": fact, "source": legacy_id})
    summary = sanitize_ids(
        first_paragraph(prose) or first_paragraph(chunk) or target_id, known, logger
    )
    status = map_status(meta_all.get("Статус", ""))
    tbd = []
    if not criteria:
        tbd.append("TBD-process3")
    if "—" in acceptance_text:
        tbd.append("TBD-process3")
    mapped = corpus.get(DOMAIN_L1.get(domain, "platform"), {})
    use_case = mapped.get("useCase") or ""
    user_story = mapped.get("userStory") or ""
    use_cases = [use_case] if use_case and names_id(chunk, use_case) else []
    user_stories = [user_story] if user_story and names_id(chunk, user_story) else []
    if (use_case or user_story) and not (use_cases or user_stories):
        tbd.append("TBD-trace")
    rules = sorted({token.rstrip(".-") for token in BR_REF.findall(chunk)})
    source = {
        "useCase": use_cases,
        "userStory": user_stories,
        "problems": [],
        "businessRules": rules,
    }
    description = clean_prose(requirement)
    if len(description) > DESCRIPTION_LIMIT:
        logger.warning(
            "req.description_truncated", id=target_id, chars=len(description)
        )
        tbd.append("TBD-process3")
    description = sanitize_ids(description[:DESCRIPTION_LIMIT], known, logger)
    return {
        "id": target_id,
        "title": derive_title(chunk, legacy_id, target_id, logger),
        "status": status,
        "class": "to be" if status == "proposed" else "as is",
        "priority": map_priority(meta_all.get("Приоритет", ""), logger, target_id),
        "function": [vision_for(domain, vocabulary)],
        "channel": CHANNEL_BY_DOMAIN.get(domain, "GUI"),
        "summary": summary,
        "topics": sorted({domain, level_area.lower()}),
        "keyFacts": facts,
        "tbd": sorted(set(tbd)),
        "source": source,
        "events": [DOMAIN_EVENT[domain]] if domain in DOMAIN_EVENT else [],
        "related": sorted(set(source["businessRules"])),
        "description": description or summary,
        "acceptanceCriteria": [
            {
                "id": f"AC-{index}",
                "given": "система доступна и настроена согласно vision.md §2.7",
                "when": item,
                "then": "критерий выполнен и подтверждён проверкой",
            }
            for index, item in enumerate(criteria, start=1)
        ],
    }


def nfr_values(chunk: str) -> dict[str, str]:
    values: dict[str, str] = {}
    for match in METRIC.finditer(chunk):
        values[match.group("name")] = clean_prose(match.group("value"))
    if "Пороговое значение" not in values:
        for match in THRESHOLD.finditer(clean_prose(chunk)):
            prefix = (match.group("value") or "").strip()
            values["Пороговое значение"] = (
                f"{prefix} {match.group('number').strip()} {match.group('unit')}".strip()
            )
            break
    if "Метрика" not in values:
        prose = clean_prose(chunk)
        marker = re.search(
            r"(p95|p99|SLA|RTO|RPO|доступност\w*|задержк\w*|пропускн\w*|покрыти\w*)",
            prose,
            re.IGNORECASE,
        )
        if marker:
            values["Метрика"] = marker.group(1)
    return values


def corpus_index(root: Path) -> dict[str, dict[str, str]]:
    index: dict[str, dict[str, str]] = {}
    for path in sorted((root / "use-cases").glob("UC-*.puml")):
        l1 = path.stem.split("-", 1)[1].split(".")[0]
        index.setdefault(l1, {}).setdefault("useCase", path.stem)
    for path in sorted((root / "user-stories").glob("US-*.feature")):
        l1 = path.stem.split("-", 1)[1].split(".")[0]
        index.setdefault(l1, {}).setdefault("userStory", path.stem)
    return index


def build_nfr(
    target_id: str,
    chunk: str,
    legacy_id: str,
    vocabulary: dict[str, Any],
    meta_all: dict[str, str],
    known: set[str],
    corpus: dict[str, dict[str, str]],
    logger: Logger,
    full_text: str = "",
) -> dict[str, Any]:
    parts = target_id[len("REQ-NFR-") :].split(".")
    area = parts[0]
    quality = parts[1]
    domain = domain_for(
        legacy_id.split(".")[1] if legacy_id.startswith("REQ-") else "API", vocabulary
    )
    values = nfr_values(chunk)
    requirement = section(chunk, "Требование") or chunk
    metric = values.get("Метрика", "")
    target = values.get("Пороговое значение", "")
    verification = values.get("Метод верификации", "")
    if full_text:
        row = table_row_for_id(full_text, legacy_id)
        if row and len(row) >= 3:
            # The id's own summary row is the normative statement; profile prose
            # often carries unrelated numbers (timeouts, sizes) that match the
            # threshold pattern by accident.
            metric = row[1] or metric
            target = row[2] or target
            logger.debug("nfr.table_row", id=legacy_id, cells=len(row))
    summary = sanitize_ids(
        first_paragraph(section(chunk, "Назначение") or requirement) or target_id,
        known,
        logger,
    )
    normative = []
    if metric or target:
        normative.append(
            {
                "id": "NV1",
                "metric": metric or "quality-threshold",
                "target": target or "не задано",
                "phase": "as is",
                "current": "TBD",
                "source": legacy_id,
            }
        )
    tbd = []
    if not target or target == "не задано":
        target = "TBD-process3"
        metric = metric or "TBD-process3"
        verification = verification or "TBD-process3"
        tbd.append("TBD-process3")
    description = clean_prose(requirement)
    if len(description) > DESCRIPTION_LIMIT:
        logger.warning(
            "req.description_truncated", id=target_id, chars=len(description)
        )
        tbd.append("TBD-process3")
    description = sanitize_ids(description[:DESCRIPTION_LIMIT], known, logger)
    return {
        "id": target_id,
        "title": derive_title(chunk, legacy_id, target_id, logger),
        "status": map_status(meta_all.get("Статус", "")),
        "class": "to be"
        if map_status(meta_all.get("Статус", "")) == "proposed"
        else "as is",
        "priority": map_priority(meta_all.get("Приоритет", ""), logger, target_id),
        "area": area,
        "function": [vision_for(domain, vocabulary)],
        "domain": domain,
        "summary": summary,
        "topics": sorted({area, domain}),
        "normativeValues": normative,
        "tbd": sorted(set(tbd)),
        "quality": {
            "characteristic": quality,
            "subcharacteristic": "functional-correctness"
            if quality == "functional-suitability"
            else quality,
            "metric": metric or "quality-threshold",
            "target": target or "не задано",
            "measurement": verification or "автоматизированный замер в CI",
            "conditions": "production-подобный профиль нагрузки, см. vision.md §2.7",
        },
        "source": {
            "goals": [],
            "problems": [],
            "constraints": ["vision.md §2.7"],
            "assumptions": ["vision.md §2.8"],
            "businessRules": [],
        },
        "related": [],
        "description": description or summary,
        "acceptanceCriteria": [
            {
                "id": "AC-1",
                "metric": metric or "quality-threshold",
                "target": target or "не задано",
                "verification": verification
                or "проверка в CI с блокировкой при нарушении",
            }
        ],
    }


def build_br(
    target_id: str,
    chunk: str,
    legacy_id: str,
    meta_all: dict[str, str],
    known: set[str],
    logger: Logger,
) -> dict[str, Any]:
    statement = sanitize_ids(
        first_paragraph(section(chunk, "Требование") or chunk, 800), known, logger
    )
    if not statement:
        logger.warning("req.br_empty", id=target_id)
    domain = (
        "org"
        if ".ORG." in legacy_id
        else ("api" if ".API." in legacy_id else "support")
    )
    segments = [part.lower() for part in legacy_id.removeprefix("REQ-").split(".")[:2]]
    return {
        "id": target_id,
        "type": target_id.split("-", 1)[1].split(".")[0],
        "domain": domain,
        "priority": BR_PRIORITY.get(
            map_priority(meta_all.get("Приоритет", ""), logger, target_id), "Medium"
        ),
        "summary": sanitize_ids(
            first_paragraph(section(chunk, "Назначение") or chunk, 300), known, logger
        )
        or statement[:300],
        "topics": sorted({segment for segment in segments if segment}) or [domain],
        "parameters": [],
        "tbd": [],
        "statement": statement,
        "functions": [],
        "goals": [],
        "boundaries": "Действует для всех клиентов соответствующего тарифа.",
        "source": f"legacy:{legacy_id}",
        "status": map_status(meta_all.get("Статус", "")),
        "related": [],
    }


def emit(document: dict[str, Any], path: Path, dry_run: bool, logger: Logger) -> None:
    if path.exists():
        previous = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        kept = [
            str(value)
            for value in previous.get("tbd") or []
            if str(value).startswith(WAIVER_PREFIX)
        ]
        if kept:
            merged = list(document.get("tbd") or [])
            for waiver in kept:
                if waiver not in merged:
                    merged.append(waiver)
            document["tbd"] = merged
            logger.debug("req.waivers_kept", path=str(path), count=len(kept))
    text = yaml.safe_dump(document, allow_unicode=True, sort_keys=False, width=1000)
    if dry_run:
        logger.debug("req.dry_run", path=str(path), bytes=len(text))
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--legacy-root", default=os.environ.get("SPECS_LEGACY"))
    parser.add_argument("--map", default=str(DEFAULT_MAP))
    parser.add_argument("--vocabulary", default=str(DEFAULT_VOCABULARY))
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--report", default=None)
    parser.add_argument("--log-dir", default=str(DEFAULT_LOG_DIR))
    parser.add_argument(
        "--log-level",
        default=os.environ.get("SDD_MIGRATION_LOG_LEVEL", "INFO"),
        choices=sorted(LEVELS),
    )
    args = parser.parse_args(argv)

    if not args.legacy_root:
        print("ERROR [config] SPECS_LEGACY is not set", file=sys.stderr)
        return 2
    legacy_root = Path(args.legacy_root).resolve()
    register = yaml.safe_load(Path(args.map).read_text(encoding="utf-8")) or {}
    vocabulary = yaml.safe_load(Path(args.vocabulary).read_text(encoding="utf-8"))

    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    logger = Logger(
        Path(args.log_dir) / f"convert-req-{timestamp}.jsonl", args.log_level
    )
    known = known_ids(register, vocabulary)
    corpus = corpus_index(HERE.parents[1] / "specs")
    counts = {"FR": 0, "NFR": 0, "BR": 0}
    skipped: list[str] = []
    try:
        grouped: dict[str, list[dict[str, Any]]] = {}
        for entry in register.get("entries", []):
            if not entry.get("legacy_path", "").startswith("requirements/REQ-"):
                continue
            if not entry.get("target_ids"):
                skipped.append(entry["legacy_path"])
                continue
            grouped.setdefault(entry["legacy_path"], []).append(entry)

        for legacy_path, rows in sorted(grouped.items()):
            source = legacy_root / legacy_path
            if not source.exists():
                logger.warning("req.missing_source", path=legacy_path)
                skipped.append(legacy_path)
                continue
            text = source.read_text(encoding="utf-8")
            file_meta = meta(text)
            logical_ids = [lid for row in rows for lid in (row.get("legacy_ids") or [])]
            chunks = chunk_map(text, logical_ids)
            for row in rows:
                target_id = row["target_ids"][0]
                legacy_id = (row.get("legacy_ids") or [Path(legacy_path).stem])[0]
                chunk = chunks.get(legacy_id)
                if chunk is None:
                    logger.warning(
                        "req.chunk_not_found", id=legacy_id, path=legacy_path
                    )
                    skipped.append(legacy_path)
                    continue
                meta_all = {**file_meta, **meta(chunk)}
                if target_id.startswith("REQ-FR-"):
                    document = build_fr(
                        target_id,
                        chunk,
                        legacy_id,
                        vocabulary,
                        meta_all,
                        known,
                        corpus,
                        logger,
                    )
                    counts["FR"] += 1
                elif target_id.startswith("REQ-NFR-"):
                    document = build_nfr(
                        target_id,
                        chunk,
                        legacy_id,
                        vocabulary,
                        meta_all,
                        known,
                        corpus,
                        logger,
                        full_text=text,
                    )
                    counts["NFR"] += 1
                elif target_id.startswith("BR-"):
                    document = build_br(
                        target_id, chunk, legacy_id, meta_all, known, logger
                    )
                    counts["BR"] += 1
                else:
                    logger.warning("req.unknown_target", id=target_id)
                    skipped.append(legacy_path)
                    continue
                out_path = HERE.parents[1] / row["target_path"]
                emit(document, out_path, args.dry_run, logger)
                logger.debug("req.emitted", legacy=legacy_path, target=target_id)
        logger.info(
            "req.done",
            fr=counts["FR"],
            nfr=counts["NFR"],
            br=counts["BR"],
            skipped=len(skipped),
            dry_run=args.dry_run,
        )
        if args.report:
            Path(args.report).write_text(
                json.dumps(
                    {"counts": counts, "skipped": skipped}, ensure_ascii=False, indent=2
                ),
                encoding="utf-8",
            )
        return 0 if logger.errors == 0 else 1
    finally:
        logger.close()


if __name__ == "__main__":
    raise SystemExit(main())
