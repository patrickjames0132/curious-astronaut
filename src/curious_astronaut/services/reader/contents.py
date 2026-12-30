"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
A document's own parts, for the Knowledge Graph's breakdown by contents
(2026-12-27): a book's chapters and sections, or a paper's sections, as its
table of contents nests them. Read, never generated: exact, instant and free,
so the whole tree is laid out at once and only a bottom section's concepts
spend tokens.

* ``document_contents`` lists the parts, each with its parent and, from a
  PDF, the pages it spans. Front and back matter (a preface, the notation, the
  index, the references), chapter summaries, and Exercises and Problems
  sections are left out; those go to Flight Check. A book whose outline holds
  everything under one entry (its title) starts one level down.
* ``part_text`` reads one part's own text: its opening for its concept
  breakdown, all of it for its summary (v10.38.0).
* ``part_figures`` lists the figures that appear in it, for its summary.

Part refs are the Reader's: ``pdf:<n>`` for the PDF's n-th contents entry
(``sections.pdf_sections`` numbers them the same), else the arXiv render's
section id, so a part can open the Reader where it is.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import re
from typing import Any

from pydantic import BaseModel, ConfigDict

from ... import optional
from ...agents.orchestrators.tutor import images
from ...integrations import arxiv
from ...integrations.arxiv import document as arxiv_document
from .. import pdf as pdf_service
from .. import sources
from ..graph import Provider
from . import sections

#: The most parts a tree holds. Above the outline's 150 (which caps a prompt):
#: a tree costs no tokens, and a textbook's chapters and sections run past
#: 150 (Sutton & Barto's are 165). Past it the deepest level goes first, so
#: the tree stays whole at the top.
PART_LIMIT = 250
#: The most pages one part's breakdown reads: a long chapter's opening is
#: enough to judge what it builds on.
PART_PAGES = 12
#: The most characters of a part's text the tutor is shown.
PART_CHARS = 40_000

#: Headings that are a book's or paper's front and back matter, its chapter
#: summaries, or its exercises: compared lowercase, numbering and a leading
#: ``*`` taken off.
_SKIPPED = re.compile(
    r"^(preface.*|foreword|summary of notation|notation|list of (figures|tables|algorithms)"
    r"|(table of )?contents|index|references|bibliography|acknowledge?ments?"
    r"|bibliographical and historical remarks|summary|chapter summary|summary of the chapter"
    r"|abstract|exercises?|problems|exercises and problems|further reading"
    r"|about the authors?|dedication|copyright|cover|title page)$"
)
#: Stray LaTeX layout some outlines carry, with the number glued on after it
#: (Sutton & Barto's ``[23pt][l]9.7Nonlinear Function Approximation``).
_LAYOUT = re.compile(r"^(\[[^\]]*\])+([0-9]+(\.[0-9]+)*(?=[A-Z]))?")
#: A heading's numbering ("1.2", "1.E", "II", "A", "Chapter 3").
_NUMBERING = re.compile(r"^(chapter\s+|part\s+)?([0-9]+(\.[0-9a-z]+)*|[ivxlc]+|[a-z])\.?\s+", re.IGNORECASE)


class Part(BaseModel):
    """One part of a document: a chapter, a section, a subsection."""

    model_config = ConfigDict(extra="forbid")

    #: Its ref: ``pdf:<n>`` or the render's section id.
    ref: str
    title: str
    #: 1 for the top of the tree.
    level: int
    #: The part it sits in, by ref; None at the top.
    parent: str | None = None
    #: The pages it spans, from a PDF (1-based, inclusive).
    first_page: int | None = None
    last_page: int | None = None


def _clean(title: str) -> str:
    """A heading as the reader sees it: one line, no layout junk.

    Args:
        title: The heading as the contents give it.

    Returns:
        It, cleaned.
    """
    return _LAYOUT.sub("", " ".join(title.split())).strip()


def _skipped(title: str) -> bool:
    """Whether a heading is front or back matter, a summary or exercises.

    Args:
        title: The cleaned heading.

    Returns:
        True to leave it, and everything under it, out.
    """
    bare = _NUMBERING.sub("", title.lstrip("*").strip()).strip().lower()
    return bool(_SKIPPED.match(bare))


