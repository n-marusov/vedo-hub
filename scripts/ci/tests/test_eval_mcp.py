"""`--via-mcp` даёт те же chosen/hits/статусы, что прямой harness."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[3]
PACKAGE = REPO.parent
sys.path.insert(0, str(REPO / "scripts/ci"))

import eval_index  # noqa: E402

FIXTURE = REPO / "scripts/ci/tests/fixtures/spec-corpus"
FIXTURE_INDEX = PACKAGE / "crates/sdd-mcp/tests/fixtures/index"


def binary() -> Path:
    override = os.environ.get("SDD_MCP_BIN")
    candidates = [Path(override)] if override else []
    candidates += [
        PACKAGE / "target/debug/sdd-mcp.exe",
        PACKAGE / "target/debug/sdd-mcp",
        PACKAGE / "target/release/sdd-mcp.exe",
        PACKAGE / "target/release/sdd-mcp",
    ]
    for candidate in candidates:
        # Абсолютный путь обязателен: eval- и MCP-подпроцессы запускаются с
        # другим cwd, поэтому относительный `SDD_MCP_BIN=target/debug/sdd-mcp`
        # (так его задаёт CI) в них не находится.
        resolved = candidate if candidate.is_absolute() else PACKAGE / candidate
        if resolved.is_file():
            return resolved.resolve()
    pytest.skip("sdd-mcp binary not built; run cargo build -p sdd-mcp")


@pytest.fixture(scope="module")
def root(tmp_path_factory: pytest.TempPathFactory) -> Path:
    target = tmp_path_factory.mktemp("eval-mcp") / "corpus"
    shutil.copytree(FIXTURE, target)
    shutil.copytree(FIXTURE_INDEX, target / "specs/index")
    return target


def run_json(script: str, root: Path, extra: list[str]) -> dict:
    result = subprocess.run(
        [sys.executable, str(REPO / "scripts/ci" / script), "--root", str(root), "--json", *extra],
        capture_output=True,
        text=True,
        encoding="utf-8",
        cwd=REPO,
    )
    assert result.returncode == 0, result.stderr
    text = result.stdout
    start = text.index("{")
    return json.loads(text[start:])


def test_index_via_mcp_matches_direct(root: Path) -> None:
    queries = eval_index.load_queries(REPO)
    direct = eval_index.run_index(root, queries)
    via = run_json("eval_index.py", root, ["--via-mcp", str(binary()), "--mode", "index"])
    for expected, actual in zip(direct["queries"], via["queries"]):
        assert expected["id"] == actual["id"]
        assert expected["hits"] == actual["hits"], f"{expected['id']} hits"
        assert expected["matched"] == actual["matched"], f"{expected['id']} matched"
        assert expected["missed"] == actual["missed"], f"{expected['id']} missed"


def test_claims_via_mcp_matches_direct(root: Path) -> None:
    direct = run_json("eval_claims.py", root, [])
    via = run_json("eval_claims.py", root, ["--via-mcp", str(binary())])
    direct_statuses = {
        case["id"]: {claim["id"]: claim["status"] for claim in case["claims"]}
        for case in direct["cases"]
    }
    via_statuses = {
        case["id"]: {claim["id"]: claim["status"] for claim in case["claims"]}
        for case in via["cases"]
    }
    assert via_statuses == direct_statuses


def test_natural_via_mcp_matches_direct(root: Path) -> None:
    direct = run_json("eval_natural.py", root, ["--k", "8"])
    via = run_json("eval_natural.py", root, ["--k", "8", "--via-mcp", str(binary())])
    assert via["aggregate"]["passed"] == direct["aggregate"]["passed"]
    for expected, actual in zip(direct["cases"], via["cases"]):
        assert expected["sources"] == actual["sources"]
        assert expected["anchors"] == actual["anchors"]
        assert expected["full"] == actual["full"]


def test_external_reindex_reloads_snapshot(root: Path) -> None:
    meta_path = root / "specs/index/meta.json"
    original = meta_path.read_text(encoding="utf-8")
    meta = json.loads(original)
    meta["generator"] = "external-reindex"
    meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    try:
        from mcp_client import McpClient

        with McpClient(binary(), root) as client:
            state = client.structured("specs_meta", {})
            assert state["corpus"]["generator"] == "external-reindex"
    finally:
        meta_path.write_text(original, encoding="utf-8")


IMPACT_CONTRACT = """schema: 1
impact_policy:
  UC:
    must:
      - {direction: out, edge: derives}
    review:
      - {direction: out, edge: constrained-by}
      - {direction: in, edge: references}
  FR:
    must:
      - {direction: out, edge: decided-by}
      - {direction: out, edge: verified-by}
  BR:
    review:
      - {direction: in, edge: constrained-by}
impact_nodes: 50
"""


def test_impact_class_compares_nodes_with_python(tmp_path: Path) -> None:
    target = tmp_path / "corpus"
    shutil.copytree(FIXTURE, target)
    shutil.copytree(FIXTURE_INDEX, target / "specs" / "index")
    (target / "specs" / "_contract.yaml").write_text(IMPACT_CONTRACT, encoding="utf-8")
    queries = [
        {
            "id": "impact-1",
            "class": "impact",
            "query": "UC-orders.create.submit",
            "depth": 2,
            "expect": [
                "UC-orders.create.submit",
                "REQ-FR-orders.create.submit",
                "REQ-FR-orders.create.validate",
                "US-orders.create.submit",
                "TC-orders.create.submit",
            ],
        }
    ]

    payload = eval_index.run_index_via_mcp(target, queries, binary=str(binary()))

    assert payload["aggregate"]["impact_parity"] == 1.0
    assert payload["queries"][0]["missed"] == []


def test_intent_answer_via_mcp_matches_direct(root: Path) -> None:
    from mcp_client import McpClient

    bundle = eval_index.load_index_bundle(root)
    question = "В чём назначение продукта?"
    direct, _meta = eval_index._retrieve_single(bundle, question, "answer")
    direct_keys = [item["key"] for item in direct]
    print(f"DEBUG eval_mcp.intent keys={len(direct_keys)} rules=goal")

    with McpClient(binary(), root) as client:
        structured = client.structured(
            "specs_search", {"query": question, "mode": "answer"}
        )
    citations = structured.get("citations") or []
    mcp_keys = [item["key"] for item in citations]
    artifacts = {item["artifact"] for item in citations}
    assert "vision" in artifacts, structured
    assert structured.get("intents") == ["goal"], structured
    assert mcp_keys == direct_keys, (
        f"direct={direct_keys} mcp={mcp_keys}"
    )
