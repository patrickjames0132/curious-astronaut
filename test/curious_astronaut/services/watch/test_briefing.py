"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The briefing (services/watch/briefing): written after a check that found
anything, on Sentinel's model, with the window's news when the web scout
can search; kept as the period's issue (v10.23.0: a period per schedule
period, Check now inside it updating), shown in the inbox, and never in the
way of the findings.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import datetime

import pytest

from curious_astronaut.agents.orchestrators import briefer, sentinel
from curious_astronaut.agents.workers.search.web import news
from curious_astronaut.config import LookoutConfig
from curious_astronaut.services import watch
from curious_astronaut.services.watch import briefing
from curious_astronaut.storage import sessions
from curious_astronaut.storage import watch as store

EXPLORATION = {"id": "exp", "name": "Quantum",
               "papers": [{"paper": {"id": "S1", "arxiv_id": None, "title": "Seed one"},
                           "provider": "s2"}]}


def entry(paper_id: str, pub_date: str = "2026-12-20") -> dict:
    """A summarized shortlist entry."""
    return {"row": {"id": paper_id, "arxiv_id": f"ax-{paper_id}", "title": f"New {paper_id}",
                    "pub_date": pub_date, "relation": "citer", "tldr": f"TL;DR {paper_id}"},
            "provider": "s2", "ties": ["Seed one"]}


SHORT = [entry("A"), entry("B", "2026-12-21"), entry("C")]


@pytest.fixture
def written(monkeypatch):
    """The briefer ready and stubbed: what it was asked, and its answer."""
    asked = []
    monkeypatch.setattr(briefer, "ready", lambda: True)

    def digest(exploration, papers, picked):
        asked.append((exploration, papers, picked))
        return briefer.Briefing(summary="Two lines of work [1][2].", sources={"1": "A", "2": "B"},
                                themes=[briefer.Theme(label="Gates", summary="On gates.",
                                                      paper_ids=["C"])], read=len(papers))

    monkeypatch.setattr(briefer.watch, "digest", digest)
    monkeypatch.setattr(briefer.watch, "news",
                        lambda name, items: f"{len(items)} items for {name}.")
    monkeypatch.setattr(briefer.watch, "picks",
                        lambda name, picked: f"Why: {picked[0].why}")
    monkeypatch.setattr(news, "can_search", lambda: False)
    return asked


def test_a_briefing_is_written_from_the_shortlist_and_kept(written):
    assert briefing.write(EXPLORATION, "P", "2026-12-15", "2026-12-22", SHORT,
                          [{"paper": {"id": "B"}}])
    exploration, papers, picked = written[0]
    assert exploration.name == "Quantum" and exploration.papers == ["Seed one"]
    assert [paper.id for paper in papers] == ["A", "B", "C"] and picked == {"B"}
    [kept] = store.issues()
    assert kept["exploration_id"] == "exp" and kept["until"] == "2026-12-22"
    assert kept["summary"] == "Two lines of work [1][2]." and kept["picked"] == ["B"]
    # The papers it cites or groups, each with how to open it; no news without search.
    # Each as a card shows it: its date and TL;DR as well (v10.23.0).
    assert kept["papers"]["C"] == {"id": "C", "arxiv_id": "ax-C", "title": "New C",
                                   "provider": "s2", "pub_date": "2026-12-20", "year": None,
                                   "venue": None, "tldr": "TL;DR C"}
    assert set(kept["papers"]) == {"A", "B", "C"} and kept["news"] is None
    assert kept["news_summary"] is None
    # No why on the pick (no model picked it): no line over the picks.
    assert kept["picks_summary"] is None
    # Written again in the period: in place of its last, first written kept.
    briefing.write(EXPLORATION, "P", "2026-12-15", "2026-12-23", SHORT, [])
    [again] = store.issues()
    assert again["until"] == "2026-12-23" and again["created_at"] == kept["created_at"]
    # In the next period, an issue of its own beside it (v10.23.0).
    briefing.write(EXPLORATION, "Q", "2026-12-22", "2026-12-29", SHORT, [])
    assert [kept["period"] for kept in store.issues()] == ["Q", "P"]


