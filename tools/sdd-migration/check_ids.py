#!/usr/bin/env python3
"""Validate the frozen SDD vocabulary and corpus identifiers.

Modes:
    --vocabulary   validate vocabulary.yaml itself (unique L1/L2, enums, regexes)
    --check        scan a corpus root and validate every artifact ID
    --from-map     validate target IDs recorded in migration-map.yaml
    --ids ...      validate explicit identifiers for quick checks

The vocabulary file is the single source of truth; this script never restates
the domain or qualifier lists.
"""

from __future__ import annotations

import argparse
import json
import os
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml

HERE = Path(__file__).resolve().parent
DEFAULT_VOCABULARY = HERE / "vocabulary.yaml"
DEFAULT_MAP = HERE / "migration-map.yaml"
DEFAULT_LOG_DIR = HERE / "logs"

LEVELS = {"DEBUG": 10, "INFO": 20, "WARN": 30, "ERROR": 40}

REQUIRED_PATTERNS = [
    "US",
    "UC",
    "TC",
    "REQ-FR",
    "REQ-NFR",
    "BR",
    "ADR",
    "TBD",
    "KI",
    "VF",
    "GOAL",
    "PROBLEM",
    "SUCCESS",
    "ASSUMPTION",
]
CORPUS_GLOBS = {
    "US": ("user-stories", "US-*.feature", True),
    "UC": ("use-cases", "UC-*.puml", True),
    "TC": ("qa", "TC-*.feature", True),
    "REQ-FR": ("fun-req", "REQ-FR-*.yaml", True),
    "REQ-NFR": ("nonfun-req", "REQ-NFR-*.yaml", True),
    "BR": ("business-rules", "BR-*.yaml", True),
    "ADR": ("adr", "ADR-*.md", True),
}


class DuplicateKeyError(ValueError):
    """Raised when a YAML mapping repeats a key."""


class UniqueKeyLoader(yaml.SafeLoader):
    """SafeLoader that rejects duplicate mapping keys instead of keeping the last."""

    def construct_mapping(
        self, node: yaml.MappingNode, deep: bool = False
    ) -> dict[Any, Any]:  # type: ignore[override]
        mapping: dict[Any, Any] = {}
        for key_node, value_node in node.value:
            key = self.construct_object(key_node, deep=deep)
            if key in mapping:
                raise DuplicateKeyError(f"duplicate key: {key!r}")
            mapping[key] = self.construct_object(value_node, deep=deep)
        return mapping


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


def load_vocabulary(path: Path) -> dict[str, Any]:
    with path.open(encoding="utf-8") as fh:
        return yaml.load(fh, Loader=UniqueKeyLoader)


def validate_vocabulary(vocab: dict[str, Any]) -> list[str]:
    """Return a list of problems; empty means the vocabulary is valid."""
    problems: list[str] = []
    if vocab.get("schema_version") != 1:
        problems.append("schema_version must be 1")

    domains = vocab.get("domains") or {}
    if not domains:
        problems.append("domains is empty")
    for l1, spec in domains.items():
        if not re.fullmatch(r"[a-z][a-z0-9]*", str(l1)):
            problems.append(f"invalid L1 token: {l1!r}")
        if not isinstance(spec, dict):
            problems.append(f"domain {l1} must be a mapping")
            continue
        vision = spec.get("vision")
        if not vision or not re.fullmatch(r"VF[0-9]+(?:\.[0-9]+)?", str(vision)):
            problems.append(f"domain {l1} has no valid vision link: {vision!r}")
        subdomains = spec.get("subdomains") or []
        if not subdomains:
            problems.append(f"domain {l1} has no subdomains (L2)")
        seen: set[str] = set()
        for l2 in subdomains:
            if l2 in seen:
                problems.append(f"duplicate L2 {l2!r} in domain {l1}")
            seen.add(l2)
            if not re.fullmatch(r"[a-z][a-z0-9-]*", str(l2)):
                problems.append(f"invalid L2 token in {l1}: {l2!r}")

    for l1, l2 in (vocab.get("two_segment_normalization") or {}).items():
        if l1 not in domains:
            problems.append(f"two_segment_normalization references unknown L1: {l1}")
        elif l2 not in domains[l1].get("subdomains", []):
            problems.append(
                f"two_segment_normalization L2 {l2!r} is not in domain {l1}"
            )

    fr_qualifiers = set((vocab.get("qualifiers") or {}).get("FR") or [])
    if not fr_qualifiers:
        problems.append("qualifiers.FR is empty")
    nfr = (vocab.get("qualifiers") or {}).get("NFR") or {}
    if not nfr.get("areas"):
        problems.append("qualifiers.NFR.areas is empty")
    if not nfr.get("attributes"):
        problems.append("qualifiers.NFR.attributes is empty")
    for attribute in nfr.get("attributes") or []:
        if not re.fullmatch(r"[a-z][a-z0-9-]*", str(attribute)):
            problems.append(f"invalid NFR attribute token: {attribute!r}")

    adr = vocab.get("adr") or {}
    for level in adr.get("levels") or []:
        if level not in {"BIZ", "DES", "IMPL"}:
            problems.append(f"invalid ADR level: {level!r}")
    for area in adr.get("areas") or []:
        if not re.fullmatch(r"[A-Z]{2,}", str(area)):
            problems.append(f"invalid ADR area token: {area!r}")

    br_types = set((vocab.get("business_rule") or {}).get("types") or [])
    if not br_types:
        problems.append("business_rule.types is empty")

    patterns = vocab.get("id_patterns") or {}
    for name in REQUIRED_PATTERNS:
        pattern = patterns.get(name)
        if not pattern:
            problems.append(f"missing id_patterns.{name}")
            continue
        try:
            re.compile(pattern)
        except re.error as exc:
            problems.append(f"id_patterns.{name} does not compile: {exc}")
    return problems


