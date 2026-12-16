"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Saved explorations.

An **exploration** is a sitting at the app: the conversation you held, the
lectures you played, and a note of which graph was open while you held it.
Every exploration saves itself as you work (there is no Save button); the
frontend re-POSTs the same row on settled events, debounced.

**The conversation is the durable thing here, the graph is a reference.**
The blob carries chat, lectures and a ``graph_ref`` (the seed reference,
provider and layout needed to put the graph back) rather than the graph's
nodes and edges. Reopening rebuilds it — instantly when the 1-day snapshot
cache in cache.db is still warm, from the provider when it is not. That is
a deliberate trade Patrick made 2026-08-29: rows stay small and the chat
history is the spine, at the cost of rate-limited calls on a cold reopen and
a rebuilt graph that may differ from the one you left (citation data moves).

**One exception rides with the conversation:** the papers the *agent* pulled
in mid-chat (``discovered_nodes``/``discovered_edges``). No cache holds them
and no rebuild reproduces them — they are a product of the conversation, not
of the seed — so they are stored, and merged back over the rebuilt graph.

Explorations are durable user data with their own lifecycle, so they live in
their own ``sessions.db`` (like the bring-your-own sources), separate from
the ephemeral cache. The heavy state is JSON in the ``data`` column; a few
metadata columns are lifted out so the list view renders without parsing
every blob.

**Legacy saves still restore.** Rows written before 2026-08-29 carry the
whole graph inline (``nodes``/``edges``) and no ``graph_ref``; ``get_session``
hands the blob back as-is and the frontend uses whichever it finds, so an
old save keeps its exact papers instead of being rebuilt.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import sqlite3
import time
from collections.abc import Iterator
from contextlib import contextmanager
from uuid import uuid4

from ..config import config
from . import utils

_SCHEMA = """
CREATE TABLE IF NOT EXISTS saved_sessions (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    seed_id    TEXT,                          -- S2 paperId of the seed
    seed_title TEXT,                          -- for the list view
    n_nodes    INTEGER NOT NULL DEFAULT 0,    -- papers on the saved graph
    data       TEXT NOT NULL,                 -- full JSON blob (graph + transcript)
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL,
    source_id  TEXT                           -- a library space's source, else NULL
);
"""


@contextmanager
def _connect() -> Iterator[sqlite3.Connection]:
    """Open a connection to the sessions store (data dir + schema ensured).

    A store made before library spaces (v9.31.0) gains ``source_id`` here:
    ``CREATE TABLE IF NOT EXISTS`` leaves an existing table alone.

    Yields:
        The open connection.
    """
    with utils.connect(config.storage.sessions_db, _SCHEMA) as conn:
        columns = {row[1] for row in conn.execute("PRAGMA table_info(saved_sessions)")}
        if "source_id" not in columns:
            conn.execute("ALTER TABLE saved_sessions ADD COLUMN source_id TEXT")
        yield conn


def _source_of(payload: dict) -> str | None:
    """The library source an exploration is the space of (v9.31.0).

    Args:
        payload: The frontend's exploration blob.

    Returns:
        ``exploration.library.sourceId``, or None for an ordinary exploration.
    """
    exploration = payload.get("exploration")
    library = exploration.get("library") if isinstance(exploration, dict) else None
    source_id = library.get("sourceId") if isinstance(library, dict) else None
    return source_id if isinstance(source_id, str) and source_id else None


def list_sessions() -> list[dict]:
    """List every saved session as lightweight metadata, newest-updated first.

    The heavy ``data`` blob is not parsed here — the list view only needs a
    name, the seed it explored, how big the graph is, and when it was touched.

    Returns:
        A list of dicts with keys ``id, name, seed_id, seed_title, n_nodes,
        created_at, updated_at``. A library source's space (v9.31.0) isn't
        listed: it's opened from the library, never the rail.

    Raises:
        sqlite3.Error: On database failures.
    """
    with _connect() as conn:
        rows = conn.execute(
            "SELECT id, name, seed_id, seed_title, n_nodes, created_at, updated_at "
            "FROM saved_sessions WHERE source_id IS NULL ORDER BY updated_at DESC"
        ).fetchall()
    return [dict(row) for row in rows]


