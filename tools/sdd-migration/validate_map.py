#!/usr/bin/env python3
"""Validate the legacy → SDD migration register.

Modes:
    --schema-only  shape, ID patterns, duplicates (no corpus coverage)
    --check        schema + 100% coverage of the legacy baseline + planned targets
    --check-files  --check + every planned target path exists on disk

The register is ``migration-map.yaml``; its shape is
``migration-map.schema.json``; target-ID vocabulary is ``vocabulary.yaml``.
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

try:
    import jsonschema
    import yaml
except ImportError as exc:  # pragma: no cover - environment guard
    print(
        f"ERROR [deps] missing Python dependency: {exc}. "
        "Run: uv pip install --python tools/sdd-migration/.venv/Scripts/python.exe "
        "-r tools/sdd-migration/requirements.txt",
        file=sys.stderr,
    )
    raise SystemExit(2)

HERE = Path(__file__).resolve().parent
DEFAULT_MAP = HERE / "migration-map.yaml"
DEFAULT_SCHEMA = HERE / "migration-map.schema.json"
DEFAULT_VOCABULARY = HERE / "vocabulary.yaml"
DEFAULT_BASELINE = HERE / "baseline.json"
DEFAULT_LOG_DIR = HERE / "logs"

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


def load_yaml(path: Path) -> Any:
    with path.open(encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def load_json(path: Path) -> Any:
    with path.open(encoding="utf-8") as fh:
        return json.load(fh)


def classify_target_id(target_id: str, vocabulary: dict[str, Any]) -> str | None:
    """Return the target class whose regex matches, or None."""
    patterns = vocabulary.get("id_patterns", {})
    for name in (
        "US",
        "UC",
        "TC",
        "BR",
        "ADR",
        "REQ-FR",
        "REQ-NFR",
        "TBD",
        "KI",
        "VF",
        "GOAL",
        "PROBLEM",
        "SUCCESS",
        "ASSUMPTION",
    ):
        pattern = patterns.get(name)
        if pattern and re.match(pattern, target_id):
            return name
    return None


def validate_id_vocabulary(
    entry: dict[str, Any], vocabulary: dict[str, Any], logger: Logger, index: int
) -> None:
    domains = vocabulary.get("domains", {})
    for target_id in entry.get("target_ids", []):
        kind = classify_target_id(target_id, vocabulary)
        if kind is None:
            logger.error(
                "id.invalid_pattern",
                index=index,
                target_id=target_id,
                legacy=entry.get("legacy_path"),
            )
            continue
        logger.debug("id.classified", target_id=target_id, class_=kind)
        if kind in {"US", "UC", "TC"}:
            l1 = target_id.split("-", 1)[1].split(".", 1)[0]
            if l1 not in domains:
                logger.error(
                    "id.unlisted_domain", index=index, target_id=target_id, l1=l1
                )
        if kind == "REQ-FR":
            fr_domains = set(vocabulary.get("fr_domains", []))
            qualifiers = set(vocabulary.get("qualifiers", {}).get("FR", []))
            parts = target_id[len("REQ-FR-") :].split(".")
            if len(parts) != 3:
                logger.error("id.malformed_fr", index=index, target_id=target_id)
                continue
            if parts[0] not in fr_domains:
                logger.error(
                    "id.unlisted_fr_domain",
                    index=index,
                    target_id=target_id,
                    domain=parts[0],
                )
            if parts[1] not in qualifiers:
                logger.error(
                    "id.unlisted_fr_qualifier",
                    index=index,
                    target_id=target_id,
                    qualifier=parts[1],
                )
        if kind == "REQ-NFR":
            nfr = vocabulary.get("qualifiers", {}).get("NFR", {})
            parts = target_id[len("REQ-NFR-") :].split(".")
            if len(parts) != 3:
                logger.error("id.malformed_nfr", index=index, target_id=target_id)
                continue
            if parts[0] not in set(nfr.get("areas", [])):
                logger.error(
                    "id.unlisted_nfr_area",
                    index=index,
                    target_id=target_id,
                    area=parts[0],
                )
            if parts[1] not in set(nfr.get("attributes", [])):
                logger.error(
                    "id.unlisted_nfr_attribute",
                    index=index,
                    target_id=target_id,
                    attribute=parts[1],
                )


def validate_unique(entries: list[dict[str, Any]], logger: Logger) -> None:
    by_legacy: dict[str, list[int]] = {}
    by_target: dict[str, list[int]] = {}
    for index, entry in enumerate(entries):
        by_legacy.setdefault(entry["legacy_path"], []).append(index)
        for target_id in entry.get("target_ids", []):
            by_target.setdefault(target_id, []).append(index)

    for legacy_path, indexes in by_legacy.items():
        if len(indexes) == 1:
            continue
        dispositions = {entries[i].get("disposition") for i in indexes}
        if dispositions <= {"split", "merged"}:
            logger.debug("legacy.multi_row", legacy_path=legacy_path, rows=len(indexes))
            continue
        logger.error(
            "legacy.duplicate_row",
            legacy_path=legacy_path,
            rows=len(indexes),
            dispositions=",".join(sorted(d for d in dispositions if d)),
        )

    for target_id, indexes in by_target.items():
        if len(indexes) > 1:
            logger.error(
                "target.duplicate_id",
                target_id=target_id,
                rows=",".join(str(i) for i in indexes),
            )


def validate_coverage(
    entries: list[dict[str, Any]], baseline: dict[str, Any], logger: Logger
) -> None:
    mapped = {entry["legacy_path"] for entry in entries}
    baseline_files = {item["path"]: item for item in baseline.get("files", [])}
    unmapped = sorted(set(baseline_files) - mapped)
    for path in unmapped:
        logger.error("coverage.unmapped", path=path)
    extra = sorted(mapped - set(baseline_files))
    for path in extra:
        logger.error("coverage.unknown_path", path=path)

    for entry in entries:
        disposition = entry.get("disposition")
        if disposition in {"converted", "split", "merged"} and not entry.get(
            "target_path"
        ):
            logger.error(
                "coverage.missing_target_path", legacy_path=entry["legacy_path"]
            )
        if disposition == "split" and not entry.get("target_ids"):
            logger.error(
                "coverage.missing_target_ids", legacy_path=entry["legacy_path"]
            )

    for path, item in baseline_files.items():
        group = [e for e in entries if e["legacy_path"] == path]
        if not group:
            continue
        expected = set(item.get("grouped_ids") or item.get("ids") or [])
        actual: set[str] = set()
        for entry in group:
            actual.update(entry.get("legacy_ids", []))
        missing = expected - actual
        if missing:
            logger.error(
                "coverage.missing_legacy_ids",
                path=path,
                missing=",".join(sorted(missing)),
            )


def validate_files(entries: list[dict[str, Any]], root: Path, logger: Logger) -> None:
    for entry in entries:
        target = entry.get("target_path")
        if not target:
            continue
        candidate = root / target
        if not candidate.exists():
            logger.error(
                "target.missing",
                legacy_path=entry.get("legacy_path"),
                target_path=target,
            )
        else:
            logger.debug("target.exists", target_path=target)


def run(args: argparse.Namespace, logger: Logger) -> int:
    map_path = Path(args.map)
    if not map_path.exists():
        logger.error("config.missing_map", path=str(map_path))
        return 2
    schema = load_json(Path(args.schema))
    raw_vocabulary = load_yaml(Path(args.vocabulary))
    if raw_vocabulary is None:
        logger.warning("vocabulary.empty_document", path=str(args.vocabulary))
    vocabulary = raw_vocabulary or {}
    document = load_yaml(map_path)
    if document is None:
        logger.warning("map.empty_document", path=str(map_path))
    document = document or {}
    entries: list[dict[str, Any]] = document.get("entries", [])

    validator = jsonschema.Draft202012Validator(schema)
    for error in sorted(validator.iter_errors(document), key=lambda e: list(e.path)):
        path = "/".join(str(part) for part in error.path) or "<root>"
        logger.error("schema.violation", path=path, message=error.message)

    for index, entry in enumerate(entries):
        if entry.get("disposition") not in {"converted", "split", "merged", "archived"}:
            logger.warning(
                "disposition.unknown",
                index=index,
                value=str(entry.get("disposition")),
            )
        validate_id_vocabulary(entry, vocabulary, logger, index)
        logger.debug(
            "entry.validated",
            index=index,
            legacy_path=entry.get("legacy_path"),
            disposition=entry.get("disposition"),
            targets=len(entry.get("target_ids", [])),
        )

    validate_unique(entries, logger)

    if args.check_files:
        default_root = Path(__file__).resolve().parents[2]
        validate_files(entries, Path(args.root or default_root), logger)

    if args.schema_only:
        logger.info("validate.done", mode="schema-only", entries=len(entries))
        return 0 if logger.errors == 0 else 1

    baseline_path = Path(args.baseline)
    if not baseline_path.exists():
        logger.error("config.missing_baseline", path=str(baseline_path))
        return 2
    validate_coverage(entries, load_json(baseline_path), logger)

    mapped = {
        entry["legacy_path"]
        for entry in entries
        if entry.get("disposition") != "archived"
    }
    logger.info(
        "validate.done",
        mode="check-files" if args.check_files else "check",
        entries=len(entries),
        converted=sum(1 for e in entries if e.get("disposition") == "converted"),
        split=sum(1 for e in entries if e.get("disposition") == "split"),
        merged=sum(1 for e in entries if e.get("disposition") == "merged"),
        archived=sum(1 for e in entries if e.get("disposition") == "archived"),
        mapped=len(mapped),
    )
    return 0 if logger.errors == 0 else 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--schema-only", action="store_true")
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--check-files", action="store_true")
    parser.add_argument("--map", default=str(DEFAULT_MAP))
    parser.add_argument("--schema", default=str(DEFAULT_SCHEMA))
    parser.add_argument("--vocabulary", default=str(DEFAULT_VOCABULARY))
    parser.add_argument("--baseline", default=str(DEFAULT_BASELINE))
    parser.add_argument(
        "--root", default=None, help="Repository root for --check-files."
    )
    parser.add_argument("--log-dir", default=str(DEFAULT_LOG_DIR))
    parser.add_argument(
        "--log-level",
        default=os.environ.get("SDD_MIGRATION_LOG_LEVEL", "INFO"),
        choices=sorted(LEVELS),
    )
    args = parser.parse_args(argv)

    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    mode_name = (
        "schema" if args.schema_only else ("files" if args.check_files else "check")
    )
    logger = Logger(
        Path(args.log_dir) / f"validate-map-{mode_name}-{timestamp}.jsonl",
        args.log_level,
    )
    try:
        return run(args, logger)
    finally:
        logger.close()


if __name__ == "__main__":
    raise SystemExit(main())
