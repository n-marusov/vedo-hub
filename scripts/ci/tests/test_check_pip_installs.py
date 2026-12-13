"""Гейт `check_pip_installs.py`: venv, `--break-system-packages` и чистый CI-конфиг."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest

CI_DIR = Path(__file__).resolve().parents[1]
REPO = CI_DIR.parents[2]
sys.path.insert(0, str(CI_DIR))

import check_pip_installs  # noqa: E402


@pytest.mark.parametrize(
    "line",
    [
        "    - pip install --quiet --break-system-packages ziglang",
        "    - pip3 install --quiet --break-system-packages ziglang",
        "    - python3 -m pip install --break-system-packages ziglang",
        "    - pip install --target /tmp/vendor ziglang",
        "    - pip install --root /tmp/root ziglang",
        "    - .venv-ci/bin/pip install --quiet -r scripts/ci/requirements.txt",
        "    - python3 -m venv .venv && .venv/bin/pip install ziglang",
        "    - apt-get install --quiet --yes python3-pip",
        "    - python3 -m pip --version",
        "    # pip install ziglang без флага — только пример в комментарии",
        "    - somepip install ziglang",
    ],
)
def test_allowed_install_forms(line: str):
    assert check_pip_installs.violations(line) == []


@pytest.mark.parametrize(
    "line",
    [
        "    - pip install --quiet ziglang",
        "    - pip3 install ziglang",
        "    - python3 -m pip install -r scripts/ci/requirements.txt",
        "    - pip install --quiet --disable-pip-version-check -r scripts/ci/requirements.txt",
    ],
)
def test_system_install_without_flag_is_violation(line: str):
    found = check_pip_installs.violations(line)
    assert len(found) == 1
    assert "--break-system-packages" in found[0][2]
    assert "pip" in found[0][1]


def test_violation_reports_line_number_and_command():
    text = "script:\n  - pip install ziglang\n"
    found = check_pip_installs.violations(text)
    assert len(found) == 1
    number, command, reason = found[0]
    assert (number, command) == (2, "pip install ziglang")
    assert "--break-system-packages" in reason


def test_flags_inside_comment_do_not_whitelist():
    line = "    - pip install ziglang  # --break-system-packages"
    assert check_pip_installs.violations(line) != []


def test_repository_ci_config_has_no_unsafe_install():
    """В репозитории шаблона CI — в корне пакета (`CI_ROOT`), у потребителя — свой."""
    config = REPO.parent / check_pip_installs.DEFAULT_FILE
    if not config.is_file():
        pytest.skip("CI-конфиг пакета вне раскладки шаблона")
    text = config.read_text(encoding="utf-8")
    assert check_pip_installs.violations(text) == []


def run_check(config: Path) -> subprocess.CompletedProcess:
    return subprocess.run(
        [
            sys.executable,
            str(CI_DIR / "check_pip_installs.py"),
            "--root",
            str(config.parent),
            "--file",
            config.name,
        ],
        cwd=REPO,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


def test_cli_fails_and_names_the_command(tmp_path: Path):
    config = tmp_path / "ci.yml"
    config.write_text("job:\n  script:\n    - pip3 install ziglang\n", encoding="utf-8")
    result = run_check(config)
    assert result.returncode == 1
    assert "pip3 install ziglang" in result.stderr
    assert "--break-system-packages" in result.stderr


def test_cli_passes_on_safe_config(tmp_path: Path):
    config = tmp_path / "ci.yml"
    config.write_text(
        "job:\n  script:\n    - pip3 install --break-system-packages ziglang\n", encoding="utf-8"
    )
    result = run_check(config)
    assert result.returncode == 0, result.stderr
    assert "OK" in result.stdout
