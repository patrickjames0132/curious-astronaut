"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The tutor's interactive visuals (v9.107.0, step 2 of the ticket): one call
that writes a visual for a concept in the free-form format, a TSX module
whose default export is a React component drawing its own SVG inside the
house kit (``frontend/src/visuals/house/``). It runs in a sandboxed frame
with no network, which compiles it, checks it and presses its buttons; when
it fails, the frontend sends back the attempt and what went wrong, and the
same call repairs it. The same call talks with the reader about a visual
they have seen (v10.9.0, a multi-turn chat replacing v9.108.0's one-shot
Refine): the module on screen, their message and the conversation so far.
Nova either changes the visual, answering with a sentence on what it changed
and the whole module, or answers in words with no module, for a question or
a change that makes no sense. Since v10.11.0 it can rebuild a figure:
the PNG goes as an image, with Nova's brief, on every call.

It runs on the **visualizer**'s model (v10.1.0, ``VISUALIZER_ID``), its own
entry in ``config.llm.agents``, not the tutor's: the jobs differ, and a
whole module per draft, refinement or repair makes it the course's costliest
call, so the reader can pick a model for it alone.

The prompt (``config.WIDGET_PROMPT``) carries two worked examples, the
hand-written visuals of ``frontend/src/visuals/examples/``. They live in the
frontend, where they are typechecked, linted and shown on the gallery, and
the frontend build copies their source into the bundle as ``nova-examples/``,
which is where they are read from here: the same bundle the app serves, in a
checkout and in an installed wheel alike.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from functools import cache
from pathlib import Path

from pydantic_ai import Agent, BinaryContent
from pydantic_ai.exceptions import OutputTokenLimitExceeded
from pydantic_ai.settings import ModelSettings

from ... import factory, prompts, streams
from .config import VISUALIZER_ID, WIDGET_PROMPT

log = logging.getLogger(__name__)

#: The worked examples, in the order the prompt shows them.
EXAMPLES = ("MarkovDecision.tsx", "Convolution.tsx")
#: Where the frontend build puts their source, inside the bundle.
EXAMPLES_FOLDER = "nova-examples"

#: The most of a lesson the widget call reads, in characters: the idea, not
#: the whole lesson.
LESSON_LIMIT = 4000
#: The most of a previous attempt, and of its problems, sent back for repair.
SOURCE_LIMIT = 60000
PROBLEMS_LIMIT = 4000
#: The longest message, and how many earlier turns of the conversation (each
#: cut) go along.
REQUEST_LIMIT = 1000
CONVERSATION_LIMIT = 12
TURN_EACH = 600
#: Room for a whole visual (the examples run 5,000 tokens or so) and for
#: the thinking before it: a thinking model counts its thoughts against this
#: too, and at 16,000 Gemini often spent it all before writing a line
#: (v10.15.0, Patrick: "I see this message not all the time but often").
SETTINGS = ModelSettings(max_tokens=32000)
#: How many times a call that thought past the limit is asked again: the
#: thinking varies run to run, so a second try usually fits.
LIMIT_RETRIES = 1


def examples_dir() -> Path:
    """Where the built frontend keeps the examples' source.

    Returns:
        The folder: inside the bundle ``app.py`` serves.
    """
    # Late: the app module builds the Flask app's world; this only needs a path.
    from ....app import FRONTEND_DIST

    return FRONTEND_DIST / EXAMPLES_FOLDER


def _code(text: str) -> str:
    """An example's code, without the license header the file opens with.

    Args:
        text: The file's text.

    Returns:
        Everything after its opening ``/** … */`` comment.
    """
    if text.startswith("/*"):
        text = text[text.index("*/") + 2 :]
    return text.strip()


@cache
def examples_block() -> str:
    """The worked examples, as the prompt shows them.

    Returns:
        Each example's code under a heading, read once; empty, with a
        warning, when the frontend hasn't been built.
    """
    parts = []
    for index, name in enumerate(EXAMPLES, start=1):
        source = examples_dir() / name
        if not source.is_file():
            log.warning("widget example %s missing: build the frontend", source)
            continue
        code = _code(source.read_text(encoding="utf-8"))
        parts.append(f"EXAMPLE {index} ({name}):\n```tsx\n{code}\n```")
    if not parts:
        return ""
    return "WORKED EXAMPLES, in the exact output form:\n\n" + "\n\n".join(parts)


# No model at construction: `factory.model_for` supplies it per run. Plain
# text out: a model writes code better in a fence than escaped inside JSON.
widget_agent: Agent[None, str] = Agent(
    output_type=str,
    instructions=[WIDGET_PROMPT, examples_block, prompts.today],
    model_settings=SETTINGS,
)