def _nested(entries: list[dict[str, Any]]) -> list[Part]:
    """Raw contents entries as a tree of parts.

    Args:
        entries: ``{ref, title, level, page?}`` in reading order; ``page`` the
            1-based page an entry starts on, absent for a text section.

    Returns:
        The parts kept, levels counted from 1 by nesting, each with its parent
        and its pages.
    """
    # Pages: an entry starting before the one ahead of it (a broken outline's
    # stray "page 1") takes its own first subsection's page, else its
    # neighbour's, so a range never runs backwards.
    pages: list[int | None] = [entry.get("page") for entry in entries]
    for index, page in enumerate(pages):
        if page is None or index == 0 or pages[index - 1] is None:
            continue
        if page < (pages[index - 1] or 0):
            following = next((later for later in pages[index + 1 :] if later), None)
            pages[index] = following if following and following >= (pages[index - 1] or 0) else pages[index - 1]

    kept: list[Part] = []
    stack: list[tuple[int, Part | None]] = []  # (raw level, part or None for a skipped one)
    for index, entry in enumerate(entries):
        raw_level = int(entry["level"])
        while stack and stack[-1][0] >= raw_level:
            stack.pop()
        title = _clean(str(entry["title"]))
        # Under a skipped heading, or skipped itself: left out.
        if not title or any(part is None for _, part in stack) or _skipped(title):
            stack.append((raw_level, None))
            continue
        parent = stack[-1][1] if stack else None
        first = pages[index]
        last: int | None = None
        if first is not None:
            following = next(
                (
                    pages[later]
                    for later in range(index + 1, len(entries))
                    if int(entries[later]["level"]) <= raw_level and pages[later] is not None
                ),
                None,
            )
            if following is None:  # the last at its level: up to the last entry's page
                following = max((page for page in pages[index + 1 :] if page is not None), default=None)
                following = following + 1 if following is not None and following > first else None
            last = max(following - 1, first) if following is not None else None
        part = Part(
            ref=str(entry["ref"]),
            title=title,
            level=(parent.level + 1) if parent else 1,
            parent=parent.ref if parent else None,
            first_page=first,
            last_page=last,
        )
        kept.append(part)
        stack.append((raw_level, part))
    return _trimmed(_unwrapped(kept))


def _unwrapped(parts: list[Part]) -> list[Part]:
    """Start one level down when everything sits under one entry (a book's title).

    Args:
        parts: The tree.

    Returns:
        It without a lone top entry, its children at the top.
    """
    tops = [part for part in parts if part.parent is None]
    if len(tops) != 1 or len(parts) < 2:
        return parts
    top = tops[0].ref
    return [
        part.model_copy(update={"level": part.level - 1, "parent": None if part.parent == top else part.parent})
        for part in parts
        if part.ref != top
    ]


def _trimmed(parts: list[Part]) -> list[Part]:
    """The tree within :data:`PART_LIMIT`, its deepest level dropped first.

    Args:
        parts: The tree.

    Returns:
        At most :data:`PART_LIMIT` parts, whole levels at a time from the
        bottom; when the top level alone is over, its first ones.
    """
    while len(parts) > PART_LIMIT:
        deepest = max(part.level for part in parts)
        if deepest == 1:
            return parts[:PART_LIMIT]
        parts = [part for part in parts if part.level < deepest]
    return parts


def _pdf_entries(paper: str, provider: Provider) -> list[dict[str, Any]]:
    """A PDF's contents entries with their Reader refs.

    Args:
        paper: ``source:<id>``, an arXiv id or a provider id.
        provider: Who to ask for a non-arXiv paper's open-access PDF.

    Returns:
        ``{ref, title, level, page}`` per entry; empty with no PDF, no
        contents or no ``pdf`` extra.
    """
    url = pdf_service.paper_pdf_url(paper, provider)
    if not url:
        return []
    try:
        entries = pdf_service.get_pdf_contents(url).get("entries") or []
    except optional.MissingExtra:
        return []
    return [
        {"ref": f"pdf:{index}", "title": entry.get("title") or "", "level": entry.get("level") or 1, "page": entry.get("page")}
        for index, entry in enumerate(entries)
    ]


def _text_entries(doc: dict[str, Any]) -> list[dict[str, Any]]:
    """The arXiv render's sections, down to the placer's depth.

    Args:
        doc: The paper's structured document.

    Returns:
        ``{ref, title, level}`` per section.
    """
    return [
        {"ref": str(section["id"]), "title": arxiv_document.section_heading(section), "level": section["level"]}
        for section in doc.get("sections", [])
        if section.get("title") and section.get("level", 9) <= sections.DEPTH
    ]


