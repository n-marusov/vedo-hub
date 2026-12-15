"""Tests for requirement emission that must survive regeneration."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import yaml

import convert_req

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "req"
TOOL_DIR = Path(__file__).resolve().parents[1]
VOCABULARY = yaml.safe_load((TOOL_DIR / "vocabulary.yaml").read_text(encoding="utf-8"))
FUZZ_FILE = "requirements/REQ-NFR.SECURITY.fuzz-gates.md"
LANDING_FILE = "requirements/REQ-USR.UI.landing.md"


class SilentLogger:
    def __init__(self) -> None:
        self.events: list[dict[str, Any]] = []

    def _record(self, level: str, event: str, **fields) -> None:
        self.events.append({"level": level, "event": event, **fields})

    def debug(self, event: str, **fields) -> None:
        self._record("DEBUG", event, **fields)

    def info(self, event: str, **fields) -> None:
        self._record("INFO", event, **fields)

    def warning(self, event: str, **fields) -> None:

        self.warn(event, **fields)

    def warn(self, event: str, **fields) -> None:
        self._record("WARN", event, **fields)

    def error(self, event: str, **fields) -> None:
        self._record("ERROR", event, **fields)

    def close(self) -> None:
        pass

    def named(self, event: str) -> list[dict[str, Any]]:
        return [record for record in self.events if record["event"] == event]


def build_fr(
    chunk: str,
    legacy_id: str = "REQ-USR.UI.landing.hero",
    corpus: dict[str, dict[str, str]] | None = None,
    known: set[str] | None = None,
    meta_all: dict[str, str] | None = None,
    logger: SilentLogger | None = None,
) -> dict[str, Any]:
    return convert_req.build_fr(
        "REQ-FR-ui.experience.landing-hero",
        chunk,
        legacy_id,
        VOCABULARY,
        meta_all or {},
        known or set(),
        corpus or {},
        logger or SilentLogger(),
    )


def run_converter(tmp_path: Path, entries: list[dict[str, Any]]) -> dict[str, Any]:
    map_path = tmp_path / "map.yaml"
    map_path.write_text(
        yaml.safe_dump({"entries": entries}, allow_unicode=True, sort_keys=False),
        encoding="utf-8",
    )
    report_path = tmp_path / "report.json"
    code = convert_req.main(
        [
            "--legacy-root",
            str(FIXTURES),
            "--map",
            str(map_path),
            "--vocabulary",
            str(TOOL_DIR / "vocabulary.yaml"),
            "--log-dir",
            str(tmp_path / "logs"),
            "--report",
            str(report_path),
        ]
    )
    assert code == 0
    return json.loads(report_path.read_text(encoding="utf-8"))


def fr_entry(tmp_path: Path, slug: str, target: str) -> dict[str, Any]:
    return {
        "legacy_path": LANDING_FILE,
        "legacy_ids": [f"REQ-USR.UI.landing.{slug}"],
        "target_ids": [f"REQ-FR-ui.experience.{target}"],
        "target_path": str(tmp_path / "out" / f"{target}.yaml"),
    }


def nfr_entry(tmp_path: Path, legacy_id: str, target: str) -> dict[str, Any]:
    return {
        "legacy_path": FUZZ_FILE,
        "legacy_ids": [legacy_id],
        "target_ids": [f"REQ-NFR-security.functional-suitability.{target}"],
        "target_path": str(tmp_path / "out" / f"{target}.yaml"),
    }


def read_documents(directory: Path) -> dict[str, dict[str, Any]]:
    return {
        document["id"]: document
        for document in (
            yaml.safe_load(path.read_text(encoding="utf-8"))
            for path in sorted(directory.glob("*.yaml"))
        )
    }


def test_existing_coverage_waiver_survives_regeneration(tmp_path: Path) -> None:
    path = tmp_path / "REQ-FR-sample.yaml"
    path.write_text(
        yaml.safe_dump(
            {"id": "REQ-FR-sample", "tbd": ["TBD-covgeneral1"]},
            allow_unicode=True,
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    document = {"id": "REQ-FR-sample", "tbd": ["TBD-process3"]}
    convert_req.emit(document, path, False, SilentLogger())
    written = yaml.safe_load(path.read_text(encoding="utf-8"))
    assert written["tbd"] == ["TBD-process3", "TBD-covgeneral1"]


def test_regeneration_without_waivers_keeps_document_tbd(tmp_path: Path) -> None:
    path = tmp_path / "REQ-FR-sample.yaml"
    document = {"id": "REQ-FR-sample", "tbd": ["TBD-process3"]}
    convert_req.emit(document, path, False, SilentLogger())
    written = yaml.safe_load(path.read_text(encoding="utf-8"))
    assert written["tbd"] == ["TBD-process3"]


def test_last_grouped_chunk_stops_before_the_next_file_section() -> None:
    text = (FIXTURES / FUZZ_FILE).read_text(encoding="utf-8")

    chunks = convert_req.chunk_map(text, ["FZ-P-P1", "FZ-RX-R3"])

    last = chunks["FZ-RX-R3"]
    assert "p95" not in last
    assert "Пороговое значение" not in last
    assert "≤ 2× времени от ASCII" in last


def test_last_chunk_stops_at_the_next_section_heading() -> None:
    text = (FIXTURES / LANDING_FILE).read_text(encoding="utf-8")

    chunks = convert_req.chunk_map(
        text,
        [
            "REQ-USR.UI.landing.hero",
            "REQ-USR.UI.landing.trust",
            "REQ-USR.UI.landing.demo",
        ],
    )

    assert "Производительность лендинга" not in chunks["REQ-USR.UI.landing.demo"]
    assert "Демо открывается в новой вкладке" in chunks["REQ-USR.UI.landing.demo"]


def test_missing_grouped_id_is_skipped_instead_of_owning_the_file(
    tmp_path: Path,
) -> None:
    report = run_converter(
        tmp_path,
        [
            nfr_entry(tmp_path, "FZ-P-P1", "fuzz-fz-p-p1"),
            nfr_entry(tmp_path, "FZ-RX-R3", "fuzz-fz-rx-r3"),
            nfr_entry(tmp_path, "FZ-MISSING", "fuzz-missing"),
        ],
    )

    assert report["skipped"] == [FUZZ_FILE]
    assert not (tmp_path / "out" / "fuzz-missing.yaml").exists()
    emitted = read_documents(tmp_path / "out")
    fuzz = emitted["REQ-NFR-security.functional-suitability.fuzz-fz-rx-r3"]
    assert fuzz["quality"]["metric"] == "CPU time"
    # The fixture's id row wins over the profile prose (`= 1 сек` mechanism timeout).
    assert fuzz["normativeValues"][0]["target"] == "≤ 1 сек"


def test_section_metadata_overrides_file_level_metadata(tmp_path: Path) -> None:
    run_converter(
        tmp_path,
        [
            fr_entry(tmp_path, "hero", "landing-hero"),
            fr_entry(tmp_path, "trust", "landing-trust"),
            fr_entry(tmp_path, "demo", "landing-demo"),
        ],
    )

    documents = read_documents(tmp_path / "out")

    assert documents["REQ-FR-ui.experience.landing-trust"]["priority"] == "P1"
    assert documents["REQ-FR-ui.experience.landing-trust"]["status"] == "proposed"
    assert documents["REQ-FR-ui.experience.landing-hero"]["priority"] == "P0"
    assert documents["REQ-FR-ui.experience.landing-demo"]["priority"] == "P0"


def test_fr_does_not_fabricate_trace_links() -> None:
    corpus = {
        "auth": {
            "useCase": "UC-api.auth.issue-and-validate-jwt-tokens",
            "userStory": "US-a11y.auth.authentication.feature",
        }
    }

    document = build_fr(
        "## Назначение\n\nТребование о сроках жизни токенов.\n",
        legacy_id="REQ-NFR.SECURITY.token-lifetime",
        corpus=corpus,
    )

    assert document["source"]["useCase"] == []
    assert document["source"]["userStory"] == []
    assert document["source"]["businessRules"] == []
    assert document["related"] == []
    assert "TBD-trace" in document["tbd"]


def test_fr_keeps_trace_links_named_in_the_text() -> None:
    corpus = {
        "auth": {
            "useCase": "UC-api.auth.issue-and-validate-jwt-tokens",
            "userStory": "US-a11y.auth.authentication.feature",
        }
    }
    chunk = (
        "## Назначение\n\n"
        "Реализует UC-api.auth.issue-and-validate-jwt-tokens и подчиняется "
        "BR-action.merge-request-workflow.\n"
    )

    document = build_fr(
        chunk, legacy_id="REQ-NFR.SECURITY.token-lifetime", corpus=corpus
    )

    assert document["source"]["useCase"] == [
        "UC-api.auth.issue-and-validate-jwt-tokens"
    ]
    assert document["source"]["userStory"] == []
    assert document["source"]["businessRules"] == ["BR-action.merge-request-workflow"]
    assert "TBD-trace" not in document["tbd"]


def test_key_facts_keep_word_separators() -> None:
    prose = "Пороговое значение: **≥ 80%** классов проходят проверку на чистоту стилей"

    facts = convert_req.fact_ids(prose)

    assert facts[0][0] == prose[:180]


def test_title_comes_from_the_id_heading() -> None:
    chunk = (
        "## Требование R1: REQ-USR.UI.landing.hero — "
        "Hero-секция с позиционированием и CTA\n\n"
        "| **ID** | REQ-USR.UI.landing.hero |\n"
    )

    document = build_fr(chunk)

    assert document["title"] == "Hero-секция с позиционированием и CTA"


def test_title_falls_back_to_the_section_heading_before_the_id() -> None:
    chunk = "#### R3: Unicode normalization attack\n\n| **ID** | FZ-RX-R3 |\n"

    document = build_fr(chunk, legacy_id="FZ-RX-R3")

    assert document["title"] == "R3: Unicode normalization attack"


def test_title_fallback_is_logged_when_the_chunk_has_no_source() -> None:
    logger = SilentLogger()

    document = build_fr("| **ID** | REQ-USR.UI.landing.hero |\n", logger=logger)

    assert document["title"] == "REQ-FR-ui.experience.landing-hero"
    assert logger.named("req.title_fallback")


def test_truncated_description_is_marked_as_open() -> None:
    logger = SilentLogger()
    chunk = "## Требование\n\n" + "сроки и объёмы поставки " * 400

    document = build_fr(chunk, logger=logger)

    assert len(document["description"]) == 2000
    assert "TBD-process3" in document["tbd"]
    assert logger.named("req.description_truncated")


def test_clean_prose_strips_heading_markers() -> None:
    assert (
        convert_req.clean_prose("#### R3: Unicode normalization attack")
        == "R3: Unicode normalization attack"
    )
    assert convert_req.clean_prose("\ufeff# VEDO CLI") == "VEDO CLI"


def test_business_rule_status_and_topics_come_from_legacy_data() -> None:
    logger = SilentLogger()
    chunk = (
        "## Назначение\n\nОтчётность по использованию кредитов.\n\n"
        "## Требование\n\nСистема предоставляет отчётность.\n"
    )

    document = convert_req.build_br(
        "BR-fact.credit-reporting",
        chunk,
        "REQ-BIZ.SUP.credit-reporting",
        {"Приоритет": "P1", "Статус": "ЧЕРНОВИК"},
        set(),
        logger,
    )

    assert document["status"] == "proposed"
    assert document["topics"] == ["biz", "sup"]
    assert "billing" not in document["topics"]


def test_unknown_ids_become_a_registered_waiver() -> None:
    logger = SilentLogger()

    document = build_fr(
        "## Назначение\n\nСсылается на REQ-FR-ghost.trace без цели.\n", logger=logger
    )

    assert "соответствующее требование" not in document["summary"]
    assert "REQ-FR-ghost.trace" not in document["summary"]
    assert "TBD-req1" in document["summary"]
    assert logger.named("req.unknown_id")


def test_prefix_resolution_does_not_depend_on_the_hash_seed() -> None:
    """Same-length candidates must resolve the same way under any PYTHONHASHSEED."""
    import subprocess
    import sys

    script = (
        "import sys\n"
        "sys.path.insert(0, sys.argv[1])\n"
        "import convert_req\n"
        "class L:\n"
        "    def warning(self, *a, **k):\n"
        "        pass\n"
        "known = {'REQ-FR-x.aa', 'REQ-FR-x.bb', 'REQ-FR-x.cc'}\n"
        "print(convert_req.sanitize_ids('См. REQ-FR-x и REQ-FR-y.', known, L()))\n"
    )
    tools_dir = str(Path(convert_req.__file__).resolve().parent)
    outputs = []
    for seed in ("0", "1", "12345"):
        env = {**os.environ, "PYTHONHASHSEED": seed}
        result = subprocess.run(
            [sys.executable, "-c", script, tools_dir],
            capture_output=True,
            text=True,
            check=True,
            env=env,
        )
        outputs.append(result.stdout)

    assert len(set(outputs)) == 1
    assert "REQ-FR-x.aa" in outputs[0]
    assert "TBD-req1" in outputs[0]


def test_prefix_resolution_is_deterministic() -> None:
    known = {"REQ-FR-x.bb", "REQ-FR-x.cc", "REQ-FR-x.dd-longer"}

    document = build_fr("## Назначение\n\nСм. REQ-FR-x для деталей.\n", known=known)

    assert "REQ-FR-x.bb" in document["summary"]
    assert "REQ-FR-x.dd-longer" not in document["summary"]


GROUPED = """## 3. Профили

