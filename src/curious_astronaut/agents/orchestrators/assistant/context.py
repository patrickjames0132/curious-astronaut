"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
What each view lends the assistant: its prompt blocks, built and bounded here.

The client names what is on screen; this module turns that into the text the
model reads — the paper open in the Reader (from its structured document or
its PDF), a passage highlighted in the PDF pictured, a Knowledge Graph course
laid out, the other chats' summaries — and bounds every block, so no one view
can crowd the question out. Moved here from ``routes/agents.py`` when the
four assistants' routes became one (``main.run``); the blocks themselves are
unchanged.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import logging
import re

from .... import optional
from ....config import config
from ....integrations import arxiv
from ....integrations.arxiv import document as arxiv_document
from ....services import pdf as pdf_service
from ....services import sources as library
from ....services.graph import Node, Provider
from ....services.pdf import passages as pdf_passages
from ....services.reader import figures as reader_figures
from ....services.skylab import kernels
from ....services.skylab import workspace as skylab_workspace
from ....services.skylab.server import configured_server
from ....storage import figures as pinned_figures
from ....storage import known as known_store
from ..researcher.tools import RUN_BUDGET_BOUNDS, CourseItem, NotebookCell, RunBudget, SkylabHome
from ..tutor import images as tutor_images

log = logging.getLogger(__name__)


def concept_names(raw: object) -> list[str]:
    """A request's list of concept names, checked and capped.

    Args:
        raw: The field.

    Returns:
        Up to 60 of its strings, each cut to 120 characters.
    """
    if not isinstance(raw, list):
        return []
    return [item.strip()[:120] for item in raw[:60] if isinstance(item, str) and item.strip()]


#: The most course items laid out for a prompt; a course is a few dozen.
COURSE_ITEMS = 200
#: The open lesson is shown whole up to this many characters. The others
#: are only marked as written: Nova reads one whole with ``read_lesson``
#: when a question needs it (v9.71.0; until then each sent its first 1,200
#: characters on every question).
OPEN_LESSON_CHARS = 12000
#: The whole course block's ceiling, the open lesson included…
COURSE_CHARS = 40000
#: …and the lessons the student selected have one of their own (v9.71.0),
#: so a long course can't crowd out what they asked Nova to ground in.
CHOSEN_CHARS = 60000
#: The section being read is shown whole up to this many characters…
OPEN_SECTION_CHARS = 20000
#: …and the reading block, the whole paper in order after it, stops here. Most
#: papers fit whole: "Attention Is All You Need" is about 30,000.
READING_CHARS = 60000

#: The most known items laid out for a prompt (Memory, 2026-12-30; renamed
#: from "What You Know" 2026-12-31); the newest additions win when there
#: are more.
KNOWN_ITEMS = 150
#: The whole known-items block's ceiling, in characters.
KNOWN_CHARS = 6000


#: Where the Reader is in a PDF: ``page:<n>`` (1-based), in place of a section id.
PAGE_PREFIX = "page:"


def reading_context(
    paper: object, section: object, provider: Provider, title: object = None, question: str = ""
) -> tuple[str, str]:
    """Lay the paper open in the Reader out for the researcher's prompt.

    Built here rather than sent by the client, which only names the paper and
    where it is: the server already holds the text (the Reader fetched it to
    show it), and a page of paper is too much to post with every question.
    Two sources (v8.40.0): the structured document (v8.38.0) when the Reader
    shows the text, and the PDF's text page by page when it shows the PDF,
    or when the paper has no HTML render at all.

    Args:
        paper: The paper's arXiv id, or its provider node id for a paper not
            on arXiv.
        section: Where the reader is: a section id, ``page:<n>`` in the PDF
            view, or None.
        provider: Who to ask for a non-arXiv paper's open-access PDF.
        title: The paper's title, for a PDF (which carries no reliable one).
        question: The question asked: a library source (``source:<id>``,
            2026-12-22) is lent by its passages on it, not whole.

    Returns:
        ``(block, error)``: the reading block, or '' with what to tell the
        reader when there is nothing to read from.
    """
    if not isinstance(paper, str) or not paper.strip():
        return "", "This paper has no text Nova can read."
    if paper.startswith("source:"):
        return _source_reading(paper, section, title, question)
    in_pdf = isinstance(section, str) and section.startswith(PAGE_PREFIX)
    if not in_pdf:
        block = _document_context(paper, section)
        if block:
            return block, ""
    return _pdf_context(paper, section if in_pdf else None, provider, title)


