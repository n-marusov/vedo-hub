"""Все Python-валидаторы принимают `--root`; без флага поведение прежнее."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest

CI = Path(__file__).resolve().parents[1]
REPO = CI.parent
VALIDATORS = [
    "validate_markdown.py",
    "validate_yaml.py",
    "validate_contracts.py",
    "validate_contract_links.py",
    "validate_traceability.py",
    "validate_references.py",
    "validate_status.py",
    "validate_gherkin.py",
    "validate_json.py",
    "validate_dmn.py",
    "validate_dbml.py",
]


@pytest.mark.parametrize("name", VALIDATORS)
def test_validator_accepts_root(name: str, tmp_path: Path) -> None:
    root = tmp_path / "consumer"
    (root / "specs").mkdir(parents=True)
    result = subprocess.run(
        [sys.executable, str(CI / name), "--root", str(root)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        cwd=REPO,
    )
    assert "unrecognized arguments" not in (result.stderr + result.stdout), name
    assert result.returncode in (0, 1), name


def test_root_is_respected(tmp_path: Path) -> None:
    root = tmp_path / "consumer"
    specs = root / "specs"
    specs.mkdir(parents=True)
    (specs / "broken.yaml").write_text("a: [\n", encoding="utf-8")
    result = subprocess.run(
        [sys.executable, str(CI / "validate_yaml.py"), "--root", str(root)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        cwd=REPO,
    )
    assert result.returncode == 1
    assert "broken.yaml" in (result.stdout + result.stderr)
    assert "unrecognized arguments" not in result.stderr


def test_root_outside_is_error(tmp_path: Path) -> None:
    outside = tmp_path / "no-specs"
    outside.mkdir()
    result = subprocess.run(
        [sys.executable, str(CI / "validate_markdown.py"), "--root", str(outside)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        cwd=REPO,
    )
    assert result.returncode != 0
    assert "root.outside" in (result.stdout + result.stderr)
