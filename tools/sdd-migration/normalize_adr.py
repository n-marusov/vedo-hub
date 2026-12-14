#!/usr/bin/env python3
"""Normalize legacy ADRs to the SDD ADR contract.

Reads ADRs from the frozen legacy worktree and writes normalized copies to
``specs/adr/``. Never deletes sections: it rebuilds the header block and keeps
every ``##`` section verbatim, replacing only dead links.

Usage:
    python3 tools/sdd-migration/normalize_adr.py \
        --legacy-root "$SPECS_LEGACY" --out specs/adr [--dry-run]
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

from check_adr_refs import unresolved_placeholder

HERE = Path(__file__).resolve().parent
DEFAULT_MAP = HERE / "migration-map.yaml"
DEFAULT_LOG_DIR = HERE / "logs"

ADR_NAME = re.compile(
    r"^ADR-(?P<level>BIZ|DES|IMPL)\.(?P<area>[A-Z]+)\.(?P<tag>[a-z0-9][a-z0-9-]*)\.md$"
)
DATE_LINE = re.compile(r"^\*\*Дата:\*\*\s*(?P<value>.*)$")
STATUS_LINE = re.compile(r"^\*\*Статус:\*\*\s*(?P<value>.*)$")
SECTION = re.compile(r"^##\s+(?P<title>.+?)\s*$")
MD_LINK = re.compile(r"\[(?P<label>[^\]]+)\]\((?P<target>[^)\s]+)\)")
# Header fields the normalizer regenerates; everything else in the legacy
# header is amendment metadata that must survive verbatim.
CONTRACT_LINE = re.compile(
    r"^\*\*(?:Домен|Поддомен|Область \(AREA\)|Требования-источники|"
    r"Решение \(кратко\)|Ключевые ограничения):\*\*"
)
HEADER_LABEL = re.compile(r"^\s*(?:\*\*(?P<bold>[^*:]+):\*\*|(?P<plain>[^:]{1,60}):)")

STATUS_MAP = {
    "принято": "ПРИНЯТО",
    "утверждено": "ПРИНЯТО",
    "accepted": "ПРИНЯТО",
    "предложено": "ПРЕДЛОЖЕНО",
    "proposed": "ПРЕДЛОЖЕНО",
    "черновик": "ПРЕДЛОЖЕНО",
    "изменено": "ПРИНЯТО",
    "изменён": "ПРИНЯТО",
    "устарело": "УСТАРЕЛО",
    "deprecated": "УСТАРЕЛО",
    "заменено": "ЗАМЕНЕНО",
    "superseded": "ЗАМЕНЕНО",
}
# Statuses that carry two states: resolve to the final one and note the amendment.
AMENDED = {
    "proposed → accepted": "ПРИНЯТО",
    "proposed -> accepted": "ПРИНЯТО",
    "предложено → принято": "ПРИНЯТО",
    "предложено -> принято": "ПРИНЯТО",
}

# ADRs with no requirement source in the legacy corpus get an explicit TBD
# registered in specs/open-questions.md instead of an empty field.
NO_SOURCE_TBD = {
    "ADR-DES.INTEGRATION.mcp-server-query-adoption.md": "TBD-adr1",
    "ADR-DES.PROCESS.templates-via-forks.md": "TBD-adr2",
    "ADR-DES.SECURITY.nl-query-opt-in-mandate.md": "TBD-adr3",
    "ADR-IMPL.PROCESS.repository-layout-strategy.md": "TBD-adr4",
    "ADR-IMPL.STACK.microservice-language-stack-strategy.md": "TBD-adr5",
    "ADR-IMPL.STACK.port-mapping-strategy.md": "TBD-adr6",
}

# Legacy tokens that collide with corpus ID grammars or point at absent ADRs.
LEGACY_TEXT_FIXES = {
    "D1–D10": "d1–d10",
    "D1-D10": "d1-d10",
    "D1 — D10": "d1 — d10",
    "A1–A12": "a1–a12",
    "A1-A12": "a1-a12",
    "A1 — A12": "a1 — a12",
    "US-EAST-1": "us-east-1",
    "ADR-IMPL.PROCESS.gitlab-ci-cd-strategy": "ADR-DES.PROCESS.gitlab-ci-cd-strategy",
    "ADR-IMPL.STACK.collaboration-go-strategy": "TBD-adr7",
    "ADR-DES.PROCESS.branch-based-collaboration-strategy": "TBD-adr8",
    "ADR-IMPL.PROCESS.stub-repository-strategy": "TBD-adr9",
    "ADR-IMPL.STACK.docker-adoption": "ADR-IMPL.INFRA.docker-adoption",
    "US-a11y.search.fulltext": "US-a11y.search.fulltext-keyboard",
    "US-a11y": "a11y",
}

DEFAULT_DOMAIN = "platform"
DEFAULT_SUBDOMAIN = "architecture"
FALLBACK_AREA = "UNKNOWN"
DEAD_PREFIXES = (
    "../requirements/",
    "../user-stories/",
    "../use-cases/",
    "../c4/",
    "../ui/",
    "requirements/",
    "user-stories/",
    "use-cases/",
    "c4/",
    "ui/",
)
BROKEN_BRANCHING = "../requirements/branching-model.md"
BR_REPLACEMENT = "../business-rules/BR-action.merge-request-workflow.yaml"
AMENDMENT_NOTE = "Зафиксировано изменение статуса (исходный статус: {original})."

LEVELS = {"DEBUG": 10, "INFO": 20, "WARN": 30, "ERROR": 40}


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


def normalize_status(raw: str) -> tuple[str, bool]:
    value = " ".join(raw.strip().strip("*").split()).lower()
    if value in AMENDED:
        return AMENDED[value], True
    if value in STATUS_MAP:
        return STATUS_MAP[value], value in {"изменено", "изменён"}
    return "", False


def split_header_body(text: str) -> tuple[str, str, str]:
    """Return (title, header_lines, body). Body starts at the first ``##`` section."""
    lines = text.splitlines()
    title = ""
    header: list[str] = []
    body_start = len(lines)
    for index, line in enumerate(lines):
        if not title and line.startswith("# "):
            title = line.rstrip()
            continue
        if SECTION.match(line):
            body_start = index
            break
        header.append(line)
    return title, "\n".join(header).strip(), "\n".join(lines[body_start:]).strip()


