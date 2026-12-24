"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Nova keeps watch's schedule (services/watch/schedule): when a check is
due, the retry wait after an attempt, the next check the inbox shows, a
first window of one period, and one thread per process. The check itself
is stubbed; no thread runs.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import datetime
import time

import pytest

from curious_astronaut.services import watch
from curious_astronaut.services.watch import schedule
from curious_astronaut.storage import watch as store

DAY = 86400


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    """No attempt remembered from another test; weekly unless a test says otherwise."""
    monkeypatch.setitem(schedule._last_attempt, "at", None)
    monkeypatch.setattr(schedule, "every_days", lambda: 7)


@pytest.fixture
def started(monkeypatch):
    """Stub the check: record each start."""
    calls: list[bool] = []

    def start_check(*, wait=False, scheduled=False):
        calls.append(scheduled)
        return True

    monkeypatch.setattr(watch, "start_check", start_check)
    return calls


def checked_at(when: float) -> None:
    """Record a check that ran at ``when``."""
    store.record_check("exp", "2026-12-01", "2026-12-07", 0)
    with store._connect() as conn:
        conn.execute("UPDATE watch_checks SET checked_at = ?", (when,))


def test_never_checked_is_due_at_once(started):
    assert schedule.due()
    assert schedule.tick() and started == [True]


def test_due_once_a_period_has_passed():
    now = time.time()
    checked_at(now - 6 * DAY)
    assert not schedule.due(now)
    assert schedule.due(now + DAY)


def test_off_is_never_due_and_has_no_next_check(monkeypatch):
    monkeypatch.setattr(schedule, "every_days", lambda: 0)
    assert not schedule.due() and schedule.next_check() is None


def test_not_while_a_check_runs(monkeypatch):
    monkeypatch.setitem(watch._state, "running", True)
    assert not schedule.due()


def test_an_attempt_waits_an_hour_before_the_next(started):
    now = time.time()
    # Nothing to watch records no check, so it stays due; the wait holds it.
    assert schedule.tick(now)
    assert not schedule.tick(now + 30 * 60)
    assert schedule.tick(now + schedule.RETRY_SECONDS)
    assert started == [True, True]


def test_the_next_check_is_a_period_after_the_last(monkeypatch):
    now = time.time()
    checked_at(now - 2 * DAY)
    assert schedule.next_check() == pytest.approx(now + 5 * DAY)
    monkeypatch.setattr(schedule, "every_days", lambda: 1)
    assert schedule.next_check() == pytest.approx(now - DAY)


def test_a_first_window_looks_back_one_period(monkeypatch):
    today = datetime.date(2026, 12, 24)
    entry = watch.factory.agent_entry(watch.sentinel.AGENT_ID)
    for days, since in ((14, "2026-12-10"), (1, "2026-12-23"), (0, "2026-12-17")):
        monkeypatch.setitem(entry.extras, "every_days", days)
        assert watch.window("new", today) == (since, "2026-12-24")


def test_the_inbox_says_when_the_next_check_is():
    status = watch.status()
    assert status["every_days"] == 7 and status["next_check"] is not None


def test_one_thread_per_process(monkeypatch):
    threads = []
    monkeypatch.setattr(schedule, "_started", type(schedule._started)())
    monkeypatch.setattr(schedule.threading, "Thread",
                        lambda **kwargs: threads.append(kwargs) or type(
                            "Idle", (), {"start": lambda self: None})())
    assert schedule.start() and not schedule.start()
    assert [thread["name"] for thread in threads] == ["watch-schedule"]
