"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Frontier card's service (services/frontier): the date window, S2's pool
filtered and filled in here, OpenAlex's answered server-side, the summaries
fetched a page at a time, and the caches. Both providers are stubbed; no
network.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest

from curious_astronaut.agents import factory
from curious_astronaut.agents.orchestrators import briefer, summarizer
from curious_astronaut.agents.orchestrators.summarizer.config import AGENT_ID as SUMMARIZER_ID
from curious_astronaut.integrations import openalex
from curious_astronaut.integrations import semantic_scholar as s2
from curious_astronaut.services import frontier

PAPER = {"id": "CorpusId:1", "arxiv_id": "1312.5602", "title": "Playing Atari", "url": None}


def node(corpus_id: int, pub_date: str | None, citations: int, year: int | None = None) -> dict:
    """A light citer node, as the S2 pool holds it."""
    return {"id": f"CorpusId:{corpus_id}", "arxiv_id": None, "title": f"Paper {corpus_id}",
            "pub_date": pub_date, "year": year or (int(pub_date[:4]) if pub_date else None),
            "citation_count": citations, "authors": None, "venue": None, "url": "",
            "oa_pdf": None, "is_survey": None, "tldr": None, "abstract": None}


POOL = [
    node(2, "2026-12-10", 1),
    node(3, "2026-11-20", 9),
    node(4, "2026-06-01", 50),          # before the window
    node(5, None, 3, year=2026),        # year only: the window isn't the whole year
    node(6, "2026-12", 4),              # month only: Dec 1st
]


@pytest.fixture()
def calls(monkeypatch):
    """Stub S2's pool and batch; record the calls."""
    record: dict = {"pool": 0, "batch": []}

    def reachable_citers(ref):
        record["pool"] += 1
        return [{"node": dict(entry), "influential": False} for entry in POOL], False

    def get_papers(ids, fields=""):
        record["batch"].append((ids, fields))
        if "tldr" in fields:
            return {"CorpusId:2": {"tldr": "A short summary.", "abstract": "The abstract."}}
        return {"CorpusId:2": {"authors": "Ada", "venue": "NeurIPS", "title": "Paper 2",
                               "tldr": None}}

    def recommendations(paper_id, limit, pool=None):
        record["recs"].append((paper_id, pool))
        return [{"node": dict(entry)} for entry in record["recommended"].get((paper_id, pool), [])]

    record["recs"] = []
    record["recommended"] = {}
    monkeypatch.setattr(s2, "reachable_citers", reachable_citers)
    monkeypatch.setattr(s2, "get_papers", get_papers)
    monkeypatch.setattr(s2, "recommendations", recommendations)
    return record


def test_parse_window_accepts_dates_in_order_only():
    assert frontier.parse_window("2026-11-01", "2026-12-19") == ("2026-11-01", "2026-12-19")
    with pytest.raises(ValueError):
        frontier.parse_window("2026-12-19", "2026-11-01")
    with pytest.raises(ValueError):
        frontier.parse_window("last week", "2026-11-01")


def test_in_window_reads_dates_months_and_whole_years():
    assert frontier.in_window(node(1, "2026-12-01", 0), "2026-12-01", "2026-12-19")
    assert not frontier.in_window(node(1, "2026-11-30", 0), "2026-12-01", "2026-12-19")
    assert frontier.in_window(node(1, "2026-12", 0), "2026-12-01", "2026-12-19")
    undated = node(1, None, 0, year=2025)
    assert frontier.in_window(undated, "2025-01-01", "2026-12-19")
    assert not frontier.in_window(undated, "2025-03-01", "2026-12-19")


def test_s2_lists_the_whole_window_newest_first_and_fills_in_rows(calls):
    card = frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19")
    assert card["source"] == "s2" and card["total"] == 3 and card["capped"] is True
    assert [row["id"] for row in card["papers"]] == ["CorpusId:2", "CorpusId:6", "CorpusId:3"]
    ids, fields = calls["batch"][0]
    assert ids == ["CorpusId:2", "CorpusId:6", "CorpusId:3"]
    assert "venue" in fields and "tldr" not in fields and "abstract" not in fields
    first = card["papers"][0]
    assert first["authors"] == "Ada" and first["venue"] == "NeurIPS"
    assert first["detail_id"] == "CorpusId:2"
    assert "tldr" not in first and "abstract" not in first


