"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Figures out of the user's own uploaded PDFs — the library twin of
``services/pdf``'s open-access mining.

Since v5.28.0 an uploaded PDF's original file is kept beside its indexed text
(``store.pdf_path``), so figures can be cut from the user's own material, by
one of two **finders** (``config.sources.figures.finder``, v9.64.0):

* **layout** — the caption-anchored miner that also mines journal papers
  (``services.pdf.floats``): free and local, one **figure manifest** per
  source (kind, page, caption, region — cached in SQLite; no pixels stored).
  It finds only captioned figures, and its boxes can spread over body text.
* **vision** — each page is shown to the ``figure_scout`` agent's model,
  which boxes every figure, diagram, table and algorithm, captioned or not;
  each box is then shrunk to the ink inside it (``services/pdf/ink.py``).
  Pages are scanned **lazily** (a requested page plus
  ``neighbor_pages`` on each side, in parallel) or the whole book after
  upload (``scan: "upload"``, ``scan_book``), and each scanned page is kept
  in the library database (``store.page_figures``) for good. Vision runs only
  when its model can (``vision_ready``); otherwise, and for any page whose
  scan failed, the layout miner answers.

Either way a figure is addressed by **page and position on the page**:
``/api/sources/<id>/page/<p>/figure/<k>`` (``figure_url``), the same address
the agents' ``show_source_figure`` tools use. The older whole-manifest
address, ``/api/sources/<id>/figure/<n>``, still serves layout figures for
links made before v9.64.0.

URL sources and sources ingested before the file was kept have no PDF on disk
and degrade to "no figures", never an error.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import asyncio
import logging
import threading
from collections.abc import Callable
from typing import TYPE_CHECKING

from ... import optional
from ...config import config
from ...storage import cache
from ..pdf import floats, ink
from ..pdf.errors import PdfError
from . import store

if TYPE_CHECKING:  # the `pdf` extra, and the agent only for its output type
    import fitz

    from ...agents.orchestrators.figure_scout import FoundFigure

log = logging.getLogger(__name__)

# Same reasoning as the OA-PDF caches: the file is immutable, but the mining
# heuristics improve — a month TTL rolls better extraction out by itself
# (docs/pdf-mining.md tells the full story).
CACHE_TTL = 60 * 60 * 24 * 30

# How a wrong-page miss lists the extractable candidates (see
# resolve_page_figure): enough caption to judge relevance, few enough
# entries to stay a steering message rather than a dump.
_MAX_CANDIDATES = 8
_CANDIDATE_CAPTION = 80


def get_source_figures(source_id: str, *, refresh: bool = False) -> dict:
    """The figure manifest mined from a source's stored PDF, cached.

    Args:
        source_id: The source's id.
        refresh: When True, bypass the cached manifest and re-mine.

    Returns:
        ``{"available": bool, "floats": [...]}`` — each entry as
        ``services.pdf.floats.extract_floats`` describes it. ``available``
        is False (empty list) for URL sources, sources ingested before the
        PDF was kept, and PDFs where nothing anchors; misses are cached.
    """
    # v3: v1 manifests were mined with paper-sized caps (80 pages / 12
    # floats) that silently truncated textbooks; v2 still dropped
    # small-piece line drawings (backup diagrams). Key bumps remine.
    key = f"srcfloats:v3:{source_id}"
    if not refresh:
        cached = cache.get(key, CACHE_TTL)
        if cached is not None:
            return cached
    path = store.pdf_path(source_id)
    if not path.exists():
        result = {"available": False, "floats": []}
        cache.set(key, result)
        return result
    mined = floats.extract_floats(
        path,
        max_floats=config.pdf.library_documents.max_floats,
        max_pages=config.pdf.library_documents.max_pages,
    )
    result = {"available": bool(mined), "floats": mined}
    cache.set(key, result)
    return result


