"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Sentinel (Nova keeps watch, v10.10.0): from the new papers around an
exploration's papers, the few that matter to its reader, each with a line
on why.

The caller (``services/watch``) gathers the candidates with Frontier's
engine and shortlists them for free (how many of the reader's papers each
is tied to, then how alike it reads); Sentinel's model picks among the
numbered shortlist, and code checks the picks (``verify``): a number it
wasn't given, or one already picked, is dropped, a why is trimmed, and at
most the number asked for are kept. No candidates means no call. Model
failures propagate (the watch logs them and keeps the free ranking).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging

from pydantic import BaseModel, ConfigDict
from pydantic_ai import Agent

from ... import factory, prompts, streams
from .config import AGENT_ID, MAX_CANDIDATES, SUMMARY_CHARS, SYSTEM_PROMPT, WHY_CHARS

log = logging.getLogger(__name__)


class Target(BaseModel):
    """The exploration watched: its name and the papers its reader reads."""

    model_config = ConfigDict(extra="forbid")

    name: str
    papers: list[str]


class Candidate(BaseModel):
    """One new paper, as Sentinel reads it."""

    model_config = ConfigDict(extra="forbid")

    title: str
    ties: list[str]
    venue: str | None = None
    pub_date: str | None = None
    summary: str | None = None


class DraftPick(BaseModel):
    """One pick, as the model returns it."""

    model_config = ConfigDict(extra="forbid")

    number: int
    why: str


class Draft(BaseModel):
    """The model's structured output, unverified."""

    model_config = ConfigDict(extra="forbid")

    picks: list[DraftPick]


class Pick(BaseModel):
    """A verified pick: the candidate's index (from 0) and why it matters."""

    model_config = ConfigDict(extra="forbid")

    index: int
    why: str


# No model at construction: each run passes `factory.model_for`, so a blank
# key fails on the call, not on import.
sentinel_agent: Agent[None, Draft] = Agent(
    output_type=Draft, instructions=[SYSTEM_PROMPT, prompts.today]
)


def _prompt(target: Target, candidates: list[Candidate], picks: int) -> str:
    """The prompt: the exploration, its papers, and the numbered candidates.

    Args:
        target: The exploration.
        candidates: The shortlist, at most ``MAX_CANDIDATES``.
        picks: The most picks to return.

    Returns:
        The prompt.
    """
    reading = "\n".join(f"- {title}" for title in target.papers)
    blocks = []
    for number, candidate in enumerate(candidates, start=1):
        head = f"[{number}] {candidate.title}"
        facts = ", ".join(part for part in (candidate.venue, candidate.pub_date) if part)
        lines = [head + (f" ({facts})" if facts else ""),
                 "  Tied to: " + "; ".join(candidate.ties)]
        if candidate.summary:
            lines.append("  " + candidate.summary[:SUMMARY_CHARS])
        blocks.append("\n".join(lines))
    return (f"Exploration: {target.name}\n\nThe papers the reader has been reading:\n{reading}"
            f"\n\nPick at most {picks}.\n\nNew papers:\n\n" + "\n\n".join(blocks))


def verify(draft: Draft, count: int, picks: int) -> list[Pick]:
    """Check the model's picks against the candidates it was given.

    Args:
        draft: The model's output.
        count: How many candidates it was given.
        picks: The most picks to keep.

    Returns:
        The picks of real candidates, each once, in the model's order, at
        most ``picks``, each why trimmed to ``WHY_CHARS``.
    """
    kept: list[Pick] = []
    seen: set[int] = set()
    for draft_pick in draft.picks:
        if not 1 <= draft_pick.number <= count:
            log.warning("sentinel: picked [%s], which it wasn't given", draft_pick.number)
            continue
        if draft_pick.number in seen:
            continue
        seen.add(draft_pick.number)
        why = " ".join(draft_pick.why.split())
        if len(why) > WHY_CHARS:
            why = why[: WHY_CHARS - 1].rstrip() + "…"
        kept.append(Pick(index=draft_pick.number - 1, why=why))
    return kept[:picks]


async def _pick(target: Target, candidates: list[Candidate], picks: int) -> list[Pick]:
    """The call and the check, on the agent loop.

    Args:
        target: The exploration.
        candidates: The shortlist.
        picks: The most picks to keep.

    Returns:
        The verified picks.
    """
    result = await sentinel_agent.run(_prompt(target, candidates, picks),
                                      model=factory.model_for(AGENT_ID))
    return verify(result.output, len(candidates), picks)


def pick(target: Target, candidates: list[Candidate], picks: int) -> list[Pick]:
    """The candidates that matter to the exploration's reader.

    Args:
        target: The exploration.
        candidates: The shortlist, best first; past ``MAX_CANDIDATES`` are
            ignored.
        picks: The most picks to return.

    Returns:
        The verified picks; none, with no model call, when there are no
        candidates.

    Raises:
        Exception: Model failures propagate.
    """
    shortlist = candidates[:MAX_CANDIDATES]
    if not shortlist or picks <= 0:
        return []
    return streams.run(_pick(target, shortlist, picks))


def ready() -> bool:
    """Whether Sentinel's model can run (else the watch keeps its free ranking).

    Returns:
        True when the agent's vendor is set up.
    """
    return factory.agent_ready(AGENT_ID)
