"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Source ingestion (sources/ingest.py): the full ingest→search pipeline on
stubbed embeddings, plus scope semantics across multiple sources.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest

from curious_astronaut.services import sources
from curious_astronaut.services.sources import embeddings, extract


def make_pdf(path, page_texts: list[str]):
    """Write a real PDF with one page per entry."""
    import fitz

    doc = fitz.open()
    for text in page_texts:
        page = doc.new_page()
        if text:
            page.insert_text((72, 72), text)
    doc.save(path)
    doc.close()


# --- ingest pipeline (stubbed embeddings, real sqlite-vec) ------------------------

def test_ingest_pdf_end_to_end(tmp_path, stub_embeddings):
    pdf = tmp_path / "book.pdf"
    make_pdf(pdf, ["The Adam optimizer adapts step sizes.",
                   "Quokkas live on Rottnest Island."])
    record = sources.ingest_pdf(pdf, title="My Book")
    assert record["title"] == "My Book" and record["kind"] == "pdf"
    assert record["pages"] == 2 and record["n_chunks"] == 2

    hits = sources.search("Adam optimizer", top_k=1)
    assert hits and hits[0]["page"] == 1 and hits[0]["source_title"] == "My Book"


def test_add_source_requires_chunks(stub_embeddings):
    with pytest.raises(sources.SourceError, match="No text to index"):
        sources.add_source("Empty", "pdf", None, [sources.Block(1, "   ")])


def test_add_source_embed_failure_raises(monkeypatch, stub_embeddings):
    monkeypatch.setattr(embeddings, "embed_texts", lambda texts, **kw: None)
    with pytest.raises(sources.SourceError, match="Embedding failed"):
        sources.add_source("Book", "pdf", None, [sources.Block(1, "real text")])


def test_ingest_url_uses_page_title(monkeypatch, stub_embeddings):
    # ingest_url calls extract.fetch_url, so stub it there.
    monkeypatch.setattr(extract, "fetch_url",
                        lambda url: ("Readable body text here.", "Fancy Page Title"))
    record = sources.ingest_url("https://x.test/page")
    assert record["title"] == "Fancy Page Title" and record["kind"] == "url"
    assert record["pages"] is None


# --- scope semantics across multiple sources --------------------------------------

@pytest.fixture()
def two_sources(stub_embeddings):
    optim = sources.add_source(
        "Optim Book", "pdf", None, [sources.Block(1, "the adam optimizer rules")]
    )
    zoo = sources.add_source("Zoo Book", "pdf", None, [sources.Block(1, "the adam quokka hops")])
    return optim["id"], zoo["id"]


def test_scope_none_searches_all(two_sources):
    titles = {hit["source_title"] for hit in sources.search("adam", top_k=10)}
    assert titles == {"Optim Book", "Zoo Book"}


def test_scope_subset_restricts(two_sources):
    a_id, _ = two_sources
    titles = {hit["source_title"] for hit in sources.search("adam", top_k=10, source_ids=[a_id])}
    assert titles == {"Optim Book"}


def test_scope_empty_searches_nothing(two_sources):
    assert sources.search("adam", top_k=10, source_ids=[]) == []


def test_list_and_delete_cascade(two_sources):
    a_id, b_id = two_sources
    assert {source["id"] for source in sources.list_sources()} == {a_id, b_id}
    assert sources.delete_source(a_id) is True
    assert {source["id"] for source in sources.list_sources()} == {b_id}
    # a's chunks are gone from retrieval entirely.
    titles = {hit["source_title"] for hit in sources.search("adam optimizer", top_k=10)}
    assert "Optim Book" not in titles
    assert sources.delete_source(a_id) is False  # already gone


def test_ingest_pdf_keeps_the_file_and_delete_removes_it(tmp_path, stub_embeddings):
    """The original PDF is kept beside the index (figures are mined from it
    later) and removed with the source."""
    from curious_astronaut.services.sources import store

    pdf = tmp_path / "kept.pdf"
    make_pdf(pdf, ["Some indexable text about optimizers."])
    record = sources.ingest_pdf(pdf, title="Kept")
    stored = store.pdf_path(record["id"])
    assert stored.exists() and stored.read_bytes().startswith(b"%PDF")

    assert sources.delete_source(record["id"]) is True
    assert not stored.exists()


# --- a PDF attached to a paper under v9.27.0, a library source -----------------
# Since v9.30.0 an attachment is kept outside the library (services/pdf/attached),
# but the library sources attached before still read as their papers' PDFs.


def _link(source_id, paper_ref, paper_title):
    """Link a source to a paper, as v9.27.0's upload did."""
    from curious_astronaut.services.sources import store

    with store.connect() as conn:
        conn.execute(
            "UPDATE sources SET paper_ref = ?, paper_title = ? WHERE id = ?",
            (paper_ref, paper_title, source_id),
        )


def test_a_library_source_attached_to_a_paper_is_found_by_its_ref(tmp_path, stub_embeddings):
    pdf = tmp_path / "paywalled.pdf"
    make_pdf(pdf, ["A paper behind a paywall, about optimizers."])
    record = sources.ingest_pdf(pdf, title="Paywalled")
    assert record["paper"] is None  # an upload is linked to no paper now
    _link(record["id"], "W42", "The Paywalled Paper")
    assert sources.get_source(record["id"])["paper"] == {
        "ref": "W42",
        "title": "The Paywalled Paper",
    }
    assert sources.attached_source("W42")["id"] == record["id"]
    assert sources.attached_source("W43") is None


