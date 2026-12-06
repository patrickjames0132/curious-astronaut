"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
A PDF the user attached to a paper for its Reader (v9.30.0): the paper's
copy, for one paywalled or poorly rendered. Kept by ``services/pdf/attached``,
outside the library: nothing is embedded unless the user adds it there.

GET  /api/attachments?paper=<ref>          -> the paper's attachment, if any
POST /api/attachments                      -> attach an uploaded PDF (multipart)
DEL  /api/attachments?paper=<ref>          -> remove it (a library copy stays)
POST /api/attachments/library?paper=<ref>  -> add it to the library, streaming
                                              embedding progress (SSE)

A paper attached under v9.27.0 is a library source linked to the paper. It
still reads, and shows here with ``legacy: true``: it is in the library
already, and removing it only unlinks it from the paper.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import os
import shutil
import sqlite3
import tempfile
from pathlib import Path
from typing import Any

from flask import Blueprint, Response, jsonify, request
from flask.typing import ResponseReturnValue

from ..integrations import arxiv
from ..services import sources as sources_service
from ..services.pdf import attached
from ..services.pdf.errors import PdfError
from ..services.sources import store as sources_store
from .sources import _ingest_stream
from .sse import sse_response

bp = Blueprint("attachments", __name__)

log = logging.getLogger(__name__)


def _paper_ref(raw: str | None) -> str:
    """A paper's ref as the Reader's PDF routes normalize it, so lookups match.

    Args:
        raw: An arXiv id (in any of its spellings) or a provider node id.

    Returns:
        The ref, at most 200 characters; empty when none was given.
    """
    return (arxiv.extract_id(raw or "") or (raw or "").strip())[:200]


def _in_library(source_id: str | None) -> bool:
    """Whether a library source still exists (it may have been removed since).

    Args:
        source_id: The source's id, or None.

    Returns:
        True when the library holds it; False also when it can't be read.
    """
    if not source_id:
        return False
    try:
        return sources_service.get_source(source_id) is not None
    except sqlite3.Error:
        return False


def _shown(record: dict[str, Any]) -> dict[str, Any]:
    """An attachment as the Reader shows it.

    Args:
        record: The stored record (``attached.get``).

    Returns:
        ``{id, filename, pages, paper, in_library, legacy: false}``.
    """
    return {
        "id": record["id"],
        "filename": record["filename"],
        "pages": record.get("pages"),
        "paper": record["paper"],
        "in_library": _in_library(record.get("source_id")),
        "legacy": False,
    }


def _legacy(ref: str) -> dict[str, Any] | None:
    """A v9.27.0 attachment, a library source linked to the paper.

    Args:
        ref: The paper's ref.

    Returns:
        It, shaped as ``_shown``'s with ``legacy: true``, or None.
    """
    try:
        source = sources_store.attached_source(ref)
    except sqlite3.Error:
        log.warning("couldn't look up a library attachment for %s", ref, exc_info=True)
        return None
    if source is None:
        return None
    return {
        "id": source["id"],
        "filename": source.get("origin") or source["title"],
        "pages": source.get("pages"),
        "paper": source["paper"],
        "in_library": True,
        "legacy": True,
    }


@bp.get("/api/attachments")
def api_attachment() -> Response:
    """A paper's attachment.

    Query args:
        paper: The paper's arXiv id or provider node id.

    Returns:
        JSON ``{attachment}``, null when the paper has none. Its ``id`` goes
        in the PDF's URL, so a replaced PDF isn't served from the browser's
        cache.
    """
    ref = _paper_ref(request.args.get("paper"))
    if not ref:
        return jsonify({"attachment": None})
    record = attached.get(ref)
    return jsonify({"attachment": _shown(record) if record else _legacy(ref)})


@bp.post("/api/attachments")
def api_attach() -> ResponseReturnValue:
    """Attach an uploaded PDF to a paper, replacing any it had.

    Body:
        Multipart: ``file`` (the PDF), ``paper_ref``, ``paper_title``.

    Returns:
        JSON ``{attachment}``; 400 ``{error}`` without a file or paper, or
        for a file that isn't a PDF.
    """
    upload = request.files.get("file")
    ref = _paper_ref(request.form.get("paper_ref"))
    if not upload or not upload.filename or not ref:
        return jsonify({"error": "provide a PDF file and the paper it's for"}), 400
    title = (request.form.get("paper_title") or "").strip()[:500] or ref
    # NB: on Windows an open NamedTemporaryFile holds an exclusive lock, so
    # close our handle before saving into it.
    handle, temp_path = tempfile.mkstemp(suffix=".pdf")
    os.close(handle)
    try:
        upload.save(temp_path)
        record = attached.attach(Path(temp_path), ref, title, Path(upload.filename).name)
    except PdfError as error:
        return jsonify({"error": str(error)}), 400
    finally:
        try:
            os.remove(temp_path)
        except OSError:
            pass
    # A v9.27.0 attachment stays in the library, no longer the paper's PDF:
    # removing this one later shouldn't bring that one back.
    try:
        sources_store.detach_paper(ref)
    except sqlite3.Error:
        log.warning("couldn't unlink a library attachment from %s", ref, exc_info=True)
    return jsonify({"attachment": _shown(record)})


@bp.delete("/api/attachments")
def api_detach() -> Response:
    """Remove a paper's attachment; the Reader goes back to the paper's PDF.

    Query args:
        paper: The paper's arXiv id or provider node id.

    Returns:
        JSON ``{removed: bool}``. A v9.27.0 attachment is only unlinked from
        the paper: it's a library source, removed from the Library.
    """
    ref = _paper_ref(request.args.get("paper"))
    if not ref:
        return jsonify({"removed": False})
    if attached.remove(ref):
        return jsonify({"removed": True})
    if _legacy(ref) is None:
        return jsonify({"removed": False})
    try:
        sources_store.detach_paper(ref)
    except sqlite3.Error:
        log.warning("couldn't unlink a library attachment from %s", ref, exc_info=True)
        return jsonify({"removed": False})
    return jsonify({"removed": True})


@bp.post("/api/attachments/library")
def api_attachment_to_library() -> ResponseReturnValue:
    """Add a paper's attachment to the library, so Nova can search and cite it.

    The library's copy is a plain source titled with the paper's title,
    not linked to the paper: the attachment stays the Reader's PDF.

    Query args:
        paper: The paper's arXiv id or provider node id.

    Returns:
        An SSE stream as ``POST /api/sources``'s, whose ``done`` carries the
        attachment (``in_library: true``); 404 JSON when nothing is attached.
    """
    ref = _paper_ref(request.args.get("paper"))
    record = attached.get(ref) if ref else None
    stored = attached.pdf_path(str(record["id"])) if record else None
    if record is None or stored is None:
        return jsonify({"error": "this paper has no attached PDF"}), 404
    title = str(record["paper"]["title"])

    filename = Path(str(record["filename"])).name or "attached.pdf"

    def ingest(on_progress: sources_service.ProgressFn) -> dict:
        # Ingested from a copy under the upload's own name, which the
        # library shows as where the source came from.
        with tempfile.TemporaryDirectory() as folder:
            copy = Path(folder) / filename
            shutil.copyfile(stored, copy)
            source = sources_service.ingest_pdf(copy, title=title, on_progress=on_progress)
        marked = attached.mark_in_library(ref, source["id"])
        return _shown(marked or record)

    return sse_response(_ingest_stream(ingest))
