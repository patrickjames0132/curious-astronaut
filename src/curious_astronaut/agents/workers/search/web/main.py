"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The web scout: the worker that owns the open web as a source.

**This is a grounded source, not recall.** The distinction matters enough to
write down, because a future reader will find v6.8.0 cutting the
"general-assistant" ambition and reasonably wonder whether this reopens it. It
does not. What was cut there was the model answering from its own weights,
with a soft prompt rule behind it and no way to measure the result. A web page
is as real, as citable and as retrievable as a paper or a page of the reader's
own book — it *extends* the grounding boundary rather than abandoning it, and
every claim still comes back with somewhere to check it.

Both membership criteria are met unambiguously (see ``workers/README.md``):
it needs judgment — phrasing the query, deciding when it has enough — and it
needs context isolation, because raw pages are long and low-signal and would
crowd out the researcher's own context.

The search itself is a provider-side capability, so the retrieval runs on the
vendor's infrastructure and ``max_uses`` enforces the budget for us — on
Anthropic. On OpenAI, PydanticAI doesn't send it, so the model sets its own
pace.

**Not every vendor has one.** A local Ollama model cannot search the web at
all, and since v7.13.0 an agent may be pointed at one. The scout handles that
by refusing to pretend: the capability is only attached when the vendor offers
it, and when it doesn't ``scout`` returns empty *without calling the model*.
That second half is the important one — an agent instructed to search, holding
no search tool, does not fail cleanly; it invents plausible sources. Not
calling it is the only honest degradation available.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import re
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict
from pydantic_ai import Agent, ModelRetry, NativeOutput, RunContext
from pydantic_ai.capabilities import WebSearch

from .... import factory, prompts
from .config import AGENT_ID, BUDGETS, SKILLS, SYSTEM_PROMPT

log = logging.getLogger(__name__)


class WebSource(BaseModel):
    """One page the scout actually retrieved, and what it contributes.

    ``url`` is the whole point: it is what makes a web claim checkable, and
    the researcher cites it inline so the reader can follow it. A source
    without one is dropped rather than shown — an uncheckable claim dressed
    as a citation is worse than no citation.
    """

    model_config = ConfigDict(extra="forbid")

    title: str
    url: str
    #: One line on what THIS page adds — not a summary of the topic.
    note: str


class WebFindings(BaseModel):
    """The scout's structured result: what the web established, and where."""

    model_config = ConfigDict(extra="forbid")

    #: Two or three sentences, dates stated plainly, gaps named.
    summary: str
    sources: list[WebSource]


# No model at construction: it is passed per run by `factory.model_for`, so a
# blank config can't stop the app booting and a settings edit needs no restart.
# `NativeOutput`, not the default tool output (v9.16.0): the provider's
# structured-output mode guarantees the JSON. With tool output the model wrote
# the JSON itself into a `final_result` call and sometimes got it wrong, and
# PydanticAI's "fix your JSON" retry was worse than the failure: the model read
# it as the task, reported on "a broken JSON payload", claimed it had no web
# search tool, and cited `https://example.invalid/`. Tool output also forced
# `tool_choice="required"` with `final_result` the only function on offer,
# which invited answering before searching at all.
agent: Agent[None, WebFindings] = Agent(
    output_type=NativeOutput(WebFindings),
    instructions=[SYSTEM_PROMPT, *(prompts.skill(name) for name in SKILLS), prompts.today],
)


#: What the scout is told when it comes back empty-handed the first time.
_SEARCH_FIRST = (
    "You returned no pages. Run your web searches now and report what they "
    "found. Return an empty list only if the searches themselves came back "
    "with nothing relevant."
)


@agent.output_validator
def must_have_searched(ctx: RunContext[None], output: WebFindings) -> WebFindings:
    """Send an empty-handed first answer back once, to actually search.

    Seen 2026-12-01: asked about Navier–Stokes and the Riemann Hypothesis,
    the scout's first output was a progress note — "I'm collecting official
    Clay Mathematics Institute material…" — with no pages, before searching
    at all. The researcher had two web searches per answer, so that one
    premature return cost half its web grounding, and the answer missed
    the primary sources a single real search finds. Only once: a second
    empty result is believed, because sometimes the web really has nothing.

    Args:
        ctx: The run context; ``ctx.retry`` counts the send-backs so far.
        output: The findings the scout tried to finish with.

    Returns:
        The findings, once they hold a page or it has already been sent back.

    Raises:
        ModelRetry: The first time it finishes with no pages.
    """
    if output.sources or ctx.retry > 0:
        return output
    log.info("web scout returned no pages; sent back to search: %r", output.summary)
    raise ModelRetry(_SEARCH_FIRST)