_FENCE = re.compile(r"```[a-zA-Z]*\n(.*?)(?:```|\Z)", re.DOTALL)


class VisualDeclined(Exception):
    """The visualizer judged the ask not worth drawing (v10.4.0).

    A concept with no idea in it or nothing to picture, or a change that
    makes no sense for the visual: the model answers ``DECLINE: <reason>``
    instead of a module (``WIDGET_PROMPT``'s DECLINING), and the route
    tells the reader why rather than forcing it into a visual.
    """

    def __init__(self, reason: str, suggestion: str | None = None) -> None:
        """Hold the reason, and what to draw instead.

        Args:
            reason: Why, in the words the reader sees.
            suggestion: A visual the model would draw instead (v10.15.0), as
                a short request the reader can send back with a button.
        """
        super().__init__(reason)
        self.reason = reason
        self.suggestion = suggestion


_DECLINE = re.compile(r"^\s*DECLINE:\s*(.+)", re.DOTALL)
"""A decline in place of a module: the line's prefix, then the reason."""
_INSTEAD = re.compile(r"\n\s*INSTEAD:\s*(.+)", re.DOTALL)
"""What a decline suggests drawing instead (v10.15.0), on a line of its own."""
#: The longest suggestion kept: a request, not a lesson.
SUGGESTION_LIMIT = 200


def declined(answer: str) -> str | None:
    """The reason, when the model declined rather than writing a module.

    Args:
        answer: What the model returned.

    Returns:
        The reason, or None when the answer is a module (a fenced block
        wins over a stray "DECLINE:" in prose).
    """
    if _FENCE.search(answer):
        return None
    found = _DECLINE.match(answer)
    if not found:
        return None
    return " ".join(_INSTEAD.split(found.group(1), maxsplit=1)[0].split())


def suggestion(answer: str) -> str | None:
    """What a decline suggests drawing instead, if it suggests anything (v10.15.0).

    Args:
        answer: What the model returned.

    Returns:
        The suggestion, as a short request; None for a module, a decline
        that suggests nothing, or an empty one.
    """
    if declined(answer) is None:
        return None
    found = _INSTEAD.search(answer)
    text = " ".join(found.group(1).split())[:SUGGESTION_LIMIT] if found else ""
    return text or None


def extract_code(answer: str) -> str:
    """The module alone, from the fenced block the model answered with.

    Args:
        answer: What the model returned.

    Returns:
        The largest fenced block's code, or the whole answer when there is
        no fence.
    """
    blocks = _FENCE.findall(answer)
    if not blocks:
        return answer.strip()
    return str(max(blocks, key=len)).strip()


@dataclass(frozen=True)
class Turn:
    """One earlier turn of the conversation about a visual (v10.9.0).

    Attributes:
        nova: Nova said it, rather than the reader.
        text: What was said.
        version: The version a Nova turn made, numbered from 1, if it made one.
    """

    nova: bool
    text: str
    version: int | None = None


@dataclass(frozen=True)
class WidgetAnswer:
    """What the visualizer answered (v10.9.0).

    Attributes:
        source: The visual's module, or None when Nova answered in words alone
            (a question, or a change it judged makes no sense).
        reply: What Nova says to the reader: what it changed, or its answer;
            empty for a draft or a repair.
    """

    source: str | None
    reply: str = ""


def _conversation_block(conversation: list[Turn]) -> str:
    """The conversation so far, as the prompt shows it.

    Args:
        conversation: The earlier turns, oldest first.

    Returns:
        The last ``CONVERSATION_LIMIT`` turns, each cut, under a heading; or
        empty.
    """
    lines = []
    for turn in conversation[-CONVERSATION_LIMIT:]:
        text = " ".join(turn.text.split())[:TURN_EACH]
        if not text:
            continue
        if not turn.nova:
            lines.append(f"Reader: {text}")
        elif turn.version:
            lines.append(f"Nova (changed the visual, version {turn.version}): {text}")
        else:
            lines.append(f"Nova: {text}")
    if not lines:
        return ""
    return "CONVERSATION, oldest first:\n" + "\n".join(lines) + "\n\n"