def test_s2_adds_the_papers_the_newest_citers_are_related_to(calls):
    calls["recommended"] = {
        # Paper 2's: a fresh related paper, a citer, the seed and an old paper.
        ("CorpusId:2", "recent"): [node(20, "2026-12-05", 0), node(3, "2026-11-20", 9),
                                   node(1, "2026-12-01", 0), node(21, "2025-01-01", 7)],
        # Paper 6's recent pool is empty, so all-cs answers: it agrees on 20.
        ("CorpusId:6", "all-cs"): [node(20, "2026-12-05", 0), node(22, "2026-11-02", 1)],
    }
    card = frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19", related_from=2)
    assert sorted(calls["recs"]) == [
        ("CorpusId:2", "recent"), ("CorpusId:6", "all-cs"), ("CorpusId:6", "recent")]
    assert card["total"] == 3 and card["related_total"] == 2
    related = {row["id"]: row for row in card["papers"] if row["relation"] == "related"}
    assert related["CorpusId:20"]["recommended_by"] == 2
    assert related["CorpusId:22"]["recommended_by"] == 1
    assert [row["id"] for row in card["papers"]] == [
        "CorpusId:2", "CorpusId:20", "CorpusId:6", "CorpusId:3", "CorpusId:22"]
    assert set(calls["batch"][0][0]) == {"CorpusId:2", "CorpusId:6", "CorpusId:3",
                                         "CorpusId:20", "CorpusId:22"}


def test_related_from_zero_asks_for_no_recommendations(calls):
    card = frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19", related_from=0)
    assert calls["recs"] == [] and card["related_total"] == 0
    assert {row["relation"] for row in card["papers"]} == {"citer"}


def test_failed_recommendations_skip_only_that_citer(calls, monkeypatch):
    def down(paper_id, limit, pool=None):
        raise s2.S2Error("recs down")

    monkeypatch.setattr(s2, "recommendations", down)
    card = frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19")
    assert card["total"] == 3 and card["related_total"] == 0


def test_s2_lists_at_most_the_newest_listed(calls, monkeypatch):
    monkeypatch.setattr(frontier, "LISTED", 2)
    card = frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19")
    assert card["total"] == 3 and [row["id"] for row in card["papers"]] == ["CorpusId:2", "CorpusId:6"]


def test_another_window_reuses_the_cached_pool(calls):
    frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19")
    card = frontier.latest(PAPER, "s2", "2026-12-01", "2026-12-19")
    assert [row["id"] for row in card["papers"]] == ["CorpusId:2", "CorpusId:6"]
    assert calls["pool"] == 1


def test_a_narrower_window_reuses_the_rows_already_filled_in(calls):
    frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19")
    card = frontier.latest(PAPER, "s2", "2026-12-01", "2026-12-19")
    assert len(calls["batch"]) == 1
    assert card["papers"][0]["authors"] == "Ada"



def test_a_wider_window_asks_only_for_the_rows_it_hasnt_seen(calls):
    frontier.latest(PAPER, "s2", "2026-12-01", "2026-12-19")
    assert calls["batch"][0][0] == ["CorpusId:2", "CorpusId:6"]
    frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19")
    assert calls["batch"][1][0] == ["CorpusId:3"]


def test_the_card_is_cached_until_asked_fresh(calls):
    frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19")
    frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19")
    assert len(calls["batch"]) == 1
    frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19", fresh=True)
    assert len(calls["batch"]) == 2 and calls["pool"] == 2


def test_cached_latest_reads_only_whats_cached(calls):
    window = ("2026-11-01", "2026-12-19")
    assert frontier.cached_latest(PAPER, "s2", *window) is None and calls["pool"] == 0
    card = frontier.latest(PAPER, "s2", *window)
    assert frontier.cached_latest(PAPER, "s2", *window) == card
    # Another related_from is another card.
    assert frontier.cached_latest(PAPER, "s2", *window, related_from=5) is None