def resolve_page_figure(source_id: str, page: int, figure: int) -> tuple[dict | None, str]:
    """Resolve "figure N on page P of source S" against the active finder.

    The core of the researcher's ``show_source_figure`` tools: both address
    figures the way passages are cited (source + page), and both need the
    same steerable error text when the address misses; only budgets, traces
    and events differ, and those stay in each agent's wrapper.

    Args:
        source_id: The source's id.
        page: The 1-based page the figure should be on.
        figure: Which figure on that page, 1-based.

    Returns:
        ``(resolution, "")`` on success — ``resolution`` carrying ``title``,
        ``page``, ``number`` (the figure's 1-based position on the page, as in
        ``figure_url``) and ``entry`` — or ``(None, message)`` with
        model-steerable text: unknown source, a page without figures
        (listing nearby ones; a source with no stored PDF has none), or a
        figure number past the page's count.
    """
    source = store.get_source(source_id)
    if source is None or page < 1 or figure < 1:
        return None, (
            f"Invalid figure request (source_id={source_id!r}, page={page}, figure={figure})."
        )
    title = source["title"]
    on_page = page_figures(source_id, page)
    if not on_page:
        # List the nearby candidates WITH captions, so the model can judge
        # whether any is actually the figure it wants — a bare page list
        # invites grabbing an unrelated figure and mislabeling it
        # (docs/bugs/: the backup-diagrams incident). Nearest pages first:
        # in a 500-page textbook the useful candidates are the ones around
        # the cited page, not chapter 1's.
        nearby = _miss_candidates(source_id, page)
        nearby.sort(key=lambda found: (abs(found[0] - page), found[0], found[1]))
        shown = sorted(nearby[:_MAX_CANDIDATES], key=lambda found: (found[0], found[1]))
        if not shown:
            return None, (
                f'No figures found on page {page} of "{title}" or the pages around it. '
                "Explain in prose instead."
            )
        candidates = "; ".join(
            f'p.{found_page} figure {number} "{_summary(entry)[:_CANDIDATE_CAPTION]}"'
            for found_page, number, entry in shown
        )
        more = " …" if len(nearby) > _MAX_CANDIDATES else ""
        return None, (
            f'No figures on page {page} of "{title}". Figures nearby: '
            f"{candidates}{more}. Only attach one if it is what you want to show — "
            f"otherwise explain in prose instead."
        )
    if figure > len(on_page):
        return None, (
            f'Page {page} of "{title}" has only {len(on_page)} figure(s); '
            f"{figure} doesn't exist."
        )
    entry = on_page[figure - 1]
    return {"title": title, "page": page, "number": figure, "entry": entry}, ""


def render_source_figure(source_id: str, index: int) -> bytes:
    """Render one of a source's manifest entries to PNG.

    Args:
        source_id: The source's id.
        index: 0-based index into the source's figure manifest.

    Returns:
        PNG bytes.

    Raises:
        PdfError: When the source has no stored PDF, the index is out of
            range, or rendering fails.
    """
    mined = get_source_figures(source_id)
    entries = mined.get("floats") or []
    if not 0 <= index < len(entries):
        raise PdfError(f"figure index {index} out of range for source {source_id!r}")
    entry = entries[index]
    path = store.pdf_path(source_id)
    if not path.exists():
        raise PdfError(f"no stored PDF for source {source_id!r}")
    return floats.render_float(path, entry["page"], entry["region"])


# --- page-addressed figures, from either finder (v9.64.0) ------------------------

#: The vision finder's kinds, folded onto the miner's three. ``kind`` stays
#: what callers filter on (the tutor wants pictures, not tables).
_KINDS = {
    "figure": "figure",
    "diagram": "figure",
    "chart": "figure",
    "photo": "figure",
    "table": "table",
    "algorithm": "algorithm",
    "code": "algorithm",
}

_RENDER_PAD = 3
"""Points of margin around a tightened box when it is rendered, so ink at its
edge isn't shaved."""

_BOOK_BATCH = 8
SCAN_PAGES = 60
"""The longest run ``figures_on`` scans: a long chapter."""
_RUN_BATCH = 24
"""Pages scanned at once by ``scan_book``: parallel enough to finish a
500-page book in a few minutes, few enough to stay under rate limits."""


def figure_url(source_id: str, page: int, number: int) -> str:
    """The address one figure is served at.

    Args:
        source_id: The source's id.
        page: The figure's 1-based page.
        number: Its 1-based position on the page.

    Returns:
        The route path.
    """
    return f"/api/sources/{source_id}/page/{page}/figure/{number}"


