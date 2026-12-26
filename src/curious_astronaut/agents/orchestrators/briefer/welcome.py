"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Welcome back's recap (Nova keeps watch, v10.16.0), a briefer job since
v10.23.0 (Patrick, 2026-12-25: one agent writes Sentinel's prose), on the
model of the agent that asks (Sentinel's):
given how long the reader was away and, for the explorations they used
last, what they did there, where they stopped and what Sentinel found
meanwhile, write a summary of each exploration and a recap across them,
and choose, from a numbered list, the step to start with.
Only ever chooses among the steps it's given (each of them something the
app can take the reader to); ``services/watch/welcome`` works one out
without a model, and falls back to it when this call fails.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging

from pydantic import BaseModel, ConfigDict
from pydantic_ai import Agent

from ... import factory, prompts, streams

log = logging.getLogger(__name__)

#: The most characters of the recap it writes.
LINE_CHARS = 600

#: The most characters of one exploration's summary.
SUMMARY_CHARS = 500

WELCOME_PROMPT = (
    "You are Nova, a research companion, welcoming a reader back to the app "
    "after some days away. You are given how long they were away and, for each "
    "of the explorations they worked in last (numbered, the most recent first): "
    "what its seed paper is about, how long ago they last used it, what they did "
    "there (papers open, chats and the questions they last asked, a course's "
    "progress, notes and notebooks edited), where they stopped, and the papers "
    "your watch found while they were gone. You are also given a numbered list "
    "of next steps the app can take them to.\n\n"
    "Write three things, in the second person, plain and specific (name the "
    "papers, lessons, questions and files):\n"
    "1. For each exploration, a summary of two or three sentences, under 60 "
    "words: what they were working on there and how far they got, and what's "
    "new for it only if anything is. When little is recorded, one sentence is "
    "enough: never pad, and never guess at what they were doing. Give each its "
    "exploration's number.\n"
    "2. A recap of two or three sentences, under 70 words, across all of them: "
    "the thread that ties their recent work together if there is one, and the "
    "one step that would best get them going again, and why.\n"
    "3. That step's number.\n"
    "Don't open with a greeting (the dialog already says Welcome back), don't "
    "list every step, and say only what the facts given support."
)


class Step(BaseModel):
    """One next step the app can take the reader to."""

    model_config = ConfigDict(extra="forbid")

    text: str


class Place(BaseModel):
    """One exploration's part of the return: what it's about, what the reader
    did there, where they stopped, what's new.
    """

    model_config = ConfigDict(extra="forbid")

    exploration: str
    last_used_days: int = 0
    about: str = ""
    did: list[str] = []
    stopped: list[str]
    new: list[str]


class Return(BaseModel):
    """The return: how long away, and each exploration's part."""

    model_config = ConfigDict(extra="forbid")

    away_days: int
    places: list[Place]


class Summary(BaseModel):
    """One exploration's summary, by its number."""

    model_config = ConfigDict(extra="forbid")

    exploration_number: int
    text: str


class Draft(BaseModel):
    """The model's recap, summaries and choice, unverified."""

    model_config = ConfigDict(extra="forbid")

    summaries: list[Summary] = []
    recap: str
    number: int


class Choice(BaseModel):
    """A verified choice: the step's index (from 0), the recap to show, and
    each exploration's summary by its index (from 0).
    """

    model_config = ConfigDict(extra="forbid")

    index: int
    line: str
    summaries: dict[int, str] = {}


welcome_agent: Agent[None, Draft] = Agent(
    output_type=Draft, instructions=[WELCOME_PROMPT, prompts.today]
)


def _prompt(back: Return, steps: list[Step]) -> str:
    """The prompt: the return's facts, then the numbered steps.

    Args:
        back: The return.
        steps: The steps to choose among.

    Returns:
        The prompt.
    """
    parts = [f"Away: {back.away_days} days"]
    for number, place in enumerate(back.places, 1):
        did = "\n".join(f"- {line}" for line in place.did) or "- nothing recorded"
        stopped = "\n".join(f"- {line}" for line in place.stopped) or "- nothing recorded"
        new = "\n".join(f"- {line}" for line in place.new) or "- nothing"
        about = f"About: {place.about}\n" if place.about else ""
        parts.append(f"Exploration {number}: “{place.exploration}” (last used "
                     f"{place.last_used_days} days ago)\n{about}What they did there:\n{did}\n"
                     f"Where they stopped:\n{stopped}\nFound while they were away:\n{new}")
    numbered = "\n".join(f"[{number}] {step.text}" for number, step in enumerate(steps, 1))
    parts.append(f"Next steps:\n{numbered}")
    return "\n\n".join(parts)


def _trim(text: str, limit: int) -> str:
    """Text on one line, cut to ``limit`` characters.

    Args:
        text: The text.
        limit: The most characters.

    Returns:
        The line.
    """
    line = " ".join(text.split())
    return line if len(line) <= limit else line[: limit - 1].rstrip() + "…"


def verify(draft: Draft, count: int, places: int = 0) -> Choice | None:
    """Check the model's choice against the steps it was given.

    A summary for an exploration it wasn't given, or an empty one, is dropped.

    Args:
        draft: The model's output.
        count: How many steps it was given.
        places: How many explorations it was given.

    Returns:
        The choice, its recap trimmed to ``LINE_CHARS``; None when it chose
        a step it wasn't given or wrote nothing.
    """
    line = " ".join(draft.recap.split())
    if not 1 <= draft.number <= count or not line:
        log.warning("sentinel: welcome chose [%s] of %d", draft.number, count)
        return None
    summaries = {summary.exploration_number - 1: _trim(summary.text, SUMMARY_CHARS)
                 for summary in draft.summaries
                 if 1 <= summary.exploration_number <= places and summary.text.strip()}
    return Choice(index=draft.number - 1, line=_trim(line, LINE_CHARS), summaries=summaries)


async def _choose(back: Return, steps: list[Step], agent_id: str) -> Choice | None:
    """The call and the check, on the agent loop.

    Args:
        back: The return.
        steps: The steps.
        agent_id: The agent whose model writes it.

    Returns:
        The verified choice, or None.
    """
    result = await welcome_agent.run(_prompt(back, steps), model=factory.model_for(agent_id))
    return verify(result.output, len(steps), len(back.places))


def choose(back: Return, steps: list[Step], agent_id: str) -> Choice | None:
    """A recap for a reader coming back, and the step to start with.

    Args:
        back: The return.
        steps: The steps the app can take them to, best guess first.
        agent_id: The agent whose model writes it (Sentinel's).

    Returns:
        The verified choice; None, with no call, when there are no steps,
        and when the model chose badly.

    Raises:
        Exception: Model failures propagate.
    """
    if not steps:
        return None
    return streams.run(_choose(back, steps, agent_id))
