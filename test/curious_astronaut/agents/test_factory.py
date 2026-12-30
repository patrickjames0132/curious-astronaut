"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The config-entry -> PydanticAI-model factory: id lookup, model-string
parsing, and explicit (non-env-var) credentials.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest

from curious_astronaut.agents import factory
from curious_astronaut.agents.failures import failure_reason
from curious_astronaut.config import AgentConfig, config


def make_entry(**overrides) -> AgentConfig:
    base = {"id": "probe", "model": "anthropic:claude-test-1", "extras": {}}
    base.update(overrides)
    return AgentConfig.model_validate(base)


def test_agent_entry_looks_up_by_id(monkeypatch):
    entry = make_entry()
    monkeypatch.setattr(config.llm, "agents", [make_entry(id="other"), entry])
    assert factory.agent_entry("probe") is entry


def test_unknown_id_raises_with_the_configured_ids(monkeypatch):
    monkeypatch.setattr(config.llm, "agents", [make_entry()])
    with pytest.raises(LookupError, match="probe") as caught:
        factory.agent_entry("nope")
    # And a reason for the reader (v10.2.0), which a route shows.
    assert failure_reason(caught.value) == "the nope has no model set up: choose one in Settings ▸ Agents"


def test_build_model_parses_the_model_string(monkeypatch):
    monkeypatch.setattr(config.llm, "agents", [make_entry()])
    model = factory.build_model("probe")
    assert model.model_name == "claude-test-1"


def test_unwired_provider_fails_loudly(monkeypatch):
    # Config validation normally rejects unknown vendors; bypass it to prove
    # the factory's own guard would still catch a configured-but-unwired one.
    # 'mistral' has no config block and no case arm — 'openai' used to stand
    # in here and became a real vendor in v7.13.0.
    entry = make_entry()
    object.__setattr__(entry, "model", "mistral:mistral-large")
    monkeypatch.setattr(config.llm, "agents", [entry])
    with pytest.raises(NotImplementedError, match="mistral"):
        factory.build_model("probe")


@pytest.mark.parametrize(
    ("model_string", "vendor_field", "credential", "expected_class"),
    [
        ("anthropic:claude-test-1", "anthropic", "api_key", "AnthropicModel"),
        ("openai:gpt-5", "openai", "api_key", "OpenAIResponsesModel"),
        ("google:gemini-2.5-flash", "google", "api_key", "GoogleModel"),
        ("ollama:qwen3:8b", "ollama", "base_url", "OllamaModel"),
    ],
)
def test_each_vendor_builds_its_own_model_type(
    monkeypatch, model_string, vendor_field, credential, expected_class
):
    """The whole point of the seam: one config string picks the vendor SDK."""
    monkeypatch.setattr(config.llm, "agents", [make_entry(model=model_string)])
    vendor = getattr(config.llm.providers, vendor_field)
    monkeypatch.setattr(
        vendor, credential, "http://localhost:11434/v1" if credential == "base_url" else "k"
    )
    model = factory.build_model("probe")
    assert type(model).__name__ == expected_class
    # An ollama model name carries its own colon ("qwen3:8b") — only the first
    # separator is the vendor, which is why build_model splits with maxsplit=1.
    assert model.model_name == model_string.split(":", 1)[1]


@pytest.mark.parametrize(
    ("model_name", "mode"), [("gemini-flash-latest", "native"), ("gemini-2.5-flash", "tool")]
)
def test_gemini_writes_its_output_as_text(monkeypatch, model_name, mode):
    """Its tool calls arrive whole (docs/bugs/), so output sent as one can't
    stream. Gemini 2.5 refuses native output beside tools and keeps the tool."""
    monkeypatch.setattr(config.llm, "agents", [make_entry(model=f"google:{model_name}")])
    monkeypatch.setattr(config.llm.providers.google, "api_key", "k")
    profile = factory.build_model("probe").profile
    assert profile["default_structured_output_mode"] == mode
    # The rest of the model's own profile is kept.
    assert profile["supports_json_schema_output"]


def test_openai_proper_uses_the_responses_api(monkeypatch):
    """A blank base_url is OpenAI itself, whose current models reason by
    default — and chat-completions refuses function tools while reasoning is
    on. Responses is the endpoint that accepts them (and carries web search)."""
    monkeypatch.setattr(config.llm, "agents", [make_entry(model="openai:gpt-5.6")])
    monkeypatch.setattr(config.llm.providers.openai, "api_key", "k")
    monkeypatch.setattr(config.llm.providers.openai, "base_url", "")
    assert type(factory.build_model("probe")).__name__ == "OpenAIResponsesModel"


def test_openai_compatible_servers_keep_chat_completions(monkeypatch):
    """A custom base_url is a Groq/OpenRouter/LM-Studio-style server, and those
    speak chat-completions — few implement the Responses API at all."""
    monkeypatch.setattr(config.llm, "agents", [make_entry(model="openai:llama-3.3-70b")])
    monkeypatch.setattr(config.llm.providers.openai, "api_key", "k")
    monkeypatch.setattr(config.llm.providers.openai, "base_url", "https://api.groq.com/openai/v1")
    model = factory.build_model("probe")
    assert type(model).__name__ == "OpenAIChatModel"
    assert model.model_name == "llama-3.3-70b"


