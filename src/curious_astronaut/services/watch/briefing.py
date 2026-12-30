"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Lookout's briefing (Nova keeps watch, stage 3, v10.23.0): after a check
finds anything around an exploration, the briefer (``agents/orchestrators/
briefer/watch``) writes up what the period's checks returned (never a window
of its own, v10.40.4), Sentinel's picks marked, and the web scout's
news run adds what the web said over the checks' days; at the end of the
check, the period's At a glance across every exploration's. Each is kept
in ``watch.db`` as the current period's issue, rewritten by the period's
later checks (``services/watch.current_period``), and the inbox shows them:
At a glance atop each period's section, each briefing atop its message.

**Never in the way of the findings.** No model for the briefer, no briefing;
a failed briefing keeps the last one and the check goes on; news only when
the web scout can search, and a failed search is a briefing without news.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
from typing import Any

from ...agents.orchestrators import briefer
from ...agents.workers.search.web import news
from ...storage import watch as store

log = logging.getLogger(__name__)

#: The newest papers' titles the news run is given, as Frontier's is.
RECENT_TITLES = 12

# The shape a briefing is kept in: one kept in another is written again at the
# next check, even with nothing new (2: its papers carry the cards' date,
# venue and TL;DR, and the news its line; 3: the picks their line, v10.23.0; 4: what it read,
# v10.40.4).
SHAPE = 4

# How much of an abstract stands in for a missing TL;DR on a card.
SUMMARY_CHARS = 280


def _brief_paper(entry: dict[str, Any]) -> briefer.BriefPaper:
    """A shortlisted row, as the briefer reads it.

    Args:
        entry: ``{row, provider, ties}``, the row summarized.

    Returns:
        The paper.
    """
    row = entry["row"]
    return briefer.BriefPaper(
        id=row["id"], title=row.get("title") or "untitled",
        relation="related" if row.get("relation") == "related" else "citer",
        venue=row.get("venue"), citation_count=row.get("citation_count"),
        pub_date=row.get("pub_date"), tldr=row.get("tldr"), abstract=row.get("abstract"))


def _card(entry: dict[str, Any]) -> dict[str, Any]:
    """A shortlisted paper as a briefing keeps it, for the inbox's cards:
    since v10.23.0 its date, venue and TL;DR (else its abstract's opening) as
    well as its title (Patrick: the themes' papers should read like the
    picks).

    Args:
        entry: ``{row, provider}``, the row summarized.

    Returns:
        ``{id, arxiv_id, title, provider, pub_date, year, venue, tldr}``.
    """
    row = entry["row"]
    abstract = (row.get("abstract") or "").strip()
    gist = row.get("tldr") or (abstract[:SUMMARY_CHARS].rstrip() + "…"
                               if len(abstract) > SUMMARY_CHARS else abstract) or None
    return {"id": row["id"], "arxiv_id": row.get("arxiv_id"),
            "title": row.get("title") or "Untitled paper", "provider": entry["provider"],
            "pub_date": row.get("pub_date"), "year": row.get("year"),
            "venue": row.get("venue"), "tldr": gist}


def _news_line(name: str, items: list[dict] | None) -> str | None:
    """A sentence or two over the week's news, atop the In the news tab.

    Args:
        name: The exploration's name.
        items: The news, or None.

    Returns:
        The line; None with no news, or on failure (logged).
    """
    if not items:
        return None
    try:
        return briefer.watch.news(
            name, [briefer.watch.NewsItem(title=item.get("title") or "",
                                          source=item.get("source") or "",
                                          note=item.get("note") or "") for item in items]) or None
    except Exception:
        log.warning("watch: the news line for %r failed", name, exc_info=True)
        return None


def _picks_line(name: str, picked: list[dict]) -> str | None:
    """A sentence or two over Sentinel's picks, atop the Picked for you tab.

    Args:
        name: The exploration's name.
        picked: The picks, ``[{paper, why}]``.

    Returns:
        The line; None with no picks (or none with a why: no model picked
        them), or on failure (logged).
    """
    picks = [briefer.watch.PickedPaper(title=finding["paper"].get("title") or "untitled",
                                       why=finding["why"])
             for finding in picked if finding.get("why")]
    if not picks:
        return None
    try:
        return briefer.watch.picks(name, picks) or None
    except Exception:
        log.warning("watch: the picks line for %r failed", name, exc_info=True)
        return None


