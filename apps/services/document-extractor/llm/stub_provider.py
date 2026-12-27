"""Deterministic LLM provider for the test stack (no external calls).

Enabled only when ``LLM_PROVIDER=stub`` and ``DOC_EXTRACTOR_TEST_MODE=true``.
Returns a fixed, validator-compatible ``OntologyBuildSequence`` JSON payload
for uploaded Markdown/Text documents so the real-stack demo chain can exercise
the document → preview → apply → commit flow without an LLM API key.
"""

from __future__ import annotations

import json
import logging

logger = logging.getLogger("document-extractor.llm.stub_provider")

# Deterministic sequence matching SequenceStep operations. Entity IDs are
# stable so repeated uploads produce the same preview and apply idempotently
# with skip_if_exists.
STUB_SEQUENCE: list[dict[str, object]] = [
    {
        "operation": "create_class",
        "entity_id": "ExtractedDocument",
        "label": "Extracted Document",
        "annotations": ["source=stub"],
        "skip_if_exists": True,
    },
    {
        "operation": "create_class",
        "entity_id": "ExtractedConcept",
        "label": "Extracted Concept",
        "parent_id": "ExtractedDocument",
        "annotations": ["source=stub"],
        "skip_if_exists": True,
    },
    {
        "operation": "create_object_property",
        "entity_id": "hasExtractedConcept",
        "label": "has extracted concept",
        "domain_id": "ExtractedDocument",
        "range_id": "ExtractedConcept",
        "annotations": ["source=stub"],
        "skip_if_exists": True,
    },
    {
        "operation": "create_datatype_property",
        "entity_id": "extractedLabel",
        "label": "extracted label",
        "domain_id": "ExtractedDocument",
        "annotations": ["source=stub"],
        "skip_if_exists": True,
    },
]


def build_stub_response(trace_id: str = "", request_id: str = "") -> str:
    """Return the deterministic stub sequence as JSON.

    Logs only mode and correlation identifiers — never the prompt content.
    """
    logger.info(
        "LLM provider mode=stub trace_id=%s request_id=%s steps=%d",
        trace_id or "-",
        request_id or "-",
        len(STUB_SEQUENCE),
    )
    return json.dumps(STUB_SEQUENCE)
