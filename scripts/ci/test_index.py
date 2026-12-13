"""Self-test индекса: детерминизм, покрытие, ссылки и срезы."""

from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

import pytest

CI_DIR = Path(__file__).resolve().parent
FIXTURE = CI_DIR / "tests" / "fixtures" / "spec-corpus"
sys.path.insert(0, str(CI_DIR))

import build_index  # noqa: E402
import fragment_model  # noqa: E402

REGISTRY_ID = re.compile(r"^(?:VF\d+(?:\.\d+)?|G\d+|P\d+|D\d+|A\d+|KI-\d{3}|TBD-[A-Za-z0-9-]+)$")


@pytest.fixture(scope="module")
def corpus(tmp_path_factory) -> Path:
    root = tmp_path_factory.mktemp("corpus") / "repo"
    shutil.copytree(FIXTURE, root)
    build_index.write(root, build_index.build(root))
    return root


def load_jsonl(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def test_index_is_deterministic(corpus):
    first = build_index.build(corpus)
    second = build_index.build(corpus)
    assert first == second
    assert build_index.check(corpus, first) == 0


def test_slice_budget_keeps_role_coverage():
    rows = [{"role": "use-case", "id": "UC-x"}]
    rows += [{"role": "user-story", "id": "US-x"}]
    rows += [{"role": "requirement", "id": f"REQ-FR-r{i}"} for i in range(20)]
    rows += [{"role": "business-rule", "id": "BR-x"}]
    rows += [{"role": "contract", "id": "contract-x"}]
    rows += [{"role": "adr", "id": "ADR-x"}]
    rows += [{"role": "test", "id": "TC-x"}]
    packed = build_index.pack_slice(rows, 12)
    assert len(packed) == 12
    assert {row["role"] for row in packed} == {
        "use-case", "user-story", "requirement", "business-rule", "contract", "adr", "test"
    }


def test_every_artifact_has_fragment(corpus):
    catalog = load_jsonl(corpus / "specs/index/catalog.jsonl")
    fragments = load_jsonl(corpus / "specs/index/fragments.jsonl")
    owned = {fragment["artifact"] for fragment in fragments}
    assert catalog
    for item in catalog:
        if item["type"] == "CONTRACT" and item["path"] is None:
            continue
        assert item["id"] in owned, item["id"]


def test_fragment_refs_resolve(corpus):
    catalog = load_jsonl(corpus / "specs/index/catalog.jsonl")
    fragments = load_jsonl(corpus / "specs/index/fragments.jsonl")
    allowed = {item["id"] for item in catalog}
    allowed |= {ref for item in catalog for ref in item.get("refs") or []}
    for fragment in fragments:
        for ref in fragment["refs"]:
            assert ref in allowed or REGISTRY_ID.match(ref), (fragment["key"], ref)


def test_fragment_lines_within_file(corpus):
    fragments = load_jsonl(corpus / "specs/index/fragments.jsonl")
    for fragment in fragments:
        path = corpus / fragment["path"]
        assert path.exists(), fragment["path"]
        total = len(path.read_text(encoding="utf-8").splitlines())
        start, end = fragment["lines"]
        assert 1 <= start <= end <= total, (fragment["key"], fragment["lines"], total)


def test_graph_endpoints_exist(corpus):
    catalog = load_jsonl(corpus / "specs/index/catalog.jsonl")
    graph = load_jsonl(corpus / "specs/index/graph.jsonl")
    ids = {item["id"] for item in catalog}
    for edge in graph:
        assert edge["from"] in ids or REGISTRY_ID.match(edge["from"]), edge
        assert edge["to"] in ids or REGISTRY_ID.match(edge["to"]), edge


def test_slice_roles_are_complete(corpus):
    slices = sorted((corpus / "specs/index/slices").glob("*.jsonl"))
    assert slices, "срезы не сгенерированы"
    for path in slices:
        rows = load_jsonl(path)
        roles = [row["role"] for row in rows]
        assert "use-case" in roles
        assert all(role in build_index.ROLE_ORDER for role in roles)
        assert all(row["slice"] == path.stem for row in rows)


def test_coverage_baseline(corpus):
    meta = json.loads((corpus / "specs/index/meta.json").read_text(encoding="utf-8"))
    assert meta["counts"]["fragments"] >= meta["counts"]["artifacts"]
    manifest = json.loads((corpus / "specs/manifest.json").read_text(encoding="utf-8")) if (corpus / "specs/manifest.json").exists() else None
    if manifest is None:
        from spec_model import build_manifest

        manifest = build_manifest(corpus)
    assert meta["counts"]["artifacts"] == manifest["counts"]["artifacts"]
    assert meta["counts"]["contracts"] == manifest["counts"]["contracts"]
    assert meta["coverage"]["fallback_files"] <= 1
    assert meta["corpus_sha256"]
    assert meta["counts"]["gaps"] >= 4


def test_corpus_digest_is_stable_and_sensitive(corpus):
    before = build_index.corpus_digest(fragment_model.build_model(corpus)["catalog"])
    target = corpus / "specs/fun-req/REQ-FR-orders.create.submit.yaml"
    original = target.read_text(encoding="utf-8")
    try:
        target.write_text(original + "\n# drift\n", encoding="utf-8", newline="\n")
        after = build_index.corpus_digest(fragment_model.build_model(corpus)["catalog"])
    finally:
        target.write_text(original, encoding="utf-8", newline="\n")
    assert before != after
