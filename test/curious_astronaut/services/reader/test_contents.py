"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
A document's own parts (2026-12-27), on the real shapes of two textbooks'
outlines: nesting and pages from a PDF's contents, front and back matter,
summaries and exercises left out with whatever sits under them, a lone top
entry unwrapped, a broken outline's stray page mended, the deepest level
dropped first past the cap, a paper's arXiv sections preferred to its PDF,
and one part's own text read from its pages. All offline.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from curious_astronaut.agents.orchestrators.tutor import PaperSection
from curious_astronaut.services.reader import contents

#: The shape of Sutton & Barto's outline: front matter, Parts holding
#: chapters holding sections, chapter summaries, back matter, and one
#: chapter whose outline entry says page 1.
SUTTON = [
    {"title": "Preface to the Second Edition", "level": 1, "page": 13},
    {"title": "Summary of Notation", "level": 1, "page": 19},
    {"title": "I   Tabular Solution Methods", "level": 1, "page": 44},
    {"title": "Multi-armed Bandits", "level": 2, "page": 47},
    {"title": "A k-armed Bandit Problem", "level": 3, "page": 47},
    {"title": "Incremental Implementation", "level": 3, "page": 52},
    {"title": "Summary", "level": 3, "page": 64},
    {"title": "Monte Carlo Methods", "level": 2, "page": 113},
    {"title": "Incremental Implementation", "level": 3, "page": 131},
    {"title": "II   Approximate Solution Methods", "level": 1, "page": 214},
    {"title": "Policy Gradient Methods", "level": 2, "page": 1},
    {"title": "[23pt][l]13.1Policy Approximation", "level": 3, "page": 344},
    {"title": "References", "level": 2, "page": 503},
    {"title": "Index", "level": 2, "page": 503},
]


def _pdf(monkeypatch, entries: list[dict], pages: list[str] | None = None) -> None:
    """Serve a PDF with these contents (and pages) to the service."""
    monkeypatch.setattr(contents.pdf_service, "paper_pdf_url", lambda ref, provider: f"pdf://{ref}")
    monkeypatch.setattr(contents.pdf_service, "get_pdf_contents", lambda url: {"entries": entries})
    monkeypatch.setattr(contents.pdf_service, "get_pdf_pages", lambda url: {"pages": pages or []})


def test_a_books_contents_nest_with_their_pages(monkeypatch):
    _pdf(monkeypatch, SUTTON)
    parts = contents.document_contents("source:sutton", "", "s2")
    assert [(part.ref, part.title, part.level, part.parent) for part in parts] == [
        ("pdf:2", "I Tabular Solution Methods", 1, None),
        ("pdf:3", "Multi-armed Bandits", 2, "pdf:2"),
        ("pdf:4", "A k-armed Bandit Problem", 3, "pdf:3"),
        ("pdf:5", "Incremental Implementation", 3, "pdf:3"),
        ("pdf:7", "Monte Carlo Methods", 2, "pdf:2"),
        ("pdf:8", "Incremental Implementation", 3, "pdf:7"),
        ("pdf:9", "II Approximate Solution Methods", 1, None),
        ("pdf:10", "Policy Gradient Methods", 2, "pdf:9"),
        ("pdf:11", "Policy Approximation", 3, "pdf:10"),
    ]
    by_ref = {part.ref: part for part in parts}
    # A section runs to the page before the next at its level or above.
    assert (by_ref["pdf:4"].first_page, by_ref["pdf:4"].last_page) == (47, 51)
    assert (by_ref["pdf:3"].first_page, by_ref["pdf:3"].last_page) == (47, 112)
    # The stray "page 1" takes its first section's page.
    assert by_ref["pdf:10"].first_page == 344
    # The last at its level runs to the last entry's page.
    assert by_ref["pdf:9"].last_page == 503


def test_exercises_go_with_everything_under_them(monkeypatch):
    _pdf(
        monkeypatch,
        [
            {"title": "1 Vectors", "level": 1, "page": 1},
            {"title": "1.1 Spans", "level": 2, "page": 2},
            {"title": "1.E Exercises", "level": 2, "page": 9},
            {"title": "Computational problems", "level": 3, "page": 10},
            {"title": "2 Matrices", "level": 1, "page": 12},
            {"title": "2.1 Products", "level": 2, "page": 12},
        ],
    )
    titles = [part.title for part in contents.document_contents("source:axler", "", "s2")]
    assert titles == ["1 Vectors", "1.1 Spans", "2 Matrices", "2.1 Products"]


