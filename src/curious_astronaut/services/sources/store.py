"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The sources store: SQLite schema, connection setup, and source-record CRUD.

Two data tables — ``sources`` (one row per uploaded doc) and ``chunks`` (its
text pieces) — plus two search indexes over the chunks that live alongside them:

* ``chunks_vec`` — a sqlite-vec virtual table for semantic (cosine KNN) search.
  sqlite-vec is a *loadable extension*, so it must be re-loaded on **every**
  connection; ``HAS_VEC`` records whether that succeeded. The table is as
  wide as the model's vectors, so it's made on the first ingest, from the
  model itself, and ``library_meta`` records which model filled it
  (``embedded_with``). A library filled by another model than the configured
  one is **stale** until re-embedded (``ingest.reembed_library``).
* ``chunks_fts`` — an FTS5 external-content table for lexical search, kept in
  sync with ``chunks`` by triggers. FTS5 is a SQLite *compile-time* option, so
  it's probed once; ``HAS_FTS`` records whether it's available.

This is deliberately its own connection helper rather than the shared
``storage.connect`` — it needs per-connection extension loading, capability
probing, and conditional table creation that the generic helper doesn't do.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import logging
import re
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from ... import optional
from ...config import config
from ...storage import pdfs
from . import embeddings
from .errors import SourceError

log = logging.getLogger(__name__)


def pdf_dir() -> Path:
    """The directory keeping uploaded source PDFs (created on demand).

    The ingested *text* lives in the database; the original file is kept
    beside it (since v5.28.0) so figures can be mined from it later —
    ``data_dir/pdf/library`` (``storage/pdfs.py``), gitignored with the
    rest of ``data/``.

    Returns:
        The directory path.
    """
    return pdfs.pdf_dir("library")


def pdf_path(source_id: str) -> Path:
    """Where a source's original PDF lives (whether or not it exists).

    Sources ingested before v5.28.0 — and URL sources, which never had a
    file — simply have nothing at this path; callers treat that as "no
    figures", never an error.

    Args:
        source_id: The source's id.

    Returns:
        The file path.
    """
    return pdf_dir() / f"{source_id}.pdf"

_SCHEMA = """
CREATE TABLE IF NOT EXISTS sources (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    kind       TEXT NOT NULL,               -- 'pdf' | 'url'
    origin     TEXT,                         -- filename or URL
    pages      INTEGER,                      -- page count (PDFs), else NULL
    n_chunks   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    paper_ref   TEXT,                        -- the paper it's attached to, else NULL
    paper_title TEXT,                        -- that paper's title, for the list
    chunking    TEXT                         -- JSON ChunkSpec; NULL = before strategies
);
CREATE TABLE IF NOT EXISTS chunks (
    id        INTEGER PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
    page      INTEGER,                       -- 1-based page (PDFs), else NULL
    text      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chunks_source ON chunks (source_id);
CREATE TABLE IF NOT EXISTS library_meta (
    key   TEXT PRIMARY KEY,                  -- 'embedding_model' | 'embedding_dim'
    value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS page_figures (
    source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
    page      INTEGER NOT NULL,              -- 1-based
    finder    TEXT NOT NULL,                 -- the model that scanned it, e.g. 'anthropic:claude-haiku-5-5'
    entries   TEXT NOT NULL,                 -- JSON list of figure entries
    PRIMARY KEY (source_id, page)
);
"""

# Columns added after the table first shipped, as ``(name, type)``: a library
# built before them gets them by ``ALTER TABLE`` (``_add_columns``), since
# ``CREATE TABLE IF NOT EXISTS`` leaves an existing table alone.
_ADDED_COLUMNS = (
    ("paper_ref", "TEXT"),  # v9.27.0: a PDF attached to a paper for its Reader
    ("paper_title", "TEXT"),
    # v9.34.0: the ChunkSpec it was cut with. Older sources keep NULL: they
    # were cut with the fixed character windows of the time, at sizes
    # nobody recorded.
    ("chunking", "TEXT"),
)


def _add_columns(conn: sqlite3.Connection) -> None:
    """Give a library built before them the ``sources`` columns added since.

    Args:
        conn: The open SQLite connection.
    """
    have = {row[1] for row in conn.execute("PRAGMA table_info(sources)").fetchall()}
    for name, kind in _ADDED_COLUMNS:
        if name not in have:
            conn.execute(f"ALTER TABLE sources ADD COLUMN {name} {kind}")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_sources_paper ON sources (paper_ref)")

