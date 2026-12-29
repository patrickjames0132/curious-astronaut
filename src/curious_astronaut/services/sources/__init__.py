"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Bring-your-own sources: the user's persistent, semantically-searchable
library of their own material — uploaded PDFs/books and fetched web pages.

Each source is extracted to text, split into overlapping chunks (page-aware for
PDFs so retrieval can cite an exact page), embedded LOCALLY (no API/key — the
text never leaves the machine), and stored in a dedicated SQLite database with a
vector index. The teacher searches it through tool use, the same way it searches
Semantic Scholar, so an uploaded textbook effectively makes it an expert in that
subject.

Retrieval is **hybrid**: a semantic ranking (vector KNN) and a lexical one (FTS5
BM25) are fused with Reciprocal Rank Fusion. Everything degrades gracefully when
the embedding model, sqlite-vec, or FTS5 is unavailable (see the README).

Modules:

* ``embeddings`` — the local sentence-transformers model (lazy, degrades).
* ``store``      — the SQLite schema, connection, sqlite-vec/FTS5 setup, CRUD,
  where each uploaded PDF's original file is kept, and which model filled the
  vector table (a library filled by another model is stale until re-embedded).
* ``extract``    — PDF/URL → clean text blocks (with the PDF outline's headings).
* ``chunking``   — blocks → passages, by strategy (fixed/sentence/paragraph/section).
* ``ingest``     — chunk → embed → store (and keep the PDF beside the index);
  re-chunk an existing source in place; re-embed the library after a model
  change.
* ``retrieval``  — the hybrid (semantic + lexical) search.
* ``figures``    — the figure manifest mined from a stored PDF + its renders.
* ``catalog``    — which embedding models Settings offers (curated + a hub search).
* ``errors``     — ``SourceError``.

The public API is re-exported here, so callers use ``sources.ingest_pdf(...)`` /
``sources.search(...)`` without reaching into the submodules.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from .chunking import Block, ChunkSpec
from .embeddings import max_tokens
from .errors import SourceError
from .figures import (
    figure_link,
    figure_url,
    figures_near,
    figures_on,
    get_source_figures,
    known_figures,
    page_figures,
    render_page_figure,
    render_source_figure,
    running_scans,
    scan_book,
    start_book_scan,
    vision_ready,
)
from .ingest import (
    IngestCancelled,
    ProgressFn,
    ReembedCancelled,
    StopFn,
    add_source,
    cancel_ingest,
    cancel_reembed,
    ingest_pdf,
    ingest_url,
    rechunk_source,
    reembed_library,
    track_ingest,
    untrack_ingest,
)
from .retrieval import search
from .store import (
    attached_source,
    available,
    delete_source,
    embedding_status,
    get_source,
    list_sources,
    unavailable_reason,
)

__all__ = [
    "Block",
    "ChunkSpec",
    "ProgressFn",
    "IngestCancelled",
    "ReembedCancelled",
    "StopFn",
    "SourceError",
    "add_source",
    "attached_source",
    "cancel_ingest",
    "cancel_reembed",
    "track_ingest",
    "untrack_ingest",
    "available",
    "unavailable_reason",
    "delete_source",
    "embedding_status",
    "get_source",
    "figure_link",
    "figure_url",
    "figures_near",
    "figures_on",
    "known_figures",
    "get_source_figures",
    "ingest_pdf",
    "ingest_url",
    "list_sources",
    "max_tokens",
    "rechunk_source",
    "reembed_library",
    "page_figures",
    "render_page_figure",
    "render_source_figure",
    "running_scans",
    "scan_book",
    "start_book_scan",
    "vision_ready",
    "search",
]
