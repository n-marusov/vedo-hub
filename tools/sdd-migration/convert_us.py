#!/usr/bin/env python3
"""Convert legacy user-story cards to Russian Gherkin ``.feature`` files.

Source: ``$SPECS_LEGACY/user-stories/US-*.md`` (fenced ```gherkin block).
Target: ``specs/user-stories/US-*.feature``.

The converter is deterministic: same input, same output. It never invents
scenario steps; it translates keywords, adds metadata comments, and normalizes
tags. ``E2E-*`` and ``_matrix.md`` are routed elsewhere (QA/traceability).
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
DEFAULT_VOCABULARY = HERE / "vocabulary.yaml"
DEFAULT_LOG_DIR = HERE / "logs"
DEFAULT_REGISTER = HERE / "migration-map.yaml"

_REGISTER_CACHE: dict[str, dict[str, str]] = {}


def load_legacy_map(path: Path) -> dict[str, str]:
    """Map every legacy id in the migration register to its emitted target id.

    A user story may reference a use case by its legacy id (``UC-projects.fork``)
    while the artifact is emitted under the normalized id; without this bridge the
    reference survives into the corpus as a dangling link.
    """
    key = str(path)
    cached = _REGISTER_CACHE.get(key)
    if cached is not None:
        return cached
    document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    mapping: dict[str, str] = {}
    for entry in document.get("entries", []):
        targets = entry.get("target_ids") or []
        if not targets:
            continue
        for legacy in entry.get("legacy_ids") or []:
            mapping.setdefault(legacy, targets[0])
    _REGISTER_CACHE[key] = mapping
    return mapping


GHERKIN_BLOCK = re.compile(r"```gherkin\n(?P<body>.*?)```", re.DOTALL)
HEADING = re.compile(r"^#\s+(?P<id>US-[^:]+):\s*(?P<title>.+)$", re.MULTILINE)
TAG_LINE = re.compile(r"^\s*@.*$")
FEATURE_LINE = re.compile(r"^\s*Feature:\s*(?P<title>.*)$")
KEYWORDS = [
    ("Scenario Outline:", "Структура сценария:"),
    ("Scenario Template:", "Структура сценария:"),
    ("Scenario:", "Сценарий:"),
    ("Background:", "Предыстория:"),
    ("Examples:", "Примеры:"),
    ("Feature:", "Функция:"),
    ("Given ", "Дано "),
    ("When ", "Когда "),
    ("Then ", "Тогда "),
    ("And ", "И "),
    ("Или ", "И "),
    ("But ", "Но "),
]
ROLE_RE = re.compile(r"аутентифицирован(?:а)? как|authenticated as", re.IGNORECASE)

# ADR/UC coverage gaps: accessibility stories have no explicit @UC tag.
UC_FALLBACK = {
    "a11y.account": "UC-admin.access.manage-membership-and-permissions",
    "a11y.auth": "UC-api.auth.issue-and-validate-jwt-tokens",
    "a11y.classes": "UC-editor.classes.manage-class-lifecycle",
    "a11y.comments": "UC-team.comments.discuss-merge-request-changes",
    "a11y.editing": "UC-editor.classes.manage-class-lifecycle",
    "a11y.i18n": "UC-admin.system.manage-platform-configuration",
    "a11y.individuals": "UC-abox.individuals.manage-individual-lifecycle",
    "a11y.navigation": "UC-browse.tree.view-ontology-tree-and-graph",
    "a11y.properties": "UC-editor.properties.manage-property-lifecycle",
    "a11y.publish": "UC-browse.public.view-published-ontology",
    "a11y.search": "UC-browse.search.search-ontology-elements",
    "a11y.versioning": "UC-git.commits.manage-commit-history",
    "browse.public": "UC-browse.public.view-published-ontology",
}
# Dangling @UC tags in legacy stories that point at a non-existent UC.
UC_REWRITES = {
    "UC-auth.keycloak-oidc-login": "UC-api.auth.issue-and-validate-jwt-tokens",
}
EVENTS = {
    "editor.classes": "ClassCreated",
    "team.comments": "CommentAdded",
    "git.commits": "CommitCreated",
    "io.publish": "OntologyPublished",
    "io.export": "OntologyExported",
    "io.import": "OntologyImported",
    "io.document": "OntologyExtractedFromDocument",
    "org.groups": "GroupCreated",
    "org.projects": "ProjectCreated",
    "projects.lifecycle": "ProjectCreated",
    "admin.backup": "BackupCreated",
    "admin.migration": "MigrationApplied",
    "diagnostics.trace": "IncidentDiagnosed",
    "support.tickets": "SupportTicketCreated",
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
            normalized = f"US-{l1}.{l2}.{action}"
            logger.warning("us.two_segment", legacy=stem, normalized=normalized)
            return normalized
    return stem


def translate_gherkin(body: str) -> str:
    lines = body.splitlines()
    out: list[str] = []
    for line in lines:
        stripped = line.lstrip()
        indent = line[: len(line) - len(stripped)]
        translated = stripped
        for source, target in KEYWORDS:
            if stripped.startswith(source):
                translated = target + stripped[len(source) :]
                break
        out.append(indent + translated)
    return "\n".join(out)


def extract_actor(body: str) -> str:
    for line in body.splitlines():
        match = re.search(r'"(?P<role>[^"]+)"', line)
        if match and ROLE_RE.search(line):
            return match.group("role")
    return "Пользователь"


def split_feature(body: str) -> tuple[list[str], str, list[str]]:
    lines = body.splitlines()
    tags: list[str] = []
    feature_index = None
    for index, line in enumerate(lines):
        if (
            TAG_LINE.match(line)
            and feature_index is None
            and not line.strip().startswith("#")
        ):
            tags.extend(line.split())
        if FEATURE_LINE.match(line) and feature_index is None:
            feature_index = index
            break
    if feature_index is None:
        return tags, "", lines
    return tags, lines[feature_index], lines[feature_index + 1 :]


def tag_value(tags: list[str], prefix: str) -> str | None:
    for tag in tags:
        if tag.startswith(prefix):
            return tag[1:]
    return None


def build_output(
    us_id: str,
    title: str,
    body: str,
    vocabulary: dict[str, Any],
    logger: Logger,
    legacy_map: dict[str, str] | None = None,
) -> str:
    tags, _feature_line, rest = split_feature(body)
    rest = translate_gherkin("\n".join(rest)).splitlines()
    segments = us_id.split("-", 1)[-1].split(".")
    if len(segments) < 2:
        logger.warning("us.id_single_segment", us=us_id)
    l1 = segments[0]
    l2 = segments[1] if len(segments) > 1 else ""
    priority = tag_value(tags, "@P") or "P2"
    if not tag_value(tags, "@P"):
        logger.warning("us.missing_priority", us=us_id)
    uc = tag_value(tags, "@UC-")
    if uc:
        mapped = (legacy_map or {}).get(uc)
        if mapped and mapped != uc:
            logger.debug("us.uc_mapped", us=us_id, legacy=uc, uc=mapped)
            uc = mapped
        else:
            uc = UC_REWRITES.get(uc, uc)
    if not uc:
        uc = UC_FALLBACK.get(f"{l1}.{l2}") or UC_FALLBACK.get(l1)
        if uc:
            logger.warning("us.uc_fallback", us=us_id, uc=uc)
        else:
            logger.warning("us.uc_missing", us=us_id)
            uc = "не определён"
    vision = (vocabulary.get("domains", {}).get(l1) or {}).get("vision", "VF1")
    events = EVENTS.get(f"{l1}.{l2}", "не заданы")
    maturity = (
        "as is" if any(tag in {"@implemented", "@as-is"} for tag in tags) else "to be"
    )
    channel = (
        "API"
        if l1 == "api"
        else ("CLI" if "CLI" in body or "`vedo-cli`" in body else "GUI")
    )

    normalized_tags = [f"@{us_id}"]
    if uc and not uc.startswith("не "):
        normalized_tags.append(f"@{uc}")
    normalized_tags.append(f"@{priority}")
    normalized_tags.extend([f"@{l1}", f"@{l2}"])

    title_text = title.strip() if title.strip() else us_id
    lines = [
        "# language: ru",
        f"# Роль: {extract_actor(body)}",
        f"# Ценность: {title_text}",
        f"# Приоритет: {priority}",
        f"# Канал: {channel}",
        f"# Ключевая функция: {vision}",
        f"# Анализ-UC: {uc}",
        f"# Класс: {maturity}",
        f"# События: {events}",
        "",
        " ".join(dict.fromkeys(normalized_tags)),
        "",
        f"Функция: {us_id} {title_text}",
    ]
    lines.extend(rest)
    return "\n".join(lines).rstrip() + "\n"


def convert_file(
    path: Path,
    out_dir: Path,
    vocabulary: dict[str, Any],
    dry_run: bool,
    logger: Logger,
    legacy_map: dict[str, str] | None = None,
) -> str | None:
    text = path.read_text(encoding="utf-8")
    block = GHERKIN_BLOCK.search(text)
    if not block:
        logger.error("us.no_gherkin", file=path.name)
        return None
    heading = HEADING.search(text)
    stem = path.stem
    us_id = normalize_id(stem, vocabulary, logger)
    title = heading.group("title") if heading else stem
    body = block.group("body")
    output = build_output(us_id, title, body, vocabulary, logger, legacy_map)
    logger.debug("us.converted", file=path.name, us=us_id, bytes=len(output))
    if not dry_run:
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / f"{us_id}.feature").write_text(output, encoding="utf-8")
    return us_id


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--legacy-root", default=os.environ.get("SPECS_LEGACY"))
    parser.add_argument(
        "--out", default=str(HERE.parents[1] / "specs" / "user-stories")
    )
    parser.add_argument("--vocabulary", default=str(DEFAULT_VOCABULARY))
    parser.add_argument(
        "--register",
        default=str(DEFAULT_REGISTER),
        help="migration register used to rewrite legacy ids",
    )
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
    source_dir = Path(args.legacy_root).resolve() / "user-stories"
    if not source_dir.is_dir():
        print(
            f"ERROR [config] no user-stories directory: {source_dir}", file=sys.stderr
        )
        return 2

    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    logger = Logger(
        Path(args.log_dir) / f"convert-us-{timestamp}.jsonl", args.log_level
    )
    vocabulary = yaml.safe_load(Path(args.vocabulary).read_text(encoding="utf-8"))
    legacy_map = load_legacy_map(Path(args.register))
    logger.info("us.register_loaded", ids=len(legacy_map))
    converted: list[str] = []
    skipped: list[str] = []
    try:
        for path in sorted(source_dir.glob("US-*.md")):
            us_id = convert_file(
                path, Path(args.out), vocabulary, args.dry_run, logger, legacy_map
            )
            if us_id:
                converted.append(us_id)
            else:
                skipped.append(path.name)
        for path in sorted(source_dir.glob("E2E-*.md")):
            logger.info("us.routed_to_qa", file=path.name)
        logger.info(
            "us.done",
            converted=len(converted),
            skipped=len(skipped),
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
