"""Паритет Rust↔Python: индекс, манифест, вердикты валидаторов и границы Python."""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[3]
PACKAGE = REPO.parent
CI_DIR = REPO / "scripts" / "ci"
sys.path.insert(0, str(CI_DIR))

import build_index  # noqa: E402
import spec_model  # noqa: E402

VALIDATORS = (
    "validate_markdown",
    "validate_yaml",
    "validate_contracts",
    "validate_contract_links",
    "validate_traceability",
    "validate_references",
    "validate_status",
    "validate_gherkin",
    "validate_json",
    "validate_dmn",
    "validate_dbml",
)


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


def copy_corpus(target: Path) -> Path:
    target.mkdir(parents=True)
    shutil.copytree(
        REPO / "specs",
        target / "specs",
        ignore=shutil.ignore_patterns("index", "manifest.json"),
    )
    shutil.copytree(
        CI_DIR,
        target / "scripts" / "ci",
        ignore=shutil.ignore_patterns("tests", "__pycache__", ".pytest_cache"),
    )
    (target / "README.md").write_text("# Корпус\n", encoding="utf-8")
    (target / "AGENTS.md").write_text("# Протокол\n", encoding="utf-8")
    return target


def render_manifest(manifest: dict) -> str:
    return json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"


def snapshot(root: Path) -> dict[str, str]:
    specs = root / "specs"
    files: dict[str, str] = {}
    for path in sorted(specs.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(specs).as_posix()
        if rel.startswith("index/") or rel == "manifest.json":
            files[rel] = hashlib.sha256(path.read_bytes()).hexdigest()
    return files


def build_python(root: Path) -> None:
    files = build_index.build(root)
    assert build_index.write(root, files) == 0
    manifest = render_manifest(spec_model.build_manifest(root))
    (root / "specs" / "manifest.json").write_text(manifest, encoding="utf-8", newline="\n")


def build_rust(root: Path) -> None:
    result = subprocess.run(
        [str(binary()), "--root", str(root), "--reindex", "--write-manifest"],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert result.returncode == 0, result.stderr


def python_validators_ok(root: Path) -> bool:
    ok = True
    for name in VALIDATORS:
        result = subprocess.run(
            [sys.executable, str(CI_DIR / f"{name}.py"), "--root", str(root)],
            capture_output=True,
            text=True,
            encoding="utf-8",
        )
        ok = ok and result.returncode == 0
    return ok


def test_rust_index_and_manifest_match_python(tmp_path: Path) -> None:
    python_root = copy_corpus(tmp_path / "python")
    rust_root = copy_corpus(tmp_path / "rust")
    build_python(python_root)
    build_rust(rust_root)

    expected = snapshot(python_root)
    actual = snapshot(rust_root)
    missing = sorted(set(expected) - set(actual))
    extra = sorted(set(actual) - set(expected))
    drift = sorted(name for name in set(expected) & set(actual) if expected[name] != actual[name])
    print(
        f"INFO parity.index files={len(expected)} "
        f"index_sha={hashlib.sha256(str(expected).encode()).hexdigest()[:8]} "
        f"manifest_sha={expected.get('manifest.json', '')[:8]}"
    )
    assert not missing, f"Rust не создал: {missing}"
    assert not extra, f"Rust создал лишнее: {extra}"
    assert not drift, f"расхождение sha256: {drift}"


def test_rust_validator_verdict_matches_python(tmp_path: Path) -> None:
    python_root = copy_corpus(tmp_path / "python")
    rust_root = copy_corpus(tmp_path / "rust")
    build_python(python_root)
    build_rust(rust_root)

    expected = python_validators_ok(python_root)

    from mcp_client import McpClient

    client = McpClient(binary(), rust_root)
    try:
        result = client.structured("specs_validate", {})
    finally:
        client.close()

    assert "ok" in result, result
    assert bool(result["ok"]) == expected
    assert result.get("engine") == "rust", result


def test_python_runner_is_legacy_only() -> None:
    source_root = REPO / "crates" / "sdd-mcp" / "src"
    offenders: list[str] = []
    for path in sorted(source_root.rglob("*.rs")):
        lines = path.read_text(encoding="utf-8").splitlines()
        for index, line in enumerate(lines):
            if "python_runner()" not in line:
                continue
            window = "\n".join(lines[max(0, index - 2) : index + 1])
            if "python_validators" not in window:
                offenders.append(f"{path.relative_to(REPO).as_posix()}:{index + 1}: {line.strip()}")
    assert not offenders, (
        "python_runner() разрешён только в legacy-ветке python_validators:\n" + "\n".join(offenders)
    )


def test_artifact_types_match_python() -> None:
    """Список типов-артефактов не дублируется: генератор и загрузчик берут его из index."""
    source = (PACKAGE / "crates" / "sdd-mcp" / "src" / "index" / "mod.rs").read_text(
        encoding="utf-8"
    )
    match = re.search(r"pub const ARTIFACT_TYPES: &\[&str\] = &\[(.*?)\];", source, re.S)
    assert match, "ARTIFACT_TYPES не найден в crates/sdd-mcp/src/index/mod.rs"
    rust = set(re.findall(r'"([A-Z0-9]+)"', match.group(1)))
    assert rust == set(build_index.ARTIFACT_TYPES), (sorted(rust), sorted(build_index.ARTIFACT_TYPES))
