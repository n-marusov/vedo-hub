"""BDD-named tests for the ADR normalizer."""

from __future__ import annotations

from pathlib import Path

import normalize_adr

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "adr"
LEGACY_MAP = {
    "REQ-CON.STACK.backend-service-stack": "REQ-NFR-stack.maintainability.backend-service-stack",
    "REQ-FUN.API.rest-gitlab-alignment": "REQ-FR-api.contract.rest-gitlab-alignment",
}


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


def normalize(
    tmp_path: Path, fixture: str, twice: bool = False
) -> tuple[str, SilentLogger]:
    logger = SilentLogger()
    source = FIXTURES / fixture
    out = tmp_path / "adr"
    ok, _name = normalize_adr.normalize_file(source, LEGACY_MAP, out, False, logger)
    assert ok
    result = (out / fixture).read_text(encoding="utf-8")
    if twice:
        normalize_adr.normalize_file(source, LEGACY_MAP, out, False, logger)
        again = (out / fixture).read_text(encoding="utf-8")
        assert again == result
    return result, logger


def test_all_status_variants_map_to_the_contract_enum() -> None:
    assert normalize_adr.normalize_status("Принято") == ("ПРИНЯТО", False)
    assert normalize_adr.normalize_status("ACCEPTED") == ("ПРИНЯТО", False)
    assert normalize_adr.normalize_status("Предложено") == ("ПРЕДЛОЖЕНО", False)
    assert normalize_adr.normalize_status("Изменено") == ("ПРИНЯТО", True)
    assert normalize_adr.normalize_status("Устарело") == ("УСТАРЕЛО", False)
    assert normalize_adr.normalize_status("Заменено") == ("ЗАМЕНЕНО", False)


def test_amended_status_resolves_to_accepted_with_note(tmp_path: Path) -> None:
    text, _logger = normalize(tmp_path, "ADR-IMPL.STACK.legacy-sample.md")
    assert "**Статус:** ПРИНЯТО" in text
    assert "исходный статус" in text.lower()


def test_header_contract_fields_are_present(tmp_path: Path) -> None:
    text, _logger = normalize(tmp_path, "ADR-IMPL.STACK.legacy-sample.md")
    for field in (
        "**Дата:**",
        "**Статус:**",
        "**Домен:**",
        "**Поддомен:**",
        "**Требования-источники:**",
        "**Решение (кратко):**",
        "**Ключевые ограничения:**",
    ):
        assert field in text


def test_requirement_sources_resolve_through_the_migration_map(tmp_path: Path) -> None:
    text, _logger = normalize(tmp_path, "ADR-IMPL.STACK.legacy-sample.md")
    assert "REQ-NFR-stack.maintainability.backend-service-stack" in text


def test_broken_branching_link_is_replaced(tmp_path: Path) -> None:
    text, _logger = normalize(tmp_path, "ADR-IMPL.STACK.legacy-sample.md")
    assert "branching-model.md" not in text
    assert "BR-action.merge-request-workflow.yaml" in text


def test_dead_requirement_link_is_replaced_with_code_text(tmp_path: Path) -> None:
    text, _logger = normalize(tmp_path, "ADR-IMPL.STACK.legacy-sample.md")
    assert "../requirements/REQ-CON.STACK.backend-service-stack.md" not in text


def test_normalization_is_idempotent(tmp_path: Path) -> None:
    first, _logger = normalize(tmp_path, "ADR-DES.API.modern-sample.md", twice=True)
    assert first.startswith("# ADR-DES.API.modern-sample")


def test_no_section_is_lost(tmp_path: Path) -> None:
    source = (FIXTURES / "ADR-DES.API.modern-sample.md").read_text(encoding="utf-8")
    text, _logger = normalize(tmp_path, "ADR-DES.API.modern-sample.md")
    for heading in (
        "## Контекст",
        "## Требование-источник",
        "## Решение",
        "## Рассмотренные альтернативы",
        "## Последствия",
    ):
        assert heading in source
        assert heading in text


def test_missing_sources_are_reported(tmp_path: Path) -> None:
    logger = SilentLogger()
    source = tmp_path / "ADR-DES.API.empty-sample.md"
    source.write_text(
        "# ADR-DES.API.empty-sample\n\n**Дата:** 2026-08-01\n**Статус:** Принято\n\n"
        "## Контекст\n\nНет источников.\n\n## Решение\n\nРешение.\n\n## Последствия\n\nНет.\n",
        encoding="utf-8",
    )
    normalize_adr.normalize_file(source, LEGACY_MAP, tmp_path / "out", False, logger)
    assert any(entry[1]["event"] == "adr.no_sources" for entry in logger.events)


def test_unknown_status_falls_back_to_proposed(tmp_path: Path) -> None:
    logger = SilentLogger()
    source = tmp_path / "ADR-DES.API.odd-status.md"
    source.write_text(
        "# ADR-DES.API.odd-status\n\n**Дата:** 2026-08-01\n**Статус:** Заморожено\n\n"
        "## Требование-источник\n\nREQ-FUN.API.rest-gitlab-alignment\n\n## Решение\n\nРешение.\n",
        encoding="utf-8",
    )
    normalize_adr.normalize_file(source, LEGACY_MAP, tmp_path / "out", False, logger)
    text = (tmp_path / "out" / "ADR-DES.API.odd-status.md").read_text(encoding="utf-8")
    assert "**Статус:** ПРЕДЛОЖЕНО" in text
    assert any(entry[1]["event"] == "adr.unknown_status" for entry in logger.events)
