#!/usr/bin/env python3
"""Inventory the legacy VEDO specification corpus.

Produces a deterministic baseline (``baseline.json``) of every legacy artifact
before the SDD migration rewrites anything. The legacy corpus is read from a
read-only worktree (``SPECS_LEGACY``) located outside this repository; this
script never writes under the legacy root.

Usage:
    python3 tools/sdd-migration/inventory.py --legacy-root "$SPECS_LEGACY"
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from collections.abc import Iterable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

DEFAULT_LOG_DIR = Path(__file__).resolve().parent / "logs"
DEFAULT_OUT = Path(__file__).resolve().parent / "baseline.json"

ADR_ID_RE = re.compile(r"^ADR-(?P<level>BIZ|DES|IMPL)\.(?P<area>[A-Z]+)\..+\.md$")
REQ_FILE_RE = re.compile(
    r"^REQ-(?P<level>BIZ|USR|FUN|NFR|CON)\.(?P<area>[A-Z]+)\..+\.md$"
)
REQ_ID_RE = re.compile(r"^REQ-(?P<level>BIZ|USR|FUN|NFR|CON)\.[A-Z]+\.[a-z0-9.-]+$")
US_ID_RE = re.compile(r"^US-[a-z0-9]+(\.[a-z0-9-]+)+$")
UC_ID_RE = re.compile(r"^UC-[a-z0-9]+(\.[a-z0-9-]+)+$")
MD_LINK_RE = re.compile(r"\[[^\]]*\]\((?P<target>[^)\s]+)\)")

EXPECTED_COUNTS = {
    "adr": 126,
    "adr_readme": 1,
    # Leftover buckets: a renamed artifact lands here, so they are asserted at
    # zero instead of passing silently and failing later in validate_map.
    "adr_other": 0,
    "requirement_other": 0,
    "requirement": 295,
    "requirement_readme": 1,
    "requirement_ids": 322,
    "use_case": 55,
    "use_case_readme": 1,
    "c4": 14,
    "user_story": 92,
    "e2e_scenario": 7,
    "user_story_matrix": 1,
    "user_story_readme": 1,
    "user_story_md_total": 101,
    "ui": 2,
}

GROUPED_REQUIREMENTS = {
    "requirements/REQ-NFR.SECURITY.parser-query-fuzz-gates.md": 20,
    "requirements/REQ-USR.UI.public-landing.md": 9,
}

LEVELS = {"DEBUG": 10, "INFO": 20, "WARN": 30, "ERROR": 40}


class Logger:
    """Minimal structured JSONL logger with a human-readable console mirror."""

    def __init__(self, log_path: Path, level_name: str) -> None:
        self.threshold = LEVELS.get(level_name.upper(), LEVELS["DEBUG"])
        log_path.parent.mkdir(parents=True, exist_ok=True)
        self._fh = log_path.open("w", encoding="utf-8")

    def _emit(self, level: str, event: str, **fields: Any) -> None:
        if LEVELS[level] < self.threshold:
            return
        record = {
            "ts": datetime.now(UTC).isoformat(timespec="milliseconds"),
            "level": level,
            "event": event,
            **fields,
        }
        self._fh.write(json.dumps(record, ensure_ascii=False, sort_keys=False) + "\n")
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


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def iter_files(root: Path) -> Iterable[Path]:
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames.sort()
        for name in sorted(filenames):
            yield Path(dirpath) / name


def classify(rel: str) -> str | None:
    """Map a legacy-relative path to an artifact type, or None if untracked."""
    parts = rel.split("/")
    directory = parts[0] if len(parts) > 1 else ""
    name = parts[-1]

    if directory == "adr":
        if name == "README.md":
            return "adr_readme"
        if ADR_ID_RE.match(name):
            return "adr"
        return "adr_other"
    if directory == "requirements":
        if name == "README.md":
            return "requirement_readme"
        if REQ_FILE_RE.match(name):
            return "requirement"
        return "requirement_other"
    if directory == "user-stories":
        if name == "README.md":
            return "user_story_readme"
        if name == "_matrix.md":
            return "user_story_matrix"
        if name.startswith("E2E-"):
            return "e2e_scenario"
        if name.startswith("US-"):
            return "user_story"
        return "user_story_other"
    if directory == "use-cases":
        if name == "README.md":
            return "use_case_readme"
        if name.startswith("UC-"):
            return "use_case"
        return "use_case_other"
    if directory == "c4":
        return "c4"
    if directory == "ui":
        return "ui"
    if rel in {"vision.md", "glossary.md", "context.md", "stack.md", "teo-saas.md"}:
        return "spec_document"
    if directory == "" and name in {"README.md"}:
        return "root_readme"
    return None


def extract_requirement_ids(text: str) -> list[str]:
    return [
        value.strip()
        for value in re.findall(r"\|\s*\*\*ID\*\*\s*\|\s*([^|]+?)\s*\|", text)
    ]


def extract_first_heading(text: str) -> str | None:
    for line in text.splitlines():
        if line.startswith("# "):
            return line[2:].strip()
    return None


def metadata_report(kind: str, rel: str, text: str, ids: list[str]) -> dict[str, Any]:
    """Report which contract fields are present in the legacy artifact."""
    lower = text.lower()
    if kind == "adr":
        checks = {
            "date": "**дата:**" in lower,
            "status": "**статус:**" in lower,
            "context": "## контекст" in lower,
            "requirement_source": "## требование-источник" in lower,
            "decision": "## решение" in lower,
            "alternatives": "## рассмотренные альтернативы" in lower,
            "consequences": "## последствия" in lower,
        }
    elif kind == "requirement":
        checks = {
            "id": "| **id** |" in lower,
            "level": "| **уровень** |" in lower,
            "quality_attribute": "| **атрибут качества** |" in lower,
            "priority": "| **приоритет** |" in lower,
            "status": "| **статус** |" in lower,
            "source": "| **источник** |" in lower,
            "acceptance_criteria": ("критерии приёмки" in lower)
            or ("| **критерии приёмки** |" in lower),
        }
    elif kind in {"user_story", "e2e_scenario"}:
        checks = {
            "gherkin_block": "```gherkin" in lower,
            "tag_line": any(line.strip().startswith("@") for line in text.splitlines()),
            "feature_keyword": "feature:" in lower,
            "scenario_keyword": "scenario" in lower,
        }
    elif kind == "use_case":
        checks = {
            "actor": "**актор:**" in lower,
            "priority": "**приоритет:**" in lower,
            "key_function": "**ключевая функция:**" in lower,
            "channel": "**канал:**" in lower,
            "main_flow": "**основной поток:**" in lower,
            "postconditions": "**постусловия:**" in lower,
        }
    elif kind == "c4":
        checks = {
            "mermaid_block": "```mermaid" in lower,
            "c4_keyword": "c4" in lower,
        }
    else:
        checks = {}

    missing = [field for field, present in checks.items() if not present]
    identifier = ids[0] if ids else None
    if kind == "user_story" and identifier is None:
        identifier = Path(rel).stem
    if kind == "e2e_scenario" and identifier is None:
        identifier = Path(rel).stem
    if kind == "use_case" and ids:
        identifier = ids[0]
    return {
        "id": identifier,
        "present": sorted(field for field, present in checks.items() if present),
        "missing": missing,
        "complete": not missing,
    }


def extract_links(text: str) -> list[str]:
    targets: list[str] = []
    for match in MD_LINK_RE.finditer(text):
        target = match.group("target")
        if target.startswith(("http://", "https://", "mailto:", "#", "tel:")):
            continue
        targets.append(target)
    return targets


def broken_links(root: Path, rel: str, targets: list[str]) -> list[str]:
    broken: list[str] = []
    base = (root / rel).parent
    for target in targets:
        path_part = target.split("#", 1)[0]
        if not path_part:
            continue
        candidate = (base / path_part).resolve()
        try:
            candidate.relative_to(root.resolve())
        except ValueError:
            broken.append(target)
            continue
        if not candidate.exists():
            broken.append(target)
    return broken


def build_entry(
    root: Path, path: Path, rel: str, kind: str, logger: Logger
) -> dict[str, Any]:
    text = path.read_text(encoding="utf-8")
    ids: list[str] = []
    grouped: list[str] = []

    if kind in {"adr", "use_case", "user_story", "e2e_scenario"}:
        ids = [Path(rel).stem]
    elif kind == "requirement":
        grouped = extract_requirement_ids(text)
        ids = [Path(rel).stem]
        if len(grouped) > 1:
            logger.warning(
                "requirement.grouped",
                path=rel,
                ids=len(grouped),
                expected=GROUPED_REQUIREMENTS.get(rel),
            )

    metadata = metadata_report(kind, rel, text, grouped or ids)
    if not metadata["complete"] and kind in {
        "adr",
        "requirement",
        "user_story",
        "e2e_scenario",
        "use_case",
    }:
        logger.warning(
            f"{kind}.incomplete_metadata",
            path=rel,
            missing=",".join(metadata["missing"]),
        )

    links = extract_links(text)
    dangling = broken_links(root, rel, links)
    for target in dangling:
        logger.warning("link.broken", path=rel, target=target)

    if grouped:
        # Grouped files hold several logical IDs inside one artifact.
        count = len(grouped)
    else:
        count = 1

    logger.debug(
        "file.scanned",
        path=rel,
        type=kind,
        bytes=path.stat().st_size,
        ids=count,
    )

    return {
        "path": rel,
        "type": kind,
        "bytes": path.stat().st_size,
        "sha256": sha256_of(path),
        "ids": ids,
        "grouped_ids": grouped if len(grouped) > 1 else [],
        "logical_id_count": count,
        "heading": extract_first_heading(text),
        "metadata": metadata,
        "links": {"total": len(links), "broken": dangling},
    }


def summarize(entries: list[dict[str, Any]]) -> dict[str, Any]:
    totals: dict[str, Any] = {"by_type": {}, "logical_ids": {}, "broken_links": 0}
    for entry in entries:
        kind = entry["type"]
        totals["by_type"][kind] = totals["by_type"].get(kind, 0) + 1
        totals["logical_ids"][kind] = (
            totals["logical_ids"].get(kind, 0) + entry["logical_id_count"]
        )
        totals["broken_links"] += len(entry["links"]["broken"])
    totals["files"] = len(entries)
    return totals


def git_ref(root: Path) -> str | None:
    import subprocess

    try:
        result = subprocess.run(
            ["git", "-C", str(root), "rev-parse", "HEAD"],
            capture_output=True,
            text=True,
            check=True,
        )
        return result.stdout.strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        return None


def verify_counts(totals: dict[str, Any], logger: Logger) -> bool:
    by_type = totals["by_type"]
    ok = True
    for kind, expected in EXPECTED_COUNTS.items():
        if kind.endswith("_total"):
            actual = sum(
                by_type.get(k, 0)
                for k in (
                    "user_story",
                    "e2e_scenario",
                    "user_story_matrix",
                    "user_story_readme",
                )
            )
        elif kind.endswith("_ids"):
            base = kind[: -len("_ids")]
            actual = totals["logical_ids"].get(base, 0)
        else:
            actual = by_type.get(kind, 0)
        if actual != expected:
            logger.error(
                "count.mismatch",
                artifact=kind,
                expected=expected,
                actual=actual,
            )
            ok = False
        else:
            logger.debug("count.ok", artifact=kind, actual=actual)
    return ok


# --- migration-map emission -------------------------------------------------
#
# Mechanical rows only. Ambiguous artifacts (BIZ/USR/CON triage, E2E → TC,
# matrix, C4, UI, context/stack/teo-saas) use explicit tables below so the
# decision stays reviewable in one place. The vocabulary file is the single
# source for domains, qualifiers, and the AREA/quality maps.

E2E_TO_TC = {
    "E2E-api.integration.rest": "TC-api.integration.rest",
    "E2E-browse.graph-view": "TC-browse.graph.view",
    "E2E-commenting.flow": "TC-team.comments.flow",
    "E2E-editor.workflow.full-cycle": "TC-editor.classes.full-cycle",
    "E2E-query.sparql.execute": "TC-api.sparql.execute",
    "E2E-team.collaboration.parallel": "TC-team.comments.parallel",
    "E2E-versioning.branches.switch-rollback": "TC-git.branches.switch-rollback",
}

READMES = {
    "README.md": "specs/README.md",
    "adr/README.md": "specs/adr/README.md",
    "requirements/README.md": "specs/fun-req/README.md",
    "use-cases/README.md": "specs/use-cases/README.md",
    "user-stories/README.md": "specs/user-stories/README.md",
}

ARCHIVED_SOURCES = {
    "context.md": "Extracted into specs/vision.md §2.7/§2.8 and specs/domain/ (Task 7a)",
    "stack.md": "Extracted into specs/vision.md §2.8 and ADRs (Task 7a)",
    "teo-saas.md": "Extracted into specs/vision.md §2.7 and specs/domain/ (Task 7a)",
    "ui/customization-variables.md": "Moved to design/customization-variables.md (Task 7a)",
    "ui/gui-tree.yaml": "Moved to design/gui-tree.yaml (Task 7a)",
}

POLICY_REQUIREMENTS = {
    "requirements/REQ-CON.SECURITY.write-path-invariant.md": "BR-integrity.write-path-invariant",
}

VISION_IDS = (
    [f"VF{n}" for n in range(1, 18)]
    + [f"G{n}" for n in range(1, 10)]
    + [f"P{n}" for n in range(1, 14)]
    + [f"D{n}" for n in range(1, 10)]
    + [f"A{n}" for n in range(1, 11)]
)


def load_yaml_file(path: Path) -> Any:
    import yaml

    with path.open(encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def action_token(value: str) -> str:
    token = value.lower().replace(".", "-").replace("_", "-").replace("/", "-")
    token = re.sub(r"[^a-z0-9-]+", "-", token)
    return re.sub(r"-{2,}", "-", token).strip("-")


def file_status(text: str) -> str:
    match = re.search(r"\|\s*\*\*Статус\*\*\s*\|\s*([^|]+?)\s*\|", text)
    return match.group(1).strip() if match else ""


def quality_attribute(text: str) -> str | None:
    match = re.search(r"\|\s*\*\*Атрибут качества\*\*\s*\|\s*([^|]+?)\s*\|", text)
    if not match:
        return None
    value = match.group(1).strip()
    return None if value in {"—", "-", ""} else value


def iso_attribute(text: str, vocabulary: dict[str, Any]) -> str:
    declared = quality_attribute(text)
    mapping = vocabulary.get("quality_attributes", {})
    if declared and declared in mapping:
        return mapping[declared]
    return "functional-suitability"


def class_from_status(text: str) -> str:
    status = file_status(text).upper()
    if "ЧЕРНОВИК" in status or "ПРЕДЛОЖ" in status:
        return "to be"
    return "as is"


def target_for_requirement_id(
    logical_id: str,
    level: str,
    area: str,
    default_action: str,
    text: str,
    vocabulary: dict[str, Any],
) -> tuple[str, str]:
    """Return (target_id, target_dir) for a legacy requirement logical ID.

    A logical ID that is itself a ``REQ-*`` ID carries its own level, area, and
    semantic remainder, so grouped sections (for example
    ``REQ-NFR.UI.public-landing.performance``) do not collapse onto the file tag.
    """
    fr_map = vocabulary["fr_area_map"]
    action_seed = default_action

    if logical_id.startswith("REQ-") and logical_id.count(".") >= 2:
        l_level, l_area, action_seed = logical_id.split(".", 2)
        level, area = l_level[4:], l_area

    action = action_token(action_seed)

    if level == "BIZ":
        return f"BR-fact.{action}", "business-rules"
    if level == "NFR":
        qualifier = vocabulary["quality_keywords"].get(
            action_seed.split(".")[0], iso_attribute(text, vocabulary)
        )
        return f"REQ-NFR-{area.lower()}.{qualifier}.{action}", "nonfun-req"
    if level == "CON":
        return (
            f"REQ-NFR-{area.lower()}.{iso_attribute(text, vocabulary)}.{action}",
            "nonfun-req",
        )
    domain_spec = fr_map.get(area, {"domain": "api", "qualifier": "contract"})
    return (
        f"REQ-FR-{domain_spec['domain']}.{domain_spec['qualifier']}.{action}",
        "fun-req",
    )


def rows_for_requirement(
    rel: str,
    entry: dict[str, Any],
    root: Path,
    vocabulary: dict[str, Any],
    logger: Logger,
) -> list[dict[str, Any]]:
    text = (root / rel).read_text(encoding="utf-8")
    name = Path(rel).name
    match = re.match(r"REQ-(BIZ|USR|FUN|NFR|CON)\.([A-Z]+)\.(.+)\.md$", name)
    if not match:
        return []
    level, area, tag = match.groups()
    logical_ids = entry.get("grouped_ids") or entry["ids"]
    rows: list[dict[str, Any]] = []

    if rel in POLICY_REQUIREMENTS:
        target_id = POLICY_REQUIREMENTS[rel]
        return [
            {
                "legacy_path": rel,
                "legacy_ids": [Path(name).stem],
                "target_path": f"specs/business-rules/{target_id}.yaml",
                "target_ids": [target_id],
                "disposition": "converted",
                "class": class_from_status(text),
                "owner": "domain-architect",
                "notes": "Policy/invariant triaged from CON to a business rule (MAPPING §4.3)",
            }
        ]

    for logical in logical_ids:
        if logical.startswith("REQ-"):
            target_id, directory = target_for_requirement_id(
                logical, level, area, tag, text, vocabulary
            )
        else:
            # Grouped file with non-REQ internal IDs (for example FZ-P-P1).
            target_id = (
                f"REQ-NFR-{area.lower()}.{iso_attribute(text, vocabulary)}."
                f"fuzz-{action_token(logical)}"
            )
            directory = "nonfun-req"
        rows.append(
            {
                "legacy_path": rel,
                "legacy_ids": [logical],
                "target_path": f"specs/{directory}/{target_id}.yaml",
                "target_ids": [target_id],
                "disposition": "split" if len(logical_ids) > 1 else "converted",
                "class": class_from_status(text),
                "owner": "specs-maintainer",
                "notes": f"Legacy level {level}, area {area}",
            }
        )
        logger.debug("map.row", legacy=rel, target=target_id, directory=directory)
    return rows


def row_for_entry(
    rel: str,
    entry: dict[str, Any],
    root: Path,
    vocabulary: dict[str, Any],
    logger: Logger,
) -> list[dict[str, Any]]:
    kind = entry["type"]

    if kind == "adr":
        return [
            {
                "legacy_path": rel,
                "legacy_ids": entry["ids"],
                "target_path": f"specs/adr/{Path(rel).name}",
                "target_ids": entry["ids"],
                "disposition": "converted",
                "owner": "domain-architect",
            }
        ]
    if kind == "requirement":
        return rows_for_requirement(rel, entry, root, vocabulary, logger)
    if kind == "user_story":
        stem = Path(rel).stem
        parts = stem.split(".")
        if len(parts) == 2:
            l1, action = parts[0][3:], parts[1]
            l2 = vocabulary["two_segment_normalization"].get(l1)
            if l2:
                stem = f"US-{l1}.{l2}.{action}"
                logger.warning("map.two_segment_id", legacy=rel, normalized=stem)
        return [
            {
                "legacy_path": rel,
                "legacy_ids": entry["ids"],
                "target_path": f"specs/user-stories/{stem}.feature",
                "target_ids": [stem],
                "disposition": "converted",
                "owner": "specs-maintainer",
            }
        ]
    if kind == "e2e_scenario":
        target_id = E2E_TO_TC.get(Path(rel).stem)
        if not target_id:
            logger.error("map.e2e_unmapped", legacy=rel)
            return []
        return [
            {
                "legacy_path": rel,
                "legacy_ids": entry["ids"],
                "target_path": f"specs/qa/{target_id}.feature",
                "target_ids": [target_id],
                "disposition": "converted",
                "owner": "qa-lead",
                "notes": "E2E scenario converted to an acceptance test case (MAPPING §1)",
            }
        ]
    if kind == "use_case":
        stem = Path(rel).stem
        parts = stem.split(".")
        if len(parts) == 2:
            l1, action = parts[0][3:], parts[1]
            l2 = vocabulary["two_segment_normalization"].get(l1)
            if l2:
                stem = f"UC-{l1}.{l2}.{action}"
                logger.warning("map.two_segment_id", legacy=rel, normalized=stem)
        return [
            {
                "legacy_path": rel,
                "legacy_ids": entry["ids"],
                "target_path": f"specs/use-cases/{stem}.puml",
                "target_ids": [stem],
                "disposition": "converted",
                "owner": "specs-maintainer",
            }
        ]
    if kind == "c4":
        return [
            {
                "legacy_path": rel,
                "legacy_ids": [Path(rel).stem],
                "target_path": "specs/c4/workspace.dsl",
                "disposition": "merged",
                "owner": "domain-architect",
                "notes": "Structurizr DSL view of all 14 legacy C4 diagrams",
            }
        ]
    if kind == "user_story_matrix":
        return [
            {
                "legacy_path": rel,
                "legacy_ids": ["US-UC-matrix"],
                "target_path": "specs/traceability.yaml",
                "disposition": "merged",
                "owner": "qa-lead",
                "notes": "US→UC matrix absorbed into traceability relations (Task 22)",
            }
        ]
    if rel in READMES:
        disposition = "merged" if rel == "requirements/README.md" else "converted"
        row = {
            "legacy_path": rel,
            "legacy_ids": [Path(rel).stem],
            "target_path": READMES[rel],
            "disposition": disposition,
            "owner": "specs-maintainer",
        }
        if disposition == "merged":
            row["notes"] = (
                "Requirement conventions split across fun-req and nonfun-req READMEs"
            )
        return [row]
    if rel in ARCHIVED_SOURCES:
        return [
            {
                "legacy_path": rel,
                "legacy_ids": [Path(rel).stem],
                "disposition": "archived",
                "owner": "platform-owner"
                if rel.startswith("ui/")
                else "specs-maintainer",
                "notes": ARCHIVED_SOURCES[rel],
            }
        ]
    if kind == "spec_document" and rel == "vision.md":
        return [
            {
                "legacy_path": rel,
                "legacy_ids": ["vision"],
                "target_path": "specs/vision.md",
                "target_ids": VISION_IDS,
                "disposition": "converted",
                "owner": "specs-maintainer",
                "notes": "F* → VF*; MVP/roadmap sections preserved",
            }
        ]
    if kind == "spec_document" and rel == "glossary.md":
        return [
            {
                "legacy_path": rel,
                "legacy_ids": ["glossary"],
                "target_path": "specs/glossary.md",
                "disposition": "converted",
                "owner": "specs-maintainer",
            }
        ]
    logger.warning("map.unmapped", legacy=rel, type=kind)
    return []


def emit_map(
    root: Path,
    entries: list[dict[str, Any]],
    vocabulary_path: Path,
    out_path: Path,
    logger: Logger,
) -> None:
    vocabulary = load_yaml_file(vocabulary_path)
    rows: list[dict[str, Any]] = []
    for entry in entries:
        rows.extend(row_for_entry(entry["path"], entry, root, vocabulary, logger))
    rows.sort(key=lambda row: (row["legacy_path"], ",".join(row.get("target_ids", []))))
    document = {
        "schema_version": 1,
        "generated_for": "feature/sdd-spec-migration",
        "entries": rows,
    }
    import yaml

    out_path.write_text(
        yaml.safe_dump(document, allow_unicode=True, sort_keys=False, width=1000),
        encoding="utf-8",
    )
    logger.info("map.written", out=str(out_path), rows=len(rows))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--legacy-root",
        default=os.environ.get("SPECS_LEGACY"),
        help="Absolute path to the read-only legacy worktree (default: $SPECS_LEGACY).",
    )
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="Baseline JSON path.")
    parser.add_argument(
        "--log-dir", default=str(DEFAULT_LOG_DIR), help="Directory for JSONL logs."
    )
    parser.add_argument(
        "--log-level",
        default=os.environ.get("SDD_MIGRATION_LOG_LEVEL", "DEBUG"),
        choices=sorted(LEVELS),
        help="Minimum log level (default: DEBUG or $SDD_MIGRATION_LOG_LEVEL).",
    )
    parser.add_argument(
        "--no-verify-counts",
        action="store_true",
        help="Skip the expected-count gate (debugging only).",
    )
    parser.add_argument(
        "--emit-map",
        action="store_true",
        help="Also emit the mechanical rows of migration-map.yaml.",
    )
    parser.add_argument(
        "--emit-map-out",
        default=str(Path(__file__).resolve().parent / "migration-map.yaml"),
        help="Migration map output path (with --emit-map).",
    )
    parser.add_argument(
        "--vocabulary",
        default=str(Path(__file__).resolve().parent / "vocabulary.yaml"),
        help="Vocabulary file used by --emit-map.",
    )
    args = parser.parse_args(argv)

    if not args.legacy_root:
        print(
            "ERROR [config] SPECS_LEGACY is not set and --legacy-root was not provided.",
            file=sys.stderr,
        )
        return 2

    root = Path(args.legacy_root).resolve()
    if not root.is_dir():
        print(f"ERROR [config] legacy root does not exist: {root}", file=sys.stderr)
        return 2

    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    log_path = Path(args.log_dir) / f"inventory-{timestamp}.jsonl"
    logger = Logger(log_path, args.log_level)

    try:
        logger.info("inventory.start", root=str(root), ref=git_ref(root) or "unknown")
        entries: list[dict[str, Any]] = []
        skipped = 0

        for path in iter_files(root):
            rel = path.relative_to(root).as_posix()
            if rel.startswith(".git/") or rel == ".git":
                continue
            kind = classify(rel)
            if kind is None:
                skipped += 1
                logger.debug("file.skipped", path=rel)
                continue
            try:
                entries.append(build_entry(root, path, rel, kind, logger))
            except (OSError, UnicodeDecodeError) as exc:
                logger.error("file.unreadable", path=rel, error=str(exc))

        entries.sort(key=lambda item: item["path"])
        totals = summarize(entries)
        totals["skipped"] = skipped

        for kind in sorted(totals["by_type"]):
            logger.info(
                "inventory.type_total",
                type=kind,
                files=totals["by_type"][kind],
                logical_ids=totals["logical_ids"].get(kind, 0),
            )
        logger.info(
            "inventory.done",
            files=totals["files"],
            broken_links=totals["broken_links"],
            skipped=totals["skipped"],
        )

        counts_ok = True if args.no_verify_counts else verify_counts(totals, logger)

        payload = {
            "schema_version": 1,
            "source": {
                "repo": "vedo-specs",
                "ref": git_ref(root),
                "root_env": "SPECS_LEGACY",
            },
            "expected": EXPECTED_COUNTS,
            "totals": totals,
            "files": entries,
        }
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        logger.info(
            "baseline.written",
            out=str(out_path),
            counts_ok=counts_ok,
            log=str(log_path),
        )
        if args.emit_map:
            emit_map(
                root,
                entries,
                Path(args.vocabulary),
                Path(args.emit_map_out),
                logger,
            )
        return 0 if counts_ok else 1
    finally:
        logger.close()


if __name__ == "__main__":
    raise SystemExit(main())