def _pdf_context(paper: str, section: object, provider: Provider, title: object) -> tuple[str, str]:
    """The paper laid out from its PDF's text, page by page (v8.40.0).

    Args:
        paper: The paper's arXiv id or provider node id.
        section: ``page:<n>`` for the page in view, or None.
        provider: Who to ask for a non-arXiv paper's open-access PDF.
        title: The paper's title, as the client knows it.

    Returns:
        ``(block, error)`` as for ``reading_context``.
    """
    ref = arxiv.extract_id(paper) or paper.strip()
    url = pdf_service.paper_pdf_url(ref, provider)
    if not url:
        return "", "This paper has no text Nova can read."
    if not optional.available("pdf"):
        return "", (
            "Reading a PDF needs the pdf extra, which this install doesn't have: "
            "uv sync --extra pdf"
        )
    pages = pdf_service.get_pdf_pages(url).get("pages") or []
    if not any(pages):
        return "", "This paper's PDF has no text Nova can read (it may be scanned)."
    opened = 0
    if isinstance(section, str):
        digits = section[len(PAGE_PREFIX):]
        opened = int(digits) if digits.isdigit() and 1 <= int(digits) <= len(pages) else 0
    name = _clip(title, 300) or "the paper"
    block = f"THE PAPER BEING READ: {name!r}, as its PDF ({len(pages)} pages).\n"
    if opened:
        block += f"\nTHE PAGE THEY ARE READING: page {opened}\n\n{pages[opened - 1][:OPEN_SECTION_CHARS]}\n"
    block += "\nTHE PAPER'S TEXT, page by page:\n"
    for number, page in enumerate(pages, start=1):
        if number == opened:
            block += f"\n--- page {number} ---\n(shown above)\n"
            continue
        text = f"\n--- page {number} ---\n{page}\n"
        if len(block) + len(text) > READING_CHARS:
            block += "\n(The rest of the paper is cut for length.)"
            break
        block += text
    return block[:READING_CHARS], ""


def highlight_context(paper: object, provider: Provider, raw: object) -> tuple[str, list[bytes]]:
    """A passage highlighted in the Reader's PDF view, read and pictured (v8.45.0).

    The browser reads a PDF highlight out of order, and an equation's glyphs
    spell nothing, so the Reader sends where the highlight is and the
    question carries the PDF's own words there and a picture of it
    (``services/pdf/passages.py``).

    Args:
        paper: The paper's arXiv id or provider node id.
        provider: Who to ask for a non-arXiv paper's open-access PDF.
        raw: The request's ``places``.

    Returns:
        ``(block, images)``: a prompt block saying what was highlighted and
        that it's pictured, and the PNGs; ``("", [])`` without places, or
        when the PDF can't be read (the question still quotes the passage).
    """
    places = pdf_passages.clean_places(raw)
    if not places or not isinstance(paper, str) or not optional.available("pdf"):
        return "", []
    url = pdf_service.paper_pdf_url(arxiv.extract_id(paper) or paper.strip(), provider)
    if not url:
        return "", []
    try:
        path = pdf_service.fetch_pdf(url)
        words = pdf_passages.passage_at(path, places)["text"]
        images = pdf_passages.render_places(path, places)
    except pdf_service.PdfError:
        log.warning("highlight context failed for %s", paper, exc_info=True)
        return "", []
    pages = ", ".join(str(place["page"]) for place in places)
    block = (
        f"\n\nTHE PASSAGE THEY HIGHLIGHTED, on page {pages} of the PDF, is pictured in the "
        f"image{'s' if len(images) > 1 else ''} sent with their question. Read it from the "
        "picture: a PDF's text spells an equation as loose glyphs. Its words, as the PDF "
        f"holds them: {words or '(none: it is a figure or an equation)'}"
    )
    return (block, images) if images else ("", [])


