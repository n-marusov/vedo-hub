#!/usr/bin/env python3
"""Validate specs/glossary.md structure and glossary references.

Rules:
    - every term heading (a heading followed by prose, not another heading) has a
      non-empty ``> aliases:`` line;
    - no duplicate term headings (case-insensitive);
    - every explicit ``glossary: [term, ...]`` reference in US/UC/FR/NFR artifacts
      resolves to a term heading or one of its aliases.

Usage:
    python3 tools/sdd-migration/check_glossary.py --check [--root specs]
"""

from __future__ import annotations

import argparse
import json
import os
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
DEFAULT_ROOT = HERE.parents[1] / "specs"
DEFAULT_LOG_DIR = HERE / "logs"

HEADING = re.compile(r"^(#{2,5})\s+(.+?)\s*$")
ALIAS_LINE = re.compile(r"^>\s*aliases:\s*(.*)$")
REFERENCE = re.compile(r"glossary:\s*\[(?P<items>[^\]]*)\]")
ARTIFACT_DIRS = ["user-stories", "use-cases", "fun-req", "nonfun-req", "business-rules"]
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


def parse_glossary(text: str) -> tuple[list[tuple[str, str, list[str]]], list[str]]:
    """Return (terms, problems); each term is (heading, aliases_line, aliases)."""
    lines = text.splitlines()
    problems: list[str] = []
    terms: list[tuple[str, str, list[str]]] = []
    seen: dict[str, int] = {}

    for index, line in enumerate(lines):
        match = HEADING.match(line)
        if not match or len(match.group(1)) < 3:
            continue
        heading = match.group(2)
        # Structural heading: the next non-empty line is another heading.
        nxt = index + 1
        while nxt < len(lines) and not lines[nxt].strip():
            nxt += 1
        if nxt < len(lines) and (
            HEADING.match(lines[nxt]) or lines[nxt].startswith("---")
        ):
            continue

        alias_line = ""
        cursor = index + 1
        while cursor < len(lines) and not lines[cursor].strip():
            cursor += 1
        alias_match = ALIAS_LINE.match(lines[cursor]) if cursor < len(lines) else None
        if alias_match:
            alias_line = lines[cursor]
        else:
            problems.append(
                f"line {index + 1}: term {heading!r} has no `> aliases:` line"
            )

        aliases = []
        if alias_line:
            raw = ALIAS_LINE.match(alias_line).group(1).strip()
            if not raw:
                problems.append(
                    f"line {cursor + 1}: term {heading!r} has empty aliases"
                )
            aliases = [item.strip() for item in raw.split(",") if item.strip()]

        key = heading.casefold()
        if key in seen:
            problems.append(
                f"line {index + 1}: duplicate heading {heading!r} (first at line {seen[key]})"
            )
        else:
            seen[key] = index + 1
        terms.append((heading, alias_line, aliases))
    return terms, problems


def term_index(terms: list[tuple[str, str, list[str]]]) -> dict[str, str]:
    index: dict[str, str] = {}
    for heading, _line, aliases in terms:
        index[heading.casefold()] = heading
        for alias in aliases:
            index[alias.casefold()] = heading
    return index


def check_references(root: Path, index: dict[str, str], logger: Logger) -> list[str]:
    problems: list[str] = []
    for directory in ARTIFACT_DIRS:
        base = root / directory
        if not base.exists():
            continue
        for path in sorted(base.rglob("*")):
            if path.suffix not in {".feature", ".puml", ".yaml", ".md", ".dmn"}:
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except (OSError, UnicodeDecodeError):
                continue
            for match in REFERENCE.finditer(text):
                for item in match.group("items").split(","):
                    name = item.strip().strip("'\"")
                    if not name:
                        continue
                    if name.casefold() not in index:
                        problems.append(
                            f"{path.relative_to(root).as_posix()}: glossary reference {name!r} is not defined"
                        )
                    else:
                        logger.debug("reference.resolved", path=str(path), term=name)
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--root", default=str(DEFAULT_ROOT))
    parser.add_argument("--log-dir", default=str(DEFAULT_LOG_DIR))
    parser.add_argument(
        "--log-level",
        default=os.environ.get("SDD_MIGRATION_LOG_LEVEL", "INFO"),
        choices=sorted(LEVELS),
    )
    args = parser.parse_args(argv)

    root = Path(args.root).resolve()
    glossary = root / "glossary.md"
    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    logger = Logger(
        Path(args.log_dir) / f"check-glossary-{timestamp}.jsonl", args.log_level
    )

    try:
        if not glossary.exists():
            logger.error("glossary.missing", path=str(glossary))
            return 1
        terms, problems = parse_glossary(glossary.read_text(encoding="utf-8"))
        for problem in problems:
            logger.error("glossary.invalid", problem=problem)
        logger.info("glossary.terms", count=len(terms))
        alias_covered = sum(1 for _h, _l, aliases in terms if aliases)
        logger.info("glossary.aliases", covered=alias_covered, total=len(terms))
        if alias_covered != len(terms):
            logger.warning("glossary.alias_gap", gap=len(terms) - alias_covered)

        index = term_index(terms)
        reference_problems = check_references(root, index, logger)
        for problem in reference_problems:
            logger.error("glossary.reference", problem=problem)
        return 0 if logger.errors == 0 else 1
    finally:
        logger.close()


if __name__ == "__main__":
    raise SystemExit(main())
