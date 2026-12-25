"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Nova keeps watch (v10.10.0): Sentinel's findings, and when it last checked
each exploration.

Durable user data with its own lifecycle, so its own ``watch.db``, like
``sessions.db``: the inbox outlives the one-day cache, and a finding read or
dismissed stays so. Two tables:

* ``watch_items`` — one row per finding: the exploration it's for, the paper
  (a Frontier row plus its summary, as JSON), the reader's papers it's tied
  to, Sentinel's why (NULL when no model picked it), when it was found, and
  when it was read; ``dismissed`` hides it. **One row per paper and
  exploration**, so a paper found once is never found again there, read,
  dismissed or not.
* ``watch_checks`` — per exploration, the window its last check covered and
  when it ran, so the next check starts where that one ended.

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
CREATE TABLE IF NOT EXISTS watch_items (
    id                TEXT PRIMARY KEY,
    exploration_id    TEXT NOT NULL,
    exploration_name  TEXT NOT NULL,
    paper_id          TEXT NOT NULL,
    paper             TEXT NOT NULL,          -- JSON: the Frontier row + summary
    ties              TEXT NOT NULL,          -- JSON: the reader's papers it's tied to
    why               TEXT,                   -- Sentinel's line; NULL when unpicked
    found_at          REAL NOT NULL,
    read_at           REAL,
    dismissed         INTEGER NOT NULL DEFAULT 0,
    UNIQUE (exploration_id, paper_id)
)
"""

_CHECKS = """
CREATE TABLE IF NOT EXISTS watch_checks (
    exploration_id  TEXT PRIMARY KEY,
    since           TEXT NOT NULL,
    until           TEXT NOT NULL,
    checked_at      REAL NOT NULL,
    found           INTEGER NOT NULL
)
"""

# Welcome back (v10.16.0): when the app was last open, one row, so a
# return after time away can be told what happened meanwhile.
_SEEN = """
CREATE TABLE IF NOT EXISTS watch_seen (
    id       INTEGER PRIMARY KEY CHECK (id = 1),
    seen_at  REAL NOT NULL
)
"""


# Pins (v10.19.0): what the reader pinned for Sentinel to watch, in place
# of every recent exploration. ``kind`` is exploration (``ref`` empty) or
# paper (``ref`` the paper's thread). ``paper`` is unused for now: kept for
# sources, once Sentinel watches them.
_PINS = """
CREATE TABLE IF NOT EXISTS watch_pins (
    exploration_id  TEXT NOT NULL,
    kind            TEXT NOT NULL,
    ref             TEXT NOT NULL,
    title           TEXT NOT NULL,
    paper           TEXT,
    pinned_at       REAL NOT NULL,
    PRIMARY KEY (exploration_id, kind, ref)
)
"""


@contextmanager
def _connect() -> Iterator[sqlite3.Connection]:
    """Open the watch store, both tables ensured.

    Yields:
        The open connection.
    """
    with utils.connect(config.storage.watch_db, _SCHEMA) as conn:
        conn.execute(_CHECKS)
        conn.execute(_SEEN)
        conn.execute(_PINS)
        yield conn


def _item(row: sqlite3.Row) -> dict:
    """A finding, as the inbox shows it.

    Args:
        row: Its row.

    Returns:
        ``{id, exploration_id, exploration_name, paper, ties, why, found_at,
        read}``.
    """
    return {
        "id": row["id"],
        "exploration_id": row["exploration_id"],
        "exploration_name": row["exploration_name"],
        "paper": json.loads(row["paper"]),
        "ties": json.loads(row["ties"]),
        "why": row["why"],
        "found_at": row["found_at"],
        "read": row["read_at"] is not None,
    }


def known_papers(exploration_id: str) -> set[str]:
    """The papers already found for an exploration, dismissed ones too.

    Args:
        exploration_id: The exploration.

    Returns:
        Their paper ids.
    """
    with _connect() as conn:
        rows = conn.execute("SELECT paper_id FROM watch_items WHERE exploration_id = ?",
                            (exploration_id,)).fetchall()
    return {row["paper_id"] for row in rows}


def add_items(exploration_id: str, exploration_name: str, findings: list[dict]) -> int:
    """Keep a check's findings; a paper already found there is skipped.

    Args:
        exploration_id: The exploration.
        exploration_name: Its name now, for the inbox.
        findings: Each ``{paper, ties, why}``; ``paper`` carries its ``id``.

    Returns:
        How many were new.
    """
    now = time.time()
    added = 0
    with _connect() as conn:
        for finding in findings:
            cursor = conn.execute(
                "INSERT OR IGNORE INTO watch_items (id, exploration_id, exploration_name, "
                "paper_id, paper, ties, why, found_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (uuid4().hex, exploration_id, exploration_name, finding["paper"]["id"],
                 json.dumps(finding["paper"]), json.dumps(finding["ties"]), finding.get("why"),
                 now),
            )
            added += cursor.rowcount
    return added


def items() -> list[dict]:
    """Every finding not dismissed, newest first.

    Returns:
        The findings (see :func:`_item`).
    """
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM watch_items WHERE dismissed = 0 ORDER BY found_at DESC, rowid ASC"
        ).fetchall()
    return [_item(row) for row in rows]


def mark_read(item_ids: list[str] | None = None) -> int:
    """Mark findings read.

    Args:
        item_ids: The findings; None for every one unread.

    Returns:
        How many changed.
    """
    now = time.time()
    with _connect() as conn:
        if item_ids is None:
            cursor = conn.execute("UPDATE watch_items SET read_at = ? WHERE read_at IS NULL",
                                  (now,))
        else:
            marks = ",".join("?" * len(item_ids))
            cursor = conn.execute(
                f"UPDATE watch_items SET read_at = ? WHERE read_at IS NULL AND id IN ({marks})",  # noqa: S608
                (now, *item_ids),
            )
        return cursor.rowcount


def dismiss(item_id: str) -> bool:
    """Hide a finding for good (it's never found again there).

    Args:
        item_id: The finding.

    Returns:
        Whether there was one to hide.
    """
    with _connect() as conn:
        cursor = conn.execute(
            "UPDATE watch_items SET dismissed = 1, read_at = COALESCE(read_at, ?) WHERE id = ?",
            (time.time(), item_id))
        return cursor.rowcount > 0


def last_check(exploration_id: str) -> dict | None:
    """The window an exploration's last check covered.

    Args:
        exploration_id: The exploration.

    Returns:
        ``{since, until, checked_at, found}``, or None before its first.
    """
    with _connect() as conn:
        row = conn.execute("SELECT since, until, checked_at, found FROM watch_checks "
                           "WHERE exploration_id = ?", (exploration_id,)).fetchone()
    return dict(row) if row else None


def record_check(exploration_id: str, since: str, until: str, found: int) -> None:
    """Note a check of an exploration, so the next starts where it ended.

    Args:
        exploration_id: The exploration.
        since: The window's first day.
        until: Its last day.
        found: How many findings it kept.
    """
    with _connect() as conn:
        conn.execute(
            "INSERT INTO watch_checks (exploration_id, since, until, checked_at, found) "
            "VALUES (?, ?, ?, ?, ?) ON CONFLICT(exploration_id) DO UPDATE SET "
            "since = excluded.since, until = excluded.until, "
            "checked_at = excluded.checked_at, found = excluded.found",
            (exploration_id, since, until, time.time(), found))


def last_checked() -> float | None:
    """When the latest check of any exploration ran.

    Returns:
        Its time, or None before the first.
    """
    with _connect() as conn:
        row = conn.execute("SELECT MAX(checked_at) AS latest FROM watch_checks").fetchone()
    return row["latest"] if row and row["latest"] is not None else None


def explorations() -> set[str]:
    """The explorations the store holds anything for, findings or checks.

    Returns:
        Their ids.
    """
    with _connect() as conn:
        rows = conn.execute("SELECT exploration_id FROM watch_items UNION "
                            "SELECT exploration_id FROM watch_checks UNION "
                            "SELECT exploration_id FROM watch_pins").fetchall()
    return {row["exploration_id"] for row in rows}


def forget(exploration_ids: set[str]) -> int:
    """Drop everything kept for explorations that are gone: their findings,
    dismissed ones too, their checks and their pins.

    Args:
        exploration_ids: The explorations.

    Returns:
        How many findings went.
    """
    if not exploration_ids:
        return 0
    marks = ", ".join("?" for _ in exploration_ids)
    ids = list(exploration_ids)
    with _connect() as conn:
        cursor = conn.execute(f"DELETE FROM watch_items WHERE exploration_id IN ({marks})", ids)
        conn.execute(f"DELETE FROM watch_checks WHERE exploration_id IN ({marks})", ids)
        conn.execute(f"DELETE FROM watch_pins WHERE exploration_id IN ({marks})", ids)
        return cursor.rowcount


def seen(now: float | None = None) -> float | None:
    """Record that the app is open, and say when it last was.

    Args:
        now: The time (tests); now by default.

    Returns:
        When the app was last seen open before this (epoch seconds), or None
        the first time.
    """
    now = time.time() if now is None else now
    with _connect() as conn:
        row = conn.execute("SELECT seen_at FROM watch_seen WHERE id = 1").fetchone()
        conn.execute("INSERT INTO watch_seen (id, seen_at) VALUES (1, ?) "
                     "ON CONFLICT(id) DO UPDATE SET seen_at = excluded.seen_at", (now,))
    return row["seen_at"] if row else None


def pins() -> list[dict]:
    """Every pin, oldest first.

    Returns:
        ``[{exploration_id, kind, ref, title, paper, pinned_at}]``, ``paper``
        parsed (unused for now; None).
    """
    with _connect() as conn:
        # Only what can be pinned now: a source pinned while that was allowed
        # (v10.19.0's browser test) is left out.
        rows = conn.execute("SELECT * FROM watch_pins WHERE kind IN ('exploration', 'paper') "
                            "ORDER BY pinned_at").fetchall()
    return [{**dict(row), "paper": json.loads(row["paper"]) if row["paper"] else None}
            for row in rows]


def pin(exploration_id: str, kind: str, ref: str, title: str,
        paper: dict | None = None) -> None:
    """Pin something for Sentinel; pinning it again updates its title and paper.

    Args:
        exploration_id: The exploration it's in.
        kind: ``exploration`` or ``paper``.
        ref: The paper's thread; empty for an exploration.
        title: Its name, for the Watching list.
        paper: Unused for now (sources, later).
    """
    with _connect() as conn:
        conn.execute(
            "INSERT INTO watch_pins (exploration_id, kind, ref, title, paper, pinned_at) "
            "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(exploration_id, kind, ref) DO UPDATE "
            "SET title = excluded.title, paper = excluded.paper",
            (exploration_id, kind, ref, title, json.dumps(paper) if paper else None,
             time.time()))


def unpin(exploration_id: str, kind: str, ref: str) -> bool:
    """Take a pin away.

    Args:
        exploration_id: The exploration it's in.
        kind: Its kind.
        ref: Its ref.

    Returns:
        Whether there was one.
    """
    with _connect() as conn:
        cursor = conn.execute(
            "DELETE FROM watch_pins WHERE exploration_id = ? AND kind = ? AND ref = ?",
            (exploration_id, kind, ref))
    return cursor.rowcount > 0


def unpin_within(exploration_id: str) -> int:
    """Take away the pins inside an exploration (its papers'),
    leaving the exploration's own: pinning it covers them.

    Args:
        exploration_id: The exploration.

    Returns:
        How many went.
    """
    with _connect() as conn:
        cursor = conn.execute(
            "DELETE FROM watch_pins WHERE exploration_id = ? AND kind != 'exploration'",
            (exploration_id,))
    return cursor.rowcount


def unpin_all() -> int:
    """Take every pin away.

    Returns:
        How many went.
    """
    with _connect() as conn:
        return conn.execute("DELETE FROM watch_pins").rowcount


def dismiss_all() -> int:
    """Hide every finding for good (the inbox's Clear all).

    Returns:
        How many were hidden.
    """
    with _connect() as conn:
        return conn.execute(
            "UPDATE watch_items SET dismissed = 1, read_at = COALESCE(read_at, ?) "
            "WHERE dismissed = 0", (time.time(),)).rowcount