@pytest.mark.parametrize("case", ["no papers", "no model", "failing"])
def test_no_briefing_keeps_the_last(written, monkeypatch, case):
    store.save_issue("exp", "P", "a", "b", {"summary": "Last week.", "papers": {}})
    if case == "no model":
        monkeypatch.setattr(briefer, "ready", lambda: False)
    if case == "failing":
        def digest(*args):
            raise RuntimeError("the model is down")
        monkeypatch.setattr(briefer.watch, "digest", digest)
    assert not briefing.write(EXPLORATION, "P", "c", "d", [] if case == "no papers" else SHORT, [])
    assert [kept["summary"] for kept in store.issues()] == ["Last week."]


def test_the_news_searches_the_window_around_the_papers(written, monkeypatch):
    asked = []
    monkeypatch.setattr(news, "can_search", lambda: True)

    def find(target):
        asked.append(target)
        return [news.NewsItem(title="A lab result", url="https://example.org/x",
                              published="2026-12-18", source="Lab", note="It did.",
                              topic="Gates")]

    monkeypatch.setattr(news, "find", find)
    briefing.write(EXPLORATION, "P", "2026-12-15", "2026-12-22", SHORT, [])
    [target] = asked
    assert target.title == "Seed one" and target.themes == ["Gates"]
    assert (target.since, target.until) == ("2026-12-15", "2026-12-22")
    assert target.recent[0] == "New B"  # newest first
    assert store.issues()[0]["news"][0]["title"] == "A lab result"
    # A line over it, atop the In the news tab.
    assert store.issues()[0]["news_summary"] == "1 items for Quantum."


def test_the_briefing_waits_on_the_briefers_model_not_sentinels(written, monkeypatch):
    """Agents don't use each other's settings (v10.39.0)."""
    monkeypatch.setattr(sentinel, "ready", lambda: False)
    assert briefing.write(EXPLORATION, "P", "a", "b", SHORT, [])


def test_a_failed_news_search_is_a_briefing_without_news(written, monkeypatch):
    monkeypatch.setattr(news, "can_search", lambda: True)

    def find(target):
        raise RuntimeError("search is down")

    monkeypatch.setattr(news, "find", find)
    assert briefing.write(EXPLORATION, "P", "a", "b", SHORT, [])
    assert store.issues()[0]["news"] is None


def test_the_glance_reads_every_live_issue_of_the_period(written, monkeypatch):
    asked = []
    store.save_issue("exp", "P", "a", "b", {"summary": "Gates moved [1].", "picked": ["B"],
                                          "papers": {"B": {"title": "New B"}}})
    store.save_issue("gone", "P", "a", "b", {"summary": "Old.", "papers": {}})

    def overview(parts):
        asked.append(parts)
        return "Quantum had a busy week."

    monkeypatch.setattr(briefer.watch, "overview", overview)
    store.open_period("P", "a")
    store.save_issue("exp", "earlier", "a", "b", {"summary": "Not this period.", "papers": {}})
    assert briefing.write_overview({"exp": "Quantum"}, "P")
    [[part]] = asked
    assert part.exploration == "Quantum" and part.picked == ["New B"]
    assert store.periods()[0]["glance"] == "Quantum had a busy week."


def test_a_check_briefs_each_exploration_then_writes_the_overview(written, monkeypatch):
    exploration_id = sessions.save_session({"name": "Quantum", "exploration": {"threads": []}})["id"]
    found = dict(EXPLORATION, id=exploration_id)
    monkeypatch.setattr(watch, "watched", lambda: [found])
    monkeypatch.setattr(watch, "candidates", lambda *args, **options: SHORT)
    monkeypatch.setattr(watch, "shortlist", lambda exploration, candidates: candidates)
    monkeypatch.setattr(watch, "_summarized", lambda short: None)
    monkeypatch.setattr(sentinel, "pick", lambda *args: [sentinel.Pick(index=1, why="Yes.")])
    monkeypatch.setattr(briefer.watch, "overview", lambda parts: "The week.")
    watch.start_check(wait=True)
    status = watch.status()
    [shown] = status["briefings"]
    assert shown["exploration_name"] == "Quantum" and shown["picked"] == ["B"]
    [period] = status["periods"]
    assert period["glance"]["summary"] == "The week." and period["until"] is None
    assert shown["period"] == period["start"] and status["items"][0]["period"] == period["start"]
    assert "briefed" not in status["checking"] and "returned" not in shown