#### R2: ASCII baseline

| **ID** | FZ-RX-R2 |
| **Назначение** | Базовый профиль. |

#### R3: Unicode normalization

| **ID** | FZ-RX-R3 |
| **Назначение** | Нормализация Unicode. |

### 3.1 Сводная таблица

| ID | Метрика | Предел |
|---|---|---|
| FZ-RX-R3 | CPU time | ≤ 2× ASCII |

### 3.2 Общие пороги

| Метрика | Предел |
|---|---|
| Latency p95 | ≤ 1 сек |

## 4. Runtime Protection
"""


def test_last_profile_chunk_stops_at_the_next_heading_of_its_level() -> None:
    chunks = convert_req.chunk_map(GROUPED, ["FZ-RX-R2", "FZ-RX-R3"])
    assert "Общие пороги" not in chunks["FZ-RX-R3"]
    assert "≤ 1 сек" not in chunks["FZ-RX-R3"]
    assert "Нормализация Unicode" in chunks["FZ-RX-R3"]


def test_nfr_reads_metric_from_the_id_row_outside_the_chunk() -> None:
    chunks = convert_req.chunk_map(GROUPED, ["FZ-RX-R2", "FZ-RX-R3"])
    logger = SilentLogger()
    document = convert_req.build_nfr(
        "REQ-NFR-security.functional-suitability.fuzz-fz-rx-r3",
        chunks["FZ-RX-R3"],
        "FZ-RX-R3",
        VOCABULARY,
        {},
        set(),
        {},
        logger,
        full_text=GROUPED,
    )
    value = document["normativeValues"][0]
    assert value["metric"] == "CPU time"
    assert value["target"] == "≤ 2× ASCII"
    assert logger.named("nfr.table_row")
