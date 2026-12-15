#!/usr/bin/env python3
"""Генерация и проверка specs/manifest.json — машинного индекса корпуса.

Манифест фиксирует артефакты, контракты и зарегистрированные идентификаторы
(KI, TBD, vision, доменные события) вместе с путями и sha256. Используется
навигацией, CI-гейтом дрейфа и внешними потребителями корпуса (LLM Wiki,
бенчмарк): идентификатор, которого нет в манифесте, не существует.
"""

from __future__ import annotations

import difflib
import json
import sys

from _common import default_root, fix_log, rel
from spec_model import build_manifest

MANIFEST_REL = "manifest.json"


def render(manifest: dict) -> str:
    return json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"


def main(argv: list[str]) -> int:
    root = default_root()
    check = "--check" in argv
    manifest = build_manifest(root)
    text = render(manifest)
    target = root / "specs" / MANIFEST_REL
    manifest_rel = rel(target, root)
    fix_log(
        "build_manifest: start", check=check, artifacts=manifest["counts"]["artifacts"]
    )

    if check:
        if not target.exists():
            print(
                f"FAIL манифест: {manifest_rel} не найден (запустите build_manifest.py)",
                file=sys.stderr,
            )
            return 1
        current = target.read_text(encoding="utf-8")
        if current == text:
            print(
                f"OK манифест: артефактов — {manifest['counts']['artifacts']}, "
                f"контрактов — {manifest['counts']['contracts']}, "
                f"регистраций — {manifest['counts']['registrations']}"
            )
            return 0
        diff = list(
            difflib.unified_diff(
                current.splitlines(),
                text.splitlines(),
                fromfile=manifest_rel,
                tofile="generated",
                lineterm="",
            )
        )
        print(
            "FAIL манифест: файл устарел — перегенерируйте build_manifest.py",
            file=sys.stderr,
        )
        for line in diff[:40]:
            print(f"  {line}", file=sys.stderr)
        return 1

    target.write_text(text, encoding="utf-8", newline="\n")
    print(
        f"OK манифест записан: артефактов — {manifest['counts']['artifacts']}, "
        f"контрактов — {manifest['counts']['contracts']}, "
        f"регистраций — {manifest['counts']['registrations']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
