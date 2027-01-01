"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The tutor: the agent behind the knowledge network (Phase 5b), a short course
on what a reader needs to know before a paper makes sense.

Two jobs, one agent id (and so one configured model):

* ``expand`` breaks one item of the course into the **concepts** it needs.
  One structured call, returned whole: the frontend shows a turning ring on
  the node and then the new nodes at once.
* ``lesson`` teaches one item, streamed as ``Token`` events the way the
  researcher streams an answer.
* ``name_phrase`` (v8.25.0) names the one concept behind a passage the
  reader highlighted in a lesson ("Expand"), to hang under that lesson's
  item the way a breakdown's concepts do.
* ``name_synthesis`` and ``synthesis_lesson`` (v8.23.0) serve a **synthesis**: an optional
  node the reader (or, later, the tutor) makes from several concepts, which
  names what they become together and teaches how they combine toward the
  item they build toward. Syntheses sit beside the course, never in its
  teaching order, so nothing here touches ``expand``.
* ``fit_section`` (v8.23.0) rewrites only a lesson's closing "How it fits
  in" section (``FIT_HEADING``), when the items needing its subject have
  changed since it was written; the rest of the lesson stays as it is.

**The graph holds ideas; papers live in the lessons** (Patrick, 2026-10-09).
The graph started with paper nodes too, grounded in the reference list.
They were dropped because a paper bundles several ideas and so sits at a
different level from "Bellman equations", and the reader needs the ideas.
The real reference list still grounds the course where it matters most:
the expansion of the paper sees it, to judge which ideas the paper actually
builds on, so the course is tied to the literature rather than to whatever
a term suggests. **Lessons no longer cite** (Patrick, v8.17.0). From v8.14.0
they cited the reference list by number (``[3]``), resolved server-side to
the real papers; it was grounded, but it read oddly ("bare numbers read as
footnotes", and every lesson cited the *root* paper's list however deep it
sat). A suggestions section of vetted resources is the planned replacement
(the OnePager's "Verified resources").

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Iterator, Literal

from pydantic import BaseModel, ConfigDict
from pydantic_ai import Agent
from pydantic_ai.messages import (
    PartEndEvent,
    ToolCallPart,
)
from pydantic_ai.run import AgentRunResultEvent

from ....integrations.arxiv import fulltext
from ....services import pdf as pdf_service
from ....services import sources
from ....services.graph import Provider
from ... import events, factory, prompts, streams
from . import images
from .config import (
    AGENT_ID,
    EXPAND_PROMPT,
    FIT_PROMPT,
    IMAGES_PROMPT,
    LESSON_PROMPT,
    LIBRARY_PROMPT,
    PHRASE_PROMPT,
    PLACE_PROMPT,
    SKILLS,
    SYNTHESIS_NAME_PROMPT,
    SYNTHESIS_PROMPT,
)

log = logging.getLogger(__name__)

#: A course item: the paper (or library source), a concept, or since
#: 2026-12-27 a section of the document (a chapter, a section), from its
#: contents (``services/reader/contents.py``).
Kind = Literal["paper", "concept", "section"]


class Step(BaseModel):
    """One item of the course as the tutor is told about it: a title and its kind."""

    model_config = ConfigDict(extra="forbid")

    title: str
    kind: Kind


class Prerequisite(BaseModel):
    """One prerequisite concept as the model lists it (see ``EXPAND_PROMPT``)."""

    model_config = ConfigDict(extra="forbid")

    name: str
    why: str
    #: The Memory item that covers it, as the model judged it ('' for none).
    known_as: str = ""


class Prerequisites(BaseModel):
    """The expansion's structured output."""

    model_config = ConfigDict(extra="forbid")

    items: list[Prerequisite]


class PhraseConcept(BaseModel):
    """The concept behind a highlight, or why there isn't one (v10.4.0).

    The tutor judges a highlight before it grows the graph (Patrick:
    "non-sensical highlights shouldn't expand the knowledge graph"): a
    ``decline`` says why nothing is added, in words the reader sees.
    """

    model_config = ConfigDict(extra="forbid")

    name: str
    why: str
    decline: str


class Declined(BaseModel):
    """A highlight the tutor judged not worth a concept, and why (v10.4.0)."""

    model_config = ConfigDict(extra="forbid")

    reason: str


class Child(BaseModel):
    """A prerequisite concept after cleaning (no cycles, no repeats, capped)."""

    model_config = ConfigDict(extra="forbid")

    name: str
    why: str
    #: The Memory item the tutor says covers it ('' for none). A claim: the
    #: route checks it against Memory before anything is checked off.
    known_as: str = ""


class Need(BaseModel):
    """An item that needs a lesson's subject, and why (v8.23.0)."""

    model_config = ConfigDict(extra="forbid")

    title: str
    kind: Kind
    why: str


class SynthesisName(BaseModel):
    """A synthesis's name and what it gives the item it builds toward."""

    model_config = ConfigDict(extra="forbid")

    name: str
    why: str


class Placement(BaseModel):
    """Where one concept is needed in the paper (see ``PLACE_PROMPT``)."""

    model_config = ConfigDict(extra="forbid")

    concept: str
    sections: list[str]


class Placements(BaseModel):
    """The placer's structured output (v8.44.0)."""

    model_config = ConfigDict(extra="forbid")

    placements: list[Placement]


class PaperSection(BaseModel):
    """One section of the paper as the placer is shown it."""

    model_config = ConfigDict(extra="forbid")

    id: str
    heading: str
    text: str


class SectionRead(BaseModel):
    """A section's own text, for its lesson (2026-12-27)."""

    model_config = ConfigDict(extra="forbid")

    text: str
    #: The document's title: the paper or book it is a part of.
    document: str = ""
    #: Where it is, for the line: ``"§3.2.1"``, ``"pp. 47–68"``.
    place: str = ""


class Lesson(BaseModel):
    """The lesson's structured output — a typed field so no preamble leaks in."""

    model_config = ConfigDict(extra="forbid")

    text: str
    #: The library passages it built on, by their ``[Pn]`` numbers (v9.76.0);
    #: empty when none were given or none was about the subject.
    used: list[int] = []
    #: One plain sentence on what the subject is (v9.79.0), for its card on
    #: the pyramid; empty where the agent wasn't asked (a closing section).
    summary: str = ""


class LessonSummary(BaseModel):
    """A lesson's one-line summary (v9.79.0), sent after its text for the
    item's card on the pyramid: plain text, no Markdown or LaTeX.
    """

    type: Literal["summary"] = "summary"
    text: str


class LessonSources(BaseModel):
    """What a lesson built on, sent after its text for the line under it:
    the reader's library passages (v9.76.0, "grounded in 2 of your
    sources") and, for the paper's own lesson, the paper's full text
    (v10.27.0, "grounded in the paper").
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["sources"] = "sources"
    #: One per source, numbered as ``refs`` keys them, its passages in page order.
    sources: list[events.FoundSource] = []
    #: What each number opens.
    refs: dict[str, events.SourceRef] = {}
    #: The paper's title, when the lesson was taught from its full text, or
    #: the document's, when a section's lesson read the section (2026-12-27).
    paper: str | None = None
    #: Where in it that section is (2026-12-27): ``"§3.2.1"``, ``"pp. 47–68"``.
    place: str | None = None


# No model at construction: `factory.model_for` supplies it per run.
expand_agent: Agent[None, Prerequisites] = Agent(
    output_type=Prerequisites,
    instructions=[EXPAND_PROMPT, prompts.today],
)
place_agent: Agent[None, Placements] = Agent(
    output_type=Placements,
    instructions=[PLACE_PROMPT, prompts.today],
)
lesson_agent: Agent[None, Lesson] = Agent(
    output_type=Lesson,
    instructions=[LESSON_PROMPT, *(prompts.skill(name) for name in SKILLS), prompts.reader_skills, prompts.today],
)
phrase_agent: Agent[None, PhraseConcept] = Agent(
    output_type=PhraseConcept,
    instructions=[PHRASE_PROMPT, prompts.today],
)
synthesis_name_agent: Agent[None, SynthesisName] = Agent(
    output_type=SynthesisName,
    instructions=[SYNTHESIS_NAME_PROMPT, prompts.today],
)
synthesis_agent: Agent[None, Lesson] = Agent(
    output_type=Lesson,
    instructions=[SYNTHESIS_PROMPT, *(prompts.skill(name) for name in SKILLS), prompts.reader_skills, prompts.today],
)
# A lesson or a synthesis written with images (v8.24.0): the same prompt, plus
# the image tools and how to use them. Separate agents, because the tools need
# the run-state their plain twins don't carry.
illustrated_lesson_agent: Agent[images.LessonDeps, Lesson] = Agent(
    output_type=Lesson,
    deps_type=images.LessonDeps,
    instructions=[LESSON_PROMPT, IMAGES_PROMPT, *(prompts.skill(name) for name in SKILLS), prompts.reader_skills, prompts.today],
    tools=[images.find_images, images.show_image],
    retries=images.NUDGES,
)
illustrated_synthesis_agent: Agent[images.LessonDeps, Lesson] = Agent(
    output_type=Lesson,
    deps_type=images.LessonDeps,
    instructions=[SYNTHESIS_PROMPT, IMAGES_PROMPT, *(prompts.skill(name) for name in SKILLS), prompts.reader_skills, prompts.today],
    tools=[images.find_images, images.show_image],
    retries=images.NUDGES,
)
# Images aren't optional (Patrick, 2026-10-17): a lesson is sent back until
# it has searched and placed one, unless nothing it found shows the idea.
illustrated_lesson_agent.output_validator(images.must_show_an_image)
illustrated_synthesis_agent.output_validator(images.must_show_an_image)
fit_agent: Agent[None, Lesson] = Agent(
    output_type=Lesson,
    instructions=[FIT_PROMPT, *(prompts.skill(name) for name in SKILLS), prompts.reader_skills, prompts.today],
)


@dataclass(frozen=True)
class Pictures:
    """What a lesson written with images needs to know (v8.24.0).

    Its absence is a quick response: the lesson as the tutor knows it, with
    no tools and no images.
    """

    paper_ref: str
    paper_title: str
    provider: Provider
    source_ids: list[str] | None = None
    """The library sources its library figures come from (a source's own
    course, 2026-12-22); None for the whole library."""


LessonEvent = (
    events.Token | images.Step | images.LessonImage | LessonSources | LessonSummary
)
"""What a lesson's stream yields: its text, with images the tutor's steps
and each image it places, and the library passages it built on."""


#: How much of the paper its own lesson reads (v10.27.0): a whole paper's
#: body, about 15,000 tokens; the references and appendices past it can go.
PAPER_TEXT_CHARS = 60000


def paper_text(arxiv_id: str, ref: str, provider: Provider) -> str:
    """The course paper's full text, for its own lesson to teach from (v10.27.0).

    Patrick: the paper's lesson should read the paper, as Skylab does before
    it writes code, rather than its abstract alone. The researcher's reader:
    ar5iv's render first, its equations kept as LaTeX, then the PDF the
    reader attached or an open-access copy. A library source's own course
    (``source:<id>``, a book or notes) reads none: its passages come through
    the library search, and its first pages are front matter.

    Args:
        arxiv_id: The paper's arXiv id, or ''.
        ref: The paper's provider id, for its PDF when it isn't on arXiv.
        provider: Who to ask for an open-access copy.

    Returns:
        The text, cut to ``PAPER_TEXT_CHARS``; '' when there is none, for a
        source, or on any failure (the lesson falls back to the abstract).
    """
    if ref.startswith("source:"):
        return ""
    try:
        if arxiv_id:
            read = fulltext.get_fulltext(arxiv_id)
            if read.get("available") and read.get("text"):
                return str(read["text"])[:PAPER_TEXT_CHARS]
        url = pdf_service.paper_pdf_url(arxiv_id or ref, provider) if (arxiv_id or ref) else None
        if url:
            read = pdf_service.get_pdf_text(url)
            if read.get("available") and read.get("text"):
                return str(read["text"])[:PAPER_TEXT_CHARS]
    except Exception:
        log.warning("the paper's full text for its lesson failed", exc_info=True)
    return ""


def library_passages(subject: str, source_ids: list[str] | None = None) -> list[dict]:
    """The reader's library passages on a lesson's subject (v9.76.0).

    A search always returns its nearest passages, about the subject or not,
    and its fused scores are ranks, so no cutoff is trusted: the tutor is
    told to build on the ones about the subject and to name them (``used``).

    Args:
        subject: The lesson's subject.
        source_ids: Only these sources' passages (a library source's own
            course, 2026-12-22; an exploration's, v10.7.0); `[]` for none;
            None for the whole library.

    Returns:
        The library's best passages for it (``source_id``, ``source_title``,
        ``page``, ``text``); none without a library or the ``sources`` extra
        (never raises).
    """
    try:
        return sources.search(subject, source_ids=source_ids)
    except Exception:
        log.warning("library search for a lesson failed", exc_info=True)
        return []


def _library_block(passages: list[dict]) -> str:
    """The prompt's numbered library passages.

    Args:
        passages: The search's passages.

    Returns:
        The block, or '' for none.
    """
    if not passages:
        return ""
    lines = []
    for number, passage in enumerate(passages, start=1):
        page = f", p.{passage['page']}" if passage.get("page") else ""
        lines.append(f"[P{number}] ({passage['source_title']}{page})\n{passage['text']}")
    return "FROM THE READER'S LIBRARY:\n\n" + "\n\n".join(lines) + "\n\n"


def _grounding(passages: list[dict], used: list[int]) -> LessonSources | None:
    """The passages a lesson says it built on, grouped by source.

    Args:
        passages: The passages it was given, numbered from 1.
        used: The numbers it named; unknown ones are dropped.

    Returns:
        The event, or None when it built on none.
    """
    picked = [passages[number - 1] for number in dict.fromkeys(used) if 1 <= number <= len(passages)]
    if not picked:
        return None
    order = list(dict.fromkeys(passage["source_id"] for passage in picked))
    titles = {passage["source_id"]: passage["source_title"] for passage in picked}
    library = [{"id": source_id, "title": titles[source_id]} for source_id in order]
    grouped: dict[str, events.FoundSource] = {}
    for passage in picked:
        source_id = passage["source_id"]
        entry = grouped.setdefault(
            source_id,
            events.FoundSource(source=order.index(source_id) + 1, title=titles[source_id]),
        )
        entry.passages += 1
        page = passage.get("page")
        if page and page not in entry.pages:
            entry.pages.append(page)
        entry.hits.append(events.FoundPassage(page=page or None, text=passage.get("text", "")))
    for entry in grouped.values():
        entry.pages.sort()
        entry.hits.sort(key=lambda found: found.page or 0)
    return LessonSources(
        sources=[grouped[source_id] for source_id in order],
        refs={
            key: events.SourceRef(**ref)
            for key, ref in prompts.source_refs(library, "").items()
        },
    )


def _path_block(path: list[Step]) -> str:
    """The course path from the paper down to (not including) the item.

    Args:
        path: Root first.

    Returns:
        The prompt block, or an empty string at the root.
    """
    if not path:
        return ""
    lines = [f"{depth}. {step.title} ({step.kind})" for depth, step in enumerate(path, 1)]
    return "PATH FROM THE PAPER DOWN TO THIS ITEM:\n" + "\n".join(lines) + "\n\n"


def _references_block(references: list[dict]) -> str:
    """The paper's reference list, numbered from 1, as a prompt block.

    Args:
        references: Reference nodes (``title``, ``year``, …).

    Returns:
        The block, or an empty string when there are none.
    """
    if not references:
        return ""
    numbered = [
        f"[{index}] {ref.get('title') or '(untitled)'}"
        + (f" ({ref['year']})" if ref.get("year") else "")
        for index, ref in enumerate(references, 1)
    ]
    return "REFERENCES:\n" + "\n".join(numbered) + "\n\n"


def _outline_block(outline: list[str]) -> str:
    """A library source's contents headings as a prompt block (2026-12-22).

    Args:
        outline: The headings, indented by level (``sections.pdf_outline``).

    Returns:
        The block, or an empty string when there are none.
    """
    if not outline:
        return ""
    return "OUTLINE:\n" + "\n".join(outline) + "\n\n"


def _section_block(text: str, pages: str) -> str:
    """A section's own text as a prompt block (2026-12-27).

    Args:
        text: The section's text, already cut to size.
        pages: Where it is, e.g. ``"pp. 122–124"``, or empty.

    Returns:
        The block, or an empty string without a text.
    """
    if not text.strip():
        return ""
    return f"SECTION TEXT{f' ({pages})' if pages else ''}:\n{text.strip()}\n\n"


def _key(name: str) -> str:
    """Compare names the way the course's concept identity does: case- and space-blind.

    Args:
        name: A title or concept name.

    Returns:
        The comparison key.
    """
    return " ".join(name.casefold().split())


def expand(
    item: Step,
    path: list[Step],
    references: list[dict],
    existing: list[str],
    outline: list[str] | None = None,
    section_text: str = "",
    section_pages: str = "",
    known: str = "",
) -> list[Child]:
    """Break one course item into the concepts it needs.

    Args:
        item: The item being broken down.
        path: The course path above it, root first (empty for the paper itself).
        references: The paper's reference list, when the item is the paper —
            context for which ideas it builds on, never nodes of their own.
        existing: Names already in the course, so a repeat reuses its name.
        outline: A library source's contents headings, when the item is the
            source (2026-12-22): what it's known by in place of references.
        section_text: A section's own text, when the item is a section of
            the document (2026-12-27): what the breakdown is grounded in.
        section_pages: Where that text is, e.g. ``"pp. 122–124"``.
        known: What the reader already knows, across every course (Memory;
            ``assistant.context.known_context``), for the tutor to judge
            which concepts it covers (``Child.known_as``).

    Returns:
        At most ``children`` concepts, most essential first.

    Raises:
        Exception: Model failures propagate; the route answers 502.
    """
    limit = factory.agent_entry(AGENT_ID).extras["children"]
    parts = [f"ITEM: {item.title} ({item.kind})\n\n", _path_block(path)]
    parts.append(_references_block(references))
    parts.append(_outline_block(outline or []))
    parts.append(_section_block(section_text, section_pages))
    if existing:
        parts.append("ALREADY IN THE COURSE:\n" + "\n".join(existing) + "\n\n")
    if known:
        parts.append(f"WHAT THE READER ALREADY KNOWS:\n{known}\n\n")
    parts.append(f"List at most {limit} prerequisites.")
    result = streams.run(expand_agent.run("".join(parts), model=factory.model_for(AGENT_ID)))

    # Never the item itself or anything above it: that would be a cycle.
    banned = {_key(item.title), *(_key(step.title) for step in path)}
    children: list[Child] = []
    for listed in result.output.items:
        name = listed.name.strip()
        if not name or _key(name) in banned:
            continue
        banned.add(_key(name))
        children.append(Child(name=name, why=listed.why, known_as=listed.known_as.strip()))
        if len(children) >= limit:
            break
    return children


def name_phrase(
    phrase: str, item: Step, path: list[Step], existing: list[str]
) -> Child | Declined | None:
    """Name the concept behind a passage highlighted in an item's lesson.

    The reader's "Expand" on a selection: one structured call, like
    ``expand`` but for the one idea the passage is about rather than
    everything the item needs.

    Args:
        phrase: The highlighted text.
        item: The lesson's subject, which will need the concept.
        path: The course path above the item, root first.
        existing: Names already in the course, so a repeat reuses its name.

    Returns:
        The concept and why the item needs it; ``Declined`` with the reason
        when the tutor judged the highlight not worth a concept (v10.4.0);
        None when the model named the item itself or something above it
        (that would be a cycle).

    Raises:
        Exception: Model failures propagate; the route answers 502.
    """
    parts = [
        f"PASSAGE: {phrase}\n\n",
        f"LESSON SUBJECT: {item.title} ({item.kind})\n\n",
        _path_block(path),
    ]
    if existing:
        parts.append("ALREADY IN THE COURSE:\n" + "\n".join(existing) + "\n\n")
    result = streams.run(phrase_agent.run("".join(parts), model=factory.model_for(AGENT_ID)))
    if result.output.decline.strip():
        return Declined(reason=result.output.decline.strip())
    name = result.output.name.strip()
    if not name:
        return Declined(reason="Nova found no idea in this highlight to add to the course.")
    banned = {_key(item.title), *(_key(step.title) for step in path)}
    if _key(name) in banned:
        return None
    return Child(name=name, why=result.output.why)


def _needs_block(needed_by: list[Need]) -> str:
    """The items that need a subject, each with why, as a prompt block.

    Args:
        needed_by: Those items.

    Returns:
        The block, or '' for none.
    """
    if not needed_by:
        return ""
    lines = "\n".join(f"- {need.title} ({need.kind}): {need.why}" for need in needed_by)
    return f"NEEDED BY:\n{lines}\n\n"


def _known_block(known: str) -> str:
    """What the reader already knows, across every course, as a prompt block.

    Args:
        known: Memory's context (``assistant.context.known_context``).

    Returns:
        The block, or '' for none.
    """
    if not known:
        return ""
    return (
        "WHAT THE READER ALREADY KNOWS, across every course (Memory). This "
        "shapes HOW you teach — skip re-teaching what's listed, build "
        "comparisons on it — never WHAT is true: never cite this, and an "
        "item missing from it is never evidence they don't know it:\n"
        f"{known}\n\n"
    )


def lesson(
    item: Step,
    why: str,
    path: list[Step],
    abstract: str,
    needed_by: list[Need] | None = None,
    pictures: Pictures | None = None,
    passages: list[dict] | None = None,
    full_text: str = "",
    section: SectionRead | None = None,
    known: str = "",
) -> Iterator[LessonEvent]:
    """Teach one course item, streamed.

    Args:
        item: The subject of the lesson.
        why: What the item above it needs it for ('' at the root).
        path: The course path above it, root first.
        abstract: The paper's abstract when the item is the paper ('' otherwise).
        needed_by: Every item that needs it, each with why (v8.23.0), for the
            closing "How it fits in" section.
        pictures: Write it with images (v8.24.0); None for a quick response.
        passages: The reader's library passages on the subject
            (``library_passages``, v9.76.0), for it to build on.
        full_text: The paper's full text when the item is the paper
            (``paper_text``, v10.27.0); it is taught from that, the abstract
            only where there is none.
        section: A section's own text, when the item is a section of the
            document (2026-12-27): it is taught from that, and the line under
            it names the document and the place.
        known: What the reader already knows, across every course (Memory,
            stage 2, 2026-12-31; ``assistant.context.known_context``). Shapes
            how the lesson teaches — skip re-teaching what's listed, build
            comparisons on it — never what is true: never cited, and an item
            missing from it is never evidence the reader doesn't know it.

    Yields:
        ``Token`` events carrying the lesson's Markdown as it is written, and
        with images the tutor's ``Step``s and each ``LessonImage`` it places;
        then ``LessonSources`` when it built on any of ``passages``, and
        ``LessonSummary`` when it wrote one.
        The caller wraps this in ``streams.terminated`` for the closing
        ``Done``/``Error``.

    Raises:
        RuntimeError: When the run ends without a lesson.
    """
    words = factory.agent_entry(AGENT_ID).extras["lesson_words"]
    parts = [f"SUBJECT: {item.title} ({item.kind})\n\n", _path_block(path)]
    if why:
        parts.append(f"WHY THE COURSE NEEDS IT: {why}\n\n")
    parts.append(_needs_block(needed_by or []))
    if abstract:
        parts.append(f"ABSTRACT: {abstract}\n\n")
    if full_text.strip():
        parts.append(f"THE PAPER'S FULL TEXT:\n{full_text.strip()}\n\n")
    read_section = section is not None and bool(section.text.strip())
    if section is not None and read_section:
        where = ", ".join(part for part in (section.document, section.place) if part)
        parts.append(f"THE SECTION'S TEXT{f' ({where})' if where else ''}:\n{section.text.strip()}\n\n")
    passages = passages or []
    if passages:
        parts.append(_library_block(passages) + LIBRARY_PROMPT + "\n\n")
    if known:
        parts.append(_known_block(known))
    parts.append(f"Aim for about {words} words.")

    # A section is the paper's own part (2026-12-27): its figures are offered too.
    deps = _image_deps(item.title, pictures, paper_lesson=item.kind in ("paper", "section"))
    outcome: list[Lesson] = []
    if deps is None:
        yield from _stream_text(lesson_agent, "".join(parts), outcome=outcome)
    else:
        parts.append(_image_count(deps))
        yield from _stream_text(illustrated_lesson_agent, "".join(parts), deps, outcome=outcome)
    grounding = _grounding(passages, outcome[0].used if outcome else [])
    if full_text.strip() and outcome:
        # Read from the paper (v10.27.0): the line says so, with the library's.
        grounding = grounding or LessonSources()
        grounding.paper = item.title
    elif section is not None and read_section and outcome:
        # Read from its own pages (2026-12-27): the line names them.
        grounding = grounding or LessonSources()
        grounding.paper = section.document or None
        grounding.place = section.place or None
    if grounding is not None:
        yield grounding
    yield from _summary(outcome)


def _image_deps(
    subject: str, pictures: Pictures | None, *, paper_lesson: bool = False
) -> images.LessonDeps | None:
    """A lesson's image run-state, or None when it is written without images.

    Args:
        subject: The lesson's subject.
        pictures: What a lesson with images needs, or None (a quick response).
        paper_lesson: The lesson is the course paper's own, so its figures
            are offered.

    Returns:
        The run-state; None for a quick response or the ``images`` knob at 0.
    """
    extras = factory.agent_entry(AGENT_ID).extras
    limit = extras["images"]
    if pictures is None or limit <= 0:
        return None
    return images.LessonDeps(
        subject=subject,
        paper_ref=pictures.paper_ref,
        paper_title=pictures.paper_title,
        provider=pictures.provider,
        images_left=limit,
        least=min(extras["min_images"], limit),
        searches=extras["image_searches"],
        paper_lesson=paper_lesson,
        source_ids=pictures.source_ids,
    )


def _image_count(deps: images.LessonDeps) -> str:
    """The prompt's line on how many images to show.

    Args:
        deps: The lesson's image run-state.

    Returns:
        The line, opening with a space.
    """
    if deps.least <= 0:
        return f" Show at most {deps.images_left} images."
    return f" Show at least {deps.least} and at most {deps.images_left} images."


def _stream_text(
    agent: Agent[Any, Lesson],
    prompt: str,
    deps: images.LessonDeps | None = None,
    *,
    outcome: list[Lesson] | None = None,
) -> Iterator[LessonEvent]:
    """Run a lesson-shaped agent and stream its ``text`` field as it is written.

    The output arrives as JSON (``streams.OutputReader``); the text so far is
    read out of it (``streams.partial_text``) and emitted as it grows. With
    images (``deps``), a search's status line is said the moment the tutor writes the call (``images.pending_step``: nothing streams while
    a tool runs), and whatever the tools queued is drained between events. A
    draft that will be sent back (``images.send_back``: it hasn't searched or
    placed an image yet) is held, never streamed; whether it will be is fixed
    by what the tools did before it starts, so a draft that streams is the
    one kept.

    Args:
        agent: The lesson or synthesis agent, plain or with images.
        prompt: The run's user prompt.
        deps: The image run-state, for an agent with images.
        outcome: Filled in, once the run ends, with the finished
            ``Lesson``: the library passages it says it built on (``used``,
            v9.76.0) and its one-line ``summary`` (v9.79.0).

    Yields:
        ``Token`` events carrying the Markdown as it is written; with images,
        ``Step``s and ``LessonImage``s too.

    Raises:
        RuntimeError: When the run ends without a result.
    """
    written = streams.OutputReader()
    emitted = ""
    final: Lesson | None = None
    extra: dict[str, Any] = {} if deps is None else {"deps": deps}
    for event in streams.drive(agent, prompt, model=factory.model_for(AGENT_ID), **extra):
        if deps is not None:
            yield from deps.drain()
            if (
                isinstance(event, PartEndEvent)
                and isinstance(event.part, ToolCallPart)
                and event.part.tool_name != streams.OUTPUT_TOOL
            ):
                step = images.pending_step(event.part.tool_name, event.part.args_as_dict())
                if step is not None:
                    yield step
        if isinstance(event, AgentRunResultEvent):
            final = event.result.output
        # Without images every draft is kept.
        if written.feed(event) and (deps is None or images.send_back(deps) is None):
            grown = streams.partial_text(written.json)
            if len(grown) > len(emitted):
                yield events.Token(text=grown[len(emitted) :])
                emitted = grown
    if deps is not None:
        yield from deps.drain()
        log.info(
            "lesson images %r: %d search(es), %d candidate(s) seen, %d placed",
            deps.subject,
            deps.searches - deps.searches_left,
            len(deps.candidates),
            len(deps.images),
        )
    if final is None:  # pragma: no cover — the run raises before this
        raise RuntimeError("tutor lesson ended without a result")
    remainder = final.text[len(emitted) :]
    if remainder:
        yield events.Token(text=remainder)
    if outcome is not None:
        outcome.append(final)


def _summary(outcome: list[Lesson]) -> Iterator[LessonSummary]:
    """The finished lesson's one-line summary, when it wrote one (v9.79.0).

    Args:
        outcome: What ``_stream_text`` filled in: the lesson, or nothing.

    Yields:
        One ``LessonSummary``, or nothing.
    """
    summary = outcome[0].summary.strip() if outcome else ""
    if summary:
        yield LessonSummary(text=summary)


def _members_block(members: list[Step]) -> str:
    """A synthesis's concepts as a prompt block.

    Args:
        members: The concepts synthesized.

    Returns:
        The block.
    """
    return "CONCEPTS:\n" + "\n".join(f"- {member.title}" for member in members) + "\n\n"


def name_synthesis(members: list[Step], toward: Step, path: list[Step]) -> SynthesisName:
    """Name what several concepts become together, toward one item.

    Args:
        members: The concepts synthesized (two or more).
        toward: The item they build toward (the paper, or a concept).
        path: The course path above ``toward``, root first.

    Returns:
        The synthesis's name and what it gives ``toward``.

    Raises:
        Exception: Model failures propagate; the route answers 502.
    """
    prompt = (
        _members_block(members)
        + f"THEY BUILD TOWARD: {toward.title} ({toward.kind})\n\n"
        + _path_block(path)
    )
    result = streams.run(synthesis_name_agent.run(prompt, model=factory.model_for(AGENT_ID)))
    return SynthesisName(name=result.output.name.strip(), why=result.output.why.strip())


def synthesis_lesson(
    name: str,
    members: list[Step],
    toward: Step,
    path: list[Step],
    pictures: Pictures | None = None,
    known: str = "",
) -> Iterator[LessonEvent]:
    """Teach how a synthesis's concepts come together, streamed.

    Args:
        name: The synthesis's name.
        members: The concepts it synthesizes.
        toward: The item they build toward.
        path: The course path above ``toward``, root first.
        pictures: Write it with images (v8.24.0); None for a quick response.
        known: What the reader already knows, across every course (Memory,
            stage 2, 2026-12-31; ``assistant.context.known_context``).

    Yields:
        ``Token`` events carrying the lesson's Markdown as it is written, and
        with images the tutor's ``Step``s and ``LessonImage``s, then its
        ``LessonSummary`` (v9.79.0); the caller wraps this in
        ``streams.terminated``.
    """
    words = factory.agent_entry(AGENT_ID).extras["lesson_words"]
    prompt = (
        f"SYNTHESIS: {name}\n\n"
        + _members_block(members)
        + f"THEY BUILD TOWARD: {toward.title} ({toward.kind})\n\n"
        + _path_block(path)
        + _known_block(known)
        + f"Aim for about {words} words."
    )
    deps = _image_deps(name, pictures)
    outcome: list[Lesson] = []
    if deps is None:
        yield from _stream_text(synthesis_agent, prompt, outcome=outcome)
    else:
        prompt += _image_count(deps)
        yield from _stream_text(illustrated_synthesis_agent, prompt, deps, outcome=outcome)
    yield from _summary(outcome)


def fit_section(item: Step, body: str, needed_by: list[Need]) -> str:
    """Rewrite a lesson's closing "How it fits in" section for the items that
    need its subject now (v8.23.0): one call, returned whole, since the
    section is a few sentences.

    Args:
        item: The lesson's subject.
        body: The lesson without its closing section.
        needed_by: The items that need the subject now, each with why.

    Returns:
        The section's body, without its heading.

    Raises:
        Exception: Model failures propagate; the route answers 502.
    """
    prompt = (
        f"SUBJECT: {item.title} ({item.kind})\n\n"
        + _needs_block(needed_by)
        + f"THE LESSON:\n{body}"
    )
    result = streams.run(fit_agent.run(prompt, model=factory.model_for(AGENT_ID)))
    return result.output.text.strip()


#: The most of the paper's text the placer reads, in characters, shared out
#: among its sections; a section gets at least ``_PLACE_MIN_CHARS``.
_PLACE_CHARS = 60000
_PLACE_MIN_CHARS = 600
#: The most sections one concept is placed in (the prompt says four).
_PLACE_MAX_SECTIONS = 4


def place(sections: list[PaperSection], concepts: list[str]) -> dict[str, list[str]]:
    """Find where in the paper each of the course's concepts is needed (v8.44.0).

    The Reader's Knowledge Graph notes: one structured call over the
    paper's sections, each cut to its share of ``_PLACE_CHARS`` so a long
    paper still fits. Names and ids the model returns that weren't given are
    dropped, so a note can only point at a real concept in a real section.

    Args:
        sections: The paper's sections, in order.
        concepts: The course's concept names.

    Returns:
        ``{concept name, as given: [section id, ...]}`` for each concept placed
        somewhere, in the paper's order, at most ``_PLACE_MAX_SECTIONS`` each.

    Raises:
        Exception: Model failures propagate; the route answers 502.
    """
    if not sections or not concepts:
        return {}
    share = max(_PLACE_MIN_CHARS, _PLACE_CHARS // len(sections))
    parts = ["THE PAPER'S SECTIONS:\n"]
    for section in sections:
        text = section.text[:share] + (" …" if len(section.text) > share else "")
        parts.append(f"\n[{section.id}] {section.heading}\n{text}\n")
    parts.append("\nTHE COURSE'S CONCEPTS:\n" + "\n".join(concepts) + "\n")
    result = streams.run(place_agent.run("".join(parts), model=factory.model_for(AGENT_ID)))
    by_key = {_key(name): name for name in concepts}
    order = {section.id: index for index, section in enumerate(sections)}
    placed: dict[str, list[str]] = {}
    for placement in result.output.placements:
        name = by_key.get(_key(placement.concept))
        ids = sorted({sid for sid in placement.sections if sid in order}, key=order.__getitem__)
        if name and ids:
            placed[name] = ids[:_PLACE_MAX_SECTIONS]
    return placed
