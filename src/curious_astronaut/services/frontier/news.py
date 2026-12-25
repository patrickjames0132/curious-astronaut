"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Frontier card's **In the news** (stage 5, v10.3.0): what the web said,
inside the window, about the paper and the problem it works on, and about
the briefing's themes when the window has one. The web scout's news run does
the searching (``agents/workers/search/web/news``) and checks every item: a
real page that isn't a paper's own, dated inside the window.

The themes come from the window's briefing as cached (``briefing_events``'
key): written first, it widens the search; not written, the paper alone is
searched, and the answer says which.

Cached a day per provider, paper, window and ``related_from``, as the
briefing is, and asked for quietly on load (``peek``) so a refresh keeps it.

**Never waits on the papers** (v10.20.0, Patrick): the window's newest
titles, which name the field as it is now, are read from the window's card
only when it's already cached (``cached_latest``); a search started while
What's new still loads searches on the paper's title alone.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from typing import Any

from ...agents.workers.search.web import news as web_news
from ...storage import cache
from ..graph import Provider
from . import CACHE_SECONDS, RELATED_FROM, RELATED_FROM_MAX, cached_latest

#: How many of the window's newest papers name the field for the search.
RECENT_TITLES = 12


def _key(kind: str, provider: Provider, paper: dict, since: str, until: str,
         related_from: int) -> str:
    """A cache key for one window's briefing or news.

    Args:
        kind: ``brief`` or ``news``.
        provider: The thread's provider.
        paper: The thread's paper.
        since: The window's first day.
        until: Its last day.
        related_from: As for ``frontier.latest``.

    Returns:
        The key (the briefing's matches ``briefing_events``').
    """
    # News is v2: v1's answers searched the paper's title alone and came back
    # empty, and a kept empty answer would come back on load for the day.
    version = "v2" if kind == "news" else "v1"
    return f"frontier:{version}:{kind}:{provider}:{paper['id']}:{since}:{until}:{related_from}"


def briefed_themes(paper: dict, provider: Provider, since: str, until: str,
                   related_from: int) -> list[str]:
    """The labels of the window's briefing's themes, if one is written today.

    Args:
        paper: The thread's paper.
        provider: The thread's provider.
        since: The window's first day.
        until: Its last day.
        related_from: As for ``frontier.latest``.

    Returns:
        The labels, or none.
    """
    briefing = cache.get(_key("brief", provider, paper, since, until, related_from),
                         max_age=CACHE_SECONDS)
    if not isinstance(briefing, dict):
        return []
    return [str(theme["label"]) for theme in briefing.get("themes", [])
            if isinstance(theme, dict) and theme.get("label")]


def news(
    paper: dict,
    provider: Provider,
    since: str,
    until: str,
    *,
    fresh: bool = False,
    peek: bool = False,
    related_from: int = RELATED_FROM,
) -> dict[str, Any] | None:
    """The window's news.

    Args:
        paper: The thread's paper: ``{id, arxiv_id?, title?, url?}``.
        provider: The thread's provider.
        since: The window's first day.
        until: Its last day.
        fresh: Search anew instead of using today's.
        peek: Only today's, if there is one: no search.
        related_from: As for ``frontier.latest``.

    Returns:
        ``{items, themes, searches}``: the items (``{title, url, published,
        source, note, topic}``, newest first, ``topic`` ``paper`` or a theme),
        the themes searched beside the paper, and the search budget; or None
        on a peek with nothing kept.

    Raises:
        Exception: Model failures propagate.
    """
    related_from = max(0, min(RELATED_FROM_MAX, related_from))
    key = _key("news", provider, paper, since, until, related_from)
    if not fresh:
        cached = cache.get(key, max_age=CACHE_SECONDS)
        if isinstance(cached, dict):
            return cached
    if peek:
        return None
    themes = briefed_themes(paper, provider, since, until, related_from)
    # The window's card names the field as it is now (a paper's own title is
    # often years old), but only when it's already here: the news never
    # waits on the papers (v10.20.0, Patrick), so a search started while
    # What's new still loads goes on the paper's title alone.
    card = cached_latest(paper, provider, since, until, related_from=related_from)
    recent = [row["title"] for row in (card or {}).get("papers", [])[:RECENT_TITLES] if row.get("title")]
    target = web_news.Target(title=paper.get("title") or "this paper", since=since,
                             until=until, recent=recent, themes=themes)
    items = web_news.find(target)
    answer = {"items": [item.model_dump() for item in items], "themes": themes,
              "searches": web_news.searches()}
    cache.set(key, answer)
    return answer
