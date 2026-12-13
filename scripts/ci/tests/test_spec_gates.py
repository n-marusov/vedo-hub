"""Регрессионные тесты manifest, якорей и ссылок на синтетических фикстурах."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

CI_DIR = Path(__file__).resolve().parents[1]

FR = """id: REQ-FR-login
title: Вход в систему
status: implemented
class: "as is"
priority: P0
function: [VF1]
"""


def build_fixture(root: Path) -> tuple[Path, Path]:
    shutil.copytree(
        CI_DIR,
        root / "scripts" / "ci",
        ignore=shutil.ignore_patterns("tests", "__pycache__"),
    )
    specs = root / "specs"
    files = {
        specs / "vision.md": "# Видение\n\n- VF1: вход в систему\n",
        specs / "fun-req" / "REQ-FR-login.yaml": FR,
        specs / "fun-req" / "README.md": "# Функциональные требования\n\n> Контракт: `_contract.yaml`.\n",
    }
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return root, specs / "fun-req" / "REQ-FR-login.yaml"


def run_validator(root: Path, name: str, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, str(root / "scripts" / "ci" / name), *args],
        cwd=root,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


def load_model(root: Path):
    sys.path.insert(0, str(root / "scripts" / "ci"))
    try:
        import spec_model
    finally:
        sys.path.pop(0)
    return spec_model


def test_manifest_is_deterministic_and_sensitive(tmp_path):
    root, fr = build_fixture(tmp_path)
    model = load_model(root)

    first = model.build_manifest(root)
    second = model.build_manifest(root)

    assert first == second
    assert first["counts"]["artifacts"] == 1
    fr.write_text(fr.read_text(encoding="utf-8") + "\n# drift\n", encoding="utf-8")
    third = model.build_manifest(root)
    assert third["artifacts"][0]["sha256"] != first["artifacts"][0]["sha256"]


def test_markdown_reports_broken_anchor(tmp_path):
    root, _ = build_fixture(tmp_path)
    (root / "README.md").write_text(
        "# Проект\n\n## Раздел\n\n[ok](#раздел) [bad](#нет-такого)\n", encoding="utf-8"
    )

    result = run_validator(root, "validate_markdown.py")

    assert result.returncode == 1
    assert "битый якорь" in result.stderr


def test_contract_catalog_accepts_consumer_layout(tmp_path):
    """Каталог контрактов не требует rest/events/schemas у потребителя."""
    root = tmp_path / "repo"
    shutil.copytree(CI_DIR, root / "scripts" / "ci", ignore=shutil.ignore_patterns("tests", "__pycache__"))
    specs = root / "specs"
    contract = (CI_DIR.parents[1] / "specs" / "contracts" / "_contract.yaml").read_text(encoding="utf-8")
    root_contract = (CI_DIR.parents[1] / "specs" / "_contract.yaml").read_text(encoding="utf-8")
    files = {
        specs / "_contract.yaml": root_contract,
        specs / "README.md": "# Спецификации\n",
        specs / "AGENTS.md": "# Протокол\n",
        specs / "index" / "README.md": "# Индекс\n",
        specs / "index" / "meta.json": "{}\n",
        specs / "manifest.json": "{}\n",
        specs / "traceability.yaml": "version: 1\nrelations: []\n",
        specs / "contracts" / "_contract.yaml": contract,
        specs / "contracts" / "README.md": "# Контракты\n",
        specs / "contracts" / "INDEX.yaml": (
            "- id: contract-a\n"
            "  name: A\n"
            "  type: grpc\n"
            "  format: proto\n"
            "  version: 1.0.0\n"
            "  from: a\n"
            "  to: b\n"
            "  status: planned\n"
            "  source_paths: []\n"
            "  traceability: [VF1]\n"
        ),
    }
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    result = run_validator(root, "validate_contract_links.py")

    assert result.returncode == 0, result.stderr


def test_contract_eval_config_rejects_wrong_types(tmp_path):
    root = tmp_path / "repo"
    shutil.copytree(CI_DIR, root / "scripts" / "ci", ignore=shutil.ignore_patterns("tests", "__pycache__"))
    specs = root / "specs"
    contract = (CI_DIR.parents[1] / "specs" / "_contract.yaml").read_text(encoding="utf-8")
    files = {
        specs / "_contract.yaml": contract,
        specs / "README.md": "# Спецификации\n",
        specs / "AGENTS.md": "# Протокол\n",
        specs / "index" / "README.md": "# Индекс\n",
        specs / "index" / "meta.json": "{}\n",
        specs / "manifest.json": "{}\n",
        specs / "traceability.yaml": "version: 1\nrelations: []\n",
    }
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    assert run_validator(root, "validate_contract_links.py").returncode == 0
    (specs / "_contract.yaml").write_text(
        contract.replace("eval_weights:\n  header: 2", "eval_weights:\n  header: \"2\""),
        encoding="utf-8",
    )
    result = run_validator(root, "validate_contract_links.py")
    assert result.returncode == 1
    assert "eval_weights.header" in result.stderr


def test_contract_index_and_impact_budgets_are_known(tmp_path):
    root = tmp_path / "repo"
    shutil.copytree(CI_DIR, root / "scripts" / "ci", ignore=shutil.ignore_patterns("tests", "__pycache__"))
    specs = root / "specs"
    contract = (CI_DIR.parents[1] / "specs" / "_contract.yaml").read_text(encoding="utf-8")
    files = {
        specs / "_contract.yaml": contract,
        specs / "README.md": "# Спецификации\n",
        specs / "AGENTS.md": "# Протокол\n",
        specs / "index" / "README.md": "# Индекс\n",
        specs / "index" / "meta.json": "{}\n",
        specs / "manifest.json": "{}\n",
        specs / "traceability.yaml": "version: 1\nrelations: []\n",
    }
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    result = run_validator(root, "validate_contract_links.py")

    assert result.returncode == 0, result.stderr
    assert "eval_budgets.index" not in result.stderr
    assert "eval_budgets.impact" not in result.stderr
    assert "неизвестный бюджет" not in result.stderr


def test_add_contract_refs_migration(tmp_path):
    root = tmp_path / "repo"
    shutil.copytree(CI_DIR, root / "scripts" / "ci", ignore=shutil.ignore_patterns("tests", "__pycache__"))
    specs = root / "specs"
    (specs / "fun-req").mkdir(parents=True)
    (specs / "fun-req" / "README.md").write_text("# Функциональные требования\n", encoding="utf-8")
    (specs / "fun-req" / "REQ-FR-x.yaml").write_text("id: REQ-FR-x\n", encoding="utf-8")
    (specs / "fun-req" / "_contract.yaml").write_text("schema: 1\n", encoding="utf-8")

    assert run_validator(root, "add_contract_refs.py").returncode == 1
    assert run_validator(root, "add_contract_refs.py", "--write").returncode == 0
    assert "_contract.yaml" in (specs / "fun-req" / "README.md").read_text(encoding="utf-8")
    assert run_validator(root, "add_contract_refs.py").returncode == 0


def test_upgrade_specs_copies_support_files(tmp_path):
    target = tmp_path / "repo"
    (target / "specs" / "fun-req").mkdir(parents=True)
    script = CI_DIR / "upgrade_specs.py"
    first = subprocess.run(
        [sys.executable, str(script), "--target", str(target), "--write"],
        cwd=CI_DIR.parents[1], capture_output=True, text=True, encoding="utf-8",
    )
    assert first.returncode == 0, first.stderr
    assert (target / "specs" / "AGENTS.md").exists()
    assert (target / "scripts" / "ci" / "build_index.py").exists()
    second = subprocess.run(
        [sys.executable, str(script), "--target", str(target)],
        cwd=CI_DIR.parents[1], capture_output=True, text=True, encoding="utf-8",
    )
    assert second.returncode == 0, second.stderr


def test_markdown_scope_specs_ignores_root(tmp_path):
    root, _ = build_fixture(tmp_path)
    (root / "README.md").write_text("# Проект\n\n[bad](#нет-такого)\n", encoding="utf-8")

    assert run_validator(root, "validate_markdown.py").returncode == 1
    scoped = run_validator(root, "validate_markdown.py", "--scope", "specs")
    assert scoped.returncode == 0, scoped.stderr


def test_contract_path_root_catalog(tmp_path):
    root = tmp_path / "repo"
    shutil.copytree(CI_DIR, root / "scripts" / "ci", ignore=shutil.ignore_patterns("tests", "__pycache__"))
    contracts = root / "specs" / "contracts"
    files = {
        contracts / "_contract.yaml": "path_root: catalog\n",
        contracts / "INDEX.yaml": (
            "- id: contract-a\n"
            "  name: A\n"
            "  type: grpc\n"
            "  format: proto\n"
            "  version: 1.0.0\n"
            "  from: a\n"
            "  to: b\n"
            "  status: implemented\n"
            "  spec_path: grpc/a.proto\n"
            "  source_paths: []\n"
            "  traceability: [VF1]\n"
        ),
        contracts / "grpc" / "a.proto": 'syntax = "proto3";\n',
    }
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    result = run_validator(root, "validate_contracts.py")
    assert result.returncode == 0, result.stderr
    model = load_model(root)
    entries = {item["id"]: item for item in model.collect_contracts(root)}
    assert entries["contract-a"]["path"] == "specs/contracts/grpc/a.proto"


def test_references_report_dangling_id(tmp_path):
    root, _ = build_fixture(tmp_path)
    (root / "specs" / "glossary.md").write_text(
        "# Глоссарий\n\nСм. `REQ-FR-missing`.\n", encoding="utf-8"
    )

    result = run_validator(root, "validate_references.py")

    assert result.returncode == 1
    assert "REQ-FR-missing" in result.stderr


def build_contract_fixture(root: Path) -> tuple[Path, str]:
    """Минимальный корпус: корневой контракт шаблона и разрешённые ссылки."""
    shutil.copytree(CI_DIR, root / "scripts" / "ci", ignore=shutil.ignore_patterns("tests", "__pycache__"))
    specs = root / "specs"
    contract = (CI_DIR.parents[1] / "specs" / "_contract.yaml").read_text(encoding="utf-8")
    files = {
        specs / "_contract.yaml": contract,
        specs / "README.md": "# Спецификации\n",
        specs / "AGENTS.md": "# Протокол\n",
        specs / "index" / "README.md": "# Индекс\n",
        specs / "index" / "meta.json": "{}\n",
        specs / "manifest.json": "{}\n",
        specs / "traceability.yaml": "version: 1\nrelations: []\n",
    }
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return specs, contract


def test_impact_policy_rejects_unknown_edge(tmp_path):
    root = tmp_path / "repo"
    specs, contract = build_contract_fixture(root)
    assert "edge: derives" in contract
    (specs / "_contract.yaml").write_text(
        contract.replace("{direction: out, edge: derives}", "{direction: out, edge: depends-on}"),
        encoding="utf-8",
    )

    result = run_validator(root, "validate_contract_links.py")

    assert result.returncode == 1
    assert "contract.policy_unknown" in result.stderr
    assert "depends-on" in result.stderr


def test_impact_policy_rejects_unknown_type_and_direction(tmp_path):
    root = tmp_path / "repo"
    specs, contract = build_contract_fixture(root)
    (specs / "_contract.yaml").write_text(contract.replace("  UC:\n", "  USE-CASE:\n"), encoding="utf-8")
    unknown_type = run_validator(root, "validate_contract_links.py")

    (specs / "_contract.yaml").write_text(
        contract.replace("{direction: out, edge: derives}", "{direction: sideways, edge: derives}"),
        encoding="utf-8",
    )
    unknown_direction = run_validator(root, "validate_contract_links.py")

    assert unknown_type.returncode == 1
    assert "USE-CASE" in unknown_type.stderr
    assert unknown_direction.returncode == 1
    assert "direction" in unknown_direction.stderr
    assert "sideways" in unknown_direction.stderr


def test_impact_policy_is_optional(tmp_path):
    root = tmp_path / "repo"
    shutil.copytree(CI_DIR, root / "scripts" / "ci", ignore=shutil.ignore_patterns("tests", "__pycache__"))
    specs = root / "specs"
    files = {
        specs / "_contract.yaml": (
            "schema: 1\n"
            "type: ROOT\n"
            "dir: specs\n"
            "fragments:\n"
            "  strategy: markdown\n"
            "  units:\n"
            "    - kind: header\n"
            "links:\n"
            "  readme: README.md\n"
            "  protocol: AGENTS.md\n"
            "  index: index/README.md\n"
            "  generator: ../scripts/ci/build_index.py\n"
        ),
        specs / "README.md": "# Спецификации\n",
        specs / "AGENTS.md": "# Протокол\n",
        specs / "index" / "README.md": "# Индекс\n",
        specs / "index" / "meta.json": "{}\n",
        specs / "manifest.json": "{}\n",
        specs / "traceability.yaml": "version: 1\nrelations: []\n",
    }
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    result = run_validator(root, "validate_contract_links.py")

    assert result.returncode == 0, result.stderr
    assert "contract.policy_missing" in result.stderr


def test_impact_policy_constants_match_sources():
    sys.path.insert(0, str(CI_DIR))
    try:
        import build_index
        import validate_contract_links as links
        import validate_traceability
    finally:
        sys.path.pop(0)

    assert links.POLICY_TYPES == build_index.ARTIFACT_TYPES
    assert set(validate_traceability.RELATION_TYPES) <= links.POLICY_EDGE_TYPES


def test_contract_eval_intents_rejects_wrong_types(tmp_path):
    root = tmp_path / "repo"
    shutil.copytree(CI_DIR, root / "scripts" / "ci", ignore=shutil.ignore_patterns("tests", "__pycache__"))
    specs = root / "specs"
    contract = (CI_DIR.parents[1] / "specs" / "_contract.yaml").read_text(encoding="utf-8")
    files = {
        specs / "_contract.yaml": contract,
        specs / "README.md": "# Спецификации\n",
        specs / "AGENTS.md": "# Протокол\n",
        specs / "index" / "README.md": "# Индекс\n",
        specs / "index" / "meta.json": "{}\n",
        specs / "manifest.json": "{}\n",
        specs / "traceability.yaml": "version: 1\nrelations: []\n",
    }
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    assert run_validator(root, "validate_contract_links.py").returncode == 0
    (specs / "_contract.yaml").write_text(
        contract.replace("artifact_types: [VISION]", 'artifact_types: "VISION"').replace(
            "max_fragments: 2", "max_fragments: 3"
        ),
        encoding="utf-8",
    )
    result = run_validator(root, "validate_contract_links.py")
    assert result.returncode == 1
    assert "eval_intents[0].artifact_types" in result.stderr
    assert "eval_intents[0].max_fragments" in result.stderr
