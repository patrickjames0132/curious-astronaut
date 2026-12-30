"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Nova keeps watch, stage 1 (v10.10.0): Frontier's engine run over each
watched exploration, the few new papers that matter picked by Sentinel, and
kept in an inbox.

**What's watched.** Every exploration saved in the last ``recent_days``
(Lookout's setting, default 30; a library source's space never is), and in
each, **the papers opened in it** (Patrick, 2026-12-22): every paper
thread's seed, on the thread's own provider. **With anything pinned**
(:mod:`.pins`, v10.19.0), only what's pinned instead.

**A check**, per exploration:

1. **The window** runs from where its last check ended (the day after) to
   today; a first check looks back one schedule period (``every_days``; a
   week with the schedule off), and no window reaches back past
   :data:`MAX_WINDOW_DAYS`.
2. **Candidates**: Frontier's :func:`~curious_astronaut.services.frontier.latest`
   for each paper, citers and (on S2) the papers its newest
   ``related_from`` citers are related to; merged by id, each with **ties**,
   the reader's papers it cites or was found near. The exploration's own
   papers, and papers already found for it, are left out.
3. **A free shortlist**: by how many of the reader's papers a candidate is
   tied to, then how alike its title reads to theirs (the local embedder,
   when the ``sources`` extra is installed), then citations and recency —
   the ticket's "relevance before volume": a famous paper's citers flood in
   weekly, so citing one isn't relevance.
4. **Sentinel picks** at most ``picks`` from the summarized shortlist, each
   with a line on why. With no model set up (keyless) or when its call
   fails, the shortlist's top ``picks`` are kept without a why, and the
   inbox shows their summaries instead.
5. **Kept**: the findings go in ``storage/watch``; the check is recorded.

**One check at a time**, on a background thread (:func:`start_check`): the
inbox polls :func:`status` for its progress. A paper whose provider call
fails is skipped and logged; the rest of the check goes on. A check with
nothing to watch says so (``nothing_to_watch``) rather than finishing
unseen.

**Stop** (:func:`stop_check`, Patrick, 2026-12-23): cooperative, since a
provider or model call under way can't be cut off. The check looks at the
stop flag before each paper's Frontier call, before the summaries and
before Sentinel's call, so it ends within one call. The exploration it was
on keeps nothing and records no check, so the next check covers its window
afresh; explorations already checked keep their findings.

**A deleted exploration's findings go with it** (:func:`_prune`, on every
read of the inbox and before a check): the store keeps findings by
exploration id, and one left behind opened nowhere (Patrick's browser test,
2026-12-23).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import datetime
import logging
import threading
import time
from typing import Any

from ...agents.orchestrators import sentinel
from ...config import config
from ...storage import sessions
from ...storage import watch as store
from .. import frontier
from ..graph import Provider
from ..sources import embeddings
from . import briefing, pins, schedule

log = logging.getLogger(__name__)

#: How far back a first check looks with the schedule off: a week. With it
#: on, a first check looks back one period (Patrick, 2026-12-23: the
#: look-back is the schedule's, not a setting of its own).
FIRST_WINDOW_DAYS = 7

#: The furthest back any check looks, however long since the last.
MAX_WINDOW_DAYS = 30

#: How many days before the last check's end a check looks again, for the
#: papers a provider indexes days after their date (v10.24.0, Patrick,
#: 2026-12-26: a check that looked only at days not checked yet missed
#: them). A paper is found once per exploration (``known_papers``), so
#: looking again never finds the same one twice.
LOOKBACK_DAYS = 2

_lock = threading.Lock()
_state: dict[str, Any] = {"running": False, "done": 0, "total": 0, "current": None,
                          "error": None, "nothing_to_watch": False, "stopping": False}
_stop = threading.Event()


class Stopped(Exception):
    """The check was asked to stop (:func:`stop_check`)."""


def _check_stop() -> None:
    """Raise when the check was asked to stop.

    Raises:
        Stopped: When :func:`stop_check` was called.
    """
    if _stop.is_set():
        raise Stopped


def _papers_of(blob: dict) -> list[dict]:
    """The papers opened in an exploration: each paper thread's seed.

    Args:
        blob: The saved exploration (``{exploration: {threads}}``).

    Returns:
        ``[{paper: {id, arxiv_id, title}, provider}]``, each paper once.
    """
    found: dict[str, dict] = {}
    for entry in pins.paper_threads(blob).values():
        found.setdefault(entry["paper"]["id"], entry)
    return list(found.values())


