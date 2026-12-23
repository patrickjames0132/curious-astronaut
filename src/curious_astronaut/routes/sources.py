"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Bring-your-own sources routes: the user's local semantic library.

GET  /api/sources       -> list the user's local semantic library
POST /api/sources       -> ingest a PDF upload or a {url}, streaming progress
POST /api/sources/ingest/<id>/cancel -> stop that ingest (nothing is added)
POST /api/sources/<id>/rechunk -> cut a source again another way, streaming progress
POST /api/sources/reembed -> re-embed the whole library with the configured model
POST /api/sources/reembed/cancel -> stop a running re-embed (nothing changes)
DEL  /api/sources/<id>  -> remove a source from the library
GET  /api/sources/<id>/page/<p>/figure/<k> -> figure k on page p, rendered to PNG
GET  /api/sources/<id>/figure/<n> -> entry n of the layout manifest (links before v9.64.0)

Ingestion streams SSE: ``progress`` frames (``{done, total}`` chunks
embedded — embedding is where the time goes) and then ``done`` (the stored
source record) or ``error``. Two tiers of error, on purpose: ``SourceError``
text is written for users by the ingestion layer ("no extractable text — is
it scanned?") and goes to the client verbatim; anything unexpected is a
canned message with details in the log only.

An ingest sent with an ``ingest_id`` (v9.66.0) can be stopped by it: the
id is registered before the stream starts, so a cancel can't miss an ingest
that's already reading, and a cancelled one ends with an ``error`` frame
saying nothing was added.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import os
import queue
import re
import tempfile
import threading
from pathlib import Path
from typing import Callable, Iterator

from flask import Blueprint, Response, current_app, jsonify, request, send_file
from flask.typing import ResponseReturnValue
from pydantic import ValidationError

from ..config import Chunking, config
from ..services import sources as sources_service
from ..services.sources import store as sources_store
from ..storage import sessions as sessions_store
from .sse import sse, sse_response

bp = Blueprint("sources", __name__)

# Module logger for the ingest generator/worker — the request context is gone
# by the time they run (see routes/sse.py).
log = logging.getLogger(__name__)


@bp.get("/api/sources")
def api_sources_list() -> Response:
    """List the user's uploaded sources.

    Returns:
        JSON ``{available, unavailable, sources, default_chunking, max_tokens,
        embedding}``. ``available`` reports whether local embeddings +
        sqlite-vec loaded, and ``unavailable`` why not (``unavailable_reason``:
        ``extra``, ``disabled``, ``model`` or ``vec``; None when available), so
        the Library can say what to do (v9.48.0). An availability-check
        failure degrades to False (reason ``model``) rather than erroring. ``default_chunking`` is the
        spec new uploads are cut with — what the Library's re-chunk form
        starts from for a source that has none recorded. ``max_tokens`` is
        how many tokens of a passage the embedding model reads (254 for
        MiniLM), the cap on a size measured in tokens; None when the model
        isn't loaded. Free here: the availability check already loaded it.
        ``embedding`` is ``store.embedding_status`` — which model filled the
        library, the configured one, and whether it needs re-embedding — or
        None when that check fails. ``figure_scans`` maps a source id to
        ``{done, total}`` pages while its whole-book figure scan runs
        (``scan: "upload"``, v9.64.0).
    """
    max_tokens = None
    embedding = None
    try:
        reason = sources_service.unavailable_reason()
        available = reason is None
        max_tokens = sources_service.max_tokens() if available else None
        embedding = sources_service.embedding_status()
    except Exception:
        current_app.logger.exception("sources availability check failed")
        available, reason = False, "model"
    return jsonify({
        "available": available,
        "unavailable": reason,
        "sources": sources_service.list_sources(),
        "default_chunking": sources_service.ChunkSpec.from_config().to_dict(),
        "max_tokens": max_tokens,
        "embedding": embedding,
        "figure_scans": sources_service.running_scans(),
    })


@bp.post("/api/sources/reembed")
def api_sources_reembed() -> Response:
    """Re-embed every passage with the configured model, streaming progress.

    For a library made with another embedding model (``embedding.stale`` in
    the list response). The passages stay as they are; only their vectors are
    remade.

    Returns:
        The same SSE stream as ingestion: ``progress`` frames, then ``done``
        (the library's new embedding status) or ``error``.
    """
    return sse_response(_ingest_stream(sources_service.reembed_library))


@bp.post("/api/sources/reembed/cancel")
def api_sources_reembed_cancel() -> Response:
    """Stop a running re-embed before its next batch.

    Every vector is made before the library is touched, so a stopped re-embed
    leaves it as it was; its stream ends with an ``error`` frame saying so.

    Returns:
        JSON ``{cancelled: true}``.
    """
    sources_service.cancel_reembed()
    return jsonify({"cancelled": True})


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


# An ingest id is chosen by the client; kept to a safe, bounded shape.
_INGEST_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _tracked(
    ingest_id: str | None,
    work: Callable[[sources_service.ProgressFn, sources_service.StopFn | None], dict],
) -> Callable[[sources_service.ProgressFn], dict]:
    """Bind an ingest to its cancel flag, if the client gave it an id.

    The flag is registered now, while the request is handled — not when the
    stream's worker starts — so a cancel sent as soon as the upload is in
    finds it. It's dropped however the ingest ends.

    Args:
        ingest_id: The client's id for this ingest, or None (no cancel).
        work: Runs the ingest, given its progress callback and stop check.

    Returns:
        The ingest as ``_ingest_stream`` runs it.
    """
    if not ingest_id:
        return lambda on_progress: work(on_progress, None)
    should_stop = sources_service.track_ingest(ingest_id)

    def run(on_progress: sources_service.ProgressFn) -> dict:
        try:
            return work(on_progress, should_stop)
        finally:
            sources_service.untrack_ingest(ingest_id)

    return run


@bp.post("/api/sources/ingest/<ingest_id>/cancel")
def api_sources_ingest_cancel(ingest_id: str) -> Response:
    """Stop an ingest before its next embedding batch.

    Nothing is written until every passage is embedded, so a stopped ingest
    adds nothing; its stream ends with an ``error`` frame saying so. Too late
    once the write has begun: the stream then ends in ``done`` as usual.

    Args:
        ingest_id: The id the ingest was sent with.

    Returns:
        JSON ``{cancelled: bool}`` — whether an ingest by that id was running.
    """
    return jsonify({"cancelled": sources_service.cancel_ingest(ingest_id)})


@bp.post("/api/sources")
def api_sources_add() -> ResponseReturnValue:
    """Ingest a source into the library, streaming embedding progress.

    Body:
        Either a multipart PDF upload (field ``file``, optional ``title``
        form field) or a JSON body ``{"url": ..., "title"?: ...}``. (A PDF
        for a paper's Reader goes to ``/api/attachments`` instead, v9.30.0.)
        Either may carry an ``ingest_id`` (letters, digits, ``-``, ``_``; up
        to 64) to cancel it by, through ``/api/sources/ingest/<id>/cancel``.

    Returns:
        An SSE stream: ``progress`` frames (``{done, total}`` chunks
        embedded), then ``done`` carrying the stored source record — or
        ``error`` (``{message}``; a ``SourceError``'s text verbatim, else
        canned). HTTP 400 (JSON) when neither a file nor a url was sent,
        or the ``ingest_id`` isn't one.
    """
    # Everything request-scoped happens HERE — the stream generator runs
    # after the request context is gone, so the upload must already be on
    # disk and the URL already parsed.
    upload = request.files.get("file")
    payload = {} if upload else (request.get_json(silent=True) or {})
    ingest_id = (request.form.get("ingest_id") if upload else payload.get("ingest_id")) or None
    if ingest_id is not None and not (isinstance(ingest_id, str) and _INGEST_ID.match(ingest_id)):
        return jsonify({"error": "ingest_id must be 1-64 letters, digits, - or _"}), 400
    if upload and upload.filename:
        title = (request.form.get("title") or "").strip() or Path(upload.filename).stem
        suffix = Path(upload.filename).suffix or ".pdf"
        # NB: on Windows an open NamedTemporaryFile holds an exclusive lock,
        # so we must close our handle before save()/ingest can reopen it.
        fd, tmp_path = tempfile.mkstemp(suffix=suffix)
        os.close(fd)
        upload.save(tmp_path)

        def ingest_upload(
            on_progress: sources_service.ProgressFn,
            should_stop: sources_service.StopFn | None,
        ) -> dict:
            try:
                record = sources_service.ingest_pdf(
                    tmp_path, title=title, on_progress=on_progress, should_stop=should_stop
                )
            finally:
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass
            # Settings → Library → Figures → "Whole book at upload" (v9.64.0).
            if config.sources.figures.scan == "upload":
                sources_service.start_book_scan(record["id"])
            return record

        return sse_response(_ingest_stream(_tracked(ingest_id, ingest_upload)))

    url = (payload.get("url") or "").strip()
    url_title = (payload.get("title") or "").strip() or None
    if not url:
        return jsonify({"error": "provide a PDF file or a url"}), 400
    return sse_response(
        _ingest_stream(
            _tracked(
                ingest_id,
                lambda on_progress, should_stop: sources_service.ingest_url(
                    url, title=url_title, on_progress=on_progress, should_stop=should_stop
                ),
            )
        )
    )


@bp.post("/api/sources/<source_id>/rechunk")
def api_sources_rechunk(source_id: str) -> ResponseReturnValue:
    """Cut a source again with another chunking spec, streaming progress.

    Body:
        JSON ``{strategy?, unit?, size?, overlap?}`` — any field left out
        takes the library default (``config.sources.chunking``).

    Args:
        source_id: The source to re-chunk.

    Returns:
        The same SSE stream as ingestion: ``progress`` frames, then ``done``
        (the updated source record) or ``error``. HTTP 400 (JSON) when the
        spec is invalid, 404 when there's no such source — both before the
        stream starts.
    """
    payload = request.get_json(silent=True) or {}
    defaults = sources_service.ChunkSpec.from_config().to_dict()
    try:
        chunking = Chunking.model_validate({
            field: payload.get(field, value) for field, value in defaults.items()
        })
    except ValidationError as exc:
        return jsonify({"error": exc.errors()[0]["msg"]}), 400
    if sources_service.get_source(source_id) is None:
        return jsonify({"error": "no such source"}), 404
    spec = sources_service.ChunkSpec(
        chunking.strategy, chunking.unit, chunking.size, chunking.overlap
    )
    return sse_response(
        _ingest_stream(
            lambda on_progress: sources_service.rechunk_source(
                source_id, spec, on_progress=on_progress
            )
        )
    )


@bp.get("/api/sources/<source_id>/page/<int:page>/figure/<int:number>")
def api_source_page_figure(source_id: str, page: int, number: int) -> ResponseReturnValue:
    """Serve figure ``number`` on ``page`` of a source, rendered to PNG.

    The address figures have had since v9.64.0, from either finder
    (``services/sources/figures.py``). Under vision, an unscanned page is
    scanned first, so the first request for a page can take a few seconds.

    Args:
        source_id: The source's id.
        page: The 1-based page.
        number: The figure's 1-based position on the page.

    Returns:
        PNG bytes with a day-long cache header; 404 for an unknown source,
        page or figure, or a source with no stored PDF.
    """
    try:
        payload = sources_service.render_page_figure(source_id, page, number)
    except Exception:
        log.warning(
            "source figure render failed for %s p.%d #%d", source_id, page, number, exc_info=True
        )
        return Response(status=404)
    return Response(
        payload,
        mimetype="image/png",
        headers={"Cache-Control": "public, max-age=86400"},
    )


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

    It leaves every exploration that holds it (v10.7.0): its thread there
    goes, the exploration and its chats stay.

    Returns:
        JSON ``{deleted: bool}`` — False when no such source existed
        (delete is idempotent, not a 404).
    """
    deleted = sources_service.delete_source(source_id)
    sessions_store.forget_library_source(source_id)
    return jsonify({"deleted": deleted})