def figure_link(source_id: str, page: int, entry: dict) -> str:
    """Where a figure's credit leads: the source's PDF at its page, and its box.

    The frontend opens it in the library's viewer at the page with the box
    lit (v9.67.0); a browser's own PDF viewer reads the ``page`` and ignores
    the ``box``, so the link still works opened in a tab.

    Args:
        source_id: The source's id.
        page: The figure's 1-based page.
        entry: Its entry, from either finder; its ``region`` (PDF points,
            from the page's top left) is the box, when it has one.

    Returns:
        ``/api/sources/<id>/pdf#page=<p>`` with ``&box=x0,y0,x1,y1`` added.
    """
    link = f"/api/sources/{source_id}/pdf#page={page}"
    region = entry.get("region")
    if isinstance(region, list | tuple) and len(region) == 4:
        link += "&box=" + ",".join(f"{float(edge):.1f}" for edge in region)
    return link


def _summary(entry: dict) -> str:
    """What a figure is, in words: its caption, else its description.

    Args:
        entry: A figure entry from either finder.

    Returns:
        The caption, the vision finder's description for an uncaptioned
        element, or "(no caption)".
    """
    return entry.get("caption") or entry.get("description") or "(no caption)"


def vision_ready() -> bool:
    """Whether figures should come from the vision finder right now.

    Returns:
        True when Settings choose vision and the figure scout's model has a
        configured vendor; False sends everything to the layout miner.
    """
    if config.sources.figures.finder != "vision":
        return False
    from ...agents import factory
    from ...agents.orchestrators.figure_scout import AGENT_ID

    return factory.agent_ready(AGENT_ID)


def _miss_candidates(source_id: str, page: int) -> list[tuple[int, int, dict]]:
    """The figures to offer when the page asked for has none.

    Args:
        source_id: The source's id.
        page: The figureless page.

    Returns:
        ``(page, number, entry)`` per candidate. Under vision, the figures on
        the neighbouring pages (just scanned with the page itself); under
        layout, every captioned figure in the book, since its manifest is free
        and the nearest may be chapters away.
    """
    if vision_ready():
        return figures_near(source_id, page, config.sources.figures.neighbor_pages)
    return [
        (found_page, number, entry)
        for found_page, entries in _layout_pages(source_id).items()
        for number, entry in enumerate(entries, start=1)
    ]


def _layout_pages(source_id: str) -> dict[int, list[dict]]:
    """The layout miner's manifest, grouped by page.

    Args:
        source_id: The source's id.

    Returns:
        ``{page: [entries in manifest order]}``.
    """
    pages: dict[int, list[dict]] = {}
    for entry in get_source_figures(source_id).get("floats") or []:
        pages.setdefault(entry["page"], []).append(entry)
    return pages


def _page_count(source_id: str) -> int:
    """How many pages a source's stored PDF has.

    Args:
        source_id: The source's id.

    Returns:
        The page count, or 0 when the source has no stored PDF.
    """
    source = store.get_source(source_id)
    if source and source.get("pages"):
        return int(source["pages"])
    path = store.pdf_path(source_id)
    if not path.exists():
        return 0
    fitz = optional.require("fitz", "pdf")
    with fitz.open(path) as doc:
        return int(doc.page_count)


def _entries_from(
    page: fitz.Page, found: list[FoundFigure], width: int, height: int
) -> list[dict]:
    """Turn the finder's pixel boxes on one page into clean figure entries.

    Args:
        page: The loaded page.
        found: The finder's elements on it.
        width: The rendered image's width in pixels.
        height: Its height in pixels.

    Returns:
        Entries shaped like the miner's (``kind``, ``page``, ``caption``,
        ``region``) plus ``label`` and ``description``, nested duplicates
        dropped, each box shrunk to its ink.
    """
    boxes, kept = [], []
    for item in found:
        rect = ink.to_points(page, (item.x0, item.y0, item.x1, item.y1), width, height)
        if rect is not None:
            boxes.append(rect)
            kept.append(item)
    pieces = ink.ink(page)
    page_rect = page.rect
    entries = []
    for index in ink.drop_nested(boxes):
        item = kept[index]
        region = ink.tighten(boxes[index], pieces) + (
            -_RENDER_PAD, -_RENDER_PAD, _RENDER_PAD, _RENDER_PAD
        )
        region &= page_rect
        entries.append(
            {
                "kind": _KINDS.get(item.kind, "figure"),
                "page": page.number + 1,
                "caption": (item.caption or "").strip(),
                "label": (item.label or "").strip(),
                "description": item.description.strip(),
                "region": [region.x0, region.y0, region.x1, region.y1],
            }
        )
    return entries


