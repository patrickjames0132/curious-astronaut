"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Skylab's notebook kernels (v9.19.0): the notebooks' own Python, and one
kernel per open notebook. The browser talks only to these routes: a cell runs
on a POST and its output streams back over SSE (``services/skylab/kernels``).

GET  /api/skylab/python                        -> where the notebooks' Python stands
POST /api/skylab/python                        -> build it (in the background)
POST /api/skylab/notebooks                     -> start a new, empty notebook
POST /api/skylab/kernels                       -> start a kernel for a notebook
POST /api/skylab/kernels/<id>/execute          -> run a cell; returns its id
GET  /api/skylab/kernels/<id>/cells/<cell>     -> the cell's output, as SSE
POST /api/skylab/kernels/<id>/interrupt        -> stop the running cell
POST /api/skylab/kernels/<id>/restart          -> restart: every variable goes
POST /api/skylab/kernels/<id>/shutdown         -> stop it (the notebook closed);
                                                  POST so sendBeacon can call it

An install without the ``lab`` extra answers 503 with ``{error, extra}``, so
the notebook can say exactly what to install.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from collections.abc import Iterator

from flask import Blueprint, Response, jsonify, request
from flask.typing import ResponseReturnValue

from ..optional import MissingExtra, available
from ..services.skylab import environment, kernels, workspace
from ..services.skylab.workspace import SkylabError
from .sse import sse, sse_response

bp = Blueprint("skylab_kernels", __name__)


def _missing(error: MissingExtra) -> ResponseReturnValue:
    """The answer for an install without the ``lab`` extra.

    Args:
        error: The missing extra, carrying the install command.

    Returns:
        ``{error, extra: "lab"}`` with HTTP 503.
    """
    return jsonify({"error": str(error), "extra": "lab"}), 503


def _refusal(error: SkylabError) -> ResponseReturnValue:
    """A refused kernel request.

    Args:
        error: What was refused.

    Returns:
        ``{error}``, with 404 for a kernel or cell that isn't running, 409
        for a Python not yet built, 400 otherwise (``notReady`` true for
        the 409, so the notebook knows to offer the build).
    """
    if isinstance(error, kernels.NoSuchKernel):
        return jsonify({"error": str(error)}), 404
    if isinstance(error, kernels.NotReady):
        return jsonify({"error": str(error), "notReady": True}), 409
    return jsonify({"error": str(error)}), 400


@bp.get("/api/skylab/python")
def api_skylab_python() -> Response:
    """Where the notebooks' Python stands.

    Returns:
        JSON ``{state, detail, packages, lab}``: ``lab`` is false on an
        install without the extra, which can't build it at all.
    """
    return jsonify({**environment.status(), "lab": available("lab")})


@bp.post("/api/skylab/python")
def api_skylab_python_build() -> ResponseReturnValue:
    """Build the notebooks' Python, unless it's ready or already building.

    Returns:
        JSON status as for the GET, normally ``building``; 503 without the
        ``lab`` extra.
    """
    try:
        return jsonify({**environment.build(), "lab": True})
    except MissingExtra as error:
        return _missing(error)


@bp.post("/api/skylab/notebooks")
def api_skylab_notebook_create() -> ResponseReturnValue:
    """Start a new, empty notebook.

    Body:
        ``{folder?, name?}``: where (the root when absent) and what to call
        it ("Untitled" when absent; numbered if taken).

    Returns:
        JSON ``{path, content, version}`` for the new notebook.
    """
    payload = request.get_json(silent=True)
    payload = payload if isinstance(payload, dict) else {}
    folder = payload.get("folder") if isinstance(payload.get("folder"), str) else ""
    name = payload.get("name") if isinstance(payload.get("name"), str) else None
    try:
        note = workspace.create_notebook(folder or "", name)
    except SkylabError as error:
        return jsonify({"error": str(error)}), 404 if isinstance(error, workspace.NotFound) else 400
    return jsonify({"path": note.path, "content": note.content, "version": str(note.mtime_ns)})


