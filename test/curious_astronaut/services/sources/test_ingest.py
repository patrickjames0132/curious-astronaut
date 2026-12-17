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


# --- the model that filled the library -----------------------------------------


def _switch_model(monkeypatch, model="BAAI/bge-small-en-v1.5", dim=8):
    """Configure another embedding model, whose vectors are ``dim`` wide."""
    from curious_astronaut.config import config

    from ...conftest import _hash_vector

    monkeypatch.setattr(config.sources.embedding, "model", model)
    monkeypatch.setattr(embeddings, "dimension", lambda: dim)
    monkeypatch.setattr(
        embeddings, "embed_texts",
        lambda texts, **kw: [_hash_vector(text, dim) for text in texts] or None,
    )
    monkeypatch.setattr(embeddings, "embed_query", lambda text: _hash_vector(text, dim))


def _vector_width():
    """How wide the library's vector table is."""
    from curious_astronaut.services.sources import store

    with store.connect() as conn:
        return store._vector_width(conn)


def test_the_first_ingest_makes_the_vector_table_from_the_model(stub_embeddings):
    status = sources.embedding_status()
    assert (status["model"], status["dim"], status["stale"]) == (None, None, False)
    assert _vector_width() is None  # nothing made until there's something to hold

    sources.add_source("Book", "pdf", None, [sources.Block(1, "Adam adapts step sizes.")])
    status = sources.embedding_status()
    assert status["model"] == embeddings.model_id() and status["dim"] == 384
    assert status["stale"] is False and status["passages"] == 1
    assert _vector_width() == 384


def test_another_model_makes_the_library_stale_until_re_embedded(monkeypatch, stub_embeddings):
    sources.add_source("Book", "pdf", None, [sources.Block(1, "Adam adapts step sizes.")])
    _switch_model(monkeypatch)
    status = sources.embedding_status()
    assert status["stale"] is True and status["current"] == "BAAI/bge-small-en-v1.5"

    # Search still finds it, by keywords; the old vectors are left out.
    assert sources.search("Adam", top_k=1)[0]["source_title"] == "Book"
    # New passages would mix two models' vectors, so they wait.
    with pytest.raises(sources.SourceError, match="Re-embed it from the Library"):
        sources.add_source("Other", "pdf", None, [sources.Block(1, "More text.")])

    progress = []
    status = sources.reembed_library(lambda done, total: progress.append((done, total)))
    assert progress == [(0, 1), (1, 1)]
    assert (status["model"], status["dim"], status["stale"]) == ("BAAI/bge-small-en-v1.5", 8, False)
    assert _vector_width() == 8  # remade at the new model's size
    assert sources.get_source(sources.list_sources()[0]["id"])["n_chunks"] == 1  # passages kept
    sources.add_source("Other", "pdf", None, [sources.Block(1, "More text.")])  # no longer refused


def test_a_same_named_model_with_another_size_is_stale_too(monkeypatch, stub_embeddings):
    sources.add_source("Book", "pdf", None, [sources.Block(1, "text")])
    monkeypatch.setattr(embeddings, "dimension", lambda: 768)
    assert sources.embedding_status()["stale"] is True


def test_rechunk_waits_for_a_re_embed_too(monkeypatch, stub_embeddings):
    record = sources.add_source("Book", "pdf", None, [sources.Block(1, "text")])
    _switch_model(monkeypatch)
    with pytest.raises(sources.SourceError, match="Re-embed"):
        sources.rechunk_source(record["id"], sources.ChunkSpec.from_config())


def test_an_emptied_library_takes_the_new_model_without_re_embedding(monkeypatch, stub_embeddings):
    record = sources.add_source("Book", "pdf", None, [sources.Block(1, "text")])
    _switch_model(monkeypatch)
    sources.delete_source(record["id"])
    assert sources.embedding_status()["stale"] is False  # nothing left to be stale
    sources.add_source("New", "pdf", None, [sources.Block(1, "Fresh text.")])
    assert _vector_width() == 8
    assert sources.embedding_status()["model"] == "BAAI/bge-small-en-v1.5"


def test_re_embedding_an_empty_library_records_the_model(monkeypatch, stub_embeddings):
    _switch_model(monkeypatch)
    status = sources.reembed_library()
    assert (status["model"], status["dim"], status["passages"]) == ("BAAI/bge-small-en-v1.5", 8, 0)


