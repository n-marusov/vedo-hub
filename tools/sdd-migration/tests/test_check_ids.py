"""BDD-named tests for the frozen vocabulary and ID checker."""

from __future__ import annotations

from pathlib import Path

import pytest

import check_ids

VOCABULARY = Path(__file__).resolve().parents[1] / "vocabulary.yaml"


def load() -> dict:
    return check_ids.load_vocabulary(VOCABULARY)


def write_vocabulary(tmp_path: Path, document: str) -> Path:
    path = tmp_path / "vocabulary.yaml"
    path.write_text(document, encoding="utf-8")
    return path


def test_repository_vocabulary_is_valid() -> None:
    assert check_ids.validate_vocabulary(load()) == []


def test_every_domain_has_a_vision_link() -> None:
    vocabulary = load()
    for l1, spec in vocabulary["domains"].items():
        assert check_ids.re.fullmatch(r"VF[0-9]+(?:\.[0-9]+)?", spec["vision"]), l1


def test_duplicate_domain_key_is_rejected(tmp_path: Path) -> None:
    document = """
schema_version: 1
domains:
  editor:
    vision: VF2
    subdomains: [classes]
  editor:
    vision: VF2
    subdomains: [properties]
"""
    with pytest.raises(check_ids.DuplicateKeyError):
        check_ids.load_vocabulary(write_vocabulary(tmp_path, document))


def test_duplicate_subdomain_is_reported() -> None:
    vocabulary = load()
    vocabulary["domains"]["editor"]["subdomains"] = ["classes", "classes"]
    problems = check_ids.validate_vocabulary(vocabulary)
    assert any("duplicate L2 'classes'" in problem for problem in problems)


def test_missing_vision_link_is_reported() -> None:
    vocabulary = load()
    vocabulary["domains"]["editor"].pop("vision")
    problems = check_ids.validate_vocabulary(vocabulary)
    assert any("no valid vision link" in problem for problem in problems)


def test_invalid_fr_qualifier_is_reported() -> None:
    problems = check_ids.validate_identifier("REQ-FR-api.nonsense.example", load())
    assert any("unlisted FR qualifier 'nonsense'" in problem for problem in problems)


def test_invalid_nfr_area_is_reported() -> None:
    problems = check_ids.validate_identifier(
        "REQ-NFR-nonsense.functional-suitability.example", load()
    )
    assert any("unlisted NFR area 'nonsense'" in problem for problem in problems)


def test_invalid_nfr_attribute_is_reported() -> None:
    problems = check_ids.validate_identifier(
        "REQ-NFR-security.nonsense.example", load()
    )
    assert any("unlisted NFR attribute 'nonsense'" in problem for problem in problems)


def test_invalid_adr_area_is_reported() -> None:
    problems = check_ids.validate_identifier("ADR-DES.NONSENSE.example", load())
    assert any("unlisted ADR area 'NONSENSE'" in problem for problem in problems)


def test_unlisted_subdomain_is_reported() -> None:
    problems = check_ids.validate_identifier("US-editor.nonsense.example", load())
    assert any("unlisted L2 subdomain 'nonsense'" in problem for problem in problems)


def test_invalid_br_type_is_reported() -> None:
    problems = check_ids.validate_identifier("BR-nonsense.example", load())
    assert any("does not match any ID grammar" in problem for problem in problems)


def test_two_segment_domains_have_normalization_targets() -> None:
    vocabulary = load()
    for l1, l2 in vocabulary["two_segment_normalization"].items():
        assert l1 in vocabulary["domains"]
        assert l2 in vocabulary["domains"][l1]["subdomains"]


def test_every_pattern_compiles() -> None:
    vocabulary = load()
    for name, pattern in vocabulary["id_patterns"].items():
        assert check_ids.re.compile(pattern), name
