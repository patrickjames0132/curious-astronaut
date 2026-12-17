"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Ingestion: chunk a source's text, embed it locally, and store it.

``add_source`` is the core pipeline (chunk → embed → write to ``sources`` +
``chunks`` + ``chunks_vec`` in one transaction); ``ingest_pdf`` / ``ingest_url``
are thin wrappers that extract the text first. ``rechunk_source`` runs an
existing source through it again with a different chunking spec, in place.
``reembed_library`` gives every passage a vector from the configured model,
after the model changes.

An ingest can be **cancelled** while it reads or embeds (v9.66.0): the
caller registers it under an id (``track_ingest``), ``cancel_ingest`` flags
it, and the pipeline stops before its next embedding batch — or just before
its one write — raising ``IngestCancelled``. Nothing is written until every
vector is made, so a cancelled ingest leaves no trace.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import logging
import shutil
import sqlite3
import threading
from collections.abc import Callable, Sequence
from pathlib import Path
from uuid import uuid4

from . import embeddings, extract, store
from .chunking import Block, ChunkSpec, blocks_from_text, chunk_blocks
from .errors import SourceError

log = logging.getLogger(__name__)

ProgressFn = Callable[[int, int], None]
"""Ingestion progress callback: ``(chunks_embedded_so_far, total_chunks)``.
Called once with ``(0, total)`` when chunking finishes, then after every
embedding batch — embedding is where the time goes, so it's what a progress
bar should measure."""

# Chunks embedded per progress step. The encoder batches internally anyway;
# this only sets how often the callback (and any progress UI) ticks.
_EMBED_BATCH = 64

# Set to stop a running re-embed (``cancel_reembed``); cleared as one starts.
# One flag serves, since the Library runs one re-embed at a time.
_reembed_cancelled = threading.Event()


class ReembedCancelled(SourceError):
    """A re-embed stopped by ``cancel_reembed`` — the library is as it was."""


def cancel_reembed() -> None:
    """Stop a running re-embed before its next batch.

    Safe at any point before the final write: every vector is made before the
    library is touched, so a stopped re-embed leaves it exactly as it was. A
    cancel arriving during that last transaction is too late, and the re-embed
    completes.
    """
    _reembed_cancelled.set()


class IngestCancelled(SourceError):
    """An ingest stopped by ``cancel_ingest`` — nothing was added."""

    def __init__(self) -> None:
        """Say so in the words the Library shows."""
        super().__init__("Cancelled — nothing was added.")


StopFn = Callable[[], bool]
"""Asked between steps: True once the ingest should stop."""

# Ingests that can be cancelled, by the id their caller chose: several files
# can arrive at once, so each has its own flag (unlike the one re-embed).
_ingests: dict[str, threading.Event] = {}
_ingests_lock = threading.Lock()


def track_ingest(ingest_id: str) -> StopFn:
    """Register an ingest so ``cancel_ingest`` can stop it.

    Call before the ingest starts and ``untrack_ingest`` after it ends,
    however it ends.

    Args:
        ingest_id: The id the caller will cancel it by.

    Returns:
        The ingest's ``should_stop`` check.
    """
    flag = threading.Event()
    with _ingests_lock:
        _ingests[ingest_id] = flag
    return flag.is_set


def untrack_ingest(ingest_id: str) -> None:
    """Forget an ingest once it has ended.

    Args:
        ingest_id: The id it was tracked by.
    """
    with _ingests_lock:
        _ingests.pop(ingest_id, None)


def cancel_ingest(ingest_id: str) -> bool:
    """Ask a running ingest to stop.

    It stops before its next embedding batch, or before its write; a cancel
    arriving once the write has begun is too late, and the ingest completes
    (its stream then ends in ``done``, which is how the caller learns it).

    Args:
        ingest_id: The id it was tracked by.

    Returns:
        Whether an ingest by that id was running.
    """
    with _ingests_lock:
        flag = _ingests.get(ingest_id)
    if flag is None:
        return False
    flag.set()
    return True