def _document_context(paper: str, section: object) -> str:
    """The paper laid out from its structured document (v8.38.0).

    Args:
        paper: The paper's arXiv id, as the Reader asked for its document.
        section: The id of the section being read, or None.

    Returns:
        The reading block — title, abstract, outline, the section being read
        whole, then the rest of the paper in order under ``READING_CHARS`` —
        or '' when the paper has no readable document.
    """
    if not arxiv.looks_arxiv(arxiv.extract_id(paper) or paper):
        return ""
    try:
        doc = arxiv.get_document(arxiv.extract_id(paper) or paper)
    except Exception:  # ar5iv down: nothing to read from, as with no render
        log.warning("reading context fetch failed for %s", paper, exc_info=True)
        return ""
    if not doc.get("available"):
        return ""
    sections = doc.get("sections", [])
    title = arxiv_document.inline_text(doc.get("title", []))
    block = f"THE PAPER BEING READ: {title!r}\n"
    abstract = "\n\n".join(arxiv_document.block_text(item) for item in doc.get("abstract", []))
    if abstract:
        block += f"\nAbstract: {abstract}\n"
    outline = [
        "  " * (item["level"] - 1) + arxiv_document.section_heading(item)
        for item in sections
        if item.get("level", 4) <= 3 and item.get("title")
    ]
    if outline:
        block += "\nOutline:\n" + "\n".join(outline) + "\n"
    opened = next((item for item in sections if item.get("id") == section), None)
    if opened is not None:
        block += (
            f"\nTHE SECTION THEY ARE READING: {arxiv_document.section_heading(opened)}\n\n"
            + arxiv_document.section_text(opened)[:OPEN_SECTION_CHARS]
            + "\n"
        )
    block += "\nTHE PAPER'S TEXT, in order:\n"
    for item in sections:
        if opened is not None and item is opened:
            block += f"\n## {arxiv_document.section_heading(item)}\n(shown above)\n"
            continue
        text = "\n" + arxiv_document.section_text(item) + "\n"
        if len(block) + len(text) > READING_CHARS:
            block += "\n(The rest of the paper is cut for length.)"
            break
        block += text
    return block[:READING_CHARS]


def _clip(value: object, limit: int) -> str:
    """A string field from the client, or '' when it is not one, cut to a limit.

    Args:
        value: The raw field.
        limit: The most characters kept.

    Returns:
        The string, at most ``limit`` characters.
    """
    return value[:limit] if isinstance(value, str) else ""


def _course_line(item: dict, number: int | None = None) -> str:
    """One course item as an outline line: its kind, check-off and links.

    Args:
        item: ``{title, kind, known?, needs?: [{title, why}], members?:
            [titles], toward?, lesson?}`` from the client.
        number: Its ``[Cn]`` number, when the outline is the one Nova reads
            lessons from (v9.71.0); None for another chat's course.

    Returns:
        The line, with an indented line per prerequisite.
    """
    kind = _clip(item.get("kind"), 20) or "concept"
    handle = f"[C{number}] " if number is not None else ""
    line = f"- {handle}{_clip(item.get('title'), 200)} ({kind})"
    if item.get("known") is True:
        line += " [checked off as known]"
    if number is not None and item.get("chosen") is True:
        line += " [selected by the student]"
    if number is not None and isinstance(item.get("lesson"), str) and item["lesson"]:
        line += " [lesson written]"
    members = [_clip(member, 200) for member in item.get("members") or []][:12]
    if members:
        line += f": combines {', '.join(members)} toward {_clip(item.get('toward'), 200)}"
    for need in (item.get("needs") or [])[:20]:
        if isinstance(need, dict):
            line += f"\n    needs {_clip(need.get('title'), 200)}: {_clip(need.get('why'), 300)}"
    return line


def _course_items(raw: object) -> list[dict]:
    """A course request's items: the dicts among its first ``COURSE_ITEMS``.

    Args:
        raw: The ``course`` field.

    Returns:
        The items, or [] when ``raw`` is not a course.
    """
    if not isinstance(raw, dict) or not isinstance(raw.get("items"), list):
        return []
    return [item for item in raw["items"][:COURSE_ITEMS] if isinstance(item, dict)]


def _open_title(raw: object) -> str:
    """A course request's open item, by title.

    Args:
        raw: The ``course`` field.

    Returns:
        The title, or '' when nothing is open or ``raw`` is not a course.
    """
    return _clip(raw.get("open"), 200) if isinstance(raw, dict) else ""


def course_items(raw: object) -> list[CourseItem]:
    """A course's items, numbered as ``course_context`` numbers them (v9.71.0).

    Args:
        raw: ``{paper, open?, items: [{id, title, …, lesson?}]}``.

    Returns:
        One ``CourseItem`` per item with an id, numbered by its place in the
        outline, so ``[C3]`` is the third line in both.
    """
    opened = _open_title(raw)
    return [
        CourseItem(
            number=number,
            id=item["id"][:200],
            title=_clip(item.get("title"), 200),
            lesson=item["lesson"] if isinstance(item.get("lesson"), str) else "",
            chosen=item.get("chosen") is True,
            open=bool(opened) and item.get("title") == opened,
        )
        for number, item in enumerate(_course_items(raw), start=1)
        if isinstance(item.get("id"), str) and item["id"]
    ]


