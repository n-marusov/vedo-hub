"""Контракт `docs/mcp-server.adoc`: протокол, change set, движки и коды ошибок.

Регрессия: переписывание документации «для людей» удалило из гайда разделы,
которых требуют DoD плана `feature-sdd-mcp-rust-server` (Tasks 2, 17, 19, 22,
26): фактические ответы `initialize`/`tools/list`/`tools/call`, замер бюджета
`tools/list`, параметры change set, таблицу «тул → движок» и полный перечень
кодов ошибок.
"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
DOC = ROOT / "docs" / "mcp-server.adoc"
SOURCE_DIRS = (
    ROOT / "crates" / "sdd-mcp" / "src",
    ROOT / "packages" / "sdd-mcp" / "bin",
)

# Что обязано быть описано в гайде: имена методов и полей протокола,
# точки расширения (`nodes`) и бюджет, который нельзя молча превысить.
REQUIRED_TOKENS = (
    "initialize",
    "protocolVersion",
    "tools/list",
    "tools/call",
    "structuredContent",
    "outputSchema",
    "STALE_CURSOR",
    "next_cursor",
    "impact_policy",
    "impact-acks.yaml",
    "max_nodes",
    "8192",
    "--python-validators",
    "launcher.binary_missing",
    "items",
    "result.truncated",
    "complete=false",
    "no_gaps",
    "no_edges",
    "lines_total",
    "next_offset",
    "artifact.truncated",
    "file_verified",
    "citation.truncated",
    "specs_fragment {key",
    "index.schema.json",
    "model_tokens_estimate",
    "utf8_bytes_div_4",
    "index_tokens",
)

# Публичные коды, которые сервер и генератор отдают наружу.
REQUIRED_CODES = (
    "BAD_ROOT",
    "INDEX_MISSING",
    "INCOMPATIBLE_SCHEMA",
    "INCONSISTENT_INDEX",
    "STALE_INDEX",
    "INVALID_PARAMS",
    "INVALID_PATH",
    "UNKNOWN_KEY",
    "UNKNOWN_TOOL",
    "BUDGET_TOO_LARGE",
    "STALE_CURSOR",
    "CONFLICT",
    "INVALID_ID",
    "INVALID_CONTENT",
    "VALIDATION_FAILED",
    "ALLOW_WRITE_REQUIRED",
    "PYTHON_SCRIPTS_MISSING",
    "PYTHON_DEPS_MISSING",
    "PYTHON_MISSING",
    "TIMEOUT",
    "CONTRACT_INVALID",
    "MANIFEST_MISSING",
    "INCOMPATIBLE_CONFIG",
    "INTERNAL_ERROR",
    "WRITE_FAILED",
    "IO_ERROR",
    "GIT_UNAVAILABLE",
)

CODE_SPAN = re.compile(r"`([A-Z][A-Z0-9_]{2,})`")
CODE_LITERAL = re.compile(r'"([A-Z][A-Z0-9_]{2,})"')
CONST_NAME = re.compile(r"\b(?:const|static)\s+([A-Z][A-Z0-9_]{2,})\b")


def doc_text() -> str:
    assert DOC.is_file(), f"нет файла документации: {DOC}"
    return DOC.read_text(encoding="utf-8")


def source_codes() -> set[str]:
    codes: set[str] = set()
    for directory in SOURCE_DIRS:
        for path in directory.rglob("*"):
            if path.suffix not in {".rs", ".js"} or not path.is_file():
                continue
            text = path.read_text(encoding="utf-8")
            codes.update(CODE_LITERAL.findall(text))
            codes.update(CONST_NAME.findall(text))
    return codes


def test_documents_protocol_budget_and_change_set() -> None:
    text = doc_text()
    missing = [token for token in REQUIRED_TOKENS if token not in text]
    assert not missing, (
        "docs/mcp-server.adoc не описывает обязательные элементы протокола: "
        + ", ".join(missing)
    )


def test_documents_all_error_codes() -> None:
    text = doc_text()
    source = source_codes()
    invented = [code for code in REQUIRED_CODES if code not in source]
    assert not invented, (
        "список кодов в тесте разошёлся с исходниками: " + ", ".join(invented)
    )
    missing = [code for code in REQUIRED_CODES if code not in text]
    assert not missing, (
        "docs/mcp-server.adoc не документирует коды ошибок: " + ", ".join(missing)
    )


def test_documented_codes_exist_in_source() -> None:
    source = source_codes()
    unknown = sorted({code for code in CODE_SPAN.findall(doc_text()) if code not in source})
    assert not unknown, (
        "в документации упомянуты коды, которых нет в исходниках: "
        + ", ".join(unknown)
    )