def _reply_of(answer: str) -> WidgetAnswer:
    """Split a conversation turn's answer into what Nova says and its module.

    Args:
        answer: What the model returned.

    Returns:
        The largest fenced block as the module, with the prose outside the
        fences as the reply; or, with no fence, the whole answer as the reply
        and no module (a stray ``DECLINE:`` prefix dropped).
    """
    if not _FENCE.search(answer):
        reason = declined(answer)
        return WidgetAnswer(None, reason if reason is not None else answer.strip())
    prose = _FENCE.sub(" ", answer)
    return WidgetAnswer(extract_code(answer), " ".join(prose.split()))


def write_widget(
    concept: str,
    lesson: str = "",
    previous: str = "",
    problems: list[str] | None = None,
    current: str = "",
    request: str = "",
    conversation: list[Turn] | None = None,
    on_screen: str = "",
    figure: bytes | None = None,
    brief: str = "",
) -> WidgetAnswer:
    """Write or repair an interactive visual for one concept, or talk about one.

    Args:
        concept: The idea to show.
        lesson: The concept's lesson, when there is one, so the visual shows
            what the course teaches; cut to ``LESSON_LIMIT``.
        previous: A previous attempt that failed, to repair.
        problems: What was wrong with it: the sandbox's findings, or the
            error it threw.
        current: The visual the reader is looking at, to talk about.
        request: The reader's message (v10.9.0); with ``current`` it is a
            turn of the conversation, and with ``previous`` it says what the
            failed attempt was for.
        conversation: What the reader and Nova said before, oldest first;
            the last ``CONVERSATION_LIMIT`` turns go along.
        on_screen: Which version the reader is looking at, as "2 of 3", when
            there are several.
        figure: A figure to rebuild as the visual (v10.11.0), a PNG: a
            paper's figure Nova showed, or one the reader boxed. It goes
            with every call, so a change can look at it again.
        brief: What Nova says the figure shows and the visual should let
            the reader explore, cut to ``LESSON_LIMIT``.

    Returns:
        The answer: the module, with what Nova said for a turn of the
        conversation; or Nova's words alone, for a question.

    Raises:
        VisualDeclined: When the model judged a draft not worth drawing
            (v10.4.0); never for a repair or a conversation, where Nova says
            why in its reply.
        Exception: Model failures propagate; the route answers 502.
    """
    parts = [f"CONCEPT: {concept}\n\n"]
    if lesson.strip():
        parts.append(f"ITS LESSON:\n{lesson.strip()[:LESSON_LIMIT]}\n\n")
    if figure:
        parts.append("FIGURE: attached, the figure to rebuild.\n\n")
        if brief.strip():
            parts.append(f"NOVA'S BRIEF:\n{brief.strip()[:LESSON_LIMIT]}\n\n")
    request = request.strip()[:REQUEST_LIMIT]
    repairing = bool(previous.strip() and problems)
    talking = bool(current.strip() and request and not repairing)
    # A first draft with a request: the suggestion of a decline, accepted.
    suggested = bool(request and not repairing and not talking)
    if repairing:
        if request:
            parts.append(f"REQUEST: {request}\n\n")
        listed = "\n".join(f"- {problem}" for problem in problems or [])[:PROBLEMS_LIMIT]
        parts.append(
            f"PREVIOUS:\n```tsx\n{previous[:SOURCE_LIMIT]}\n```\n\nPROBLEMS:\n{listed}\n\n"
        )
        parts.append("Fix every problem and return the whole corrected module.")
    elif talking:
        parts.append(_conversation_block(conversation or []))
        if on_screen.strip():
            parts.append(f"ON SCREEN: version {on_screen.strip()[:20]}\n\n")
        parts.append(f"CURRENT:\n```tsx\n{current[:SOURCE_LIMIT]}\n```\n\nMESSAGE: {request}\n\n")
        parts.append("Reply to the message: a change with the whole module, or an answer in words.")
    elif suggested:
        parts.append(f"REQUEST: {request}\n\n")
        parts.append("Write the visual the request asks for.")
    else:
        parts.append("Write the visual.")
    prompt = "".join(parts)
    asked: str | list[str | BinaryContent] = (
        [prompt, BinaryContent(data=figure, media_type="image/png")] if figure else prompt
    )
    for attempt in range(LIMIT_RETRIES + 1):
        try:
            result = streams.run(widget_agent.run(asked, model=factory.model_for(VISUALIZER_ID)))
            break
        except OutputTokenLimitExceeded:
            if attempt == LIMIT_RETRIES:
                raise
            log.warning("visualizer thought past its token limit for %r; asking again", concept)
    if talking:
        return _reply_of(result.output)
    reason = declined(result.output)
    if reason and not repairing and not suggested:
        raise VisualDeclined(reason, suggestion(result.output))
    return WidgetAnswer(extract_code(result.output))