def add_source(
    title: str,
    kind: str,
    origin: str | None,
    blocks: Sequence[Block],
    pages: int | None = None,
    on_progress: ProgressFn | None = None,
    spec: ChunkSpec | None = None,
    should_stop: StopFn | None = None,
) -> dict:
    """Chunk, embed, and store a source's text.

    Args:
        title: Display title for the source.
        kind: ``"pdf"`` or ``"url"``.
        origin: Where it came from — the original filename or URL (or None).
        blocks: The source's text, in reading order (see ``chunking.Block``).
        pages: Total page count (PDFs), or None.
        on_progress: Optional ``(done, total)`` callback, ticked per
            embedding batch (see ``ProgressFn``).
        spec: How to chunk it; None (the default) uses the library default
            from ``config.sources.chunking``.
        should_stop: Optional check, asked before each embedding batch and
            before the write; True stops the ingest (see ``track_ingest``).

    Returns:
        The stored source record (see ``store.get_source``).

    Raises:
        IngestCancelled: When ``should_stop`` said so; nothing was written.
        SourceError: When the embedding model or sqlite-vec is unavailable,
            embedding fails, or chunking produced no text to index.
        sqlite3.Error: On database failures.
    """
    rows, vectors, applied = _chunk_and_embed(
        blocks, spec or ChunkSpec.from_config(), on_progress, should_stop
    )
    source_id = uuid4().hex
    with store.connect() as conn:
        # The last chance: once the transaction below commits, it's in.
        if should_stop and should_stop():
            raise IngestCancelled()
        if not store.HAS_VEC:
            raise SourceError("sqlite-vec unavailable — cannot store embeddings.")
        store.prepare_vectors(conn, len(vectors[0]))
        conn.execute(
            "INSERT INTO sources (id, title, kind, origin, pages, n_chunks, chunking) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (source_id, title, kind, origin, pages, len(rows), json.dumps(applied.to_dict())),
        )
        _insert_chunks(conn, source_id, rows, vectors)
    log.info("Ingested source %s (%s, %d chunks, %s)", title, kind, len(rows), applied)
    record = store.get_source(source_id)
    assert record is not None  # just inserted above
    return record


def rechunk_source(
    source_id: str, spec: ChunkSpec, on_progress: ProgressFn | None = None
) -> dict:
    """Cut an existing source again with a different spec, in place.

    The text is extracted afresh — from the stored PDF, or by fetching the
    URL again — then chunked and embedded; only then are the old passages
    swapped for the new in one transaction, so a failure part-way leaves the
    source as it was. Its id, title and date are kept, so scopes, citations
    and its figure manifest still point at it.

    Args:
        source_id: The source to re-chunk.
        spec: How to chunk it now.
        on_progress: Optional ``(done, total)`` callback, ticked per
            embedding batch (see ``ProgressFn``).

    Returns:
        The updated source record.

    Raises:
        SourceError: When the source doesn't exist, the library was embedded
            by another model (re-embed it first), its original can't be had (a
            PDF uploaded before v5.28.0 was never kept), or extraction or
            embedding fails.
        sqlite3.Error: On database failures.
    """
    record = store.get_source(source_id)
    if record is None:
        raise SourceError("That source isn't in the library any more.")
    store.require_current()  # before re-extracting, which can be the slow part
    if record["kind"] == "pdf":
        path = store.pdf_path(source_id)
        if not path.exists():
            raise SourceError(
                "This PDF was added before the library kept original files, so "
                "there is nothing to re-chunk it from. Remove it and upload it again."
            )
        blocks, _ = extract.extract_pdf(path)
    else:
        text, _ = extract.fetch_url(record["origin"] or "")
        blocks = blocks_from_text(None, text)
    rows, vectors, applied = _chunk_and_embed(blocks, spec, on_progress)
    with store.connect() as conn:
        if not store.HAS_VEC:
            raise SourceError("sqlite-vec unavailable — cannot store embeddings.")
        store.delete_chunks(conn, source_id)
        store.prepare_vectors(conn, len(vectors[0]))
        _insert_chunks(conn, source_id, rows, vectors)
        conn.execute(
            "UPDATE sources SET n_chunks = ?, chunking = ? WHERE id = ?",
            (len(rows), json.dumps(applied.to_dict()), source_id),
        )
    log.info("Re-chunked source %s (%d chunks, %s)", record["title"], len(rows), applied)
    updated = store.get_source(source_id)
    assert updated is not None  # updated above
    return updated


