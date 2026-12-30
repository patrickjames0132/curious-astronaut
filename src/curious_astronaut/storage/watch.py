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

Also ``watch_seen`` (Welcome back), ``watch_pins`` (pins), and since v10.23.0
the inbox as dated issues (Patrick, 2026-12-26: "a refresh of Sentinel
overwrites current message explorations entirely"; mail keeps what it was
told):

* ``watch_periods`` — one row per schedule period, from the first check
  after the last one ended: its first day (``start``), the first day its
  issues read from (``since``), and its **At a glance** across every
  exploration (``glance``, NULL until written). The newest is current;
  only the last ``KEEP_PERIODS`` are kept.
* ``watch_issues`` — one exploration's briefing for one period, as JSON:
  written by the period's first check that briefed it (``created_at``) and
  rewritten in place by its later ones (``written_at``), unread again each
  time (``seen`` in the JSON).
* ``watch_items.period`` — the period a finding was found in, so it stays
  in that period's message.

The first open after this landed moved the findings already kept into a
period starting that day, and dropped v10.23.0's first cut, one briefing
per exploration (``watch_briefings``) and one overview (``watch_overview``):
a clean switch, Patrick being the one reader.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import datetime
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
    period            TEXT,                   -- the period it was found in (v10.23.0)
    hidden            INTEGER NOT NULL DEFAULT 0,  -- its message deleted (v10.23.0)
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


# The inbox's periods and issues (v10.23.0): see the module's docstring.
_PERIODS = """
CREATE TABLE IF NOT EXISTS watch_periods (
    start              TEXT PRIMARY KEY,
    since              TEXT NOT NULL,
    glance             TEXT,
    glance_written_at  REAL
)
"""

_ISSUES = """
CREATE TABLE IF NOT EXISTS watch_issues (
    exploration_id  TEXT NOT NULL,
    period          TEXT NOT NULL,
    since           TEXT NOT NULL,
    until           TEXT NOT NULL,
    created_at      REAL NOT NULL,
    written_at      REAL NOT NULL,
    briefing        TEXT NOT NULL,
    hidden          INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (exploration_id, period)
)
"""

# How many periods the inbox keeps; an older one's issues go, and its
# findings are dismissed (so they're never found again).
KEEP_PERIODS = 8

# The days a period's issues read from before its first day, for the
# findings moved into the first period: a week, the schedule's default.
_MOVED_DAYS = 7


def _add_column(conn: sqlite3.Connection, table: str, column: str, declared: str) -> bool:
    """Add a column to a table made before it.

    Args:
        conn: The open connection.
        table: The table.
        column: The column.
        declared: Its type and default.

    Returns:
        Whether it was added (it wasn't there).
    """
    columns = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})")}
    if column in columns:
        return False
    conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {declared}")
    return True


def _move_to_periods(conn: sqlite3.Connection) -> None:
    """Once, on a store from before periods: the findings kept so far into a
    period starting today, and v10.23.0's first-cut tables dropped.

    Args:
        conn: The open connection.
    """
    if not _add_column(conn, "watch_items", "period", "TEXT"):
        return
    today = datetime.date.today()
    if conn.execute("SELECT 1 FROM watch_items LIMIT 1").fetchone():
        since = today - datetime.timedelta(days=_MOVED_DAYS - 1)
        conn.execute("INSERT OR IGNORE INTO watch_periods (start, since) VALUES (?, ?)",
                     (today.isoformat(), since.isoformat()))
        conn.execute("UPDATE watch_items SET period = ?", (today.isoformat(),))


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
        conn.execute(_PERIODS)
        conn.execute(_ISSUES)
        conn.execute("DROP TABLE IF EXISTS watch_briefings")
        conn.execute("DROP TABLE IF EXISTS watch_overview")
        _move_to_periods(conn)
        _add_column(conn, "watch_items", "hidden", "INTEGER NOT NULL DEFAULT 0")
        _add_column(conn, "watch_issues", "hidden", "INTEGER NOT NULL DEFAULT 0")
        yield conn