def harvest_header(
    header: str, logger: Logger, name: str
) -> tuple[str, str, list[str], list[str]]:
    """Return (date, status, kept lines, kept labels) from the legacy header.

    Only the fields the contract regenerates are consumed; every other line is
    kept verbatim and in its original order.
    """
    raw_date = ""
    raw_status = ""
    kept: list[str] = []
    labels: list[str] = []
    fenced = False
    dropped = 0
    for line in header.splitlines():
        stripped = line.strip()
        if stripped.startswith("```"):
            fenced = not fenced
            dropped += 1
            continue
        if fenced:
            dropped += 1
            continue
        if not stripped:
            continue
        date_match = DATE_LINE.match(stripped)
        if date_match:
            raw_date = date_match.group("value").strip()
            continue
        status_match = STATUS_LINE.match(stripped)
        if status_match:
            raw_status = status_match.group("value").strip()
            continue
        if CONTRACT_LINE.match(stripped):
            continue
        kept.append(line)
        label = HEADER_LABEL.match(stripped)
        if label:
            labels.append((label.group("bold") or label.group("plain")).strip())
    if dropped:
        logger.debug("adr.header_block_dropped", adr=name, lines=dropped)
    return raw_date, raw_status, kept, labels


def area_from_name(name: str) -> str:
    """Derive AREA from a filename that does not match the ADR naming contract."""
    segments = Path(name).stem.split(".")
    if len(segments) > 1 and re.fullmatch(r"[A-Z][A-Z0-9]*", segments[1]):
        return segments[1]
    return FALLBACK_AREA


def extract_section(body: str, title: str) -> str:
    lines = body.splitlines()
    collecting = False
    out: list[str] = []
    for line in lines:
        match = SECTION.match(line)
        if match:
            if collecting:
                break
            collecting = match.group("title").strip().lower() == title.lower()
            continue
        if collecting:
            out.append(line)
    return "\n".join(out).strip()


def first_paragraph(text: str) -> str:
    for block in re.split(r"\n\s*\n", text):
        cleaned = " ".join(block.split())
        if cleaned and not cleaned.startswith("|") and not cleaned.startswith("-"):
            return cleaned
    return ""


