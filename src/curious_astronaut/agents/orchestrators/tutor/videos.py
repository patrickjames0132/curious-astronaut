"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
A lesson's videos (v10.40.0): the tutor searches YouTube for the lesson's
idea and picks at most ``MOST`` that teach it.

* **Never a link from the model.** ``search_videos`` numbers real results
  the server fetched, and the tutor answers with numbers, so an invented
  video has nowhere to come from (Patrick, 2026-12-24).
* **After the lesson, not while it's written.** Left as one more optional
  tool, it would go unused as image search did (one lesson in four,
  ``images.py``), and it would slow every lesson down. On its own it also
  serves lessons written before it, quick ones and summaries.
* **None is a fine answer**: a narrow idea often has no good video, and a
  loosely related one is worse than nothing.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field

from pydantic import BaseModel, ConfigDict
from pydantic_ai import Agent, ModelRetry, RunContext

from ....integrations import youtube
from ... import factory, prompts, streams
from .config import AGENT_ID, VIDEOS_PROMPT
from .main import Step

log = logging.getLogger(__name__)

#: The most videos a lesson shows.
MOST = 2

#: The most searches one lesson makes: a project gets 100 a day.
SEARCHES = 2

#: How much of the lesson the tutor rereads to choose by.
LESSON_CHARS = 3000

#: The longest note kept on a video.
WHY_CHARS = 200


class VideoPick(BaseModel):
    """One video, by the number it was shown under."""

    model_config = ConfigDict(extra="forbid")

    number: int
    why: str


class VideoPicks(BaseModel):
    """The tutor's choice, best first."""

    model_config = ConfigDict(extra="forbid")

    picks: list[VideoPick]


class LessonVideo(BaseModel):
    """A chosen video: all of it a lesson keeps for good."""

    model_config = ConfigDict(extra="forbid")

    id: str
    why: str


@dataclass
class VideoDeps:
    """One run's state: what its searches found, in the order numbered."""

    searches_left: int = SEARCHES
    found: list[youtube.Video] = field(default_factory=list)


videos_agent: Agent[VideoDeps, VideoPicks] = Agent(
    output_type=VideoPicks,
    deps_type=VideoDeps,
    instructions=[VIDEOS_PROMPT, prompts.today],
)


@videos_agent.tool
def search_videos(ctx: RunContext[VideoDeps], query: str) -> str:
    """Search YouTube for videos that teach the lesson's idea.

    Args:
        ctx: The run context carrying the results so far (framework-injected).
        query: What to search for, as a student would type it. Name the field
            when the idea's own name is ambiguous ("attention mechanism
            transformers explained", not "attention").

    Returns:
        The videos, numbered, or a message when there is nothing to show.
    """
    deps = ctx.deps
    query = " ".join(query.split())
    if not query:
        return "Say what to search for."
    if deps.searches_left <= 0:
        return "No searches left: choose from what you have, or choose none."
    deps.searches_left -= 1
    known = {video.id for video in deps.found}
    fresh = [video for video in youtube.search(query) if video.id not in known]
    if not fresh:
        return "Nothing new found."
    lines = []
    for video in fresh:
        deps.found.append(video)
        views = f"{video.views:,} views" if video.views is not None else "views hidden"
        lines.append(
            f"[{len(deps.found)}] {video.title}\n    {video.channel} · "
            f"{max(1, round(video.seconds / 60))} min · {views} · {video.published}\n"
            f"    {video.description or '(no description)'}"
        )
    return "\n".join(lines)


@videos_agent.output_validator
def _searched_first(ctx: RunContext[VideoDeps], output: VideoPicks) -> VideoPicks:
    """Send an answer back when it was given without a search.

    Args:
        ctx: The run context.
        output: The answer.

    Returns:
        The answer.

    Raises:
        ModelRetry: When nothing was searched for.
    """
    if ctx.deps.searches_left == SEARCHES:
        raise ModelRetry("Call search_videos first, then choose from what it finds.")
    return output


def find_videos(item: Step, path: list[Step], lesson: str) -> list[LessonVideo]:
    """Choose the videos that go with a lesson.

    Args:
        item: The lesson's subject.
        path: The course path above it, root first.
        lesson: The lesson.

    Returns:
        At most ``MOST``, best first; empty when none teaches the idea.

    Raises:
        youtube.YouTubeError: When YouTube couldn't answer.
        Exception: Model failures propagate; the route answers 502.
    """
    deps = VideoDeps()
    course = " → ".join(step.title for step in path)
    prompt = (
        f"LESSON SUBJECT: {item.title} ({item.kind})\n\n"
        + (f"THE COURSE ABOVE IT: {course}\n\n" if course else "")
        + f"THE LESSON:\n{lesson[:LESSON_CHARS]}"
    )
    result = streams.run(videos_agent.run(prompt, deps=deps, model=factory.model_for(AGENT_ID)))
    chosen: dict[str, LessonVideo] = {}
    for pick in result.output.picks:
        if not 1 <= pick.number <= len(deps.found):
            log.warning("lesson videos %r: no video %d", item.title, pick.number)
            continue
        video = deps.found[pick.number - 1]
        why = " ".join(pick.why.split())[:WHY_CHARS]
        chosen.setdefault(video.id, LessonVideo(id=video.id, why=why))
    log.info("lesson videos %r: %d found, %d chosen", item.title, len(deps.found), len(chosen))
    return list(chosen.values())[:MOST]
