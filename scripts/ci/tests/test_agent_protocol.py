"""Smoke-тесты протокола выборки `specs/AGENTS.md` на fixture-индексе.

Проверяется, что документированные `grep`/`read`-сценарии выполнимы,
укладываются в бюджеты и не читают README/шаблоны как источник требований.
"""

from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

import pytest

CI_DIR = Path(__file__).resolve().parents[1]
FIXTURE = CI_DIR / "tests" / "fixtures" / "spec-corpus"
sys.path.insert(0, str(CI_DIR))

import build_index  # noqa: E402

PROTOCOL = CI_DIR.parents[1] / "specs" / "AGENTS.md"
BUDGET = {"id": 3, "term": 5, "slice": 12, "gaps": 10}


@pytest.fixture(scope="module")
def corpus(tmp_path_factory) -> Path:
    root = tmp_path_factory.mktemp("protocol") / "repo"
    shutil.copytree(FIXTURE, root)
    build_index.write(root, build_index.build(root))
    return root


def grep(path: Path, pattern: str) -> list[dict]:
    found = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if re.search(pattern, line):
            found.append(json.loads(line))
    return found


def test_protocol_documents_index_contract():
    text = PROTOCOL.read_text(encoding="utf-8")
    for needle in ("specs/index/fragments.jsonl", "specs/index/meta.json", "corpus_sha256", "grep -n"):
        assert needle in text, needle


def test_id_query_budget_and_grounding(corpus):
    records = grep(corpus / "specs/index/fragments.jsonl", r'"artifact":"REQ-FR-orders\.create\.submit"')
    assert records
    priority = {"header": 0, "contract": 1, "file": 1, "statement": 1, "document": 1}
    chosen = sorted(records, key=lambda item: (priority.get(item["kind"], 2), item["key"]))[: BUDGET["id"]]
    assert len(chosen) <= BUDGET["id"]
    header = next(item for item in chosen if item["kind"] == "header")
    source = (corpus / header["path"]).read_text(encoding="utf-8").splitlines()
    start, end = header["lines"]
    assert "title:" in "\n".join(source[start - 1 : end])


def test_exact_fragment_query(corpus):
    records = grep(corpus / "specs/index/fragments.jsonl", r'REQ-FR-orders\.create\.submit#header')
    assert len(records) == 1
    assert records[0]["key"] == "REQ-FR-orders.create.submit#header"


def test_term_query_finds_gap(corpus):
    records = grep(corpus / "specs/index/fragments.jsonl", "таймаут")
    assert 0 < len(records) <= BUDGET["term"]
    assert any("KI-001" in item["refs"] or item["artifact"] == "known-issues" for item in records)


def test_slice_query_is_self_contained(corpus):
    path = corpus / "specs/index/slices/UC-orders.create.submit.jsonl"
    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
    assert len(rows) <= BUDGET["slice"]
    roles = {row["role"] for row in rows}
    assert {"use-case", "user-story", "requirement", "test", "contract", "adr"} <= roles


def test_gaps_query(corpus):
    gaps = grep(corpus / "specs/index/gaps.jsonl", r'"type":"tbd"')
    assert 0 < len(gaps) <= BUDGET["gaps"]
    assert gaps[0]["id"] == "TBD-001"
    assert gaps[0]["affects"]


def test_protocol_never_cites_readme_or_templates(corpus):
    for line in (corpus / "specs/index/fragments.jsonl").read_text(encoding="utf-8").splitlines():
        record = json.loads(line)
        name = Path(record["path"]).name
        assert name != "README.md", record["key"]
        assert not name.startswith("_template"), record["key"]


def test_index_staleness_is_detected(corpus):
    meta = json.loads((corpus / "specs/index/meta.json").read_text(encoding="utf-8"))
    target = corpus / "specs/fun-req/REQ-FR-orders.create.submit.yaml"
    original = target.read_text(encoding="utf-8")
    try:
        target.write_text(original + "\n# drift\n", encoding="utf-8", newline="\n")
        assert build_index.check(corpus, build_index.build(corpus)) == 1
        assert build_index.corpus_digest(build_index.build_model(corpus)["catalog"]) != meta["corpus_sha256"]
    finally:
        target.write_text(original, encoding="utf-8", newline="\n")
    assert build_index.check(corpus, build_index.build(corpus)) == 0
