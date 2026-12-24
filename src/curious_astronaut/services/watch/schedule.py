"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Nova keeps watch, stage 2 (v10.14.0): the schedule. Sentinel checks on its
own every ``every_days`` (Sentinel's knob: daily, weekly by default, every
two weeks, or 0 for only on Check now), and only while ``astronaut serve``
is up: a local app has no OS-level job (the ticket's settled "catch up once
at launch, then check on a timer while it runs").

**When a check is due** (:func:`due`): the schedule is on, no check is
running, and the latest check of any exploration is a period old or there
has never been one. A check that ends having checked nothing (nothing to
watch, or every exploration failing) records no time, so it would be due
again at once: a scheduled attempt therefore waits :data:`RETRY_SECONDS`
after the last, so a provider outage isn't asked again every tick.

**The loop** (:func:`run`, on the thread :func:`start` makes): a first look
:data:`LAUNCH_DELAY_SECONDS` after launch (the catch-up: a week away means
a check soon after the app comes back, its window reaching back to where
the last ended), then one every :data:`TICK_SECONDS`. Settings apply at the
next tick, since the knob is read every time.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import threading
import time

from ...agents import factory
from ...agents.orchestrators import sentinel
from ...storage import watch as store

log = logging.getLogger(__name__)

#: How long after launch the first look waits, so the server is up first.
LAUNCH_DELAY_SECONDS = 20

#: How often the loop asks whether a check is due: a database read, so
#: often enough that a due check starts within a minute (the inbox, told
#: the next check's time, asks then).
TICK_SECONDS = 60

#: The least time between two scheduled attempts (see the module's note).
RETRY_SECONDS = 60 * 60

_last_attempt: dict[str, float | None] = {"at": None}
_started = threading.Event()


def every_days() -> int:
    """The schedule's period, read afresh so Settings apply at once.

    Returns:
        Days between checks; 0 when the schedule is off.
    """
    return int(factory.agent_entry(sentinel.AGENT_ID).extras["every_days"])


def next_check() -> float | None:
    """When the schedule checks next.

    Returns:
        Epoch seconds (now or earlier when one is due already), or None with
        the schedule off.
    """
    period = every_days()
    if not period:
        return None
    last = store.last_checked()
    return time.time() if last is None else last + period * 86400


def due(now: float | None = None) -> bool:
    """Whether the schedule should start a check now.

    Args:
        now: The time to judge by (tests); now by default.

    Returns:
        True when the schedule is on, no check runs, a period has passed
        since the latest check (or there's none), and the last scheduled
        attempt is at least :data:`RETRY_SECONDS` old.
    """
    from . import running  # the package imports this module; late, not circular

    now = time.time() if now is None else now
    period = every_days()
    if not period or running():
        return False
    attempted = _last_attempt["at"]
    if attempted is not None and now - attempted < RETRY_SECONDS:
        return False
    last = store.last_checked()
    return last is None or now - last >= period * 86400


def tick(now: float | None = None) -> bool:
    """Start a check when one is due.

    Args:
        now: The time to judge by (tests); now by default.

    Returns:
        Whether a check started.
    """
    from . import start_check

    if not due(now):
        return False
    _last_attempt["at"] = time.time() if now is None else now
    started = start_check(scheduled=True)
    if started:
        log.info("watch: the scheduled check started (every %d day(s))", every_days())
    return started


def run() -> None:
    """The schedule's loop: a first look soon after launch, then every tick."""
    time.sleep(LAUNCH_DELAY_SECONDS)
    while True:
        try:
            tick()
        except Exception:
            log.warning("watch: the schedule's tick failed", exc_info=True)
        time.sleep(TICK_SECONDS)


def start() -> bool:
    """Start the schedule's thread, once per process (``astronaut serve``).

    Returns:
        False when it was started already.
    """
    if _started.is_set():
        return False
    _started.set()
    threading.Thread(target=run, name="watch-schedule", daemon=True).start()
    return True
