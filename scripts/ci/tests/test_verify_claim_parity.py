"""Паритет `specs_verify_claim` с `eval_claims` на fixture-кейсах."""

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

import eval_claims  # noqa: E402
import eval_index  # noqa: E402
import eval_natural  # noqa: E402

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


class Client:
    def __init__(self, root: Path) -> None:
        self.process = subprocess.Popen(
            [str(binary()), "--root", str(root)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            bufsize=1,
        )
        self.counter = 0
        self.request(
            "initialize",
            {
                "protocolVersion": "2025-06-18",
                "capabilities": {},
                "clientInfo": {"name": "pytest", "version": "0"},
            },
        )
        self.notify("notifications/initialized")

    def notify(self, method: str, params: dict | None = None) -> None:
        message = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            message["params"] = params
        self.process.stdin.write(json.dumps(message, ensure_ascii=False) + "\n")
        self.process.stdin.flush()

    def request(self, method: str, params: dict) -> dict:
        self.counter += 1
        message = {"jsonrpc": "2.0", "id": self.counter, "method": method, "params": params}
        self.process.stdin.write(json.dumps(message, ensure_ascii=False) + "\n")
        self.process.stdin.flush()
        line = self.process.stdout.readline()
        if not line:
            raise AssertionError("server closed stdout")
        return json.loads(line)

    def close(self) -> None:
        self.process.stdin.close()
        self.process.wait(timeout=10)


@pytest.fixture()
def root(tmp_path: Path) -> Path:
    target = tmp_path / "corpus"
    shutil.copytree(FIXTURE, target)
    shutil.copytree(FIXTURE_INDEX, target / "specs/index")
    return target


def expected_statuses(root: Path) -> dict[str, dict[str, str]]:
    bundle = eval_index.load_index_bundle(root)
    result: dict[str, dict[str, str]] = {}
    for path in sorted((REPO / "scripts/ci/tests/claims/cases").glob("*.json")):
        case = json.loads(path.read_text(encoding="utf-8"))
        chosen, _ = eval_index.retrieve(bundle, case["question"], answer_mode="answer", budget=8)
        by_artifact = eval_natural.texts_by_artifact(bundle, chosen)
        claims = eval_claims.classify_claims(case, by_artifact, bundle["stopwords"])
        result[case["id"]] = {claim["id"]: claim["status"] for claim in claims}
    return result


def test_verify_claim_statuses_match_eval_claims(root: Path) -> None:
    expected = expected_statuses(root)
    client = Client(root)
    try:
        actual: dict[str, dict[str, str]] = {}
        for path in sorted((REPO / "scripts/ci/tests/claims/cases").glob("*.json")):
            case = json.loads(path.read_text(encoding="utf-8"))
            evidence = {item["claim_id"]: item for item in case.get("claim_evidence") or []}
            case_statuses: dict[str, str] = {}
            for claim in case.get("expected_claims") or []:
                item = evidence.get(claim["id"])
                if item:
                    arguments = {
                        "claim": item["anchor"],
                        "source": item["source"],
                        "anchor": item["anchor"],
                    }
                else:
                    arguments = {
                        "claim": claim["text"],
                        "source": "REQ-FR-orders.create.submit",
                    }
                response = client.request(
                    "tools/call", {"name": "specs_verify_claim", "arguments": arguments}
                )
                result = response["result"]
                if result.get("isError"):
                    status = "missing"
                else:
                    status = result["structuredContent"]["status"]
                case_statuses[claim["id"]] = status
            actual[case["id"]] = case_statuses
        assert actual == expected
    finally:
        client.close()


def test_no_supported_claim_without_evidence(root: Path) -> None:
    client = Client(root)
    try:
        for path in sorted((REPO / "scripts/ci/tests/claims/cases").glob("*.json")):
            case = json.loads(path.read_text(encoding="utf-8"))
            evidence = {item["claim_id"]: item for item in case.get("claim_evidence") or []}
            for claim in case.get("expected_claims") or []:
                if claim["id"] in evidence:
                    continue
                response = client.request(
                    "tools/call",
                    {
                        "name": "specs_verify_claim",
                        "arguments": {
                            "claim": claim["text"],
                            "source": "REQ-FR-orders.create.submit",
                        },
                    },
                )
                result = response["result"]
                assert result.get("isError") or result["structuredContent"]["status"] == "missing"
    finally:
        client.close()