# The FTS5 lexical index mirrors chunks.text via an external-content table kept
# in sync by triggers, so ingestion/deletion need no extra wiring. FTS5 is a
# SQLite compile-time option; when it's missing, lexical search is skipped.
_FTS_SCHEMA = """
CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
    text, content='chunks', content_rowid='id', tokenize='porter unicode61'
);
CREATE TRIGGER IF NOT EXISTS chunks_fts_ai AFTER INSERT ON chunks BEGIN
    INSERT INTO chunks_fts (rowid, text) VALUES (new.id, new.text);
END;
CREATE TRIGGER IF NOT EXISTS chunks_fts_ad AFTER DELETE ON chunks BEGIN
    INSERT INTO chunks_fts (chunks_fts, rowid, text) VALUES ('delete', old.id, old.text);
END;
"""

# sqlite-vec (the vector index) is a loadable extension, reloaded on every
# connection (extensions are per-connection). None = not yet probed.
HAS_VEC: bool | None = None
# FTS5 support is a fixed property of the SQLite build; probed once, then cached.
HAS_FTS: bool | None = None


def _try_load_vec(conn: sqlite3.Connection) -> bool:
    """Load the sqlite-vec extension into a connection.

    Extensions are per-connection, so this runs on every ``connect``.

    Args:
        conn: The open SQLite connection.

    Returns:
        True when the extension loaded; False when sqlite-vec is missing or the
        load failed (logged, not raised — the app degrades gracefully).
    """
    try:
        import sqlite_vec

        conn.enable_load_extension(True)
        sqlite_vec.load(conn)
        conn.enable_load_extension(False)
        return True
    except Exception:
        log.exception("Could not load sqlite-vec")
        return False


def _try_setup_fts(conn: sqlite3.Connection) -> bool:
    """Ensure the FTS5 lexical index and its sync triggers exist.

    Creates the external-content ``chunks_fts`` table plus the insert/delete
    triggers that keep it mirrored to ``chunks``. On first creation over an
    existing library it back-fills the index from the current chunks with an
    FTS5 ``rebuild`` so previously-ingested sources become lexically searchable.

    Args:
        conn: The open SQLite connection.

    Returns:
        True when FTS5 is available and set up; False when FTS5 isn't compiled
        into this SQLite build (logged, not raised — lexical search is then
        skipped and retrieval falls back to pure vector KNN).
    """
    try:
        existed = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='chunks_fts'"
        ).fetchone()
        conn.executescript(_FTS_SCHEMA)
        if not existed:
            # Freshly created (new library, or migrating one built before hybrid
            # search) — populate from the chunks already stored.
            conn.execute("INSERT INTO chunks_fts (chunks_fts) VALUES ('rebuild')")
        return True
    except sqlite3.OperationalError:
        log.warning("FTS5 unavailable — lexical search disabled")
        return False


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    """Open a connection to the sources library, committing on clean exit.

    Ensures the schema exists, loads sqlite-vec (recording the result in
    ``HAS_VEC``), creates the vector table when the extension is available, and
    sets up the FTS5 lexical index (recording ``HAS_FTS``). The vector table
    isn't made here — its width comes from the model, so the first ingest
    makes it (``prepare_vectors``).

    Yields:
        An open ``sqlite3.Connection`` with ``Row`` as its row factory and
        foreign keys enabled.

    Raises:
        sqlite3.Error: On database failures.
    """
    global HAS_VEC, HAS_FTS
    config.storage.ensure_dirs()
    conn = sqlite3.connect(config.storage.sources_db, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        HAS_VEC = _try_load_vec(conn)
        conn.executescript(_SCHEMA)
        _add_columns(conn)
        _record_old_vectors(conn)
        HAS_FTS = _try_setup_fts(conn)
        yield conn
        conn.commit()
    finally:
        conn.close()


# --- which model filled the vector table ---------------------------------------
# ``chunks_vec`` holds vectors from one model, as wide as that model's vectors.
# ``library_meta`` records which: the vectors are only comparable with a query
# embedded by the same model, and a table of one width can't take another's.

_WIDTH = re.compile(r"float\[(\d+)\]")


def _vector_width(conn: sqlite3.Connection) -> int | None:
    """How wide the vector table was made, read from its definition.

    Args:
        conn: An open connection.

    Returns:
        The vector size, or None when there's no vector table yet.
    """
    row = conn.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'chunks_vec'"
    ).fetchone()
    match = _WIDTH.search(row["sql"]) if row else None
    return int(match.group(1)) if match else None


def _set_meta(conn: sqlite3.Connection, model: str, dim: int) -> None:
    """Record the model that filled the vector table, and its vector size.

    Args:
        conn: An open connection, inside the caller's transaction.
        model: The embedding model id.
        dim: Its vector size.
    """
    conn.executemany(
        "INSERT OR REPLACE INTO library_meta (key, value) VALUES (?, ?)",
        [("embedding_model", model), ("embedding_dim", str(dim))],
    )