def test_a_failed_fill_in_still_lists_the_papers(calls, monkeypatch):
    def down(ids, fields=""):
        raise s2.S2Error("batch down")

    monkeypatch.setattr(s2, "get_papers", down)
    card = frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19")
    assert card["total"] == 3 and card["papers"][0]["authors"] is None


def test_a_paper_s2_doesnt_know_is_an_uncached_empty_card(monkeypatch):
    def missing(ref):
        raise s2.S2Error("nope", status=404)

    monkeypatch.setattr(s2, "reachable_citers", missing)
    card = frontier.latest(PAPER, "s2", "2026-11-01", "2026-12-19")
    assert card["source"] is None and card["papers"] == []


def test_openalex_answers_server_side(monkeypatch):
    seen = []
    monkeypatch.setattr(openalex, "resolve_seed_work", lambda ref: {"id": "https://openalex.org/W9"})

    def citers_between(work_id, since, until, *, limit):
        seen.append((work_id, since, until, limit))
        return [{"node": node(7, "2026-12-02", 3), "influential": False, "work_id": "W7"}], 412

    monkeypatch.setattr(openalex, "citers_between", citers_between)
    card = frontier.latest(PAPER, "openalex", "2026-11-01", "2026-12-19")
    assert seen == [("W9", "2026-11-01", "2026-12-19", frontier.LISTED)]
    assert card["source"] == "openalex" and card["total"] == 412 and not card["capped"]
    assert card["papers"][0]["id"] == "CorpusId:7" and card["papers"][0]["detail_id"] == "W7"


def test_openalex_unresolved_is_an_empty_card(monkeypatch):
    monkeypatch.setattr(openalex, "resolve_seed_work", lambda ref: None)
    card = frontier.latest(PAPER, "openalex", "2026-11-01", "2026-12-19")
    assert card["source"] is None and card["total"] == 0


def test_s2_details_are_fetched_once_and_cached(calls):
    first = frontier.details("s2", ["CorpusId:2", "CorpusId:3", "CorpusId:2"])
    assert first == {
        "CorpusId:2": {"tldr": "A short summary.", "abstract": "The abstract.", "written": False},
        "CorpusId:3": {"tldr": None, "abstract": None, "written": False},
    }
    ids, fields = calls["batch"][0]
    assert ids == ["CorpusId:2", "CorpusId:3"] and "tldr" in fields
    assert frontier.details("s2", ["CorpusId:2", "CorpusId:3"]) == first
    assert len(calls["batch"]) == 1


def test_openalex_details_are_abstracts_only_without_a_model(monkeypatch):
    seen = []
    monkeypatch.setattr(factory, "agent_ready", lambda agent_id: False)

    def abstracts(work_ids):
        seen.append(work_ids)
        return {"W7": "An abstract."}

    monkeypatch.setattr(openalex, "abstracts", abstracts)
    found = frontier.details("openalex", ["W7", "W8"])
    assert found == {"W7": {"tldr": None, "abstract": "An abstract.", "written": False},
                     "W8": {"tldr": None, "abstract": None, "written": False}}
    assert seen == [["W7", "W8"]]


def test_details_takes_at_most_a_page(calls, monkeypatch):
    monkeypatch.setattr(frontier, "DETAILS_MAX", 1)
    assert list(frontier.details("s2", ["CorpusId:2", "CorpusId:3"])) == ["CorpusId:2"]


def test_missing_tldrs_are_written_once_and_kept(monkeypatch):
    written = []

    def summarize(title, abstract):
        written.append(abstract)
        return None if abstract == "Fails." else f"TL;DR of {abstract}"

    monkeypatch.setattr(factory, "agent_ready", lambda agent_id: agent_id == SUMMARIZER_ID)
    monkeypatch.setattr(summarizer, "summarize", summarize)
    monkeypatch.setattr(openalex, "abstracts",
                        lambda work_ids: {"W7": "An abstract.", "W9": "Fails."})
    found = frontier.details("openalex", ["W7", "W8", "W9"])
    assert found == {
        "W7": {"tldr": "TL;DR of An abstract.", "abstract": "An abstract.", "written": True},
        "W8": {"tldr": None, "abstract": None, "written": False},
        "W9": {"tldr": None, "abstract": "Fails.", "written": False}}
    assert sorted(written) == ["An abstract.", "Fails."]
    # Kept for good: only the failed one is asked again.
    assert frontier.details("openalex", ["W7", "W9"])["W7"]["tldr"] == "TL;DR of An abstract."
    assert sorted(written) == ["An abstract.", "Fails.", "Fails."]


