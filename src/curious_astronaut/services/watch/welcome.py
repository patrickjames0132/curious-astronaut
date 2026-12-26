"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Welcome back (Nova keeps watch, stage 3's first part, v10.16.0): opening
the app after :data:`AWAY_DAYS` or more away, a recap on the home page of
where the reader left off and what happened meanwhile, with one step to
start with, each something the app can take them to.

**Decided with Patrick (2026-12-24):** three days away; a centred modal;
the step worked out from the saved state with no model, and Nova (Sentinel's
model) writing the recap when one is set up. First built as a welcome on
reopening one exploration; Patrick moved it to the app: "it doesn't make
sense that Welcome back would take you to the very exploration you are on".
So the time away is since the app was last open (:func:`seen`, on every page
load and every return to the tab), and it covers the explorations used
last.

**What it reads**, all local (the ticket: "needs only local state"):

- **The explorations used last**: the :data:`RECENT` most recently updated.
  For each, what the reader did there (the papers open, the chats and the
  questions last asked, a course's progress, the Skylab files edited last;
  Patrick: "it should summarize much more"), where they stopped, from the saved exploration: the thread on
  screen and its card; a lesson left open in a course (the knowledge map's
  ``openId``); a question in a chat with no answer after it; and a notebook
  in the exploration's Skylab folders whose saved outputs end in an error.
  And what Sentinel found for it since the reader was last here, unread.
