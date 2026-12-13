"""BDD-named tests for the glossary checker."""

from __future__ import annotations

from pathlib import Path

import check_glossary

REPO = Path(__file__).resolve().parents[1]
SPECS = REPO.parent.parent / "specs"


def write_glossary(tmp_path: Path, body: str) -> Path:
    path = tmp_path / "glossary.md"
    path.write_text(body, encoding="utf-8")
    return path


def test_repository_glossary_has_aliases_for_every_term() -> None:
    text = (SPECS / "glossary.md").read_text(encoding="utf-8")
    terms, problems = check_glossary.parse_glossary(text)
    assert terms, "glossary must contain terms"
    assert problems == []


def test_missing_alias_line_is_reported(tmp_path: Path) -> None:
    body = "# G\n\n### Термин (Term)\n\nОпределение.\n"
    _terms, problems = check_glossary.parse_glossary(body)
    assert any("no `> aliases:` line" in problem for problem in problems)


def test_empty_aliases_are_reported(tmp_path: Path) -> None:
    body = "# G\n\n### Термин (Term)\n> aliases:\n\nОпределение.\n"
    _terms, problems = check_glossary.parse_glossary(body)
    assert any("empty aliases" in problem for problem in problems)


def test_duplicate_heading_is_reported(tmp_path: Path) -> None:
    body = (
        "# G\n\n### Helm Chart\n> aliases: helm chart\n\nПервое.\n\n"
        "### Helm Chart\n> aliases: helm chart\n\nВторое.\n"
    )
    _terms, problems = check_glossary.parse_glossary(body)
    assert any("duplicate heading" in problem for problem in problems)


def test_structural_headings_need_no_aliases(tmp_path: Path) -> None:
    body = "# G\n\n### Раздел\n#### Термин\n> aliases: term\n\nОпределение.\n"
    terms, problems = check_glossary.parse_glossary(body)
    assert problems == []
    assert [heading for heading, _line, _aliases in terms] == ["Термин"]


def test_unknown_glossary_reference_is_reported(tmp_path: Path) -> None:
    (tmp_path / "fun-req").mkdir()
    (tmp_path / "fun-req" / "REQ-FR-x.y.z.yaml").write_text(
        "glossary: [Термин, Неизвестный]\n", encoding="utf-8"
    )
    body = "# G\n\n### Термин (Term)\n> aliases: Term\n\nОпределение.\n"
    write_glossary(tmp_path, body)
    terms, _problems = check_glossary.parse_glossary(body)
    index = check_glossary.term_index(terms)

    logger = check_glossary.Logger(tmp_path / "log.jsonl", "ERROR")
    try:
        problems = check_glossary.check_references(tmp_path, index, logger)
    finally:
        logger.close()
    assert any("Неизвестный" in problem for problem in problems)
