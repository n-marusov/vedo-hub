"""BDD-named tests for the user-story converter."""

from __future__ import annotations

from pathlib import Path

import yaml
from gherkin.parser import Parser

import convert_us

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "us"
VOCABULARY = yaml.safe_load(
    (Path(__file__).resolve().parents[1] / "vocabulary.yaml").read_text(
        encoding="utf-8"
    )
)

KEYS = (
    "# Роль:",
    "# Ценность:",
    "# Приоритет:",
    "# Канал:",
    "# Ключевая функция:",
    "# Анализ-UC:",
    "# Класс:",
    "# События:",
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


def convert(tmp_path: Path, name: str) -> tuple[str, SilentLogger]:
    logger = SilentLogger()
    convert_us.convert_file(FIXTURES / name, tmp_path, VOCABULARY, False, logger)
    return (tmp_path / "US-editor.classes.sample.feature").read_text(
        encoding="utf-8"
    ), logger


def test_output_declares_russian_language(tmp_path: Path) -> None:
    text, _logger = convert(tmp_path, "US-editor.classes.sample.md")
    assert text.splitlines()[0] == "# language: ru"


def test_all_eight_metadata_keys_are_present(tmp_path: Path) -> None:
    text, _logger = convert(tmp_path, "US-editor.classes.sample.md")
    for key in KEYS:
        assert key in text, key


def test_output_parses_with_gherkin_official(tmp_path: Path) -> None:
    text, _logger = convert(tmp_path, "US-editor.classes.sample.md")
    document = Parser().parse(text)
    assert document["feature"]["name"].startswith("US-editor.classes.sample")


def test_keywords_are_translated(tmp_path: Path) -> None:
    text, _logger = convert(tmp_path, "US-editor.classes.sample.md")
    assert "Функция:" in text
    assert "Сценарий:" in text
    assert "Дано " in text
    assert "Когда " in text
    assert "Тогда " in text
    assert "Feature:" not in text


def test_negative_scenario_is_preserved(tmp_path: Path) -> None:
    text, _logger = convert(tmp_path, "US-editor.classes.sample.md")
    document = Parser().parse(text)
    names = [
        child.get("scenario", {}).get("name")
        for child in document["feature"]["children"]
    ]
    names = [name for name in names if name]
    assert "Создание класса" in names
    assert "Отклонение цикла" in names


def test_tags_follow_the_contract(tmp_path: Path) -> None:
    text, _logger = convert(tmp_path, "US-editor.classes.sample.md")
    tag_line = next(line for line in text.splitlines() if line.startswith("@"))
    assert "@US-editor.classes.sample" in tag_line
    assert "@UC-editor.classes.manage-class-lifecycle" in tag_line
    assert "@P0" in tag_line
    assert "@editor" in tag_line
    assert "@classes" in tag_line


def test_missing_uc_uses_the_fallback_and_warns(tmp_path: Path) -> None:
    logger = SilentLogger()
    convert_us.convert_file(
        FIXTURES / "US-a11y.search.sample.md", tmp_path, VOCABULARY, False, logger
    )
    text = (tmp_path / "US-a11y.search.sample.feature").read_text(encoding="utf-8")
    assert "# Анализ-UC: UC-browse.search.search-ontology-elements" in text
    assert any(entry[1]["event"] == "us.uc_fallback" for entry in logger.events)


def test_missing_priority_warns_and_defaults(tmp_path: Path) -> None:
    logger = SilentLogger()
    convert_us.convert_file(
        FIXTURES / "US-a11y.search.sample.md", tmp_path, VOCABULARY, False, logger
    )
    text = (tmp_path / "US-a11y.search.sample.feature").read_text(encoding="utf-8")
    assert "# Приоритет: P2" in text
    assert any(entry[1]["event"] == "us.missing_priority" for entry in logger.events)


def test_two_segment_id_is_normalized() -> None:
    logger = SilentLogger()
    assert (
        convert_us.normalize_id("US-projects.fork", VOCABULARY, logger)
        == "US-projects.lifecycle.fork"
    )
    assert (
        convert_us.normalize_id("US-auth.keycloak-login", VOCABULARY, logger)
        == "US-auth.login.keycloak-login"
    )


def test_missing_gherkin_block_is_an_error(tmp_path: Path) -> None:
    source = tmp_path / "US-editor.classes.broken.md"
    source.write_text("# US-editor.classes.broken: без гхеркина\n", encoding="utf-8")
    logger = SilentLogger()
    assert (
        convert_us.convert_file(source, tmp_path / "out", VOCABULARY, False, logger)
        is None
    )
    assert any(entry[1]["event"] == "us.no_gherkin" for entry in logger.events)


def test_legacy_uc_id_is_rewritten_through_the_migration_register(
    tmp_path: Path,
) -> None:
    """A @UC tag naming a legacy id must resolve to the emitted target id."""
    body = (
        "@US-projects.lifecycle.fork @UC-projects.fork @P1 @projects\n"
        "Функция: Форк проекта\n\n"
        "Сценарий: Форк\n"
        "  Дано проект\n"
        "  Когда пользователь форкает проект\n"
        "  Тогда проект скопирован\n"
    )
    text = convert_us.build_output(
        "US-projects.lifecycle.fork",
        "Форк проекта",
        body,
        VOCABULARY,
        SilentLogger(),
        legacy_map={"UC-projects.fork": "UC-projects.lifecycle.fork"},
    )
    assert "@UC-projects.lifecycle.fork" in text
    assert "@UC-projects.fork\n" not in text


def test_single_segment_us_id_is_kept_instead_of_raising() -> None:
    """A legacy id without a domain part must warn, not abort the run."""
    body = (
        "@US-projects @P1 @projects\n"
        "Функция: Форк проекта\n\n"
        "Сценарий: Форк\n"
        "  Дано проект\n"
        "  Когда пользователь форкает проект\n"
        "  Тогда проект скопирован\n"
    )
    logger = SilentLogger()

    text = convert_us.build_output(
        "US-projects", "Форк проекта", body, VOCABULARY, logger
    )

    events = [payload["event"] for _level, payload in logger.events]
    assert "us.id_single_segment" in events
    assert "Сценарий: Форк" in text


def test_register_maps_the_dangling_projects_fork_reference() -> None:
    """The shipped register resolves the id the user story actually references."""
    register = convert_us.load_legacy_map(convert_us.DEFAULT_REGISTER)
    assert register["UC-projects.fork"] == "UC-projects.lifecycle.fork"
