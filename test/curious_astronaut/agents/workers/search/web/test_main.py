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
from pydantic_ai.messages import ModelResponse, TextPart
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
    # pydantic-ai 2.83 sends native output's send-back as a user prompt
    # wrapped in retry feedback, where 2.53 sent a RetryPromptPart.
    sent_back = " ".join(str(part.content) for part in seen[1][-1].parts)
    assert "Run your web searches now" in sent_back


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


@pytest.mark.parametrize(
    "url",
    [
        "https://arxiv.org/abs/1905.03222",
        "https://export.arxiv.org/pdf/1710.08005",
        "https://www.arxiv.org/abs/1905.03222",
        "https://openreview.net/forum?id=abc",
        "https://proceedings.neurips.cc/paper/2019/hash/x",
        "https://dl.acm.org/doi/10.1145/123",
        "https://pubsonline.informs.org/doi/10.1287/mnsc.2020.3922",
        "https://doi.org/10.1287/mnsc.2020.3922",
        "https://www.semanticscholar.org/paper/abc",
        "https://huggingface.co/papers/2401.00001",
        "https://www.ncbi.nlm.nih.gov/pmc/articles/PMC123/",
    ],
)
def test_paper_pages_are_recognised(url):
    """v9.60.0: academic search already covers these, so as web sources they
    are a worse copy of a paper the researcher can get properly."""
    assert web._is_paper_page(url)


@pytest.mark.parametrize(
    "url",
    [
        "https://en.wikipedia.org/wiki/Conformal_prediction",
        "https://huggingface.co/blog/conformal",
        "https://www.nature.com/articles/d41586-026-00001-1",
        "https://openai.com/index/navier-stokes-solution/",
        "https://notarxiv.org/abs/1",
        "https://www.ncbi.nlm.nih.gov/books/NBK1/",
        "https://distill.pub/2020/attention/",
    ],
)
def test_pages_about_work_are_not_paper_pages(url):
    """Blogs, wikis and news stay web sources, including a general host's
    non-paper paths and a host that merely ends in a paper host's name."""
    assert not web._is_paper_page(url)


def test_scout_sets_paper_pages_aside_as_leads(monkeypatch):
    """2026-12-16: two arXiv abstracts and an OpenReview page came back as
    the WEB list, every one already in the answer's PAPERS list."""
    blog = {"title": "A blog", "url": "https://blog.example.org.uk/cqr", "note": "explainer"}
    arxiv = {"title": "Conformalized Quantile Regression", "url": "https://arxiv.org/abs/1905.03222", "note": "paper"}
    pdf = {**arxiv, "url": "https://arxiv.org/pdf/1905.03222"}
    review = {"title": "Utility-Directed Conformal Prediction", "url": "https://openreview.net/forum?id=x", "note": "paper"}

    class Result:
        output = web.WebFindings.model_validate(
            {"summary": "s", "sources": [arxiv, blog, pdf, review]}
        )

    async def fake_run(need, **kwargs):
        return Result()

    monkeypatch.setattr(web.factory, "supports_web_search", lambda agent_id: True)
    monkeypatch.setattr(web.factory, "model_for", lambda agent_id: "stub-model")
    monkeypatch.setattr(web.agent, "run", fake_run)

    report = asyncio.run(web.scout("conformal prediction for decisions"))
    assert [source.url for source in report.sources] == ["https://blog.example.org.uk/cqr"]
    assert report.paper_leads == [
        "Conformalized Quantile Regression",
        "Utility-Directed Conformal Prediction",
    ]


def test_paper_leads_are_not_part_of_what_the_model_returns():
    """The model's schema stays ``WebFindings``: the leads are ``scout``'s own
    bookkeeping, and a field the model could fill would invite it to."""
    assert "paper_leads" not in web.WebFindings.model_json_schema()["properties"]


def test_the_search_budget_goes_only_to_a_model_that_can_apply_it():
    """pydantic-ai 2.83 refuses a web search whose ``max_uses`` the model
    can't apply (Gemini), so it's left off there and kept for Anthropic."""
    from pydantic_ai.models.anthropic import AnthropicModel
    from pydantic_ai.models.google import GoogleModel
    from pydantic_ai.providers.anthropic import AnthropicProvider
    from pydantic_ai.providers.google import GoogleProvider

    claude = AnthropicModel("claude-haiku-5-5", provider=AnthropicProvider(api_key="x"))
    gemini = GoogleModel("gemini-flash-lite-latest", provider=GoogleProvider(api_key="x"))
    budget = int(web.BUDGETS["max_uses"])
    assert web._web_search(claude).max_uses == budget
    assert web._web_search(gemini).max_uses is None
    assert web._web_search("stub-model").max_uses == budget


def test_a_given_budget_is_kept_or_left_off_the_same_way():
    """The news scout passes its own budget; Gemini still goes without."""
    from pydantic_ai.models.anthropic import AnthropicModel
    from pydantic_ai.models.google import GoogleModel
    from pydantic_ai.providers.anthropic import AnthropicProvider
    from pydantic_ai.providers.google import GoogleProvider

    claude = AnthropicModel("claude-haiku-5-5", provider=AnthropicProvider(api_key="x"))
    gemini = GoogleModel("gemini-flash-lite-latest", provider=GoogleProvider(api_key="x"))
    assert web._web_search(claude, 7).max_uses == 7
    assert web._web_search(gemini, 7).max_uses is None