def _record_old_vectors(conn: sqlite3.Connection) -> None:
    """Give a library from before ``library_meta`` its record.

    Its vector table was made as wide as ``embedding.dim`` said, and filled by
    whichever model was configured then — assumed to be the configured one
    now, the only one there's any record of. (A library already filled by
    another model was broken before this, and still is; re-embedding fixes
    it.)

    Args:
        conn: An open connection.
    """
    width = _vector_width(conn)
    if width is None:
        return
    known = conn.execute(
        "SELECT 1 FROM library_meta WHERE key = 'embedding_model'"
    ).fetchone()
    if not known:
        _set_meta(conn, embeddings.model_id(), width)


def embedded_with(conn: sqlite3.Connection) -> dict | None:
    """Which model filled the library's vector table.

    Args:
        conn: An open connection.

    Returns:
        ``{model, dim}``, or None for a library with no vectors yet.
    """
    rows = dict(conn.execute("SELECT key, value FROM library_meta").fetchall())
    if "embedding_model" not in rows:
        return None
    return {"model": rows["embedding_model"], "dim": int(rows["embedding_dim"])}


def _passage_count(conn: sqlite3.Connection) -> int:
    """How many passages the library holds.

    Args:
        conn: An open connection.

    Returns:
        The count of ``chunks`` rows.
    """
    return int(conn.execute("SELECT COUNT(*) FROM chunks").fetchone()[0])


def is_stale(conn: sqlite3.Connection) -> bool:
    """Whether the library's vectors came from another model than the configured one.

    A stale library's vectors can't be searched with this model's queries —
    by meaning they'd match noise, and a different width can't be compared
    at all — so search skips them and ingestion refuses, until the library is
    re-embedded. An empty library is never stale: the next ingest remakes the
    table for the model it uses.

    Args:
        conn: An open connection.

    Returns:
        True when there are passages and the model that embedded them isn't
        the configured one (or its vectors aren't the loaded model's size).
    """
    recorded = embedded_with(conn)
    if recorded is None or _passage_count(conn) == 0:
        return False
    if recorded["model"] != embeddings.model_id():
        return True
    dim = embeddings.dimension()
    return dim is not None and dim != recorded["dim"]


def stale_message(conn: sqlite3.Connection) -> str:
    """Why a stale library can't take new passages, for the user.

    Args:
        conn: An open connection.

    Returns:
        The message.
    """
    recorded = embedded_with(conn) or {"model": "another model"}
    return (
        f"Your library was embedded with {recorded['model']}, but Settings now use "
        f"{embeddings.model_id()}. Re-embed it from the Library first."
    )


def require_current() -> None:
    """Refuse to add passages to a stale library, before any work is done.

    Raises:
        SourceError: When the library was embedded by another model.
    """
    with connect() as conn:
        if is_stale(conn):
            raise SourceError(stale_message(conn))


def has_vectors(conn: sqlite3.Connection) -> bool:
    """Whether the vector table exists (sqlite-vec loaded, and made by an ingest).

    Args:
        conn: An open connection.

    Returns:
        True when ``chunks_vec`` can be queried.
    """
    return bool(HAS_VEC) and _vector_width(conn) is not None


def _make_vector_table(conn: sqlite3.Connection, model: str, dim: int) -> None:
    """(Re)make the vector table for a model's vectors, empty, and record it.

    Args:
        conn: An open connection, inside the caller's transaction.
        model: The embedding model id.
        dim: Its vector size.
    """
    conn.execute("DROP TABLE IF EXISTS chunks_vec")
    conn.execute(
        f"CREATE VIRTUAL TABLE chunks_vec USING vec0("
        f"embedding float[{int(dim)}] distance_metric=cosine)"
    )
    _set_meta(conn, model, dim)


def prepare_vectors(conn: sqlite3.Connection, dim: int) -> None:
    """Make the vector table ready for the configured model's vectors.

    Nothing to do when it already holds them. An empty library — new, or
    emptied — gets a table made for this model. A library holding another
    model's vectors is refused: mixing the two would make search meaningless.

    Args:
        conn: An open connection, inside the caller's transaction.
        dim: The vectors' size, as the model made them.

    Raises:
        SourceError: When the library holds another model's vectors.
    """
    model = embeddings.model_id()
    if embedded_with(conn) == {"model": model, "dim": dim} and has_vectors(conn):
        return
    if _passage_count(conn) > 0:
        raise SourceError(stale_message(conn))
    _make_vector_table(conn, model, dim)


