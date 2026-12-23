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
Anthropic. Elsewhere (Google, OpenAI) the vendor has no such limit, so the
model sets its own pace: the limit is sent only to a model that can apply it
(``_web_search``). Until pydantic-ai 2.83 it was sent to every model and
quietly dropped where unsupported; 2.83 refuses the whole search instead,
which left every Gemini web search empty (2026-12-22).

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
from pydantic_ai.native_tools import WebSearchTool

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


class WebReport(WebFindings):
    """What ``scout`` hands back: the findings, with paper pages set apart.

    Not the model's output schema (that is ``WebFindings``): ``paper_leads``
    is filled by ``scout`` itself, from the paper pages it took out of
    ``sources`` (v9.60.0).
    """

    #: Titles of the papers whose own pages the search returned. Academic
    #: search finds these properly, so they are leads for it, not citations.
    paper_leads: list[str] = []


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


#: Hosts that serve papers themselves: preprint servers, review sites,
#: proceedings, publishers' article pages and paper indexes. A hit on one is
#: a paper the academic search already covers (S2/OpenAlex), with a graph
#: node, a reader and a citation count behind it, so as a web citation it is
#: a worse copy of a result the researcher can get properly. Matched on the
#: host and every parent domain, so ``export.arxiv.org`` counts as arXiv.
#: Publishers that also run news and blogs (nature.com, science.org) are
#: left off: their journalism is exactly what the web is for.
_PAPER_HOSTS = frozenset(
    {
        "arxiv.org",
        "alphaxiv.org",
        "biorxiv.org",
        "medrxiv.org",
        "chemrxiv.org",
        "ssrn.com",
        "openreview.net",
        "aclanthology.org",
        "proceedings.neurips.cc",
        "papers.nips.cc",
        "neurips.cc",
        "proceedings.mlr.press",
        "jmlr.org",
        "openaccess.thecvf.com",
        "ojs.aaai.org",
        "ijcai.org",
        "dl.acm.org",
        "ieeexplore.ieee.org",
        "link.springer.com",
        "sciencedirect.com",
        "onlinelibrary.wiley.com",
        "tandfonline.com",
        "pubsonline.informs.org",
        "academic.oup.com",
        "journals.aps.org",
        "iopscience.iop.org",
        "pubmed.ncbi.nlm.nih.gov",
        "pmc.ncbi.nlm.nih.gov",
        "europepmc.org",
        "semanticscholar.org",
        "openalex.org",
        "doi.org",
        "researchgate.net",
        "scholar.google.com",
        "paperswithcode.com",
    }
)

#: Paper pages that live under a path on a general host.
_PAPER_PATHS = (("huggingface.co", "/papers/"), ("ncbi.nlm.nih.gov", "/pmc/"))


def _is_paper_page(url: str) -> bool:
    """Whether a URL is a paper's own page rather than a page about one.

    Args:
        url: A real URL (``_is_real_url``).

    Returns:
        True when its host, or a parent domain of it, is in ``_PAPER_HOSTS``,
        or its host and path match one of ``_PAPER_PATHS``.
    """
    parts = urlsplit(url.strip())
    host = (parts.hostname or "").lower().removeprefix("www.")
    labels = host.split(".")
    if any(".".join(labels[index:]) in _PAPER_HOSTS for index in range(len(labels) - 1)):
        return True
    return any(
        host == path_host and parts.path.startswith(prefix) for path_host, prefix in _PAPER_PATHS
    )


def _split_papers(sources: list[WebSource]) -> tuple[list[WebSource], list[str]]:
    """Set paper pages apart from the pages the web is for.

    Seen 2026-12-16: asked about decision-focused conformal prediction, the
    scout came back with two arXiv abstracts and an OpenReview page, every
    one of them a paper the researcher's academic search had already put in
    the answer's PAPERS list. The prompt steers it off papers; this is the
    guard for when it doesn't listen, and it keeps what the hit was worth,
    the paper's name, as a lead.

    Args:
        sources: Real, de-duplicated sources (``_real_sources``).

    Returns:
        The non-paper pages, in order, and the titles of the paper pages,
        each title once.
    """
    pages: list[WebSource] = []
    leads: list[str] = []
    for source in sources:
        if not _is_paper_page(source.url):
            pages.append(source)
        elif (title := source.title.strip()) and title not in leads:
            leads.append(title)
    return pages, leads


def _web_search(model: object, budget: int | None = None) -> WebSearch:
    """The web search capability, with the search budget where the model can apply it.

    ``max_uses`` is a restriction: pydantic-ai (2.83+) refuses to send the
    tool to a model that can't apply it, rather than drop it quietly, so a
    Gemini scout's every search failed. Anthropic applies it; Google and
    OpenAI have no such limit, so there the search goes without it and the
    model sets its own pace, as it did before 2.83. The news scout
    (``news.py``) attaches its search through here too.

    Args:
        model: The model the scout runs on (a stand-in without the hook, in
            tests, gets the budget).
        budget: The most searches to allow; the scout's own budget by default.

    Returns:
        The capability to attach.
    """
    if budget is None:
        budget = int(BUDGETS["max_uses"])
    unsupported = getattr(model, "unsupported_native_tool_settings", None)
    try:
        refused = unsupported(WebSearchTool(max_uses=budget)) if unsupported else frozenset()
    except NotImplementedError:  # a FallbackModel: each candidate decides; keep the budget
        refused = frozenset()
    return WebSearch() if "max_uses" in refused else WebSearch(max_uses=budget)


async def scout(need: str) -> WebReport:
    """Search the web for a stated need and report what it established.

    Args:
        need: What the caller is looking for, in its own words. Not a query —
            the scout writes those.

    Returns:
        A ``WebReport``. Sources without a real URL (``_is_real_url``)
        are dropped, and a paper's own page (``_is_paper_page``) becomes a
        title in ``paper_leads`` instead of a source. On any failure it comes back empty with the reason as
        its summary: a broken web
        search must cost the answer its web grounding, never the answer. A
        vendor with no provider-side search returns empty the same way, and
        without spending a request.
    """
    if not factory.supports_web_search(AGENT_ID):
        vendor = factory.agent_entry(AGENT_ID).provider
        log.info("web scout disabled: %r has no provider-side web search", vendor)
        return WebReport(
            summary=(
                f"Web search is unavailable — the {vendor} model this runs on has no "
                "web search. The answer is grounded in the other sources only."
            ),
            sources=[],
        )
    model = factory.model_for(AGENT_ID)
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
        result = await agent.run(need, model=model, capabilities=[_web_search(model)])
    except Exception as exc:
        log.warning("web scout failed for %r: %s", need, exc, exc_info=True)
        return WebReport(summary=f"Web search failed: {exc}", sources=[])
    findings = result.output
    pages, leads = _split_papers(_real_sources(findings.sources))
    if leads:
        log.info("web scout: %d paper page(s) set aside as leads: %r", len(leads), leads)
    return WebReport(summary=findings.summary.strip(), sources=pages, paper_leads=leads)