def _document(paper: str, arxiv_id: str) -> dict[str, Any] | None:
    """The paper's arXiv render, when it has one.

    Args:
        paper: The course's paper id (``source:<id>`` has none).
        arxiv_id: Its arXiv id, if any.

    Returns:
        The document, or None.
    """
    found = arxiv.extract_id(arxiv_id or "") or (paper if arxiv.looks_arxiv(paper) else "")
    if not found or paper.startswith("source:"):
        return None
    doc = arxiv.get_document(found)
    return doc if doc.get("available") else None


def document_contents(paper: str, arxiv_id: str, provider: Provider) -> list[Part]:
    """A document's parts, as its table of contents nests them.

    A library source's from its PDF; a paper's from its arXiv render's
    sections when it has one (what the Reader shows), else its PDF's.

    Args:
        paper: ``source:<id>``, or the paper's provider id.
        arxiv_id: The paper's arXiv id, if any.
        provider: Who to ask for a non-arXiv paper's open-access PDF.

    Returns:
        The parts in reading order; empty when there are no contents to read
        (the breakdown then goes by concepts).

    Raises:
        Exception: Fetching the render or the PDF can fail; the caller treats
            it as no contents.
    """
    doc = _document(paper, arxiv_id)
    if doc is not None:
        found = _nested(_text_entries(doc))
        if found:
            return found
    ref = paper if paper.startswith("source:") else (arxiv_id or paper)
    return _nested(_pdf_entries(ref, provider))


def _branch(doc: dict[str, Any] | None, ref: str) -> list[dict[str, Any]]:
    """A render's section and every section inside it, in order.

    Args:
        doc: The paper's structured document, if it has one.
        ref: The section's id.

    Returns:
        The sections; empty when it isn't there.
    """
    found: list[dict[str, Any]] = []
    for section in (doc or {}).get("sections", []):
        if found and section.get("level", 9) <= found[0].get("level", 9):
            break
        if found or str(section.get("id")) == ref:
            found.append(section)
    return found


def titles_inside(paper: str, arxiv_id: str, provider: Provider, ref: str) -> list[str]:
    """The titles of the parts directly inside one part (v10.38.0).

    Args:
        paper: ``source:<id>``, or the paper's provider id.
        arxiv_id: The paper's arXiv id, if any.
        provider: Who to ask for a non-arXiv paper's open-access PDF.
        ref: The part's ref.

    Returns:
        Its own sections' titles, in reading order; empty for a bottom one.

    Raises:
        Exception: Fetching the render or the PDF can fail.
    """
    return [part.title for part in document_contents(paper, arxiv_id, provider) if part.parent == ref]


def outline_around(paper: str, arxiv_id: str, provider: Provider, ref: str) -> list[str]:
    """The document's outline around one part (v10.40.3), for saying where it fits.

    The top level, and at each level down to the part, what sits beside it: a
    book's full contents would run to hundreds of lines about other chapters.

    Args:
        paper: ``source:<id>``, or the paper's provider id.
        arxiv_id: The paper's arXiv id, if any.
        provider: Who to ask for a non-arXiv paper's open-access PDF.
        ref: The part's ref.

    Returns:
        A line per part in reading order, indented by depth, the part itself
        marked; empty when it isn't in the contents, or is all there is.

    Raises:
        Exception: Fetching the render or the PDF can fail.
    """
    parts = document_contents(paper, arxiv_id, provider)
    by_ref = {part.ref: part for part in parts}
    if ref not in by_ref:
        return []
    levels: set[str | None] = {None}
    above = by_ref[ref].parent
    while above is not None and above not in levels:
        levels.add(above)
        above = by_ref[above].parent if above in by_ref else None
    lines = [
        f"{'  ' * (part.level - 1)}- {part.title}{'  <- THIS SECTION' if part.ref == ref else ''}"
        for part in parts
        if part.parent in levels
    ]
    return lines if len(lines) > 1 else []