def _scan(source_id: str, pages: list[int]) -> int:
    """Scan pages with the vision finder, in parallel, and keep the results.

    Pages already scanned are skipped. A page whose scan fails is left
    unscanned — logged, not raised — so the layout miner answers for it and a
    later request tries again.

    Args:
        source_id: The source's id.
        pages: 1-based pages to scan (any order; out-of-range pages ignored).

    Returns:
        How many pages were newly scanned.
    """
    from ...agents import factory, streams
    from ...agents.orchestrators import figure_scout

    path = store.pdf_path(source_id)
    if not path.exists():
        return 0
    fitz = optional.require("fitz", "pdf")
    finder = factory.agent_entry(figure_scout.AGENT_ID).model
    scanned = 0
    with fitz.open(path) as doc:
        todo = sorted(
            {
                page
                for page in pages
                if 1 <= page <= doc.page_count
                and store.get_page_figures(source_id, page) is None
            }
        )
        if not todo:
            return 0
        rendered = {page: ink.page_image(doc.load_page(page - 1)) for page in todo}

        async def find_all() -> list[list[FoundFigure] | BaseException]:
            return await asyncio.gather(
                *(
                    figure_scout.find_figures(png, width, height)
                    for png, width, height in rendered.values()
                ),
                return_exceptions=True,
            )

        results = streams.run(find_all())
        for page, result in zip(rendered, results, strict=True):
            if isinstance(result, BaseException):
                log.warning(
                    "figure scout failed on p.%d of %s: %s", page, source_id, result
                )
                continue
            _, width, height = rendered[page]
            entries = _entries_from(doc.load_page(page - 1), result, width, height)
            store.set_page_figures(source_id, page, finder, entries)
            scanned += 1
    return scanned


def page_figures(source_id: str, page: int) -> list[dict]:
    """The figures on one page, from the active finder.

    Under vision, an unscanned page is scanned first, together with
    ``neighbor_pages`` on each side (figures often sit a page after the text
    about them, and the miss message lists them). A page vision couldn't scan
    falls back to the layout miner's figures for it.

    Args:
        source_id: The source's id.
        page: The 1-based page.

    Returns:
        The page's figure entries, in reading order as found (empty when none).
    """
    if vision_ready():
        found = store.get_page_figures(source_id, page)
        if found is None:
            reach = config.sources.figures.neighbor_pages
            _scan(source_id, list(range(page - reach, page + reach + 1)))
            found = store.get_page_figures(source_id, page)
        if found is not None:
            return found
    return _layout_pages(source_id).get(page, [])


def figures_near(source_id: str, page: int, reach: int) -> list[tuple[int, int, dict]]:
    """Every figure within ``reach`` pages of ``page``, from the active finder.

    Args:
        source_id: The source's id.
        page: The 1-based page to look around.
        reach: Pages on each side to include.

    Returns:
        ``(page, number, entry)`` per figure, page order — ``number`` being
        its 1-based position on its page, as in ``figure_url``.
    """
    pages = [near for near in range(page - reach, page + reach + 1) if near >= 1]
    if vision_ready():
        _scan(source_id, pages)
    layout = None
    found: list[tuple[int, int, dict]] = []
    for near in pages:
        entries = store.get_page_figures(source_id, near) if vision_ready() else None
        if entries is None:
            if layout is None:
                layout = _layout_pages(source_id)
            entries = layout.get(near, [])
        found.extend((near, number, entry) for number, entry in enumerate(entries, start=1))
    return found


def known_figures(
    source_id: str, first: int = 1, last: int | None = None
) -> list[tuple[int, int, dict]]:
    """Every figure found so far, page by page, scanning nothing (v10.15.0).

    For the Reader's PDF view, which marks each figure with ✦: a page vision
    scanned keeps vision's figures, any other the layout miner's. Unlike
    ``figures_near`` it never starts a scan, since a whole book's would
    cost minutes and money for marks on pages nobody may open.

    Args:
        source_id: The source's id.
        first: The first page to look on (1-based).
        last: The last one; None for the document's.

    Returns:
        ``(page, number, entry)`` per figure, page order, ``number`` its
        1-based position on its page as in ``figure_url``.
    """
    layout = _layout_pages(source_id)
    found: list[tuple[int, int, dict]] = []
    pages = _page_count(source_id)
    for page in range(first, (pages if last is None else min(last, pages)) + 1):
        entries = store.get_page_figures(source_id, page) if vision_ready() else None
        if entries is None:
            entries = layout.get(page, [])
        found.extend((page, number, entry) for number, entry in enumerate(entries, start=1))
    return found


