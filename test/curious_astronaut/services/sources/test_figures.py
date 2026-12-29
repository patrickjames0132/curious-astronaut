"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Library figures (sources/figures.py): the layout miner's manifest from a
stored PDF, cached misses for sources without a file, on-demand rendering,
and (v9.64.0) the vision finder — lazy page scans with their neighbours,
results kept per page, a failed scan falling back to layout, page-addressed
rendering, and whole-book scans.

The vision model is never called: ``figure_scout.find_figures`` is replaced
by a scripted coroutine that reports what it was shown.

The stored PDF is synthesized with pymupdf directly at ``store.pdf_path`` —
no ingestion needed, since mining only cares about the file.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import fitz
import pytest

from curious_astronaut.services.pdf import PdfError
from curious_astronaut.services.sources import figures, store


def _store_pdf(source_id: str) -> None:
    """Write a one-page PDF with one caption-anchored figure for a source,
    and register the source row (resolve_page_figure validates against it)."""
    doc = fitz.open()
    page = doc.new_page(width=612, height=792)
    page.draw_rect(fitz.Rect(100, 100, 300, 250), color=(0, 0, 0), width=1)
    page.insert_text((100, 285), "Figure 1: A synthetic diagram.")
    doc.save(store.pdf_path(source_id))
    doc.close()
    with store.connect() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO sources (id, title, kind, origin, pages, n_chunks) "
            "VALUES (?, ?, 'pdf', 'test.pdf', 1, 0)",
            (source_id, f"Book {source_id}"),
        )


def test_manifest_from_stored_pdf():
    _store_pdf("src1")
    mined = figures.get_source_figures("src1")
    assert mined["available"] is True
    entry = mined["floats"][0]
    assert entry["kind"] == "figure" and entry["page"] == 1
    assert entry["caption"].startswith("Figure 1:")


def test_no_stored_pdf_is_cached_unavailable():
    assert figures.get_source_figures("ghost") == {"available": False, "floats": []}
    # The miss answers from cache — a file appearing later needs refresh=True.
    _store_pdf("ghost")
    assert figures.get_source_figures("ghost")["available"] is False
    assert figures.get_source_figures("ghost", refresh=True)["available"] is True


def test_render_source_figure_png_and_range():
    _store_pdf("src2")
    payload = figures.render_source_figure("src2", 0)
    assert payload.startswith(b"\x89PNG")
    with pytest.raises(PdfError):
        figures.render_source_figure("src2", 9)
    with pytest.raises(PdfError):
        figures.render_source_figure("nope", 0)


def test_resolve_page_figure_miss_lists_candidates_with_captions():
    """A wrong-page miss steers with CAPTIONS, not bare page numbers — the
    model must be able to judge relevance before attaching (the
    backup-diagrams incident, docs/bugs/)."""
    _store_pdf("src3")
    resolution, message = figures.resolve_page_figure("src3", 40, 1)
    # _store_pdf puts its one figure on page 1; page 40 has nothing.
    assert resolution is None
    assert "No figures on page 40" in message
    assert 'p.1 figure 1 "Figure 1: A synthetic diagram."' in message
    assert "Only attach one if it is what you want to show" in message


def test_resolve_page_figure_success_carries_entry():
    _store_pdf("src4")
    resolution, message = figures.resolve_page_figure("src4", 1, 1)
    assert message == ""
    assert (resolution["page"], resolution["number"]) == (1, 1)
    assert resolution["entry"]["caption"].startswith("Figure 1:")



# --- the vision finder (v9.64.0) -------------------------------------------------


def _store_book(source_id: str, pages: int = 5) -> None:
    """A multi-page PDF, one uncaptioned box drawn per page, with body text."""
    doc = fitz.open()
    for _ in range(pages):
        page = doc.new_page(width=612, height=792)
        page.insert_text((72, 80), "Some body text above the diagram, in the column.")
        page.draw_rect(fitz.Rect(200, 300, 400, 450), color=(0, 0, 0), width=1)
        page.insert_text((210, 380), "a label")
    doc.save(store.pdf_path(source_id))
    doc.close()
    with store.connect() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO sources (id, title, kind, origin, pages, n_chunks) "
            "VALUES (?, ?, 'pdf', 'book.pdf', ?, 0)",
            (source_id, f"Book {source_id}", pages),
        )


