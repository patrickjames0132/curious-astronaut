"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Text extraction (sources/extract.py): extract_pdf's blocks, and the PDF
outline's headings found among them.

Real PDFs are built in-memory with pymupdf — the same library ingestion uses —
so ``extract_pdf`` and the scanned-PDF rejection run against genuine documents,
offline.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest

from curious_astronaut.services import sources
from curious_astronaut.services.sources import extract

# --- extract_pdf (real in-memory PDFs) ------------------------------------------

def make_pdf(path, page_texts: list[str]):
    """Write a real PDF with one page per entry (empty string = blank page)."""
    import fitz

    doc = fitz.open()
    for text in page_texts:
        page = doc.new_page()
        if text:
            page.insert_text((72, 72), text)
    doc.save(path)
    doc.close()


def test_extract_pdf_per_page_text(tmp_path):
    pdf = tmp_path / "doc.pdf"
    # Realistic page lengths — 3+ pages under 100 total chars would (rightly)
    # trip the scanned-PDF heuristic.
    make_pdf(pdf, ["Alpha " * 20, "", "Gamma " * 20])
    blocks, total = extract.extract_pdf(pdf)
    assert total == 3
    assert [block.page for block in blocks] == [1, 3]  # blank page 2 dropped, numbering kept
    assert "Alpha" in blocks[0].text
    assert not any(block.starts_section for block in blocks)  # no outline, no headings


def test_extract_pdf_rejects_scanned(tmp_path):
    pdf = tmp_path / "scan.pdf"
    make_pdf(pdf, ["", "", ""])  # 3 pages, no extractable text
    with pytest.raises(sources.SourceError, match="scanned"):
        extract.extract_pdf(pdf)


def make_outlined_pdf(path):
    """A two-page "book" with an outline, built the way LaTeX books are.

    Page 1 carries a running header repeating the section title above the
    end of the previous section, then the real heading lower down — the
    trap a title-only match falls into. Page 2's heading is listed one page
    early in the outline, as some books' outlines do.
    """
    import fitz

    doc = fitz.open()
    first = doc.new_page()
    first.insert_text((72, 50), "6.5 Q-learning: Off-policy TD Control 131")
    first.insert_text((72, 120), "the end of the previous section about Sarsa.")
    first.insert_text((72, 300), "6.5 Q-learning: Off-policy TD Control")
    first.insert_text((72, 340), "One of the early breakthroughs in reinforcement learning.")
    second = doc.new_page()
    second.insert_text((72, 80), "6.6 Expected Sarsa")
    second.insert_text((72, 120), "Consider the learning algorithm that is just like Q-learning.")
    doc.set_toc([
        [1, "Q-learning: Off-policy TD Control", 1, {"kind": 1, "to": fitz.Point(72, 290)}],
        [1, "6.6 Expected Sarsa", 1, {"kind": 1, "to": fitz.Point(72, 700)}],
    ])
    doc.save(path)
    doc.close()


def test_extract_pdf_finds_outline_headings_not_running_headers(tmp_path):
    pdf = tmp_path / "book.pdf"
    make_outlined_pdf(pdf)
    blocks, _ = extract.extract_pdf(pdf)
    heads = [(block.page, block.text.split()[0]) for block in blocks if block.starts_section]
    # The heading at y=300, not the running header at y=50 that repeats it;
    # and 6.6 found on page 2 although the outline lists it on page 1.
    assert len(heads) == 2
    first = next(block for block in blocks if block.starts_section)
    assert first.page == 1 and "131" not in first.text
    assert heads[1] == (2, "6.6")