def classify_identifier(identifier: str, vocab: dict[str, Any]) -> str | None:
    for name in REQUIRED_PATTERNS:
        pattern = vocab.get("id_patterns", {}).get(name)
        if pattern and re.fullmatch(pattern, identifier):
            return name
    return None


def validate_identifier(
    identifier: str, vocab: dict[str, Any], kind: str | None = None
) -> list[str]:
    """Return problems for a single identifier (optionally constrained to a class)."""
    problems: list[str] = []
    domains = vocab.get("domains") or {}
    detected = classify_identifier(identifier, vocab)
    if detected is None:
        return [f"{identifier}: does not match any ID grammar"]
    if kind and detected != kind:
        problems.append(f"{identifier}: expected class {kind}, matched {detected}")

    if detected in {"US", "UC", "TC"}:
        l1, l2 = identifier.split("-", 1)[1].split(".")[:2]
        if l1 not in domains:
            problems.append(f"{identifier}: unlisted L1 domain {l1!r}")
        elif l2 not in domains[l1].get("subdomains", []):
            problems.append(f"{identifier}: unlisted L2 subdomain {l2!r} in {l1}")

    if detected == "REQ-FR":
        parts = identifier[len("REQ-FR-") :].split(".")
        fr_domains = set(vocab.get("fr_domains") or [])
        qualifiers = set((vocab.get("qualifiers") or {}).get("FR") or [])
        if len(parts) != 3:
            problems.append(f"{identifier}: expected domain.qualifier.action")
        else:
            if parts[0] not in fr_domains:
                problems.append(f"{identifier}: unlisted FR domain {parts[0]!r}")
            if parts[1] not in qualifiers:
                problems.append(f"{identifier}: unlisted FR qualifier {parts[1]!r}")

    if detected == "REQ-NFR":
        parts = identifier[len("REQ-NFR-") :].split(".")
        nfr = (vocab.get("qualifiers") or {}).get("NFR") or {}
        areas = set(nfr.get("areas") or [])
        attributes = set(nfr.get("attributes") or [])
        if len(parts) != 3:
            problems.append(f"{identifier}: expected area.qualifier.attribute")
        else:
            if parts[0] not in areas:
                problems.append(f"{identifier}: unlisted NFR area {parts[0]!r}")
            if parts[1] not in attributes:
                problems.append(f"{identifier}: unlisted NFR attribute {parts[1]!r}")

    if detected == "ADR":
        level = identifier.split(".")[0].split("-", 1)[1]
        area = identifier.split(".")[1]
        adr = vocab.get("adr") or {}
        if level not in set(adr.get("levels") or []):
            problems.append(f"{identifier}: unlisted ADR level {level!r}")
        if area not in set(adr.get("areas") or []):
            problems.append(f"{identifier}: unlisted ADR area {area!r}")

    # BR types are enumerated by id_patterns.BR above, so a wrong type never
    # reaches this point; business_rule.types exists for converters and docs.
    return problems