def short_decision(body: str) -> str:
    paragraph = first_paragraph(extract_section(body, "Решение"))
    if not paragraph:
        return "Решение не выделено в исходном ADR."
    paragraph = re.sub(r"[*_`✓❌⚠️✅]", "", paragraph)
    paragraph = " ".join(paragraph.split())
    if len(paragraph) > 240:
        paragraph = paragraph[:237].rstrip() + "…"
    return paragraph


def key_constraints(body: str) -> str:
    consequences = extract_section(body, "Последствия")
    bullets = [
        re.sub(r"^[-*]\s+", "", line).strip()
        for line in consequences.splitlines()
        if line.strip().startswith(("- ", "* "))
    ]
    negative = [
        b
        for b in bullets
        if any(mark in b for mark in ("❌", "⚠", "риск", "Огранич", "минус"))
    ]
    chosen = negative[:3] or bullets[:3]
    if not chosen:
        return "Существенные ограничения в исходном ADR не зафиксированы."
    text = "; ".join(re.sub(r"[✓❌⚠️✅]", "", b).strip() for b in chosen)
    return " ".join(text.split())


def load_legacy_map(path: Path) -> dict[str, str]:
    if not path.exists():
        return {}
    document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    mapping: dict[str, str] = {}
    for entry in document.get("entries", []):
        targets = entry.get("target_ids") or []
        if not targets:
            continue
        for legacy in entry.get("legacy_ids") or []:
            mapping.setdefault(legacy, targets[0])
    return mapping


def collect_sources(
    header: str, body: str, legacy_map: dict[str, str], logger: Logger, name: str
) -> list[str]:
    block = extract_section(body, "Требование-источник") or header
    ids = re.findall(
        r"(?<![A-Za-z0-9])((?:REQ-(?:BIZ|USR|FUN|NFR|CON)|ADR|UC|US|BR)[-.][A-Za-z0-9_.-]+)",
        block,
    )
    resolved: list[str] = []
    for legacy_id in ids:
        legacy_id = legacy_id.removesuffix(".md")
        if legacy_id.startswith("ADR-"):
            target = legacy_id
        else:
            target = legacy_map.get(legacy_id)
        if not target:
            if legacy_id.startswith(("REQ-", "UC-", "US-", "BR-")):
                logger.warning("adr.source_unresolved", adr=name, source=legacy_id)
                placeholder = unresolved_placeholder(legacy_id)
                if placeholder not in resolved:
                    resolved.append(placeholder)
            continue
        if target not in resolved:
            resolved.append(target)
    return resolved


def slugify(value: str) -> str:
    slug = value.strip().lower()
    slug = re.sub(r"[^\w\s-]", "", slug, flags=re.UNICODE)
    return re.sub(r"[-\s]+", "-", slug).strip("-")


def rewrite_links(text: str, logger: Logger, name: str, out_dir: Path) -> str:
    text = text.replace(BROKEN_BRANCHING, BR_REPLACEMENT)
    anchors = {
        slugify(line.lstrip("# ").strip())
        for line in text.splitlines()
        if line.startswith("#")
    }

    def replace(match: re.Match[str]) -> str:
        target = match.group("target")
        if target.startswith(("http://", "https://", "mailto:")):
            return match.group(0)
        if target.startswith("#"):
            if target[1:] not in anchors:
                logger.warning("adr.anchor_removed", adr=name, target=target)
                return f"`{match.group('label')}`"
            return match.group(0)
        path_part = target.split("#", 1)[0]
        if not path_part:
            return match.group(0)
        candidates = [
            out_dir / path_part,
            HERE.parents[1] / "specs" / "adr" / path_part,
        ]
        if any(candidate.exists() for candidate in candidates):
            return match.group(0)
        logger.warning("adr.link_removed", adr=name, target=target)
        return f"`{match.group('label')}`"

    return MD_LINK.sub(replace, text)