@pytest.fixture
def checks(monkeypatch):
    """What each check returns, set by the test: the windows it was asked for,
    and the papers it gives."""
    given = {"papers": SHORT, "windows": []}

    def candidates(exploration, since, until, related_from):
        given["windows"].append((since, until))
        known = store.known_papers(exploration["id"])
        return [each for each in given["papers"] if each["row"]["id"] not in known]

    monkeypatch.setattr(watch, "candidates", candidates)
    monkeypatch.setattr(watch, "shortlist", lambda exploration, found: found)
    monkeypatch.setattr(watch, "_summarized", lambda short: None)
    monkeypatch.setattr(sentinel, "pick", lambda target, reads, picks: [
        sentinel.Pick(index=index, why="Yes.") for index, read in enumerate(reads)
        if read.title == "New A"])
    monkeypatch.setattr(sentinel, "ready", lambda: True)
    monkeypatch.setattr(watch.config, "lookout", LookoutConfig(picks=5, every_days=1))
    return given


def test_a_daily_check_briefs_what_it_returned_whatever_its_dates(written, checks):
    """The 2026-12-29 check kept papers dated two days before, and a briefing
    with a window of its own, today alone, had nothing to read."""
    store.record_check("exp", "2026-12-20", "2026-12-28", 0)
    assert watch.check_exploration(EXPLORATION, datetime.date(2026, 12, 29)) == 1
    # Frontier is asked once, by the check; the briefing asks for nothing.
    assert checks["windows"] == [("2026-12-27", "2026-12-29")]
    _, papers, picked = written[0]
    assert [paper.id for paper in papers] == ["A", "B", "C"] and picked == {"A"}
    [kept] = store.issues()
    assert (kept["since"], kept["until"]) == ("2026-12-27", "2026-12-29")


def test_a_second_check_in_the_period_adds_to_its_briefing(written, checks):
    day = datetime.date(2026, 12, 29)
    watch.check_exploration(EXPLORATION, day)
    # Nothing it hasn't read: it stands, with no second call.
    watch.check_exploration(EXPLORATION, day)
    assert len(written) == 1
    checks["papers"] = [entry("D")]
    watch.check_exploration(EXPLORATION, day)
    assert [paper.id for paper in written[1][1]] == ["A", "D", "B", "C"]
    assert written[1][2] == {"A"}
    # Kept in an older shape, it is written again.
    store.save_issue("exp", "2026-12-29", "a", "b", {"summary": "Old.", "papers": {}})
    watch.check_exploration(EXPLORATION, day)
    assert len(written) == 3 and store.issues()[0]["shape"] == briefing.SHAPE


def test_the_next_period_doesnt_brief_the_same_papers_again(written, checks):
    """A check looks back two days, so what wasn't picked is returned again."""
    watch.check_exploration(EXPLORATION, datetime.date(2026, 12, 29))
    watch.check_exploration(EXPLORATION, datetime.date(2026, 12, 30))
    assert len(written) == 1
    checks["papers"] = [*SHORT, entry("D")]
    watch.check_exploration(EXPLORATION, datetime.date(2026, 12, 31))
    assert [paper.id for paper in written[1][1]] == ["D"]


def test_a_check_that_kept_papers_with_no_briefing_says_so(written, checks, monkeypatch, caplog):
    monkeypatch.setattr(briefer, "ready", lambda: False)
    watch.check_exploration(EXPLORATION, datetime.date(2026, 12, 29))
    assert "kept 1 paper(s) with no briefing" in caplog.text
    # With a model again, the period's next check briefs what was kept.
    monkeypatch.setattr(briefer, "ready", lambda: True)
    checks["papers"] = []
    watch.check_exploration(EXPLORATION, datetime.date(2026, 12, 29))
    assert [paper.id for paper in written[0][1]] == ["A"]