@bp.post("/api/skylab/kernels")
def api_skylab_kernel_start() -> ResponseReturnValue:
    """Start a kernel for a notebook, in the notebook's own folder.

    Body:
        ``{path}``: the notebook's workspace-relative path.

    Returns:
        JSON ``{kernel}``; 409 ``{notReady: true}`` when the notebooks'
        Python isn't built, 503 without the ``lab`` extra.
    """
    payload = request.get_json(silent=True)
    path = payload.get("path") if isinstance(payload, dict) else None
    if not isinstance(path, str) or not path:
        return jsonify({"error": "path is required"}), 400
    try:
        cwd = workspace.resolve(path).parent
        return jsonify({"kernel": kernels.pool.start(cwd)})
    except MissingExtra as error:
        return _missing(error)
    except SkylabError as error:
        return _refusal(error)
    except Exception as error:  # the kernel itself wouldn't start
        return jsonify({"error": f"The kernel didn't start: {error}"}), 500


@bp.post("/api/skylab/kernels/<kernel_id>/execute")
def api_skylab_kernel_execute(kernel_id: str) -> ResponseReturnValue:
    """Run a cell.

    Args:
        kernel_id: The notebook's kernel.

    Body:
        ``{code}``: the cell's source.

    Returns:
        JSON ``{cell}``, the id to stream its output by; 404 when the kernel
        isn't running.
    """
    payload = request.get_json(silent=True)
    code = payload.get("code") if isinstance(payload, dict) else None
    if not isinstance(code, str):
        return jsonify({"error": "code is required"}), 400
    try:
        return jsonify({"cell": kernels.pool.execute(kernel_id, code)})
    except SkylabError as error:
        return _refusal(error)


@bp.get("/api/skylab/kernels/<kernel_id>/cells/<cell_id>")
def api_skylab_kernel_stream(kernel_id: str, cell_id: str) -> ResponseReturnValue:
    """A cell's output as it happens, as Server-Sent Events.

    Args:
        kernel_id: The notebook's kernel.
        cell_id: The cell, as ``execute`` returned it.

    Returns:
        A stream of ``count``, ``output``, ``clear`` and ``ping`` events
        ending in ``done`` (or ``gone``: the kernel restarted or stopped);
        404 when the kernel or cell isn't running.
    """
    try:
        events = kernels.pool.stream(kernel_id, cell_id)
    except SkylabError as error:
        return _refusal(error)

    def frames() -> Iterator[str]:
        for event in events:
            # A copy, not pop: the kernel's generator still reads "type" after
            # yielding the event, to know when the cell is done.
            yield sse(event["type"], {key: value for key, value in event.items() if key != "type"})

    return sse_response(frames())


@bp.post("/api/skylab/kernels/<kernel_id>/interrupt")
def api_skylab_kernel_interrupt(kernel_id: str) -> ResponseReturnValue:
    """Stop the running cell; the kernel and its variables live on.

    Args:
        kernel_id: The notebook's kernel.

    Returns:
        JSON ``{ok: true}``; 404 when it isn't running.
    """
    try:
        kernels.pool.interrupt(kernel_id)
    except SkylabError as error:
        return _refusal(error)
    return jsonify({"ok": True})


@bp.post("/api/skylab/kernels/<kernel_id>/restart")
def api_skylab_kernel_restart(kernel_id: str) -> ResponseReturnValue:
    """Restart a kernel: every variable goes, the notebook stays.

    Args:
        kernel_id: The notebook's kernel.

    Returns:
        JSON ``{ok: true}`` once it is answering again; 404 when it isn't
        running.
    """
    try:
        kernels.pool.restart(kernel_id)
    except SkylabError as error:
        return _refusal(error)
    return jsonify({"ok": True})


@bp.post("/api/skylab/kernels/<kernel_id>/shutdown")
def api_skylab_kernel_shutdown(kernel_id: str) -> Response:
    """Stop a kernel for good: its notebook closed. One already gone is fine.

    Args:
        kernel_id: The notebook's kernel.

    Returns:
        JSON ``{ok: true}``.
    """
    kernels.pool.shutdown(kernel_id)
    return jsonify({"ok": True})
