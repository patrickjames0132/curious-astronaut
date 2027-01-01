"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Memory (2026-12-30, renamed from "What You Know" 2026-12-31): one shared
list of what the reader already knows, gathered across every course rather
than trapped inside the one that made it. Three kinds of row, by how an item
got there:

* ``course`` — a course's own check-off, synced here whenever it's toggled
  and backfilled the first time each course is opened after this shipped
  (``routes/known.py``'s ``PUT /api/known/course/<course_id>``). One row per
  ``(course_id, node_id)``, replaced wholesale on every sync rather than
  added/removed piecemeal, so un-checking an item in its course removes it
  here too (Patrick, 2026-12-30) without the frontend tracking which calls
  are adds and which are removals.
* ``chat`` — the reader told Nova directly, in their own words
  (``remember_known``, ``agents/orchestrators/researcher/tools.py``). Never
  inferred — see that tool's docstring.
* ``manual`` — added straight on the Memory page.

Durable user data with its own lifecycle, so its own ``known.db``, like
``watch.db``. No merging across rows for stage 1 (Patrick, 2026-12-30): two
courses naming the same idea differently, or even the same way, each keep
their own entry — only ``chat``/``manual`` rows dedupe against their own
kind, since those are free text with no course of their own to anchor an
un-check against.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import sqlite3
import time
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from uuid import uuid4

from ..config import config
from . import utils

_SCHEMA = """
CREATE TABLE IF NOT EXISTS known_items (
    id           TEXT PRIMARY KEY,
    title        TEXT NOT NULL,
    kind         TEXT NOT NULL,          -- 'course' | 'chat' | 'manual'
    course_id    TEXT,                   -- the course's thread id, kind='course' only
    course_title TEXT,                   -- the course's paper title, kind='course' only
    node_id      TEXT,                   -- the course item's node id, kind='course' only
    added_at     REAL NOT NULL
)
"""

_COURSE_INDEX = """
CREATE UNIQUE INDEX IF NOT EXISTS known_course_item
    ON known_items(course_id, node_id) WHERE kind = 'course'
"""


@contextmanager
def _connect() -> Iterator[sqlite3.Connection]:
    """Open the known-items store, schema ensured.

    Yields:
        The open connection.
    """
    with utils.connect(config.storage.known_db, _SCHEMA) as conn:
        conn.execute(_COURSE_INDEX)
        yield conn


def _item(row: sqlite3.Row) -> dict:
    """One row, as the page and the prompt block both read it.

    Args:
        row: Its row.

    Returns:
        ``{id, title, kind, course_title, added_at}``. ``course_id`` and
        ``node_id`` stay internal (the sync key, not shown anywhere).
    """
    return {
        "id": row["id"],
        "title": row["title"],
        "kind": row["kind"],
        "course_title": row["course_title"],
        "added_at": row["added_at"],
    }


def list_items() -> list[dict]:
    """Every known item, newest first.

    Returns:
        The items, as ``_item`` shapes them.

    Raises:
        sqlite3.Error: On database failures.
    """
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM known_items ORDER BY added_at DESC").fetchall()
    return [_item(row) for row in rows]


def known_titles() -> set[str]:
    """Every item's title, lower-cased (stage 2, 2026-12-31).

    What the tutor's judgement is checked against: it says which item covers
    a new concept, in whatever words, and only an item really here counts
    (``routes/knowledge.py``'s ``_marked_known``).

    Returns:
        The set; empty when nothing is recorded yet.

    Raises:
        sqlite3.Error: On database failures.
    """
    with _connect() as conn:
        rows = conn.execute("SELECT title FROM known_items").fetchall()
    return {row["title"].strip().lower() for row in rows if row["title"].strip()}


def courses() -> int:
    """How many distinct courses have synced a check-off here.

    Returns:
        The count, for the page's "from N courses" line.

    Raises:
        sqlite3.Error: On database failures.
    """
    with _connect() as conn:
        row = conn.execute(
            "SELECT COUNT(DISTINCT course_id) AS n FROM known_items WHERE kind = 'course'"
        ).fetchone()
    return row["n"] if row else 0


def replace_course(course_id: str, course_title: str, items: Sequence[tuple[str, str]]) -> None:
    """Replace one course's synced check-offs wholesale.

    Called on every toggle and on the course's first open after this
    shipped alike — both are just "here is what's checked off now". Deletes
    this course's rows whose item isn't in ``items``, and upserts the rest,
    so an un-check (the item simply isn't sent again) removes its row here
    too.

    Args:
        course_id: The course's thread id.
        course_title: The course's paper title, shown as the item's source.
        items: ``(node_id, title)`` pairs — every item currently checked off
            in that course.

    Raises:
        sqlite3.Error: On database failures.
    """
    node_ids = [node_id for node_id, _title in items]
    with _connect() as conn:
        if node_ids:
            placeholders = ",".join("?" * len(node_ids))
            conn.execute(
                f"DELETE FROM known_items WHERE kind = 'course' AND course_id = ? "
                f"AND node_id NOT IN ({placeholders})",
                (course_id, *node_ids),
            )
        else:
            # Nothing checked off any more: every row of this course's goes.
            conn.execute(
                "DELETE FROM known_items WHERE kind = 'course' AND course_id = ?", (course_id,)
            )
        now = time.time()
        for node_id, title in items:
            existing = conn.execute(
                "SELECT id FROM known_items WHERE kind = 'course' AND course_id = ? AND node_id = ?",
                (course_id, node_id),
            ).fetchone()
            if existing:
                conn.execute(
                    "UPDATE known_items SET title = ?, course_title = ? WHERE id = ?",
                    (title, course_title, existing["id"]),
                )
            else:
                conn.execute(
                    "INSERT INTO known_items "
                    "(id, title, kind, course_id, course_title, node_id, added_at) "
                    "VALUES (?, ?, 'course', ?, ?, ?, ?)",
                    (str(uuid4()), title, course_id, course_title, node_id, now),
                )


def _add_free_text(title: str, kind: str) -> dict:
    """Insert a ``chat``/``manual`` item, unless its own kind already has it.

    Args:
        title: The item's title.
        kind: ``chat`` or ``manual``.

    Returns:
        The item as stored — the existing row when one already carries the
        same title case-insensitively, else the new one.

    Raises:
        sqlite3.Error: On database failures.
    """
    with _connect() as conn:
        existing = conn.execute(
            "SELECT * FROM known_items WHERE kind = ? AND LOWER(title) = LOWER(?)",
            (kind, title),
        ).fetchone()
        if existing:
            return _item(existing)
        row_id = str(uuid4())
        conn.execute(
            "INSERT INTO known_items (id, title, kind, added_at) VALUES (?, ?, ?, ?)",
            (row_id, title, kind, time.time()),
        )
        row = conn.execute("SELECT * FROM known_items WHERE id = ?", (row_id,)).fetchone()
    return _item(row)


def add_chat(title: str) -> dict:
    """Record something the reader told Nova they already know.

    Args:
        title: What they said they know.

    Returns:
        The item, as ``_item`` shapes it.

    Raises:
        sqlite3.Error: On database failures.
    """
    return _add_free_text(title, "chat")


def add_manual(title: str) -> dict:
    """Add an item straight from the Memory page.

    Args:
        title: What the reader typed.

    Returns:
        The item, as ``_item`` shapes it.

    Raises:
        sqlite3.Error: On database failures.
    """
    return _add_free_text(title, "manual")


def remove(item_id: str) -> bool:
    """Remove one item, whatever its kind.

    Args:
        item_id: The item's id.

    Returns:
        Whether a row was actually deleted.

    Raises:
        sqlite3.Error: On database failures.
    """
    with _connect() as conn:
        cur = conn.execute("DELETE FROM known_items WHERE id = ?", (item_id,))
        return cur.rowcount > 0
