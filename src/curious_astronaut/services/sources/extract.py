"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Turn a raw source into clean text, in blocks, ready to chunk.

Two extractors — ``extract_pdf`` (pymupdf: text blocks with their pages, and
the PDF outline's headings found among them) and ``fetch_url`` (a web page
reduced to readable text). Cutting that text into passages is
``chunking.py``'s job.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import re
import urllib.error
import urllib.request
from difflib import SequenceMatcher
from pathlib import Path

from ... import optional
from ...config import config
from ...integrations.arxiv import html_to_text
from .chunking import Block
from .errors import SourceError


def extract_pdf(path: str | Path) -> tuple[list[Block], int]:
    """Extract a PDF's text as blocks, marking where its outline's sections start.

    Blocks are PyMuPDF's text blocks — paragraph-ish runs, in the page's own
    order — which is the grain the ``paragraph`` and ``section`` chunking
    strategies keep whole. Image blocks are skipped.

    Args:
        path: Filesystem path to the PDF.

    Returns:
        A ``(blocks, total)`` tuple: the text blocks of every page that had
        extractable text (1-based page numbers), with ``starts_section`` set on
        the blocks the outline's headings land on, and the document's full
        page count.

    Raises:
        SourceError: For a scanned/image-only PDF (no extractable text — OCR
            isn't supported yet), or when no text was found at all.
        fitz.FileDataError: When the file isn't a readable PDF.
    """
    fitz = optional.require("fitz", "pdf")

    doc = fitz.open(path)
    try:
        total = doc.page_count
        page_blocks: dict[int, list[tuple[float, str]]] = {}
        for index in range(total):
            found = [
                (float(entry[1]), entry[4])
                for entry in doc.load_page(index).get_text("blocks")
                if entry[6] == 0 and entry[4].strip()  # type 0 = text, not image
            ]
            if found:
                page_blocks[index + 1] = found
        heights = {page: float(doc.load_page(page - 1).rect.height) for page in page_blocks}
        heads = _heading_blocks(doc.get_toc(simple=False), page_blocks, heights)
    finally:
        doc.close()
    if total >= 3 and sum(len(text) for found in page_blocks.values() for _, text in found) < 100:
        raise SourceError(
            "This PDF appears to be scanned/image-only — no extractable text. "
            "OCR isn't supported yet."
        )
    if not page_blocks:
        raise SourceError("No extractable text found in this PDF.")
    blocks = [
        Block(page, text, (page, position) in heads)
        for page, found in page_blocks.items()
        for position, (_, text) in enumerate(found)
    ]
    return blocks, total


def _squash(text: str) -> str:
    """Reduce text to lowercase letters and digits, for heading matching.

    Args:
        text: Any text.

    Returns:
        Only its ASCII letters and digits, lowercased — so "6.5 Q-learning:" and
        "Q-learning:" compare on their words, not their punctuation.
    """
    return re.sub(r"[^a-z0-9]", "", text.lower())


def _heading_blocks(
    toc: list, page_blocks: dict[int, list[tuple[float, str]]], heights: dict[int, float]
) -> set[tuple[int, int]]:
    """Find the block each outline entry's heading is.

    An outline entry names a page and, usually, a point on it — but not
    reliably in the same coordinates: some PDFs' points are measured from the
    page's top, others (named destinations) from its bottom. And matching the
    title alone isn't enough either, because a book's running header repeats
    the section title at the top of every page. So the heading is the block
    whose text best matches the title, ties broken by nearness to the point
    read either way up. A title is compared on its letters and digits only:
    broken ligatures in the text layer ("O↵-policy" for "Off-policy") then
    cost a few characters of similarity rather than the match.

    Args:
        toc: ``doc.get_toc(simple=False)`` — ``[level, title, page, dest]``.
        page_blocks: ``{page: [(top_y, text)]}`` for pages with text.
        heights: ``{page: page_height}``.

    Returns:
        ``{(page, block_position)}`` for every heading found.
    """
    heads: set[tuple[int, int]] = set()
    for entry in toc:
        title, listed = _squash(entry[1]), entry[2]
        if not title:
            continue
        dest = entry[3] if len(entry) > 3 and isinstance(entry[3], dict) else {}
        point = dest.get("to")
        # Some outlines point one page early (the destination sits at the
        # foot of the page before the heading), so the next page is a
        # fallback — read from its top, since the point was for the other.
        for page in (listed, listed + 1):
            found = page_blocks.get(page)
            if not found:
                continue
            if page == listed and point is not None:
                targets = [float(point.y), heights[page] - float(point.y)]
            else:
                targets = [0.0]
            position = _best_heading(title, found, targets)
            if position is not None:
                heads.add((page, position))
                break
    return heads


def _best_heading(title: str, found: list[tuple[float, str]], targets: list[float]) -> int | None:
    """Pick the block on one page that is the heading for ``title``.

    Args:
        title: The outline title, squashed (see ``_squash``).
        found: The page's ``[(top_y, text)]`` blocks.
        targets: Where the heading is expected, as y positions.

    Returns:
        The heading block's position on the page, or None when no block's
        text is close enough to the title.
    """
    scored = [
        (SequenceMatcher(None, title, _squash(text)[: len(title) + 12]).ratio(), top, position)
        for position, (top, text) in enumerate(found)
    ]
    matches = [match for match in scored if match[0] >= 0.75]
    if not matches:
        return None
    # Near-equal matches (the heading and its running header) are a tie; the
    # one nearest the outline's point is the heading.
    best_score = max(score for score, _, _ in matches)
    _, position = min(
        (min(abs(top - target) for target in targets), position)
        for score, top, position in matches
        if score >= best_score - 0.1
    )
    return position


_TITLE_RE = re.compile(r"<title[^>]*>(.*?)</title>", re.IGNORECASE | re.DOTALL)


def fetch_url(url: str) -> tuple[str, str | None]:
    """Fetch a web page and reduce it to readable text.

    Args:
        url: The page URL.

    Returns:
        A ``(readable_text, page_title)`` tuple; the title is None when the page
        declares none.

    Raises:
        SourceError: On network failure or when no readable text could be
            extracted.
    """
    request = urllib.request.Request(url, headers={"User-Agent": "curious-astronaut/1.1"})
    try:
        with urllib.request.urlopen(request, timeout=config.providers.s2.timeout) as response:
            raw = response.read()
    except (urllib.error.URLError, urllib.error.HTTPError) as exc:
        raise SourceError(f"Couldn't fetch {url}: {exc}") from exc
    html = raw.decode("utf-8", errors="replace")
    text = html_to_text(html)
    if not text.strip():
        raise SourceError(f"No readable text extracted from {url}.")
    match = _TITLE_RE.search(html)
    title = " ".join(match.group(1).split()) if match else None
    return text, title