@pytest.fixture
def vision(monkeypatch):
    """Vision on, with a scripted finder. Returns the list of image sizes it was
    shown (one per page scanned); set ``vision.fail = True`` to make it raise.

    The scripted finder boxes the drawn rectangle LOOSELY (20pt of slack on
    every side, in pixels), so a test can see the box shrink to the ink."""
    from curious_astronaut.agents import factory
    from curious_astronaut.agents.orchestrators import figure_scout
    from curious_astronaut.config import config

    monkeypatch.setattr(config.sources.figures, "finder", "vision")
    monkeypatch.setattr(factory, "agent_ready", lambda agent_id: True)
    seen: list[tuple[int, int]] = []

    class Script(list):
        fail = False

    script = Script()

    async def fake_find(png, width, height):
        assert png.startswith(b"\x89PNG")
        seen.append((width, height))
        if script.fail:
            raise RuntimeError("model can't read images")
        scale = width / 612
        return [
            figure_scout.FoundFigure(
                kind="diagram", label=None, caption=None, description="A box with a label.",
                x0=round(180 * scale), y0=round(280 * scale),
                x1=round(420 * scale), y1=round(470 * scale),
            ),
            # An inset inside the first: dropped as a part of it.
            figure_scout.FoundFigure(
                kind="chart", label=None, caption=None, description="Part of the box.",
                x0=round(210 * scale), y0=round(310 * scale),
                x1=round(300 * scale), y1=round(390 * scale),
            ),
        ]

    monkeypatch.setattr(figure_scout, "find_figures", fake_find)
    script.seen = seen
    return script


def test_vision_scans_the_page_and_its_neighbours_once(vision):
    _store_book("bk1", pages=5)
    entries = figures.page_figures("bk1", 3)
    # neighbor_pages defaults to 2: pages 1-5 scanned together.
    assert len(vision.seen) == 5
    assert store.scanned_pages("bk1") == 5
    assert len(entries) == 1  # the inset was dropped as part of the box
    figures.page_figures("bk1", 4)
    assert len(vision.seen) == 5  # kept, never rescanned


def test_vision_box_is_shrunk_to_the_ink_inside_it(vision):
    _store_book("bk2", pages=1)
    (entry,) = figures.page_figures("bk2", 1)
    x0, y0, x1, y1 = entry["region"]
    # The drawn box is 200,300-400,450; the finder said 180,280-420,470.
    # Tightened to the ink (plus a 3pt render margin), not left loose.
    assert 195 <= x0 <= 199 and 295 <= y0 <= 299
    assert 401 <= x1 <= 405 and 451 <= y1 <= 455
    assert entry["kind"] == "figure"
    assert entry["description"] == "A box with a label."
    assert entry["caption"] == ""


def test_the_page_image_is_never_resized_by_the_model(vision):
    from curious_astronaut.services.pdf import ink

    _store_book("bk3", pages=1)
    figures.page_figures("bk3", 1)
    ((width, height),) = vision.seen
    assert ink._fits(width, height)
    assert max(width, height) > 1000  # big enough to read


def test_a_failed_scan_falls_back_to_layout_and_retries_later(vision):
    _store_pdf("bk4")  # one captioned figure the layout miner finds
    vision.fail = True
    entries = figures.page_figures("bk4", 1)
    assert entries and entries[0]["caption"].startswith("Figure 1:")
    assert store.get_page_figures("bk4", 1) is None  # not recorded as scanned
    vision.fail = False
    assert figures.page_figures("bk4", 1)[0]["description"] == "A box with a label."


def test_layout_setting_never_calls_the_model(vision, monkeypatch):
    from curious_astronaut.config import config

    monkeypatch.setattr(config.sources.figures, "finder", "layout")
    _store_pdf("bk5")
    entries = figures.page_figures("bk5", 1)
    assert entries[0]["caption"].startswith("Figure 1:")
    assert vision.seen == []


def test_no_model_means_layout(monkeypatch):
    """Vision chosen but its model can't run (no key): layout answers."""
    from curious_astronaut.agents import factory
    from curious_astronaut.config import config

    monkeypatch.setattr(config.sources.figures, "finder", "vision")
    monkeypatch.setattr(factory, "agent_ready", lambda agent_id: False)
    assert figures.vision_ready() is False
    _store_pdf("bk6")
    assert figures.page_figures("bk6", 1)[0]["caption"].startswith("Figure 1:")


def test_render_page_figure_png_and_range(vision):
    _store_book("bk7", pages=2)
    assert figures.render_page_figure("bk7", 1, 1).startswith(b"\x89PNG")
    with pytest.raises(PdfError):
        figures.render_page_figure("bk7", 1, 2)
    with pytest.raises(PdfError):
        figures.render_page_figure("nope", 1, 1)


