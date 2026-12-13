"""Скрипты хуков и авторского контура работают из состава npm-пакета.

Пакет не содержит `eval_*.py`, `dump_ranking_golden.py`, `mcp_client.py` и
`tests/` (см. `package.json#files`). Импорт такого модуля на верхнем уровне
делает установленный скелет неспособным пройти собственный хук: выпуск 0.12.0
падал в потребителе на `ModuleNotFoundError: No module named 'eval_index'`.
"""

from __future__ import annotations

import fnmatch
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

CI = Path(__file__).resolve().parents[1]
TEMPLATE = CI.parents[1]
REPO = TEMPLATE.parent

# Скрипты, которые запускают потребители: хуки pre-commit и инструменты
# авторства из README. Импорт каждого обязан резолвиться внутри состава пакета.
EXTRA_SCRIPTS = ("upgrade_specs.py", "add_contract_refs.py")


def shipped_entries() -> list[tuple[bool, str]]:
    """Правила `package.json#files` для `scripts/ci/`: (включает, шаблон).

    Порядок значим: npm применяет правила сверху вниз, последнее совпадение
    решает — поэтому исключение `tests/**` можно перекрыть явным `include`.
    """
    manifest = json.loads((REPO / "package.json").read_text(encoding="utf-8"))
    prefix = "template/scripts/ci/"
    entries: list[tuple[bool, str]] = []
    for entry in manifest["files"]:
        excluded = entry.startswith("!")
        body = entry[1:] if excluded else entry
        if not body.startswith(prefix):
            continue
        pattern = body[len(prefix):]
        if pattern.endswith("/"):
            pattern += "**"
        entries.append((not excluded, pattern))
    return entries


def is_shipped(name: str) -> bool:
    shipped = True
    for included, pattern in shipped_entries():
        if fnmatch.fnmatchcase(name, pattern) or fnmatch.fnmatchcase(name, pattern.rstrip("*")):
            shipped = included
    return shipped


def hook_scripts() -> list[str]:
    config = (TEMPLATE / ".pre-commit-config.yaml").read_text(encoding="utf-8")
    names = []
    for match in re.finditer(r"^\s*entry:\s*(.+)$", config, re.MULTILINE):
        for token in match.group(1).split():
            if token.startswith("scripts/ci/") and token.endswith(".py"):
                names.append(Path(token).name)
    return names


def packaged_copy(destination: Path) -> Path:
    """Копия `template/scripts/ci` ровно из состава пакета."""
    target = destination / "scripts" / "ci"
    target.mkdir(parents=True)
    for source in sorted(CI.iterdir()):
        if source.is_dir() and source.name not in {"__pycache__", "schemas"}:
            if not is_shipped(source.name + "/"):
                continue
            if source.name == "tests":
                continue
            shutil.copytree(source, target / source.name)
        elif source.is_file() and source.name != "test_manifest.py" and is_shipped(source.name):
            shutil.copy2(source, target / source.name)
    # `tests/` целиком исключён, но fixture-корпус поставляется вместе с
    # `test_index.py`: без него self-тест в пакете даёт 8 errors.
    if is_shipped("tests/fixtures/spec-corpus/vision.md"):
        shutil.copytree(CI / "tests" / "fixtures", target / "tests" / "fixtures")
    return target


def child_env() -> dict[str, str]:
    # Пустой PYTHONPATH: модуль резолвится только из состава пакета.
    return {"PYTHONPATH": "", "PYTHONIOENCODING": "utf-8"}


def run_python(script_dir: Path, code: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-c", code],
        cwd=script_dir,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=child_env(),
    )


@pytest.mark.parametrize("name", sorted(set(hook_scripts()) | set(EXTRA_SCRIPTS)))
def test_packaged_script_imports(name: str, tmp_path: Path) -> None:
    assert is_shipped(name), f"{name} исключён из пакета, но запускается потребителем"
    script_dir = packaged_copy(tmp_path)
    module = name.removesuffix(".py")
    result = run_python(script_dir, f"import sys; sys.path.insert(0, '.'); import {module}")
    assert "ModuleNotFoundError" not in result.stderr, result.stderr
    assert result.returncode == 0, result.stderr


def test_packaged_contract_links_validator_runs(tmp_path: Path) -> None:
    # Раскладка потребителя: `specs/` и `scripts/ci/` в корне проекта — на них
    # ссылаются `links.generator` контрактов каталогов.
    consumer = tmp_path / "consumer"
    script_dir = packaged_copy(consumer)
    shutil.copytree(TEMPLATE / "specs", consumer / "specs")
    shutil.copytree(CI / "schemas", script_dir / "schemas")
    result = subprocess.run(
        [sys.executable, str(script_dir / "validate_contract_links.py"), "--root", str(consumer)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=child_env(),
    )
    assert "ModuleNotFoundError" not in result.stderr, result.stderr
    assert result.returncode == 0, result.stdout + result.stderr


def test_packaged_index_self_test_has_its_fixture(tmp_path: Path) -> None:
    """`test_index.py` поставляется вместе с fixture-корпусом.

    Выпуск 0.13.0 вёз тест, но исключал `tests/`, поэтому в потребителе
    прогон давал `1 passed, 8 errors` (FileNotFoundError spec-corpus).
    """
    consumer = tmp_path / "consumer"
    script_dir = packaged_copy(consumer)
    assert is_shipped("test_index.py"), "test_index.py не поставляется пакетом"
    assert (script_dir / "tests" / "fixtures" / "spec-corpus" / "specs").is_dir(), (
        "fixture spec-corpus не попал в пакет вместе с test_index.py"
    )
    result = subprocess.run(
        [sys.executable, "-m", "pytest", "test_index.py", "-q", "-p", "no:cacheprovider"],
        cwd=script_dir,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=child_env(),
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "error" not in result.stdout.lower(), result.stdout


SHIPPED_DOCS = (
    "specs/README.md",
    "specs/AGENTS.md",
    "specs/index/README.md",
    "AGENTS.md",
    ".agents/skills/sdd/SKILL.md",
    ".agents/skills/quality-matrix/SKILL.md",
)


def test_shipped_docs_name_only_shipped_scripts(tmp_path: Path) -> None:
    """Документ из пакета не обещает скрипт, которого в пакете нет.

    Retrieval-eval (`eval_*.py`) — инструмент репозитория шаблона. Ссылка на
    него в поставляемом README вводила потребителя в заблуждение: файла нет
    ни в `scripts/ci/`, ни рядом с корпусом.
    """
    offenders: list[str] = []
    for relative in SHIPPED_DOCS:
        path = TEMPLATE / relative
        if not path.exists():
            continue
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            for name in re.findall(r"([A-Za-z0-9_]+\.py)\b", line):
                if is_shipped(name):
                    continue
                # Ссылка на репозиторий шаблона — явным префиксом пути.
                if f"template/scripts/ci/{name}" in line:
                    continue
                offenders.append(f"{relative}:{number}: {name}")
    assert not offenders, "документ ссылается на скрипты вне пакета:\n" + "\n".join(offenders)
