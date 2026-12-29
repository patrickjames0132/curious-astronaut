"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Frontier routes (routes/frontier.py): the card for a paper and window,
the summaries of a page of it, 400s for a bad body, and a 502 per failing
provider.
The service is stubbed; its own tests are in ``services/frontier``.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from curious_astronaut.integrations import openalex
from curious_astronaut.integrations import semantic_scholar as s2
from curious_astronaut.services import frontier

PAPER = {"id": "CorpusId:1", "arxiv_id": "1312.5602", "title": "Playing Atari"}
BODY = {"paper": {**PAPER, "abstract": "x"}, "since": "2026-11-01", "until": "2026-12-19"}
CARD = {"source": "s2", "since": "2026-11-01", "until": "2026-12-19",
        "total": 0, "capped": False, "papers": []}


def test_route_passes_the_paper_window_and_provider(client, monkeypatch):
    seen = []

    def latest(paper, provider, since, until, *, fresh=False, related_from=-1):
        seen.append((paper, provider, since, until, fresh, related_from))
        return CARD

    monkeypatch.setattr(frontier, "latest", latest)
    response = client.post("/api/frontier", json={**BODY, "provider": "openalex", "fresh": True,
                                                  "related_from": 5})
    assert response.status_code == 200 and response.get_json() == CARD
    paper, provider, since, until, fresh, related_from = seen[0]
    assert "abstract" not in paper and paper["arxiv_id"] == "1312.5602"
    assert (provider, since, until, fresh) == ("openalex", "2026-11-01", "2026-12-19", True)
    assert related_from == 5
    client.post("/api/frontier", json={**BODY, "related_from": "lots"})
    assert seen[1][5] == frontier.RELATED_FROM


def test_route_rejects_a_missing_paper_or_a_bad_window(client):
    assert client.post("/api/frontier", json={**BODY, "paper": {}}).status_code == 400
    assert client.post("/api/frontier", json={**BODY, "since": "soon"}).status_code == 400
    backwards = {**BODY, "since": "2026-12-19", "until": "2026-11-01"}
    assert client.post("/api/frontier", json=backwards).status_code == 400


def test_route_names_the_provider_that_failed(client, monkeypatch):
    def s2_down(*args, **kwargs):
        raise s2.S2Error("down")

    monkeypatch.setattr(frontier, "latest", s2_down)
    response = client.post("/api/frontier", json=BODY)
    assert response.status_code == 502 and "Semantic Scholar" in response.get_json()["error"]

    def openalex_down(*args, **kwargs):
        raise openalex.OpenAlexError("down")

    monkeypatch.setattr(frontier, "latest", openalex_down)
    response = client.post("/api/frontier", json=BODY)
    assert response.status_code == 502 and "OpenAlex" in response.get_json()["error"]


def test_details_route_passes_the_source_and_ids(client, monkeypatch):
    seen = []

    def details(provider, ids, *, write):
        seen.append((provider, ids, write))
        return {"W7": {"tldr": None, "abstract": "An abstract."}}

    monkeypatch.setattr(frontier, "details", details)
    response = client.post("/api/frontier/details", json={"provider": "openalex", "ids": ["W7", 3]})
    assert response.status_code == 200
    assert response.get_json() == {"details": {"W7": {"tldr": None, "abstract": "An abstract."}}}
    assert seen == [("openalex", ["W7"], True)]
    client.post("/api/frontier/details", json={"provider": "s2", "ids": ["A"], "write": False})
    assert seen[-1] == ("s2", ["A"], False)


def test_details_route_rejects_a_bad_body_and_names_a_failing_provider(client, monkeypatch):
    assert client.post("/api/frontier/details", json={"provider": "x", "ids": ["W7"]}).status_code == 400
    assert client.post("/api/frontier/details", json={"provider": "s2", "ids": []}).status_code == 400

    def s2_down(*args, **kwargs):
        raise s2.S2Error("down")

    monkeypatch.setattr(frontier, "details", s2_down)
    response = client.post("/api/frontier/details", json={"provider": "s2", "ids": ["CorpusId:2"]})
    assert response.status_code == 502 and "Semantic Scholar" in response.get_json()["error"]