def test_deleting_a_message_hides_it_until_undone_or_news_comes(written, monkeypatch):
    """Delete is soft, as mail's (Patrick, 2026-12-26): hidden, not dismissed,
    so Undo brings it back; new picks in its period bring it back too."""
    store.add_items("exp", "Quantum", [{"paper": {"id": "A", "title": "A"}, "ties": [],
                                        "why": None}], "P")
    store.save_issue("exp", "P", "a", "b", {"summary": "S.", "papers": {}})
    assert store.delete_messages([("exp", "P")]) == 1
    assert store.items() == [] and store.issues()[0]["hidden"]
    # Rewritten in its period, it stays deleted.
    store.save_issue("exp", "P", "a", "c", {"summary": "S2.", "papers": {}})
    assert store.issues()[0]["hidden"]
    # A paper of a deleted message is still never found again.
    assert store.known_papers("exp") == {"A"}
    assert store.delete_messages([("exp", "P")], deleted=False) == 1
    assert [item["paper"]["id"] for item in store.items()] == ["A"]
    assert not store.issues()[0]["hidden"]
    # Deleted, then a check finds a new pick in the period: it's back.
    store.delete_messages([("exp", "P")])
    monkeypatch.setattr(watch.config, "lookout", LookoutConfig(picks=5))
    monkeypatch.setattr(watch, "current_period", lambda today=None: {"start": "P", "since": "a"})
    monkeypatch.setattr(watch, "candidates", lambda *args, **options: SHORT)
    monkeypatch.setattr(watch, "shortlist", lambda exploration, found: found)
    monkeypatch.setattr(watch, "_summarized", lambda short: None)
    monkeypatch.setattr(sentinel, "pick", lambda *args: [sentinel.Pick(index=1, why="Yes.")])
    watch.check_exploration(EXPLORATION, datetime.date(2026, 12, 22))
    assert {item["paper"]["id"] for item in store.items()} == {"A", "B"}
    assert not store.issues()[0]["hidden"]


def test_a_period_runs_its_length_and_check_now_inside_it_updates(written, monkeypatch):
    """Check now before the schedule's next check updates the period's issue;
    the first check after it ran out begins the next (Patrick, 2026-12-26)."""
    monkeypatch.setattr(watch.config, "lookout", LookoutConfig(picks=5))
    first = watch.current_period(datetime.date(2026, 12, 20))
    assert (first["start"], first["since"]) == ("2026-12-20", "2026-12-14")
    assert watch.current_period(datetime.date(2026, 12, 26))["start"] == "2026-12-20"
    assert watch.current_period(datetime.date(2026, 12, 27))["start"] == "2026-12-27"
    assert [period["start"] for period in store.periods()] == ["2026-12-27", "2026-12-20"]


def test_only_the_last_periods_are_kept():
    store.add_items("exp", "Quantum", [{"paper": {"id": "A", "title": "A"}, "ties": [],
                                        "why": None}], "2026-01-01")
    store.save_issue("exp", "2026-01-01", "a", "b", {"summary": "S.", "papers": {}})
    store.open_period("2026-01-01", "2025-12-26", keep=2)
    store.open_period("2026-01-08", "2026-01-02", keep=2)
    store.open_period("2026-01-15", "2026-01-09", keep=2)
    assert [period["start"] for period in store.periods()] == ["2026-01-15", "2026-01-08"]
    # The oldest's issue goes, and its finding is dismissed: never found again.
    assert store.issues() == [] and store.items() == []
    assert store.known_papers("exp") == {"A"}


def test_a_failed_news_line_keeps_the_news(written, monkeypatch):
    monkeypatch.setattr(news, "can_search", lambda: True)
    monkeypatch.setattr(news, "find", lambda target: [news.NewsItem(
        title="A", url="https://example.org/a", published="2026-12-18", source="Lab",
        note="N.", topic="Gates")])

    def down(*args):
        raise RuntimeError("the model is down")

    monkeypatch.setattr(briefer.watch, "news", down)
    briefing.write(EXPLORATION, "P", "2026-12-15", "2026-12-22", SHORT, [])
    [kept] = store.issues()
    assert kept["news"][0]["title"] == "A" and kept["news_summary"] is None


def test_a_card_stands_in_the_abstract_for_a_missing_tldr(written):
    long = {"row": {"id": "L", "title": "Long", "abstract": "word " * 100}, "provider": "s2"}
    card = briefing._card(long)
    assert card["tldr"].endswith("…") and len(card["tldr"]) <= briefing.SUMMARY_CHARS + 1


def test_the_picks_get_a_line_on_why_and_a_failed_one_none(written, monkeypatch):
    briefing.write(EXPLORATION, "P", "a", "b", SHORT,
                   [{"paper": {"id": "B", "title": "New B"}, "why": "It extends yours."}])
    assert store.issues()[0]["picks_summary"] == "Why: It extends yours."

    def down(*args):
        raise RuntimeError("the model is down")

    monkeypatch.setattr(briefer.watch, "picks", down)
    briefing.write(EXPLORATION, "P", "a", "b", SHORT,
                   [{"paper": {"id": "B", "title": "New B"}, "why": "It extends yours."}])
    kept = store.issues()[0]
    assert kept["picks_summary"] is None and kept["summary"]
