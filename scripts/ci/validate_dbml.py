#!/usr/bin/env python3
"""Валидация моделей хранения DBML через PyDBML."""

from __future__ import annotations

import sys

from _common import Report, cli_root, iter_files, rel

try:
    from pydbml import PyDBML
except ImportError as exc:  # pragma: no cover - защита от неполной установки
    print(f"FAIL dbml: не установлен pydbml ({exc})", file=sys.stderr)
    sys.exit(2)


def main() -> int:
    root = cli_root()
    report = Report("dbml-модели")

    for path in iter_files(root, "specs/**/*.dbml"):
        file_rel = rel(path, root)
        report.checked += 1
        try:
            database = PyDBML(path.read_text(encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001 - парсер сообщает о разных классах ошибок
            message = str(exc).replace("\n", " ")
            report.error(file_rel, f"DBML: {message}")
            continue
        if not database.tables:
            report.error(file_rel, "нет ни одной таблицы")

    return report.finish()


if __name__ == "__main__":
    sys.exit(main())