def test_blank_vendor_is_a_request_time_error_naming_the_alternatives(monkeypatch):
    """Must not fail at load: the keyless graph explorer has to keep working.

    The message has to be actionable too — a bare "not configured" leaves the
    reader guessing which vendors they could switch to instead.
    """
    monkeypatch.setattr(config.llm, "agents", [make_entry(model="google:gemini-2.5-flash")])
    monkeypatch.setattr(config.llm.providers.google, "api_key", "")
    monkeypatch.setattr(config.llm.providers.anthropic, "api_key", "sk-test")
    with pytest.raises(ValueError, match="anthropic") as caught:
        factory.build_model("probe")
    assert "google" in str(caught.value)
    assert failure_reason(caught.value) == (
        "the probe runs on Google, which isn't set up: add it in Settings ▸ Model Providers, "
        "or pick another model in Settings ▸ Agents"
    )


@pytest.mark.parametrize(
    ("model_string", "expected"),
    [
        ("anthropic:claude-test-1", True),
        ("openai:gpt-5", True),
        ("google:gemini-2.5-flash", True),
        ("ollama:qwen3:8b", False),
    ],
)
def test_web_search_support_is_per_vendor(monkeypatch, model_string, expected):
    """A local model has no provider-side search; the scout must be able to ask."""
    monkeypatch.setattr(config.llm, "agents", [make_entry(model=model_string)])
    assert factory.supports_web_search("probe") is expected


def test_model_for_reuses_the_model_while_config_is_unchanged(monkeypatch):
    """Rebuilding per run would open a fresh HTTP client for every request."""
    monkeypatch.setattr(config.llm, "agents", [make_entry()])
    monkeypatch.setattr(factory, "_MODELS", {})
    assert factory.model_for("probe") is factory.model_for("probe")


def test_model_for_rebuilds_when_the_agent_changes_model(monkeypatch):
    """The settings modal edits config in place and promises no restart."""
    entry = make_entry()
    monkeypatch.setattr(config.llm, "agents", [entry])
    monkeypatch.setattr(factory, "_MODELS", {})
    first = factory.model_for("probe")
    entry.model = "anthropic:claude-test-2"
    second = factory.model_for("probe")
    assert first is not second
    assert second.model_name == "claude-test-2"


def test_model_for_rebuilds_when_only_the_credentials_change(monkeypatch):
    """The subtle half: same model name, different key, must not be reused."""
    monkeypatch.setattr(config.llm, "agents", [make_entry()])
    monkeypatch.setattr(config.llm.providers.anthropic, "api_key", "sk-first")
    monkeypatch.setattr(factory, "_MODELS", {})
    first = factory.model_for("probe")
    monkeypatch.setattr(config.llm.providers.anthropic, "api_key", "sk-second")
    assert factory.model_for("probe") is not first


def test_model_for_defers_the_blank_vendor_error_to_the_call(monkeypatch):
    """Same request-time failure as build_model — caching must not pre-empt it."""
    monkeypatch.setattr(config.llm, "agents", [make_entry(model="google:gemini-2.5-flash")])
    monkeypatch.setattr(config.llm.providers.google, "api_key", "")
    monkeypatch.setattr(factory, "_MODELS", {})
    with pytest.raises(ValueError, match="google"):
        factory.model_for("probe")


def test_model_for_builds_an_override_beside_the_configured_model(monkeypatch):
    """v8.33.0: the chat bar's picker swaps the model for one conversation.

    Each pick is cached in its own slot, so switching back to the configured
    model hands back the very same object rather than rebuilding it."""
    monkeypatch.setattr(config.llm, "agents", [make_entry()])
    monkeypatch.setattr(factory, "_MODELS", {})
    configured = factory.model_for("probe")
    picked = factory.model_for("probe", "anthropic:claude-test-2")
    assert picked.model_name == "claude-test-2"
    assert factory.model_for("probe", "anthropic:claude-test-2") is picked
    assert factory.model_for("probe") is configured


def test_an_override_on_a_blank_vendor_is_the_same_request_time_error(monkeypatch):
    """A pick gets no easier ride than config: a blank vendor still says so."""
    monkeypatch.setattr(config.llm, "agents", [make_entry()])
    monkeypatch.setattr(config.llm.providers.google, "api_key", "")
    monkeypatch.setattr(factory, "_MODELS", {})
    with pytest.raises(ValueError, match="google"):
        factory.model_for("probe", "google:gemini-2.5-flash")


def test_agent_ready_follows_its_vendor_and_never_raises(monkeypatch):
    """The no-network check keyless paths branch on (v9.45.0)."""
    monkeypatch.setattr(config.llm, "agents", [make_entry()])
    monkeypatch.setattr(config.llm.providers.anthropic, "api_key", "")
    assert factory.agent_ready("probe") is False
    monkeypatch.setattr(config.llm.providers.anthropic, "api_key", "sk-ant-real")
    assert factory.agent_ready("probe") is True
    # An unknown id is simply not ready, where build_model would raise.
    assert factory.agent_ready("nope") is False
