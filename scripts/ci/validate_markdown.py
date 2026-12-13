#!/usr/bin/env python3
"""Валидация Markdown-артефактов: структура заголовков, ссылки, контракты каталогов."""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from urllib.parse import unquote

from _common import Report, cli_root, iter_files, rel, slugify

HEADING = re.compile(r"^(#{1,6})\s+\S")
LINK = re.compile(r"\[[^\]]*\]\(([^()\s]+)(?:\s+\"[^\"]*\")?\)")
FENCE = re.compile(r"^\s*(```|~~~)")
URL_SCHEME = re.compile(r"^(?:[a-z][a-z0-9+.-]*:)")


def is_external(target: str) -> bool:
    return bool(URL_SCHEME.match(target))


def check_headings(path: Path, text: str, file_rel: str, report: Report) -> None:
    levels: list[tuple[int, int]] = []
    in_fence = False
    for number, line in enumerate(text.splitlines(), start=1):
        if FENCE.match(line):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        match = HEADING.match(line)
        if match:
            levels.append((len(match.group(1)), number))
    h1 = [line for level, line in levels if level == 1]
    if not h1:
        report.error(file_rel, "нет заголовка H1")
    elif len(h1) > 1:
        report.error(file_rel, f"несколько заголовков H1 (строки {h1})")
    previous = 0
    for level, line in levels:
        if previous and level > previous + 1:
            report.error(file_rel, f"пропуск уровня заголовка: H{previous} -> H{level} (строка {line})")
        previous = level


HTML_ANCHOR = re.compile(r"<a\s+(?:name|id)=\"([^\"]+)\"", re.I)


def collect_slugs(text: str) -> set[str]:
    slugs: set[str] = set()
    counts: dict[str, int] = {}
    in_fence = False
    for line in text.splitlines():
        if FENCE.match(line):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        match = HEADING.match(line)
        if match:
            base = slugify(line[len(match.group(1)):].strip())
            if base:
                index = counts.get(base, 0)
                slugs.add(base if index == 0 else f"{base}-{index}")
                counts[base] = index + 1
        slugs.update(HTML_ANCHOR.findall(line))
    return slugs


def target_slugs(target: Path, cache: dict[Path, set[str]]) -> set[str]:
    if target not in cache:
        try:
            cache[target] = collect_slugs(target.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError):
            cache[target] = set()
    return cache[target]


def check_links(
    path: Path, text: str, file_rel: str, report: Report, cache: dict[Path, set[str]]
) -> None:
    in_fence = False
    for line in text.splitlines():
        if FENCE.match(line):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        for target in LINK.findall(line):
            if is_external(target) or any(ch in target for ch in "<>*{}"):
                continue
            file_part, _, fragment = target.partition("#")
            plain = unquote(file_part)
            target_path = path.parent / plain if plain else path
            if not target_path.exists():
                report.error(file_rel, f"битая ссылка: {target}")
                continue
            if fragment and target_path.suffix == ".md":
                anchor = unquote(fragment)
                if anchor not in target_slugs(target_path, cache):
                    report.error(file_rel, f"битый якорь: {target}")


def check_catalogs(root: Path, report: Report) -> None:
    specs = root / "specs"
    for directory in sorted(p for p in specs.rglob("*") if p.is_dir()):
        dir_rel = rel(directory, root)
        if dir_rel == "specs/index" or dir_rel.startswith("specs/index/"):
            continue
        entries = [p for p in directory.iterdir() if p.is_file()]
        artifacts = [p for p in entries if p.name != "README.md" and not p.name.startswith("_")]
        templates = [p for p in entries if p.name.startswith("_template")]
        if not artifacts and not templates:
            continue
        readme = directory / "README.md"
        if not readme.exists():
            report.error(dir_rel + "/", "каталог с артефактами без README.md")
            continue
        text = readme.read_text(encoding="utf-8")
        for template in templates:
            if template.name not in text:
                report.error(rel(readme, root), f"README не ссылается на шаблон {template.name}")
        if artifacts and "_contract.yaml" not in text:
            report.error(rel(readme, root), "README не ссылается на контракт каталога _contract.yaml")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Валидация Markdown-артефактов")
    parser.add_argument(
        "--root",
        default=None,
        help="корень проекта-потребителя (по умолчанию — корень пакета)",
    )
    parser.add_argument(
        "--scope",
        choices=("repo", "specs"),
        default="repo",
        help="repo — корневые README/AGENTS + specs; specs — только specs (adoption-режим)",
    )
    args = parser.parse_args(argv)
    root = cli_root(argv)
    report = Report("markdown-артефакты")

    patterns = ("specs/**/*.md",) if args.scope == "specs" else ("README.md", "AGENTS.md", "specs/**/*.md")
    files = iter_files(root, *patterns)
    slug_cache: dict[Path, set[str]] = {}
    for path in files:
        file_rel = rel(path, root)
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError as exc:
            report.error(file_rel, f"не UTF-8: {exc}")
            continue
        if text.startswith("\ufeff"):
            report.error(file_rel, "BOM в начале файла")
        report.checked += 1
        check_headings(path, text, file_rel, report)
        check_links(path, text, file_rel, report, slug_cache)

    check_catalogs(root, report)
    return report.finish()


if __name__ == "__main__":
    sys.exit(main())
