"""Регрессионные тесты validate_traceability.py на синтетических фикстурах.

Фиксируют два свойства валидатора: объявления собираются до проверки ссылок
(порядок обхода каталогов не важен), а теги Gherkin — ссылки, не объявления.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

CI_DIR = Path(__file__).resolve().parents[1]

VISION = "# Видение\n\n- VF1: вход в систему\n"

FUN_REQ = """id: REQ-FR-login
title: Вход в систему
goals:
  - VF1
"""

NONFUN_REQ_FORWARD_REF = """id: REQ-NFR-latency
title: Задержка ответа
businessRules:
  - BR-integrity.no-inbound-ports
"""

BR_ACTION = """id: BR-action.notify
title: Уведомление о входе
related:
  - BR-integrity.no-inbound-ports
"""

BR_INTEGRITY = """id: BR-integrity.no-inbound-ports
title: Запрет входящих портов
"""

US_FEATURE = """# language: ru

@US-local.tray.start-vnc @UC-local.tray.start-vnc @P0
Функция: US-local.tray.start-vnc Запуск VNC вручную

  Сценарий: Запуск по запросу пользователя
    Дано приложение запущено
    Когда пользователь выбирает «VNC»
    Тогда сервер VNC принимает соединения
"""

TC_FEATURE = """# language: ru

@TC-local.tray.start-vnc-manually @US-local.tray.start-vnc @REQ-NFR-latency @P0
Функция: TC-local.tray.start-vnc-manually Запуск VNC вручную

  Сценарий: Запуск по запросу пользователя
    Дано приложение запущено
    Когда пользователь выбирает «VNC»
    Тогда сервер VNC принимает соединения
"""

TRACEABILITY = "relations: []\n"


def build_fixture(root: Path) -> Path:
    """Копирует валидаторы в корень фикстуры и создаёт минимальный specs/."""
    shutil.copytree(
        CI_DIR,
        root / "scripts" / "ci",
        ignore=shutil.ignore_patterns("tests", "__pycache__"),
    )
    specs = root / "specs"
    files = {
        specs / "vision.md": VISION,
        specs / "fun-req" / "REQ-FR-login.yaml": FUN_REQ,
        specs / "nonfun-req" / "REQ-NFR-latency.yaml": NONFUN_REQ_FORWARD_REF,
        specs / "business-rules" / "BR-action.notify.yaml": BR_ACTION,
        specs / "business-rules" / "BR-integrity.no-inbound-ports.yaml": BR_INTEGRITY,
        specs / "user-stories" / "US-local.tray.start-vnc.feature": US_FEATURE,
        specs / "use-cases" / "UC-local.tray.start-vnc.puml": "@startuml\n@enduml\n",
        specs / "qa" / "TC-local.tray.start-vnc-manually.feature": TC_FEATURE,
        specs / "traceability.yaml": TRACEABILITY,
    }
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return root


def run_validator(root: Path) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, str(root / "scripts" / "ci" / "validate_traceability.py")],
        cwd=root,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


def test_forward_references_and_feature_tags_pass(tmp_path):
    root = build_fixture(tmp_path)

    result = run_validator(root)

    assert result.returncode == 0, result.stderr
    assert "OK трассируемость" in result.stdout


def test_dangling_reference_is_reported(tmp_path):
    root = build_fixture(tmp_path)
    path = root / "specs" / "business-rules" / "BR-action.notify.yaml"
    path.write_text(BR_ACTION + "  - BR-missing.rule\n", encoding="utf-8")

    result = run_validator(root)

    assert result.returncode == 1
    assert "BR-missing.rule" in result.stderr


def test_duplicate_declaration_is_reported(tmp_path):
    root = build_fixture(tmp_path)
    (root / "specs" / "business-rules" / "BR-duplicate.extra.yaml").write_text(
        "id: BR-action.notify\n", encoding="utf-8"
    )

    result = run_validator(root)

    assert result.returncode == 1
    assert "уже объявлен" in result.stderr


def test_dangling_feature_tag_is_reported(tmp_path):
    root = build_fixture(tmp_path)
    path = root / "specs" / "qa" / "TC-local.tray.start-vnc-manually.feature"
    path.write_text(TC_FEATURE.replace("@REQ-NFR-latency", "@REQ-NFR-missing"), encoding="utf-8")

    result = run_validator(root)

    assert result.returncode == 1
    assert "REQ-NFR-missing" in result.stderr