def replace_vectors(
    conn: sqlite3.Connection, dim: int, vectors: dict[int, list[float]]
) -> None:
    """Swap every passage's vector for the configured model's.

    The table is remade at the new size, so a model with wider or narrower
    vectors fits; the passages themselves are untouched.

    Args:
        conn: An open connection, inside the caller's transaction.
        dim: The new vectors' size.
        vectors: The new vector for each chunk id.
    """
    import sqlite_vec

    _make_vector_table(conn, embeddings.model_id(), dim)
    existing = {row[0] for row in conn.execute("SELECT id FROM chunks").fetchall()}
    conn.executemany(
        "INSERT INTO chunks_vec (rowid, embedding) VALUES (?, ?)",
        [
            (chunk_id, sqlite_vec.serialize_float32(vector))
            for chunk_id, vector in vectors.items()
            if chunk_id in existing  # one removed while the rest were embedding
        ],
    )


def embedding_status() -> dict:
    """The library's embedding, for the Library modal.

    Returns:
        ``{model, dim, current, stale, passages}`` — the model and size that
        filled the vector table (None for both before the first ingest), the
        configured model, whether the library needs re-embedding, and how many
        passages that would embed.

    Raises:
        sqlite3.Error: On database failures.
    """
    with connect() as conn:
        recorded = embedded_with(conn) or {"model": None, "dim": None}
        return {
            **recorded,
            "current": embeddings.model_id(),
            "stale": is_stale(conn),
            "passages": _passage_count(conn),
        }


def unavailable_reason() -> str | None:
    """Say why the library can't take sources, so the Library can say what to do.

    Checked cheapest first, so an install without the extra never loads (or
    tries to load) the embedding model. Note a later step may be slow: it
    triggers the lazy embedding-model load.

    Returns:
        None when the library is fully usable; else ``"extra"`` (the
        ``sources`` extra isn't installed), ``"disabled"`` (semantic search
        is switched off in Settings), ``"model"`` (the embedding model failed
        to load) or ``"vec"`` (sqlite-vec didn't load).
    """
    if not optional.available("sources"):
        return "extra"
    if not config.sources.semantic_enabled:
        return "disabled"
    if not embeddings.available():
        return "model"
    with connect():
        return None if HAS_VEC else "vec"


def available() -> bool:
    """Report whether the source library is fully usable.

    Returns:
        True when both the embedding model and sqlite-vec load. Note the first
        call may be slow — it triggers the lazy embedding-model load.
    """
    return unavailable_reason() is None


def _source_row(row: sqlite3.Row) -> dict:
    """Convert a ``sources`` table row to the API's source record.

    Args:
        row: A row from the ``sources`` table.

    Returns:
        A dict with keys ``id, title, kind, origin, pages, n_chunks,
        created_at, chunking``, and ``paper: {ref, title}`` for a PDF attached
        to a paper, else None. ``chunking`` is the spec it was cut with
        (``{strategy, unit, size, overlap}``), or None for a source ingested
        before chunking strategies existed.
    """
    return {
        "id": row["id"], "title": row["title"], "kind": row["kind"],
        "origin": row["origin"], "pages": row["pages"],
        "n_chunks": row["n_chunks"], "created_at": row["created_at"],
        "paper": (
            {"ref": row["paper_ref"], "title": row["paper_title"]} if row["paper_ref"] else None
        ),
        "chunking": json.loads(row["chunking"]) if row["chunking"] else None,
    }


def get_source(source_id: str) -> dict | None:
    """Fetch one source's record.

    Args:
        source_id: The source's id.

    Returns:
        The source record, or None when no such source exists.

    Raises:
        sqlite3.Error: On database failures.
    """
    with connect() as conn:
        row = conn.execute("SELECT * FROM sources WHERE id = ?", (source_id,)).fetchone()
    return _source_row(row) if row else None


def list_sources() -> list[dict]:
    """List every source in the library, newest first.

    Returns:
        A list of source records (see ``_source_row``).

    Raises:
        sqlite3.Error: On database failures.
    """
    with connect() as conn:
        rows = conn.execute(
            "SELECT * FROM sources ORDER BY created_at DESC, rowid DESC"
        ).fetchall()
    return [_source_row(row) for row in rows]