def _item(row: sqlite3.Row) -> dict:
    """A finding, as the inbox shows it.

    Args:
        row: Its row.

    Returns:
        ``{id, exploration_id, exploration_name, paper, ties, why, found_at,
        read, period}``.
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
        "period": row["period"],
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


def add_items(exploration_id: str, exploration_name: str, findings: list[dict],
              period: str | None = None) -> int:
    """Keep a check's findings; a paper already found there is skipped.

    Args:
        exploration_id: The exploration.
        exploration_name: Its name now, for the inbox.
        findings: Each ``{paper, ties, why}``; ``paper`` carries its ``id``.
        period: The period they were found in (``open_period``'s start).

    Returns:
        How many were new.
    """
    now = time.time()
    added = 0
    with _connect() as conn:
        for finding in findings:
            cursor = conn.execute(
                "INSERT OR IGNORE INTO watch_items (id, exploration_id, exploration_name, "
                "paper_id, paper, ties, why, found_at, period) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (uuid4().hex, exploration_id, exploration_name, finding["paper"]["id"],
                 json.dumps(finding["paper"]), json.dumps(finding["ties"]), finding.get("why"),
                 now, period),
            )
            added += cursor.rowcount
    return added


def items() -> list[dict]:
    """Every finding in the inbox (not dismissed, nor its message deleted),
    newest first.

    Returns:
        The findings (see :func:`_item`).
    """
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM watch_items WHERE dismissed = 0 AND hidden = 0 "
            "ORDER BY found_at DESC, rowid ASC"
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


def mark_unread(item_ids: list[str]) -> int:
    """Mark findings unread again (a message's Mark as unread).

    Args:
        item_ids: The findings.

    Returns:
        How many changed.
    """
    if not item_ids:
        return 0
    marks = ",".join("?" * len(item_ids))
    with _connect() as conn:
        return conn.execute(
            f"UPDATE watch_items SET read_at = NULL WHERE read_at IS NOT NULL "  # noqa: S608
            f"AND id IN ({marks})", item_ids).rowcount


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
                            "SELECT exploration_id FROM watch_pins UNION "
                            "SELECT exploration_id FROM watch_issues").fetchall()
    return {row["exploration_id"] for row in rows}


def forget(exploration_ids: set[str]) -> int:
    """Drop everything kept for explorations that are gone: their findings,
    dismissed ones too, their checks, pins and briefings.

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
        conn.execute(f"DELETE FROM watch_issues WHERE exploration_id IN ({marks})", ids)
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


def periods() -> list[dict]:
    """Every period kept, newest (the current one) first.

    Returns:
        ``[{start, since, glance, glance_written_at}]``.
    """
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM watch_periods ORDER BY start DESC").fetchall()
    return [dict(row) for row in rows]


def open_period(start: str, since: str, keep: int = KEEP_PERIODS) -> None:
    """Begin a period; past the newest ``keep``, an older one's issues go and
    its findings are dismissed (never found again), as Delete does.

    Args:
        start: Its first day.
        since: The first day the inbox titles it with.
        keep: How many periods to keep.
    """
    with _connect() as conn:
        conn.execute("INSERT OR IGNORE INTO watch_periods (start, since) VALUES (?, ?)",
                     (start, since))
        old = [row["start"] for row in conn.execute(
            "SELECT start FROM watch_periods ORDER BY start DESC LIMIT -1 OFFSET ?", (keep,))]
        for gone in old:
            conn.execute("UPDATE watch_items SET dismissed = 1, read_at = COALESCE(read_at, ?) "
                         "WHERE period = ?", (time.time(), gone))
            conn.execute("DELETE FROM watch_issues WHERE period = ?", (gone,))
            conn.execute("DELETE FROM watch_periods WHERE start = ?", (gone,))


def save_glance(period: str, summary: str, now: float | None = None) -> None:
    """Keep a period's At a glance, in place of its last.

    Args:
        period: The period's start.
        summary: The glance.
        now: When it was written (tests).
    """
    with _connect() as conn:
        conn.execute("UPDATE watch_periods SET glance = ?, glance_written_at = ? WHERE start = ?",
                     (summary, time.time() if now is None else now, period))


def save_issue(exploration_id: str, period: str, since: str, until: str, briefing: dict,
               now: float | None = None) -> None:
    """Keep an exploration's briefing for a period: in place of the period's
    last, keeping when it was first written, and unread again.

    Args:
        exploration_id: The exploration.
        period: The period's start.
        since: The window's first day.
        until: Its last.
        briefing: ``{summary, sources, themes, papers, news, ...}``.
        now: When it was written (tests).
    """
    at = time.time() if now is None else now
    with _connect() as conn:
        conn.execute(
            "INSERT INTO watch_issues (exploration_id, period, since, until, created_at, "
            "written_at, briefing) VALUES (?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT(exploration_id, period) DO UPDATE SET since = excluded.since, "
            "until = excluded.until, written_at = excluded.written_at, "
            "briefing = excluded.briefing",
            (exploration_id, period, since, until, at, at, json.dumps(briefing)))


def issues(period: str | None = None) -> list[dict]:
    """The issues kept, newest first; one period's alone when given.

    Args:
        period: The period's start, or None for every one.

    Returns:
        ``[{exploration_id, period, since, until, created_at, written_at,
        hidden, seen, **briefing}]``; ``seen`` False until ``mark_issues``,
        ``hidden`` True once its message is deleted (``delete_messages``).
    """
    query = "SELECT * FROM watch_issues"
    with _connect() as conn:
        rows = conn.execute(
            query + (" WHERE period = ?" if period else "") + " ORDER BY written_at DESC",
            (period,) if period else ()).fetchall()
    return [{"exploration_id": row["exploration_id"], "period": row["period"],
             "since": row["since"], "until": row["until"], "created_at": row["created_at"],
             "written_at": row["written_at"], "hidden": bool(row["hidden"]), "seen": False,
             **json.loads(row["briefing"])}
            for row in rows]


def mark_issues(refs: list[tuple[str, str]] | None, *, seen: bool = True) -> int:
    """Mark issues read, or unread again.

    Args:
        refs: ``(exploration_id, period)`` each; None for every one.
        seen: Read (True) or unread (False).

    Returns:
        How many changed.
    """
    flag = "true" if seen else "false"
    update = (f"UPDATE watch_issues SET briefing = json_set(briefing, '$.seen', json('{flag}')) "
              f"WHERE COALESCE(json_extract(briefing, '$.seen'), 0) = {0 if seen else 1}")
    with _connect() as conn:
        if refs is None:
            return conn.execute(update).rowcount
        return sum(conn.execute(update + " AND exploration_id = ? AND period = ?",
                                ref).rowcount for ref in refs)


def delete_messages(refs: list[tuple[str, str]], *, deleted: bool = True) -> int:
    """Delete messages from the inbox (a row's ⋯ or a selection's Delete, in
    place of Clear all), or bring them back (Undo).

    Soft, as mail's is (Patrick, 2026-12-26, after a test Delete dismissed
    every pick for good): each one's findings and issue are hidden, not
    dismissed, so Undo restores them; a paper is never found twice either
    way (``known_papers``), and only × dismisses one. New findings in the
    period bring the message back (``check_exploration``).

    Args:
        refs: ``(exploration_id, period)`` each.
        deleted: Delete (True) or bring back (False).

    Returns:
        How many findings changed.
    """
    flag = 1 if deleted else 0
    changed = 0
    with _connect() as conn:
        for exploration_id, period in refs:
            changed += conn.execute(
                "UPDATE watch_items SET hidden = ? WHERE hidden = ? AND dismissed = 0 "
                "AND exploration_id = ? AND period = ?",
                (flag, 1 - flag, exploration_id, period)).rowcount
            conn.execute("UPDATE watch_issues SET hidden = ? WHERE exploration_id = ? "
                         "AND period = ?", (flag, exploration_id, period))
    return changed
