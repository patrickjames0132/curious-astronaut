"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Skylab's notebook kernels (v9.19.0): one per open notebook, on the Jupyter
server that holds Skylab's folder (since v10.25.0 the only place they run).
The browser talks only to these routes: a cell runs on a POST and its output
streams back over SSE (``services/skylab/kernels``).

GET  /api/skylab/server                        -> the Jupyter server Skylab works on,
                                                  if one is set (v10.25.0)
POST /api/skylab/kernel-server/check           -> does this Jupyter server answer, and
                                                  keep hidden files? (Settings)
POST /api/skylab/notebooks                     -> start a new, empty notebook
POST /api/skylab/kernels                       -> start a kernel for a notebook
POST /api/skylab/kernels/<id>/execute          -> run a cell; returns its id
GET  /api/skylab/kernels/<id>/cells/<cell>     -> the cell's output, as SSE
POST /api/skylab/kernels/<id>/interrupt        -> stop the running cell
POST /api/skylab/kernels/<id>/restart          -> restart: every variable goes
POST /api/skylab/kernels/<id>/shutdown         -> stop it (the notebook closed);
                                                  POST so sendBeacon can call it
POST /api/skylab/kernels/<id>/complete         -> suggestions at the cursor (v9.20.0)
POST /api/skylab/kernels/<id>/inspect          -> docs for the name at the cursor
POST /api/skylab/lint                          -> a notebook's problems, by cell (ruff)

An install without the ``lab`` extra answers 503 with ``{error, extra}``, so
the notebook can say exactly what to install. A Jupyter server that can't be
reached, or refuses the token, is a 502 with its reason; with none set, a
kernel start is a 409 ``{noServer: true}``, so the notebook says where to
set one.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from collections.abc import Iterator

from flask import Blueprint, Response, jsonify, request
from flask.typing import ResponseReturnValue

