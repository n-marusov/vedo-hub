#!/usr/bin/env python3
"""Convert the legacy Turtle traceability graph into traceability metadata.

The SDD validator accepts relations only between declared corpus identifiers.
Most TTL triples point at code and test files, which are not SDD artifacts yet.
This tool therefore:

    - records the parsed triple counts and predicate histogram in the
      ``legacy`` block of ``specs/traceability.yaml``;
    - preserves the requirement→test coverage found in the TTL as
      ``legacy.verifiedBy`` entries (informative; the strict relation model
      uses corpus test cases);
    - documents the reduction reason so the count difference is auditable.

The original TTL is copied to ``specs/archive/traceability.ttl`` read-only and
kept there for one release.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml
from rdflib import Graph, URIRef

from legacy_paths import normalize_test_path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DEFAULT_TTL = ROOT / ".ai-factory/traceability/traceability.ttl"
DEFAULT_TRACEABILITY = ROOT / "specs/traceability.yaml"
DEFAULT_ARCHIVE = ROOT / "specs/archive/traceability.ttl"
DEFAULT_MAP = HERE / "migration-map.yaml"
DEFAULT_LOG_DIR = HERE / "logs"

VDO = "http://vedo.dev/ontology/traceability#"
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


def local(value: URIRef | None, prefix: str) -> str | None:
    if value is None:
        return None
    text = str(value)
    return text[len(prefix) :] if text.startswith(prefix) else None


def local_name(value: URIRef | str | None) -> str | None:
    """Return the local name of an RDF term, whatever namespace declares it."""
    if value is None:
        return None
    text = str(value).strip().rstrip(".;,")
    for separator in ("#", "/", ":"):
        text = text.rsplit(separator, 1)[-1]
    return text or None


def load_map(path: Path) -> dict[str, str]:
    document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    mapping: dict[str, str] = {}
    for entry in document.get("entries", []):
        targets = entry.get("target_ids") or []
        if targets:
            for legacy in entry.get("legacy_ids") or []:
                mapping.setdefault(legacy, targets[0])
    return mapping


def declared_requirements(traceability: dict[str, Any]) -> set[str]:
    ids: set[str] = set()
    for relation in traceability.get("relations") or []:
        for side in ("from", "to"):
            node = relation.get(side) or {}
            value = node.get("id")
            if isinstance(value, str) and value.startswith(("REQ-FR-", "REQ-NFR-")):
                ids.add(value)
    return ids


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ttl", default=str(DEFAULT_TTL))
    parser.add_argument("--traceability", default=str(DEFAULT_TRACEABILITY))
    parser.add_argument("--archive", default=str(DEFAULT_ARCHIVE))
    parser.add_argument("--map", default=str(DEFAULT_MAP))
    parser.add_argument("--log-dir", default=str(DEFAULT_LOG_DIR))
    parser.add_argument(
        "--log-level",
        default=os.environ.get("SDD_MIGRATION_LOG_LEVEL", "INFO"),
        choices=sorted(LEVELS),
    )
    args = parser.parse_args(argv)

    ttl_path = Path(args.ttl)
    if not ttl_path.exists():
        print(f"ERROR [config] TTL not found: {ttl_path}", file=sys.stderr)
        return 2

    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    logger = Logger(
        Path(args.log_dir) / f"convert-ttl-{timestamp}.jsonl", args.log_level
    )
    try:
        text = ttl_path.read_text(encoding="utf-8")
        by_predicate: dict[str, int] = {}
        verified: list[dict[str, str]] = []
        unresolved = 0
        legacy_map = load_map(Path(args.map))
        traceability_path = Path(args.traceability)
        document = yaml.safe_load(traceability_path.read_text(encoding="utf-8")) or {}
        requirements = declared_requirements(document)

        try:
            graph = Graph()
            graph.parse(ttl_path, format="turtle")
            triples = len(graph)
            for _subject, predicate, _object in graph:
                name = local(predicate, VDO) or str(predicate)
                by_predicate[name] = by_predicate.get(name, 0) + 1
            validates = URIRef(f"{VDO}validates")
            file_path = URIRef(f"{VDO}filePath")
            for subject, _predicate, target in graph.triples((None, validates, None)):
                requirement = local_name(target)
                mapped = legacy_map.get(requirement, requirement)
                if not mapped or mapped not in requirements:
                    unresolved += 1
                    continue
                path = next(
                    (str(obj) for obj in graph.objects(subject, file_path)), None
                )
                if not path:
                    continue
                verified.append(
                    {
                        "requirement": mapped,
                        "test_path": normalize_test_path(path),
                    }
                )
        except Exception as exc:  # noqa: BLE001 - legacy TTL has syntax errors
            logger.warning("ttl.rdflib_failed", error=str(exc).splitlines()[0])
            triples = len(re.findall(r"vdo:[A-Za-z]+", text))
            from collections import Counter

            by_predicate = dict(Counter(re.findall(r"vdo:([A-Za-z]+)", text)))
            blocks = re.split(r"\n(?=\S+\s+a\s+vdo:)", text)
            for block in blocks:
                subject = re.match(r"(\S+)", block)
                validates_match = re.search(r"vdo:validates\s+(\S+)", block)
                path_match = re.search(r'vdo:filePath\s+"([^"]+)"', block)
                if not validates_match or not path_match:
                    continue
                requirement = local_name(validates_match.group(1))
                mapped = legacy_map.get(requirement, requirement)
                if not mapped or mapped not in requirements:
                    unresolved += 1
                    continue
                verified.append(
                    {
                        "requirement": mapped,
                        "test_path": normalize_test_path(path_match.group(1)),
                    }
                )
        logger.info("ttl.parsed", triples=triples)
        if not verified and unresolved:
            logger.error(
                "ttl.validates_all_unresolved",
                ttl=str(ttl_path),
                unresolved=unresolved,
            )

        verified.sort(key=lambda item: (item["requirement"], item["test_path"]))

        document["legacy"] = {
            "source": ".ai-factory/traceability/traceability.ttl",
            "archive": "specs/archive/traceability.ttl",
            "parsedTriples": triples,
            "byPredicate": dict(sorted(by_predicate.items())),
            "verifiedBy": verified,
            "unresolvedValidates": unresolved,
            "reductionReason": (
                "TTL links code and test files that are not SDD artifacts; they are "
                "preserved in legacy.verifiedBy and not emitted as relations. "
                "SDD relations are generated from the corpus by build_traceability.py."
            ),
        }
        traceability_path.write_text(
            yaml.safe_dump(document, allow_unicode=True, sort_keys=False, width=1000),
            encoding="utf-8",
        )

        archive = Path(args.archive)
        archive.parent.mkdir(parents=True, exist_ok=True)
        if not archive.exists():
            shutil.copyfile(ttl_path, archive)
        logger.info(
            "ttl.converted",
            parsed=len(graph),
            verified_links=len(verified),
            unresolved=unresolved,
            archive=str(archive),
        )
        return 0 if logger.errors == 0 else 1
    finally:
        logger.close()


if __name__ == "__main__":
    raise SystemExit(main())