def _chunk_and_embed(
    blocks: Sequence[Block],
    spec: ChunkSpec,
    on_progress: ProgressFn | None,
    should_stop: StopFn | None = None,
) -> tuple[list[tuple[int | None, str]], list[list[float]], ChunkSpec]:
    """Chunk a source's blocks and embed every passage.

    Args:
        blocks: The source's text.
        spec: How to chunk it.
        on_progress: Optional ``(done, total)`` callback (see ``ProgressFn``).
        should_stop: Optional check, asked before each embedding batch.

    Returns:
        ``(rows, vectors, applied_spec)`` — ``[(page, text)]`` passages, one
        vector each, and the spec as actually applied (see
        ``chunking.chunk_blocks``).

    Raises:
        IngestCancelled: When ``should_stop`` said so.
        SourceError: When the embedding model is unavailable, the library was
            embedded by another model (re-embed it first), embedding fails,
            or chunking produced no text to index.
    """
    if not embeddings.available():
        raise SourceError("Embedding model unavailable — cannot ingest sources.")
    store.require_current()
    rows, applied = chunk_blocks(blocks, spec)
    if not rows:
        raise SourceError("No text to index after chunking.")

    texts = [text for _, text in rows]
    total = len(texts)
    if on_progress:
        on_progress(0, total)
    vectors: list[list[float]] = []
    for start in range(0, total, _EMBED_BATCH):
        if should_stop and should_stop():
            log.info("Ingest cancelled at %d of %d passages", len(vectors), total)
            raise IngestCancelled()
        batch = embeddings.embed_texts(texts[start : start + _EMBED_BATCH])
        if batch is None:
            raise SourceError("Embedding failed — cannot ingest sources.")
        vectors.extend(batch)
        if on_progress:
            on_progress(len(vectors), total)
    return rows, vectors, applied


def _insert_chunks(
    conn: sqlite3.Connection,
    source_id: str,
    rows: list[tuple[int | None, str]],
    vectors: list[list[float]],
) -> None:
    """Write a source's passages and their vectors.

    Args:
        conn: An open connection, inside the caller's transaction.
        source_id: The source they belong to.
        rows: ``[(page, text)]`` passages.
        vectors: One embedding per passage.
    """
    import sqlite_vec

    for (page, text), vector in zip(rows, vectors):
        cursor = conn.execute(
            "INSERT INTO chunks (source_id, page, text) VALUES (?, ?, ?)",
            (source_id, page, text),
        )
        conn.execute(
            "INSERT INTO chunks_vec (rowid, embedding) VALUES (?, ?)",
            (cursor.lastrowid, sqlite_vec.serialize_float32(vector)),
        )


def ingest_pdf(
    path: str | Path,
    title: str | None = None,
    on_progress: ProgressFn | None = None,
    should_stop: StopFn | None = None,
) -> dict:
    """Ingest a PDF file into the source library.

    Args:
        path: Filesystem path to the PDF.
        title: Display title; defaults to the filename stem.
        on_progress: Optional callback fired per embedded batch (see
            ``add_source``) — drives the UI's live ingestion progress.
        should_stop: Optional cancel check (see ``add_source``). Reading
            the PDF isn't interrupted; the check runs once it's read.

    Returns:
        The stored source record.

    Raises:
        SourceError: When extraction or ingestion fails (see ``extract.extract_pdf``
            and ``add_source``).
    """
    path = Path(path)
    blocks, total = extract.extract_pdf(path)
    record = add_source(
        title or path.stem,
        "pdf",
        path.name,
        blocks,
        pages=total,
        on_progress=on_progress,
        should_stop=should_stop,
    )
    # Keep the original file beside the indexed text (best-effort — the
    # ingest itself already succeeded): it's what figures are mined from
    # later (``figures.py``). Copy, don't move: the caller owns ``path``
    # (the upload route deletes its own temp file).
    try:
        shutil.copyfile(path, store.pdf_path(record["id"]))
    except OSError:
        log.warning("couldn't keep the PDF for source %s", record["id"], exc_info=True)
    return record


