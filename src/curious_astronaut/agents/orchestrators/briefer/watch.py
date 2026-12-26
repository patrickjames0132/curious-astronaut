"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Sentinel's weekly briefing (Nova keeps watch, stage 3, v10.23.0), two
briefer jobs on the model of the agent that asks (Sentinel's):

- :func:`digest`, one per watched exploration after a check: what came out
  around the reader's papers in the window, from the check's shortlist (up
  to 30 papers), the ones Sentinel picked marked, summarized and grouped
  into themes, every citation and theme member a real paper. The same
  writing and the same check as Frontier's briefing (``main.verify``), with
  a prompt for an exploration rather than one paper.
- :func:`overview`, once per check: a few sentences across every
  exploration's briefing, the inbox's top line.
- :func:`news`, one per exploration with news: a sentence or two over what
  the web said in the window, atop the message's In the news tab (Patrick,
  2026-12-25: "add a short briefing over the news").
- :func:`picks`, one per exploration with picks: a sentence or two on why
  Sentinel picked them for the reader, atop Picked for you (2026-12-26).

**Decided with Patrick (2026-12-24):** the week's shortlist, not only the
picks; written after every check; on Sentinel's model; shown atop the inbox
(the overview) and atop each exploration's group (its briefing), as Welcome
back lays out its recap.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging

from pydantic import BaseModel, ConfigDict
from pydantic_ai import Agent

from ... import factory, prompts, streams
from .config import ABSTRACT_CHARS
from .main import _CITATION, Briefing, BriefPaper, Draft, verify

log = logging.getLogger(__name__)

#: The most themes one exploration's briefing returns: it sits in the inbox.
DIGEST_THEMES = 4

#: The most characters of the overview.
OVERVIEW_CHARS = 700

# The news line's cut, in characters: a sentence or two.
NEWS_CHARS = 400

DIGEST_PROMPT = (
    "You write the weekly briefing for a reader keeping watch over one of "
    "their research explorations: the papers they've been reading, and what "
    "came out around them in a window of time. You are given the "
    "exploration's name, the papers in it, the window, and the window's new "
    "papers as a numbered list, each marked as one that CITES the reader's "
    "papers or one RELATED to their newest citers, with its title, venue, "
    "citation count and a summary. Papers marked PICKED are the few the "
    "reader's watch flagged as mattering most.\n\n"
    "Return:\n"
    "- summary: one short paragraph, under 120 words, in the voice of a good "
    "lecturer talking to one student: where the field went around their "
    "papers this window, what is new, and why the PICKED papers matter. "
    "Concrete, not a list of titles. Cite every claim inline with the "
    "papers' numbers in square brackets, as [3] or [3][7]. Use only what the "
    "summaries say; never add a result, a number or a claim of your own.\n"
    "- themes: the papers grouped into the directions the window took, each "
    "with a label (at most 6 words, plain and specific), a one-sentence "
    "summary grounded in its papers, and paper_numbers: every paper in it.\n\n"
    f"At most {DIGEST_THEMES} themes, the biggest first. A paper belongs to "
    "at most one theme; leave a paper out rather than force it in. Narrate "
    "the papers, never the list. Plain text: you may bold a paper's or a "
    "method's name as **name**, and use no other Markdown."
)

OVERVIEW_PROMPT = (
    "You write the top line of a reader's weekly research inbox. You are "
    "given each of their explorations' briefings for the week, with the "
    "papers their watch flagged. Write two or three plain sentences, under "
    "70 words, in the second person: the week across all of them, naming "
    "the explorations, what stands out, and where to look first. No "
    "citations, no greeting, and only what the briefings say. Plain text: "
    "you may bold an exploration's name as **name**, and use no other "
    "Markdown."
)


NEWS_PROMPT = (
    "You write the line atop the news in a reader's weekly research inbox, "
    "for one of their explorations. You are given the exploration and the "
    "week's news items (each a title, its source and a note). Write one or "
    "two plain sentences, under 50 words: what the news says this week, as "
    "it bears on the exploration. No citations, no greeting, only what the "
    "items say, and no Markdown."
)


