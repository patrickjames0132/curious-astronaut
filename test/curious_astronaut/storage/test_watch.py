"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The watch store (storage/watch): findings kept once per paper and
exploration, read and dismissed, and each exploration's last check.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from curious_astronaut.storage import watch


def finding(paper_id: str, why: str | None = "Matters.") -> dict:
    """A finding for ``add_items``."""
    return {"paper": {"id": paper_id, "title": f"Paper {paper_id}"}, "ties": ["Seed"], "why": why}


def test_a_paper_is_found_once_per_exploration():
    assert watch.add_items("exp", "Quantum", [finding("A"), finding("B", None)]) == 2
    assert watch.add_items("exp", "Quantum", [finding("A"), finding("C")]) == 1
    assert watch.add_items("other", "RL", [finding("A")]) == 1
    assert watch.known_papers("exp") == {"A", "B", "C"}
    items = watch.items()
    assert len(items) == 4 and not any(item["read"] for item in items)
    first = next(item for item in items if item["paper"]["id"] == "B")
    assert first["why"] is None and first["ties"] == ["Seed"]
    assert first["exploration_name"] == "Quantum"


def test_read_and_dismissed_findings():
    watch.add_items("exp", "Quantum", [finding("A"), finding("B"), finding("C")])
    by_paper = {item["paper"]["id"]: item["id"] for item in watch.items()}
    assert watch.mark_read([by_paper["A"]]) == 1
    assert watch.mark_read([by_paper["A"]]) == 0
    assert watch.dismiss(by_paper["B"]) and not watch.dismiss("nope")
    shown = {item["paper"]["id"]: item["read"] for item in watch.items()}
    assert shown == {"A": True, "C": False}
    # A dismissed paper is still known, so it's never found again.
    assert "B" in watch.known_papers("exp")
    assert watch.add_items("exp", "Quantum", [finding("B")]) == 0
    assert watch.mark_read() == 1
    assert all(item["read"] for item in watch.items())


def test_each_exploration_remembers_its_last_check():
    assert watch.last_check("exp") is None and watch.last_checked() is None
    watch.record_check("exp", "2026-12-15", "2026-12-22", 3)
    watch.record_check("exp", "2026-12-23", "2026-12-29", 1)
    assert watch.last_check("exp")["until"] == "2026-12-29"
    assert watch.last_check("exp")["found"] == 1
    assert watch.last_checked() is not None


def test_forgetting_an_exploration_drops_its_findings_and_checks():
    watch.add_items("exp", "Quantum", [finding("A"), finding("B")])
    watch.add_items("other", "RL", [finding("C")])
    watch.dismiss(watch.items()[-1]["id"])
    watch.record_check("exp", "2026-12-15", "2026-12-22", 2)
    assert watch.explorations() == {"exp", "other"}
    assert watch.forget({"exp"}) == 2
    assert watch.explorations() == {"other"} and watch.last_check("exp") is None
    assert [item["exploration_id"] for item in watch.items()] == ["other"]
    assert watch.forget(set()) == 0


def test_a_store_from_before_periods_moves_its_findings_into_one():
    """v10.23.0's clean switch: the findings kept so far go into a period
    starting today; the first cut's one-briefing tables are dropped."""
    import datetime
    import sqlite3

    from curious_astronaut.config import config

    config.storage.ensure_dirs()
    with sqlite3.connect(config.storage.watch_db) as conn:
        conn.execute(
            "CREATE TABLE watch_items (id TEXT PRIMARY KEY, exploration_id TEXT NOT NULL, "
            "exploration_name TEXT NOT NULL, paper_id TEXT NOT NULL, paper TEXT NOT NULL, "
            "ties TEXT NOT NULL, why TEXT, found_at REAL NOT NULL, read_at REAL, "
            "dismissed INTEGER NOT NULL DEFAULT 0, UNIQUE (exploration_id, paper_id))")
        conn.execute("INSERT INTO watch_items VALUES ('i', 'exp', 'Q', 'A', '{\"id\": \"A\"}', "
                     "'[]', NULL, 1, NULL, 0)")
        conn.execute("CREATE TABLE watch_briefings (exploration_id TEXT PRIMARY KEY)")
        conn.execute("CREATE TABLE watch_overview (id INTEGER PRIMARY KEY)")
    today = datetime.date.today()
    [item] = watch.items()
    assert item["period"] == today.isoformat()
    [period] = watch.periods()
    assert period["start"] == today.isoformat()
    assert period["since"] == (today - datetime.timedelta(days=6)).isoformat()
    with sqlite3.connect(config.storage.watch_db) as conn:
        tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master")}
    assert "watch_briefings" not in tables and "watch_overview" not in tables