def _prune() -> dict[str, str]:
    """Drop the findings and checks of explorations that no longer exist.

    Returns:
        The explorations that do, ``{id: name}``.
    """
    live = {row["id"]: row["name"] for row in sessions.list_sessions()}
    gone = store.explorations() - live.keys()
    if gone:
        log.info("watch: forgot %d finding(s) of %d deleted exploration(s)",
                 store.forget(gone), len(gone))
    return live


def watched(now: float | None = None) -> list[dict]:
    """The explorations Sentinel watches, newest first.

    Args:
        now: The time to count back from (tests); now by default.

    With anything pinned, only what's pinned (:func:`.pins.watched`).

    Returns:
        ``[{id, name, papers}]``, ``papers`` as :func:`_papers_of`; an
        exploration with no paper opened in it is left out.
    """
    narrowed = pins.watched()
    if narrowed is not None:
        return narrowed
    horizon = (now or time.time()) - config.lookout.recent_days * 86400
    explorations = []
    for row in sessions.list_sessions():
        if row["updated_at"] < horizon:
            continue
        saved = sessions.get_session(row["id"])
        papers = _papers_of((saved or {}).get("data") or {})
        if papers:
            explorations.append({"id": row["id"], "name": row["name"], "papers": papers})
    return explorations


def window(exploration_id: str, today: datetime.date | None = None) -> tuple[str, str]:
    """The days a check of an exploration covers.

    Args:
        exploration_id: The exploration.
        today: The window's last day (tests); today by default.

    Returns:
        ``(since, until)``, ISO days, both included.
    """
    today = today or datetime.date.today()
    floor = today - datetime.timedelta(days=MAX_WINDOW_DAYS)
    last = store.last_check(exploration_id)
    if last:
        since = datetime.date.fromisoformat(last["until"]) + datetime.timedelta(days=1)
        # Checked already today: look at today again rather than at nothing;
        # and either way the days before again, for papers indexed late.
        since = min(since, today) - datetime.timedelta(days=LOOKBACK_DAYS)
    else:
        since = today - datetime.timedelta(days=config.lookout.every_days or FIRST_WINDOW_DAYS)
    return max(since, floor).isoformat(), today.isoformat()


def candidates(exploration: dict, since: str, until: str,
               related_from: int) -> list[dict[str, Any]]:
    """The new papers around an exploration's papers, merged, with their ties.

    Args:
        exploration: As :func:`watched` gives it.
        since: The window's first day.
        until: Its last day.
        related_from: Frontier's ``related_from`` for each paper.

    Returns:
        ``[{row, provider, ties}]``: the Frontier row, the provider that
        listed it, and the titles of the reader's papers it's tied to; the
        exploration's own papers and those found for it before left out.
    """
    own = {entry["paper"]["id"] for entry in exploration["papers"]}
    own_arxiv = {entry["paper"]["arxiv_id"] for entry in exploration["papers"]
                 if entry["paper"].get("arxiv_id")}
    known = store.known_papers(exploration["id"])
    merged: dict[str, dict[str, Any]] = {}
    for entry in exploration["papers"]:
        _check_stop()
        paper, provider = entry["paper"], entry["provider"]
        try:
            card = frontier.latest(paper, provider, since, until, related_from=related_from)
        except Exception:
            log.warning("watch: couldn't list what's new around %r", paper.get("title"),
                        exc_info=True)
            continue
        for row in card["papers"]:
            row_id = row.get("id")
            if (not row_id or row_id in own or row_id in known
                    or (row.get("arxiv_id") and row["arxiv_id"] in own_arxiv)):
                continue
            found = merged.setdefault(row_id, {"row": row, "provider": card["source"] or provider,
                                               "ties": []})
            title = paper.get("title") or "one of your papers"
            if title not in found["ties"]:
                found["ties"].append(title)
    return list(merged.values())


def _similarity(exploration: dict, found: list[dict[str, Any]]) -> list[float] | None:
    """How alike each candidate's title reads to the exploration's papers.

    Args:
        exploration: The exploration.
        found: The candidates.

    Returns:
        Each candidate's best cosine against the reader's papers' titles, or
        None when the local embedder isn't there.
    """
    titles = [entry["paper"].get("title") or "" for entry in exploration["papers"]]
    texts = [entry["row"].get("title") or "" for entry in found]
    if not found or not any(titles):
        return None
    try:
        vectors = embeddings.embed_texts(titles + texts)
    except Exception:
        log.warning("watch: the embedder failed; ranking without it", exc_info=True)
        return None
    if not vectors:
        return None
    reader, theirs = vectors[: len(titles)], vectors[len(titles):]
    return [max(sum(left * right for left, right in zip(vector, mine, strict=True))
                for mine in reader) for vector in theirs]