def course_paper(raw: object) -> Node | None:
    """The course's paper, as Nova's one numbered paper (v9.80.0).

    Over a course Nova has no citation graph, so until v9.80.0 it had no
    numbered paper either, and ``read_paper`` and ``show_figure`` (which take
    an ``[n]``) couldn't reach the paper the course is about. Numbered ``[1]``,
    Nova can read it in full and show its figures in an answer.

    Args:
        raw: The course, whose ``source`` is the paper: ``{id, title,
            arxiv_id?, year?, abstract?, authors?, url?}``.

    Returns:
        The paper, or None when the course doesn't name one (a course saved
        before v9.80.0 still sends none until it is opened again), or when
        it is a library source's own course (``source:<id>``, 2026-12-22):
        that is no paper the paper tools can read, and Nova reaches it
        through the library.
    """
    source = raw.get("source") if isinstance(raw, dict) else None
    if not isinstance(source, dict):
        return None
    paper_id = _clip(source.get("id"), 200)
    title = _clip(source.get("title"), 300)
    if not paper_id or not title or paper_id.startswith("source:"):
        return None
    arxiv_id = _clip(source.get("arxiv_id"), 40) or None
    year = source.get("year")
    return Node(
        id=paper_id,
        arxiv_id=arxiv_id,
        title=title,
        abstract=_clip(source.get("abstract"), 4000) or None,
        tldr=None,
        year=year if isinstance(year, int) and not isinstance(year, bool) else None,
        month=None,
        pub_date=None,
        citation_count=None,
        authors=_clip(source.get("authors"), 500) or None,
        url=_clip(source.get("url"), 500)
        or (f"https://arxiv.org/abs/{arxiv_id}" if arxiv_id else ""),
        rels=[],
        is_seed=True,
    )


def course_context(raw: object, lessons: bool = True) -> str:
    """Lay a Knowledge Graph course out for the researcher's prompt (v8.25.0).

    The client sends the course as structure; the bounds are kept here, as
    for sibling threads, so a large course cannot crowd out the question.

    Args:
        raw: ``{paper, open?, items: [{id, title, kind, known?, needs?,
            members?, toward?, lesson?}]}``.
        lessons: The outline Nova answers from: its items numbered ``[Cn]``
            and marked where a lesson is written, and the open lesson whole.
            False gives the plain outline (a course attached from another
            chat, whose lessons Nova can't read).

    Returns:
        The course block, or '' when ``raw`` is not a course.
    """
    if not isinstance(raw, dict) or not isinstance(raw.get("items"), list):
        return ""
    items = _course_items(raw)
    block = f"THE COURSE, on the paper {_clip(raw.get('paper'), 300)!r}:\n"
    block += "\n".join(
        _course_line(item, number if lessons else None)
        for number, item in enumerate(items, start=1)
    )
    if not lessons:
        return block[:COURSE_CHARS]
    opened = _open_title(raw)
    for number, item in enumerate(items, start=1):
        if opened and item.get("title") == opened:
            text = _clip(item.get("lesson"), OPEN_LESSON_CHARS)
            block += f"\n\nTHE LESSON THE STUDENT HAS OPEN: {opened} [C{number}]\n"
            block += text or "(not written yet)"
    block = block[:COURSE_CHARS]
    chosen = [
        (number, item)
        for number, item in enumerate(items, start=1)
        if item.get("chosen") is True
    ]
    if chosen:
        # The student's scope (v9.71.0), as the Citation Graph's selection is:
        # their lessons whole, under a ceiling of their own.
        picked = (
            f"\n\nTHE STUDENT SELECTED {len(chosen)} OF THE COURSE'S ITEMS ON THE GRAPH. "
            "Ground your answer in these lessons: answer from what they teach, bring in "
            "other items only to connect them, and say plainly where the question reaches "
            "past them. List them in `concepts`."
        )
        for number, item in chosen:
            title = _clip(item.get("title"), 200)
            if opened and title == opened:
                picked += f"\n\n## {title} [C{number}]\n(the open lesson, shown above)"
                continue
            text = _clip(item.get("lesson"), OPEN_LESSON_CHARS)
            picked += f"\n\n## {title} [C{number}]\n" + (text or "(no lesson written yet)")
        block += picked[:CHOSEN_CHARS]
    return block


