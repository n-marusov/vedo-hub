"""Загрузка YAML с обнаружением дубликатов ключей.

Импортируется только валидаторами, которым нужны YAML-реестры, поэтому
остальные проверки не требуют PyYAML.
"""

from __future__ import annotations

from pathlib import Path

from _yaml import yaml

from _common import Report, rel


class DuplicateKeyError(yaml.YAMLError):
    """YAML содержит повторяющийся ключ в одном mapping."""


class UniqueKeyLoader(yaml.SafeLoader):
    """SafeLoader, который падает на повторяющихся ключах."""


def _construct_mapping(loader: UniqueKeyLoader, node, deep: bool = False):
    loader.flatten_mapping(node)
    mapping = {}
    for key_node, value_node in node.value:
        key = loader.construct_object(key_node, deep=deep)
        try:
            duplicate = key in mapping
        except TypeError:
            duplicate = False
        if duplicate:
            line = key_node.start_mark.line + 1
            raise DuplicateKeyError(f"повторяющийся ключ {key!r} (строка {line})")
        mapping[key] = loader.construct_object(value_node, deep=deep)
    return mapping


UniqueKeyLoader.add_constructor(
    yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, _construct_mapping
)


def load_yaml(path: Path, root: Path, report: Report):
    """Загружает все YAML-документы файла; None при ошибке разбора."""
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        report.error(rel(path, root), f"не UTF-8: {exc}")
        return None
    if not text.strip():
        report.error(rel(path, root), "пустой YAML-документ")
        return None
    try:
        return list(yaml.load_all(text, Loader=UniqueKeyLoader))
    except yaml.YAMLError as exc:
        report.error(rel(path, root), f"YAML: {exc}".replace("\n", " "))
        return None
