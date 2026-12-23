#!/usr/bin/env python3
"""Build ``specs/traceability.yaml`` from the corpus and test annotations.

Relations:
    VF  --derives-------> US
    US  --refines-------> UC
    UC  --refines-------> REQ-FR / REQ-NFR
    REQ --constrained-by-> BR
    REQ --decided-by----> ADR
    REQ --verified-by---> TC feature (from `@REQ-*` tags on Gherkin test cases)

Legacy IDs in test annotations are resolved through ``migration-map.yaml``.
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

from legacy_paths import normalize_test_path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]

# `TBD-*` tokens are waivers recorded in open-questions.md, not artifacts: they
# must never become an edge endpoint (or a drop warning) in the graph.
PLACEHOLDER = re.compile(r"^TBD-")
DEFAULT_MAP = HERE / "migration-map.yaml"
DEFAULT_OUT = ROOT / "specs" / "traceability.yaml"
DEFAULT_LOG_DIR = HERE / "logs"

TEST_SUFFIXES = ("_test.go", "_test.rs", "_test.py", ".spec.ts", ".test.ts")
VALIDATES = re.compile(r"Validates:\s*(?P<id>[A-Za-z0-9_.\-]+)")
FIELD = re.compile(r"^(?:#|')\s*(?P<name>[^:]+):\s*(?P<value>.+)$", re.MULTILINE)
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


def load_map(path: Path) -> dict[str, str]:
    document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    mapping: dict[str, str] = {}
    for entry in document.get("entries", []):
        targets = entry.get("target_ids") or []
        if targets:
            for legacy in entry.get("legacy_ids") or []:
                mapping.setdefault(legacy, targets[0])
    return mapping


def feature_fields(text: str) -> dict[str, str]:
    header = text.split("Функция:", 1)[0]
    return {
        match.group("name").strip(): match.group("value").strip()
        for match in FIELD.finditer(header)
    }


def puml_fields(text: str) -> dict[str, str]:
    return {
        match.group("name").strip(): match.group("value").strip()
        for match in FIELD.finditer(text)
    }


def rel(
    from_id: str, from_path: str, to_id: str, to_path: str, kind: str
) -> dict[str, Any]:
    return {
        "type": kind,
        "status": "approved",
        "from": {"id": from_id, "path": from_path},
        "to": {"id": to_id, "path": to_path},
    }


def build(
    root: Path, legacy_map: dict[str, str], logger: Logger
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    specs = root / "specs"
    relations: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str]] = set()
    paths: dict[str, str] = {}
    candidates: list[tuple[str, str, str, str, str]] = []

    def add(kind: str, from_id: str, from_path: str, to_id: str, to_path: str) -> None:
        if not from_id or not to_id:
            logger.warning(
                "trace.dropped_edge",
                kind=kind,
                **{"from": from_id},
                to=to_id,
                reason="empty_endpoint",
            )
            return
        candidates.append((kind, from_id, from_path, to_id, to_path))

    us_rows: dict[str, dict[str, str]] = {}
    for path in sorted((specs / "user-stories").glob("US-*.feature")):
        data = feature_fields(path.read_text(encoding="utf-8"))
        us_rows[path.stem] = data
        paths[path.stem] = path.relative_to(root).as_posix()
        for token in re.findall(r"VF\d+(?:\.\d+)?", data.get("Ключевая функция", "")):
            add(
                "derives",
                token,
                "specs/vision.md",
                path.stem,
                path.relative_to(root).as_posix(),
            )
        for token in re.findall(r"UC-[A-Za-z0-9_.\-]+", data.get("Анализ-UC", "")):
            add("refines", path.stem, path.relative_to(root).as_posix(), token, "")

    uc_rows: dict[str, dict[str, str]] = {}
    for path in sorted((specs / "use-cases").glob("UC-*.puml")):
        data = puml_fields(path.read_text(encoding="utf-8"))
        uc_rows[path.stem] = data
        paths[path.stem] = path.relative_to(root).as_posix()
        for token in re.findall(r"US-[A-Za-z0-9_.\-]+", data.get("Источник", "")):
            add("refines", token, "", path.stem, path.relative_to(root).as_posix())

    req_rows: dict[str, dict[str, Any]] = {}
    for pattern in ("fun-req/REQ-FR-*.yaml", "nonfun-req/REQ-NFR-*.yaml"):
        for path in sorted(specs.glob(pattern)):
            document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
            req_rows[document["id"]] = document
            paths[document["id"]] = path.relative_to(root).as_posix()
            source = document.get("source") or {}
            for uc in source.get("useCase") or []:
                add(
                    "refines", uc, "", document["id"], path.relative_to(root).as_posix()
                )
            for us in source.get("userStory") or []:
                add(
                    "refines", us, "", document["id"], path.relative_to(root).as_posix()
                )
            for br in source.get("businessRules") or []:
                add(
                    "constrained-by",
                    document["id"],
                    path.relative_to(root).as_posix(),
                    br,
                    "",
                )
            for tbd in document.get("tbd") or []:
                logger.debug("traceability.tbd", requirement=document["id"], tbd=tbd)

    for path in sorted((specs / "business-rules").glob("BR-*.yaml")):
        document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        paths[document["id"]] = path.relative_to(root).as_posix()
        for related in document.get("related") or []:
            if isinstance(related, str) and not PLACEHOLDER.match(related):
                add(
                    "constrained-by",
                    related,
                    "",
                    document["id"],
                    path.relative_to(root).as_posix(),
                )

    for path in sorted((specs / "adr").glob("ADR-*.md")):
        text = path.read_text(encoding="utf-8")
        paths[path.stem] = path.relative_to(root).as_posix()
        block = re.search(
            r"\*\*Требования-источники:\*\*\s*\n+```text\n(?P<body>.*?)```",
            text,
            re.DOTALL,
        )
        if not block:
            continue
        for source in re.findall(r"[A-Za-z0-9_.\-]+", block.group("body")):
            if source.startswith(("REQ-", "BR-")):
                add(
                    "decided-by",
                    source,
                    "",
                    path.stem,
                    path.relative_to(root).as_posix(),
                )

    for path in sorted((specs / "qa").glob("TC-*.feature")):
        text = path.read_text(encoding="utf-8")
        paths[path.stem] = path.relative_to(root).as_posix()
        header = text.split("Функция:", 1)[0]
        for requirement in re.findall(r"@(REQ-(?:FR|NFR)-[A-Za-z0-9_.\-]+)", header):
            add(
                "verified-by",
                requirement,
                "",
                path.stem,
                path.relative_to(root).as_posix(),
            )

    for kind, from_id, from_path, to_id, to_path in candidates:
        resolved_from = from_path or paths.get(from_id)
        resolved_to = to_path or paths.get(to_id)
        if not resolved_from or not resolved_to:
            logger.warning(
                "trace.dropped_edge",
                kind=kind,
                **{"from": from_id},
                to=to_id,
                reason="unregistered_endpoint",
            )
            continue
        key = (kind, from_id, to_id)
        if key in seen:
            continue
        seen.add(key)
        relations.append(rel(from_id, resolved_from, to_id, resolved_to, kind))

    annotations = 0
    coverage: dict[str, list[str]] = {}
    for base in ("apps/services", "apps/vedo-cli", "tests"):
        directory = root / base
        if not directory.exists():
            continue
        for path in sorted(directory.rglob("*")):
            if not path.is_file() or not path.name.endswith(TEST_SUFFIXES):
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except (OSError, UnicodeDecodeError):
                continue
            for legacy_id in VALIDATES.findall(text):
                target = legacy_map.get(legacy_id, legacy_id)
                if target in req_rows:
                    coverage.setdefault(target, []).append(
                        path.relative_to(root).as_posix()
                    )
                    annotations += 1

    logger.info(
        "traceability.built",
        relations=len(relations),
        us=len(us_rows),
        uc=len(uc_rows),
        requirements=len(req_rows),
        test_annotations=annotations,
    )
    return (
        relations,
        {"us": len(us_rows), "uc": len(uc_rows), "requirements": len(req_rows)},
        coverage,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=str(ROOT))
    parser.add_argument("--map", default=str(DEFAULT_MAP))
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    parser.add_argument("--log-dir", default=str(DEFAULT_LOG_DIR))
    parser.add_argument(
        "--log-level",
        default=os.environ.get("SDD_MIGRATION_LOG_LEVEL", "INFO"),
        choices=sorted(LEVELS),
    )
    args = parser.parse_args(argv)

    root = Path(args.root).resolve()
    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    logger = Logger(
        Path(args.log_dir) / f"build-traceability-{timestamp}.jsonl", args.log_level
    )
    try:
        relations, counts, coverage = build(root, load_map(Path(args.map)), logger)
        document = {
            "version": 1,
            "source": {
                "generated_by": "tools/sdd-migration/build_traceability.py",
                "legacy_ttl": ".ai-factory/traceability/traceability.ttl (see Task 27)",
                "counts": counts,
            },
            "relation_types": [
                "derives",
                "refines",
                "constrained-by",
                "decided-by",
                "implemented-by",
                "verified-by",
            ],
            "relations": relations,
            "unresolved": [],
        }
        existing = Path(args.out)
        if existing.exists():
            previous = yaml.safe_load(existing.read_text(encoding="utf-8")) or {}
            if previous.get("legacy"):
                legacy = previous["legacy"]
                if isinstance(legacy.get("verifiedBy"), list):
                    legacy["verifiedBy"] = [
                        {
                            **entry,
                            "test_path": normalize_test_path(entry["test_path"]),
                        }
                        for entry in legacy["verifiedBy"]
                        if isinstance(entry, dict)
                        and isinstance(entry.get("test_path"), str)
                    ]
                document["legacy"] = legacy
                logger.info("traceability.legacy_kept", keys=list(previous["legacy"]))
        Path(args.out).write_text(
            yaml.safe_dump(document, allow_unicode=True, sort_keys=False, width=1000),
            encoding="utf-8",
        )
        coverage_path = HERE / "test-coverage.json"
        coverage_path.write_text(
            json.dumps(
                {"schema_version": 1, "coverage": coverage},
                ensure_ascii=False,
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
        logger.info(
            "traceability.written",
            out=args.out,
            relations=len(relations),
            coverage=coverage_path.name,
        )
        return 0 if logger.errors == 0 else 1
    finally:
        logger.close()


if __name__ == "__main__":
    raise SystemExit(main())
