"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The briefer: the Frontier card's briefing (stage 3), a short summary of a
window's papers in Nova's lecture voice and those papers grouped into a few
labelled themes, every claim cited; and the Criticisms card's briefing
(v9.98.0), the state of the critique, citing its criticisms by number.

One call to the briefer's model, over a numbered list of the window's
papers (which ones is the caller's business: ``services/frontier``). Then
**code checks every number**, as the reviewer checks every id: a citation
in the summary to a number it wasn't given is struck from the text, a theme
keeps only numbers it was given (each at most once across themes), and a
theme left with none is dropped. So every citation and every theme member
the card shows is a real row of its table; the model chooses and groups,
it never invents a source.

**Streamed** (``stream_brief``, Patrick, 2026-12-21: the text came in all
at once): the summary is read out of the output's arguments as they arrive,
through ``streams.drive`` as the lecturer streams its beats, each partial
checked like the whole (unknown numbers struck, and a citation still being
typed held back), then the verified briefing last.

Model failures propagate (the route answers 502).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import re
from typing import Any, Iterator

from pydantic import BaseModel, ConfigDict
from pydantic_ai import Agent, NativeOutput
from pydantic_ai.messages import (
    PartDeltaEvent,
    PartStartEvent,
    TextPart,
    TextPartDelta,
    ToolCallPart,
    ToolCallPartDelta,
)
from pydantic_ai.models.google import GoogleModel
from pydantic_ai.run import AgentRunResultEvent

from ... import factory, prompts, streams
from .config import (
    ABSTRACT_CHARS,
    AGENT_ID,
    CRITICISM_CHARS,
    CRITICISMS_SYSTEM_PROMPT,
    MAX_THEMES,
    SYSTEM_PROMPT,
)

log = logging.getLogger(__name__)

#: A citation in the summary: ``[3]``.
_CITATION = re.compile(r"\[(\d+)\]")

#: A citation still being typed at the end of a partial summary: ``[``, ``[1``.
_OPEN_CITATION = re.compile(r"\[\d*$")


class Target(BaseModel):
    """The paper the window is around, and the window."""

    model_config = ConfigDict(extra="forbid")

    title: str
    since: str
    until: str


class BriefPaper(BaseModel):
    """One of the window's papers, as the briefer reads it."""

    model_config = ConfigDict(extra="forbid")

    id: str
    title: str
    relation: str = "citer"
    venue: str | None = None
    citation_count: int | None = None
    pub_date: str | None = None
    tldr: str | None = None
    abstract: str | None = None


class DraftTheme(BaseModel):
    """One theme, as the model returns it."""

    model_config = ConfigDict(extra="forbid")

    label: str
    summary: str
    paper_numbers: list[int]


class Draft(BaseModel):
    """The model's structured output, unverified."""

    model_config = ConfigDict(extra="forbid")

    summary: str
    themes: list[DraftTheme]


class Theme(BaseModel):
    """A verified theme: its papers by id."""

    model_config = ConfigDict(extra="forbid")

    label: str
    summary: str
    paper_ids: list[str]


class Briefing(BaseModel):
    """The verified briefing.

    ``summary`` cites papers as ``[n]``; ``sources`` maps each ``n`` it still
    cites to the paper's id. ``read`` counts the papers the briefer was given.
    """

    model_config = ConfigDict(extra="forbid")

    summary: str
    sources: dict[str, str]
    themes: list[Theme]
    read: int


class CriticismWay(BaseModel):
    """One way a criticism was addressed, as the briefer reads it."""

    model_config = ConfigDict(extra="forbid")

    approach: str
    how: str = ""
    tradeoff: str | None = None


class CriticismBrief(BaseModel):
    """One of the card's criticisms, as the briefer reads it (numbered by
    its place in the list, as on the card).
    """

    model_config = ConfigDict(extra="forbid")

    name: str
    summary: str
    papers: int
    years: str = ""
    ways: list[CriticismWay] = []


class CriticismsDraft(BaseModel):
    """The Criticisms briefing as the model returns it, unverified."""

    model_config = ConfigDict(extra="forbid")

    summary: str


class CriticismsBriefing(BaseModel):
    """The verified Criticisms briefing.

    ``summary`` cites criticisms as ``[n]``, their numbers on the card;
    ``cited`` lists the numbers it still cites, in order. ``read`` counts
    the criticisms it was given.
    """

    model_config = ConfigDict(extra="forbid")

    summary: str
    cited: list[int]
    read: int


# No model at construction: each run passes `factory.model_for`, so a blank
# key fails on the call, not on import.
brief_agent: Agent[None, Draft] = Agent(
    output_type=Draft, instructions=[SYSTEM_PROMPT, prompts.today]
)
criticisms_agent: Agent[None, CriticismsDraft] = Agent(
    output_type=CriticismsDraft, instructions=[CRITICISMS_SYSTEM_PROMPT, prompts.today]
)


def _paper_line(number: int, paper: BriefPaper) -> str:
    """One numbered paper, as the prompt lists it.

    Args:
        number: Its number, from 1.
        paper: The paper.

    Returns:
        The line.
    """
    kind = "RELATED" if paper.relation == "related" else "CITES"
    facts = ", ".join(
        part for part in (
            paper.pub_date,
            paper.venue,
            f"{paper.citation_count} citations" if paper.citation_count is not None else None,
        ) if part
    )
    text = paper.tldr or (paper.abstract or "")[:ABSTRACT_CHARS] or "(no summary)"
    return f"[{number}] {kind} | {paper.title} ({facts}) -- {text}"


def _prompt(target: Target, papers: list[BriefPaper]) -> str:
    """The briefing's prompt.

    Args:
        target: The paper and window.
        papers: The window's papers to read.

    Returns:
        The prompt.
    """
    head = f"Paper: {target.title}\nWindow: {target.since} to {target.until}\n\nPapers:\n"
    return head + "\n".join(_paper_line(number, paper) for number, paper in enumerate(papers, 1))


def _clean(summary: str, keep: Any) -> str:
    """A summary with its citations checked: unknown numbers struck, and no
    space left doubled, or before the punctuation one stood in front of.

    Args:
        summary: The model's summary, whole or partial.
        keep: What a citation match becomes (``re.sub``'s replacement).

    Returns:
        The checked summary.
    """
    struck = _CITATION.sub(keep, summary)
    return re.sub(r"[ \t]{2,}", " ", re.sub(r"[ \t]+([.,;:])", r"\1", struck)).strip()


def partial_summary(text: str, papers: list[Any]) -> str:
    """The summary so far, as the reader may see it while it streams.

    Args:
        text: The summary as far as the model has written it.
        papers: What it was given, numbered from 1 (papers, or criticisms).

    Returns:
        The text with citations to unknown numbers struck (quietly: the
        final check logs them) and a citation still being typed held back.
    """
    numbers = {str(number) for number in range(1, len(papers) + 1)}
    held = _OPEN_CITATION.sub("", text)
    return _clean(held, lambda match: match.group(0) if match.group(1) in numbers else "")


def verify(draft: Draft, papers: list[BriefPaper]) -> Briefing:
    """Keep only what the papers support: real numbers, non-empty themes.

    Args:
        draft: The model's output.
        papers: The papers it was given, numbered from 1 in this order.

    Returns:
        The briefing: the summary with any citation to a number it wasn't
        given struck out, ``sources`` for the numbers it still cites, and at
        most ``MAX_THEMES`` themes, each with its papers' ids (a paper in at
        most one theme, the first that claims it); a theme left empty is
        dropped and its loss logged.
    """
    by_number = {str(number): paper.id for number, paper in enumerate(papers, 1)}

    def keep(match: re.Match[str]) -> str:
        if match.group(1) in by_number:
            return match.group(0)
        log.warning("briefer: the summary cited [%s], which it wasn't given", match.group(1))
        return ""

    summary = _clean(draft.summary, keep)
    sources = {number: by_number[number] for number in _CITATION.findall(summary)}
    themes: list[Theme] = []
    claimed: set[str] = set()
    for theme in draft.themes:
        ids = []
        for number in theme.paper_numbers:
            paper_id = by_number.get(str(number))
            if paper_id and paper_id not in claimed:
                claimed.add(paper_id)
                ids.append(paper_id)
        if ids:
            themes.append(Theme(label=theme.label, summary=theme.summary, paper_ids=ids))
        else:
            log.warning("briefer: theme %r named no paper it was given", theme.label)
    return Briefing(summary=summary, sources=sources, themes=themes[:MAX_THEMES], read=len(papers))


def ready() -> bool:
    """Whether the briefer's model can run (else nothing is briefed).

    Returns:
        True when the agent's vendor is set up.
    """
    return factory.agent_ready(AGENT_ID)


async def _brief(target: Target, papers: list[BriefPaper]) -> Briefing:
    """The call and the verification, on the agent loop.

    Args:
        target: The paper and window.
        papers: The window's papers to read.

    Returns:
        The verified briefing.
    """
    result = await brief_agent.run(_prompt(target, papers), model=factory.model_for(AGENT_ID))
    return verify(result.output, papers)


def _stream(
    agent: Agent[None, Any], output_type: type[BaseModel], prompt: str, given: list[Any]
) -> Iterator[str | Any]:
    """Run a briefing agent, streaming its ``summary`` field as it's written.

    Args:
        agent: The agent (its output a model with a ``summary``).
        output_type: Its output type, for Gemini's native structured text.
        prompt: The prompt.
        given: What the prompt numbers, from 1, for :func:`partial_summary`.

    Yields:
        The summary so far (a ``str``) each time it grows, then the model's
        unverified output, last and once.

    Raises:
        RuntimeError: When the run ends without an output.
    """
    model = factory.model_for(AGENT_ID)
    # Gemini sends a function call whole, never as argument deltas, so its
    # output can't stream as a tool; it writes native structured text instead
    # (as the lecturer's beats do, docs/bugs/).
    as_text = isinstance(model, GoogleModel)
    options: dict[str, Any] = {"model": model}
    if as_text:
        options["output_type"] = NativeOutput(output_type)
    buffer = ""
    output_part: int | None = None
    shown = ""
    final: Any = None
    for event in streams.drive(agent, prompt, **options):
        if isinstance(event, PartStartEvent) and isinstance(event.part, ToolCallPart):
            if event.part.tool_name == streams.OUTPUT_TOOL:
                output_part = event.index
                args = event.part.args
                buffer = args if isinstance(args, str) else ""
        elif as_text and isinstance(event, PartStartEvent) and isinstance(event.part, TextPart):
            output_part = event.index
            buffer = event.part.content
        elif (
            isinstance(event, PartDeltaEvent)
            and event.index == output_part
            and isinstance(event.delta, ToolCallPartDelta)
            and isinstance(event.delta.args_delta, str)
        ):
            buffer += event.delta.args_delta
        elif (
            as_text
            and isinstance(event, PartDeltaEvent)
            and event.index == output_part
            and isinstance(event.delta, TextPartDelta)
        ):
            buffer += event.delta.content_delta
        elif isinstance(event, AgentRunResultEvent):
            final = event.result.output
            continue
        else:
            continue
        text = partial_summary(streams.partial_text(buffer, "summary"), given)
        if text and text != shown:
            shown = text
            yield text
    if final is None:
        raise RuntimeError("the briefer's run ended without an output")
    yield final


def stream_brief(target: Target, papers: list[BriefPaper]) -> Iterator[str | Briefing]:
    """The briefing, streamed: the summary as it's written, then the whole.

    Args:
        target: The paper the window is around, and the window.
        papers: The papers to read, at most ``MAX_PAPERS``.

    Yields:
        The summary so far (a ``str``, :func:`partial_summary`), each time it
        grows, then the verified :class:`Briefing`, last and once. No papers
        yields only an empty briefing, with no model call.

    Raises:
        Exception: Model failures propagate.
    """
    if not papers:
        yield Briefing(summary="", sources={}, themes=[], read=0)
        return
    for item in _stream(brief_agent, Draft, _prompt(target, papers), papers):
        yield item if isinstance(item, str) else verify(item, papers)


def _criticism_lines(number: int, criticism: CriticismBrief) -> str:
    """One numbered criticism, with its ways, as the prompt lists it.

    Args:
        number: Its number on the card, from 1.
        criticism: The criticism.

    Returns:
        Its lines.
    """
    raised = f"raised by {criticism.papers} {'paper' if criticism.papers == 1 else 'papers'}"
    if criticism.years:
        raised += f", {criticism.years}"
    lines = [
        f"[{number}] {criticism.name} ({raised}) -- {criticism.summary[:CRITICISM_CHARS]}"
    ]
    if not criticism.ways:
        lines.append("    Not yet addressed by any paper raising it.")
    for way in criticism.ways:
        line = f"    Addressed: {way.approach}"
        if way.how:
            line += f" -- {way.how[:CRITICISM_CHARS]}"
        line += f" Trade-off: {way.tradeoff}" if way.tradeoff else " (no trade-off stated)"
        lines.append(line)
    return "\n".join(lines)


def _criticisms_prompt(title: str, criticisms: list[CriticismBrief]) -> str:
    """The Criticisms briefing's prompt.

    Args:
        title: The paper's title.
        criticisms: Its criticisms, in the card's order.

    Returns:
        The prompt.
    """
    return f"Paper: {title}\n\nCriticisms:\n" + "\n".join(
        _criticism_lines(number, criticism) for number, criticism in enumerate(criticisms, 1)
    )


def verify_criticisms(
    draft: CriticismsDraft, criticisms: list[CriticismBrief]
) -> CriticismsBriefing:
    """Keep only citations to criticisms the briefer was given.

    Args:
        draft: The model's output.
        criticisms: The criticisms it was given, numbered from 1.

    Returns:
        The briefing: the summary with any citation to a number it wasn't
        given struck out (and logged), and ``cited``, the numbers it still
        cites, each once, in the order first cited.
    """
    numbers = {str(number) for number in range(1, len(criticisms) + 1)}

    def keep(match: re.Match[str]) -> str:
        if match.group(1) in numbers:
            return match.group(0)
        log.warning("briefer: the criticisms summary cited [%s], which it wasn't given",
                    match.group(1))
        return ""

    summary = _clean(draft.summary, keep)
    cited = list(dict.fromkeys(int(number) for number in _CITATION.findall(summary)))
    return CriticismsBriefing(summary=summary, cited=cited, read=len(criticisms))


def stream_criticisms(
    title: str, criticisms: list[CriticismBrief]
) -> Iterator[str | CriticismsBriefing]:
    """The Criticisms card's briefing, streamed: the state of the critique.

    Args:
        title: The paper's title.
        criticisms: Its criticisms, in the card's order (their numbers).

    Yields:
        The summary so far (a ``str``) each time it grows, then the verified
        :class:`CriticismsBriefing`, last and once. No criticisms yields only
        an empty briefing, with no model call.

    Raises:
        Exception: Model failures propagate.
    """
    if not criticisms:
        yield CriticismsBriefing(summary="", cited=[], read=0)
        return
    prompt = _criticisms_prompt(title, criticisms)
    for item in _stream(criticisms_agent, CriticismsDraft, prompt, criticisms):
        yield item if isinstance(item, str) else verify_criticisms(item, criticisms)


def brief(target: Target, papers: list[BriefPaper]) -> Briefing:
    """The briefing for a window's papers.

    Args:
        target: The paper the window is around, and the window.
        papers: The papers to read, at most ``MAX_PAPERS`` (the caller picks).

    Returns:
        The verified briefing; an empty one, with no model call, when there
        are no papers.

    Raises:
        Exception: Model failures propagate; the route answers 502.
    """
    if not papers:
        return Briefing(summary="", sources={}, themes=[], read=0)
    return streams.run(_brief(target, papers))
