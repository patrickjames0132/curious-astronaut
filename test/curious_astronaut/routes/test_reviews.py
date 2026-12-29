"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Criticisms route (routes/reviews.py): the card for a paper, a 400 for a
body without one, and a 502 when Semantic Scholar or the model fails. The
service is stubbed; its own tests are in ``services/reviews``.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from curious_astronaut.integrations import semantic_scholar as s2
from curious_astronaut.services import reviews

PAPER = {"id": "CorpusId:1", "arxiv_id": "1706.03762", "title": "Attention Is All You Need"}

CARD = {"source": "corpus", "citers": 2, "sentences": 3, "critiques": 2,
        "themes": [{"name": "Quadratic cost", "summary": "", "papers": 1, "quotes": []}]}


def test_route_answers_the_card_from_the_papers_known_fields(client, monkeypatch):
    seen = []

    def peer_reviews(paper, *, fresh=False):
        seen.append((paper, fresh))
        return CARD

    monkeypatch.setattr(reviews, "peer_reviews", peer_reviews)
    response = client.post("/api/reviews", json={"paper": {**PAPER, "abstract": "x"}, "fresh": True})
    assert response.status_code == 200 and response.get_json() == CARD
    paper, fresh = seen[0]
    assert "abstract" not in paper and paper["arxiv_id"] == "1706.03762" and fresh is True


def test_route_rejects_a_body_without_a_paper_id(client):
    assert client.post("/api/reviews", json={"paper": {"title": "x"}}).status_code == 400
    assert client.post("/api/reviews", json={}).status_code == 400


def test_route_reports_a_failed_source_or_model_as_502(client, monkeypatch):
    def s2_down(paper, *, fresh=False):
        raise s2.S2Error("down")

    monkeypatch.setattr(reviews, "peer_reviews", s2_down)
    response = client.post("/api/reviews", json={"paper": PAPER})
    assert response.status_code == 502 and "Semantic Scholar" in response.get_json()["error"]

    def model_down(paper, *, fresh=False):
        raise RuntimeError("model")

    monkeypatch.setattr(reviews, "peer_reviews", model_down)
    assert client.post("/api/reviews", json={"paper": PAPER}).status_code == 502


def test_notes_route_passes_the_paper_and_what_the_reader_reads(client, monkeypatch):
    seen = []

    def notes(paper, document, source, provider):
        seen.append((paper, document, source, provider))
        return {"card": CARD, "pins": []}

    monkeypatch.setattr(reviews, "notes", notes)
    body = {"paper": PAPER, "document": "https://arxiv.org/abs/1706.03762", "source": "pdf",
            "provider": "openalex"}
    assert client.post("/api/reviews/notes", json=body).get_json() == {"card": CARD, "pins": []}
    paper, document, source, provider = seen[0]
    assert paper["id"] == "CorpusId:1" and (document, source, provider) == ("1706.03762", "pdf", "openalex")


def test_notes_route_rejects_a_text_without_an_arxiv_id(client):
    assert client.post("/api/reviews/notes", json={"paper": PAPER, "document": "W123"}).status_code == 400
    assert client.post("/api/reviews/notes", json={"paper": PAPER}).status_code == 400


def test_notes_route_answers_502_when_the_model_fails(client, monkeypatch):
    def notes(*_args):
        raise RuntimeError("model down")

    monkeypatch.setattr(reviews, "notes", notes)
    response = client.post("/api/reviews/notes", json={"paper": PAPER, "document": "1706.03762"})
    assert response.status_code == 502


def test_briefing_route_streams_or_names_what_failed(client, monkeypatch):
    from curious_astronaut.agents import factory

    monkeypatch.setattr(factory, "agent_ready", lambda agent_id: False)
    refused = client.post("/api/reviews/briefing", json={"paper": PAPER})
    assert refused.status_code == 503 and "the briefer" in refused.get_json()["error"]
    seen = []

    def briefing_events(paper, *, fresh=False, peek=False):
        seen.append((paper["id"], fresh, peek))
        yield "summary", "So far"
        yield "done", {"summary": "So far [1].", "cited": [1], "read": 1}

    monkeypatch.setattr(reviews, "briefing_events", briefing_events)
    # A peek needs no model: it only reads the kept one.
    client.post("/api/reviews/briefing", json={"paper": PAPER, "peek": True}).get_data()
    assert seen[-1] == ("CorpusId:1", False, True)
    monkeypatch.setattr(factory, "agent_ready", lambda agent_id: True)
    response = client.post("/api/reviews/briefing", json={"paper": PAPER, "fresh": True})
    body = response.get_data(as_text=True)
    assert response.status_code == 200 and response.mimetype == "text/event-stream"
    assert 'event: summary\ndata: {"text": "So far"}' in body and "event: done" in body
    assert seen[-1] == ("CorpusId:1", True, False)

    def broken(paper, *, fresh=False, peek=False):
        yield "summary", "Half"
        raise RuntimeError("model down")

    monkeypatch.setattr(reviews, "briefing_events", broken)
    body = client.post("/api/reviews/briefing", json={"paper": PAPER}).get_data(as_text=True)
    assert "event: error" in body and "briefing" in body
    assert client.post("/api/reviews/briefing", json={}).status_code == 400