def scan_corpus(root: Path, vocab: dict[str, Any], logger: Logger) -> list[str]:
    problems: list[str] = []
    seen: dict[str, Path] = {}
    for kind, (subdir, pattern, strip_suffix) in CORPUS_GLOBS.items():
        directory = root / subdir
        if not directory.exists():
            continue
        for path in sorted(directory.glob(pattern)):
            identifier = path.stem if strip_suffix else path.name
            problems.extend(validate_identifier(identifier, vocab, kind))
            if identifier in seen:
                problems.append(
                    f"{identifier}: duplicate ID in {path} and {seen[identifier]}"
                )
            else:
                seen[identifier] = path
            logger.debug("id.checked", kind=kind, id=identifier, path=str(path))
    logger.info("corpus.scanned", root=str(root), ids=len(seen), problems=len(problems))
    return problems


def validate_map_targets(
    map_path: Path, vocab: dict[str, Any], logger: Logger
) -> list[str]:
    problems: list[str] = []
    if not map_path.exists():
        return [f"{map_path}: migration map not found"]
    with map_path.open(encoding="utf-8") as fh:
        data = yaml.safe_load(fh) or {}
    for entry in data.get("entries", []):
        for target_id in entry.get("target_ids", []):
            problems.extend(validate_identifier(target_id, vocab))
    logger.info("map.scanned", path=str(map_path), problems=len(problems))
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--vocabulary", action="store_true")
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--from-map", action="store_true")
    parser.add_argument("--ids", nargs="*", default=[])
    parser.add_argument("--vocabulary-file", default=str(DEFAULT_VOCABULARY))
    parser.add_argument("--map", default=str(DEFAULT_MAP))
    parser.add_argument("--root", default="specs")
    parser.add_argument("--log-dir", default=str(DEFAULT_LOG_DIR))
    parser.add_argument(
        "--log-level",
        default=os.environ.get("SDD_MIGRATION_LOG_LEVEL", "INFO"),
        choices=sorted(LEVELS),
    )
    args = parser.parse_args(argv)

    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    mode_name = (
        "vocabulary" if args.vocabulary else ("map" if args.from_map else "check")
    )
    logger = Logger(
        Path(args.log_dir) / f"check-ids-{mode_name}-{timestamp}.jsonl", args.log_level
    )

    try:
        vocabulary_path = Path(args.vocabulary_file)
        try:
            vocab = load_vocabulary(vocabulary_path)
        except (DuplicateKeyError, yaml.YAMLError) as exc:
            logger.error(
                "vocabulary.unparsable", path=str(vocabulary_path), error=str(exc)
            )
            return 1

        if args.vocabulary:
            for problem in validate_vocabulary(vocab):
                logger.error("vocabulary.invalid", problem=problem)
            domains = vocab.get("domains") or {}
            logger.info(
                "vocabulary.summary",
                domains=len(domains),
                subdomains=sum(
                    len(d.get("subdomains") or []) for d in domains.values()
                ),
                fr_qualifiers=len((vocab.get("qualifiers") or {}).get("FR") or []),
                nfr_attributes=len(
                    ((vocab.get("qualifiers") or {}).get("NFR") or {}).get("attributes")
                    or []
                ),
            )
            for l1, spec in sorted(domains.items()):
                logger.debug("vocabulary.domain", l1=l1, vision=spec.get("vision"))
            return 0 if logger.errors == 0 else 1

        problems: list[str] = []
        if args.from_map:
            problems.extend(validate_map_targets(Path(args.map), vocab, logger))
        elif args.check:
            problems.extend(scan_corpus(Path(args.root), vocab, logger))
        for identifier in args.ids:
            problems.extend(validate_identifier(identifier, vocab))

        for problem in problems:
            logger.error("id.invalid", problem=problem)
        logger.info("check.done", mode=mode_name, problems=len(problems))
        return 0 if logger.errors == 0 else 1
    finally:
        logger.close()


if __name__ == "__main__":
    raise SystemExit(main())