def _news(exploration: dict, since: str, until: str, short: list[dict[str, Any]],
          themes: list[str]) -> list[dict] | None:
    """What the web said in the window, around the exploration.

    Args:
        exploration: The exploration.
        since: The window's first day.
        until: Its last.
        short: The shortlist.
        themes: The briefing's theme labels.

    Returns:
        The items, newest first; None when the web scout can't search or
        the search failed (logged).
    """
    if not news.can_search():
        return None
    titles = [entry["paper"].get("title") or "untitled" for entry in exploration["papers"]]
    newest = sorted(short, key=lambda entry: entry["row"].get("pub_date") or "", reverse=True)
    target = news.Target(
        title="; ".join(titles), since=since, until=until, themes=themes,
        recent=[entry["row"].get("title") or "untitled" for entry in newest[:RECENT_TITLES]])
    try:
        return [item.model_dump() for item in news.find(target)]
    except Exception:
        log.warning("watch: the news search for %r failed", exploration["name"], exc_info=True)
        return None


def write(exploration: dict, period: str, since: str, until: str,
          short: list[dict[str, Any]], picked: list[dict]) -> bool:
    """Write and keep an exploration's issue for the period: its briefing
    over the window.

    Args:
        exploration: As ``watched`` gives it.
        period: The period's start.
        since: The window's first day.
        until: Its last.
        short: What the period's checks returned, summarized, the findings first.
        picked: The findings Sentinel kept (``[{paper, why}]``), marked in
            it and lined atop Picked for you.

    Returns:
        Whether one was kept: never without papers or a model for the briefer,
        nor when the briefer failed (logged; the period's last one stays).
    """
    if not short:
        return False
    if not briefer.ready():
        log.info("watch: no briefing for %r: the briefer has no model", exploration["name"])
        return False
    papers = [_brief_paper(entry) for entry in short]
    target = briefer.watch.Exploration(
        name=exploration["name"], since=since, until=until,
        papers=[entry["paper"].get("title") or "untitled" for entry in exploration["papers"]])
    try:
        written = briefer.watch.digest(target, papers, {finding["paper"]["id"]
                                                        for finding in picked})
    except Exception:
        log.warning("watch: the briefing for %r failed; keeping the last", exploration["name"],
                    exc_info=True)
        return False
    if not written.summary:
        return False
    rows = {entry["row"]["id"]: _card(entry) for entry in short}
    chosen = [finding["paper"]["id"] for finding in picked]
    news_items = _news(exploration, since, until, short,
                       [theme.label for theme in written.themes])
    cited = set(written.sources.values()) | set(chosen) | {
        paper_id for theme in written.themes for paper_id in theme.paper_ids}
    store.save_issue(exploration["id"], period, since, until, {
        "summary": written.summary,
        "sources": written.sources,
        "themes": [theme.model_dump() for theme in written.themes],
        "papers": {paper_id: rows[paper_id] for paper_id in cited if paper_id in rows},
        "picked": chosen,
        "read": written.read,
        # For the period's next check to add to, and the next periods' to skip.
        "returned": [{"row": entry["row"], "provider": entry["provider"], "ties": entry["ties"]}
                     for entry in short],
        "news": news_items,
        "news_summary": _news_line(exploration["name"], news_items),
        "picks_summary": _picks_line(exploration["name"], picked),
        "shape": SHAPE,
    })
    return True


def write_overview(names: dict[str, str], period: str) -> bool:
    """Write and keep a period's At a glance, across every live exploration's
    issue in it.

    Args:
        names: Every live exploration's name, by id (briefings of others
            are left out).
        period: The period's start.

    Returns:
        Whether one was kept (never without a model, nor on failure).
    """
    if not briefer.ready():
        return False
    parts = []
    for kept in store.issues(period):
        if kept["hidden"]:
            continue
        name = names.get(kept["exploration_id"])
        if name:
            titles = [kept["papers"][paper_id]["title"] for paper_id in kept.get("picked", [])
                      if paper_id in kept["papers"]]
            parts.append(briefer.watch.Part(exploration=name, summary=kept["summary"],
                                            picked=titles))
    try:
        line = briefer.watch.overview(parts)
    except Exception:
        log.warning("watch: the overview failed; keeping the last", exc_info=True)
        return False
    if not line:
        return False
    store.save_glance(period, line)
    return True