def test_s2_own_tldr_is_never_rewritten(calls, monkeypatch):
    monkeypatch.setattr(factory, "agent_ready", lambda agent_id: True)
    monkeypatch.setattr(summarizer, "summarize", lambda title, abstract: pytest.fail("wrote one"))
    assert frontier.details("s2", ["CorpusId:2"])["CorpusId:2"]["tldr"] == "A short summary."


def test_details_without_write_only_reads_written_tldrs(monkeypatch):
    monkeypatch.setattr(factory, "agent_ready", lambda agent_id: True)
    monkeypatch.setattr(summarizer, "summarize", lambda title, abstract: pytest.fail("wrote one"))
    monkeypatch.setattr(openalex, "abstracts", lambda work_ids: {"W7": "A.", "W8": "B."})
    frontier.cache.set("tldr:v1:W7", "Written before.")
    found = frontier.details("openalex", ["W7", "W8"], write=False)
    assert found["W7"]["tldr"] == "Written before." and found["W7"]["written"] is True
    assert found["W8"]["tldr"] is None


def test_the_briefing_reads_the_cards_rows_with_their_summaries_and_is_cached(calls, monkeypatch):
    seen = []

    def stream_brief(target, papers):
        seen.append((target, papers))
        yield "New"
        yield "New [1]."
        yield briefer.Briefing(summary="New [1].", sources={"1": papers[0].id}, themes=[],
                               read=len(papers))

    monkeypatch.setattr(briefer, "stream_brief", stream_brief)
    # A peek before any briefing is written finds nothing, and writes nothing.
    assert list(frontier.briefing_events(PAPER, "s2", "2026-11-01", "2026-12-19", peek=True)) == []
    assert seen == []
    events = list(frontier.briefing_events(PAPER, "s2", "2026-11-01", "2026-12-19"))
    assert [kind for kind, _value in events] == ["summary", "summary", "done"]
    assert events[0] == ("summary", "New")
    # A cached briefing comes back whole, at once.
    again = list(frontier.briefing_events(PAPER, "s2", "2026-11-01", "2026-12-19"))
    assert [kind for kind, _value in again] == ["done"] and len(seen) == 1
    peeked = list(frontier.briefing_events(PAPER, "s2", "2026-11-01", "2026-12-19", peek=True))
    assert peeked == again
    seen.clear()
    found = frontier.briefing(PAPER, "s2", "2026-11-01", "2026-12-19", fresh=True)
    target, papers = seen[0]
    assert target.title == "Playing Atari" and target.since == "2026-11-01"
    assert [paper.id for paper in papers] == ["CorpusId:2", "CorpusId:6", "CorpusId:3"]
    # Summaries are read, never written: S2's TL;DR where it has one.
    assert papers[0].tldr == "A short summary." and papers[0].abstract == "The abstract."
    assert found == {"summary": "New [1].", "sources": {"1": "CorpusId:2"}, "themes": [],
                     "read": 3, "total": 3}


def test_a_big_window_briefs_the_most_cited_and_the_most_recommended(monkeypatch):
    monkeypatch.setattr(briefer, "MAX_PAPERS", 8)
    citers = [{"id": f"c{index}", "relation": "citer", "citation_count": index}
              for index in range(20)]
    related = [{"id": f"r{index}", "relation": "related", "recommended_by": index}
               for index in range(5)]
    picked = [row["id"] for row in frontier._briefed({"papers": citers + related})]
    assert picked == ["c19", "c18", "c17", "c16", "c15", "c14", "r4", "r3"]
    # Few citers: the related papers fill the room they leave.
    picked = [row["id"] for row in frontier._briefed({"papers": citers[:3] + related * 2})]
    assert picked[:3] == ["c2", "c1", "c0"] and len(picked) == 8
