"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Nova keeps watch (services/watch): which explorations and papers are
watched, each check's window, candidates merged with their ties, the free
shortlist, Sentinel's picks or the keyless fallback, and one check at a
time, Stop, saying when there's nothing to watch, and a deleted exploration's
findings going with it. Frontier and Sentinel are stubbed; no network.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import datetime
import time

import pytest

from curious_astronaut.agents.orchestrators import briefer, sentinel
from curious_astronaut.services import watch
from curious_astronaut.storage import sessions
from curious_astronaut.storage import watch as store

TODAY = datetime.date(2026, 12, 22)


def paper_thread(paper_id: str, title: str, provider: str = "s2") -> dict:
    """A paper thread as the frontend saves it."""
    return {"id": f"t-{paper_id}", "title": title, "identity": f"{provider}:{paper_id}",
            "data": {"provider": provider,
                     "graph_ref": {"seed": {"id": paper_id, "title": title}}}}


def save(name: str, threads: list[dict]) -> str:
    """Save an exploration with these threads; its id."""
    general = {"id": "g", "title": "General", "identity": None, "data": {}}
    return sessions.save_session({"name": name,
                                  "exploration": {"threads": [general, *threads]}})["id"]


def row(paper_id: str, **fields) -> dict:
    """A Frontier row."""
    return {"id": paper_id, "detail_id": paper_id, "title": f"New {paper_id}",
            "citation_count": 0, "pub_date": "2026-12-20", "relation": "citer", **fields}


EXPLORATION = {"id": "exp", "name": "Quantum",
               "papers": [{"paper": {"id": "S1", "arxiv_id": "2408.1", "title": "Seed one"},
                           "provider": "s2"},
                          {"paper": {"id": "S2", "arxiv_id": None, "title": "Seed two"},
                           "provider": "s2"}]}


@pytest.fixture(autouse=True)
def no_briefing(monkeypatch):
    """No briefing model call and no web search here: test_briefing's job."""
    monkeypatch.setattr(briefer.watch, "digest", lambda *args: briefer.Briefing(
        summary="", sources={}, themes=[], read=0))
    monkeypatch.setattr(watch.briefing.news, "can_search", lambda: False)


@pytest.fixture
def frontier(monkeypatch):
    """Stub Frontier: each seed's rows, and no summaries but S2's."""
    lists = {"S1": [row("A"), row("B", citation_count=50), row("S2"),
                    row("X", arxiv_id="2408.1")],
             "S2": [row("A"), row("C")]}
    asked = []

    def latest(paper, provider, since, until, related_from=20):
        asked.append((paper["id"], since, until, related_from))
        return {"source": provider, "papers": lists[paper["id"]]}

    monkeypatch.setattr(watch.frontier, "latest", latest)
    monkeypatch.setattr(watch.frontier, "details", lambda provider, ids, write=True: {
        detail_id: {"tldr": f"TL;DR {detail_id}", "abstract": None} for detail_id in ids})
    return asked


def test_watches_recent_explorations_and_the_papers_opened_in_them(monkeypatch):
    recent = save("Quantum", [paper_thread("S1", "Seed one"), paper_thread("S1", "Again"),
                              paper_thread("W9", "Open work", "openalex")])
    save("Chats only", [])
    found = watch.watched()
    assert [exploration["id"] for exploration in found] == [recent]
    assert found[0]["papers"] == [
        {"paper": {"id": "S1", "arxiv_id": None, "title": "Seed one"}, "provider": "s2"},
        {"paper": {"id": "W9", "arxiv_id": None, "title": "Open work"}, "provider": "openalex"},
    ]
    # Past recent_days, it drops out.
    assert watch.watched(now=time.time() + 31 * 86400) == []


def test_the_window_starts_where_the_last_check_ended_looking_back_two_days():
    """A check looks again at the two days before the last one's end, for
    papers a provider indexes late (Patrick, 2026-12-26)."""
    assert watch.window("exp", TODAY) == ("2026-12-15", "2026-12-22")
    store.record_check("exp", "2026-12-15", "2026-12-18", 0)
    assert watch.window("exp", TODAY) == ("2026-12-17", "2026-12-22")
    store.record_check("exp", "2026-12-19", "2026-12-22", 0)
    assert watch.window("exp", TODAY) == ("2026-12-20", "2026-12-22")
    store.record_check("exp", "2026-01-01", "2026-01-31", 0)
    assert watch.window("exp", TODAY) == ("2026-11-22", "2026-12-22")


def test_candidates_merge_with_ties_leaving_out_the_readers_own(frontier):
    store.add_items("exp", "Quantum", [{"paper": {"id": "C"}, "ties": [], "why": None}])
    found = watch.candidates(EXPLORATION, "2026-12-15", "2026-12-22", 5)
    assert {entry["row"]["id"]: entry["ties"] for entry in found} == {
        "A": ["Seed one", "Seed two"], "B": ["Seed one"]}
    assert frontier[0] == ("S1", "2026-12-15", "2026-12-22", 5)


def test_a_failing_paper_is_skipped(frontier, monkeypatch):
    original = watch.frontier.latest

    def latest(paper, *args, **kwargs):
        if paper["id"] == "S1":
            raise RuntimeError("429")
        return original(paper, *args, **kwargs)

    monkeypatch.setattr(watch.frontier, "latest", latest)
    found = watch.candidates(EXPLORATION, "2026-12-15", "2026-12-22", 5)
    assert [entry["row"]["id"] for entry in found] == ["A", "C"]


