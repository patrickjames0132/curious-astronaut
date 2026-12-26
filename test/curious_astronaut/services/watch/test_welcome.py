"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Welcome back (services/watch/welcome): the app's last-seen time, the three
days away, the explorations used last and where the reader stopped in each
(the card on screen, an open lesson, an unanswered question, a failed
notebook), what's new since and elsewhere, and the step to start with, by
the fixed order or Nova's recap with its fallback. Sentinel's call is
stubbed; no network.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import time

import pytest

from curious_astronaut.agents.orchestrators import briefer, sentinel
from curious_astronaut.services.watch import welcome
from curious_astronaut.storage import sessions
from curious_astronaut.storage import watch as store

DAY = 86400
NOW = 1_800_000_000.0


@pytest.fixture(autouse=True)
def keyless(monkeypatch):
    """No model unless a test says so; no Skylab folders."""
    monkeypatch.setattr(sentinel, "ready", lambda: False)
    monkeypatch.setattr(welcome.workspace, "folders_of", lambda exploration_id: [])


def save(threads: list[dict], active: str, name: str = "Deep RL") -> str:
    """Save an exploration with these threads, ``active`` on screen; its id."""
    return sessions.save_session({"name": name, "exploration": {
        "version": 1, "activeThreadId": active, "threads": threads}})["id"]


PAPER = {"id": "p1", "title": "Playing Atari", "identity": "s2:1", "tool": "reader",
         "data": {}, "knowledge": {"openId": "n2", "nodes": {"n2": {"title": "Q-learning"}}}}
CHAT = {"id": "c1", "title": "Reward shaping", "identity": None,
        "data": {"chat": [{"role": "assistant", "text": "Hello"},
                          {"role": "user", "text": "Why does shaping help?"}]}}


def test_the_app_says_when_it_was_last_seen():
    assert store.seen(NOW) is None
    assert store.seen(NOW + DAY) == NOW
    assert store.seen(NOW + 2 * DAY) == NOW + DAY


def test_the_first_time_or_a_recent_return_says_nothing():
    save([PAPER], "p1")
    assert welcome.seen(NOW) is None
    assert welcome.seen(NOW + 2 * DAY) is None


def test_three_days_away_tells_where_the_reader_stopped():
    exploration = save([PAPER, CHAT], "p1")
    found = welcome.build(NOW - 4 * DAY, NOW)
    assert found["away_days"] == 4 and found["recap"] is None
    (part,) = found["explorations"]
    assert part["name"] == "Deep RL" and part["exploration_id"] == exploration
    assert [place["kind"] for place in part["stopped"]] == ["reading", "lesson", "question"]
    assert part["stopped"][0]["text"] == "You were exploring “Playing Atari”, in the Reader."
    assert part["stopped"][0]["action"] == {"kind": "thread", "exploration_id": exploration,
                                            "thread_id": "p1", "tool": "reader"}
    assert part["stopped"][1]["action"]["tool"] == "knowledge"
    assert "Why does shaping help?" in part["stopped"][2]["text"]
    # The fixed order: an unanswered question first, its exploration named.
    assert found["next"] == {
        "text": "your question “Why does shaping help?”, in “Deep RL”.",
        "action": {"kind": "thread", "exploration_id": exploration, "thread_id": "c1"},
        "by": "rules"}


def test_the_explorations_used_last_are_covered_and_new_papers_elsewhere_noted():
    older = save([PAPER], "p1", name="Old one")
    for index in range(welcome.RECENT):
        save([PAPER], "p1", name=f"Recent {index}")
    store.add_items(older, "Old one", [
        {"paper": {"id": "A", "title": "New A"}, "ties": ["Playing Atari"], "why": "W"}])
    now = time.time()
    found = welcome.build(now - 5 * DAY, now + 1)
    assert len(found["explorations"]) == welcome.RECENT
    assert "Old one" not in [part["name"] for part in found["explorations"]]
    assert found["elsewhere"] == [{"exploration_id": older, "name": "Old one", "count": 1}]


def test_new_papers_since_the_last_visit_come_before_the_lesson():
    exploration = save([PAPER], "p1")
    store.add_items(exploration, "Deep RL", [
        {"paper": {"id": "A", "title": "New A"}, "ties": ["Playing Atari"], "why": "W"}])
    now = time.time()
    found = welcome.build(now - 5 * DAY, now)
    assert found["explorations"][0]["new"] == {"count": 1, "titles": ["New A"]}
    assert found["next"]["action"] == {"kind": "inbox"}
    # Found before the reader was last here: not new.
    assert welcome.build(now + 1, now + 4 * DAY)["explorations"][0]["new"]["count"] == 0


