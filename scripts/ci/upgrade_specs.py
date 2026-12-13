#!/usr/bin/env python3
"""Установка/обновление support-файлов шаблона в репозитории-потребителе.

Копирует только инфраструктуру: протокол выборки, корневой контракт, README
индекса, контракты существующих каталогов, валидаторы и pre-commit-конфиг.
Артефакты потребителя (`vision.md`, требования, ADR и т. п.) не трогаются.

Обновление опирается на lock-файл `.sdd-template.lock.json` (sha256 каждого
развёрнутого файла, кладёт его `postinstall`): файл заменяется, только если
потребитель его не менял. Правки и удаления потребителя сохраняются; `--force`
перезаписывает всё. По умолчанию — проверка (`--write`).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

from _common import default_root, fix_log

LOCK_FILE = ".sdd-template.lock.json"
LOCK_VERSION = 1
SUPPORT = (
    "specs/AGENTS.md",
    "specs/_contract.yaml",
    "specs/index/README.md",
    ".pre-commit-config.yaml",
)
CATALOGS = (
    "adr", "business-rules", "c4", "contracts", "domain",
    "fun-req", "nonfun-req", "qa", "use-cases", "user-stories",
)
SCRIPT_SKIP = {"create_release.py"}


def digest(path: Path) -> str:
    """sha256 нормализованного содержимого: CRLF-дерево и LF-эталон совпадают."""
    data = path.read_bytes()
    if b"\r" in data:
        data = data.replace(b"\r\n", b"\n").replace(b"\r", b"\n")
    return hashlib.sha256(data).hexdigest()


def read_lock(root: Path) -> dict[str, str]:
    try:
        document = json.loads((root / LOCK_FILE).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(document, dict):
        return {}
    # Записи читаются при любой версии схемы: иначе старый установщик в
    # цепочке стирает происхождение проекта и обновления перестают применяться.
    files = document.get("files")
    if not isinstance(files, dict):
        return {}
    return {key: value for key, value in files.items() if isinstance(value, str)}


def write_lock(root: Path, files: dict[str, str]) -> None:
    payload = {"version": LOCK_VERSION, "files": dict(sorted(files.items()))}
    (root / LOCK_FILE).write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
    )


def plan(source: Path, target: Path) -> list[tuple[Path, Path]]:
    planned: list[tuple[Path, Path]] = []
    for rel_path in SUPPORT:
        planned.append((source / rel_path, target / rel_path))
    for catalog in CATALOGS:
        contract = f"specs/{catalog}/_contract.yaml"
        if (target / "specs" / catalog).exists() and (source / contract).exists():
            planned.append((source / contract, target / contract))
    for script in sorted((source / "scripts/ci").glob("*.py")):
        if script.name.startswith("test_") or script.name in SCRIPT_SKIP:
            continue
        planned.append((script, target / "scripts/ci" / script.name))
    planned.append((source / "scripts/ci/requirements.txt", target / "scripts/ci/requirements.txt"))
    for schema in sorted((source / "scripts/ci/schemas").glob("*")):
        planned.append((schema, target / "scripts/ci/schemas" / schema.name))
    for reference in sorted((source / ".ai-factory/references").glob("*")):
        planned.append((reference, target / ".ai-factory/references" / reference.name))
    return planned


def apply(
    pairs: list[tuple[Path, Path]], target: Path, lock: dict[str, str], force: bool, write: bool
) -> tuple[list[str], list[str], list[str], list[str], list[str], list[str], dict[str, str]]:
    created: list[str] = []
    updated: list[str] = []
    kept_modified: list[str] = []
    kept_deleted: list[str] = []
    unchanged: list[str] = []
    adopted: list[str] = []
    # Записи о файлах вне support-набора (артефакты из `postinstall`) обязаны
    # пережить обновление: иначе следующая установка сочтёт их правками.
    next_lock: dict[str, str] = dict(lock)
    for src, dst in pairs:
        if not src.exists():
            print(f"WARN источник не найден: {src}", file=sys.stderr)
            continue
        rel = dst.relative_to(target).as_posix()
        source_hash = digest(src)
        locked = lock.get(rel)
        if dst.exists():
            if force:
                updated.append(rel)
                next_lock[rel] = source_hash
                if write:
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    dst.write_bytes(src.read_bytes())
                continue
            if locked is None:
                # Происхождение неизвестно: файл, совпавший с шаблоном,
                # усыновляем — иначе он не обновится ни одним выпуском.
                if digest(dst) == source_hash:
                    adopted.append(rel)
                    next_lock[rel] = source_hash
                else:
                    unchanged.append(rel)
                continue
            if digest(dst) != locked:
                kept_modified.append(rel)
                next_lock[rel] = locked
                continue
            if source_hash == locked:
                unchanged.append(rel)
                next_lock[rel] = locked
                continue
            updated.append(rel)
            next_lock[rel] = source_hash
            if write:
                dst.write_bytes(src.read_bytes())
            continue
        if locked is not None:
            kept_deleted.append(rel)
            next_lock[rel] = locked
            continue
        created.append(rel)
        next_lock[rel] = source_hash
        if write:
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(src.read_bytes())
    return created, updated, kept_modified, kept_deleted, unchanged, adopted, next_lock


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Установка/обновление support-файлов sdd-template")
    parser.add_argument("--target", default=".", help="корень репозитория-потребителя")
    parser.add_argument("--write", action="store_true", help="выполнить копирование")
    parser.add_argument(
        "--force",
        action="store_true",
        help="перезаписать существующие файлы, включая правки потребителя",
    )
    args = parser.parse_args(argv)
    source = default_root()
    target = Path(args.target).resolve()
    if not (target / "specs").exists():
        print(f"FAIL target: нет каталога specs/ — {target}", file=sys.stderr)
        return 1

    lock = read_lock(target)
    fix_log("upgrade_specs: старт", target=target, lock_entries=len(lock), force=args.force, write=args.write)
    created, updated, kept_modified, kept_deleted, unchanged, adopted, next_lock = apply(
        plan(source, target), target, lock, args.force, args.write
    )
    if args.write:
        write_lock(target, next_lock)
        for rel in created:
            print(f"OK создан: {rel}")
        for rel in updated:
            print(f"OK обновлён: {rel}")
        for rel in kept_modified:
            print(f"WARN правка сохранена: {rel}")
        for rel in kept_deleted:
            print(f"WARN удаление сохранено: {rel}")
        for rel in adopted:
            print(f"OK усыновлён: {rel}")
        fix_log(
            "upgrade_specs: итог",
            created=len(created),
            updated=len(updated),
            kept_modified=len(kept_modified),
            kept_deleted=len(kept_deleted),
        )
        print(
            f"OK support-файлы: создано — {len(created)}, обновлено — {len(updated)}, "
            f"правки сохранены — {len(kept_modified)}, удаления сохранены — {len(kept_deleted)}, "
            f"усыновлено — {len(adopted)}; "
            "дальше: build_manifest.py, build_index.py"
        )
        return 0
    if created or updated:
        for rel in created:
            print(f"FAIL отсутствует: {rel}", file=sys.stderr)
        for rel in updated:
            print(f"FAIL устарел: {rel}", file=sys.stderr)
        print(
            f"FAIL support-файлы: требуют записи — {len(created) + len(updated)} "
            f"(создать — {len(created)}, обновить — {len(updated)}); запустите с --write",
            file=sys.stderr,
        )
        return 1
    print(
        f"OK support-файлы: всё на месте (без изменений — {len(unchanged)}, "
        f"правки сохранены — {len(kept_modified)}, удаления сохранены — {len(kept_deleted)}, "
        f"усыновлено — {len(adopted)})"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