def test_the_shortlist_ranks_ties_then_likeness_then_citations(stub_embeddings):
    found = [{"row": row("low", citation_count=900), "ties": ["Seed one"]},
             {"row": row("two", title="Seed one"), "ties": ["Seed one", "Seed two"]},
             {"row": row("alike", title="Seed two"), "ties": ["Seed two"]}]
    ranked = watch.shortlist(EXPLORATION, found)
    assert [entry["row"]["id"] for entry in ranked] == ["two", "alike", "low"]


def test_sentinel_picks_with_a_why(frontier, monkeypatch):
    asked = []
    monkeypatch.setattr(sentinel, "ready", lambda: True)

    def pick(target, candidates, picks):
        asked.append((target, candidates, picks))
        return [sentinel.Pick(index=1, why="Matters to your Seed one.")]

    monkeypatch.setattr(sentinel, "pick", pick)
    assert watch.check_exploration(EXPLORATION, TODAY) == 1
    target, candidates, picks = asked[0]
    assert target.papers == ["Seed one", "Seed two"] and picks == 5
    # Tied to both seeds, A leads; S2's TL;DR is its summary.
    assert candidates[0].title == "New A" and candidates[0].summary == "TL;DR A"
    [item] = store.items()
    assert item["paper"]["id"] == candidates[1].title.removeprefix("New ")
    assert item["why"] == "Matters to your Seed one." and item["paper"]["tldr"]
    assert store.last_check("exp")["until"] == "2026-12-22"
    # Checked again: what was found isn't a candidate twice.
    watch.check_exploration(EXPLORATION, TODAY)
    assert "New B" not in [candidate.title for candidate in asked[1][1]]


@pytest.mark.parametrize("model", ["keyless", "failing"])
def test_without_sentinel_the_free_ranking_stands(frontier, monkeypatch, model):
    monkeypatch.setattr(sentinel, "ready", lambda: model == "failing")

    def pick(*args):
        raise RuntimeError("the model is down")

    monkeypatch.setattr(sentinel, "pick", pick)
    monkeypatch.setattr(watch, "_extras",
                        lambda: {"recent_days": 30, "picks": 2, "related_from": 5,
                                 "every_days": 7})
    assert watch.check_exploration(EXPLORATION, TODAY) == 2
    items = store.items()
    assert {item["paper"]["id"] for item in items} == {"A", "B"}
    assert all(item["why"] is None for item in items)


def test_one_check_at_a_time_with_its_progress(frontier, monkeypatch):
    monkeypatch.setattr(sentinel, "ready", lambda: False)
    save("Quantum", [paper_thread("S1", "Seed one")])
    assert watch.start_check(wait=True)
    status = watch.status()
    assert status["checking"] == {"running": False, "done": 1, "total": 1, "current": None,
                                  "error": None, "nothing_to_watch": False,
                                  "stopping": False}
    assert status["recent_days"] == 30
    # One seed this time, without its arXiv id: A, B, S2 and X, unpicked.
    assert status["unread"] == 4 and status["last_checked"] is not None
    monkeypatch.setitem(watch._state, "running", True)
    assert not watch.start_check(wait=True)


def test_a_check_with_nothing_to_watch_says_so():
    save("Only General", [])
    assert watch.start_check(wait=True)
    checking = watch.status()["checking"]
    assert checking["nothing_to_watch"] and checking["total"] == 0 and not checking["running"]


def test_a_deleted_explorations_findings_go_with_it(frontier, monkeypatch):
    monkeypatch.setattr(sentinel, "ready", lambda: False)
    kept = save("Quantum", [paper_thread("S1", "Seed one")])
    gone = save("Copy", [paper_thread("S2", "Seed two")])
    assert watch.start_check(wait=True)
    assert {item["exploration_id"] for item in watch.status()["items"]} == {kept, gone}
    sessions.delete_session(gone)
    assert {item["exploration_id"] for item in watch.status()["items"]} == {kept}
    assert store.last_check(gone) is None


def test_stop_ends_the_check_and_the_exploration_under_way_keeps_nothing(frontier, monkeypatch):
    monkeypatch.setattr(sentinel, "ready", lambda: False)
    first = save("First", [paper_thread("S1", "Seed one"), paper_thread("S2", "Seed two")])
    second = save("Second", [paper_thread("S2", "Seed two")])
    asked = []

    def latest(paper, provider, since, until, related_from=20):
        # Stop pressed while the first paper's call is out.
        asked.append(paper["id"])
        assert watch.stop_check() and watch.status()["checking"]["stopping"]
        return {"source": provider, "papers": [row("A")]}

    monkeypatch.setattr(watch.frontier, "latest", latest)
    assert watch.start_check(wait=True)
    checking = watch.status()["checking"]
    # One call, then nothing more: neither exploration kept or recorded anything.
    assert len(asked) == 1
    assert not checking["running"] and not checking["stopping"] and checking["error"] is None
    assert store.items() == [] and store.last_check(first) is None
    assert store.last_check(second) is None
    assert not watch.stop_check()


def test_a_check_after_a_stop_runs_in_full(frontier, monkeypatch):
    monkeypatch.setattr(sentinel, "ready", lambda: False)
    save("Quantum", [paper_thread("S1", "Seed one")])
    watch._stop.set()
    assert watch.start_check(wait=True)
    assert watch.status()["unread"] == 4


def test_findings_show_their_explorations_name_now(frontier, monkeypatch):
    monkeypatch.setattr(sentinel, "ready", lambda: False)
    exploration = save("Quantum", [paper_thread("S1", "Seed one")])
    assert watch.start_check(wait=True)
    sessions.rename_session(exploration, "Quantum error correction")
    names = {item["exploration_name"] for item in watch.status()["items"]}
    assert names == {"Quantum error correction"}
