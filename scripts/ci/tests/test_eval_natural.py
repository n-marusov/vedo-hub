"""Тесты natural-eval: схема кейсов, бюджет K и прогон на fixture-корпусе."""

from __future__ import annotations

import shutil
import sys
from collections import Counter
from pathlib import Path

import pytest

CI_DIR = Path(__file__).resolve().parents[1]
FIXTURE = CI_DIR / "tests" / "fixtures" / "spec-corpus"
NATURAL_DIR = CI_DIR / "tests" / "natural"
sys.path.insert(0, str(CI_DIR))

import build_index  # noqa: E402
import eval_index  # noqa: E402
import eval_natural  # noqa: E402


def builtin_cases() -> list[dict]:
    return eval_natural.load_cases(NATURAL_DIR / "cases")


def fixture_index(tmp_path: Path) -> Path:
    root = tmp_path / "corpus"
    shutil.copytree(FIXTURE, root)
    build_index.write(root, build_index.build(root))
    return root


def test_builtin_cases_match_schema():
    eval_natural.validate_cases(builtin_cases(), eval_natural.load_schema(CI_DIR.parents[1]))


def test_invalid_case_is_rejected():
    schema = eval_natural.load_schema(CI_DIR.parents[1])
    with pytest.raises(SystemExit):
        eval_natural.validate_cases([{"id": "bad", "question": "?", "expect": {}}], schema)


def test_retrieve_respects_k_and_per_artifact_cap(tmp_path):
    bundle = eval_index.load_index_bundle(fixture_index(tmp_path))
    chosen, meta = eval_index.retrieve(
        bundle,
        "оформление заказа корзина",
        answer_mode="answer",
        budget=5,
    )
    assert meta["budget"] == 5
    assert len(chosen) <= 5
    assert max(Counter(item["artifact"] for item in chosen).values()) <= 2
    narrow, narrow_meta = eval_index.retrieve(
        bundle,
        "оформление заказа корзина",
        answer_mode="navigate",
        budget=8,
    )
    assert narrow_meta["budget"] == 8
    assert max(Counter(item["artifact"] for item in narrow).values()) == 1


def test_anchor_matching_uses_all_fragments_of_artifact():
    terms = {"A": {"таймаут", "шлюз"}}
    assert eval_natural.anchor_matches({"source": "A", "text": "таймаут"}, terms, set())
    assert not eval_natural.anchor_matches({"source": "A", "text": "корзина"}, terms, set())


def test_builtin_cases_pass_on_fixture(tmp_path):
    root = fixture_index(tmp_path)
    assert eval_natural.main(["--root", str(root), "--k", "8"]) == 0