def get_session(session_id: str) -> dict | None:
    """Fetch one full saved session.

    Args:
        session_id: The saved session's id.

    Returns:
        The metadata row plus the parsed ``data`` payload (the graph +
        transcript blob; ``{}`` when the stored blob fails to parse), or None
        when no such session exists.

    Raises:
        sqlite3.Error: On database failures.
    """
    with _connect() as conn:
        row = conn.execute(
            "SELECT id, name, seed_id, seed_title, n_nodes, data, created_at, updated_at "
            "FROM saved_sessions WHERE id = ?",
            (session_id,),
        ).fetchone()
    if not row:
        return None
    try:
        data = json.loads(row["data"])
    except (ValueError, TypeError):
        data = {}
    return {
        "id": row["id"],
        "name": row["name"],
        "seed_id": row["seed_id"],
        "seed_title": row["seed_title"],
        "n_nodes": row["n_nodes"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "data": data,
    }


def _seed_of(payload: dict) -> dict:
    """Find the seed paper an exploration was reading, in either blob shape.

    The lifted ``seed_id``/``seed_title`` columns exist so the list view can
    render without parsing every blob, and they must keep working across the
    move to the reference shape — which put the seed one level down, inside
    ``graph_ref``. A **legacy** blob has it at the top level.

    Args:
        payload: The exploration blob, in either shape.

    Returns:
        The seed dict, or ``{}`` for a graphless exploration (which correctly
        stores NULL in both columns).
    """
    graph_ref = payload.get("graph_ref")
    if isinstance(graph_ref, dict) and isinstance(graph_ref.get("seed"), dict):
        return graph_ref["seed"]
    seed = payload.get("seed")
    return seed if isinstance(seed, dict) else {}


def _count_nodes(payload: dict) -> int:
    """Count the papers an exploration is worth showing in the list view.

    Two blob shapes have to answer this. A **legacy** save carries the whole
    graph inline, so its ``nodes`` list is the count. A **current** save
    carries only a ``graph_ref`` plus whatever the agent discovered, and the
    rebuilt graph's size is not knowable here — nothing in this process has
    fetched it — so the honest answer is the count the reference itself
    recorded when it was written (``graph_ref.n_nodes``) plus the discovered
    papers layered on top.

    The number is a **list-view hint, not a guarantee**: a rebuilt graph can
    come back a different size, because the provider's citation data moves
    between the save and the reopen. Nothing depends on it being exact.

    Args:
        payload: The exploration blob, in either shape.

    Returns:
        The paper count for the ``n_nodes`` column; 0 for a graphless
        exploration (a conversation with no graph is a valid row).
    """
    exploration = payload.get("exploration")
    if isinstance(exploration, dict) and isinstance(exploration.get("threads"), list):
        return sum(
            _count_nodes(thread["data"])
            for thread in exploration["threads"]
            if isinstance(thread, dict) and isinstance(thread.get("data"), dict)
        )
    legacy_nodes = payload.get("nodes")
    if isinstance(legacy_nodes, list) and legacy_nodes:
        return len(legacy_nodes)
    graph_ref = payload.get("graph_ref") or {}
    base = graph_ref.get("n_nodes") if isinstance(graph_ref, dict) else None
    discovered = payload.get("discovered_nodes")
    count = base if isinstance(base, int) and base > 0 else 0
    if isinstance(discovered, list):
        count += len(discovered)
    return count


def _conversation_of(payload: dict) -> list[list[object]]:
    """Pick out what was *said* in an exploration, in either blob shape.

    The autosave re-POSTs on every settled change, and most of those are the
    view moving — the open thread, the Reader's page, the tool beside a paper,
    a hydrated card header. None of that is working on the exploration, so
    none of it should reorder the list. What is: a question asked or an answer
    landing. This is that part of the blob, so a save can tell the two apart.

    A **current** blob keeps a chat per thread (``exploration.threads[].data
    .chat``), returned keyed by thread id so a turn can't be mistaken for its
    twin in another chat; a **legacy** blob has one flat ``chat``.

    Args:
        payload: The exploration blob, in either shape.

    Returns:
        ``[thread id, turns]`` per thread that holds any turns, in thread
        order; for a legacy blob, its one chat. Empty for a silent exploration.
    """
    exploration = payload.get("exploration")
    if isinstance(exploration, dict) and isinstance(exploration.get("threads"), list):
        return [
            [thread.get("id"), thread["data"]["chat"]]
            for thread in exploration["threads"]
            if isinstance(thread, dict)
            and isinstance(thread.get("data"), dict)
            and thread["data"].get("chat")
        ]
    chat = payload.get("chat")
    return [[None, chat]] if chat else []


def save_session(payload: dict, session_id: str | None = None) -> dict:
    """Create a saved session, or overwrite an existing one in place.

    Args:
        payload: The frontend's exploration blob — ``{name, seed, graph_ref,
            layout, discovered_nodes, discovered_edges, chat, lecture,
            lectureSources}``. Legacy blobs carry the whole graph inline
            (``nodes``/``edges``), a per-mode ``lectures`` cache with an
            ``activeMode``, or a flat ``beats``/``hist_trace``; every shape is
            stored verbatim in ``data``, with a few fields lifted into columns
            for the list view. A blank name
            becomes ``"Untitled exploration"``.
        session_id: When given, overwrite that exploration (the autosave
            re-POSTing a row it already created — ``created_at`` is
            preserved); when omitted, a new exploration with a fresh id is
            created. An overwrite moves ``updated_at`` — the list's order —
            only when the conversation changed (``_conversation_of``):
            opening an exploration and looking around it re-saves it, and
            that mustn't pull it to the top, any more than a rename does.

    Returns:
        The stored metadata row: ``{id, name, seed_id, seed_title, n_nodes,
        created_at, updated_at}``.

    Raises:
        TypeError: When ``payload`` isn't JSON-serializable.
        sqlite3.Error: On database failures.
    """
    name = (payload.get("name") or "").strip() or "Untitled exploration"
    seed = _seed_of(payload)
    now = time.time()
    node_count = _count_nodes(payload)
    blob = json.dumps(payload)

    with _connect() as conn:
        existing = None
        if session_id:
            existing = conn.execute(
                "SELECT data, created_at, updated_at FROM saved_sessions WHERE id = ?",
                (session_id,),
            ).fetchone()
        sid = session_id or uuid4().hex
        created_at = existing["created_at"] if existing else now
        updated_at = now
        if existing:
            try:
                before = json.loads(existing["data"])
            except (TypeError, ValueError):
                before = None
            if isinstance(before, dict) and _conversation_of(before) == _conversation_of(payload):
                updated_at = existing["updated_at"]
        conn.execute(
            "INSERT INTO saved_sessions "
            "(id, name, seed_id, seed_title, n_nodes, data, created_at, updated_at, source_id) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT(id) DO UPDATE SET "
            "name = excluded.name, seed_id = excluded.seed_id, "
            "seed_title = excluded.seed_title, n_nodes = excluded.n_nodes, "
            "data = excluded.data, updated_at = excluded.updated_at, "
            "source_id = excluded.source_id",
            (
                sid,
                name,
                seed.get("id"),
                seed.get("title"),
                node_count,
                blob,
                created_at,
                updated_at,
                _source_of(payload),
            ),
        )
    return {
        "id": sid,
        "name": name,
        "seed_id": seed.get("id"),
        "seed_title": seed.get("title"),
        "n_nodes": node_count,
        "created_at": created_at,
        "updated_at": updated_at,
    }


def rename_session(session_id: str, name: str) -> bool:
    """Give a saved session a new name, leaving its snapshot untouched.

    Renaming used to mean re-saving: ``save_session`` overwrites the whole
    blob, so the only way to change a name was to hold the entire workspace
    and write it back — possible for the session you have open, impossible for
    the other twelve in a list. A name is metadata, and metadata should be
    editable without rehydrating what it describes.

    ``updated_at`` deliberately does **not** move: the list is ordered by it,
    and renaming a session is not working on it. A rename that reshuffled the
    list would lose you the thing you just labelled.

    Args:
        session_id: The saved session's id.
        name: The new name; blank falls back to ``"Untitled exploration"``, the
            same floor ``save_session`` applies.

    Returns:
        True when a row was renamed, False when no such session existed.

    Raises:
        sqlite3.Error: On database failures.
    """
    clean = (name or "").strip() or "Untitled exploration"
    with _connect() as conn:
        # The name also lives inside the stored blob (the frontend round-trips
        # it), so both copies move together — otherwise a restore would put
        # the old name back the next time the session was saved.
        row = conn.execute(
            "SELECT data FROM saved_sessions WHERE id = ?", (session_id,)
        ).fetchone()
        if row is None:
            return False
        try:
            payload = json.loads(row["data"])
        except (TypeError, ValueError, json.JSONDecodeError):
            payload = None
        if isinstance(payload, dict):
            payload["name"] = clean
            conn.execute(
                "UPDATE saved_sessions SET name = ?, data = ? WHERE id = ?",
                (clean, json.dumps(payload), session_id),
            )
        else:
            conn.execute(
                "UPDATE saved_sessions SET name = ? WHERE id = ?", (clean, session_id)
            )
        return True


def library_space(source_id: str) -> str | None:
    """The space of a library source (v9.31.0): the exploration its chats
    live in, hidden from the rail.

    Args:
        source_id: The library source's id.

    Returns:
        The space's id (the newest, should there be two), or None before its
        first question.

    Raises:
        sqlite3.Error: On database failures.
    """
    with _connect() as conn:
        row = conn.execute(
            "SELECT id FROM saved_sessions WHERE source_id = ? "
            "ORDER BY updated_at DESC LIMIT 1",
            (source_id,),
        ).fetchone()
    return row["id"] if row else None


def delete_library_spaces(source_id: str) -> int:
    """Remove a library source's space, with its chats: removing the source
    removes them (Patrick, 2026-12-05).

    Args:
        source_id: The library source's id.

    Returns:
        How many were removed.

    Raises:
        sqlite3.Error: On database failures.
    """
    with _connect() as conn:
        cur = conn.execute("DELETE FROM saved_sessions WHERE source_id = ?", (source_id,))
        return cur.rowcount


def _chat_threads(data: object) -> list[dict]:
    """The chats in a session blob: its threads with no paper.

    Args:
        data: A session blob.

    Returns:
        Each chat thread's dict, in thread order; empty for a blob from
        before threads.
    """
    exploration = data.get("exploration") if isinstance(data, dict) else None
    threads = exploration.get("threads") if isinstance(exploration, dict) else None
    return [
        thread
        for thread in (threads if isinstance(threads, list) else [])
        if isinstance(thread, dict) and isinstance(thread.get("id"), str) and not thread.get("identity")
    ]


def _turns_of(thread: dict) -> list[object]:
    """A chat thread's saved turns.

    Args:
        thread: The chat thread.

    Returns:
        Its ``data.chat`` list, or empty.
    """
    data = thread.get("data")
    chat = data.get("chat") if isinstance(data, dict) else None
    return chat if isinstance(chat, list) else []


def all_chats() -> list[dict]:
    """Every saved chat that has been talked in, in every space: the rail's
    explorations and the library's sources alike (v9.32.0). This is what a
    chat's ``@`` offers from another space, both ways (Patrick).

    Returns:
        ``{space_id, space_name, source_id, chat_id, title, summary}`` per
        chat, the most recently updated space first, each space's chats in
        thread order. ``source_id`` is the library source for a space, else
        None.

    Raises:
        sqlite3.Error: On database failures.
    """
    with _connect() as conn:
        rows = conn.execute(
            "SELECT id, name, source_id, data FROM saved_sessions ORDER BY updated_at DESC"
        ).fetchall()
    found = []
    for row in rows:
        try:
            data = json.loads(row["data"])
        except (ValueError, TypeError):
            continue
        for thread in _chat_threads(data):
            if not _turns_of(thread):
                continue
            summary = thread.get("summary")
            found.append(
                {
                    "space_id": row["id"],
                    "space_name": row["name"],
                    "source_id": row["source_id"],
                    "chat_id": thread["id"],
                    "title": str(thread.get("title") or "Chat"),
                    "summary": summary if isinstance(summary, str) else None,
                }
            )
    return found


def chat_turns(session_id: str, chat_id: str) -> list[object] | None:
    """One saved chat's turns, for a mention of it from another space
    (v9.32.0).

    Args:
        session_id: The space it's in.
        chat_id: The chat's thread id.

    Returns:
        Its turns as saved, or None when there is no such space or chat.

    Raises:
        sqlite3.Error: On database failures.
    """
    with _connect() as conn:
        row = conn.execute("SELECT data FROM saved_sessions WHERE id = ?", (session_id,)).fetchone()
    if not row:
        return None
    try:
        data = json.loads(row["data"])
    except (ValueError, TypeError):
        return None
    thread = next((each for each in _chat_threads(data) if each["id"] == chat_id), None)
    return _turns_of(thread) if thread is not None else None


def delete_session(session_id: str) -> bool:
    """Remove a saved session.

    Args:
        session_id: The saved session's id.

    Returns:
        True when a row was actually deleted, False when no such session
        existed.

    Raises:
        sqlite3.Error: On database failures.
    """
    with _connect() as conn:
        cur = conn.execute("DELETE FROM saved_sessions WHERE id = ?", (session_id,))
        return cur.rowcount > 0


def _skylab_questions(node: object, path: str) -> int:
    """How many questions in a session blob were asked beside a Skylab file.

    A question asked in Skylab carries a tag naming the file
    (``{"tool": "skylab", "path": ...}``, v9.21.0); walked for wherever the
    blob keeps its chats, so a chat moved or nested still counts.

    Args:
        node: Any part of the blob.
        path: The file's workspace-relative path.

    Returns:
        The questions found.
    """
    if isinstance(node, list):
        return sum(_skylab_questions(each, path) for each in node)
    if not isinstance(node, dict):
        return 0
    tag = node.get("tag")
    found = int(
        node.get("role") == "user"
        and isinstance(tag, dict)
        and tag.get("tool") == "skylab"
        and tag.get("path") == path
    )
    return found + sum(_skylab_questions(value, path) for value in node.values())


def skylab_chats(path: str) -> list[dict]:
    """The explorations whose chats hold questions asked beside a Skylab file.

    Skylab is global but chats belong to the exploration they were asked in,
    so from another exploration a file's earlier conversation with Nova is
    out of sight; this is how Nova's panel points back to it (v9.21.0,
    Patrick). Rows are narrowed in SQL by the path's JSON spelling before any
    blob is parsed.

    Args:
        path: The file's workspace-relative path.

    Returns:
        ``{id, name, questions, chat}`` per exploration with any, most
        recently updated first; ``chat`` the chat that asked most, to show.

    Raises:
        sqlite3.Error: On database failures.
    """
    spelled = json.dumps(path)
    with _connect() as conn:
        rows = conn.execute(
            "SELECT id, name, data FROM saved_sessions WHERE instr(data, ?) > 0 "
            "ORDER BY updated_at DESC",
            (spelled,),
        ).fetchall()
    found = []
    for row in rows:
        try:
            data = json.loads(row["data"])
        except (ValueError, TypeError):
            continue
        questions = _skylab_questions(data, path)
        if questions:
            found.append(
                {"id": row["id"], "name": row["name"], "questions": questions, "chat": _busiest_chat(data, path)}
            )
    return found


def _busiest_chat(data: dict, path: str) -> str | None:
    """The chat in a blob that asked most about a Skylab file: the one to
    show when following its earlier chats there.

    Args:
        data: A session blob.
        path: The file's workspace-relative path.

    Returns:
        That chat thread's id, or None (a blob from before threads).
    """
    exploration = data.get("exploration")
    threads = exploration.get("threads") if isinstance(exploration, dict) else None
    best, most = None, 0
    for thread in threads if isinstance(threads, list) else []:
        if not isinstance(thread, dict) or not isinstance(thread.get("id"), str):
            continue
        asked = _skylab_questions(thread.get("data"), path)
        if asked > most:
            best, most = thread["id"], asked
    return best


def _moved(path: str, old: str, new: str) -> str | None:
    """A path after a file or folder moved, or None when the move missed it.

    Args:
        path: A file's path.
        old: Where the moved file or folder was.
        new: Where it is now.

    Returns:
        The path now, or None when it wasn't at or under ``old``.
    """
    if path == old:
        return new
    if path.startswith(old + "/"):
        return new + path[len(old) :]
    return None


def _retag(node: object, old: str, new: str) -> bool:
    """Point a blob's Skylab tags at a moved file's new path, in place.

    Args:
        node: Any part of a session blob.
        old: Where the moved file or folder was.
        new: Where it is now.

    Returns:
        Whether any tag changed.
    """
    changed = False
    if isinstance(node, list):
        for each in node:
            changed = _retag(each, old, new) or changed
    elif isinstance(node, dict):
        tag = node.get("tag")
        if isinstance(tag, dict) and tag.get("tool") == "skylab" and isinstance(tag.get("path"), str):
            moved = _moved(tag["path"], old, new)
            if moved is not None:
                tag["path"] = moved
                changed = True
        for value in node.values():
            changed = _retag(value, old, new) or changed
    return changed


def move_skylab_paths(old: str, new: str) -> int:
    """Follow a Skylab file or folder that moved, in every saved chat.

    A question asked beside a file is tagged with its path (v9.21.0); after
    a rename or a move those tags named a file that wasn't there, so its
    answers lost their Accept and links beside it and their tags opened
    nothing (Patrick). Rows are narrowed in SQL by the old path's JSON
    spelling; ``updated_at`` is left alone, since following a file isn't
    working on the exploration.

    Args:
        old: Where the file or folder was, workspace-relative.
        new: Where it is now.

    Returns:
        How many explorations changed.

    Raises:
        sqlite3.Error: On database failures.
    """
    if not old or old == new:
        return 0
    spelled = json.dumps(old)[1:-1]
    changed = 0
    with _connect() as conn:
        rows = conn.execute(
            "SELECT id, data FROM saved_sessions WHERE instr(data, ?) > 0", (spelled,)
        ).fetchall()
        for row in rows:
            try:
                data = json.loads(row["data"])
            except (ValueError, TypeError):
                continue
            if _retag(data, old, new):
                conn.execute(
                    "UPDATE saved_sessions SET data = ? WHERE id = ?", (json.dumps(data), row["id"])
                )
                changed += 1
    return changed


def texts_mentioning(needle: str) -> list[str]:
    """Every saved exploration's JSON text that contains a literal string.

    For the pinned-figure sweep (``storage/figures.py``): a saved lesson or
    answer links its pinned figures, and the sweep keeps every one linked.

    Args:
        needle: The literal text to look for (LIKE wildcards are escaped).

    Returns:
        The matching rows' ``data`` text.
    """
    like = "%" + needle.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    with _connect() as conn:
        rows = conn.execute(
            "SELECT data FROM saved_sessions WHERE data LIKE ? ESCAPE '\\'", (like,)
        ).fetchall()
    return [row["data"] for row in rows]
