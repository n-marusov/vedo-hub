"""Общие помощники для CI-валидаторов артефактов specs/."""

from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path

WORD_RE = re.compile(r"[\w-]{2,}", re.UNICODE)
INLINE_CODE = re.compile(r"`([^`]*)`")
LINK_TEXT = re.compile(r"!?\[([^\]]*)\]\([^)]*\)")
NON_WORD = re.compile(r"[^\w\s-]", re.UNICODE)
WHITESPACE = re.compile(r"\s+", re.UNICODE)


def tokens_of(text: str) -> int:
    """Оценка токенов: len/4 (без внешних токенизаторов)."""
    return max(1, len(text) // 4)


def citation_tokens(citation: dict) -> int:
    """Токены цитаты MCP в индексной мере (KI-012).

    `citations[].tokens` — бюджетная оценка модели (`len_utf8/4`), поэтому
    eval-метрика берёт `citations[].index_tokens` (индексная `chars/4`). У
    старых серверов поля нет — fallback на `tokens`. Строки `slice`/`contracts`
    несут индексный `tokens` и не имеют `index_tokens`.
    """
    value = citation.get("index_tokens")
    if value is None:
        value = citation.get("tokens")
    return int(value or 0)


def ranked_terms(text: str) -> list[str]:
    """Термы в порядке значимости: частота ↓, первое вхождение, алфавит."""
    counts: dict[str, int] = {}
    first: dict[str, int] = {}
    for index, word in enumerate(WORD_RE.findall(text)):
        term = word.lower()
        if term not in counts:
            counts[term] = 0
            first[term] = index
        counts[term] += 1
    return sorted(counts, key=lambda term: (-counts[term], first[term], term))


def tokenize(text: str, limit: int = 64) -> list[str]:
    """Уникальные термы в нижнем регистре с отбором по значимости.

    Ранжирование: частота, затем первое вхождение, затем алфавит. Алфавитная
    обрезка теряла идентификаторы крупных файлов (`controller`, `mdlClient`),
    поэтому при превышении лимита сохраняются частые и ранние термы.
    """
    return sorted(ranked_terms(text)[:limit])


TERMS_CAP = 2048


def term_dictionary(text: str, limit: int = TERMS_CAP) -> tuple[list[str], int, bool]:
    """Полный словарь фрагмента (KI-016): термы, distinct до обрезки, обрезан ли.

    В отличие от `tokenize`, лимит — защита от неограниченного роста индекса,
    а не ранжирование превью: редкий терм крупной секции остаётся в словаре.
    """
    ranked = ranked_terms(text)
    total = len(ranked)
    return sorted(ranked[:limit]), total, total > limit


def preview(text: str, limit: int = 200) -> str:
    """Однострочный анонс фрагмента для индекса (не источник истины)."""
    collapsed = WHITESPACE.sub(" ", text).strip()
    return collapsed[:limit]


def plain_cell(value: str) -> str:
    """Ячейка таблицы без Markdown-обёртки: ``[`KI-001`](#anchor)`` → ``KI-001``.

    Реестры ссылаются ID на собственный раздел (`known-issues.md`), поэтому
    парсеры сравнивают ID с шаблоном уже после снятия ссылки и inline-кода.
    """
    text = LINK_TEXT.sub(r"\1", value.strip())
    return INLINE_CODE.sub(r"\1", text).strip()


def slugify(text: str) -> str:
    """Якорь/ключ фрагмента: нижний регистр, пунктуация удалена, пробелы → '-'."""
    text = INLINE_CODE.sub(r"\1", text)
    text = LINK_TEXT.sub(r"\1", text)
    text = re.sub(r"[*~]", "", text)
    text = text.strip().lower()
    text = NON_WORD.sub("", text)
    return re.sub(r"\s", "-", text.strip())


class Report:
    """Собирает ошибки/предупреждения и печатает итог; код возврата — 1 при ошибках."""

    def __init__(self, title: str):
        self.title = title
        self.errors: list[str] = []
        self.warnings: list[str] = []
        self.checked = 0

    def error(self, path, message: str):
        self.errors.append(f"{path}: {message}")

    def warn(self, path, message: str):
        self.warnings.append(f"{path}: {message}")

    def require(self, condition, path, message: str):
        if not condition:
            self.error(path, message)

    def finish(self) -> int:
        if self.warnings:
            print(f"WARN {self.title}: предупреждений — {len(self.warnings)}", file=sys.stderr)
            for item in self.warnings:
                print(f"  - {item}", file=sys.stderr)
        if self.errors:
            print(f"FAIL {self.title}: ошибок — {len(self.errors)}", file=sys.stderr)
            for item in self.errors:
                print(f"  - {item}", file=sys.stderr)
            return 1
        print(f"OK {self.title}: проверено — {self.checked}")
        return 0


def fix_log(message: str, **fields):
    """Диагностика фикса: включается через DEBUG_FIX=1 или LOG_LEVEL=debug."""
    if os.environ.get("DEBUG_FIX") or os.environ.get("LOG_LEVEL", "").lower() == "debug":
        details = " ".join(f"{key}={value}" for key, value in fields.items())
        print(f"[FIX] {message}{' ' + details if details else ''}", file=sys.stderr)


def package_template_root() -> Path:
    """Скелет проекта в пакете: `template/` (в потребителе — сам проект)."""
    return Path(__file__).resolve().parents[2]


def package_root() -> Path:
    """Корень npm-пакета/репозитория (`package.json`, `.gitlab-ci.yml`)."""
    return Path(__file__).resolve().parents[3]


def default_root() -> Path:
    """Корень проекта-потребителя: скопированный `scripts/ci/` лежит в нём."""
    return package_template_root()


def resolve_root(value: str | None) -> Path:
    """Явный `--root` или корень проекта; вне корня — ERROR root.outside."""
    root = Path(value).resolve() if value else default_root()
    if not (root / "specs").is_dir():
        print(f"ERROR root.outside={root}: нет каталога specs/", file=sys.stderr)
        raise SystemExit(2)
    return root


def cli_root(argv: list[str] | None = None) -> Path:
    """Прочитать только `--root`, не мешая собственным аргументам валидатора."""
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--root", default=None)
    known, _ = parser.parse_known_args(argv)
    return resolve_root(known.root)


def rel(path: Path, root: Path) -> str:
    try:
        return path.relative_to(root).as_posix()
    except ValueError:
        return path.as_posix()


def resolve_inside(base: Path, value: str, root: Path) -> Path | None:
    """Путь относительно base; None, если он выходит за пределы корня проекта."""
    target = (base / value).resolve()
    try:
        target.relative_to(root.resolve())
    except ValueError:
        return None
    return target


def is_placeholder(value) -> bool:
    """Плейсхолдер шаблона: содержит <...>, ...> или *."""
    return isinstance(value, str) and any(ch in value for ch in "<>*")


def is_text(value) -> bool:
    return isinstance(value, str) and bool(value.strip())


def iter_files(root: Path, *patterns: str) -> list[Path]:
    found: set[Path] = set()
    for pattern in patterns:
        found.update(p for p in root.glob(pattern) if p.is_file())
    return sorted(found)


def require_keys(node: dict, keys: tuple[str, ...], path: str, report: Report, label: str):
    for key in keys:
        if key not in node:
            report.error(path, f"{label}: отсутствует поле {key!r}")


def require_text(value, path: str, report: Report, label: str):
    if not is_text(value):
        report.error(path, f"{label}: ожидается непустая строка")


def require_enum(value, allowed: set[str], path: str, report: Report, label: str):
    if value not in allowed:
        report.error(path, f"{label}: {value!r} не из {sorted(allowed)}")


def migration_map_ids(root: Path) -> set[str]:
    """ID-мост миграции SDD: легаси- и целевые ID из реестра миграции.

    Пока корпус переезжает по фазам (ADR → US/UC → REQ), артефакты ссылаются на
    идентификаторы будущих фаз. Реестр миграции — единственный разрешённый
    источник таких ID; после Task 31 мост отключается вместе с реестром.
    """
    path = root / "tools/sdd-migration/migration-map.yaml"
    if not path.exists():
        return set()
    text = path.read_text(encoding="utf-8")
    ids: set[str] = set()
    for key in ("legacy_ids", "target_ids"):
        for block in re.findall(rf"{key}:\s*\n((?:\s*-\s*[^\n]+\n)+)", text):
            ids.update(re.findall(r"-\s*([A-Za-z0-9][A-Za-z0-9._-]*)", block))
    return ids