def test_detaching_a_paper_keeps_its_source_in_the_library(tmp_path, stub_embeddings):
    from curious_astronaut.services.sources import store

    pdf = tmp_path / "attention.pdf"
    make_pdf(pdf, ["The attention copy."])
    record = sources.ingest_pdf(pdf, title="Attention")
    _link(record["id"], "1706.03762", "Attention")
    store.detach_paper("1706.03762")
    assert sources.attached_source("1706.03762") is None
    assert sources.get_source(record["id"])["paper"] is None  # unlinked, not deleted


def test_a_library_from_before_attachments_gains_the_columns(stub_embeddings):
    """A ``sources`` table created before v9.27.0 has no paper columns;
    connecting adds them, and its rows read as unattached."""
    import sqlite3

    from curious_astronaut.config import config
    from curious_astronaut.services.sources import store

    config.storage.ensure_dirs()
    conn = sqlite3.connect(config.storage.sources_db)
    conn.execute(
        "CREATE TABLE sources (id TEXT PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL, "
        "origin TEXT, pages INTEGER, n_chunks INTEGER NOT NULL DEFAULT 0, "
        "created_at TEXT NOT NULL DEFAULT (datetime('now')))"
    )
    conn.execute("INSERT INTO sources (id, title, kind) VALUES ('old1', 'Old Book', 'pdf')")
    conn.commit()
    conn.close()

    assert store.get_source("old1")["paper"] is None
    assert store.attached_source("anything") is None


# --- chunking specs and re-chunking -----------------------------------------------

def test_a_source_records_the_spec_it_was_cut_with(stub_embeddings):
    record = sources.add_source("Book", "pdf", None, [sources.Block(1, "some text")])
    assert record["chunking"] == sources.ChunkSpec.from_config().to_dict()
    paragraphs = sources.add_source(
        "Book", "pdf", None, [sources.Block(1, "some text")],
        spec=sources.ChunkSpec("section", "characters", 500, 0),
    )
    # No outline headings, so what was actually applied is recorded.
    assert paragraphs["chunking"] == {
        "strategy": "paragraph", "unit": "characters", "size": 500, "overlap": 0,
    }


def test_rechunk_replaces_the_passages_in_place(tmp_path, stub_embeddings):
    from curious_astronaut.services.sources import store

    pdf = tmp_path / "book.pdf"
    make_pdf(pdf, ["The Adam optimizer adapts step sizes. " * 10])
    record = sources.ingest_pdf(pdf, title="Book")
    with store.connect() as conn:
        before = conn.execute("SELECT COUNT(*) FROM chunks_vec").fetchone()[0]

    updated = sources.rechunk_source(
        record["id"], sources.ChunkSpec("fixed", "characters", 100, 0)
    )
    assert updated["id"] == record["id"] and updated["created_at"] == record["created_at"]
    assert updated["chunking"]["size"] == 100 and updated["n_chunks"] > record["n_chunks"]
    with store.connect() as conn:
        chunks = conn.execute("SELECT COUNT(*) FROM chunks").fetchone()[0]
        vectors = conn.execute("SELECT COUNT(*) FROM chunks_vec").fetchone()[0]
    # The old passages and their vectors are gone, not left beside the new.
    assert chunks == vectors == updated["n_chunks"] and before == record["n_chunks"]
    hits = sources.search("Adam optimizer", top_k=1)
    assert hits and hits[0]["source_title"] == "Book"


def test_rechunk_a_url_fetches_it_again(monkeypatch, stub_embeddings):
    monkeypatch.setattr(extract, "fetch_url", lambda url: ("Old wording.", "Page"))
    record = sources.ingest_url("https://x.test/page")
    fetched = []
    monkeypatch.setattr(
        extract, "fetch_url", lambda url: fetched.append(url) or ("New wording.", "Page")
    )
    sources.rechunk_source(record["id"], sources.ChunkSpec("paragraph", "characters", 900, 0))
    assert fetched == ["https://x.test/page"]
    assert sources.search("wording", top_k=5)[0]["text"] == "New wording."


def test_rechunk_without_a_kept_pdf_says_to_upload_again(stub_embeddings):
    record = sources.add_source("Old Book", "pdf", "old.pdf", [sources.Block(1, "text")])
    with pytest.raises(sources.SourceError, match="upload it again"):
        sources.rechunk_source(record["id"], sources.ChunkSpec.from_config())
    assert sources.get_source(record["id"])["n_chunks"] == 1  # left as it was


def test_rechunk_an_unknown_source():
    with pytest.raises(sources.SourceError, match="isn't in the library"):
        sources.rechunk_source("ghost", sources.ChunkSpec.from_config())


def test_a_library_from_before_strategies_gains_the_column(stub_embeddings):
    """An existing sources table gets ``chunking`` added; its rows read None."""
    import sqlite3

    from curious_astronaut.config import config

    config.storage.ensure_dirs()
    with sqlite3.connect(config.storage.sources_db) as conn:
        conn.execute(
            "CREATE TABLE sources (id TEXT PRIMARY KEY, title TEXT NOT NULL, "
            "kind TEXT NOT NULL, origin TEXT, pages INTEGER, "
            "n_chunks INTEGER NOT NULL DEFAULT 0, "
            "created_at TEXT NOT NULL DEFAULT (datetime('now')))"
        )
        conn.execute("INSERT INTO sources (id, title, kind) VALUES ('old', 'Old', 'pdf')")
    assert sources.get_source("old")["chunking"] is None