def figures_on(source_id: str, first: int, last: int) -> list[tuple[int, int, dict]]:
    """Every figure on a run of pages, from the active finder (v10.38.0).

    For a section's summary. Under vision its unscanned pages are scanned
    first, a couple of dozen side by side (about four seconds), and kept, so a
    page is only ever scanned once. A run past ``SCAN_PAGES`` (a book's whole
    part) takes what is already found instead.

    Args:
        source_id: The source's id.
        first: The first page (1-based).
        last: The last one.

    Returns:
        ``(page, number, entry)`` per figure, as ``known_figures``.
    """
    if vision_ready() and last - first < SCAN_PAGES:
        for start in range(first, last + 1, _RUN_BATCH):
            _scan(source_id, list(range(start, min(start + _RUN_BATCH, last + 1))))
    return known_figures(source_id, first, last)


def render_page_figure(source_id: str, page: int, number: int) -> bytes:
    """Render one page-addressed figure to PNG.

    Args:
        source_id: The source's id.
        page: The figure's 1-based page.
        number: Its 1-based position on the page.

    Returns:
        PNG bytes.

    Raises:
        PdfError: When the source has no stored PDF, the page has no such
            figure, or rendering fails.
    """
    path = store.pdf_path(source_id)
    if not path.exists():
        raise PdfError(f"no stored PDF for source {source_id!r}")
    entries = page_figures(source_id, page)
    if not 1 <= number <= len(entries):
        raise PdfError(f"no figure {number} on p.{page} of source {source_id!r}")
    return floats.render_float(path, page, entries[number - 1]["region"])


def scan_book(
    source_id: str,
    on_progress: Callable[[int, int], None] | None = None,
    should_stop: Callable[[], bool] | None = None,
) -> int:
    """Scan every page of a source with the vision finder (``scan: "upload"``).

    Runs in batches of ``_BOOK_BATCH`` pages; pages already scanned are
    skipped, so a scan interrupted by a restart picks up where it stopped.

    Args:
        source_id: The source's id.
        on_progress: Called with ``(pages done, total)`` after each batch.
        should_stop: Polled between batches; True ends the scan early.

    Returns:
        How many pages were newly scanned.
    """
    total = _page_count(source_id)
    scanned = 0
    for first in range(1, total + 1, _BOOK_BATCH):
        if should_stop is not None and should_stop():
            break
        scanned += _scan(source_id, list(range(first, min(first + _BOOK_BATCH, total + 1))))
        if on_progress is not None:
            on_progress(min(first + _BOOK_BATCH - 1, total), total)
    return scanned


# --- whole-book scans in the background (``scan: "upload"``) --------------------

_scans: dict[str, tuple[int, int]] = {}
"""Running book scans: source id → (pages done, total)."""
_scans_lock = threading.Lock()


def start_book_scan(source_id: str) -> bool:
    """Scan a whole book in a background thread, unless one is running.

    Args:
        source_id: The source's id.

    Returns:
        True when a scan was started; False when one was already running or
        vision can't run.
    """
    if not vision_ready():
        return False
    with _scans_lock:
        if source_id in _scans:
            return False
        _scans[source_id] = (0, 0)

    def progress(done: int, total: int) -> None:
        with _scans_lock:
            _scans[source_id] = (done, total)

    def work() -> None:
        try:
            # Stops early if the book is removed meanwhile.
            scan_book(source_id, progress, lambda: store.get_source(source_id) is None)
        except Exception:
            log.exception("figure scan of %s failed", source_id)
        finally:
            with _scans_lock:
                _scans.pop(source_id, None)

    threading.Thread(target=work, name=f"figure-scan-{source_id}", daemon=True).start()
    return True


def running_scans() -> dict[str, dict[str, int]]:
    """The book scans in progress, for the Library's progress line.

    Returns:
        ``{source_id: {"done": pages, "total": pages}}``.
    """
    with _scans_lock:
        return {
            source_id: {"done": done, "total": total}
            for source_id, (done, total) in _scans.items()
        }