def test_a_failed_notebook_is_found_in_the_explorations_folders(monkeypatch, tmp_path):
    folder = tmp_path / "Deep RL"
    folder.mkdir()
    (folder / "ok.ipynb").write_text(json.dumps({"cells": [
        {"cell_type": "code", "outputs": [{"output_type": "stream", "text": "fine"}]}]}))
    (folder / "broken.ipynb").write_text(json.dumps({"cells": [
        {"cell_type": "code", "outputs": [{"output_type": "error", "ename": "KeyError"}]}]}))
    monkeypatch.setattr(welcome.workspace, "folders_of", lambda exploration_id: [folder])
    monkeypatch.setattr(welcome.workspace, "relative_to_root",
                        lambda path: f"Deep RL/{path.name}")
    save([PAPER], "p1")
    found = welcome.build(NOW - 3 * DAY, NOW)
    (notebook,) = [place for place in found["explorations"][0]["stopped"]
                   if place["kind"] == "notebook"]
    assert notebook["action"] == {"kind": "notebook", "path": "Deep RL/broken.ipynb"}
    assert "broken.ipynb" in notebook["text"]


def test_nova_writes_the_recap_and_chooses_the_step(monkeypatch):
    monkeypatch.setattr(sentinel, "ready", lambda: True)
    asked = []

    def choose(back, steps, agent_id):
        asked.append((back, steps))
        return briefer.welcome.Choice(index=1, line="You left off in the Reader; go back.")

    monkeypatch.setattr(briefer.welcome, "choose", choose)
    exploration = save([PAPER], "p1")
    found = welcome.build(NOW - 3 * DAY, NOW)
    assert found["recap"] == "You left off in the Reader; go back."
    assert found["next"] == {"text": "“Playing Atari”, in the Reader, in “Deep RL”.",
                             "action": {"kind": "thread", "exploration_id": exploration,
                                        "thread_id": "p1", "tool": "reader"}, "by": "nova"}
    back, steps = asked[0]
    assert back.away_days == 3 and back.places[0].exploration == "Deep RL"
    assert [step.text for step in steps] == [
        "the lesson on “Q-learning”, in “Deep RL”",
        "“Playing Atari”, in the Reader, in “Deep RL”"]


def test_when_novas_call_fails_the_fixed_order_stands(monkeypatch):
    monkeypatch.setattr(sentinel, "ready", lambda: True)

    def choose(back, steps, agent_id):
        raise RuntimeError("no credits")

    monkeypatch.setattr(briefer.welcome, "choose", choose)
    save([PAPER], "p1")
    found = welcome.build(NOW - 3 * DAY, NOW)
    assert found["next"]["by"] == "rules" and found["recap"] is None


def test_nova_choosing_a_step_it_wasnt_given_is_refused():
    draft = briefer.welcome.Draft(number=4, recap="Something")
    assert briefer.welcome.verify(draft, 3) is None
    kept = briefer.welcome.verify(briefer.welcome.Draft(number=2, recap="  Go   on. "), 3)
    assert kept == briefer.welcome.Choice(index=1, line="Go on.")


def test_a_chat_on_screen_is_where_the_reader_was():
    save([PAPER, CHAT], "c1")
    found = welcome.build(NOW - 3 * DAY, NOW)
    assert found["explorations"][0]["stopped"][0]["text"] == "You were in the chat “Reward shaping”."


def test_what_the_reader_did_is_summed_up_plainly(monkeypatch, tmp_path):
    folder = tmp_path / "Deep RL"
    folder.mkdir()
    (folder / "notes.md").write_text("# Notes")
    monkeypatch.setattr(welcome.workspace, "folders_of", lambda exploration_id: [folder])
    second = {"id": "p2", "title": "Rainbow", "identity": "s2:2", "data": {}}
    save([PAPER, second, CHAT], "p1")
    (part,) = welcome.build(NOW - 3 * DAY, NOW)["explorations"]
    assert part["summary"] is None
    assert part["facts"] == [
        "2 papers open: “Playing Atari”, “Rainbow”.",
        "Chat: “Reward shaping”.",
        "You last asked “Why does shaping help?”.",
        "Course on “Playing Atari”: 0 of 1 lessons opened.",
        "In Skylab, edited last: “notes.md”.",
    ]


def test_novas_summaries_go_to_their_explorations(monkeypatch):
    monkeypatch.setattr(sentinel, "ready", lambda: True)
    monkeypatch.setattr(briefer.welcome, "choose", lambda back, steps, agent_id: briefer.welcome.Choice(
        index=0, line="Recap.", summaries={0: "You were deep in Atari."}))
    save([PAPER], "p1")
    (part,) = welcome.build(NOW - 3 * DAY, NOW)["explorations"]
    assert part["summary"] == "You were deep in Atari."


def test_a_summary_for_an_exploration_it_wasnt_given_is_dropped():
    draft = briefer.welcome.Draft(recap="Recap.", number=1, summaries=[
        briefer.welcome.Summary(exploration_number=1, text=" One. "),
        briefer.welcome.Summary(exploration_number=3, text="Nowhere.")])
    assert briefer.welcome.verify(draft, 1, 2).summaries == {0: "One."}