from ..optional import MissingExtra, available
from ..services.skylab import kernels, lint, workspace
from ..services.skylab.errors import NoServer, SkylabError
from ..services.skylab.server import JupyterServer, JupyterServerError, configured_server
from ..services.skylab.stores import JupyterStore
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
        ``{noServer: true}`` with no Jupyter server set, 502 for a server
        that failed, 400 otherwise.
    """
    if isinstance(error, JupyterServerError):
        return jsonify({"error": str(error)}), 502
    if isinstance(error, kernels.NoSuchKernel):
        return jsonify({"error": str(error)}), 404
    if isinstance(error, NoServer):
        return jsonify({"error": str(error), "noServer": True}), 409
    return jsonify({"error": str(error)}), 400


@bp.errorhandler(SkylabError)
def _unhandled(error: SkylabError) -> ResponseReturnValue:
    """Any refusal a route didn't catch itself (no server, mostly).

    Args:
        error: What was refused.

    Returns:
        The refusal, as :func:`_refusal` gives it.
    """
    return _refusal(error)


@bp.get("/api/skylab/server")
def api_skylab_server() -> Response:
    """The Jupyter server Skylab works on (v10.25.0).

    Returns:
        JSON ``{server, lab}``: the server's ``host:port``, or null when none
        is set (or its address is malformed: starting a kernel says why);
        ``lab`` false on an install without the extra.
    """
    try:
        server = configured_server()
    except JupyterServerError:
        server = None
    return jsonify({"server": server.host if server else None, "lab": available("lab")})


@bp.post("/api/skylab/kernel-server/check")
def api_skylab_kernel_server_check() -> ResponseReturnValue:
    """Whether a Jupyter server answers and takes its token, before Settings saves it.

    Body:
        ``{url, token}``: the address and token as typed (a pasted address
        carrying ``?token=`` works without a token).

    Returns:
        JSON ``{kernel, host, hidden, warning}``: the server's default
        kernel, its host, whether it keeps hidden files (Skylab's folder
        markers need them: v10.25.0), and a warning for plain http off this
        machine (or null); 400
        for an address that isn't one, 502 when the server fails, 503
        without the ``lab`` extra.
    """
    payload = request.get_json(silent=True)
    payload = payload if isinstance(payload, dict) else {}
    url = payload.get("url") if isinstance(payload.get("url"), str) else ""
    token = payload.get("token") if isinstance(payload.get("token"), str) else ""
    try:
        server = JupyterServer.parse(url or "", token or "")
    except JupyterServerError as error:
        return jsonify({"error": str(error)}), 400
    try:
        found = server.check()
        hidden = JupyterStore(server).keeps_hidden()
    except MissingExtra as error:
        return _missing(error)
    except JupyterServerError as error:
        return jsonify({"error": str(error), "warning": server.plain_text_warning}), 502
    return jsonify({**found, "host": server.host, "hidden": hidden, "warning": server.plain_text_warning})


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
        if isinstance(error, (NoServer, JupyterServerError)):
            return _refusal(error)
        return jsonify({"error": str(error)}), 404 if isinstance(error, workspace.NotFound) else 400
    return jsonify({"path": note.path, "content": note.content, "version": str(note.mtime_ns)})


@bp.post("/api/skylab/kernels")
def api_skylab_kernel_start() -> ResponseReturnValue:
    """Start a kernel for a notebook, in the notebook's own folder.

    Body:
        ``{path}``: the notebook's workspace-relative path.

    Returns:
        JSON ``{kernel}``; 409 ``{noServer: true}`` with no Jupyter server
        set, 503 without the ``lab`` extra.
    """
    payload = request.get_json(silent=True)
    path = payload.get("path") if isinstance(payload, dict) else None
    if not isinstance(path, str) or not path:
        return jsonify({"error": "path is required"}), 400
    try:
        return jsonify({"kernel": kernels.pool.start(workspace.server_folder(path))})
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


def _cell_request() -> tuple[str, int] | None:
    """A completion's or docs request's ``{code, cursor}``.

    Returns:
        The cell's code and the cursor's offset, or None when malformed.
    """
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return None
    code, cursor = payload.get("code"), payload.get("cursor")
    if not isinstance(code, str) or not isinstance(cursor, int) or not 0 <= cursor <= len(code):
        return None
    return code, cursor


@bp.post("/api/skylab/kernels/<kernel_id>/complete")
def api_skylab_kernel_complete(kernel_id: str) -> ResponseReturnValue:
    """What could be typed at the cursor, from the live kernel.

    Args:
        kernel_id: The notebook's kernel.

    Body:
        ``{code, cursor}``: the cell's source and the cursor's offset.

    Returns:
        JSON ``{matches, start, end, types}`` (no matches when the kernel is
        busy); 404 when it isn't running.
    """
    asked = _cell_request()
    if asked is None:
        return jsonify({"error": "code and a cursor inside it are required"}), 400
    try:
        return jsonify(kernels.pool.complete(kernel_id, *asked))
    except SkylabError as error:
        return _refusal(error)


@bp.post("/api/skylab/kernels/<kernel_id>/inspect")
def api_skylab_kernel_inspect(kernel_id: str) -> ResponseReturnValue:
    """The docs for the name at the cursor, from the live kernel.

    Args:
        kernel_id: The notebook's kernel.

    Body:
        ``{code, cursor}``.

    Returns:
        JSON ``{text}``: the signature and docstring (ANSI-coloured), or
        null when there's nothing there; 404 when it isn't running.
    """
    asked = _cell_request()
    if asked is None:
        return jsonify({"error": "code and a cursor inside it are required"}), 400
    try:
        return jsonify({"text": kernels.pool.inspect(kernel_id, *asked)})
    except SkylabError as error:
        return _refusal(error)


@bp.post("/api/skylab/lint")
def api_skylab_lint() -> ResponseReturnValue:
    """A notebook's problems, each placed in its cell (ruff).

    Body:
        ``{content}``: the notebook's ``.ipynb`` text, as the editor holds it
        (unsaved edits included).

    Returns:
        JSON ``{diagnostics}``; 503 without the ``lab`` extra.
    """
    payload = request.get_json(silent=True)
    content = payload.get("content") if isinstance(payload, dict) else None
    if not isinstance(content, str):
        return jsonify({"error": "content is required"}), 400
    try:
        return jsonify({"diagnostics": lint.lint_notebook(content)})
    except MissingExtra as error:
        return _missing(error)
