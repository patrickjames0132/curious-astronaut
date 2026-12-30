"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The ranker: how foundational or advanced each concept of a Knowledge Graph
course is, as a level from 1 to ``TOP_LEVEL``.

One call over the whole course, titles and links only, so its concepts are
judged side by side; a rating per concept in calls of its own couldn't be
compared. Concepts ranked before show the level they had, as a guide: the
model keeps their order and moves them only to make room. They aren't frozen,
because a course grows downward: what a level 1 concept needs, once it is
broken down, would have nowhere lower to go (seen in the first live try).

**Code checks the numbers** (``verify``), as it does Sentinel's picks: only
concepts it was given, only levels on the scale. An answer that
leaves one out is sent back. That a concept sits above what it needs is *not*
enforced here: the links are the frontend's (``knowledge/pyramid.ts``), which
raises a concept over what it needs whatever its level says.

Model failures propagate (the route answers 502, and the pyramid keeps the
rows the links give it).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai import Agent, ModelRetry, RunContext

from ... import factory, prompts, streams
from .config import AGENT_ID, SYSTEM_PROMPT, TOP_LEVEL


class Concept(BaseModel):
    """One concept of the course, as the ranker reads it."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    needs: list[int] = Field(
        default_factory=list, description="The concepts it needs, by index in the list."
    )
    level: int | None = Field(
        default=None, ge=1, le=TOP_LEVEL, description="The level it had, when it was ranked before."
    )


class Placed(BaseModel):
    """One concept's level, as the model returns it."""

    model_config = ConfigDict(extra="forbid")

    number: int
    level: int


class Draft(BaseModel):
    """The model's structured output, unverified."""

    model_config = ConfigDict(extra="forbid")

    placed: list[Placed]


# No model at construction: each run passes `factory.model_for`, so a blank
# key fails on the call, not on import. The deps are how many
# concepts there are to place.
ranker_agent: Agent[int, Draft] = Agent(
    deps_type=int,
    output_type=Draft,
    instructions=[SYSTEM_PROMPT, prompts.today],
    retries=2,
)


def verify(draft: Draft, count: int) -> dict[int, int]:
    """Check the model's levels against the concepts it was given.

    Args:
        draft: The model's output.
        count: How many concepts it was given.

    Returns:
        Level by number: only numbers it was given, only levels on the scale,
        the first when a number comes twice.
    """
    levels: dict[int, int] = {}
    for item in draft.placed:
        if 1 <= item.number <= count and 1 <= item.level <= TOP_LEVEL:
            levels.setdefault(item.number, item.level)
    return levels


@ranker_agent.output_validator
def _places_them_all(ctx: RunContext[int], draft: Draft) -> Draft:
    """Send back an answer that leaves a concept without a level.

    Args:
        ctx: The run, whose deps are how many concepts there are.
        draft: The model's output.

    Returns:
        The output, when it places every concept.

    Raises:
        ModelRetry: Naming the concepts still to place.
    """
    missing = sorted(set(range(1, ctx.deps + 1)) - verify(draft, ctx.deps).keys())
    if missing:
        raise ModelRetry(
            f"These concepts still need a level from 1 to {TOP_LEVEL}: "
            f"{', '.join(map(str, missing))}. Return every concept."
        )
    return draft


def _prompt(paper: str, concepts: list[Concept]) -> str:
    """The prompt: the paper, and its numbered concepts with their links.

    Args:
        paper: The paper's title.
        concepts: The course's concepts.

    Returns:
        The prompt.
    """
    lines = []
    for number, concept in enumerate(concepts, start=1):
        facts = [f"was level {concept.level}" if concept.level else "new"]
        if concept.needs:
            facts.append("needs " + ", ".join(str(index + 1) for index in concept.needs))
        lines.append(f"{number}. {concept.title} ({'; '.join(facts)})")
    return f"Paper: {paper}\n\nConcepts:\n" + "\n".join(lines)


async def _rank(paper: str, concepts: list[Concept]) -> list[int]:
    """The call and the check, on the agent loop.

    Args:
        paper: The paper's title.
        concepts: The course's concepts.

    Returns:
        A level per concept, in order.
    """
    result = await ranker_agent.run(
        _prompt(paper, concepts), deps=len(concepts), model=factory.model_for(AGENT_ID)
    )
    levels = verify(result.output, len(concepts))
    return [levels[number] for number in range(1, len(concepts) + 1)]


def rank(paper: str, concepts: list[Concept]) -> list[int]:
    """Level every concept of a course.

    Args:
        paper: The paper's title.
        concepts: The course's concepts, those ranked before with the level
            they had.

    Returns:
        A level per concept, in the order given; none, with no model call,
        for no concepts.

    Raises:
        Exception: Model failures propagate.
    """
    return streams.run(_rank(paper, concepts)) if concepts else []