def sibling_context(payload: dict) -> str:
    """Bound explicitly labelled background material from sibling threads.

    Args:
        payload: Request containing an index and optionally mentioned histories.

    Returns:
        A bounded context string; empty when no siblings were supplied.
    """
    raw = payload.get("thread_context")
    if not isinstance(raw, list):
        return ""
    sections: list[str] = []
    remaining = 24000
    for item in raw[:max(0, config.server.history_turns * 2)]:
        if not isinstance(item, dict) or not isinstance(item.get("title"), str):
            continue
        summary = item.get("summary", "")
        summary = summary[:1500] if isinstance(summary, str) else ""
        section = f"From sibling thread {item['title'][:200]!r}:\n{summary}"
        # A Knowledge Graph chat brings its course's outline along (v8.25.0):
        # its turns are about a course, and read poorly without it.
        course = course_context(item.get("course"), lessons=False)
        if item.get("mentioned") is True and course:
            section += "\nIts course:\n" + course
        if item.get("mentioned") is True:
            turns = resumed_history(item)
            section += "\nExplicitly attached discussion:\n" + "\n".join(
                f"{turn['role']}: {turn['content']}" for turn in turns
            )
        sections.append(section[:remaining])
        remaining -= len(sections[-1])
        if remaining <= 0:
            break
    return "\n\n".join(sections)


def known_context() -> str:
    """Memory, laid out for the prompt (2026-12-30, renamed from "What You
    Know" 2026-12-31): what the reader already knows, across every course
    and whatever they've told Nova in chat — never what any one view lends,
    since the whole point is that it crosses views. Read by the researcher
    for every answer, and since stage 2 (2026-12-31) by the tutor's lessons
    too (``tutor.lesson``, ``tutor.synthesis_lesson``).

    Deduped by lower-cased title before rendering (two courses that each
    checked off "MDPs" separately are one line here, not two) — the storage
    layer itself keeps them as separate rows, since stage 1 makes no claim
    that two differently-named items are the same concept, only that the
    same words said twice needn't repeat in the prompt.

    Returns:
        The block, bounded like every other context block here; '' when the
        feature is off (``config.known.enabled``) or the list is empty.
    """
    if not config.known.enabled:
        return ""
    items = known_store.list_items()
    if not items:
        return ""
    seen: dict[str, str] = {}
    for item in items:
        seen.setdefault(item["title"].lower(), item["title"])
    lines = [f"- {title}" for title in list(seen.values())[:KNOWN_ITEMS]]
    return "\n".join(lines)[:KNOWN_CHARS]


def resumed_history(payload: dict) -> list[dict]:
    """Validate and cap the completed history supplied by the client.

    Args:
        payload: Request body containing optional role/content turns.

    Returns:
        Valid turns within the configured history window.
    """
    raw = payload.get("history")
    if not isinstance(raw, list):
        return []
    clean = [
        {"role": turn["role"], "content": turn["content"]}
        for turn in raw
        if isinstance(turn, dict)
        and turn.get("role") in {"user", "assistant"}
        and isinstance(turn.get("content"), str)
        and turn["content"].strip()
    ]
    keep = config.server.history_turns * 2
    return clean[-keep:] if keep else []


def boxed_figures(raw: object) -> tuple[str, list[bytes]]:
    """Figures boxed in the Reader's text view, pictured for the model (v8.48.0).

    The question's own words quote a boxed figure's caption, which can't show
    the figure itself, so its image goes with the question.

    Args:
        raw: The request's ``figures``: the boxed figures' image sources.

    Returns:
        ``(block, images)``: a prompt block saying the figures are pictured,
        and their PNGs; ``("", [])`` when nothing was boxed.
    """
    figures = reader_figures.figure_pngs(raw)
    if not figures:
        return "", []
    plural = len(figures) > 1
    block = (
        f"\n\nTHE FIGURE{'S' if plural else ''} THEY BOXED in the paper's text "
        f"{'are' if plural else 'is'} pictured in the image"
        f"{'s' if plural else ''} sent with their question; the passage they "
        "quote gives the caption. Read the figure from the picture."
    )
    return block, figures


#: A figure card's image address, as the tutor's ``image_bytes`` keys it
#: (each kind read only where this server put it): a lesson's web image, a
#: figure mined from an uploaded PDF, a library figure by page and position
#: or (before v9.64.0) by its manifest entry.
_CARD_IMAGES = (
    (re.compile(r"/api/web_image/([\w-]+)"), "web:{0}"),
    (re.compile(r"/api/pdf_figure/([\w-]+)/(\d+)"), "pdf:{0}:{1}"),
    (re.compile(r"/api/sources/([\w-]+)/page/(\d+)/figure/(\d+)"), "library:{0}:{1}:{2}"),
    (re.compile(r"/api/sources/([\w-]+)/figure/(\d+)"), "library:{0}:{1}"),
)