def test_briefing_route_needs_a_model_and_streams_or_names_what_failed(client, monkeypatch):
    from curious_astronaut.agents import factory

    monkeypatch.setattr(factory, "agent_ready", lambda agent_id: False)
    response = client.post("/api/frontier/briefing", json=BODY)
    assert response.status_code == 503 and "the briefer" in response.get_json()["error"]
    monkeypatch.setattr(factory, "agent_ready", lambda agent_id: True)
    seen = []

    def briefing_events(paper, provider, since, until, *, fresh=False, peek=False,
                        related_from=-1):
        seen.append((provider, since, until, fresh, related_from, peek))
        yield "summary", "So far"
        yield "done", {"summary": "So far.", "sources": {}, "themes": [], "read": 0, "total": 0}

    monkeypatch.setattr(frontier, "briefing_events", briefing_events)
    response = client.post("/api/frontier/briefing",
                           json={**BODY, "provider": "openalex", "fresh": True, "related_from": 3})
    body = response.get_data(as_text=True)
    assert response.status_code == 200 and response.mimetype == "text/event-stream"
    assert 'event: summary\ndata: {"text": "So far"}' in body
    assert "event: done" in body
    assert seen[0] == ("openalex", "2026-11-01", "2026-12-19", True, 3, False)
    client.post("/api/frontier/briefing", json={**BODY, "peek": True}).get_data()
    assert seen[1][-1] is True

    def broken(*args, **kwargs):
        yield "summary", "Half"
        raise RuntimeError("model down")

    monkeypatch.setattr(frontier, "briefing_events", broken)
    body = client.post("/api/frontier/briefing", json=BODY).get_data(as_text=True)
    assert "event: error" in body and "briefing" in body
    assert client.post("/api/frontier/briefing", json={"since": "x"}).status_code == 400


def test_open_route_needs_a_model_and_streams_progress_then_the_answer(client, monkeypatch):
    from curious_astronaut.agents import factory
    from curious_astronaut.services.frontier import still_open

    monkeypatch.setattr(factory, "agent_ready", lambda agent_id: False)
    assert client.post("/api/frontier/open", json=BODY).status_code == 503
    monkeypatch.setattr(factory, "agent_ready", lambda agent_id: True)
    seen = []

    def open_events(paper, provider, since, until, *, fresh=False, peek=False, related_from=-1):
        seen.append((provider, fresh, peek, related_from))
        yield "progress", {"read": 1, "total": 2}
        yield "done", {"questions": [], "read": 0, "tried": 2, "arxiv": 2, "total": 5}

    monkeypatch.setattr(still_open, "open_events", open_events)
    response = client.post("/api/frontier/open",
                           json={**BODY, "fresh": True, "peek": False, "related_from": 3})
    body = response.get_data(as_text=True)
    assert response.mimetype == "text/event-stream"
    assert 'event: progress\ndata: {"read": 1, "total": 2}' in body and "event: done" in body
    assert seen == [("s2", True, False, 3)]

    def broken(*args, **kwargs):
        yield "progress", {"read": 0, "total": 2}
        raise RuntimeError("model down")

    monkeypatch.setattr(still_open, "open_events", broken)
    body = client.post("/api/frontier/open", json=BODY).get_data(as_text=True)
    assert "event: error" in body and "open questions" in body
    assert client.post("/api/frontier/open", json={"since": "x"}).status_code == 400


def test_news_route_needs_a_searching_model_and_answers_in_json(client, monkeypatch):
    from curious_astronaut.agents.workers.search.web import news as web_news
    from curious_astronaut.services.frontier import news as frontier_news

    monkeypatch.setattr(web_news, "can_search", lambda: False)
    response = client.post("/api/frontier/news", json=BODY)
    assert response.status_code == 503 and "search the web" in response.get_json()["error"]
    seen = []

    def news(paper, provider, since, until, *, fresh=False, peek=False, related_from=-1):
        seen.append((provider, fresh, peek, related_from))
        return None if peek else {"items": [], "themes": [], "searches": 4}

    monkeypatch.setattr(frontier_news, "news", news)
    # A peek never searches, so it needs no searching model.
    assert client.post("/api/frontier/news", json={**BODY, "peek": True}).get_json() is None
    monkeypatch.setattr(web_news, "can_search", lambda: True)
    response = client.post("/api/frontier/news", json={**BODY, "fresh": True, "related_from": 3})
    assert response.get_json() == {"items": [], "themes": [], "searches": 4}
    assert seen == [("s2", False, True, 20), ("s2", True, False, 3)]

    def broken(*args, **kwargs):
        raise RuntimeError("search down")

    monkeypatch.setattr(frontier_news, "news", broken)
    assert client.post("/api/frontier/news", json=BODY).status_code == 502
    assert client.post("/api/frontier/news", json={"since": "x"}).status_code == 400
