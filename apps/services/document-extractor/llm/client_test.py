"""Tests for the LLM client (mock HTTP responses)."""

from __future__ import annotations

import pytest

from llm.client import LlmClient


@pytest.mark.asyncio
async def test_client_initialization() -> None:
    """Test that LlmClient initializes with settings defaults."""
    async with LlmClient() as client:
        assert client._provider in ("openai", "anthropic", "ollama")
        assert client._model is not None
        assert client._max_retries > 0
        assert client._timeout > 0


@pytest.mark.asyncio
async def test_client_fails_without_api_key() -> None:
    """Test that client raises RuntimeError when API key is missing (non-Ollama)."""
    async with LlmClient() as client:
        client._api_key = ""
        client._provider = "openai"
        with pytest.raises(RuntimeError):
            await client.extract(messages=[{"role": "user", "content": "test"}])


@pytest.mark.asyncio
async def test_stub_provider_requires_test_mode(monkeypatch: pytest.MonkeyPatch) -> None:
    """Test that stub provider is rejected outside test mode."""
    from config import settings

    monkeypatch.setattr(settings, "LLM_PROVIDER", "stub")
    monkeypatch.setattr(settings, "DOC_EXTRACTOR_TEST_MODE", False)
    with pytest.raises(RuntimeError, match="DOC_EXTRACTOR_TEST_MODE"):
        LlmClient()


@pytest.mark.asyncio
async def test_stub_provider_no_api_key_returns_valid_sequence(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Test that stub provider returns a validator-compatible sequence without API key."""
    from config import settings
    from sequence.validator import validate_llm_response

    monkeypatch.setattr(settings, "LLM_PROVIDER", "stub")
    monkeypatch.setattr(settings, "DOC_EXTRACTOR_TEST_MODE", True)
    monkeypatch.setattr(settings, "LLM_API_KEY", "")

    async with LlmClient() as client:
        assert client._http_client is not None
        response, attempts = await client.extract_with_retry(
            messages=[{"role": "user", "content": "secret prompt text"}],
            trace_id="trace-stub-1",
        )

    result = validate_llm_response(response)
    assert attempts == 1
    assert result.valid is True
    assert result.errors == []
    assert len(result.steps) == 4
    assert result.steps[0].operation == "create_class"
    assert "secret prompt text" not in response


@pytest.mark.asyncio
async def test_extract_with_retry_handles_missing_api_key() -> None:
    """Test that extract_with_retry fails gracefully."""
    async with LlmClient() as client:
        client._api_key = ""
        client._provider = "openai"
        client._max_retries = 2
        with pytest.raises(RuntimeError, match="LLM call failed after"):
            await client.extract_with_retry(messages=[{"role": "user", "content": "test"}])
