"""Замыкание change set в Python (`validate_impact`) совпадает с Rust `specs_graph`."""

from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path

import pytest
import yaml

REPO = Path(__file__).resolve().parents[3]
PACKAGE = REPO.parent
sys.path.insert(0, str(REPO / "scripts/ci"))

import validate_impact  # noqa: E402
from mcp_client import McpClient  # noqa: E402

FIXTURE = REPO / "scripts/ci/tests/fixtures/spec-corpus"
FIXTURE_INDEX = PACKAGE / "crates/sdd-mcp/tests/fixtures/index"
CONTRACT = {
    "schema": 1,
    "impact_policy": {
        "UC": {
            "must": [{"direction": "out", "edge": "derives"}],
            "review": [
                {"direction": "out", "edge": "constrained-by"},
                {"direction": "in", "edge": "references"},
            ],
        },
        "FR": {
            "must": [
                {"direction": "out", "edge": "decided-by"},
                {"direction": "out", "edge": "verified-by"},
            ],
        },
        "BR": {"review": [{"direction": "in", "edge": "constrained-by"}]},
    },
    "impact_nodes": 50,
}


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
    target = tmp_path_factory.mktemp("impact-parity") / "corpus"
    shutil.copytree(FIXTURE, target)
    shutil.copytree(FIXTURE_INDEX, target / "specs" / "index")
    (target / "specs/_contract.yaml").write_text(
        yaml.safe_dump(CONTRACT, allow_unicode=True, sort_keys=True), encoding="utf-8"
    )
    return target


def python_closure(root: Path, changed: set[str], depth: int | None) -> dict[str, dict]:
    catalog = {
        record["id"]: record
        for record in (
            json.loads(line)
            for line in (root / "specs/index/catalog.jsonl").read_text(encoding="utf-8").splitlines()
            if line.strip()
        )
    }
    graph = [
        json.loads(line)
        for line in (root / "specs/index/graph.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    policy = yaml.safe_load((root / "specs/_contract.yaml").read_text(encoding="utf-8"))["impact_policy"]
    return validate_impact.closure(
        {record_id: catalog[record_id] for record_id in changed}, catalog, graph, policy, depth
    )


def test_closure_matches_rust_change_set(root: Path) -> None:
    expected = python_closure(root, {"UC-orders.create.submit"}, 2)
    client = McpClient(binary(), root)
    try:
        data = client.structured(
            "specs_graph",
            {"id": "UC-orders.create.submit", "nodes": True, "depth": 2, "max_nodes": 50},
        )
    finally:
        client.close()

    actual = {node["id"]: node for node in data["nodes"]}
    assert set(actual) == set(expected)
    for record_id, info in expected.items():
        assert actual[record_id]["severity"] == info["severity"], record_id
        assert actual[record_id]["distance"] == info["distance"], record_id
    assert data["truncated"] is False
    assert data["policy"]["max_nodes"] == 50


def test_python_closure_ignores_unknown_targets(root: Path) -> None:
    closure = python_closure(root, {"UC-orders.create.submit"}, 2)

    assert "UC-orders.create.submit" in closure
    assert closure["UC-orders.create.submit"]["severity"] == "must"
    assert closure["UC-orders.create.submit"]["distance"] == 0
