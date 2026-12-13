"""pre-commit хук Rust: форматирование и сборка всех целей.

Проверяет то, что иначе всплывает только в CI: `cargo fmt --check` и
`cargo check --workspace --all-targets` (тип-чек тестов и примеров).

В репозиториях-потребителях шаблона нет `crates/sdd-mcp/Cargo.toml` — хук
завершается успешно, ничего не запуская.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
MANIFEST = ROOT / "crates" / "sdd-mcp" / "Cargo.toml"

COMMANDS = (
    ("cargo", "fmt", "--all", "--", "--check"),
    ("cargo", "check", "--workspace", "--all-targets", "--locked"),
)


def log(message: str) -> None:
    """Диагностика фикса: включается через DEBUG_FIX=1 или LOG_LEVEL=debug."""
    if os.environ.get("DEBUG_FIX") or os.environ.get("LOG_LEVEL", "").lower() == "debug":
        print(f"[FIX] precommit.rust {message}", file=sys.stderr)


def main() -> int:
    if not MANIFEST.is_file():
        print("precommit.rust: пропуск — нет crates/sdd-mcp/Cargo.toml")
        return 0
    if shutil.which("cargo") is None:
        print(
            "precommit.rust: пропуск — cargo не найден в PATH; сборку проверит CI",
            file=sys.stderr,
        )
        return 0
    for command in COMMANDS:
        log(f"run={' '.join(command)}")
        result = subprocess.run(command, cwd=ROOT, check=False)
        if result.returncode != 0:
            print(f"[FIX] precommit.rust failed: {' '.join(command)}", file=sys.stderr)
            return result.returncode
    log("result=ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