def test_vision_miss_offers_the_scanned_neighbours(vision):
    _store_book("bk8", pages=3)
    store.set_page_figures("bk8", 2, "test", [])  # page 2: scanned, nothing on it
    resolution, message = figures.resolve_page_figure("bk8", 2, 1)
    assert resolution is None
    assert "No figures on page 2" in message
    assert 'p.1 figure 1 "A box with a label."' in message
    assert 'p.3 figure 1 "A box with a label."' in message


def test_figures_near_reports_page_and_position(vision):
    _store_book("bk9", pages=4)
    near = figures.figures_near("bk9", 2, 1)
    assert [(page, number) for page, number, _ in near] == [(1, 1), (2, 1), (3, 1)]
    assert figures.figure_url("bk9", 3, 1) == "/api/sources/bk9/page/3/figure/1"


def test_scan_book_scans_every_page_in_batches_and_reports_progress(vision):
    _store_book("bk10", pages=10)
    progress: list[tuple[int, int]] = []
    assert figures.scan_book("bk10", lambda done, total: progress.append((done, total))) == 10
    assert progress == [(8, 10), (10, 10)]
    assert figures.scan_book("bk10") == 0  # nothing left to scan


def test_scan_book_stops_when_asked(vision):
    _store_book("bk11", pages=10)
    assert figures.scan_book("bk11", should_stop=lambda: True) == 0


def test_the_first_scan_of_a_page_wins(vision):
    _store_book("bk12", pages=1)
    store.set_page_figures("bk12", 1, "first", [{"kind": "figure", "page": 1, "caption": "x", "region": [1, 1, 50, 50]}])
    store.set_page_figures("bk12", 1, "second", [])
    assert len(store.get_page_figures("bk12", 1)) == 1


def test_removing_a_source_removes_its_scanned_pages(vision):
    _store_book("bk13", pages=1)
    figures.page_figures("bk13", 1)
    store.delete_source("bk13")
    assert store.get_page_figures("bk13", 1) is None


def test_start_book_scan_runs_in_the_background_once(vision):
    import threading

    _store_book("bk14", pages=3)
    started = threading.Event()
    release = threading.Event()
    real_scan_book = figures.scan_book

    def gated(source_id, on_progress=None, should_stop=None):
        started.set()
        release.wait(5)
        return real_scan_book(source_id, on_progress, should_stop)

    import curious_astronaut.services.sources.figures as module

    module.scan_book = gated
    try:
        assert figures.start_book_scan("bk14") is True
        assert started.wait(5)
        assert "bk14" in figures.running_scans()
        assert figures.start_book_scan("bk14") is False  # already running
        release.set()
        for _ in range(100):
            if "bk14" not in figures.running_scans():
                break
            threading.Event().wait(0.05)
        assert "bk14" not in figures.running_scans()
        assert store.scanned_pages("bk14") == 3
    finally:
        module.scan_book = real_scan_book


def test_start_book_scan_needs_vision():
    _store_book("bk15", pages=1)
    assert figures.start_book_scan("bk15") is False



def test_a_figure_link_carries_its_box():
    """v9.67.0: the credit's link names the figure's box after its page, for
    the library's viewer to light; no region, no box."""
    link = figures.figure_link("s1", 86, {"region": [72, 100.25, 540, 380.04]})
    assert link == "/api/sources/s1/pdf#page=86&box=72.0,100.2,540.0,380.0"
    assert figures.figure_link("s1", 3, {"caption": "x"}) == "/api/sources/s1/pdf#page=3"


def test_a_sections_pages_are_scanned_and_a_whole_parts_are_not(monkeypatch):
    """v10.38.0: taking only figures already found left most of a book without."""
    scans = []
    monkeypatch.setattr(figures, "vision_ready", lambda: True)
    monkeypatch.setattr(figures, "_scan", lambda source_id, pages: scans.append((pages[0], pages[-1])))
    monkeypatch.setattr(figures, "known_figures", lambda source_id, first, last: [(first, 1, {})])
    assert figures.figures_on("qm", 40, 70) == [(40, 1, {})]
    assert scans == [(40, 63), (64, 70)]
    scans.clear()
    figures.figures_on("qm", 1, figures.SCAN_PAGES + 1)
    monkeypatch.setattr(figures, "vision_ready", lambda: False)
    figures.figures_on("qm", 40, 42)
    assert scans == []
