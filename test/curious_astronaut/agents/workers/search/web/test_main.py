"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The web scout's degradation path: what happens when the configured vendor has
no provider-side web search at all (a local Ollama model, since v7.13.0).

Both the vendor check and the model are read per run (``factory``), so these
patch the factory rather than a module constant.

The behaviour under test is deliberately a *refusal to call the model*. An
agent instructed to search, holding no search tool, does not fail cleanly — it
invents sources — so "don't ask it" is the only honest answer, and these tests
pin that rather than the wording of the message.

``scout`` is a coroutine and this suite carries no async plugin, so each test
drives it with ``asyncio.run``. That is deliberate over adding pytest-asyncio
for two tests: nothing here needs the app's shared loop (see ``streams.py``),
only a coroutine run to completion.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import asyncio
import json

import pytest
from pydantic_ai import NativeOutput
from pydantic_ai.messages import ModelResponse, RetryPromptPart, TextPart
from pydantic_ai.models.function import FunctionModel

from curious_astronaut.agents.workers.search.web import main as web


def test_no_web_search_returns_empty_without_calling_the_model(monkeypatch):
    """The important half: an unsupported vendor costs a request, not a lie."""
    called = False

    async def must_not_run(*args, **kwargs):
        nonlocal called
        called = True
        raise AssertionError("the scout called the model with no search tool")

    monkeypatch.setattr(web.factory, "supports_web_search", lambda agent_id: False)
    monkeypatch.setattr(web.agent, "run", must_not_run)

    findings = asyncio.run(web.scout("who won the 2026 Turing award"))

    assert findings.sources == []
    assert not called
    # The summary is the researcher's only signal that the web was unreachable,
    # so it has to say so rather than coming back blank.
    assert "unavailable" in findings.summary.lower()


def test_supported_vendor_still_searches(monkeypatch):
    """The guard must not swallow the normal path."""

    class Result:
        output = web.WebFindings(
            summary="found it",
            sources=[
                web.WebSource(
                    title="T", url="https://docs.python.org/3/", note="what it said"
                )
            ],
        )

    async def fake_run(need, **kwargs):
        # The model and the search capability both ride the call now, not the
        # Agent — that is what lets a settings change take effect without a
        # restart, so assert they actually arrive.
        assert kwargs["model"] == "stub-model"
        assert kwargs["capabilities"]
        return Result()

    monkeypatch.setattr(web.factory, "supports_web_search", lambda agent_id: True)
    monkeypatch.setattr(web.factory, "model_for", lambda agent_id: "stub-model")
    monkeypatch.setattr(web.agent, "run", fake_run)

    findings = asyncio.run(web.scout("anything"))

    assert findings.summary == "found it"
    assert [source.url for source in findings.sources] == ["https://docs.python.org/3/"]


def scripted_findings(*outputs: dict, seen: list | None = None) -> FunctionModel:
    """A model that finishes with each given WebFindings dict in turn, as the
    plain JSON text a provider's structured-output mode returns.

    Args:
        outputs: One findings dict per model request.
        seen: Collects each request's messages, when given.

    Returns:
        The scripted model.
    """
    state = {"turn": 0}

    def respond(messages, info):
        if seen is not None:
            seen.append(messages)
        output = outputs[state["turn"]]
        state["turn"] += 1
        return ModelResponse(parts=[TextPart(json.dumps(output))])

    return FunctionModel(respond)


EMPTY = {"summary": "I'm collecting official Clay material…", "sources": []}
FOUND = {
    "summary": "Clay lists one solved problem.",
    "sources": [{"title": "Clay", "url": "https://www.claymath.org/", "note": "status"}],
}


def test_an_empty_first_answer_is_sent_back_to_search():
    """2026-12-01: the scout's first output was a progress note with no pages,
    before it had searched — half the researcher's web budget, gone."""
    seen: list = []
    result = web.agent.run_sync("Millennium status", model=scripted_findings(EMPTY, FOUND, seen=seen))
    assert result.output.sources[0].url == "https://www.claymath.org/"
    retry = [part for part in seen[1][-1].parts if isinstance(part, RetryPromptPart)]
    assert retry and "Run your web searches now" in str(retry[0].content)


def test_a_second_empty_answer_is_believed():
    """Sometimes the web really has nothing: one send-back, never a failure."""
    result = web.agent.run_sync("nothing", model=scripted_findings(EMPTY, EMPTY))
    assert result.output.sources == []


def test_the_scout_asks_the_provider_for_structured_output():
    """v9.16.0: tool output let the model write broken JSON, and PydanticAI's
    repair prompt made it report on "a broken JSON payload" and cite
    example.invalid. The provider's structured-output mode can't emit that."""
    assert isinstance(web.agent.output_type, NativeOutput)


@pytest.mark.parametrize(
    "url",
    [
        "https://example.com",
        "https://www.example.org/page",
        "https://example.invalid/",
        "https://arxiv.org/abs/2403.XXXX",
        "https://site.test/x",
        "ftp://files.org/paper.pdf",
        "not a url",
        "",
    ],
)
def test_placeholder_urls_are_not_sources(url):
    """2026-12-01: example.com and arxiv 2403.XXXX reached the researcher as
    sources for a Riemann proof that doesn't exist."""
    assert not web._is_real_url(url)


@pytest.mark.parametrize(
    "url",
    [
        "https://openai.com/index/navier-stokes-solution/",
        "https://www.math.uwaterloo.ca/~mrubinst/alpoge_claude_grh/",
        "https://arxiv.org/abs/2611.29811",
        "https://counterexample.com/",
    ],
)
def test_real_urls_are_kept(url):
    assert web._is_real_url(url)


def test_scout_drops_placeholders_and_repeats(monkeypatch):
    page = {"title": "OpenAI", "url": "https://openai.com/index/navier-stokes-solution/", "note": "claim"}
    repeat = {**page, "note": "same page, other claim"}
    fake = {"title": "Fake", "url": "https://example.com", "note": "made up"}

    class Result:
        output = web.WebFindings.model_validate(
            {"summary": "s", "sources": [page, fake, repeat]}
        )

    async def fake_run(need, **kwargs):
        return Result()

    monkeypatch.setattr(web.factory, "supports_web_search", lambda agent_id: True)
    monkeypatch.setattr(web.factory, "model_for", lambda agent_id: "stub-model")
    monkeypatch.setattr(web.agent, "run", fake_run)

    findings = asyncio.run(web.scout("anything"))
    assert [(source.url, source.note) for source in findings.sources] == [
        ("https://openai.com/index/navier-stokes-solution/", "claim")
    ]
