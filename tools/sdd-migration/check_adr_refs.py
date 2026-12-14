#!/usr/bin/env python3
"""Cross-check ADR references against the migration register.

Reads every ``specs/adr/ADR-*.md``, extracts source identifiers from the
normalized ``**Требования-источники:**`` block and from prose, and resolves them
against ``migration-map.yaml`` (legacy → target), the vision registries, the
existing ADR files, and ``open-questions.md``.

Emits ``tools/sdd-migration/adr-links.json`` with one row per reference:
``adr``, ``source_id``, ``target_id``, ``disposition`` (``resolved`` /
``tbd`` / ``dangling``).

Usage:
    python3 tools/sdd-migration/check_adr_refs.py [--resolve]
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DEFAULT_MAP = HERE / "migration-map.yaml"
DEFAULT_ADR_DIR = ROOT / "specs" / "adr"
DEFAULT_OUT = HERE / "adr-links.json"
DEFAULT_LOG_DIR = HERE / "logs"

ID_RE = re.compile(
    r"(?<![A-Za-z0-9_])"
    r"((?:US|UC|TC|BR|ADR|REQ-FR|REQ-NFR)-[A-Za-z0-9]+(?:[.\-][A-Za-z0-9]+)*"
    r"|(?:REQ-(?:BIZ|USR|FUN|NFR|CON))[.\-][A-Za-z0-9_.-]+"
    r"|VF\d+(?:\.\d+)?|G\d+|P\d+|D\d+|A\d+|KI-\d{3}|TBD-[A-Za-z0-9]+)"
)
LEGACY_PATH_REF = re.compile(r"`specs/requirements/(?P<id>REQ-[A-Za-z0-9_.-]+)\.md`")
SOURCE_BLOCK = re.compile(
    r"\*\*Требования-источники:\*\*\s*\n+```text\n(?P<body>.*?)```", re.DOTALL
)
# File extensions an ADR reference may carry around the id it points at.
REF_SUFFIXES = (".md", ".yaml", ".feature", ".puml")
PLACEHOLDER_LEN = 8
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


def load_map(path: Path) -> tuple[dict[str, str], set[str], dict[str, str]]:
    document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    legacy_to_target: dict[str, str] = {}
    target_ids: set[str] = set()
    path_by_legacy: dict[str, str] = {}
    for entry in document.get("entries", []):
        targets = entry.get("target_ids") or []
        target_ids.update(targets)
        target_path = entry.get("target_path") or ""
        for legacy in entry.get("legacy_ids") or []:
            if targets:
                legacy_to_target.setdefault(legacy, targets[0])
            if target_path.startswith("specs/"):
                path_by_legacy.setdefault(legacy, target_path)
        if target_path.startswith("specs/"):
            for target in targets:
                path_by_legacy.setdefault(target, target_path)
    return legacy_to_target, target_ids, path_by_legacy


def known_registries(root: Path) -> set[str]:
    ids: set[str] = set()
    vision = root / "specs" / "vision.md"
    if vision.exists():
        ids.update(ID_RE.findall(vision.read_text(encoding="utf-8")))
    open_questions = root / "specs" / "open-questions.md"
    if open_questions.exists():
        ids.update(ID_RE.findall(open_questions.read_text(encoding="utf-8")))
    for path in (root / "specs" / "adr").glob("ADR-*.md"):
        ids.add(path.stem)
    return ids


def source_block_ids(text: str) -> list[str]:
    match = SOURCE_BLOCK.search(text)
    if not match:
        return []
    ids: list[str] = []
    for line in match.group("body").splitlines():
        token = line.strip().strip("-`* ")
        if token and ID_RE.fullmatch(token):
            ids.append(token)
    return ids


def unresolved_placeholder(legacy_id: str) -> str:
    """Return the stable placeholder that stands in for an unresolved legacy id.

    The placeholder is derived only from the legacy id, so distinct ids stay
    distinct and every run of the tooling produces the same value.
    """
    digest = hashlib.sha1(legacy_id.encode("utf-8")).hexdigest()
    return f"TBD-{digest[:PLACEHOLDER_LEN]}"


def canonical_id(raw: str) -> str:
    """Strip trailing punctuation and a known file extension off a reference."""
    value = raw.strip().rstrip(".,;:")
    lowered = value.lower()
    for suffix in REF_SUFFIXES:
        if lowered.endswith(suffix):
            return value[: -len(suffix)]
    return value


def make_row(
    adr_name: str, source: str, target: str, disposition: str
) -> dict[str, str]:
    return {
        "adr": adr_name,
        "source_id": source,
        "target_id": target,
        "disposition": disposition,
    }


def resolve(
    adr_name: str,
    ids: list[str],
    legacy_map: dict[str, str],
    target_ids: set[str],
    known: set[str],
    logger: Logger,
    unresolved_originals: dict[str, str] | None = None,
) -> list[dict[str, str]]:
    """Resolve ADR references into registry rows, one row per (source, target)."""
    originals = unresolved_originals or {}
    rows: list[dict[str, str]] = []
    for raw_source in ids:
        source = canonical_id(raw_source)
        if not source:
            continue
        if source in target_ids:
            rows.append(make_row(adr_name, source, source, "resolved"))
            continue
        if source in legacy_map:
            rows.append(make_row(adr_name, source, legacy_map[source], "resolved"))
            continue
        if source.startswith("TBD-"):
            if source not in known:
                logger.warning("adr_ref.tbd_unregistered", adr=adr_name, source=source)
            row = make_row(adr_name, source, source, "tbd")
            original = originals.get(source)
            if original:
                row["unresolved_original"] = original
            rows.append(row)
            continue
        if source in known:
            rows.append(make_row(adr_name, source, source, "resolved"))
            continue
        if source.startswith("REQ-"):
            placeholder = unresolved_placeholder(source)
            logger.warning(
                "adr_ref.unresolved_requirement",
                adr=adr_name,
                source=source,
                target=placeholder,
            )
            row = make_row(adr_name, placeholder, placeholder, "tbd")
            row["unresolved_original"] = originals.get(placeholder, source)
            rows.append(row)
            continue
        logger.error("adr_ref.dangling", adr=adr_name, source=source)
        rows.append(make_row(adr_name, source, "", "dangling"))
    return dedupe_rows(rows)


def dedupe_rows(rows: list[dict[str, str]]) -> list[dict[str, str]]:
    """Collapse rows repeating a (source, target) pair, keeping any provenance."""
    kept: dict[tuple[str, str], dict[str, str]] = {}
    for row in rows:
        key = (row["source_id"], row["target_id"])
        existing = kept.get(key)
        if existing is None:
            kept[key] = row
            continue
        if "unresolved_original" not in existing and row.get("unresolved_original"):
            existing["unresolved_original"] = row["unresolved_original"]
    return list(kept.values())


def rewrite_adr(
    path: Path,
    legacy_map: dict[str, str],
    target_ids: set[str],
    path_by_legacy: dict[str, str],
) -> tuple[int, int, dict[str, str]]:
    """Replace legacy IDs with target IDs, giving each unresolved id its own TBD.

    Legacy `specs/requirements/<ID>.md` references are rewritten to a markdown
    link onto the registered target file so the corpus has no stale paths.
    Returns ``(replaced, unresolved, originals)`` where ``originals`` maps every
    derived placeholder back to the legacy requirement id it stands for.
    """
    text = path.read_text(encoding="utf-8")
    replaced = 0
    unresolved = 0
    originals: dict[str, str] = {}

    def swap(match: re.Match[str]) -> str:
        nonlocal replaced, unresolved
        token = match.group(1)
        core = canonical_id(token)
        suffix = token[len(core) :] if token.startswith(core) else ""
        if core in target_ids:
            return token
        if core in legacy_map:
            replaced += 1
            return legacy_map[core] + suffix
        if core.startswith("REQ-"):
            unresolved += 1
            placeholder = unresolved_placeholder(core)
            originals.setdefault(placeholder, core)
            return placeholder + suffix
        return token

    def swap_path(match: re.Match[str]) -> str:
        nonlocal replaced
        target_path = path_by_legacy.get(match.group("id"))
        if not target_path:
            return match.group(0)
        replaced += 1
        relative = "../" + target_path.removeprefix("specs/")
        return f"[{Path(target_path).name}]({relative})"

    parts: list[str] = []
    last = 0
    for match in LEGACY_PATH_REF.finditer(text):
        parts.append(ID_RE.sub(swap, text[last : match.start()]))
        parts.append(swap_path(match))
        last = match.end()
    parts.append(ID_RE.sub(swap, text[last:]))
    updated = "".join(parts)
    updated = updated.replace(
        ".ai-factory/traceability/traceability.ttl", "specs/traceability.yaml"
    ).replace("Antora docs и traceability.ttl", "Antora docs и specs/traceability.yaml")
    if updated != text:
        path.write_text(updated, encoding="utf-8")
    return replaced, unresolved, originals


def load_previous_provenance(path: Path, logger: Logger) -> dict[str, str]:
    """Reuse placeholder -> legacy id pairs from the registry about to be rewritten."""
    if not path.exists():
        return {}
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        logger.warning(
            "adr_refs.provenance_unreadable", out=str(path), error=str(error)
        )
        return {}
    if not isinstance(document, dict):
        return {}
    pairs: dict[str, str] = {}
    for row in document.get("links") or []:
        if not isinstance(row, dict):
            continue
        original = row.get("unresolved_original")
        source = row.get("source_id")
        if original and source:
            pairs.setdefault(source, original)
    return pairs


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--resolve", action="store_true")
    parser.add_argument("--adr-dir", default=str(DEFAULT_ADR_DIR))
    parser.add_argument("--map", default=str(DEFAULT_MAP))
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    parser.add_argument("--log-dir", default=str(DEFAULT_LOG_DIR))
    parser.add_argument(
        "--log-level",
        default=os.environ.get("SDD_MIGRATION_LOG_LEVEL", "INFO"),
        choices=sorted(LEVELS),
    )
    args = parser.parse_args(argv)

    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    logger = Logger(
        Path(args.log_dir) / f"check-adr-refs-{timestamp}.jsonl", args.log_level
    )
    try:
        legacy_map, target_ids, path_by_legacy = load_map(Path(args.map))
        known = known_registries(ROOT)
        originals = load_previous_provenance(Path(args.out), logger)
        rows: list[dict[str, str]] = []
        adr_dir = Path(args.adr_dir)
        for path in sorted(adr_dir.glob("ADR-*.md")):
            if args.resolve:
                replaced, unresolved, rewritten = rewrite_adr(
                    path, legacy_map, target_ids, path_by_legacy
                )
                originals.update(rewritten)
                logger.info(
                    "adr_refs.rewritten",
                    adr=path.name,
                    replaced=replaced,
                    unresolved=unresolved,
                )
            text = path.read_text(encoding="utf-8")
            declared = source_block_ids(text)
            prose = [value for value in ID_RE.findall(text) if value not in declared]
            rows.extend(
                resolve(
                    path.name,
                    declared + prose,
                    legacy_map,
                    target_ids,
                    known,
                    logger,
                    originals,
                )
            )
        Path(args.out).write_text(
            json.dumps(
                {"schema_version": 1, "links": rows}, ensure_ascii=False, indent=2
            )
            + "\n",
            encoding="utf-8",
        )
        counts: dict[str, int] = {}
        for row in rows:
            counts[row["disposition"]] = counts.get(row["disposition"], 0) + 1
        logger.info(
            "adr_refs.done",
            adrs=len(list(adr_dir.glob("ADR-*.md"))),
            links=len(rows),
            resolved=counts.get("resolved", 0),
            tbd=counts.get("tbd", 0),
            dangling=counts.get("dangling", 0),
            out=args.out,
        )
        return 0 if logger.errors == 0 else 1
    finally:
        logger.close()


if __name__ == "__main__":
    raise SystemExit(main())