def ingest_url(
    url: str,
    title: str | None = None,
    on_progress: ProgressFn | None = None,
    should_stop: StopFn | None = None,
) -> dict:
    """Fetch a web page and ingest its readable text as a single source.

    Args:
        url: The page URL.
        title: Display title; defaults to the page's own ``<title>``, then the URL.
        on_progress: Optional callback fired per embedded batch (see
            ``add_source``) — drives the UI's live ingestion progress.
        should_stop: Optional cancel check (see ``add_source``).

    Returns:
        The stored source record.

    Raises:
        SourceError: When the fetch or ingestion fails (see ``extract.fetch_url``
            and ``add_source``).
    """
    text, page_title = extract.fetch_url(url)
    return add_source(
        title or page_title or url, "url", url, blocks_from_text(None, text),
        on_progress=on_progress,
        should_stop=should_stop,
    )


def reembed_library(on_progress: ProgressFn | None = None) -> dict:
    """Give every passage in the library a vector from the configured model.

    For after the embedding model changes: the old vectors can't be searched
    with the new model's queries. The passages are kept as they are — only
    their vectors are remade — so it works for every source, a PDF whose file
    was never kept included, and costs embedding alone, not extraction. Every
    vector is made first; then one transaction remakes the vector table at the
    new model's size and fills it, so a failure part-way changes nothing.

    A passage chunked in tokens was sized by the old model's tokenizer; under a
    new one it may run a little over, or under. Re-chunking a source fixes
    that, one at a time.

    Args:
        on_progress: Optional ``(done, total)`` callback, ticked per embedding
            batch (see ``ProgressFn``).

    Returns:
        The library's embedding status (``store.embedding_status``).

    Raises:
        ReembedCancelled: When ``cancel_reembed`` stopped it; nothing changed.
        SourceError: When the embedding model or sqlite-vec is unavailable, or
            embedding fails.
        sqlite3.Error: On database failures.
    """
    _reembed_cancelled.clear()
    if not embeddings.available():
        raise SourceError("Embedding model unavailable — cannot re-embed the library.")
    dim = embeddings.dimension()
    if dim is None:
        raise SourceError("Embedding model unavailable — cannot re-embed the library.")
    with store.connect() as conn:
        chunks = conn.execute("SELECT id, text FROM chunks ORDER BY id").fetchall()
    total = len(chunks)
    if on_progress:
        on_progress(0, total)
    vectors: dict[int, list[float]] = {}
    for start in range(0, total, _EMBED_BATCH):
        if _reembed_cancelled.is_set():
            log.info("Re-embed cancelled at %d of %d passages", len(vectors), total)
            raise ReembedCancelled("Re-embedding cancelled — your library is as it was.")
        batch = chunks[start : start + _EMBED_BATCH]
        embedded = embeddings.embed_texts([row["text"] for row in batch])
        if embedded is None:
            raise SourceError("Embedding failed — cannot re-embed the library.")
        vectors.update(zip((row["id"] for row in batch), embedded, strict=True))
        if on_progress:
            on_progress(len(vectors), total)
    if _reembed_cancelled.is_set():  # after the last batch, still before any write
        raise ReembedCancelled("Re-embedding cancelled — your library is as it was.")
    with store.connect() as conn:
        if not store.HAS_VEC:
            raise SourceError("sqlite-vec unavailable — cannot store embeddings.")
        store.replace_vectors(conn, dim, vectors)
    log.info("Re-embedded the library (%d passages, %s)", total, embeddings.model_id())
    return store.embedding_status()
