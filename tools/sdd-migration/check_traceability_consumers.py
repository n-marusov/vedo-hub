#!/usr/bin/env python3
"""Inventory consumers of the legacy traceability TTL and check dispositions.

Every active file in the repository that mentions
``.ai-factory/traceability/traceability.ttl`` must have a recorded disposition in
``traceability-consumers.yaml``. Historical artifacts (plans, patches, evolution
logs, QA reports, archives, research notes) are out of scope: they describe past
work and are excluded from the cutover.

Exit codes:
    0  every active consumer is listed and its disposition still holds
    1  an unlisted consumer, a stale disposition, or a missing required artifact
    2  configuration error
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
DEFAULT_ROOT = HERE.parents[1]
DEFAULT_DISPOSITIONS = HERE / "traceability-consumers.yaml"
DEFAULT_LOG_DIR = HERE / "logs"

TTL_REFERENCE = "traceability.ttl"
TTL_PATH = Path(".ai-factory/traceability/traceability.ttl")
PROJECTION_NOTE = "generated TTL projection"

SCAN_ROOTS = [
    ".ai-factory",
    ".agents",
    "tools",
    "specs",
    "deploy",
    "tests",
    "docs",
]
SCAN_FILES = ["AGENTS.md", "README.md", "Makefile"]

EXCLUDED_DIRS = {
    ".git",
    "node_modules",
    ".venv",
    "venv",
    "__pycache__",
    ".pytest_cache",
    "logs",
    "plans",
    "patches",
    "evolution",
    "evolutions",
    "archive",
    "qa",
}
# Historical reports and the registry itself name the legacy path but do not
# consume it; they are out of scope for the cutover.
EXCLUDED_PATHS = {
    "RESEARCH.md",
    ".ai-factory/p0-roadmap-coverage.md",
    ".ai-factory/test-quality-report.md",
    "tools/sdd-migration/check_traceability_consumers.py",
    "tools/sdd-migration/traceability-consumers.yaml",
    "tools/sdd-migration/traceability.skeleton.yaml",
    "tools/sdd-migration/build_traceability.py",
    "tools/sdd-migration/convert_ttl.py",
    "specs/traceability.yaml",
}
TEXT_SUFFIXES = {
    ".md",
    ".sh",
    ".py",
    ".yaml",
    ".yml",
    ".toml",
    ".json",
    ".adoc",
    ".txt",
}
MAX_BYTES = 512 * 1024

LEVELS = {"DEBUG": 10, "INFO": 20, "WARN": 30, "ERROR": 40}
VALID_DISPOSITIONS = {"rewrite", "keep-projection", "keep-doc"}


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


def is_text_file(path: Path) -> bool:
    if path.suffix not in TEXT_SUFFIXES and path.name != "Makefile":
        return False
    try:
        return path.stat().st_size <= MAX_BYTES
    except OSError:
        return False


def iter_candidates(root: Path) -> list[Path]:
    candidates: list[Path] = []
    for directory in SCAN_ROOTS:
        base = root / directory
        if not base.exists():
            continue
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = sorted(
                name
                for name in dirnames
                if name not in EXCLUDED_DIRS and not name.startswith(".")
            )
            for name in sorted(filenames):
                path = Path(dirpath) / name
                if path.relative_to(root).as_posix() in EXCLUDED_PATHS:
                    continue
                if is_text_file(path):
                    candidates.append(path)
    for name in SCAN_FILES:
        path = root / name
        if path.is_file() and name not in EXCLUDED_PATHS:
            candidates.append(path)
    return candidates


def find_consumers(root: Path, logger: Logger) -> dict[str, list[int]]:
    found: dict[str, list[int]] = {}
    for path in iter_candidates(root):
        try:
            text = path.read_text(encoding="utf-8", errors="strict")
        except (OSError, UnicodeDecodeError):
            continue
        if TTL_REFERENCE not in text:
            continue
        rel = path.relative_to(root).as_posix()
        lines = [
            index
            for index, line in enumerate(text.splitlines(), start=1)
            if TTL_REFERENCE in line
        ]
        found[rel] = lines
        logger.debug("consumer.found", path=rel, lines=len(lines))
    return found


def load_dispositions(path: Path) -> dict[str, dict[str, Any]]:
    import yaml

    with path.open(encoding="utf-8") as fh:
        data = yaml.safe_load(fh) or {}
    entries: dict[str, dict[str, Any]] = {}
    for entry in data.get("consumers", []):
        entries[entry["path"]] = entry
    return entries


def check(root: Path, dispositions: dict[str, dict[str, Any]], logger: Logger) -> None:
    consumers = find_consumers(root, logger)
    for path in sorted(consumers):
        if path not in dispositions:
            logger.error("consumer.unlisted", path=path, lines=len(consumers[path]))
        else:
            logger.debug(
                "consumer.matched",
                path=path,
                disposition=dispositions[path].get("disposition"),
            )

    for path, entry in sorted(dispositions.items()):
        disposition = entry.get("disposition")
        if disposition not in VALID_DISPOSITIONS:
            logger.error(
                "consumer.invalid_disposition", path=path, value=str(disposition)
            )
            continue
        if path not in consumers:
            logger.warning("consumer.not_found", path=path, disposition=disposition)
        if disposition == "keep-doc":
            continue
        if not (root / path).exists():
            logger.error("consumer.missing_file", path=path)

    ttl_exists = (root / TTL_PATH).exists()
    logger.info(
        "consumer.summary",
        consumers=len(consumers),
        rewrite=sum(
            1
            for p in consumers
            if dispositions.get(p, {}).get("disposition") == "rewrite"
        ),
        keep_projection=sum(
            1
            for p in consumers
            if dispositions.get(p, {}).get("disposition") == "keep-projection"
        ),
        ttl_exists=ttl_exists,
    )

    if not ttl_exists:
        unrewritten = [
            path
            for path in consumers
            if dispositions.get(path, {}).get("disposition") == "rewrite"
        ]
        if unrewritten:
            for path in unrewritten:
                logger.error("consumer.reads_missing_ttl", path=path)
        else:
            logger.info(
                "consumer.projection_required",
                note=PROJECTION_NOTE,
                paths=",".join(
                    path
                    for path in consumers
                    if dispositions.get(path, {}).get("disposition")
                    == "keep-projection"
                ),
            )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=str(DEFAULT_ROOT))
    parser.add_argument("--dispositions", default=str(DEFAULT_DISPOSITIONS))
    parser.add_argument("--log-dir", default=str(DEFAULT_LOG_DIR))
    parser.add_argument(
        "--log-level",
        default=os.environ.get("SDD_MIGRATION_LOG_LEVEL", "INFO"),
        choices=sorted(LEVELS),
    )
    parser.add_argument(
        "--json", action="store_true", help="Emit a JSON report to stdout."
    )
    args = parser.parse_args(argv)

    root = Path(args.root).resolve()
    if not (root / ".git").exists():
        print(f"ERROR [config] not a repository root: {root}", file=sys.stderr)
        return 2

    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    logger = Logger(
        Path(args.log_dir) / f"traceability-consumers-{timestamp}.jsonl", args.log_level
    )
    try:
        try:
            dispositions = load_dispositions(Path(args.dispositions))
        except (OSError, KeyError, ValueError) as exc:
            logger.error(
                "dispositions.unreadable", path=args.dispositions, error=str(exc)
            )
            return 2
        check(root, dispositions, logger)
        if args.json:
            print(
                json.dumps(
                    {
                        "consumers": sorted(find_consumers(root, logger)),
                        "errors": logger.errors,
                    },
                    ensure_ascii=False,
                    indent=2,
                )
            )
        return 0 if logger.errors == 0 else 1
    finally:
        logger.close()


if __name__ == "__main__":
    raise SystemExit(main())