def figure_png(image: str) -> bytes | None:
    """The PNG behind a figure card's image, wherever it lives (v10.11.0).

    A card in an answer or a lesson shows a figure pinned here, an ar5iv
    figure through the proxy, a lesson's web image, or one rendered from an
    uploaded or library PDF; each is read the way its own route reads it,
    never fetched from an address the client made up.

    Args:
        image: The card's image address.

    Returns:
        The PNG, or None for an address that is none of those, or a figure
        that can't be read.
    """
    path_only = image.split("?", 1)[0]
    if path_only.startswith(pinned_figures.URL_PREFIX):
        path = pinned_figures.path_of(path_only.removeprefix(pinned_figures.URL_PREFIX))
        return path.read_bytes() if path is not None and path.is_file() else None
    key = next(
        (
            template.format(*found.groups())
            for pattern, template in _CARD_IMAGES
            if (found := pattern.fullmatch(path_only))
        ),
        None,
    )
    if key is None:
        source = reader_figures.figure_source(image)
        key = f"ar5iv:{source}" if source else None
    if key is None:
        return None
    try:
        data, media_type = tutor_images.image_bytes(key)
    except Exception:
        log.warning("figure card image %s couldn't be read", image, exc_info=True)
        return None
    return reader_figures.as_png(data, media_type)


def attached_figure(raw: object) -> tuple[str, bytes | None, tuple[str | None, str | None]]:
    """A figure card the reader pressed ✦ on, pictured for the model (v10.11.0).

    Any chat's question may carry one: the figure's image goes with the
    question, and its label and paper credit the visual Nova asks for.

    Args:
        raw: The request's ``figure``: ``{image, label?, title?}``.

    Returns:
        ``(block, png, (label, title))``: a prompt block saying the figure
        is pictured, its PNG, and its credit; ``("", None, (None, None))``
        when none came or it can't be read.
    """
    if not isinstance(raw, dict) or not isinstance(raw.get("image"), str):
        return "", None, (None, None)
    png = figure_png(raw["image"])
    if png is None:
        return "", None, (None, None)

    def text(key: str) -> str | None:
        value = raw.get(key)
        return " ".join(value.split())[:200] or None if isinstance(value, str) else None

    label, title = text("label"), text("title")
    named = " ".join(part for part in (label, f"of “{title}”" if title else None) if part)
    block = (
        f"\n\nTHE FIGURE THEY CHOSE{f' ({named})' if named else ''} is pictured in "
        "the last image sent with their question. Read it from the picture."
    )
    return block, png, (label, title)


#: The most of a Skylab file Nova reads, in characters: a notebook's code is
#: the point, but a notebook can hold megabytes of outputs.
SKYLAB_LIMIT = 40_000
#: The most of a notebook's raw ``.ipynb`` text parsed, in characters. It is
#: **parsed whole, then trimmed**: cutting the JSON first leaves it invalid,
#: and a notebook with one saved animation (a few hundred KB of base64)
#: read as empty to Nova (2026-12-09, stage 5's first browser test). The
#: outputs' pictures are dropped in the laying out, so only this bounds it.
NOTEBOOK_RAW_LIMIT = 50_000_000
#: The most of one output's text kept, and of a traceback's last lines.
OUTPUT_LIMIT = 1_500
TRACEBACK_LINES = 20

#: ANSI colour codes, as IPython puts them in a traceback: noise to a model.
_ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


def _text_of(value: object) -> str:
    """A notebook field that may be a string or a list of lines, as one string.

    Args:
        value: The field.

    Returns:
        Its text ('' for anything else).
    """
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return "".join(part for part in value if isinstance(part, str))
    return ""


def _output_line(output: object) -> str:
    """One cell output, as the model reads it: text clipped, errors whole.

    An error is what a fix needs, so its traceback's last lines are kept (ANSI
    stripped); a plot is named, not sent; HTML falls back to its plain text.

    Args:
        output: The ``.ipynb`` output.

    Returns:
        The output as prompt text ('' for one with nothing to show).
    """
    if not isinstance(output, dict):
        return ""
    kind = output.get("output_type")
    if kind == "stream":
        return f"[{output.get('name', 'stdout')}]\n{_text_of(output.get('text'))[-OUTPUT_LIMIT:]}"
    if kind == "error":
        trace = _ANSI.sub("", "\n".join(_text_of(line) for line in output.get("traceback") or []))
        lines = trace.strip().splitlines()[-TRACEBACK_LINES:]
        head = f"[error] {output.get('ename', '')}: {output.get('evalue', '')}"
        return head + ("\n" + "\n".join(lines) if lines else "")
    raw = output.get("data")
    data: dict = raw if isinstance(raw, dict) else {}
    if any(mime.startswith("image/") for mime in data):
        return "[a plot or image]"
    plain = _text_of(data.get("text/plain"))
    return f"[result]\n{plain[:OUTPUT_LIMIT]}" if plain else ""


