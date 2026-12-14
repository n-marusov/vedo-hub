"""BDD-named tests for the use-case converter."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import yaml

import convert_uc

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "uc"
VOCABULARY = yaml.safe_load(
    (Path(__file__).resolve().parents[1] / "vocabulary.yaml").read_text(
        encoding="utf-8"
    )
)


class SilentLogger:
    def __init__(self) -> None:
        self.errors = 0
        self.events: list[tuple[str, dict]] = []

    def _record(self, level: str, event: str, **fields) -> None:
        if level == "ERROR":
            self.errors += 1
        self.events.append((level, {"event": event, **fields}))

    def debug(self, event: str, **fields) -> None:
        self._record("DEBUG", event, **fields)

    def info(self, event: str, **fields) -> None:
        self._record("INFO", event, **fields)

    def warning(self, event: str, **fields) -> None:

        self.warn(event, **fields)

    def warn(self, event: str, **fields) -> None:
        self._record("WARN", event, **fields)

    def error(self, event: str, **fields) -> None:
        self._record("ERROR", event, **fields)

    def close(self) -> None:
        pass


def convert(tmp_path: Path) -> tuple[str, int, SilentLogger]:
    logger = SilentLogger()
    result = convert_uc.convert_file(
        FIXTURES / "UC-editor.classes.sample.md",
        tmp_path,
        VOCABULARY,
        {"UC-editor.classes.sample": "US-editor.classes.sample"},
        False,
        logger,
    )
    assert result is not None
    uc_id, steps = result
    return (tmp_path / f"{uc_id}.puml").read_text(encoding="utf-8"), steps, logger


def test_messages_match_main_flow_steps(tmp_path: Path) -> None:
    text, steps, _logger = convert(tmp_path)
    messages = [
        line
        for line in text.splitlines()
        if line.startswith("A -> S:") and "А" not in line
    ]
    assert steps == 4
    assert len(messages) == 4


def test_metadata_header_is_complete(tmp_path: Path) -> None:
    text, _steps, _logger = convert(tmp_path)
    for key in (
        "' Актор:",
        "' Приоритет:",
        "' Домен:",
        "' Поддомен:",
        "' Ключевая функция:",
        "' Канал:",
        "' Класс:",
        "' Источник:",
        "' Постусловия:",
        "' Краткий сценарий:",
        "' Ключевые факты:",
    ):
        assert key in text, key


def test_vision_function_is_prefixed(tmp_path: Path) -> None:
    text, _steps, _logger = convert(tmp_path)
    assert "' Ключевая функция: VF2.1" in text


def test_alternatives_are_emitted_in_alt_block(tmp_path: Path) -> None:
    text, _steps, _logger = convert(tmp_path)
    assert "alt Альтернатива" in text
    assert "А1:" in text and "А2:" in text
    assert text.count("end") >= 1


def test_diagram_declares_start_and_end(tmp_path: Path) -> None:
    text, _steps, _logger = convert(tmp_path)
    assert text.startswith("@startuml uc-sequence")
    assert text.rstrip().endswith("@enduml")


def test_two_segment_id_is_normalized() -> None:
    logger = SilentLogger()
    assert (
        convert_uc.normalize_id("UC-projects.fork", VOCABULARY, logger)
        == "UC-projects.lifecycle.fork"
    )


def test_missing_heading_is_an_error(tmp_path: Path) -> None:
    source = tmp_path / "UC-editor.classes.broken.md"
    source.write_text("Нет заголовка и потока.\n", encoding="utf-8")
    logger = SilentLogger()
    assert (
        convert_uc.convert_file(source, tmp_path / "out", VOCABULARY, {}, False, logger)
        is None
    )
    assert any(entry[1]["event"] == "uc.no_heading" for entry in logger.events)


def test_missing_main_flow_is_an_error(tmp_path: Path) -> None:
    source = tmp_path / "UC-editor.classes.empty.md"
    source.write_text(
        "### UC-editor.classes.empty: Пусто\n**Актор:** Пользователь\n",
        encoding="utf-8",
    )
    logger = SilentLogger()
    assert (
        convert_uc.convert_file(source, tmp_path / "out", VOCABULARY, {}, False, logger)
        is None
    )
    assert any(entry[1]["event"] == "uc.no_main_flow" for entry in logger.events)


def test_plantuml_syntax_when_tool_is_available(tmp_path: Path) -> None:
    text, _steps, _logger = convert(tmp_path)
    plantuml = shutil.which("plantuml")
    if not plantuml:
        return
    path = tmp_path / "diagram.puml"
    path.write_text(text, encoding="utf-8")
    result = subprocess.run(
        [plantuml, "-checkonly", str(path)], capture_output=True, text=True, check=False
    )
    assert result.returncode == 0, result.stderr
