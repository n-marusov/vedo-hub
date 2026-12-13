#!/usr/bin/env python3
"""Добавить ссылку на контракт каталога в README каталогов specs/.

Adoption-помощник: `validate_markdown.py` требует, чтобы README каталога с
артефактами ссылался на `_contract.yaml`. Скрипт вставляет ссылку после H1,
не трогая остальной текст. По умолчанию — режим проверки (`--write` — правка).
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from _common import default_root, rel


def contract_link(directory: Path, specs: Path) -> str | None:
    current = directory
    while current == specs or specs in current.parents:
        contract = current / "_contract.yaml"
        if contract.exists():
            return Path(*[".."] * len(directory.relative_to(current).parts), "_contract.yaml").as_posix() if current != directory else "_contract.yaml"
        if current == specs:
            break
        current = current.parent
    return None


def catalog_dirs(root: Path) -> list[Path]:
    specs = root / "specs"
    result = []
    for directory in sorted(path for path in specs.rglob("*") if path.is_dir()):
        dir_rel = rel(directory, root)
        if dir_rel == "specs/index" or dir_rel.startswith("specs/index/"):
            continue
        entries = [path for path in directory.iterdir() if path.is_file()]
        artifacts = [path for path in entries if path.name != "README.md" and not path.name.startswith("_")]
        templates = [path for path in entries if path.name.startswith("_template")]
        if artifacts or templates:
            result.append(directory)
    return result


def insert_reference(readme: Path, link: str) -> bool:
    text = readme.read_text(encoding="utf-8")
    if "_contract.yaml" in text:
        return False
    lines = text.splitlines()
    index = next((number for number, line in enumerate(lines) if line.startswith("# ")), None)
    if index is None:
        return False
    lines[index + 1 : index + 1] = ["", f"> Контракт каталога: [`{link}`]({link})."]
    readme.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Ссылки README → _contract.yaml")
    parser.add_argument("--write", action="store_true", help="применить правки")
    args = parser.parse_args(argv)
    root = default_root()
    specs = root / "specs"
    missing = []
    changed = []
    for directory in catalog_dirs(root):
        readme = directory / "README.md"
        if not readme.exists():
            missing.append(f"{rel(directory, root)}/: нет README.md")
            continue
        if "_contract.yaml" in readme.read_text(encoding="utf-8"):
            continue
        link = contract_link(directory, specs)
        if link is None:
            missing.append(f"{rel(readme, root)}: не найден _contract.yaml")
            continue
        if args.write:
            if insert_reference(readme, link):
                changed.append(rel(readme, root))
        else:
            missing.append(rel(readme, root))
    if args.write:
        for path in changed:
            print(f"OK добавлена ссылка: {path}")
        if missing:
            for item in missing:
                print(f"FAIL {item}", file=sys.stderr)
            return 1
        print(f"OK ссылки на контракты: изменено — {len(changed)}")
        return 0
    if missing:
        for item in missing:
            print(f"FAIL {item}", file=sys.stderr)
        print("FAIL ссылки на контракты: запустите с --write", file=sys.stderr)
        return 1
    print("OK ссылки на контракты: все README актуальны")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
