#!/usr/bin/env python3
"""Гейт PEP 668: `pip install` в `.gitlab-ci.yml` — только в venv или с флагом.

Debian 13 (trixie) и Ubuntu 24.04 помечают системный Python файлом
`EXTERNALLY-MANAGED`, и pip отказывается ставить пакеты:
`error: externally-managed-environment`. Это уже валило всю матрицу
`build-mcp-zig` после перехода образа `rust:*` на trixie. Установка в
собственный venv или явный `--break-system-packages` (плюс `--target`,
`--prefix`, `--root`, при которых pip отключает проверку сам) удерживают CI
от повторения при следующей смене базового образа.

Проверка линейная по тексту: `.gitlab-ci.yml` использует `!reference`, который
`yaml.safe_load` без кастомного конструктора не разбирает, а grep-семантика
здесь и есть контракт («нет `pip install` без venv/флага»).
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

from _common import Report, default_root, package_root, resolve_inside

# `pip`, `pip3`, `.venv-ci/bin/pip`, `/usr/bin/pip3`, `python3 -m pip` (совпадёт
# по хвосту `pip install`). Левая граница отсекает `notpip`/`somepip`.
PIP_INSTALL = re.compile(
    r"(?<![\w/.-])(?P<exe>(?:[\w.~$-]+/)*pip3?)\s+install\b(?P<args>[^\n]*)"
)
# pip отключает проверку PEP 668 и для этих режимов (см. pip/_internal/commands/install.py).
SAFE_FLAGS = frozenset({"--break-system-packages", "--target", "--prefix", "--root"})
VENV_EXE = re.compile(r"/(?:bin|Scripts)/pip3?$")
COMMENT_TAIL = re.compile(r"(?:^|\s)#.*$")
DEFAULT_FILE = ".gitlab-ci.yml"


def strip_comment(line: str) -> str:
    """Отрезать shell-комментарий: `#` в начале слова, не внутри URL/аргумента."""
    return COMMENT_TAIL.sub("", line)


def is_venv_pip(exe: str) -> bool:
    cleaned = exe.rstrip("\"'")
    return VENV_EXE.search(cleaned) is not None


def safe_flags(args: str) -> set[str]:
    tokens = {token.strip("\"'") for token in args.split()}
    return {flag for flag in SAFE_FLAGS if flag in tokens}


def violations(text: str) -> list[tuple[int, str, str]]:
    """Установки в системный Python без venv и без флага: (строка, команда, почему)."""
    found: list[tuple[int, str, str]] = []
    for number, raw in enumerate(text.splitlines(), start=1):
        line = strip_comment(raw)
        for match in PIP_INSTALL.finditer(line):
            exe = match.group("exe")
            args = match.group("args").strip()
            if is_venv_pip(exe):
                continue
            if safe_flags(args):
                continue
            command = f"{exe} install {args}".strip()
            found.append(
                (
                    number,
                    command,
                    "установка в системный Python без venv и без --break-system-packages",
                )
            )
    return found


def pip_install_count(text: str) -> int:
    return sum(len(PIP_INSTALL.findall(strip_comment(raw))) for raw in text.splitlines())


def check_file(path: Path, label: str, report: Report) -> None:
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as exc:
        report.error(label, f"не читается: {exc}")
        return
    report.checked = pip_install_count(text)
    for number, command, reason in violations(text):
        report.error(f"{label}:{number}", f"{reason}: {command}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=None, help="корень репозитория шаблона (по умолчанию — пакет)")
    parser.add_argument(
        "--file", default=DEFAULT_FILE, help=f"CI-конфиг (по умолчанию {DEFAULT_FILE})"
    )
    args = parser.parse_args(argv)

    if args.root:
        root = Path(args.root).resolve()
    elif (package_root() / DEFAULT_FILE).is_file():
        root = package_root()
    else:
        root = default_root()
    target = resolve_inside(root, args.file, root)
    if target is None:
        print(f"ERROR ci.pip.outside={args.file}: файл вне корня {root}", file=sys.stderr)
        return 2

    report = Report("CI: pip install (PEP 668)")
    check_file(target, args.file, report)
    return report.finish()


if __name__ == "__main__":
    sys.exit(main())