- **Elsewhere**: any other exploration with new findings, one line each.
- **The step to start with**: by a fixed order (an unanswered question, a
  failed notebook, the new papers, an open lesson, then back to what was on
  screen; the most recent exploration's first), or Nova's choice among
  them, with its recap across them all and a summary of each exploration.

The first time on record (before this shipped) says nothing.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import logging
import time
from pathlib import Path
from typing import Any

from ...agents.orchestrators import briefer, sentinel
from ...storage import sessions
from ...storage import watch as store
from ..skylab import workspace

log = logging.getLogger(__name__)

#: Days away before a return is welcomed (Patrick, 2026-12-24).
AWAY_DAYS = 3

#: The explorations used last that the recap covers (Patrick, 2026-12-24).
RECENT = 3

#: The most steps offered to Nova.
MAX_STEPS = 8

#: The most papers, chats, questions and Skylab files named per exploration.
MAX_NAMED = 3

#: The most characters of a seed paper's TL;DR given to Nova.
ABOUT_CHARS = 400

#: The most notebooks read for a failed run, newest first.
MAX_NOTEBOOKS = 40

#: The largest notebook read (bytes): outputs can be big.
MAX_NOTEBOOK_BYTES = 5_000_000

#: The most characters of a quoted question.
QUESTION_CHARS = 140

#: How each card is named.
TOOL_WORDS = {
    "cards": "its cards",
    "graph": "the Citation Graph",
    "knowledge": "the Knowledge Graph",
    "reader": "the Reader",
    "reviews": "Criticisms",
    "frontier": "Frontier",
}


def _quoted(text: str, limit: int = QUESTION_CHARS) -> str:
    """Text on one line, trimmed for quoting.

    Args:
        text: The text.
        limit: The most characters.

    Returns:
        The line.
    """
    line = " ".join(text.split())
    return line if len(line) <= limit else line[: limit - 1].rstrip() + "…"


def _threads(data: dict) -> tuple[list[dict], str | None]:
    """An exploration's threads, the one on screen first.

    Args:
        data: The saved exploration's blob.

    Returns:
        ``(threads, active_id)``.
    """
    exploration = data.get("exploration")
    if not isinstance(exploration, dict):
        return [], None
    threads = [thread for thread in exploration.get("threads") or []
               if isinstance(thread, dict) and isinstance(thread.get("id"), str)]
    active = exploration.get("activeThreadId")
    threads.sort(key=lambda thread: thread["id"] != active)
    return threads, active if isinstance(active, str) else None


def _on_screen(exploration_id: str, thread: dict) -> dict[str, Any]:
    """Where the reader was: the thread on screen, and its card.

    Args:
        exploration_id: The exploration.
        thread: The active thread.

    Returns:
        A place: ``{kind, text, action}``.
    """
    title = thread.get("title") or "Untitled"
    if thread.get("identity") is None:
        return {"kind": "reading", "text": f"You were in the chat “{title}”.",
                "step": f"the chat “{title}”",
                "action": {"kind": "thread", "exploration_id": exploration_id,
                           "thread_id": thread["id"]}}
    saved_tool = thread.get("tool")
    tool = saved_tool if isinstance(saved_tool, str) and saved_tool in TOOL_WORDS else "cards"
    where = "" if tool == "cards" else f", in {TOOL_WORDS[tool]}"
    return {"kind": "reading", "text": f"You were exploring “{title}”{where}.",
            "step": f"“{title}”{where}",
            "action": {"kind": "thread", "exploration_id": exploration_id,
                       "thread_id": thread["id"], "tool": tool}}


def _open_lesson(exploration_id: str, threads: list[dict]) -> dict[str, Any] | None:
    """A lesson left open in one of the exploration's courses.

    Args:
        exploration_id: The exploration.
        threads: The threads, the one on screen first.

    Returns:
        A place, or None.
    """
    for thread in threads:
        course = thread.get("knowledge")
        if not isinstance(course, dict):
            continue
        node = (course.get("nodes") or {}).get(course.get("openId") or "")
        if isinstance(node, dict) and node.get("title"):
            return {"kind": "lesson",
                    "text": f"The lesson on “{node['title']}” was open, in "
                            f"“{thread.get('title') or 'Untitled'}”.",
                    "step": f"the lesson on “{node['title']}”",
                    "action": {"kind": "thread", "exploration_id": exploration_id,
                               "thread_id": thread["id"], "tool": "knowledge"}}
    return None


def _unanswered(exploration_id: str, threads: list[dict]) -> dict[str, Any] | None:
    """A question asked in a chat that nothing answered.

    Args:
        exploration_id: The exploration.
        threads: The threads, the one on screen first.

    Returns:
        A place, or None.
    """
    for thread in threads:
        data = thread.get("data")
        chat = data.get("chat") if isinstance(data, dict) else None
        if not isinstance(chat, list) or not chat:
            continue
        last = chat[-1]
        if (isinstance(last, dict) and last.get("role") == "user"
                and isinstance(last.get("text"), str) and last["text"].strip()):
            question = _quoted(last["text"])
            return {"kind": "question",
                    "text": f"Your question “{question}” got no answer.",
                    "step": f"your question “{question}”",
                    "action": {"kind": "thread", "exploration_id": exploration_id,
                               "thread_id": thread["id"]}}
    return None


def _failed(path: Path) -> bool:
    """Whether a notebook's saved outputs include an error.

    Args:
        path: The ``.ipynb``.

    Returns:
        True when a code cell's outputs hold an ``error``.
    """
    try:
        if path.stat().st_size > MAX_NOTEBOOK_BYTES:
            return False
        notebook = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    cells = notebook.get("cells") if isinstance(notebook, dict) else None
    for cell in cells if isinstance(cells, list) else []:
        outputs = cell.get("outputs") if isinstance(cell, dict) else None
        for output in outputs if isinstance(outputs, list) else []:
            if isinstance(output, dict) and output.get("output_type") == "error":
                return True
    return False


def _failed_notebook(exploration_id: str) -> dict[str, Any] | None:
    """The newest notebook in the exploration's folders whose last run failed.

    Args:
        exploration_id: The exploration.

    Returns:
        A place, or None (none failed, or Skylab isn't set up).
    """
    try:
        folders = workspace.folders_of(exploration_id)
        notebooks = {path for folder in folders for path in folder.rglob("*.ipynb")
                     if not any(part.startswith(".") for part in path.parts)}
    except Exception:
        log.warning("welcome: couldn't list the exploration's notebooks", exc_info=True)
        return None
    newest = sorted(notebooks, key=lambda path: path.stat().st_mtime, reverse=True)
    for path in newest[:MAX_NOTEBOOKS]:
        if _failed(path):
            return {"kind": "notebook",
                    "text": f"The last run of “{path.name}” ended in an error.",
                    "step": f"the failing cell in “{path.name}”",
                    "action": {"kind": "notebook",
                               "path": workspace.relative_to_root(path)}}
    return None


def _new_papers(exploration_id: str, since: float) -> dict[str, Any]:
    """What Sentinel found for the exploration since the reader was last here.

    Args:
        exploration_id: The exploration.
        since: When the app was last open (epoch seconds).

    Returns:
        ``{count, titles}``: unread findings since then, at most three titles.
    """
    found = [item for item in store.items() if item["exploration_id"] == exploration_id
             and item["found_at"] > since and not item["read"]]
    return {"count": len(found),
            "titles": [item["paper"].get("title") or "Untitled paper" for item in found[:3]]}


def _named(titles: list[str]) -> str:
    """Titles quoted and joined, the rest counted.

    Args:
        titles: The titles.

    Returns:
        ``“A”, “B” and 2 more``.
    """
    shown = [f"“{title}”" for title in titles[:MAX_NAMED]]
    rest = len(titles) - len(shown)
    joined = ", ".join(shown)
    return f"{joined} and {rest} more" if rest else joined


def _skylab_files(exploration_id: str) -> list[str]:
    """The notes and notebooks in the exploration's Skylab folders, newest first.

    Args:
        exploration_id: The exploration.

    Returns:
        Their names, at most :data:`MAX_NAMED` plus one (so "and more" can show).
    """
    try:
        files = [path for folder in workspace.folders_of(exploration_id)
                 for path in folder.rglob("*")
                 if path.suffix in (".md", ".ipynb") and path.is_file()
                 and not any(part.startswith(".") for part in path.parts)]
        files.sort(key=lambda path: path.stat().st_mtime, reverse=True)
    except Exception:
        log.warning("welcome: couldn't list the exploration's Skylab files", exc_info=True)
        return []
    return [path.name for path in files[:MAX_NAMED + 1]]


def _activity(exploration_id: str, data: dict) -> dict[str, Any]:
    """What the reader did in one exploration, from its saved state.

    Args:
        exploration_id: The exploration.
        data: Its saved blob.

    Returns:
        ``{facts, about}``: plain lines for the page (papers opened, chats,
        questions asked, the course's progress, Skylab files), and the seed
        paper's TL;DR for Nova.
    """
    threads, _ = _threads(data)
    papers = [thread.get("title") or "Untitled" for thread in threads
              if thread.get("identity") is not None]
    chats = [thread.get("title") or "Untitled" for thread in threads
             if thread.get("identity") is None]
    asked = []
    for thread in threads:
        chat = (thread.get("data") or {}).get("chat") if isinstance(thread.get("data"), dict) \
            else None
        for message in reversed(chat if isinstance(chat, list) else []):
            if (isinstance(message, dict) and message.get("role") == "user"
                    and isinstance(message.get("text"), str) and message["text"].strip()):
                asked.append(_quoted(message["text"], 100))
                break
    facts = []
    # One paper is the seed, which "You were exploring" already names.
    if len(papers) > 1:
        facts.append(f"{len(papers)} {'paper' if len(papers) == 1 else 'papers'} open: "
                     f"{_named(papers)}.")
    if chats:
        facts.append(f"{'Chat' if len(chats) == 1 else 'Chats'}: {_named(chats)}.")
    if asked:
        facts.append(f"You last asked {_named(asked)}.")
    for thread in threads:
        course = thread.get("knowledge")
        if not isinstance(course, dict):
            continue
        nodes = course.get("nodes")
        if not isinstance(nodes, dict) or not nodes:
            continue
        visited = sum(1 for node in nodes.values() if isinstance(node, dict) and node.get("visited"))
        known = len(course.get("known") or [])
        line = (f"Course on “{thread.get('title') or 'Untitled'}”: {visited} of {len(nodes)} "
                f"lessons opened")
        facts.append(line + (f", {known} marked known." if known else "."))
    files = _skylab_files(exploration_id)
    if files:
        facts.append(f"In Skylab, edited last: {_named(files)}.")
    seed = next((thread for thread in threads if isinstance(thread.get("paper"), dict)), None)
    tldr = seed["paper"].get("tldr") if seed else None
    if isinstance(tldr, dict):
        tldr = tldr.get("text")
    about = _quoted(tldr, ABOUT_CHARS) if isinstance(tldr, str) and tldr.strip() else ""
    return {"facts": facts, "about": about}


def _places(exploration_id: str, data: dict) -> list[dict[str, Any]]:
    """Where the reader stopped in one exploration.

    Args:
        exploration_id: The exploration.
        data: Its saved blob.

    Returns:
        The places, ``{kind, text, step, action}``.
    """
    threads, _ = _threads(data)
    return [place for place in (
        _on_screen(exploration_id, threads[0]) if threads else None,
        _open_lesson(exploration_id, threads),
        _unanswered(exploration_id, threads),
        _failed_notebook(exploration_id),
    ) if place]


def _rule_order(recent: list[dict[str, Any]], new_count: int) -> list[dict[str, Any]]:
    """The steps to start with, best first by the fixed order.

    Args:
        recent: The explorations used last, most recent first, each with its
            places.
        new_count: Every new finding, across the explorations.

    Returns:
        ``[{text, action}]``, at most :data:`MAX_STEPS`.
    """
    def of_kinds(kinds: tuple[str, ...]) -> list[dict[str, Any]]:
        return [{"text": place["step"] if exploration["name"] in place["step"]
                 else f"{place['step']}, in “{exploration['name']}”",
                 "action": place["action"]}
                for exploration in recent for place in exploration["places"]
                if place["kind"] in kinds]

    steps = of_kinds(("question",)) + of_kinds(("notebook",))
    if new_count:
        paper_word = "paper" if new_count == 1 else "papers"
        steps.append({"text": f"the {new_count} new {paper_word} Sentinel found",
                      "action": {"kind": "inbox"}})
    steps += of_kinds(("lesson",)) + of_kinds(("reading",))
    return steps[:MAX_STEPS]


def _recap(away_days: int, recent: list[dict[str, Any]],
           steps: list[dict[str, Any]], now: float) -> tuple[str | None, dict[str, Any] | None]:
    """Nova's recap, each exploration's summary, and the step it starts with;
    else the fixed order's step.

    Each exploration in ``recent`` gains its ``summary`` (Nova's, or None).

    Args:
        away_days: Days away.
        recent: The explorations used last, with places, activity and what's new.
        steps: The steps, by the fixed order.
        now: Now.

    Returns:
        ``(recap, next)``: the recap (None without a model, or when it
        failed), and ``{text, action, by}`` (None with no steps).
    """
    for exploration in recent:
        exploration["summary"] = None
    if not steps:
        return None, None
    if sentinel.ready():
        back = briefer.welcome.Return(away_days=away_days, places=[
            briefer.welcome.Place(
                exploration=exploration["name"],
                last_used_days=int((now - exploration["last_used"]) // 86400),
                about=exploration["about"],
                did=exploration["facts"],
                stopped=[place["text"] for place in exploration["places"]],
                new=exploration["new"]["titles"]
                + ([f"and {exploration['new']['count'] - len(exploration['new']['titles'])} more"]
                   if exploration["new"]["count"] > len(exploration["new"]["titles"]) else []))
            for exploration in recent])
        try:
            choice = briefer.welcome.choose(
                back, [briefer.welcome.Step(text=step["text"]) for step in steps],
                sentinel.AGENT_ID)
            if choice:
                for index, summary in choice.summaries.items():
                    recent[index]["summary"] = summary
                step = steps[choice.index]
                return choice.line, {"text": step["text"] + ".", "action": step["action"],
                                     "by": "nova"}
        except Exception:
            log.warning("welcome: Nova's recap failed; the fixed order's step stands",
                        exc_info=True)
    return None, {"text": steps[0]["text"] + ".", "action": steps[0]["action"], "by": "rules"}


def build(since: float, now: float | None = None) -> dict[str, Any] | None:
    """Welcome back to the app, last open at ``since``.

    Args:
        since: When the app was last open (epoch seconds).
        now: Now (tests).

    Returns:
        ``{away_days, recap, next: {text, action, by}, explorations:
        [{exploration_id, name, last_used, summary, facts, new: {count,
        titles}, stopped: [{kind, text, action}]}], elsewhere:
        [{exploration_id, name, count}]}``, or None
        when the app was open less than :data:`AWAY_DAYS` ago or there's
        nothing to say.
    """
    now = time.time() if now is None else now
    away_days = int((now - since) // 86400)
    if away_days < AWAY_DAYS:
        return None
    rows = sessions.list_sessions()
    recent = []
    for row in rows[:RECENT]:
        saved = sessions.get_session(row["id"])
        if not saved:
            continue
        data = saved.get("data") or {}
        exploration = {"exploration_id": row["id"],
                       "name": saved.get("name") or "Untitled exploration",
                       "last_used": row["updated_at"],
                       "places": _places(row["id"], data),
                       "new": _new_papers(row["id"], since),
                       **_activity(row["id"], data)}
        if exploration["places"] or exploration["new"]["count"] or exploration["facts"]:
            recent.append(exploration)
    elsewhere = [{"exploration_id": row["id"], "name": row["name"] or "Untitled exploration",
                  "count": count}
                 for row in rows[RECENT:]
                 if (count := _new_papers(row["id"], since)["count"])]
    if not recent and not elsewhere:
        return None
    new_count = (sum(exploration["new"]["count"] for exploration in recent)
                 + sum(other["count"] for other in elsewhere))
    recap, next_step = _recap(away_days, recent, _rule_order(recent, new_count), now)
    return {
        "away_days": away_days,
        "recap": recap,
        "next": next_step,
        "explorations": [{
            "exploration_id": exploration["exploration_id"],
            "name": exploration["name"],
            "last_used": exploration["last_used"],
            "summary": exploration["summary"],
            "facts": exploration["facts"],
            "new": exploration["new"],
            "stopped": [{key: place[key] for key in ("kind", "text", "action")}
                        for place in exploration["places"]],
        } for exploration in recent],
        "elsewhere": elsewhere,
    }


def seen(now: float | None = None) -> dict[str, Any] | None:
    """Record that the app is open, and welcome a return after time away.

    Args:
        now: Now (tests).

    Returns:
        :func:`build`'s welcome, or None (the first time on record, a recent
        return, or nothing to say).
    """
    since = store.seen(now)
    if since is None:
        return None
    return build(since, now)
