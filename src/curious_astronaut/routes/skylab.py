"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Skylab routes (v9.17.0): the reader's workspace of plain files, a folder per
exploration and a subfolder per paper. Every ``path`` is relative to the
Skylab folder; ``services/skylab/workspace`` keeps it inside. The folder is on
the Jupyter server Settings name (v10.25.0): with none set, every route here
answers 409 ``{noServer: true}``, and a server that fails is a 502.

GET  /api/skylab/tree     -> the whole workspace, folders first
GET  /api/skylab/note     -> one note's text (?path=)
PUT  /api/skylab/note     -> save a note; 409 if it changed since it was read
POST /api/skylab/notes    -> start a new note in a folder
POST /api/skylab/folders  -> make a folder
POST /api/skylab/rename   -> rename a file or folder where it sits
POST /api/skylab/copy     -> copy a file or folder into a folder (v9.54.0)
POST /api/skylab/move     -> move a file or folder into another folder
POST /api/skylab/trash    -> throw a file or folder away (to the server's trash)
POST /api/skylab/locate   -> an exploration's (or paper's, or library source's) folder, made if missing
POST /api/skylab/handoff  -> the notebook Nova's "Continue in Skylab" opens, found or made (2026-12-27)
GET  /api/skylab/chats    -> the explorations whose chats asked Nova about a file
GET  /api/skylab/paper    -> the paper a file's folder belongs to

A note's ``version`` is its modification time in nanoseconds, **sent as a
string**. As a JSON number it was rounded by the browser (19 digits, past
JavaScript's 2**53), so every save named a time the file never had and was
refused as a conflict (v9.17.0's first browser test).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from typing import Any

from flask import Blueprint, Response, jsonify, request
from flask.typing import ResponseReturnValue

from ..services.skylab import workspace
from ..services.skylab.server import JupyterServerError
from ..services.skylab.workspace import NoServer, Note, SkylabError
from ..storage import sessions

bp = Blueprint("skylab", __name__)

#: Each refusal's HTTP status. Anything else Skylab refuses is a 400.
_STATUS: dict[type[SkylabError], int] = {
    workspace.OutsideRoot: 400,
    workspace.NotFound: 404,
    workspace.AlreadyExists: 409,
    workspace.Conflict: 409,
    NoServer: 409,
    JupyterServerError: 502,
}


def _refusal(error: SkylabError) -> ResponseReturnValue:
    """Map a Skylab refusal onto its status, with a message for the reader.

    Args:
        error: What the workspace refused.

    Returns:
        ``{error}`` (plus ``version`` and ``conflict: true`` for a note
        changed since it was read, ``noServer: true`` with no Jupyter server
        set) with the refusal's HTTP status.
    """
    body: dict[str, Any] = {"error": str(error)}
    if isinstance(error, workspace.Conflict):
        body |= {"conflict": True, "version": str(error.mtime_ns)}
    if isinstance(error, NoServer):
        body["noServer"] = True
    return jsonify(body), _STATUS.get(type(error), 400)


@bp.errorhandler(SkylabError)
def _unhandled(error: SkylabError) -> ResponseReturnValue:
    """Any refusal a route didn't catch itself (no server, mostly).

    Args:
        error: What was refused.

    Returns:
        The refusal, as :func:`_refusal` gives it.
    """
    return _refusal(error)


def _body() -> dict[str, Any]:
    """The request's JSON object, or an empty one.

    Returns:
        The parsed body when it is a JSON object, else ``{}``.
    """
    payload = request.get_json(silent=True)
    return payload if isinstance(payload, dict) else {}


def _text(payload: dict[str, Any], key: str) -> str | None:
    """A string field from the body, or None.

    Args:
        payload: The request body.
        key: The field.

    Returns:
        The value when it is a string, else None.
    """
    value = payload.get(key)
    return value if isinstance(value, str) else None


def _note(note: Note) -> Response:
    """Serialize a note.

    Args:
        note: The note read or saved.

    Returns:
        JSON ``{path, content, version}``, the version a string.
    """
    return jsonify({"path": note.path, "content": note.content, "version": str(note.mtime_ns)})


@bp.get("/api/skylab/tree")
def api_skylab_tree() -> Response:
    """List the whole workspace.

    Returns:
        JSON ``{root, entries, truncated}``; see ``workspace.tree``.
    """
    return jsonify(workspace.tree())


@bp.get("/api/skylab/note")
def api_skylab_note_read() -> ResponseReturnValue:
    """Read one note.

    Query:
        path: The note's workspace-relative path.

    Returns:
        JSON ``{path, content, version}``; 404 when it's gone, 400 for a
        path outside the workspace or a file that isn't a readable note.
    """
    try:
        return _note(workspace.read_note(request.args.get("path", "")))
    except SkylabError as error:
        return _refusal(error)


@bp.put("/api/skylab/note")
def api_skylab_note_write() -> ResponseReturnValue:
    """Save a note.

    Body:
        ``{path, content, version?}``. ``version`` is the one the editor
        read the note at, as the string it was given; leave it out (or
        null) to overwrite whatever is there.

    Returns:
        JSON ``{path, content, version}`` as saved; 409 with
        ``{conflict: true, version}`` when the file changed on disk since;
        400 for a version that isn't a whole number.
    """
    payload = _body()
    path, content = _text(payload, "path"), _text(payload, "content")
    if path is None or content is None:
        return jsonify({"error": "path and content are required"}), 400
    version = payload.get("version")
    if version is not None and not (isinstance(version, str) and version.isdigit()):
        return jsonify({"error": "version must be the string the note was read with"}), 400
    try:
        return _note(workspace.write_note(path, content, int(version) if version else None))
    except SkylabError as error:
        return _refusal(error)


@bp.post("/api/skylab/notes")
def api_skylab_note_create() -> ResponseReturnValue:
    """Start a new, empty note.

    Body:
        ``{folder?, name?}``: where (the root when absent) and what to call
        it ("Untitled" when absent; numbered if taken).

    Returns:
        JSON ``{path, content, version}`` for the new note.
    """
    payload = _body()
    try:
        return _note(workspace.create_note(_text(payload, "folder") or "", _text(payload, "name")))
    except SkylabError as error:
        return _refusal(error)


@bp.post("/api/skylab/folders")
def api_skylab_folder_create() -> ResponseReturnValue:
    """Make a folder.

    Body:
        ``{parent?, name?}``: where (the root when absent) and what to call
        it ("New folder" when absent; numbered if taken).

    Returns:
        JSON ``{path}`` of the new folder.
    """
    payload = _body()
    try:
        path = workspace.create_folder(_text(payload, "parent") or "", _text(payload, "name"))
    except SkylabError as error:
        return _refusal(error)
    return jsonify({"path": path})


@bp.post("/api/skylab/rename")
def api_skylab_rename() -> ResponseReturnValue:
    """Rename a file or folder where it sits.

    Body:
        ``{path, name}``.

    Returns:
        JSON ``{path}``, its new path; 409 when the name is taken.
    """
    payload = _body()
    path, name = _text(payload, "path"), _text(payload, "name")
    if not path or not name or not name.strip():
        return jsonify({"error": "path and name are required"}), 400
    try:
        moved = workspace.rename(path, name)
        sessions.move_skylab_paths(path, moved)
        return jsonify({"path": moved})
    except SkylabError as error:
        return _refusal(error)


@bp.post("/api/skylab/move")
def api_skylab_move() -> ResponseReturnValue:
    """Move a file or folder into another folder, keeping its name.

    Body:
        ``{path, to}``: what to move, and the folder it goes into ("" is the
        top).

    Returns:
        JSON ``{path}``, its new path; 409 when the name is taken there, 400
        for a folder moved inside itself.
    """
    payload = _body()
    path, destination = _text(payload, "path"), _text(payload, "to")
    if not path or destination is None:
        return jsonify({"error": "path and to are required"}), 400
    try:
        moved = workspace.move(path, destination)
        # Chats asked beside it, or anything under it, follow it (v9.21.0).
        sessions.move_skylab_paths(path, moved)
        return jsonify({"path": moved})
    except SkylabError as error:
        return _refusal(error)


@bp.post("/api/skylab/copy")
def api_skylab_copy() -> ResponseReturnValue:
    """Copy a file or folder into a folder (v9.54.0), numbered if the name is
    taken there.

    Body:
        ``{path, to}``: what to copy, and the folder the copy goes into ("" is
        the top).

    Returns:
        JSON ``{path}``, the copy's path; 400 for a folder copied inside itself,
        404 when it, or the folder, is gone.
    """
    payload = _body()
    path, destination = _text(payload, "path"), _text(payload, "to")
    if not path or destination is None:
        return jsonify({"error": "path and to are required"}), 400
    try:
        return jsonify({"path": workspace.copy(path, destination)})
    except SkylabError as error:
        return _refusal(error)
    except OSError:
        return jsonify({"error": "The copy couldn't be made on the Jupyter server."}), 500


@bp.post("/api/skylab/trash")
def api_skylab_trash() -> ResponseReturnValue:
    """Throw a file or folder away, to the Jupyter server's trash where it keeps one.

    Body:
        ``{path}``.

    Returns:
        JSON ``{trashed: true}``; 404 when it's already gone.
    """
    path = _text(_body(), "path")
    if not path:
        return jsonify({"error": "path is required"}), 400
    try:
        workspace.trash(path)
    except SkylabError as error:
        return _refusal(error)
    except OSError:
        return jsonify({"error": "The Jupyter server couldn't throw it away."}), 500
    return jsonify({"trashed": True})


@bp.get("/api/skylab/paper")
def api_skylab_paper() -> ResponseReturnValue:
    """The paper a file's folder belongs to (v9.21.0).

    What a section Nova names in an answer about the file links to: that
    paper's Reader.

    Query:
        ``path``: the file's workspace-relative path.

    Returns:
        JSON ``{paper: {id, ref, title} | null}``, or 400 without a path.
    """
    path = request.args.get("path", "").strip()
    if not path:
        return jsonify({"error": "path is required"}), 400
    return jsonify({"paper": workspace.paper_of(path)})


@bp.get("/api/skylab/chats")
def api_skylab_chats() -> ResponseReturnValue:
    """The explorations whose chats asked Nova about a file (v9.21.0), and the
    one it was made in.

    Query:
        ``path``: the file's workspace-relative path.

    Returns:
        JSON ``{explorations: [{id, name, questions, chat}], home: {id, name,
        chat} | null}``, or 400 without a path. ``home`` is the exploration
        whose folder the file is in, when it's saved.
    """
    path = request.args.get("path", "").strip()
    if not path:
        return jsonify({"error": "path is required"}), 400
    explorations = sessions.skylab_chats(path)
    # The exploration the file was made in (its folder's), with its name and
    # the chat there that asked about it, if one did: the banner over the file.
    home_id = workspace.exploration_of(path)
    saved = sessions.get_session(home_id) if home_id else None
    home = None
    if saved:
        asked = next((each for each in explorations if each["id"] == home_id), None)
        home = {"id": home_id, "name": saved["name"], "chat": asked["chat"] if asked else None}
    return jsonify({"explorations": explorations, "home": home})


@bp.post("/api/skylab/locate")
def api_skylab_locate() -> ResponseReturnValue:
    """Find, or make, the folder an exploration or one of its papers owns.

    Body:
        ``{exploration: {id, name}, paper?: {id, title, ref?}}``: ``ref``
        is how Nova reads the paper (v9.21.0). Or ``{source: {id, title?}}``
        for a library source's folder, ``Library/<source>`` (2026-12-22).

    Returns:
        JSON ``{path}`` of the folder.
    """
    payload = _body()
    source = payload.get("source")
    if isinstance(source, dict) and _text(source, "id"):
        return jsonify({"path": workspace.locate_source(str(source["id"]), _text(source, "title"))})
    exploration = payload.get("exploration")
    paper = payload.get("paper")
    if not isinstance(exploration, dict) or not _text(exploration, "id"):
        return jsonify({"error": "exploration.id is required"}), 400
    paper = paper if isinstance(paper, dict) and _text(paper, "id") else {}
    path = workspace.locate(
        exploration_id=str(exploration["id"]),
        exploration_name=_text(exploration, "name") or "",
        paper_id=_text(paper, "id"),
        paper_title=_text(paper, "title"),
        paper_ref=_text(paper, "ref"),
    )
    return jsonify({"path": path})


@bp.post("/api/skylab/handoff")
def api_skylab_handoff() -> ResponseReturnValue:
    """The notebook a "Continue in Skylab" button opens, found or made.

    Nova offers to take a request to implement something into Skylab (the
    hand-off, 2026-12-27), naming a notebook: one already in the folder, or
    a new one. The folder is the one the paper's Skylab card opens (made the
    first time, as the card makes it), a library source's, the
    exploration's own for a question about no paper, or the top for an
    exploration not saved yet.

    Body:
        ``{notebook, exploration?: {id, name}, paper?: {id, title, ref?},
        source?: {id, title?}}``.

    Returns:
        JSON ``{path, created}``: the notebook, and whether it was just made.
    """
    payload = _body()
    notebook = (_text(payload, "notebook") or "").strip()
    if not notebook:
        return jsonify({"error": "notebook is required"}), 400
    source = payload.get("source")
    exploration = payload.get("exploration")
    paper = payload.get("paper")
    paper = paper if isinstance(paper, dict) and _text(paper, "id") else {}
    if isinstance(source, dict) and _text(source, "id"):
        folder = workspace.locate_source(str(source["id"]), _text(source, "title"))
    elif isinstance(exploration, dict) and _text(exploration, "id"):
        folder = workspace.locate(
            exploration_id=str(exploration["id"]),
            exploration_name=_text(exploration, "name") or "",
            paper_id=_text(paper, "id"),
            paper_title=_text(paper, "title"),
            paper_ref=_text(paper, "ref"),
        )
    else:
        folder = ""
    path, created = workspace.open_or_create_notebook(folder, notebook)
    return jsonify({"path": path, "created": created})
