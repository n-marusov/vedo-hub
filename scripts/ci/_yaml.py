"""PyYAML с диагностикой установки.

Все валидаторы и генераторы индекса читают YAML-реестры. Системный Python
без зависимостей падал трейсбеком `ModuleNotFoundError: No module named 'yaml'`,
из которого не видно, что делать: сообщение обязано называть файл зависимостей
и интерпретатор, из которого запущен скрипт.
"""

from __future__ import annotations

import sys
from pathlib import Path

try:
    import yaml
except ModuleNotFoundError as error:  # pragma: no cover - зависит от окружения
    requirements = Path(__file__).resolve().parent / "requirements.txt"
    raise SystemExit(
        f"ERROR python.dependency: PyYAML не установлен ({error}).\n"
        f"Интерпретатор: {sys.executable}\n"
        f"Установите зависимости: {sys.executable} -m pip install -r {requirements}"
    ) from error

__all__ = ["yaml"]