def _notebook_lines(content: str, focus: object) -> str:
    """A notebook laid out for the model: each cell numbered, its outputs trimmed.

    Args:
        content: The ``.ipynb`` text, as the editor holds it.
        focus: The 0-based index of the cell in focus, if any.

    Returns:
        The notebook as prompt text, or '' when it isn't a notebook.
    """
    try:
        cells = json.loads(content).get("cells")
    except (ValueError, AttributeError):
        return ""
    if not isinstance(cells, list):
        return ""
    blocks: list[str] = []
    for index, cell in enumerate(cells):
        if not isinstance(cell, dict):
            continue
        kind = "Markdown" if cell.get("cell_type") == "markdown" else "code"
        marker = "  <- the cell in focus" if index == focus else ""
        block = f"--- Cell {index + 1} ({kind}){marker} ---\n{_text_of(cell.get('source'))}"
        outputs = [line for line in map(_output_line, cell.get("outputs") or []) if line]
        if outputs:
            block += "\nOutput:\n" + "\n".join(outputs)
        blocks.append(block)
    return "\n\n".join(blocks)


#: How many of a library source's passages a question about it is lent
#: (2026-12-22): the best for the question, in place of the source whole.
SOURCE_PASSAGES = 6


def _source_passages(source_id: str, title: str, question: str) -> str:
    """A library source's passages on a question, in place of its whole text (2026-12-22).

    A paper is lent whole: most are ten pages, so it is cheap. A book is not
    (Patrick: its first 60,000 characters on every question cost a lot, and
    were its front matter), so it is lent by the passages that best match the
    question, the library's own search scoped to it. The opening line says
    they are excerpts, so Nova never takes what it wasn't handed for what the
    source doesn't say, and searches the library for more when they fall short.

    Args:
        source_id: The library source's id.
        title: Its title.
        question: The question asked.

    Returns:
        The block, opening with a blank line.
    """
    try:
        hits = library.search(question, top_k=SOURCE_PASSAGES, source_ids=[source_id]) if question else []
    except Exception:
        log.warning("source search failed for %s", source_id, exc_info=True)
        hits = []
    block = (
        f"\n\nTHE SOURCE: “{title}”, from the student's library. It is too long to lend "
        "whole: below are only its passages that best match the question, not all of it. "
        "Search the library for more of it when they aren't enough."
    )
    if not hits:
        return block + "\n\n(No passage of it matched the question.)"
    for hit in hits:
        page = f", p.{hit['page']}" if hit.get("page") else ""
        block += f"\n\n[{title}{page}]\n{hit.get('text', '')}"
    return block


def _source_reading(ref: str, section: object, title: object, question: str) -> tuple[str, str]:
    """A library source open in the Reader: the page in view and its passages
    on the question (2026-12-22), never the whole book.

    Args:
        ref: ``source:<id>``.
        section: ``page:<n>`` for the page in view, or None.
        title: Its title, as the client knows it.
        question: The question asked.

    Returns:
        ``(block, error)`` as for ``reading_context``.
    """
    name = _clip(title, 300) or "the source"
    block = ""
    url = pdf_service.paper_pdf_url(ref, "s2")
    digits = section[len(PAGE_PREFIX) :] if isinstance(section, str) and section.startswith(PAGE_PREFIX) else ""
    if url and digits.isdigit() and optional.available("pdf"):
        pages = pdf_service.get_pdf_pages(url).get("pages") or []
        opened = int(digits)
        if 1 <= opened <= len(pages) and pages[opened - 1].strip():
            block = (
                f"THE PAGE THEY ARE READING: page {opened} of {name!r}\n\n"
                f"{pages[opened - 1][:OPEN_SECTION_CHARS]}\n"
            )
    return (block + _source_passages(ref[len("source:") :], name, question)).strip(), ""


