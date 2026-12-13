"""Тесты claim-level eval: схема, support/missing, fabrication, refusal."""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

import pytest

CI_DIR = Path(__file__).resolve().parents[1]
FIXTURE = CI_DIR / "tests" / "fixtures" / "spec-corpus"
CLAIMS_DIR = CI_DIR / "tests" / "claims"
sys.path.insert(0, str(CI_DIR))

import build_index  # noqa: E402
import eval_claims  # noqa: E402
import eval_index  # noqa: E402
import eval_natural  # noqa: E402


def claim_cases() -> list[dict]:
    return eval_natural.load_cases(CLAIMS_DIR / "cases")


def case_by_id(case_id: str) -> dict:
    return next(item for item in claim_cases() if item["id"] == case_id)


def fixture_bundle(tmp_path: Path) -> dict:
    root = tmp_path / "corpus"
    shutil.copytree(FIXTURE, root)
    build_index.write(root, build_index.build(root))
    return eval_index.load_index_bundle(root)


def test_claim_cases_match_schema():
    schema = eval_natural.load_schema(CI_DIR.parents[1], eval_claims.SCHEMA_REL)
    eval_natural.validate_cases(claim_cases(), schema)


def test_invalid_claim_case_is_rejected():
    schema = eval_natural.load_schema(CI_DIR.parents[1], eval_claims.SCHEMA_REL)
    with pytest.raises(SystemExit):
        eval_natural.validate_cases([{"id": "bad", "question": "?", "expected_claims": [{"id": "C1"}]}], schema)


def test_claim_without_evidence_is_missing(tmp_path, capsys):
    bundle = fixture_bundle(tmp_path)
    result = eval_claims.evaluate_case(bundle, case_by_id("C-fabricated"), 8)
    claim = result["claims"][0]
    assert claim["status"] == "missing"
    assert claim["reason"] == "no-evidence"
    assert "claim без evidence" in capsys.readouterr().err


def test_claims_with_anchor_are_supported(tmp_path):
    bundle = fixture_bundle(tmp_path)
    result = eval_claims.evaluate_case(bundle, case_by_id("C-orders"), 8)
    assert {claim["id"]: claim["status"] for claim in result["claims"]} == {
        "C1": "supported",
        "C2": "supported",
    }
    assert result["claim_support"] == 1.0
    assert result["completeness"] == 1.0
    assert result["full_answer"] == 1.0


def test_fabricated_critical_claim_is_counted(tmp_path):
    bundle = fixture_bundle(tmp_path)
    result = eval_claims.evaluate_case(bundle, case_by_id("C-fabricated-supported"), 8)
    assert result["fabrication"] == 1
    assert result["full_answer"] == 0


def test_refusal_case_scores_accuracy(tmp_path):
    bundle = fixture_bundle(tmp_path)
    result = eval_claims.evaluate_case(bundle, case_by_id("C-refusal"), 8)
    assert result["refusal_accuracy"] == 1.0
    assert result["full_answer"] == 1.0