PICKS_PROMPT = (
    "You write the line atop the papers Sentinel picked for a reader in their "
    "research inbox, for one of their explorations. You are given the "
    "exploration and the picks (each a title, and Sentinel's reason it "
    "matters to the reader). Write one or two plain sentences, under 50 "
    "words, addressed to the reader: why these were picked for them, drawing "
    "the reasons together (what they bear on in the reader's work), not a "
    "summary of the papers. No citations, no greeting, only what the reasons "
    "say, and no Markdown."
)


class PickedPaper(BaseModel):
    """A pick, as the picks line reads it."""

    model_config = ConfigDict(extra="forbid")

    title: str
    why: str


class NewsItem(BaseModel):
    """A news item, as the news line reads it."""

    model_config = ConfigDict(extra="forbid")

    title: str
    source: str
    note: str


class Exploration(BaseModel):
    """The exploration a briefing is for: its name, papers and window."""

    model_config = ConfigDict(extra="forbid")

    name: str
    papers: list[str]
    since: str
    until: str


class Part(BaseModel):
    """One exploration's part of the overview."""

    model_config = ConfigDict(extra="forbid")

    exploration: str
    summary: str
    picked: list[str] = []


class OverviewDraft(BaseModel):
    """The overview, as the model returns it."""

    model_config = ConfigDict(extra="forbid")

    summary: str


digest_agent: Agent[None, Draft] = Agent(
    output_type=Draft, instructions=[DIGEST_PROMPT, prompts.today]
)
overview_agent: Agent[None, OverviewDraft] = Agent(
    output_type=OverviewDraft, instructions=[OVERVIEW_PROMPT, prompts.today]
)
news_agent: Agent[None, OverviewDraft] = Agent(
    output_type=OverviewDraft, instructions=[NEWS_PROMPT, prompts.today]
)

picks_agent: Agent[None, OverviewDraft] = Agent(
    output_type=OverviewDraft, instructions=[PICKS_PROMPT, prompts.today]
)


def _paper_line(number: int, paper: BriefPaper, picked: bool) -> str:
    """One numbered paper, as the digest's prompt lists it.

    Args:
        number: Its number, from 1.
        paper: The paper.
        picked: Sentinel picked it.

    Returns:
        The line.
    """
    kind = "RELATED" if paper.relation == "related" else "CITES"
    facts = ", ".join(part for part in (
        paper.pub_date, paper.venue,
        f"{paper.citation_count} citations" if paper.citation_count is not None else None,
    ) if part)
    text = paper.tldr or (paper.abstract or "")[:ABSTRACT_CHARS] or "(no summary)"
    mark = " | PICKED" if picked else ""
    return f"[{number}] {kind}{mark} | {paper.title} ({facts}) -- {text}"


def _digest_prompt(exploration: Exploration, papers: list[BriefPaper], picked: set[str]) -> str:
    """The digest's prompt.

    Args:
        exploration: The exploration and window.
        papers: The window's papers.
        picked: The ids Sentinel picked.

    Returns:
        The prompt.
    """
    own = "\n".join(f"- {title}" for title in exploration.papers) or "- (none named)"
    listed = "\n".join(_paper_line(number, paper, paper.id in picked)
                       for number, paper in enumerate(papers, 1))
    return (f"Exploration: {exploration.name}\nIts papers:\n{own}\n"
            f"Window: {exploration.since} to {exploration.until}\n\nNew papers:\n{listed}")


async def _digest(exploration: Exploration, papers: list[BriefPaper], picked: set[str],
                  agent_id: str) -> Briefing:
    """The call and the check, on the agent loop.

    Args:
        exploration: The exploration and window.
        papers: The window's papers.
        picked: The ids Sentinel picked.
        agent_id: The agent whose model writes it.

    Returns:
        The verified briefing, at most :data:`DIGEST_THEMES` themes.
    """
    result = await digest_agent.run(_digest_prompt(exploration, papers, picked),
                                    model=factory.model_for(agent_id))
    briefing = verify(result.output, papers)
    return briefing.model_copy(update={"themes": briefing.themes[:DIGEST_THEMES]})


def digest(exploration: Exploration, papers: list[BriefPaper], picked: set[str],
           agent_id: str) -> Briefing:
    """One exploration's weekly briefing.

    Args:
        exploration: The exploration, its papers and the window.
        papers: The check's shortlist, best first.
        picked: The ids of the papers Sentinel picked.
        agent_id: The agent whose model writes it (Sentinel's).

    Returns:
        The verified briefing (``main.verify``); an empty one, with no call,
        for no papers.

    Raises:
        Exception: Model failures propagate.
    """
    if not papers:
        return Briefing(summary="", sources={}, themes=[], read=0)
    return streams.run(_digest(exploration, papers, picked, agent_id))