def test_a_library_from_before_the_record_is_taken_as_the_configured_model(stub_embeddings):
    """A vector table made before ``library_meta`` was filled by the model
    configured then — assumed to be the configured one now."""
    from curious_astronaut.services.sources import store

    sources.add_source("Book", "pdf", None, [sources.Block(1, "text")])
    with store.connect() as conn:
        conn.execute("DELETE FROM library_meta")  # as a pre-v9.37.0 library has none
    status = sources.embedding_status()
    assert (status["model"], status["dim"]) == (embeddings.model_id(), 384)
    assert status["stale"] is False


def test_a_cancelled_re_embed_leaves_the_library_as_it_was(monkeypatch, stub_embeddings):
    blocks = [sources.Block(1, f"Passage number {index} about optimizers.") for index in range(80)]
    sources.add_source("Book", "pdf", None, blocks, spec=sources.ChunkSpec("paragraph", "characters", 60, 0))
    passages = sources.embedding_status()["passages"]
    assert passages > 64  # more than one batch, so there's a "between batches"
    _switch_model(monkeypatch)
    embed = embeddings.embed_texts

    def embed_then_cancel(texts, **kw):
        sources.cancel_reembed()  # the user clicks Cancel during the first batch
        return embed(texts, **kw)

    monkeypatch.setattr(embeddings, "embed_texts", embed_then_cancel)
    with pytest.raises(sources.ReembedCancelled, match="as it was"):
        sources.reembed_library()
    status = sources.embedding_status()
    assert status["stale"] is True and status["dim"] == 384  # untouched
    assert _vector_width() == 384

    # The next re-embed isn't cancelled by the last one's flag.
    monkeypatch.setattr(embeddings, "embed_texts", embed)
    assert sources.reembed_library()["stale"] is False


# --- cancelling an ingest (v9.66.0) -------------------------------------------


def _many_blocks() -> list:
    """Enough passages for several embedding batches."""
    return [sources.Block(1, f"Passage number {index} about optimizers.") for index in range(80)]


_SMALL = sources.ChunkSpec("paragraph", "characters", 60, 0)


def test_a_cancelled_ingest_adds_nothing(monkeypatch, stub_embeddings):
    """Cancel during the first batch: it stops before the second, and no
    source, passage or vector is written."""
    from curious_astronaut.services.sources import store

    should_stop = sources.track_ingest("up1")
    embed = embeddings.embed_texts
    batches: list[int] = []

    def embed_then_cancel(texts, **kw):
        batches.append(len(texts))
        assert sources.cancel_ingest("up1") is True  # the user clicks Cancel
        return embed(texts, **kw)

    monkeypatch.setattr(embeddings, "embed_texts", embed_then_cancel)
    with pytest.raises(sources.IngestCancelled, match="nothing was added"):
        sources.add_source("Book", "pdf", None, _many_blocks(), spec=_SMALL, should_stop=should_stop)
    sources.untrack_ingest("up1")
    assert len(batches) == 1
    assert sources.list_sources() == []
    with store.connect() as conn:
        assert conn.execute("SELECT COUNT(*) FROM chunks").fetchone()[0] == 0


def test_a_cancel_after_embedding_still_stops_before_the_write(stub_embeddings):
    """The last check sits just before the transaction."""
    calls = iter([False, False, True])  # two batches embed; the write is refused

    with pytest.raises(sources.IngestCancelled):
        sources.add_source(
            "Book", "pdf", None, _many_blocks(), spec=_SMALL, should_stop=lambda: next(calls)
        )
    assert sources.list_sources() == []


def test_a_cancelled_pdf_keeps_no_file(tmp_path, stub_embeddings):
    from curious_astronaut.services.sources import store

    pdf = tmp_path / "book.pdf"
    make_pdf(pdf, ["Some indexable text about optimizers."])
    with pytest.raises(sources.IngestCancelled):
        sources.ingest_pdf(pdf, should_stop=lambda: True)
    assert sources.list_sources() == []
    assert not any(store.pdf_path("x").parent.glob("*.pdf"))


def test_ingests_are_cancelled_one_by_one(stub_embeddings):
    """Several files arrive at once: cancelling one leaves the others, and an
    id nobody is ingesting reports that it wasn't running."""
    first, second = sources.track_ingest("a"), sources.track_ingest("b")
    assert sources.cancel_ingest("a") is True
    assert (first(), second()) == (True, False)
    record = sources.add_source("Kept", "pdf", None, [sources.Block(1, "real text")], should_stop=second)
    assert record["title"] == "Kept"
    sources.untrack_ingest("a")
    sources.untrack_ingest("b")
    assert sources.cancel_ingest("a") is False
    assert sources.cancel_ingest("never") is False