#: Hosts no real page lives on: RFC 2606/6761 reserved names. A model that
#: hasn't retrieved anything reaches for these when it fills in a URL.
_RESERVED_HOSTS = re.compile(r"(^|\.)(example\.(com|org|net)|example|invalid|test|localhost)$")

#: An elided id — ``arxiv.org/abs/2403.XXXX`` — is a template, not an address.
_PLACEHOLDER = re.compile(r"X{3,}|\.\.\.|<[^>]*>|\{[^}]*\}")


def _is_real_url(url: str) -> bool:
    """Whether a scout-reported URL could be a page it actually retrieved.

    Seen 2026-12-01: ``https://example.com`` and
    ``https://arxiv.org/abs/2403.XXXX`` reached the researcher as sources for
    a "2024 claimed proof" of the Riemann Hypothesis that doesn't exist. A
    citation is the one thing a web claim is worth, so a placeholder is
    dropped rather than shown, whatever caused it.

    Args:
        url: The URL as the scout reported it.

    Returns:
        False for a non-http(s) URL, a reserved host, or a templated path.
    """
    parts = urlsplit(url.strip())
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return False
    if _RESERVED_HOSTS.search(parts.hostname.lower()):
        return False
    return not _PLACEHOLDER.search(url)


def _real_sources(sources: list[WebSource]) -> list[WebSource]:
    """The scout's sources with placeholders dropped and repeats collapsed.

    A model listing one page per claim it supports repeats a URL (three
    ``openai.com/index/navier-stokes-solution/`` in one 2026-12-01 run); the
    researcher needs each page once.

    Args:
        sources: The sources as the scout reported them.

    Returns:
        The real ones, first occurrence of each URL kept, in order.
    """
    seen: set[str] = set()
    kept: list[WebSource] = []
    for source in sources:
        url = source.url.strip()
        if url in seen or not _is_real_url(url):
            continue
        seen.add(url)
        kept.append(source)
    return kept


async def scout(need: str) -> WebFindings:
    """Search the web for a stated need and report what it established.

    Args:
        need: What the caller is looking for, in its own words. Not a query —
            the scout writes those.

    Returns:
        A ``WebFindings``. Sources without a real URL (``_is_real_url``)
        are dropped. On any failure it comes back empty with the reason as
        its summary: a broken web
        search must cost the answer its web grounding, never the answer. A
        vendor with no provider-side search returns empty the same way, and
        without spending a request.
    """
    if not factory.supports_web_search(AGENT_ID):
        vendor = factory.agent_entry(AGENT_ID).provider
        log.info("web scout disabled: %r has no provider-side web search", vendor)
        return WebFindings(
            summary=(
                f"Web search is unavailable — the {vendor} model this runs on has no "
                "web search. The answer is grounded in the other sources only."
            ),
            sources=[],
        )
    try:
        # `capabilities=`, not `tools=`: the search runs provider-side and never
        # reaches this process, so PydanticAI attaches it as a capability of the
        # model rather than as a function it can call. It must be the
        # `capabilities.WebSearch` wrapper and NOT a bare
        # `native_tools.WebSearchTool` — a bare one is accepted and then silently
        # dropped, leaving an agent that is prompted to search the web and has no
        # way to (caught by mypy, then confirmed against the resolved native-tool
        # list). Passed per run, like the model, so switching this agent's vendor
        # in settings re-decides the capability instead of keeping the boot-time
        # answer forever.
        result = await agent.run(
            need,
            model=factory.model_for(AGENT_ID),
            capabilities=[WebSearch(max_uses=int(BUDGETS["max_uses"]))],
        )
    except Exception as exc:
        log.warning("web scout failed for %r: %s", need, exc, exc_info=True)
        return WebFindings(summary=f"Web search failed: {exc}", sources=[])
    findings = result.output
    return WebFindings(
        summary=findings.summary.strip(),
        sources=_real_sources(findings.sources),
    )
