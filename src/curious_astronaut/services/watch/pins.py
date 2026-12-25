"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Pins (Nova keeps watch, stage 3, v10.19.0): the reader narrows Sentinel's
watch to the explorations and papers they pin.

**Decided with Patrick (2026-12-24):**

- **Only the pins.** With any pin set, Sentinel watches what's pinned and
  nothing else; with none, every exploration used in the last
  ``recent_days``, as before. A pinned exploration is watched however long
  ago it was used, with every paper in it (Patrick: "if you pin the
  exploration, everything underneath is auto-pinned"); the pins inside it
  go, being redundant, and its rows show a greyed 📌. Pinning papers in an
  exploration that isn't itself pinned narrows it to those.
- **Both ways:** pinning every paper in an exploration one by one pins the
  exploration; unpinning one paper under a pinned exploration unpins the
  exploration and leaves the rest pinned one by one; unpinning an
  exploration clears everything pinned in it. Clear all takes every pin.
- **Pinned from the rail**, in each exploration's and paper's ⋮ menu, a 📌
  by the name; and in the Sentinel modal's Watching tab, which lists what's
  watched.
- **Not sources, for now** (Patrick: "until we figure out how to integrate
  sources into Sentinel's workflow, let's put a pin in it"): a library
  source has no paper id, so it isn't watched or pinnable.

A pin whose paper has left its exploration is dropped when the watch next
reads it; an exploration's pins go with it when it's deleted
(``storage/watch.forget``).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import time
from typing import Any

from ...config import config
from ...storage import sessions
from ...storage import watch as store

log = logging.getLogger(__name__)

#: What can be pinned.
KINDS = ("exploration", "paper")


class PinError(ValueError):
    """What was asked to be pinned isn't there."""


def _threads(blob: dict) -> list[dict]:
    """A saved exploration's threads.

    Args:
        blob: The saved exploration's data.

    Returns:
        Its threads, those that are dicts.
    """
    exploration = blob.get("exploration")
    threads = exploration.get("threads") if isinstance(exploration, dict) else None
    return [thread for thread in threads if isinstance(thread, dict)] \
        if isinstance(threads, list) else []


def paper_threads(blob: dict) -> dict[str, dict]:
    """The papers opened in an exploration, by the thread they're in.

    Args:
        blob: The saved exploration (``{exploration: {threads}}``).

    Returns:
        ``{thread_id: {paper: {id, arxiv_id, title}, provider}}``: each paper
        thread's seed, on the thread's own provider.
    """
    found: dict[str, dict] = {}
    for thread in _threads(blob):
        data = thread.get("data")
        graph_ref = data.get("graph_ref") if isinstance(data, dict) else None
        seed = graph_ref.get("seed") if isinstance(graph_ref, dict) else None
        if not isinstance(seed, dict) or not isinstance(seed.get("id"), str) \
                or not isinstance(thread.get("id"), str):
            continue
        provider = data.get("provider") if isinstance(data, dict) else None
        if provider not in ("s2", "openalex"):
            provider = config.providers.default_provider
        found.setdefault(thread["id"], {
            "paper": {"id": seed["id"], "arxiv_id": seed.get("arxiv_id"),
                      "title": seed.get("title") or thread.get("title")},
            "provider": provider,
        })
    return found


def pin(exploration_id: str, kind: str, ref: str = "") -> dict[str, Any]:
    """Pin an exploration, or a paper in it.

    Pinning the last unpinned paper in an exploration pins the exploration.

    Args:
        exploration_id: The exploration.
        kind: ``exploration`` or ``paper``.
        ref: The paper's thread; empty for an exploration.

    Returns:
        The pin, ``{exploration_id, kind, ref, title}``: the exploration's
        when pinning the paper pinned it.

    Raises:
        PinError: The exploration, or the paper in it, isn't there.
    """
    if kind not in KINDS:
        raise PinError(f"can't pin a {kind!r}")
    saved = sessions.get_session(exploration_id)
    if not saved:
        raise PinError("that exploration is gone")
    blob = saved.get("data") or {}
    papers = paper_threads(blob)
    if kind == "exploration":
        ref, title = "", saved.get("name") or "Untitled exploration"
        store.unpin_within(exploration_id)
    else:
        entry = papers.get(ref)
        if not entry:
            raise PinError("that paper isn't in the exploration")
        title = entry["paper"]["title"] or "Untitled paper"
    store.pin(exploration_id, kind, ref, title)
    if kind == "paper" and set(papers) <= _pinned_papers(exploration_id):
        # Every paper in it pinned one by one: that's the exploration pinned
        # (Patrick, 2026-12-24), its rows greyed under it.
        return pin(exploration_id, "exploration")
    return {"exploration_id": exploration_id, "kind": kind, "ref": ref, "title": title}


def _pinned_papers(exploration_id: str) -> set[str]:
    """The papers pinned one by one in an exploration.

    Args:
        exploration_id: The exploration.

    Returns:
        Their threads.
    """
    return {each["ref"] for each in store.pins()
            if each["exploration_id"] == exploration_id and each["kind"] == "paper"}


def unpin(exploration_id: str, kind: str, ref: str = "") -> bool:
    """Take a pin away.

    Unpinning an exploration clears everything pinned in it; unpinning a
    paper its exploration's pin covers takes that pin away and pins every
    other paper in it one by one (Patrick, 2026-12-24).

    Args:
        exploration_id: The exploration.
        kind: Its kind.
        ref: Its ref.

    Returns:
        Whether there was one.
    """
    if kind == "exploration":
        store.unpin_within(exploration_id)
        return store.unpin(exploration_id, kind, ref)
    if store.unpin(exploration_id, "exploration", ""):
        saved = sessions.get_session(exploration_id)
        for thread_id, entry in paper_threads((saved or {}).get("data") or {}).items():
            if thread_id != ref:
                store.pin(exploration_id, "paper", thread_id,
                          entry["paper"]["title"] or "Untitled paper")
        return True
    return store.unpin(exploration_id, kind, ref)


def clear() -> int:
    """Take every pin away (Clear all): every recent exploration is watched again.

    Returns:
        How many went.
    """
    return store.unpin_all()


def watched() -> list[dict] | None:
    """What Sentinel watches when anything is pinned.

    Returns:
        ``[{id, name, papers}]``, as ``services.watch.watched`` gives it, or
        None with no pins (so every recent exploration is watched).
    """
    found = store.pins()
    if not found:
        return None
    grouped: dict[str, list[dict]] = {}
    for each in found:
        grouped.setdefault(each["exploration_id"], []).append(each)
    explorations = []
    for exploration_id, its_pins in grouped.items():
        saved = sessions.get_session(exploration_id)
        if not saved:
            continue
        papers = paper_threads(saved.get("data") or {})
        whole = any(each["kind"] == "exploration" for each in its_pins)
        entries: dict[str, dict] = {}
        for each in its_pins:
            if each["kind"] != "paper":
                continue
            if each["ref"] not in papers:
                # Its paper left the exploration.
                store.unpin(exploration_id, "paper", each["ref"])
            elif not whole:
                entry = papers[each["ref"]]
                entries.setdefault(entry["paper"]["id"], entry)
        if whole:
            for entry in papers.values():
                entries.setdefault(entry["paper"]["id"], entry)
        if entries:
            explorations.append({"id": exploration_id, "name": saved.get("name"),
                                 "papers": list(entries.values())})
    return explorations


def listing(recent_days: int, now: float | None = None) -> dict[str, Any]:
    """The Watching tab: the explorations used lately and any pinned, with
    their papers, each marked pinned and watched.

    Args:
        recent_days: Sentinel's ``recent_days``.
        now: Now (tests).

    Returns:
        ``{mode: "pins"|"recent", recent_days, explorations: [{id, name,
        pinned, watched, papers: [{ref, title, pinned, inherited,
        watched}]}]}``; ``inherited`` when the exploration is pinned (so the
        paper is too).
    """
    found = store.pins()
    pinned = {(each["exploration_id"], each["kind"], each["ref"]) for each in found}
    pinned_ids = {each["exploration_id"] for each in found}
    horizon = (now or time.time()) - recent_days * 86400
    explorations = []
    for row in sessions.list_sessions():
        if row["updated_at"] < horizon and row["id"] not in pinned_ids:
            continue
        saved = sessions.get_session(row["id"])
        whole = (row["id"], "exploration", "") in pinned
        papers = []
        seen: set[str] = set()
        for thread_id, entry in paper_threads((saved or {}).get("data") or {}).items():
            if entry["paper"]["id"] in seen:
                continue
            seen.add(entry["paper"]["id"])
            is_pinned = (row["id"], "paper", thread_id) in pinned
            papers.append({"ref": thread_id,
                           "title": entry["paper"]["title"] or "Untitled paper",
                           "pinned": is_pinned, "inherited": whole,
                           "watched": not found or whole or is_pinned})
        if not papers:
            continue
        explorations.append({
            "id": row["id"], "name": row["name"] or "Untitled exploration", "pinned": whole,
            "watched": any(paper["watched"] for paper in papers),
            "papers": papers,
        })
    return {"mode": "pins" if found else "recent", "recent_days": recent_days,
            "explorations": explorations}
