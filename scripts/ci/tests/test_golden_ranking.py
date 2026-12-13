"""Golden-эталон ранжировщика: детерминизм, воспроизводимость, покрытие классов."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
PACKAGE = REPO.parent
SCRIPT = REPO / "scripts/ci/dump_ranking_golden.py"
GOLDEN = REPO / "scripts/ci/tests/fixtures/golden/ranking.json"
FIXTURE_INDEX = PACKAGE / "crates/sdd-mcp/tests/fixtures/index"
CLASSES = {"id", "term", "slice", "gaps", "codegen", "fragment", "facet"}


def run_golden(out: Path, index: Path, seed: str) -> bytes:
    env = dict(os.environ)
    env["PYTHONHASHSEED"] = seed
    subprocess.run(
        [
            sys.executable,
            str(SCRIPT),
            "--repo",
            str(REPO),
            "--out",
            str(out),
            "--fixture-index",
            str(index),
        ],
        check=True,
        cwd=REPO,
        env=env,
        capture_output=True,
        text=True,
    )
    return out.read_bytes()


def test_deterministic_in_two_processes(tmp_path: Path) -> None:
    first = run_golden(tmp_path / "first.json", tmp_path / "index-a", "0")
    second = run_golden(tmp_path / "second.json", tmp_path / "index-b", "1")
    assert first == second


def test_committed_golden_is_reproducible(tmp_path: Path) -> None:
    generated = run_golden(tmp_path / "ranking.json", tmp_path / "index", "0")
    assert generated == GOLDEN.read_bytes(), "ranking.json устарел — перегенерируйте dump_ranking_golden.py"


def test_fixture_index_is_reproducible(tmp_path: Path) -> None:
    run_golden(tmp_path / "ranking.json", tmp_path / "index", "0")
    generated = tmp_path / "index"
    committed = FIXTURE_INDEX
    for path in sorted(generated.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(generated)
        assert (committed / rel).read_bytes() == path.read_bytes(), f"fixture index drift: {rel}"


def test_cases_cover_router_and_long_query() -> None:
    payload = json.loads(GOLDEN.read_text(encoding="utf-8"))
    cases = payload["cases"]
    assert {case["class"] for case in cases} == CLASSES
    long_case = next(case for case in cases if case["id"] == "long-64-navigate")
    assert len(long_case["terms"]) == 64
    ids = {case["id"] for case in cases}
    assert {"q01", "q08-navigate", "q08-answer", "q15", "q17", "q19"} <= ids
    assert payload["corpus_sha256"] == json.loads((FIXTURE_INDEX / "meta.json").read_text(encoding="utf-8"))["corpus_sha256"]
