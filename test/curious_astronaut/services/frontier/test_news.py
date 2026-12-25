"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Frontier card's news (services/frontier/news.py): the briefing's themes
read from its cache, the search target, caching for the day, peek and
fresh. The search itself is stubbed; no network.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from curious_astronaut.agents.workers.search.web import news as web_news
from curious_astronaut.services.frontier import news
from curious_astronaut.storage import cache

PAPER = {"id": "CorpusId:1", "title": "Playing Atari"}
WINDOW = ("2026-11-01", "2026-11-30")


def found(monkeypatch):
    targets = []
    monkeypatch.setattr(news, "cached_latest", lambda paper, provider, since, until, related_from=20: {
        "papers": [{"title": "Newest"}, {"title": None}, {"title": "Older"}]})

    def find(target):
        targets.append(target)
        return [web_news.NewsItem(title="In", url="https://news.site/in", published="2026-11-05",
                                  source="A", note="New.", topic="paper")]

    monkeypatch.setattr(web_news, "find", find)
    monkeypatch.setattr(web_news, "searches", lambda: 4)
    return targets


def test_searches_the_paper_and_keeps_the_answer_for_the_day(monkeypatch):
    targets = found(monkeypatch)
    # Nothing kept yet: a peek doesn't search.
    assert news.news(PAPER, "s2", *WINDOW, peek=True) is None and targets == []
    answer = news.news(PAPER, "s2", *WINDOW)
    assert answer == {"items": [{"title": "In", "url": "https://news.site/in",
                                 "published": "2026-11-05", "source": "A", "note": "New.",
                                 "topic": "paper"}],
                      "themes": [], "searches": 4}
    assert targets[0].title == "Playing Atari" and targets[0].themes == []
    # The window's newest papers name the field.
    assert targets[0].recent == ["Newest", "Older"]
    # Kept: again, and a peek, answer without searching; fresh searches anew.
    assert news.news(PAPER, "s2", *WINDOW) == answer
    assert news.news(PAPER, "s2", *WINDOW, peek=True) == answer
    assert len(targets) == 1
    news.news(PAPER, "s2", *WINDOW, fresh=True)
    assert len(targets) == 2


def test_the_briefings_themes_widen_the_search(monkeypatch):
    targets = found(monkeypatch)
    cache.set(f"frontier:v1:brief:s2:CorpusId:1:{WINDOW[0]}:{WINDOW[1]}:20",
              {"themes": [{"label": "Offline RL", "paper_ids": []}, {"label": ""}, "junk"]})
    answer = news.news(PAPER, "s2", *WINDOW)
    assert targets[0].themes == ["Offline RL"] and answer["themes"] == ["Offline RL"]
    # Another related_from is another window: no briefing there.
    news.news(PAPER, "s2", *WINDOW, related_from=5)
    assert targets[1].themes == []


def test_the_news_never_waits_on_the_papers(monkeypatch):
    targets = found(monkeypatch)
    # No card cached for the window: the search goes on the paper alone,
    # without fetching the papers first.
    monkeypatch.setattr(news, "cached_latest", lambda *args, **kwargs: None)
    news.news(PAPER, "s2", *WINDOW)
    assert targets[0].title == "Playing Atari" and targets[0].recent == []
