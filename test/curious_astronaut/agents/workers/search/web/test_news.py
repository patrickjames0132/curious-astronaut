"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The web scout's news run (agents/workers/search/web/news.py): the prompt it
sends, the checks on what comes back (real, non-paper pages, a full date
inside the window, each URL once, topics kept to the themes given, newest
first), its budget from the web scout's entry, and the run itself on a
FunctionModel. No network.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json

from pydantic_ai.messages import ModelResponse, TextPart
from pydantic_ai.models.function import FunctionModel

from curious_astronaut.agents.workers.search.web import news

TARGET = news.Target(title="Playing Atari", since="2026-11-01", until="2026-11-30",
                     recent=["A newer paper"], themes=["Offline RL"])


def item(url: str, published: str, topic: str = "paper", title: str = "A page") -> news.NewsItem:
    return news.NewsItem(title=title, url=url, published=published, source="A lab",
                         note="It says so.", topic=topic)


def test_prompt_names_the_paper_window_and_themes():
    prompt = news._prompt(TARGET)
    assert "Paper: Playing Atari" in prompt
    assert "2026-11-01 to 2026-11-30" in prompt and "- Offline RL" in prompt
    assert "newest papers around it" in prompt and "- A newer paper" in prompt
    assert "Themes" not in news._prompt(TARGET.model_copy(update={"themes": []}))


def test_verify_keeps_only_dated_news_pages_inside_the_window():
    findings = news.NewsFindings(items=[
        item("https://lab.example.org/post", "2026-11-10"),          # reserved host
        item("https://arxiv.org/abs/2611.00001", "2026-11-10"),      # a paper's own page
        item("https://blog.lab.ai/undated", "2026-11"),              # no full day
        item("https://blog.lab.ai/bad-day", "2026-02-30"),           # not a real day
        item("https://blog.lab.ai/before", "2026-10-31"),            # outside the window
        item("https://blog.lab.ai/older", "2026-11-03", topic="Offline RL"),
        item("https://news.site/newer", "2026-11-20", topic="Something else", title=" Big news "),
        item("https://news.site/newer", "2026-11-21"),               # the same URL again
        item("https://blog.lab.ai/last-day", "2026-11-30"),
    ])
    kept = news.verify(findings, TARGET)
    assert [entry.url for entry in kept] == [
        "https://blog.lab.ai/last-day", "https://news.site/newer", "https://blog.lab.ai/older"]
    # A topic that isn't a given theme reads as the paper's; titles trimmed.
    assert kept[1].topic == "paper" and kept[1].title == "Big news"
    assert kept[2].topic == "Offline RL"


def test_verify_caps_the_items():
    many = [item(f"https://news.site/{index}", f"2026-11-{index + 1:02d}") for index in range(20)]
    assert len(news.verify(news.NewsFindings(items=many), TARGET)) == news.MAX_ITEMS


def test_budget_and_ability_come_from_the_web_scouts_entry(monkeypatch):
    class Entry:
        extras = {"max_uses": 2, "news_searches": 7}

    monkeypatch.setattr(news.factory, "agent_entry", lambda agent_id: Entry())
    assert news.searches() == 7
    monkeypatch.setattr(news.factory, "agent_ready", lambda agent_id: True)
    monkeypatch.setattr(news.factory, "supports_web_search", lambda agent_id: False)
    assert news.can_search() is False
    monkeypatch.setattr(news.factory, "supports_web_search", lambda agent_id: True)
    assert news.can_search() is True


def test_find_runs_the_model_and_checks_its_answer(monkeypatch):
    seen = []

    def respond(messages, info):
        seen.append(messages)
        payload = {"items": [
            {"title": "Out", "url": "https://news.site/out", "published": "2025-01-01",
             "source": "A", "note": "Old.", "topic": "paper"},
            {"title": "In", "url": "https://news.site/in", "published": "2026-11-05",
             "source": "A", "note": "New.", "topic": "paper"},
        ]}
        return ModelResponse(parts=[TextPart(json.dumps(payload))])

    monkeypatch.setattr(news.factory, "model_for", lambda agent_id: FunctionModel(respond))
    monkeypatch.setattr(news, "searches", lambda: 3)
    kept = news.find(TARGET)
    assert [entry.title for entry in kept] == ["In"]
    assert "Playing Atari" in str(seen[0])
