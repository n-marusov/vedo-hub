#!/usr/bin/env python3
"""Convert legacy use cases to PlantUML sequence diagrams.

Source: ``$SPECS_LEGACY/use-cases/UC-*.md``.
Target: ``specs/use-cases/UC-*.puml``.

The sequence diagram mirrors the numbered main flow 1:1: every main-flow step
becomes exactly one message. Metadata that the legacy card omits is derived from
the ID (domain, subdomain, vision function) and from the US→UC matrix.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, NamedTuple

import yaml

HERE = Path(__file__).resolve().parent
DEFAULT_VOCABULARY = HERE / "vocabulary.yaml"
DEFAULT_LOG_DIR = HERE / "logs"

HEADING = re.compile(r"^#{1,3}\s+(?P<id>UC-[^:]+):\s*(?P<title>.+?)\s*$", re.MULTILINE)
FIELD = re.compile(
    r"^\*\*(?P<name>Актор(?:ы)?|Приоритет|Ключевая функция|Канал|Класс|Источник требований|Постусловия|Описание|Зависимости):\*\*\s*(?P<value>.+?)\s*$",
    re.MULTILINE,
)
STEP = re.compile(r"^\s*(?P<number>\d+)\.\s+(?P<text>.+?)\s*$")
ALT = re.compile(r"^\s*[-*]\s*(?P<label>А\d+[^:]*):\s*(?P<text>.+?)\s*$")
PRIORITY = re.compile(r"P[0-3]")
VISION = re.compile(r"(?<![A-Za-z0-9])F(?P<number>\d+(?:\.\d+)?)")

# Planned UCs with no matching US card yet: nearest existing US.
UC_US_FALLBACK = {
    "UC-metrics.analytics.view-ontology-metrics": "US-metrics.analytics.complexity",
    "UC-support.tickets.manage-ticket-via-vedo-cli": "US-support.tickets.create-track",
}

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


def normalize_id(stem: str, vocabulary: dict[str, Any], logger: Logger) -> str:
    parts = stem.split(".")
    if len(parts) == 3:
        return stem
    if len(parts) == 2:
        l1, action = parts[0][3:], parts[1]
        l2 = (vocabulary.get("two_segment_normalization") or {}).get(l1)
        if l2:
            normalized = f"UC-{l1}.{l2}.{action}"
            logger.warning("uc.two_segment", legacy=stem, normalized=normalized)
            return normalized
    return stem


def fields(text: str) -> dict[str, str]:
    data = {match.group("name"): match.group("value") for match in FIELD.finditer(text)}
    table = re.compile(
        r"^\|\s*\*\*(?P<name>Актор(?:ы)?|Уровень|Приоритет|Ключевая функция|Канал|Класс|Источник|Постусловия|Описание)\*\*\s*\|\s*(?P<value>[^|]+?)\s*\|",
        re.MULTILINE,
    )
    for match in table.finditer(text):
        key = match.group("name")
        data.setdefault("Приоритет" if key == "Уровень" else key, match.group("value"))
    return data


FLOW_HEAD = re.compile(r"^(?:#{2,6}\s+|\*\*)Основной поток(?P<suffix>[^\n]*)")
ALT_HEAD = re.compile(r"^(?:#{2,6}\s+|\*\*)[Аа]льтернативн\w* поток(?P<suffix>[^\n]*)")
BOLD_LABEL = re.compile(r"^\*\*(?P<label>[^*]+?)\*\*\s*(?P<rest>.*)$")
PARENTHETICAL = re.compile(r"\s*\([^()]*\)")

# Bold labels that switch the current section; every other bold label inside a
# flow is a sub-flow label and stays in the sequence.
SECTION_KINDS = {
    "основной поток": "flow",
    "main flow": "flow",
    "альтернативный поток": "alt",
    "альтернативные потоки": "alt",
    "alternative flow": "alt",
    "alternative flows": "alt",
    "alternate flow": "alt",
    "alternate flows": "alt",
    "постусловия": "closed",
    "postconditions": "closed",
    "прерывания": "closed",
    "расширения": "closed",
    "extensions": "closed",
    "исключения": "closed",
    "exceptions": "closed",
    "требование-источник": "closed",
    "доступные api": "closed",
}


class FlowEntry(NamedTuple):
    """One diagram line: a numbered ``step`` or a sub-flow ``note`` label."""

    kind: str
    text: str


@dataclass(frozen=True)
class ParsedFlows:
    sections: tuple[tuple[str, tuple[FlowEntry, ...]], ...]
    alternatives: tuple[tuple[str, str], ...]
    unmapped_steps: int


def _label(suffix: str, default: str) -> str:
    match = re.search(r"\(([^()]+)\)", suffix)
    return match.group(1).strip() if match else default


def section_kind(label: str) -> str | None:
    text = PARENTHETICAL.sub("", label).strip().rstrip(":").strip().lower()
    return SECTION_KINDS.get(text)


def parse_flows(text: str) -> ParsedFlows:
    sections: list[tuple[str, list[FlowEntry]]] = []
    alternatives: list[tuple[str, str]] = []
    unmapped = 0
    state: str | None = None
    flow_seen = False
    for line in text.splitlines():
        stripped = line.strip()
        head = FLOW_HEAD.match(stripped)
        if head:
            sections.append((_label(head.group("suffix"), "Основной поток"), []))
            state, flow_seen = "flow", True
            continue
        if ALT_HEAD.match(stripped):
            state, flow_seen = "alt", True
            continue
        if stripped.startswith("#"):
            state = None
            continue
        bold = BOLD_LABEL.match(stripped)
        if bold:
            kind = section_kind(bold.group("label"))
            if kind == "flow":
                label = bold.group("label").strip().rstrip(":").strip()
                sections.append((label, []))
                state, flow_seen = "flow", True
            elif kind == "alt":
                state, flow_seen = "alt", True
            elif kind == "closed":
                state = None
            elif state == "flow":
                label = bold.group("label").strip().rstrip(":").strip()
                rest = bold.group("rest").strip()
                note = f"{label}: {rest}" if rest else label
                sections[-1][1].append(FlowEntry("note", note))
            continue
        step = STEP.match(line)
        if step and state == "flow":
            sections[-1][1].append(FlowEntry("step", step.group("text")))
            continue
        if step and state == "alt":
            alternatives.append((f"А{len(alternatives) + 1}", step.group("text")))
            continue
        if step:
            if flow_seen:
                unmapped += 1
            continue
        alternative = ALT.match(line)
        if alternative and state == "alt":
            alternatives.append(
                (alternative.group("label").strip(), alternative.group("text"))
            )
    return ParsedFlows(
        sections=tuple((label, tuple(entries)) for label, entries in sections),
        alternatives=tuple(alternatives),
        unmapped_steps=unmapped,
    )


def us_backlinks(
    legacy_root: Path, vocabulary: dict[str, Any], logger: Logger
) -> dict[str, str]:
    """Map UC ID -> first US ID that tags it, using the legacy US cards."""
    result: dict[str, str] = {}
    for path in sorted((legacy_root / "user-stories").glob("US-*.md")):
        text = path.read_text(encoding="utf-8")
        us_id = normalize_id(path.stem, vocabulary, logger)
        for tag in re.findall(r"@(UC-[A-Za-z0-9_.\-]+)", text):
            result.setdefault(normalize_id(tag, vocabulary, logger), us_id)
    return result


def build_puml(
    uc_id: str,
    title: str,
    text: str,
    vocabulary: dict[str, Any],
    backlinks: dict[str, str],
    logger: Logger,
) -> tuple[str, int, int]:
    data = fields(text)
    parsed = parse_flows(text)
    flow_sections = parsed.sections
    steps = [
        entry.text
        for _label, section in flow_sections
        for entry in section
        if entry.kind == "step"
    ]
    alternatives = parsed.alternatives
    segments = uc_id.split("-", 1)[-1].split(".")
    if len(segments) < 2:
        logger.warning("uc.id_single_segment", uc=uc_id)
    l1 = segments[0]
    l2 = segments[1] if len(segments) > 1 else ""
    vision = (vocabulary.get("domains", {}).get(l1) or {}).get("vision", "VF1")
    declared_vision = VISION.search(data.get("Ключевая функция", ""))
    if declared_vision:
        vision = f"VF{declared_vision.group('number')}"
    priority_match = PRIORITY.search(data.get("Приоритет", ""))
    priority = priority_match.group(0) if priority_match else "P2"
    if not priority_match:
        logger.warning("uc.missing_priority", uc=uc_id, value=data.get("Приоритет", ""))
    maturity = "to be" if "планир" in data.get("Приоритет", "").lower() else "as is"
    if data.get("Класс"):
        maturity = data["Класс"].strip()
    channel = data.get("Канал", "GUI").replace("GUI/API", "Mixed").strip() or "GUI"
    actor = data.get("Актор") or data.get("Акторы") or "Пользователь"
    postconditions = data.get("Постусловия", "Не зафиксированы.")
    source = backlinks.get(uc_id) or UC_US_FALLBACK.get(uc_id)
    if not source:
        found_us = re.search(r"(?<![A-Za-z0-9])(US-[A-Za-z0-9_.\-]+)", text)
        source = (
            normalize_id(found_us.group(1), vocabulary, logger)
            if found_us
            else "не определён"
        )
    if source == "не определён":
        logger.warning("uc.missing_us", uc=uc_id)
    description = data.get("Описание", "")
    short = steps[:3]
    facts = " ".join(part for part in (description, postconditions) if part).strip()

    lines = [
        "@startuml uc-sequence",
        "' Контракт: specs/use-cases/_contract.yaml; README: specs/use-cases/README.md.",
        f"' {uc_id}: {title}",
        f"' Актор: {actor}",
        f"' Приоритет: {priority}",
        f"' Домен: {l1}",
        f"' Поддомен: {l2}",
        f"' Ключевая функция: {vision}",
        f"' Канал: {channel}",
        f"' Класс: {maturity}",
        f"' Источник: {source}; {vision}",
        f"' Постусловия: {postconditions}",
        "' Краткий сценарий:",
    ]
    lines += [f"'   {index}. {step}" for index, step in enumerate(short, start=1)]
    lines += [
        f"' Ключевые факты: {facts or title}",
        "",
        f"title {uc_id}: {title}",
        "",
        "autonumber",
        "",
        'participant "A" as A',
        'participant "S" as S',
        "",
    ]
    for label, section in flow_sections:
        lines.append(f"== {label} ==")
        for entry in section:
            if entry.kind == "note":
                lines.append(f"note over S: {entry.text}")
            else:
                lines.append(f"A -> S: {entry.text}")
        lines.append("")
    if alternatives:
        lines += ["", "== Альтернативные потоки ==", "alt Альтернатива"]
        for label, alt_text in alternatives:
            lines.append(f"  A -> S: {label}: {alt_text}")
        lines.append("end")
    lines += [
        "",
        "note over S",
        f"    Класс UC: {maturity}",
        f"    Канал: {channel}",
        f"    Источник: {source}",
        "end note",
        "",
        "@enduml",
    ]
    return "\n".join(lines) + "\n", len(steps), parsed.unmapped_steps


def convert_file(
    path: Path,
    out_dir: Path,
    vocabulary: dict[str, Any],
    backlinks: dict[str, str],
    dry_run: bool,
    logger: Logger,
) -> tuple[str, int] | None:
    text = path.read_text(encoding="utf-8")
    heading = HEADING.search(text)
    if not heading:
        logger.error("uc.no_heading", file=path.name)
        return None
    uc_id = normalize_id(heading.group("id").strip(), vocabulary, logger)
    title = heading.group("title")
    puml, steps, unmapped = build_puml(
        uc_id, title, text, vocabulary, backlinks, logger
    )
    if steps == 0:
        logger.error("uc.no_main_flow", file=path.name)
        return None
    if unmapped:
        logger.warning("uc.steps_unmapped", file=path.name, count=unmapped)
    logger.debug("uc.converted", file=path.name, uc=uc_id, steps=steps)
    if not dry_run:
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / f"{uc_id}.puml").write_text(puml, encoding="utf-8")
    return uc_id, steps


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--legacy-root", default=os.environ.get("SPECS_LEGACY"))
    parser.add_argument("--out", default=str(HERE.parents[1] / "specs" / "use-cases"))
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
    source_dir = legacy_root / "use-cases"
    if not source_dir.is_dir():
        print(f"ERROR [config] no use-cases directory: {source_dir}", file=sys.stderr)
        return 2

    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    logger = Logger(
        Path(args.log_dir) / f"convert-uc-{timestamp}.jsonl", args.log_level
    )
    vocabulary = yaml.safe_load(Path(args.vocabulary).read_text(encoding="utf-8"))
    backlinks = us_backlinks(legacy_root, vocabulary, logger)
    converted: dict[str, int] = {}
    skipped: list[str] = []
    try:
        for path in sorted(source_dir.glob("UC-*.md")):
            result = convert_file(
                path, Path(args.out), vocabulary, backlinks, args.dry_run, logger
            )
            if result:
                converted[result[0]] = result[1]
            else:
                skipped.append(path.name)
        logger.info(
            "uc.done",
            converted=len(converted),
            skipped=len(skipped),
            messages=sum(converted.values()),
            dry_run=args.dry_run,
        )
        if args.report:
            Path(args.report).write_text(
                json.dumps(
                    {"converted": converted, "skipped": skipped},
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