def _overview_prompt(parts: list[Part]) -> str:
    """The overview's prompt: each exploration's briefing, citations dropped.

    Args:
        parts: The briefings.

    Returns:
        The prompt.
    """
    blocks = []
    for part in parts:
        text = " ".join(_CITATION.sub("", part.summary).split())
        flagged = "; ".join(part.picked) or "none"
        blocks.append(f"Exploration “{part.exploration}”\nBriefing: {text}\nFlagged: {flagged}")
    return "\n\n".join(blocks)


async def _overview(parts: list[Part], agent_id: str) -> str:
    """The call, on the agent loop.

    Args:
        parts: The briefings.
        agent_id: The agent whose model writes it.

    Returns:
        The overview, on one line, trimmed.
    """
    result = await overview_agent.run(_overview_prompt(parts), model=factory.model_for(agent_id))
    line = " ".join(_CITATION.sub("", result.output.summary).split())
    return line if len(line) <= OVERVIEW_CHARS else line[: OVERVIEW_CHARS - 1].rstrip() + "…"


def overview(parts: list[Part], agent_id: str) -> str:
    """The week across every exploration's briefing.

    Args:
        parts: Each exploration's briefing and what Sentinel picked.
        agent_id: The agent whose model writes it (Sentinel's).

    Returns:
        A few sentences; empty, with no call, for no briefings.

    Raises:
        Exception: Model failures propagate.
    """
    parts = [part for part in parts if part.summary.strip()]
    if not parts:
        return ""
    return streams.run(_overview(parts, agent_id))


async def _news(exploration: str, items: list[NewsItem], agent_id: str) -> str:
    """The call, on the agent loop.

    Args:
        exploration: The exploration's name.
        items: The week's news.
        agent_id: The agent whose model writes it.

    Returns:
        The line, plain and trimmed.
    """
    lines = "\n".join(f"- {item.title} ({item.source}): {item.note}" for item in items)
    result = await news_agent.run(f"Exploration “{exploration}”\nNews:\n{lines}",
                                  model=factory.model_for(agent_id))
    line = " ".join(_CITATION.sub("", result.output.summary).replace("**", "").split())
    return line if len(line) <= NEWS_CHARS else line[: NEWS_CHARS - 1].rstrip() + "…"


def news(exploration: str, items: list[NewsItem], agent_id: str) -> str:
    """A sentence or two over the week's news, for one exploration.

    Args:
        exploration: The exploration's name.
        items: The week's news.
        agent_id: The agent whose model writes it (Sentinel's).

    Returns:
        The line; empty, with no call, for no news.

    Raises:
        Exception: Model failures propagate.
    """
    if not items:
        return ""
    return streams.run(_news(exploration, items, agent_id))


async def _picks(exploration: str, picks: list[PickedPaper], agent_id: str) -> str:
    """The call, on the agent loop.

    Args:
        exploration: The exploration's name.
        picks: Sentinel's picks.
        agent_id: The agent whose model writes it.

    Returns:
        The line, plain and trimmed.
    """
    lines = "\n".join(f"- {pick.title}: {pick.why}" for pick in picks)
    result = await picks_agent.run(f"Exploration “{exploration}”\nPicked:\n{lines}",
                                   model=factory.model_for(agent_id))
    line = " ".join(_CITATION.sub("", result.output.summary).replace("**", "").split())
    return line if len(line) <= NEWS_CHARS else line[: NEWS_CHARS - 1].rstrip() + "…"


def picks(exploration: str, picked: list[PickedPaper], agent_id: str) -> str:
    """A sentence or two over Sentinel's picks, atop Picked for you (v10.23.0,
    Patrick, 2026-12-26: the themes and the news had their grey line, the
    picks none).

    Args:
        exploration: The exploration's name.
        picked: The picks, each with why.
        agent_id: The agent whose model writes it (Sentinel's).

    Returns:
        The line; empty, with no call, for no picks.

    Raises:
        Exception: Model failures propagate.
    """
    if not picked:
        return ""
    return streams.run(_picks(exploration, picked, agent_id))
