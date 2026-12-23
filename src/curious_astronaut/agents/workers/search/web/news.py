"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The web scout's news run (v10.3.0): what the web said, inside a date
window, about a paper and the problem it works on (and, when the window has
a briefing, about its themes), for the Frontier card's **In the news** tab.

The scout's own agent can't do this as is: its findings carry no dates, and
the tab shows only dated news inside the window (Patrick, 2026-12-22), so
every item here carries the date its page states. It is the scout's model
and the scout's honesty rules, with a prompt and an output of its own, and
its own budget (``news_searches`` on the web scout's entry: news digs
further than an answer's grounding, which waits on it).

**Code checks what comes back**, as the scout does and more: a placeholder
URL or a paper's own page (academic search has those) is dropped, and so is
an item with no full date, a date outside the window, or a URL already
listed. A vendor with no provider-side search is never called: the caller
asks :func:`can_search` first.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import re
from datetime import date

from pydantic import BaseModel, ConfigDict
from pydantic_ai import Agent, NativeOutput

from .... import factory, prompts, streams
from .config import AGENT_ID
from .main import _is_paper_page, _is_real_url, _web_search

log = logging.getLogger(__name__)

#: The most items one run keeps, newest first.
MAX_ITEMS = 12

#: The searches one run may make when the entry doesn't say.
DEFAULT_SEARCHES = 4

#: A full date, as the prompt asks for it.
_DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")

SYSTEM_PROMPT = (
    "You search the web for NEWS in a research field within a date window, "
    "for a reader keeping up with it. You are given a paper, the window, the "
    "titles of the newest papers around it (what the field is working on "
    "right now), and sometimes a few themes those papers fall into.\n\n"
    "The field is the point, not the paper alone. Coverage of one paper "
    "mostly comes out when it is released, often long before the window, "
    "so news about the paper itself inside the window is rare. News about "
    "its FIELD inside the window almost always exists: lab and company "
    "announcements, blog posts, release notes, talks, interviews, press and "
    "magazine coverage, benchmark results, a claimed result (a proof checked "
    "in Lean, a record broken) and the reaction to it, funding and products "
    "built on the work.\n\n"
    "How to search:\n"
    "- Name the field from the paper and the newest titles (e.g. 'quantum "
    "error correction', 'offline reinforcement learning'), and search it "
    "with the window's month and year in the query ('quantum error "
    "correction news December 2026'). Try the field's main labs, companies "
    "and outlets too.\n"
    "- Search each theme you are given the same way.\n"
    "- Search the paper by name once, for anything about it inside the "
    "window.\n"
    "- Use every search you have. A search that brings back only older "
    "pages is a reason to search again, more narrowly in time.\n\n"
    "Papers themselves are NOT news here: the reader has academic search for "
    "those, so never list a paper's own page (arXiv, OpenReview, a "
    "publisher's article page, a proceedings site).\n\n"
    "Return up to twelve items, newest first, each with:\n"
    "- title: the page's own title.\n"
    "- url: its real URL, a page you actually retrieved.\n"
    "- published: the date THE PAGE STATES it was published, as YYYY-MM-DD. "
    "Only a date the page itself gives: never guess one, never use today's, "
    "never the date of the work it covers. No stated day, leave it out.\n"
    "- source: who published it (the lab, the outlet, the blog), as the page "
    "names it.\n"
    "- note: one or two sentences on what THIS page reports, dates stated "
    "plainly, and its status as the page describes it (announced, claimed, "
    "contested, confirmed).\n"
    "- topic: 'paper' when it is about the paper or its field in general, "
    "else the theme it is about, spelled exactly as given.\n\n"
    "Only items published inside the window. Report claims as claims: "
    "whether one holds up is for the reader to judge, and they can only "
    "judge what you pass on. Never state anything the pages don't support."
)


class NewsItem(BaseModel):
    """One page of news, as the model reports it."""

    model_config = ConfigDict(extra="forbid")

    title: str
    url: str
    #: YYYY-MM-DD, as the page states it.
    published: str
    source: str
    note: str
    #: ``paper``, or one of the themes it was given.
    topic: str


class NewsFindings(BaseModel):
    """The news run's structured output."""

    model_config = ConfigDict(extra="forbid")

    items: list[NewsItem]


class Target(BaseModel):
    """What to look for: the paper, its window, the newest papers around it
    (what the field is doing now), and the briefing's themes.
    """

    title: str
    since: str
    until: str
    #: The window's newest papers' titles: they name the field as it is now,
    #: which a paper's own title, often years old, doesn't (v10.3.0 review:
    #: given the title alone, the model searched the paper and found only its
    #: release coverage, long before the window).
    recent: list[str] = []
    themes: list[str] = []


# The model comes per run (`factory.model_for`), as the scout's does; native
# output for the same reason (see main.py).
agent: Agent[None, NewsFindings] = Agent(
    output_type=NativeOutput(NewsFindings),
    instructions=[SYSTEM_PROMPT, prompts.today],
)


def can_search() -> bool:
    """Whether the news run can search at all: a model set up, on a vendor
    with provider-side search.

    Returns:
        True when both hold.
    """
    return factory.agent_ready(AGENT_ID) and factory.supports_web_search(AGENT_ID)


def searches() -> int:
    """The searches one news run may make: ``news_searches`` on the web
    scout's entry.

    Read per run, so a Settings change takes without a restart.

    Returns:
        The budget, at least 1.
    """
    extras = factory.agent_entry(AGENT_ID).extras
    return max(1, int(extras.get("news_searches", DEFAULT_SEARCHES)))


def _prompt(target: Target) -> str:
    """The run's request: the paper, the window, and any themes.

    Args:
        target: What to look for.

    Returns:
        The prompt.
    """
    lines = [
        f"Paper: {target.title}",
        f"Window: {target.since} to {target.until} (both days included)",
    ]
    if target.recent:
        lines.append("The newest papers around it, in the window:")
        lines.extend(f"- {title}" for title in target.recent)
    if target.themes:
        lines.append("Themes the window's papers fall into:")
        lines.extend(f"- {theme}" for theme in target.themes)
    return "\n".join(lines)


def verify(findings: NewsFindings, target: Target) -> list[NewsItem]:
    """Keep the items the tab can stand behind, newest first.

    Args:
        findings: What the model returned.
        target: What it was asked for (the window and the themes).

    Returns:
        Items with a real, non-paper URL, a full date inside the window,
        each URL once, a topic that is ``paper`` or a given theme (anything
        else reads as ``paper``), at most :data:`MAX_ITEMS`.
    """
    themes = set(target.themes)
    kept: list[NewsItem] = []
    seen: set[str] = set()
    for item in findings.items:
        url = item.url.strip()
        published = item.published.strip()
        if not _is_real_url(url) or _is_paper_page(url):
            log.info("news: dropped %r (not a news page)", url)
            continue
        if not _DAY.match(published) or not _is_day(published):
            log.info("news: dropped %r (no full date: %r)", url, published)
            continue
        if not target.since <= published <= target.until:
            log.info("news: dropped %r (dated %s, outside the window)", url, published)
            continue
        if url in seen:
            continue
        seen.add(url)
        topic = item.topic.strip()
        kept.append(item.model_copy(update={
            "url": url,
            "published": published,
            "title": item.title.strip() or url,
            "source": item.source.strip(),
            "note": item.note.strip(),
            "topic": topic if topic in themes else "paper",
        }))
    kept.sort(key=lambda item: item.published, reverse=True)
    log.info("news: %d of %d item(s) kept for %s to %s", len(kept), len(findings.items),
             target.since, target.until)
    return kept[:MAX_ITEMS]


def _is_day(text: str) -> bool:
    """Whether YYYY-MM-DD names a real day (no 2026-02-30).

    Args:
        text: The date.

    Returns:
        True for a real calendar day.
    """
    try:
        date.fromisoformat(text)
    except ValueError:
        return False
    return True


async def _find(target: Target) -> NewsFindings:
    """Run the search.

    Args:
        target: What to look for.

    Returns:
        The model's findings, unchecked.
    """
    model = factory.model_for(AGENT_ID)
    # Through `_web_search`: a Gemini model can't apply the budget, and
    # pydantic-ai 2.83+ refuses the search outright when it's sent (v10.3.1).
    result = await agent.run(
        _prompt(target), model=model, capabilities=[_web_search(model, searches())]
    )
    return result.output


def find(target: Target) -> list[NewsItem]:
    """The window's news, checked (see :func:`verify`).

    Args:
        target: The paper, its window and the briefing's themes.

    Returns:
        The items kept, newest first.

    Raises:
        Exception: Model failures propagate: the caller says so, rather than
            showing an empty tab as if the web had nothing.
    """
    return verify(streams.run(_find(target)), target)
