"""Гейт полноты `validate_impact.py`: must/review, ack, --warn-only, git-база."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

import pytest

CI_DIR = Path(__file__).resolve().parents[1]
FIXTURE = CI_DIR / "tests" / "fixtures" / "impact"
REPO = CI_DIR.parents[2]
sys.path.insert(0, str(CI_DIR))

import validate_yaml  # noqa: E402
from _common import Report  # noqa: E402

UC_PATH = "specs/use-cases/UC-demo.flow.run.puml"
FR_PATH = "specs/fun-req/REQ-FR-demo.flow.run.yaml"
BR_PATH = "specs/business-rules/BR-demo.flow.rule.yaml"


def build_fixture(root: Path) -> Path:
    shutil.copytree(CI_DIR, root / "scripts" / "ci", ignore=shutil.ignore_patterns("tests", "__pycache__"))
    shutil.copytree(FIXTURE / "specs", root / "specs")
    return root


def run_gate(root: Path, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, str(root / "scripts" / "ci" / "validate_impact.py"), *args],
        cwd=root,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


def write_acks(root: Path, body: str) -> None:
    (root / "specs" / "impact-acks.yaml").write_text(body, encoding="utf-8")


def ack(artifact_id: str, by: str = "team-orders", date: str = "2026-11-26") -> str:
    return f"- id: {artifact_id}\n  reason: проверено\n  by: {by}\n  date: {date}\n"


def test_missing_must_dependency_fails(tmp_path: Path) -> None:
    root = build_fixture(tmp_path / "repo")

    result = run_gate(root, "--changed", UC_PATH)

    assert result.returncode == 1
    assert "impact.missing" in result.stderr
    assert "REQ-FR-demo.flow.run" in result.stderr
    assert "BR-demo.flow.rule" in result.stderr
    assert "INFO impact.gate changed=1 required=3" in result.stdout


def test_acked_dependencies_pass(tmp_path: Path) -> None:
    root = build_fixture(tmp_path / "repo")
    write_acks(root, ack("REQ-FR-demo.flow.run") + ack("BR-demo.flow.rule"))

    result = run_gate(root, "--changed", UC_PATH)

    assert result.returncode == 0, result.stderr
    assert "OK полнота change set" in result.stdout


def test_review_dependency_is_warning_only(tmp_path: Path) -> None:
    root = build_fixture(tmp_path / "repo")
    write_acks(root, ack("REQ-FR-demo.flow.run") + ack("BR-demo.flow.rule"))

    result = run_gate(root, "--changed", UC_PATH)

    assert result.returncode == 0
    assert "impact.review id=glossary" in result.stderr


def test_warn_only_returns_zero(tmp_path: Path) -> None:
    root = build_fixture(tmp_path / "repo")

    result = run_gate(root, "--changed", UC_PATH, "--warn-only")

    assert result.returncode == 0
    assert "impact.missing" in result.stderr
    assert "warn_only=True" in result.stdout


def test_code_change_outside_specs_passes(tmp_path: Path) -> None:
    root = build_fixture(tmp_path / "repo")

    result = run_gate(root, "--changed", "src/app.py")

    assert result.returncode == 0
    assert "changed=0" in result.stdout


def test_unused_ack_is_reported(tmp_path: Path) -> None:
    root = build_fixture(tmp_path / "repo")
    write_acks(
        root,
        ack("REQ-FR-demo.flow.run") + ack("BR-demo.flow.rule") + ack("ADR-9.ARCH.unused"),
    )

    result = run_gate(root, "--changed", UC_PATH)

    assert result.returncode == 0
    assert "impact.ack_unused id=ADR-9.ARCH.unused" in result.stderr


def test_depth_limits_closure(tmp_path: Path) -> None:
    root = build_fixture(tmp_path / "repo")

    result = run_gate(root, "--changed", UC_PATH, "--depth", "1")

    assert result.returncode == 1
    assert "REQ-FR-demo.flow.run" in result.stderr
    assert "BR-demo.flow.rule" not in result.stderr


@pytest.mark.skipif(shutil.which("git") is None, reason="git недоступен")
def test_base_resolves_working_tree_diff(tmp_path: Path) -> None:
    root = build_fixture(tmp_path / "repo")
    uc = root / UC_PATH
    uc.parent.mkdir(parents=True)
    uc.write_text("@startuml\n@enduml\n", encoding="utf-8")
    git = ["git", "-c", "user.name=test", "-c", "user.email=test@example.com"]
    assert subprocess.run(["git", "init", "-q"], cwd=root).returncode == 0
    assert subprocess.run([*git, "add", "-A"], cwd=root).returncode == 0
    assert subprocess.run([*git, "commit", "-q", "-m", "init"], cwd=root).returncode == 0
    uc.write_text("@startuml\n' changed\n@enduml\n", encoding="utf-8")

    result = run_gate(root, "--base", "HEAD")

    assert result.returncode == 1
    assert "REQ-FR-demo.flow.run" in result.stderr


@pytest.mark.skipif(shutil.which("git") is None, reason="git недоступен")
def test_base_resolves_diff_when_corpus_is_nested(tmp_path: Path) -> None:
    """Корпус в `template/specs`, `--root` — корень репозитория.

    Без `git diff --relative` пути приходят как `template/specs/...` и не
    совпадают с индексом `specs/...`: гейт молча видел пустой change set.
    """
    repo = tmp_path / "repo"
    root = repo / "template"
    root.mkdir(parents=True)
    build_fixture(root)
    uc = root / UC_PATH
    uc.parent.mkdir(parents=True)
    uc.write_text("@startuml\n@enduml\n", encoding="utf-8")
    git = ["git", "-c", "user.name=test", "-c", "user.email=test@example.com"]
    assert subprocess.run(["git", "init", "-q"], cwd=repo).returncode == 0
    assert subprocess.run([*git, "add", "-A"], cwd=repo).returncode == 0
    assert subprocess.run([*git, "commit", "-q", "-m", "init"], cwd=repo).returncode == 0
    uc.write_text("@startuml\n' changed\n@enduml\n", encoding="utf-8")

    result = run_gate(root, "--base", "HEAD")

    assert result.returncode == 1
    assert "REQ-FR-demo.flow.run" in result.stderr


def test_ack_schema_requires_fields() -> None:
    report = Report("test")
    validate_yaml.check_impact_acks(
        [{"id": "BR-demo.flow.rule", "reason": "ok", "date": "2026-11-26"}],
        "specs/impact-acks.yaml",
        report,
    )

    assert any("impact-acks[0].by" in error for error in report.errors)
    assert report.errors


def test_ack_schema_accepts_valid_entries() -> None:
    report = Report("test")
    validate_yaml.check_impact_acks(
        [{"id": "BR-demo.flow.rule", "reason": "ok", "by": "team", "date": "2026-11-26"}],
        "specs/impact-acks.yaml",
        report,
    )

    assert not report.errors, report.errors