def shortlist(exploration: dict, found: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The candidates, best first, by the free signals.

    Args:
        exploration: The exploration.
        found: The candidates.

    Returns:
        At most ``sentinel.MAX_CANDIDATES``, best first.
    """
    alike = _similarity(exploration, found) or [0.0] * len(found)
    ranked = sorted(
        zip(found, alike, strict=True),
        key=lambda pair: (len(pair[0]["ties"]), pair[1],
                          pair[0]["row"].get("citation_count") or 0,
                          pair[0]["row"].get("pub_date") or ""),
        reverse=True,
    )
    return [entry for entry, _ in ranked[: sentinel.MAX_CANDIDATES]]


def _summarized(short: list[dict[str, Any]]) -> None:
    """Fill each shortlisted row's summary in place: a TL;DR, else the abstract.

    Args:
        short: The shortlist; each row gains ``tldr`` and ``abstract``.
    """
    by_provider: dict[Provider, list[dict[str, Any]]] = {}
    for entry in short:
        by_provider.setdefault(entry["provider"], []).append(entry)
    for provider, entries in by_provider.items():
        ids = [entry["row"]["detail_id"] for entry in entries if entry["row"].get("detail_id")]
        try:
            summaries = frontier.details(provider, ids, write=False) if ids else {}
        except Exception:
            log.warning("watch: couldn't fetch summaries", exc_info=True)
            summaries = {}
        for entry in entries:
            summary = summaries.get(entry["row"].get("detail_id") or "", {})
            entry["row"]["tldr"] = summary.get("tldr")
            entry["row"]["abstract"] = summary.get("abstract")


def _picked(exploration: dict, short: list[dict[str, Any]], picks: int) -> list[dict]:
    """The findings: Sentinel's picks, or the shortlist's top without it.

    Args:
        exploration: The exploration.
        short: The summarized shortlist.
        picks: The most to keep.

    Returns:
        ``[{paper, ties, why}]``, ``paper`` the row with the ``provider``
        that listed it, so the inbox opens it there.
    """
    for entry in short:
        entry["row"]["provider"] = entry["provider"]
    if sentinel.ready():
        target = sentinel.Target(
            name=exploration["name"],
            papers=[entry["paper"].get("title") or "untitled" for entry in exploration["papers"]])
        reads = [sentinel.Candidate(title=entry["row"].get("title") or "untitled",
                                    ties=entry["ties"], venue=entry["row"].get("venue"),
                                    pub_date=entry["row"].get("pub_date"),
                                    summary=entry["row"].get("tldr")
                                    or entry["row"].get("abstract"))
                 for entry in short]
        try:
            chosen = sentinel.pick(target, reads, picks)
            return [{"paper": short[choice.index]["row"], "ties": short[choice.index]["ties"],
                     "why": choice.why} for choice in chosen]
        except Exception:
            log.warning("watch: Sentinel's call failed for %r; keeping the free ranking",
                        exploration["name"], exc_info=True)
    return [{"paper": entry["row"], "ties": entry["ties"], "why": None}
            for entry in short[:picks]]


def check_exploration(exploration: dict, today: datetime.date | None = None) -> int:
    """Check one exploration and keep what matters, in the current period,
    and its issue for the period (:mod:`.briefing`) when there's anything.

    Args:
        exploration: As :func:`watched` gives it.
        today: The window's last day (tests).

    Returns:
        How many new findings were kept.
    """
    knobs = config.lookout
    period = current_period(today)
    since, until = window(exploration["id"], today)
    found = candidates(exploration, since, until, knobs.related_from)
    short = shortlist(exploration, found)
    _check_stop()
    _summarized(short)
    _check_stop()
    findings = _picked(exploration, short, knobs.picks)
    _check_stop()
    added = store.add_items(exploration["id"], exploration["name"], findings, period["start"])
    if added:
        # New picks bring a deleted message back, as new mail arrives.
        store.delete_messages([(exploration["id"], period["start"])], deleted=False)
    store.record_check(exploration["id"], since, until, added)
    _check_stop()
    if _brief(exploration, period, since, until, short, added):
        with _lock:
            _state["briefed"] = True
    log.info("watch: %s, %s to %s: %d candidate(s), %d kept", exploration["name"], since,
             until, len(found), added)
    return added


def period_days() -> int:
    """How long a period runs: the schedule's period, a week with it off.

    Returns:
        Days.
    """
    return config.lookout.every_days or FIRST_WINDOW_DAYS


def current_period(today: datetime.date | None = None) -> dict:
    """The period a check today belongs to (v10.23.0), begun when the last
    has run out: so Check now before the schedule's next check updates the
    period's issues rather than starting new ones (Patrick, 2026-12-26).

    Its days only title the inbox's section. What its issues read is what
    its checks returned, whatever the papers' dates (:func:`_returned`).

    Args:
        today: The check's day (tests); today by default.

    Returns:
        ``{start, since, ...}`` (``store.periods``'s), the current period.
    """
    today = today or datetime.date.today()
    days = period_days()
    kept = store.periods()
    if kept and today < datetime.date.fromisoformat(kept[0]["start"]) + datetime.timedelta(
            days=days):
        return kept[0]
    since = today - datetime.timedelta(days=days - 1)
    store.open_period(today.isoformat(), since.isoformat())
    return store.periods()[0]


def _returned(exploration_id: str, period: str, short: list[dict[str, Any]],
              last: dict | None) -> list[dict[str, Any]]:
    """What the period's checks returned for an exploration, for its briefing.

    Never asked for again by date: a briefing with a window of its own missed
    the papers a daily check kept from the days before (2026-12-29).

    Args:
        exploration_id: The exploration.
        period: The current period's start.
        short: This check's summarized shortlist.
        last: The period's issue so far, or None.

    Returns:
        ``[{row, provider, ties}]``, each paper once, at most
        ``sentinel.MAX_CANDIDATES``: the period's findings first, then this
        check's others, then those its earlier checks returned. One an earlier
        period's briefing already read is left out unless it's a finding:
        a check looks back over days checked before.
    """
    kept = [{"row": item["paper"], "provider": item["paper"].get("provider") or "s2",
             "ties": item["ties"]}
            for item in store.items()
            if item["exploration_id"] == exploration_id and item["period"] == period]
    read = {entry["row"]["id"] for issue in store.issues()
            if issue["exploration_id"] == exploration_id and issue["period"] != period
            for entry in issue.get("returned") or []}
    pool = {entry["row"]["id"]: entry for entry in kept}
    for entry in [*short, *((last or {}).get("returned") or [])]:
        if entry["row"]["id"] not in read:
            pool.setdefault(entry["row"]["id"], entry)
    return list(pool.values())[: sentinel.MAX_CANDIDATES]


def _brief(exploration: dict, period: dict, since: str, until: str,
           short: list[dict[str, Any]], added: int) -> bool:
    """Write the exploration's issue for the period after its check
    (:mod:`.briefing`): over what the period's checks returned
    (:func:`_returned`), the findings still in the inbox marked.

    A check that returned nothing the issue hasn't read keeps it as it is,
    unless it was kept in an older shape.

    Args:
        exploration: The exploration.
        period: The current period.
        since: The check's first day.
        until: Its last.
        short: Its summarized shortlist.
        added: How many findings it kept.

    Returns:
        Whether a briefing was written.
    """
    last = next((kept for kept in store.issues(period["start"])
                 if kept["exploration_id"] == exploration["id"]), None)
    returned = _returned(exploration["id"], period["start"], short, last)
    if last and last.get("shape") == briefing.SHAPE:
        had = {entry["row"]["id"] for entry in last["returned"]}
        if not added and all(entry["row"]["id"] in had for entry in returned):
            return False
    if last:
        since = min(since, last["since"])
    picked = [{"paper": item["paper"], "why": item["why"]} for item in store.items()
              if item["exploration_id"] == exploration["id"]
              and item["period"] == period["start"]]
    written = briefing.write(exploration, period["start"], since, until, returned, picked)
    if added and not written:
        log.warning("watch: %s kept %d paper(s) with no briefing written",
                    exploration["name"], added)
    return written


def _run(explorations: list[dict]) -> None:
    """The background check over every watched exploration.

    Args:
        explorations: The explorations to check.
    """
    try:
        for exploration in explorations:
            if _stop.is_set():
                break
            with _lock:
                _state["current"] = exploration["name"]
            try:
                check_exploration(exploration)
            except Stopped:
                log.info("watch: stopped during %r; it keeps nothing", exploration["name"])
                break
            except Exception:
                log.exception("watch: the check of %r failed", exploration["name"])
                with _lock:
                    _state["error"] = f"The check of “{exploration['name']}” didn’t work out."
            with _lock:
                _state["done"] += 1
        with _lock:
            briefed = bool(_state.pop("briefed", False)) and not _stop.is_set()
        if briefed:
            briefing.write_overview(_prune(), current_period()["start"])
    except Exception:
        log.exception("watch: the period's At a glance failed")
    finally:
        with _lock:
            _state["running"] = False
            _state["current"] = None
            _state["stopping"] = False


def start_check(*, wait: bool = False, scheduled: bool = False) -> bool:
    """Check every watched exploration, on a background thread.

    Args:
        wait: Run on this thread instead and return when done (tests).
        scheduled: The schedule started it, not Check now (only the log
            differs: nothing to watch is said quietly, every tick).

    Returns:
        False when a check is already running (nothing new starts).
    """
    with _lock:
        if _state["running"]:
            return False
        _state.update(running=True, done=0, total=0, current=None, error=None,
                      nothing_to_watch=False, stopping=False)
        _stop.clear()
    try:
        _prune()
        explorations = watched()
    except Exception:
        with _lock:
            _state.update(running=False, error="The watched explorations couldn’t be read.")
        raise
    with _lock:
        _state["total"] = len(explorations)
        _state["nothing_to_watch"] = not explorations
    if not explorations:
        (log.debug if scheduled else log.info)("watch: nothing to watch (no exploration saved in the last %d days "
                 "has a paper opened in it)", config.lookout.recent_days)
    if wait:
        _run(explorations)
    else:
        threading.Thread(target=_run, args=(explorations,), name="watch-check",
                         daemon=True).start()
    return True


def running() -> bool:
    """Whether a check is running.

    Returns:
        True while one runs (Check now's or the schedule's).
    """
    with _lock:
        return bool(_state["running"])


def stop_check() -> bool:
    """Ask the running check to stop; it ends within one provider or model call.

    Returns:
        False when no check is running.
    """
    with _lock:
        if not _state["running"]:
            return False
        _state["stopping"] = True
        _stop.set()
    return True


def status() -> dict[str, Any]:
    """The inbox: the findings, and the check's progress.

    Returns:
        ``{items, unread, checking: {running, done, total, current, error,
        nothing_to_watch, stopping}, last_checked, sentinel_ready, recent_days,
        every_days, sound, next_check, pins, periods, briefings}``. Since v10.23.0
        the inbox is dated issues: ``periods`` each period kept, newest
        first, ``{start, since, until, glance}`` (``until`` the day before
        the next began, None for the current one; ``glance`` its At a glance
        ``{summary, written_at}`` or None); ``briefings`` every live
        exploration's issue in each, under its name now; each finding
        carries its ``period`` (the current one's, kept before periods);
        ``unread`` counts the unread findings and the unopened issues;
        ``pins`` every pin's
        ``{exploration_id, kind, ref}`` (the rail's 📌); ``next_check`` is when the schedule
        checks next (epoch seconds; now or earlier when one is due), None
        with the schedule off.
    """
    live = _prune()
    kept_periods = store.periods()
    current = kept_periods[0]["start"] if kept_periods else datetime.date.today().isoformat()
    found = store.items()
    # Each under its exploration's name now, not when it was found (renamed).
    for item in found:
        item["exploration_name"] = live.get(item["exploration_id"], item["exploration_name"])
        item["period"] = item["period"] or current
    with _lock:
        checking = dict(_state)
    # What each read is for the next check, not the inbox, which has its papers.
    briefings = [{**{key: value for key, value in kept.items() if key != "returned"},
                  "exploration_name": live[kept["exploration_id"]]}
                 for kept in store.issues()
                 if kept["exploration_id"] in live and not kept["hidden"]]
    periods = []
    for place, period in enumerate(kept_periods):
        later = kept_periods[place - 1]["start"] if place else None
        periods.append({
            "start": period["start"], "since": period["since"],
            "until": (datetime.date.fromisoformat(later) - datetime.timedelta(days=1)).isoformat()
            if later else None,
            "glance": {"summary": period["glance"], "written_at": period["glance_written_at"]}
            if period["glance"] else None})
    return {
        "items": found,
        # A new briefing is unread until it's opened, as a finding is (v10.23.0).
        "unread": (sum(1 for item in found if not item["read"])
                   + sum(1 for kept in briefings if not kept["seen"])),
        "checking": checking,
        "last_checked": store.last_checked(),
        "sentinel_ready": sentinel.ready(),
        "recent_days": config.lookout.recent_days,
        "every_days": config.lookout.every_days,
        # Whether new papers chime in the page (v10.26.0, Settings → Lookout).
        "sound": config.lookout.sound,
        "next_check": schedule.next_check(),
        "pins": [{key: each[key] for key in ("exploration_id", "kind", "ref")}
                 for each in store.pins()],
        "periods": periods,
        "briefings": briefings,
    }


def watching() -> dict[str, Any]:
    """The Watching tab: what Sentinel watches, and what could be pinned.

    Returns:
        :func:`.pins.listing`'s.
    """
    _prune()
    return pins.listing(config.lookout.recent_days)