def test_a_lone_top_entry_is_unwrapped(monkeypatch):
    """A book whose outline holds everything under its title starts at its chapters."""
    _pdf(
        monkeypatch,
        [
            {"title": "Deep Learning", "level": 1, "page": 1},
            {"title": "1 Introduction", "level": 2, "page": 3},
            {"title": "1.1 Who should read", "level": 3, "page": 8},
            {"title": "2 Linear Algebra", "level": 2, "page": 20},
        ],
    )
    parts = contents.document_contents("source:dl", "", "s2")
    assert [(part.title, part.level, part.parent) for part in parts] == [
        ("1 Introduction", 1, None),
        ("1.1 Who should read", 2, "pdf:1"),
        ("2 Linear Algebra", 1, None),
    ]


def test_past_the_cap_the_deepest_level_goes_first(monkeypatch):
    monkeypatch.setattr(contents, "PART_LIMIT", 4)
    _pdf(
        monkeypatch,
        [
            {"title": "1 A", "level": 1, "page": 1},
            {"title": "1.1 B", "level": 2, "page": 2},
            {"title": "1.1.1 C", "level": 3, "page": 3},
            {"title": "2 D", "level": 1, "page": 4},
            {"title": "2.1 E", "level": 2, "page": 5},
            {"title": "2.1.1 F", "level": 3, "page": 6},
        ],
    )
    titles = [part.title for part in contents.document_contents("source:x", "", "s2")]
    assert titles == ["1 A", "1.1 B", "2 D", "2.1 E"]


def test_a_paper_reads_its_arxiv_sections_first(monkeypatch):
    doc = {
        "available": True,
        "sections": [
            {"id": "S1", "title": "Introduction", "level": 1},
            {"id": "S3", "title": "Model Architecture", "level": 1},
            {"id": "S3.SS2", "title": "Attention", "level": 2},
            {"id": "S3.SS2.p1", "title": "Deep paragraph", "level": 4},
            {"id": "S9", "title": "References", "level": 1},
        ],
    }
    monkeypatch.setattr(contents.arxiv, "get_document", lambda arxiv_id: doc)
    monkeypatch.setattr(contents.arxiv_document, "section_heading", lambda section: section["title"])

    def no_pdf(*_args):
        raise AssertionError("a paper with a render reads its sections")

    monkeypatch.setattr(contents.pdf_service, "paper_pdf_url", no_pdf)
    parts = contents.document_contents("s2id", "1706.03762", "s2")
    assert [(part.ref, part.level, part.parent) for part in parts] == [
        ("S1", 1, None),
        ("S3", 1, None),
        ("S3.SS2", 2, "S3"),
    ]
    assert parts[0].first_page is None


def test_a_parts_text_is_its_own_pages(monkeypatch):
    pages = [f"page {number}" for number in range(1, 120)]
    _pdf(monkeypatch, SUTTON, pages)
    text, part = contents.part_text("source:sutton", "", "s2", "pdf:4")
    assert part is not None and part.title == "A k-armed Bandit Problem"
    assert text.split("\n\n") == [f"page {number}" for number in range(47, 52)]
    # A long chapter reads its opening pages only.
    text, _part = contents.part_text("source:sutton", "", "s2", "pdf:3")
    assert len(text.split("\n\n")) == contents.PART_PAGES


def test_a_render_sections_text_comes_from_the_render(monkeypatch):
    doc = {"available": True, "sections": [{"id": "S3", "title": "Model", "level": 1}]}
    monkeypatch.setattr(contents.arxiv, "get_document", lambda arxiv_id: doc)
    monkeypatch.setattr(contents.arxiv_document, "section_heading", lambda section: section["title"])
    monkeypatch.setattr(
        contents.sections,
        "text_sections",
        lambda found: [PaperSection(id="S3", heading="Model", text="The encoder maps.")],
    )
    assert contents.part_text("s2id", "1706.03762", "s2", "S3")[0] == "The encoder maps."
    assert contents.part_text("s2id", "1706.03762", "s2", "S7") == ("", None)
