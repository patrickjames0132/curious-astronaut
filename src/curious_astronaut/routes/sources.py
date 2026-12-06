"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Bring-your-own sources routes: the user's local semantic library.

GET  /api/sources       -> list the user's local semantic library
POST /api/sources       -> ingest a PDF upload or a {url}, streaming progress
                           (a PDF can be attached to a paper for its Reader)
GET  /api/sources/attached?paper=<ref> -> the PDF attached to a paper, if any
DEL  /api/sources/<id>  -> remove a source from the library
GET  /api/sources/<id>/figure/<n> -> one mined source figure, rendered to PNG

Ingestion streams SSE: ``progress`` frames (``{done, total}`` chunks
embedded — embedding is where the time goes) and then ``done`` (the stored
source record) or ``error``. Two tiers of error, on purpose: ``SourceError``
text is written for users by the ingestion layer ("no extractable text — is
it scanned?") and goes to the client verbatim; anything unexpected is a
canned message with details in the log only.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import os
import queue
import tempfile
import threading
from pathlib import Path
from typing import Callable, Iterator

from flask import Blueprint, Response, current_app, jsonify, request, send_file
from flask.typing import ResponseReturnValue

from ..integrations import arxiv
from ..services import sources as sources_service
from ..services.sources import store as sources_store
from .sse import sse, sse_response

bp = Blueprint("sources", __name__)

# Module logger for the ingest generator/worker — the request context is gone
# by the time they run (see routes/sse.py).
log = logging.getLogger(__name__)


@bp.get("/api/sources")
def api_sources_list() -> Response:
    """List the user's uploaded sources.

    Returns:
        JSON ``{available, sources}``. ``available`` reports whether local
        embeddings + sqlite-vec loaded (so the UI can explain a disabled
        state); an availability-check failure degrades to False rather than
        erroring.
    """
    try:
        available = sources_service.available()
    except Exception:
        current_app.logger.exception("sources availability check failed")
        available = False
    return jsonify({"available": available, "sources": sources_service.list_sources()})


def _ingest_stream(work: Callable[[sources_service.ProgressFn], dict]) -> Iterator[str]:
    """Run one ingestion in a worker thread, streaming its progress as SSE.

    The ingest pipeline is synchronous (chunk → embed → store) and reports
    through a callback; a queue bridges those callbacks into this generator,
    which the response streams. The worker owns all error mapping so a
    failure always ends the stream with an ``error`` frame.

    Args:
        work: Runs the actual ingestion (already bound to its file/URL —
            everything request-scoped was parsed before streaming started)
            and returns the stored source record.

    Yields:
        ``progress`` frames, then exactly one ``done`` (the source record)
        or ``error`` frame.
    """
    frames: queue.Queue[tuple[str, object]] = queue.Queue()

    def worker() -> None:
        try:
            record = work(lambda done, total: frames.put(("progress", {"done": done, "total": total})))
            frames.put(("done", record))
        except sources_service.SourceError as exc:
            frames.put(("error", {"message": str(exc)}))  # user-facing by design
        except Exception:
            log.exception("source ingest failed")
            frames.put(("error", {"message": "Could not ingest that source."}))

    threading.Thread(target=worker, daemon=True).start()
    while True:
        kind, data = frames.get()
        yield sse(kind, data)
        if kind in ("done", "error"):
            return


@bp.post("/api/sources")
def api_sources_add() -> ResponseReturnValue:
    """Ingest a source into the library, streaming embedding progress.

    Body:
        Either a multipart PDF upload (field ``file``, optional ``title``
        form field) or a JSON body ``{"url": ..., "title"?: ...}``. An
        upload can be attached to a paper for its Reader (v9.27.0) with the
        form fields ``paper_ref`` (its arXiv id or provider node id),
        ``paper_title`` and ``paper_provider`` (v9.28.0); it replaces any PDF
        attached to that paper before.

    Returns:
        An SSE stream: ``progress`` frames (``{done, total}`` chunks
        embedded), then ``done`` carrying the stored source record — or
        ``error`` (``{message}``; a ``SourceError``'s text verbatim, else
        canned). HTTP 400 (JSON) when neither a file nor a url was sent.
    """
    # Everything request-scoped happens HERE — the stream generator runs
    # after the request context is gone, so the upload must already be on
    # disk and the URL already parsed.
    upload = request.files.get("file")
    if upload and upload.filename:
        title = (request.form.get("title") or "").strip() or Path(upload.filename).stem
        suffix = Path(upload.filename).suffix or ".pdf"
        paper = _paper_link(
            request.form.get("paper_ref"),
            request.form.get("paper_title"),
            request.form.get("paper_provider"),
        )
        # NB: on Windows an open NamedTemporaryFile holds an exclusive lock,
        # so we must close our handle before save()/ingest can reopen it.
        fd, tmp_path = tempfile.mkstemp(suffix=suffix)
        os.close(fd)
        upload.save(tmp_path)

        def ingest_upload(on_progress: sources_service.ProgressFn) -> dict:
            try:
                return sources_service.ingest_pdf(
                    tmp_path, title=title, on_progress=on_progress, paper=paper
                )
            finally:
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass

        return sse_response(_ingest_stream(ingest_upload))

    payload = request.get_json(silent=True) or {}
    url = (payload.get("url") or "").strip()
    url_title = (payload.get("title") or "").strip() or None
    if not url:
        return jsonify({"error": "provide a PDF file or a url"}), 400
    return sse_response(
        _ingest_stream(
            lambda on_progress: sources_service.ingest_url(
                url, title=url_title, on_progress=on_progress
            )
        )
    )


def _paper_link(
    raw_ref: str | None, raw_title: str | None, raw_provider: str | None = None
) -> sources_service.PaperLink | None:
    """The paper an upload is attached to, from its form fields.

    Args:
        raw_ref: The ``paper_ref`` field: an arXiv id (normalized as the
            Reader's PDF routes normalize it, so the lookup matches) or a
            provider node id.
        raw_title: The ``paper_title`` field.
        raw_provider: The ``paper_provider`` field: ``s2`` or ``openalex``,
            anything else dropped.

    Returns:
        ``(ref, title, provider)``, or None when no paper was named.
    """
    ref = arxiv.extract_id(raw_ref or "") or (raw_ref or "").strip()
    if not ref:
        return None
    provider = raw_provider if raw_provider in ("s2", "openalex") else None
    return ref[:200], (raw_title or "").strip()[:500] or ref, provider


@bp.get("/api/sources/attached")
def api_source_attached() -> Response:
    """The PDF the user attached to a paper for its Reader (v9.27.0).

    Query args:
        paper: The paper's arXiv id or provider node id.

    Returns:
        JSON ``{source}``: the source record, or null when the paper has no
        attachment. The Reader shows it in its header and keys the PDF's
        URL on its id, so a replaced PDF isn't served from the browser's
        cache.
    """
    raw = request.args.get("paper") or ""
    ref = arxiv.extract_id(raw) or raw.strip()
    return jsonify({"source": sources_service.attached_source(ref) if ref else None})


@bp.get("/api/sources/<source_id>/figure/<int:figure_index>")
def api_source_figure(source_id: str, figure_index: int) -> ResponseReturnValue:
    """Serve one figure mined from a source's stored PDF, rendered to PNG.

    The image URLs the researcher's ``show_source_figure`` attaches to
    answers point here — the library twin of ``/api/pdf_figure``.

    Args:
        source_id: The source's id.
        figure_index: 0-based index into the source's figure manifest.

    Returns:
        PNG bytes with a day-long cache header; 404 for an unknown source,
        an out-of-range index, or a source with no stored PDF (URL sources,
        pre-v5.28 uploads).
    """
    try:
        payload = sources_service.render_source_figure(source_id, figure_index)
    except Exception:
        log.warning(
            "source figure render failed for %s/%d", source_id, figure_index, exc_info=True
        )
        return Response(status=404)
    return Response(
        payload,
        mimetype="image/png",
        headers={"Cache-Control": "public, max-age=86400"},
    )


@bp.get("/api/sources/<source_id>/pdf")
def api_source_pdf(source_id: str) -> ResponseReturnValue:
    """Serve a source's stored PDF, so a credit can open the book (v8.24.0).

    A lesson image from a library figure links its credit here with
    ``#page=N``, which the browser's own PDF viewer opens at the page, and
    so does a chat's ``[Sn, p.N]`` citation of a source with a stored PDF.

    Args:
        source_id: The source's id. Only a source the library holds is
            served, so an id can't reach any other file.

    Returns:
        The PDF inline; 404 for an unknown source or one with no stored file
        (URL sources, pre-v5.28 uploads).
    """
    if sources_service.get_source(source_id) is None:
        return Response(status=404)
    path = sources_store.pdf_path(source_id)
    if not path.exists():
        return Response(status=404)
    return send_file(path, mimetype="application/pdf")


@bp.delete("/api/sources/<source_id>")
def api_sources_delete(source_id: str) -> Response:
    """Remove a source and its chunks/vectors from the library.

    Args:
        source_id: The source's id.

    Returns:
        JSON ``{deleted: bool}`` — False when no such source existed
        (delete is idempotent, not a 404).
    """
    return jsonify({"deleted": sources_service.delete_source(source_id)})