def skylab_context(view: dict, provider: Provider, question: str = "") -> tuple[str, str]:
    """What a question asked in Skylab lends the model (v9.21.0).

    The file as it stands on screen (a notebook laid out cell by cell with
    its outputs trimmed, or a note), which cell is in focus, and, when the
    file sits in a paper's folder, that paper as the Reader would lend it,
    so an answer about the code stays grounded in the paper it implements.

    Args:
        view: The request's ``skylab`` view: ``file``, ``content``,
            ``focus?`` (a 0-based cell index).
        provider: Who to ask for a non-arXiv paper's PDF.
        question: The question asked, for a library source's passages on it.

    Returns:
        ``(block, read)``: the block for the researcher's prompt, or '' when
        the view names no file; and the title of the paper laid out in it,
        or '' when there is none, for the answer's "Read" step (Nova reads
        the paper before it answers, and the reader should see that it did).
    """
    file = _clip(view.get("file"), 1_000)
    notebook = file.lower().endswith(".ipynb")
    content = _clip(view.get("content"), NOTEBOOK_RAW_LIMIT if notebook else SKYLAB_LIMIT)
    if not file:
        return "", ""
    focus = view.get("focus") if isinstance(view.get("focus"), int) else None
    if notebook:
        laid_out = _notebook_lines(content, focus)
        body = f"The notebook {file}, cell by cell:\n\n{laid_out or '(it is empty)'}"
    else:
        body = f"The note {file}:\n\n{content or '(it is empty)'}"
    block = body[:SKYLAB_LIMIT]
    paper = skylab_workspace.paper_of(file)
    if not paper:
        return block, ""
    if paper.get("source"):
        # Lent by its passages, not read whole: no "Read" step.
        return block + (
            f"\n\nThis file sits in the folder of the library source “{paper['title']}”, "
            "and it is the student's subject."
            + _source_passages(paper["source"], paper["title"], question)
        ), ""
    reading, _error = reading_context(paper["ref"], None, provider, paper["title"])
    block += (
        f"\n\nThis file sits in the folder of the paper “{paper['title']}”, "
        "and it is the student's subject: "
        + (f"the paper is below, already read for you.\n\n{reading}" if reading else "its text isn't available to read.")
    )
    return block, paper["title"] if reading else ""


def skylab_kernel(view: dict) -> tuple[str | None, list[NotebookCell]]:
    """The open notebook's kernel and cells, when Nova may run them (stage 5).

    The editor sends its kernel only in a run mode that lets Nova run
    (``run_mode: "autonomous"``), and only a kernel still running counts: one
    that's gone (the app restarted) leaves Nova as it was, unable to run.

    Args:
        view: The request's ``skylab`` view: ``kernel?``, ``run_mode?``,
            ``file`` and ``content``.

    Returns:
        ``(kernel, cells)``: the kernel's id and the cells, 1-based by
        position; or ``(None, [])`` when Nova may not run.
    """
    kernel = view.get("kernel")
    if view.get("run_mode") != "autonomous" or not isinstance(kernel, str) or not kernel:
        return None, []
    if not str(view.get("file", "")).lower().endswith(".ipynb"):
        return None, []
    try:
        if not kernels.pool.is_running(kernel):
            return None, []
        cells = json.loads(str(view.get("content", ""))).get("cells")
    except (ValueError, AttributeError):
        return None, []
    if not isinstance(cells, list):
        return None, []
    return kernel, [
        NotebookCell(
            kind="code" if cell.get("cell_type") == "code" else "markdown",
            source=_text_of(cell.get("source")),
            id=cell["id"] if isinstance(cell.get("id"), str) else "",
        )
        for cell in cells
        if isinstance(cell, dict)
    ]


def skylab_budget(view: dict) -> RunBudget:
    """The reader's run budget for this answer (Skylab stage 5).

    As Nova's panel sent it, each part clamped to ``RUN_BUDGET_BOUNDS``.

    Args:
        view: The request's ``skylab`` view: ``budget?``, an object with
            ``runs``, ``attempts`` and ``minutes``, any of them missing.

    Returns:
        The budget; a part missing or not a whole number keeps its default.
    """
    sent = view.get("budget")
    if not isinstance(sent, dict):
        return RunBudget()
    parts: dict[str, int] = {}
    for name, (least, most) in RUN_BUDGET_BOUNDS.items():
        value = sent.get(name)
        if isinstance(value, int) and not isinstance(value, bool):
            parts[name] = min(most, max(least, value))
    return RunBudget(**parts)


def skylab_home(request: dict) -> SkylabHome | None:
    """Where a question asked outside Skylab would continue in it (the
    hand-off, 2026-12-27), or None when it can't.

    It can when a Jupyter server is set, since Skylab works nowhere else
    (v10.25.0). The frontend names the folder's owner as the paper's Skylab
    card does: the exploration and the paper the question was asked about,
    or a library source; nothing named (an exploration not saved yet) is
    Skylab's top.

    Args:
        request: The parsed body: ``skylab_home?: {exploration?: {id},
            paper?: {id}, source?: {id}}``.

    Returns:
        The home, or None with no Jupyter server set.
    """
    if configured_server() is None:
        return None
    sent = request.get("skylab_home")
    sent = sent if isinstance(sent, dict) else {}

    def owner_id(key: str) -> str:
        part = sent.get(key)
        value = part.get("id") if isinstance(part, dict) else None
        return value if isinstance(value, str) else ""

    return SkylabHome(
        exploration_id=owner_id("exploration"),
        paper_id=owner_id("paper"),
        source_id=owner_id("source"),
    )
