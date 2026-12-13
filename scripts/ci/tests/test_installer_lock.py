"""Апгрейд support-файлов: lock-файл отличает устаревший шаблон от правки потребителя.

Выпуск 0.13.0 не умел обновлять уже развёрнутые support-файлы: и
`scripts/install.cjs`, и `upgrade_specs.py` пропускали любой существующий файл,
поэтому потребитель оставался на версии валидаторов/`specs/AGENTS.md`/
`.pre-commit-config.yaml` момента первой установки. Единственным обходом был
`--force`, который перезаписывает и артефакты потребителя (`specs/vision.md`).
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

CI = Path(__file__).resolve().parents[1]
TEMPLATE = CI.parents[1]
REPO = TEMPLATE.parent
INSTALLER = REPO / "scripts" / "install.cjs"
LOCK_NAME = ".sdd-template.lock.json"


# Debian пакет `nodejs` кладёт исполняемый файл как `nodejs` (в trixie —
# оба имени), поэтому ищем оба.
NODE = shutil.which("node") or shutil.which("nodejs")

# `pytest_collection_modifyitems` работает только из `conftest.py`/плагинов:
# объявленный внутри тестового модуля хук pytest не вызывает, и тест падал
# с FileNotFoundError вместо пропуска. Маркер вешается на сами тесты.
# `SDD_REQUIRE_NODE=1` (CI) превращает пропуск в ошибку: молчаливый skip
# оставляет JS-установщик без покрытия — так регрессия и доехала до выпуска.
requires_node = pytest.mark.skipif(
    NODE is None and not os.environ.get("SDD_REQUIRE_NODE"),
    reason="node не найден: JS-установщик не запустить",
)


def node() -> str:
    if NODE is None:
        pytest.fail("node не найден, а SDD_REQUIRE_NODE=1 требует прогона")
    return NODE


def run_installer(*args: str, cwd: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [node(), str(INSTALLER), *args],
        cwd=cwd,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


def run_installer_from(root: Path, template: Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [node(), str(INSTALLER), "--root", str(root), "--from", str(template), *args],
        cwd=REPO,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


def mini_template(root: Path) -> Path:
    """Шаблон из двух файлов: поддержка и «артефакт» потребителя."""
    template = root / "pkg" / "template"
    (template / "scripts" / "ci").mkdir(parents=True)
    (template / "specs").mkdir()
    (template / "scripts" / "ci" / "validate_yaml.py").write_text("print('v1')\n", encoding="utf-8")
    (template / "specs" / "AGENTS.md").write_text("# Протокол v1\n", encoding="utf-8")
    (template / "specs" / "vision.md").write_text("# Видение <проект>\n", encoding="utf-8")
    return template


def bootstrap(tmp_path: Path) -> tuple[Path, Path]:
    template = mini_template(tmp_path)
    project = tmp_path / "consumer"
    project.mkdir()
    result = run_installer_from(project, template)
    assert result.returncode == 0, result.stdout + result.stderr
    return project, template


def lock_of(project: Path) -> dict:
    return json.loads((project / LOCK_NAME).read_text(encoding="utf-8"))


@requires_node
def test_installer_writes_lock_with_deployed_hashes(tmp_path):
    project, _ = bootstrap(tmp_path)
    lock = lock_of(project)
    assert set(lock["files"]) == {"scripts/ci/validate_yaml.py", "specs/AGENTS.md", "specs/vision.md"}
    assert all(len(digest) == 64 for digest in lock["files"].values())


@requires_node
def test_upgrade_replaces_unmodified_support_file(tmp_path):
    project, template = bootstrap(tmp_path)
    (template / "specs" / "AGENTS.md").write_text("# Протокол v2\n", encoding="utf-8")
    (template / "scripts" / "ci" / "validate_yaml.py").write_text("print('v2')\n", encoding="utf-8")

    result = run_installer_from(project, template)
    assert result.returncode == 0, result.stdout + result.stderr
    assert (project / "specs" / "AGENTS.md").read_text(encoding="utf-8") == "# Протокол v2\n"
    assert (project / "scripts" / "ci" / "validate_yaml.py").read_text(encoding="utf-8") == "print('v2')\n"
    lock = lock_of(project)
    assert lock["files"]["specs/AGENTS.md"] != ""


@requires_node
def test_upgrade_keeps_file_edited_by_consumer(tmp_path):
    project, template = bootstrap(tmp_path)
    target = project / "specs" / "vision.md"
    target.write_text("# Видение: наш продукт\n", encoding="utf-8")
    (template / "specs" / "vision.md").write_text("# Видение <проект> v2\n", encoding="utf-8")

    result = run_installer_from(project, template)
    assert result.returncode == 0, result.stdout + result.stderr
    assert target.read_text(encoding="utf-8") == "# Видение: наш продукт\n"
    assert "specs/vision.md" in result.stdout


@requires_node
def test_force_replaces_edited_file(tmp_path):
    project, template = bootstrap(tmp_path)
    target = project / "specs" / "vision.md"
    target.write_text("# Видение: наш продукт\n", encoding="utf-8")
    (template / "specs" / "vision.md").write_text("# Видение v2\n", encoding="utf-8")

    result = run_installer_from(project, template, "--force")
    assert result.returncode == 0, result.stdout + result.stderr
    assert target.read_text(encoding="utf-8") == "# Видение v2\n"


@requires_node
def test_second_run_is_idempotent(tmp_path):
    project, template = bootstrap(tmp_path)
    before = (project / LOCK_NAME).read_text(encoding="utf-8")
    result = run_installer_from(project, template)
    assert result.returncode == 0, result.stdout + result.stderr
    assert (project / LOCK_NAME).read_text(encoding="utf-8") == before


@requires_node
def test_installer_does_not_deploy_the_lock_from_template(tmp_path):
    project, _ = bootstrap(tmp_path)
    # lock — состояние проекта потребителя, а не файл шаблона
    assert (project / LOCK_NAME).is_file()
    assert not (TEMPLATE / LOCK_NAME).exists()


CI_UPGRADE = Path(__file__).resolve().parents[1] / "upgrade_specs.py"


def run_upgrade(target: Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(CI_UPGRADE), "--target", str(target), *args],
        cwd=REPO,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


def upgrade_project(tmp_path: Path) -> Path:
    target = tmp_path / "repo"
    (target / "specs" / "fun-req").mkdir(parents=True)
    first = run_upgrade(target, "--write")
    assert first.returncode == 0, first.stdout + first.stderr
    return target


def test_upgrade_specs_installs_then_reports_clean(tmp_path):
    target = upgrade_project(tmp_path)
    assert (target / "specs" / "AGENTS.md").is_file()
    assert lock_of(target)["files"]
    second = run_upgrade(target)
    assert second.returncode == 0, second.stdout + second.stderr


def test_upgrade_specs_keeps_consumer_edit_of_support_file(tmp_path):
    target = upgrade_project(tmp_path)
    edited = target / "specs" / "AGENTS.md"
    edited.write_text("# Свой протокол выборки\n", encoding="utf-8")
    result = run_upgrade(target, "--write")
    assert result.returncode == 0, result.stdout + result.stderr
    assert edited.read_text(encoding="utf-8") == "# Свой протокол выборки\n"


def test_upgrade_specs_refreshes_stale_support_file(tmp_path):
    target = upgrade_project(tmp_path)
    stale = target / "scripts" / "ci" / "validate_yaml.py"
    # Имитация установки прошлой версии: содержимое = шаблон, запись в lock потеряна.
    stale.write_text("# устаревшая версия\n", encoding="utf-8")
    lock = lock_of(target)
    lock["files"]["scripts/ci/validate_yaml.py"] = "0" * 64
    (target / LOCK_NAME).write_text(json.dumps(lock), encoding="utf-8")
    # Хэш не совпадает с lock-файлом — файл считается правкой потребителя.
    result = run_upgrade(target, "--write")
    assert result.returncode == 0, result.stdout + result.stderr
    assert stale.read_text(encoding="utf-8") == "# устаревшая версия\n"


def test_upgrade_specs_force_overwrites_consumer_edit(tmp_path):
    target = upgrade_project(tmp_path)
    edited = target / "specs" / "AGENTS.md"
    edited.write_text("# Свой протокол выборки\n", encoding="utf-8")
    result = run_upgrade(target, "--write", "--force")
    assert result.returncode == 0, result.stdout + result.stderr
    template_copy = TEMPLATE / "specs" / "AGENTS.md"
    assert edited.read_text(encoding="utf-8") == template_copy.read_text(encoding="utf-8")


def test_node_gate_is_enforced_when_required(tmp_path):
    """Пропуск node-тестов не должен быть молчаливым в CI.

    Хук `pytest_collection_modifyitems`, объявленный в тестовом модуле, pytest
    не вызывает: тесты падали с `FileNotFoundError` вместо skip. Проверяются
    оба режима — локальный skip и обязательный прогон в CI.
    """
    empty_bin = tmp_path / "empty"
    empty_bin.mkdir()
    target = "installer_writes_lock"
    # Внешний SDD_REQUIRE_NODE=1 не должен протекать в ветку «локальный skip».
    base_env = {key: value for key, value in os.environ.items() if key != "SDD_REQUIRE_NODE"}

    # Без node и без SDD_REQUIRE_NODE — skip, не падение.
    skipped = subprocess.run(
        [sys.executable, "-m", "pytest", Path(__file__).name, "-q", "-k", target],
        cwd=Path(__file__).parent,
        env={**base_env, "PATH": str(empty_bin), "PYTHONPATH": ""},
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert skipped.returncode == 0, skipped.stdout + skipped.stderr
    assert "skipped" in skipped.stdout.lower(), skipped.stdout

    # С SDD_REQUIRE_NODE=1 и без node — падение, а не тихий пропуск.
    required = subprocess.run(
        [sys.executable, "-m", "pytest", Path(__file__).name, "-q", "-k", target],
        cwd=Path(__file__).parent,
        env={**base_env, "PATH": str(empty_bin), "PYTHONPATH": "", "SDD_REQUIRE_NODE": "1"},
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert required.returncode != 0, required.stdout


# --- Регрессии установки: усыновление, сохранение lock, CRLF, честный план ---


@requires_node
def test_upgrade_adopts_file_without_lock_entry(tmp_path):
    """Файл без записи в lock, совпавший с шаблоном, начинает обновляться.

    Установка до 0.14.0 не писала lock: без усыновления такой файл навсегда
    остаётся «неизвестного происхождения», и обновления шаблона для него не
    применяются никогда — молча, с отчётом «без изменений».
    """
    project, template = bootstrap(tmp_path)
    lock = lock_of(project)
    lock["files"].pop("specs/AGENTS.md")
    (project / LOCK_NAME).write_text(json.dumps(lock), encoding="utf-8")

    adopted = run_installer_from(project, template)
    assert adopted.returncode == 0, adopted.stdout + adopted.stderr
    assert "INFO adopted=specs/AGENTS.md" in adopted.stdout, adopted.stdout
    assert "specs/AGENTS.md" in lock_of(project)["files"]

    (template / "specs" / "AGENTS.md").write_text("# Протокол v2\n", encoding="utf-8")
    upgraded = run_installer_from(project, template)
    assert upgraded.returncode == 0, upgraded.stdout + upgraded.stderr
    assert (project / "specs" / "AGENTS.md").read_text(encoding="utf-8") == "# Протокол v2\n"


@requires_node
def test_upgrade_reports_unknown_provenance_instead_of_silent_skip(tmp_path):
    project, template = bootstrap(tmp_path)
    lock = lock_of(project)
    lock["files"].pop("specs/vision.md")
    (project / LOCK_NAME).write_text(json.dumps(lock), encoding="utf-8")
    (project / "specs" / "vision.md").write_text("# Видение: наш продукт\n", encoding="utf-8")

    result = run_installer_from(project, template, "--strict")
    assert "INFO kept_unknown=specs/vision.md" in result.stdout, result.stdout
    assert result.returncode == 1, "--strict обязан падать на неизвестном происхождении"
    assert (project / "specs" / "vision.md").read_text(encoding="utf-8") == "# Видение: наш продукт\n"


@requires_node
def test_lock_entries_survive_foreign_schema_version(tmp_path):
    """Старый установщик в цепочке не стирает провенанс всего проекта."""
    project, template = bootstrap(tmp_path)
    lock = lock_of(project)
    lock["version"] = 99
    (project / LOCK_NAME).write_text(json.dumps(lock), encoding="utf-8")

    result = run_installer_from(project, template)
    assert result.returncode == 0, result.stdout + result.stderr
    restored = lock_of(project)
    assert restored["version"] == 1
    assert set(restored["files"]) == set(lock["files"]), restored["files"]


@requires_node
def test_adopt_seeds_lock_from_baseline_without_touching_files(tmp_path):
    """Восстановление baseline: файлы не меняются, записи появляются."""
    baseline = mini_template(tmp_path)
    project = tmp_path / "consumer"
    project.mkdir()
    for relative in ("specs/AGENTS.md", "specs/vision.md", "scripts/ci/validate_yaml.py"):
        target = project / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((baseline / relative).read_bytes())

    result = run_installer_from(project, baseline, "--adopt", str(baseline))
    assert result.returncode == 0, result.stdout + result.stderr
    assert set(lock_of(project)["files"]) == {
        "scripts/ci/validate_yaml.py",
        "specs/AGENTS.md",
        "specs/vision.md",
    }
    assert (project / "specs" / "vision.md").read_text(encoding="utf-8") == "# Видение <проект>\n"


@requires_node
def test_crlf_worktree_is_not_mistaken_for_consumer_edit(tmp_path):
    """CRLF после checkout Windows не делает файл «правкой потребителя»."""
    project, template = bootstrap(tmp_path)
    target = project / "specs" / "AGENTS.md"
    target.write_bytes(target.read_bytes().replace(b"\r\n", b"\n").replace(b"\n", b"\r\n"))
    (template / "specs" / "AGENTS.md").write_text("# Протокол v2\n", encoding="utf-8")

    result = run_installer_from(project, template)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "INFO kept_modified=specs/AGENTS.md" not in result.stdout, result.stdout
    # Содержимое — ровно байты шаблона: правка применилась, несмотря на CRLF
    # в рабочем дереве.
    assert target.read_bytes() == (template / "specs" / "AGENTS.md").read_bytes()


@requires_node
def test_dry_run_reports_pending_update_and_writes_nothing(tmp_path):
    project, template = bootstrap(tmp_path)
    (template / "specs" / "AGENTS.md").write_text("# Протокол v2\n", encoding="utf-8")

    result = run_installer_from(project, template, "--dry-run")
    assert result.returncode == 0, result.stdout + result.stderr
    assert "INFO updated=specs/AGENTS.md" in result.stdout, result.stdout
    assert (project / "specs" / "AGENTS.md").read_text(encoding="utf-8") == "# Протокол v1\n"


# --- `--adopt <tarball>` и проброс флагов в sdd-mcp --init ---


def tar_tarball(directory: Path, archive: Path, root_name: str = "package") -> Path:
    """Tarball с деревом `root_name/template/…` — как `npm pack` шаблона."""
    import tarfile

    with tarfile.open(archive, "w:gz") as bundle:
        bundle.add(directory, arcname=f"{root_name}/template")
    return archive


@requires_node
def test_adopt_accepts_tarball_of_previous_version(tmp_path):
    """README обещает `--adopt <tarball>`; до исправления это был сырой ENOTDIR."""
    baseline = mini_template(tmp_path)
    project = tmp_path / "consumer"
    project.mkdir()
    for relative in ("specs/AGENTS.md", "specs/vision.md", "scripts/ci/validate_yaml.py"):
        target = project / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((baseline / relative).read_bytes())
    archive = tar_tarball(baseline, tmp_path / "template-0.13.5.tgz")

    result = run_installer_from(project, baseline, "--adopt", str(archive))
    assert result.returncode == 0, result.stdout + result.stderr
    assert set(lock_of(project)["files"]) == {
        "scripts/ci/validate_yaml.py",
        "specs/AGENTS.md",
        "specs/vision.md",
    }, result.stdout


@requires_node
def test_adopt_unpacked_root_finds_template_subdirectory(tmp_path):
    """`--adopt <распакованный корень>` не должен усыновлять только package.json."""
    baseline = mini_template(tmp_path)
    unpacked = tmp_path / "unpacked"
    unpacked.mkdir()
    shutil.copytree(baseline, unpacked / "template")
    (unpacked / "package.json").write_text("{}\n", encoding="utf-8")
    project = tmp_path / "consumer"
    project.mkdir()
    for relative in ("specs/AGENTS.md", "specs/vision.md", "scripts/ci/validate_yaml.py"):
        target = project / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((baseline / relative).read_bytes())

    result = run_installer_from(project, baseline, "--adopt", str(unpacked))
    assert result.returncode == 0, result.stdout + result.stderr
    assert "package.json" not in lock_of(project)["files"], result.stdout
    assert "specs/AGENTS.md" in lock_of(project)["files"], result.stdout


def installed_package(project: Path) -> Path:
    """Установщик в раскладке потребителя: `node_modules/@ai-dev-workflow/…`."""
    package = project / "node_modules" / "@ai-dev-workflow" / "sdd-template" / "scripts"
    package.mkdir(parents=True)
    target = package / "install.cjs"
    shutil.copyfile(INSTALLER, target)
    return target


def fake_launcher(project: Path, *, supports_strict: bool) -> Path:
    """Лаунчер sdd-mcp, который пишет аргументы и возвращает заданный код.

    `supports_strict=False` моделирует бинарь без `--strict`: установщик
    обязан развернуть скелет сам, а не падать на неизвестном флаге clap.
    """
    package_dir = project / "node_modules" / "@ai-dev-workflow" / "sdd-mcp" / "bin"
    package_dir.mkdir(parents=True)
    flags = "--init --strict --prune" if supports_strict else "--init"
    launcher = package_dir / "sdd-mcp.js"
    launcher.write_text(
        "#!/usr/bin/env node\n"
        'const fs = require("node:fs");\n'
        'if (process.argv.includes("--help")) {\n'
        f'  process.stdout.write("Usage: sdd-mcp {flags}\\n");\n'
        "  process.exit(0);\n"
        "}\n"
        'fs.writeFileSync("args.json", JSON.stringify(process.argv.slice(2)));\n'
        "process.exit(process.env.FAKE_STATUS ? Number(process.env.FAKE_STATUS) : 0);\n",
        encoding="utf-8",
    )
    return launcher


def run_consumer(project: Path, template: Path, *args: str, status: int = 0) -> subprocess.CompletedProcess[str]:
    """Установщик в корне потребителя: делегирование включается без `--root`."""
    installer = installed_package(project)
    env = {**os.environ, "INIT_CWD": str(project), "FAKE_STATUS": str(status)}
    return subprocess.run(
        [node(), str(installer), "--from", str(template), *args],
        cwd=project,
        capture_output=True,
        text=True,
        encoding="utf-8",
        env=env,
    )


@requires_node
def test_installer_forwards_strict_and_prune_to_sdd_mcp(tmp_path):
    """Гейт `--strict` не должен теряться при делегировании `sdd-mcp --init`."""
    project = tmp_path / "consumer"
    project.mkdir()
    (project / "package.json").write_text("{}\n", encoding="utf-8")
    fake_launcher(project, supports_strict=True)
    template = mini_template(tmp_path)

    result = run_consumer(project, template, "--strict", "--prune")
    assert result.returncode == 0, result.stdout + result.stderr
    forwarded = json.loads((project / "args.json").read_text(encoding="utf-8"))
    assert "--strict" in forwarded, forwarded
    assert "--prune" in forwarded, forwarded


@requires_node
def test_installer_returns_strict_verdict_from_sdd_mcp(tmp_path):
    """Код 1 делегированного `--init` — вердикт гейта, а не повод повторять раскладку."""
    project = tmp_path / "consumer"
    project.mkdir()
    (project / "package.json").write_text("{}\n", encoding="utf-8")
    fake_launcher(project, supports_strict=True)
    template = mini_template(tmp_path)

    result = run_consumer(project, template, "--strict", status=1)
    assert result.returncode == 1, result.stdout + result.stderr
    # Раскладка установщиком не выполнялась: файлов шаблона в проекте нет.
    assert not (project / "specs" / "vision.md").exists(), result.stdout


@requires_node
def test_installer_falls_back_when_launcher_lacks_strict(tmp_path):
    """Старый бинарь без `--strict`: локальный установщик реализует флаг сам."""
    project = tmp_path / "consumer"
    project.mkdir()
    (project / "package.json").write_text("{}\n", encoding="utf-8")
    fake_launcher(project, supports_strict=False)
    template = mini_template(tmp_path)

    result = run_consumer(project, template, "--strict")
    assert result.returncode == 0, result.stdout + result.stderr
    assert (project / "specs" / "vision.md").is_file(), result.stdout