def attached_source(paper_ref: str) -> dict | None:
    """The PDF the user attached to a paper for its Reader (v9.27.0), if any.

    A paper holds one attachment: attaching another detaches the older one
    (``ingest.add_source``), so this is the newest, and only, match.

    Args:
        paper_ref: The paper's arXiv id, or its provider node id, as the
            Reader sends it.

    Returns:
        The source record, or None when the paper has no attachment or its
        file is gone.

    Raises:
        sqlite3.Error: On database failures.
    """
    with connect() as conn:
        row = conn.execute(
            "SELECT * FROM sources WHERE paper_ref = ? AND kind = 'pdf' "
            "ORDER BY created_at DESC, rowid DESC LIMIT 1",
            (paper_ref,),
        ).fetchone()
    if row is None or not pdf_path(row["id"]).exists():
        return None
    return _source_row(row)


def detach_paper(paper_ref: str) -> None:
    """Unlink a paper's v9.27.0 attachment from it, keeping the source.

    Called when a newer attachment (v9.30.0, kept outside the library)
    takes the paper's Reader, so removing that one later doesn't bring the
    old library copy back as the paper's PDF.

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.

    Raises:
        sqlite3.Error: On database failures.
    """
    with connect() as conn:
        conn.execute(
            "UPDATE sources SET paper_ref = NULL, paper_title = NULL WHERE paper_ref = ?",
            (paper_ref,),
        )


def delete_chunks(conn: sqlite3.Connection, source_id: str) -> None:
    """Remove a source's chunks and their vectors, leaving its record.

    The FTS5 index follows by trigger; the vectors don't (``chunks_vec`` is
    keyed by chunk id alone), so they're deleted explicitly first.

    Args:
        conn: An open connection, inside the caller's transaction.
        source_id: The source's id.
    """
    chunk_ids = [
        row["id"] for row in conn.execute(
            "SELECT id FROM chunks WHERE source_id = ?", (source_id,)
        ).fetchall()
    ]
    if chunk_ids and has_vectors(conn):
        conn.executemany(
            "DELETE FROM chunks_vec WHERE rowid = ?", [(cid,) for cid in chunk_ids]
        )
    conn.execute("DELETE FROM chunks WHERE source_id = ?", (source_id,))


def delete_source(source_id: str) -> bool:
    """Remove a source and all its chunks/vectors.

    Args:
        source_id: The source's id.

    Returns:
        True when the source existed and was deleted; False otherwise.

    Raises:
        sqlite3.Error: On database failures.
    """
    with connect() as conn:
        delete_chunks(conn, source_id)
        cursor = conn.execute("DELETE FROM sources WHERE id = ?", (source_id,))
    try:
        pdf_path(source_id).unlink(missing_ok=True)
    except OSError:  # the rows are gone either way; a stray file is harmless
        log.warning("couldn't remove stored PDF for %s", source_id, exc_info=True)
    return cursor.rowcount > 0


# --- figures found per page by the vision finder (v9.64.0) ----------------------
# One row per scanned page, deleted with its source (ON DELETE CASCADE). Kept
# here, not in the TTL'd ``cache`` table, because a page's figures are
# addressed by position on the page (``/page/<p>/figure/<k>``): rescanning
# could renumber them, so a page is scanned once and kept.


def get_page_figures(source_id: str, page: int) -> list[dict] | None:
    """The figures found on one page, if the page has been scanned.

    Args:
        source_id: The source's id.
        page: The 1-based page.

    Returns:
        The page's figure entries (possibly empty), or None when the page has
        never been scanned.

    Raises:
        sqlite3.Error: On database failures.
    """
    with connect() as conn:
        row = conn.execute(
            "SELECT entries FROM page_figures WHERE source_id = ? AND page = ?",
            (source_id, page),
        ).fetchone()
    return None if row is None else list(json.loads(row["entries"]))


def set_page_figures(source_id: str, page: int, finder: str, entries: list[dict]) -> None:
    """Record the figures found on one page, keeping the first scan if raced.

    Two requests can scan the same page at once (a figure asked for while the
    upload scan runs); the first to finish wins, so a page's numbering never
    changes under a link already handed out.

    Args:
        source_id: The source's id.
        page: The 1-based page.
        finder: The model that scanned it.
        entries: The page's figure entries.

    Raises:
        sqlite3.Error: On database failures.
    """
    with connect() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO page_figures (source_id, page, finder, entries) "
            "VALUES (?, ?, ?, ?)",
            (source_id, page, finder, json.dumps(entries)),
        )


def scanned_pages(source_id: str) -> int:
    """How many of a source's pages the vision finder has scanned.

    Args:
        source_id: The source's id.

    Returns:
        The number of scanned pages.

    Raises:
        sqlite3.Error: On database failures.
    """
    with connect() as conn:
        row = conn.execute(
            "SELECT COUNT(*) FROM page_figures WHERE source_id = ?", (source_id,)
        ).fetchone()
    return int(row[0])
