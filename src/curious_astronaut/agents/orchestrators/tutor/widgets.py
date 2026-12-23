"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The tutor's interactive visuals (v9.107.0, step 2 of the ticket): one call
that writes a visual for a concept in the free-form format, a TSX module
whose default export is a React component drawing its own SVG inside the
house kit (``frontend/src/visuals/house/``). It runs in a sandboxed frame
with no network, which compiles it, checks it and presses its buttons; when
it fails, the frontend sends back the attempt and what went wrong, and the
same call repairs it. The same call refines a visual the reader has seen
(v9.108.0): the current module and their request, with their earlier
requests so a follow-up ("no, the other arrow") makes sense.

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
from functools import cache
from pathlib import Path

from pydantic_ai import Agent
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
#: The longest refine request, and how many earlier ones (each cut) go along.
REQUEST_LIMIT = 1000
EARLIER_LIMIT = 4
EARLIER_EACH = 300
#: Room for a whole visual: the examples run 5,000 tokens or so.
SETTINGS = ModelSettings(max_tokens=16000)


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

    def __init__(self, reason: str) -> None:
        """Hold the reason.

        Args:
            reason: Why, in the words the reader sees.
        """
        super().__init__(reason)
        self.reason = reason


_DECLINE = re.compile(r"^\s*DECLINE:\s*(.+)", re.DOTALL)
"""A decline in place of a module: the line's prefix, then the reason."""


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
    return " ".join(found.group(1).split()) if found else None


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


def write_widget(
    concept: str,
    lesson: str = "",
    previous: str = "",
    problems: list[str] | None = None,
    current: str = "",
    request: str = "",
    earlier: list[str] | None = None,
) -> str:
    """Write, repair or refine an interactive visual for one concept.

    Args:
        concept: The idea to show.
        lesson: The concept's lesson, when there is one, so the visual shows
            what the course teaches; cut to ``LESSON_LIMIT``.
        previous: A previous attempt that failed, to repair.
        problems: What was wrong with it: the sandbox's findings, or the
            error it threw.
        current: The visual the reader is looking at, to refine.
        request: What the reader wants changed (v9.108.0); with ``current``
            it asks for a refinement, and with ``previous`` it says what the
            failed attempt was for.
        earlier: The reader's earlier requests for this visual, oldest
            first, already made; the last ``EARLIER_LIMIT`` go along.

    Returns:
        The visual's source: a TSX module whose default export is the
        component.

    Raises:
        VisualDeclined: When the model judged a draft or a change not worth
            drawing (v10.4.0); never for a repair.
        Exception: Model failures propagate; the route answers 502.
    """
    parts = [f"CONCEPT: {concept}\n\n"]
    if lesson.strip():
        parts.append(f"ITS LESSON:\n{lesson.strip()[:LESSON_LIMIT]}\n\n")
    request = request.strip()[:REQUEST_LIMIT]
    done = [item.strip()[:EARLIER_EACH] for item in earlier or [] if item.strip()][-EARLIER_LIMIT:]
    if done and request:
        listed = "\n".join(f"- {item}" for item in done)
        parts.append(f"EARLIER REQUESTS, oldest first, already made:\n{listed}\n\n")
    if previous.strip() and problems:
        if request:
            parts.append(f"REQUEST: {request}\n\n")
        listed = "\n".join(f"- {problem}" for problem in problems)[:PROBLEMS_LIMIT]
        parts.append(
            f"PREVIOUS:\n```tsx\n{previous[:SOURCE_LIMIT]}\n```\n\nPROBLEMS:\n{listed}\n\n"
        )
        parts.append("Fix every problem and return the whole corrected module.")
    elif current.strip() and request:
        parts.append(f"CURRENT:\n```tsx\n{current[:SOURCE_LIMIT]}\n```\n\nREQUEST: {request}\n\n")
        parts.append("Change the visual as asked and return the whole module.")
    else:
        parts.append("Write the visual.")
    result = streams.run(widget_agent.run("".join(parts), model=factory.model_for(VISUALIZER_ID)))
    reason = declined(result.output)
    if reason and not (previous.strip() and problems):
        raise VisualDeclined(reason)
    return extract_code(result.output)