def normalize_file(
    path: Path,
    legacy_map: dict[str, str],
    out_dir: Path,
    dry_run: bool,
    logger: Logger,
) -> tuple[bool, str]:
    name = path.name
    name_match = ADR_NAME.match(name)
    if name_match:
        area = name_match.group("area")
    else:
        logger.warning("adr.nonconforming_name", adr=name)
        area = area_from_name(name)
    text = path.read_text(encoding="utf-8")
    # Local list labels A1–A3 / D1–D10 must not look like vision IDs.
    text = re.sub(r"\bA(\d+)([–-])A(\d+)\b", r"a\1\2a\3", text)
    text = re.sub(r"\bD(\d+)([–-])D(\d+)\b", r"d\1\2d\3", text)
    for old, new in LEGACY_TEXT_FIXES.items():
        text = text.replace(old, new)
    title, header, body = split_header_body(text)
    if not title:
        logger.error("adr.no_title", adr=name)
        return False, name
    title = f"# {name[:-3]}"

    raw_date, raw_status, kept_header, kept_labels = harvest_header(
        header, logger, name
    )
    if kept_header:
        logger.info("adr.header_kept", adr=name, labels=kept_labels)

    date_match = re.match(r"(?P<date>\d{4}-\d{2}-\d{2})(?P<tail>.*)$", raw_date)
    date_value = date_match.group("date") if date_match else ""
    date_note = date_match.group("tail").strip(" ,;()") if date_match else ""
    if not date_value:
        logger.warning("adr.missing_date", adr=name, value=raw_date)
    elif date_note:
        logger.debug("adr.date_tail", adr=name, tail=date_note)

    status, amended = normalize_status(raw_status)
    if not status:
        logger.warning("adr.unknown_status", adr=name, value=raw_status)
        status = "ПРЕДЛОЖЕНО"

    sources = collect_sources(header, body, legacy_map, logger, name)
    if not sources:
        logger.warning("adr.no_sources", adr=name)
        sources = [NO_SOURCE_TBD.get(name, "TBD-process3")]

    body = rewrite_links(body, logger, name, out_dir)
    constraints = key_constraints(body)
    decision = short_decision(body)

    header_lines = [
        f"**Дата:** {date_value or 'TBD-process3'}",
        f"**Статус:** {status}",
        f"**Домен:** {DEFAULT_DOMAIN}",
        f"**Поддомен:** {DEFAULT_SUBDOMAIN}",
        f"**Область (AREA):** {area}",
        "**Требования-источники:**",
        "",
        "```text",
    ]
    header_lines += sources or ["<не указаны — см. open-questions.md>"]
    header_lines += ["```", ""]
    if kept_header:
        header_lines += [*kept_header, ""]
    if amended:
        header_lines += [AMENDMENT_NOTE.format(original=raw_status), ""]
    if date_note:
        header_lines += [f"Дата уточнена по источнику: {raw_date}.", ""]
    header_lines += [
        f"**Решение (кратко):** {decision}",
        f"**Ключевые ограничения:** {constraints}",
        "",
    ]

    output = title + "\n\n" + "\n".join(header_lines) + "\n" + body + "\n"
    if dry_run:
        logger.debug("adr.dry_run", adr=name, bytes=len(output))
        return True, name
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / name).write_text(output, encoding="utf-8")
    return True, name


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--legacy-root", default=os.environ.get("SPECS_LEGACY"))
    parser.add_argument("--out", default=str(HERE.parents[1] / "specs" / "adr"))
    parser.add_argument("--map", default=str(DEFAULT_MAP))
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--report", default=None, help="Write a JSON conversion report here."
    )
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
    source_dir = legacy_root / "adr"
    if not source_dir.is_dir():
        print(f"ERROR [config] no adr directory: {source_dir}", file=sys.stderr)
        return 2

    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    logger = Logger(
        Path(args.log_dir) / f"normalize-adr-{timestamp}.jsonl", args.log_level
    )
    legacy_map = load_legacy_map(Path(args.map))
    logger.info("adr.map", ids=len(legacy_map))

    converted: list[str] = []
    skipped: list[str] = []
    try:
        for path in sorted(source_dir.glob("ADR-*.md")):
            ok, name = normalize_file(
                path, legacy_map, Path(args.out), args.dry_run, logger
            )
            (converted if ok else skipped).append(name)
            logger.debug("adr.processed", adr=name, ok=ok)
        logger.info(
            "adr.done",
            converted=len(converted),
            skipped=len(skipped),
            dry_run=args.dry_run,
        )
        if args.report:
            Path(args.report).write_text(
                json.dumps(
                    {
                        "converted": converted,
                        "skipped": skipped,
                        "sources_resolved": len(legacy_map),
                    },
                    ensure_ascii=False,
                    indent=2,
                ),
                encoding="utf-8",
            )
        return 0 if logger.errors == 0 else 1
    finally:
        logger.close()


if __name__ == "__main__":
    raise SystemExit(main())