def part_figures(
    paper: str, arxiv_id: str, provider: Provider, part: Part, title: str
) -> list[images.Candidate]:
    """The figures that appear in one part, for its summary (v10.38.0).

    Only the document's own: nothing is searched. A library source's pages not
    looked at yet are, once (``sources.figures_on``). By page from
    a PDF, so a figure on a page two sections share is offered to both; exact
    from a render.

    Args:
        paper: ``source:<id>``, or the paper's provider id.
        arxiv_id: The paper's arXiv id, if any.
        provider: Who to ask for a non-arXiv paper's open-access PDF.
        part: The part.
        title: The document's title, for each figure's credit.

    Returns:
        The figures in reading order, those with nothing said about them left
        out (the summarizer picks by caption, not by sight).

    Raises:
        Exception: Reading the render or the PDF can fail; the caller writes
            the summary without figures then.
    """
    found: list[images.Candidate] = []
    if not part.ref.startswith("pdf:"):
        doc = _document(paper, arxiv_id)
        arxiv_ref = arxiv.extract_id(arxiv_id or "") or paper
        for section in _branch(doc, part.ref):
            for block in section.get("blocks", []):
                panels = block.get("images") or []
                if block.get("kind") != "figure" or not panels or not arxiv.is_render_url(panels[0]["src"]):
                    continue
                words = arxiv_document.inline_text(block.get("caption", []))
                caption = ": ".join(piece for piece in (block.get("tag") or "", words) if piece)
                found.append(
                    images.render_candidate(panels[0]["src"], caption, arxiv_ref, title, arxiv_ref, provider)
                )
    elif part.first_page is not None:
        first, last = part.first_page, part.last_page or part.first_page + PART_PAGES - 1
        if paper.startswith("source:"):
            source_id = paper.removeprefix("source:")
            found = [
                images.library_candidate(source_id, page, number, entry, title)
                for page, number, entry in sources.figures_on(source_id, first, last)
                if entry.get("kind", "figure") == "figure"
            ]
        else:
            ref = arxiv_id or paper
            url = pdf_service.paper_pdf_url(ref, provider)
            mined = pdf_service.get_pdf_floats(url) if url else {}
            found = [
                images.pdf_candidate(str(mined.get("token")), position, entry, url or "", title, ref, provider)
                for position, entry in enumerate(mined.get("floats") or [])
                if entry.get("kind", "figure") == "figure" and first <= (entry.get("page") or 0) <= last
            ]
    return [candidate for candidate in found if candidate.caption.strip()]


def part_text(
    paper: str, arxiv_id: str, provider: Provider, ref: str, whole: bool = False
) -> tuple[str, Part | None]:
    """One part's own text, for its concept breakdown or its lesson.

    Args:
        paper: ``source:<id>``, or the paper's provider id.
        arxiv_id: The paper's arXiv id, if any.
        provider: Who to ask for a non-arXiv paper's open-access PDF.
        ref: The part's ref.
        whole: All of it, however long, with every part inside it (v10.38.0,
            for the summarizer), rather than its opening.

    Returns:
        Up to :data:`PART_CHARS` of its text (a PDF part's first
        :data:`PART_PAGES` pages), or all of it, and the part; ``("", None)``
        when it can't be found or read.

    Raises:
        Exception: Fetching the render or the PDF can fail; the caller
            breaks the part down from its title then.
    """
    part = next((found for found in document_contents(paper, arxiv_id, provider) if found.ref == ref), None)
    if part is None:
        return "", None
    if ref.startswith("pdf:"):
        if part.first_page is None:
            return "", part
        source = paper if paper.startswith("source:") else (arxiv_id or paper)
        url = pdf_service.paper_pdf_url(source, provider)
        if not url:
            return "", part
        try:
            pages = pdf_service.get_pdf_pages(url).get("pages") or []
        except optional.MissingExtra:
            return "", part
        cut = part.first_page + PART_PAGES - 1
        if whole:
            text = "\n\n".join(pages[part.first_page - 1 : max(part.last_page or cut, part.first_page)])
            return text, part
        last = min(part.last_page or part.first_page, cut, len(pages))
        return "\n\n".join(pages[part.first_page - 1 : max(last, part.first_page)])[:PART_CHARS], part
    doc = _document(paper, arxiv_id)
    if whole:
        return "\n\n".join(arxiv_document.section_text(section) for section in _branch(doc, ref)), part
    found = next((section for section in sections.text_sections(doc) if section.id == ref), None) if doc else None
    return (found.text[:PART_CHARS] if found else ""), part
