"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Pins (services/watch/pins): only the pins are watched once any is set; a
pinned exploration however old, with every paper, its inner pins cleared;
pinned papers narrowing an exploration; pinning every paper pins the
exploration, and unpinning one under it keeps the rest; stale pins dropped;
Clear all; the Watching listing; and what can't be pinned (sources, for
now).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import time

import pytest

from curious_astronaut.services import watch
from curious_astronaut.services.watch import pins
from curious_astronaut.storage import sessions
from curious_astronaut.storage import watch as store

DAY = 86400


def paper_thread(paper_id: str, title: str) -> dict:
    """A paper thread as the frontend saves it."""
    return {"id": f"t-{paper_id}", "title": title, "identity": f"s2:{paper_id}",
            "data": {"provider": "s2", "graph_ref": {"seed": {"id": paper_id, "title": title}}}}


def save(name: str, threads: list[dict]) -> str:
    """Save an exploration; its id."""
    return sessions.save_session({"name": name, "exploration": {"threads": threads}})["id"]


def watched_papers() -> dict[str, list[str]]:
    """What Sentinel watches: exploration name → paper ids."""
    return {each["name"]: [entry["paper"]["id"] for entry in each["papers"]]
            for each in watch.watched()}


@pytest.fixture
def two():
    """Two explorations, two papers in the first."""
    first = save("Deep RL", [paper_thread("A", "Atari"), paper_thread("B", "Rainbow")])
    second = save("Diffusion", [paper_thread("C", "DDPM")])
    return first, second


def test_without_pins_every_recent_exploration_is_watched(two):
    assert watched_papers() == {"Deep RL": ["A", "B"], "Diffusion": ["C"]}
    assert pins.watched() is None


def test_with_a_pin_only_the_pins_are_watched(two):
    first, _ = two
    pins.pin(first, "exploration")
    assert watched_papers() == {"Deep RL": ["A", "B"]}


def test_pinned_papers_narrow_their_exploration(two):
    first, second = two
    pins.pin(first, "paper", "t-B")
    pins.pin(second, "exploration")
    assert watched_papers() == {"Deep RL": ["B"], "Diffusion": ["C"]}


def test_a_pinned_exploration_is_watched_however_old(two, monkeypatch):
    first, _ = two
    pins.pin(first, "exploration")
    later = time.time() + 400 * DAY
    monkeypatch.setattr(watch.time, "time", lambda: later)
    assert watched_papers() == {"Deep RL": ["A", "B"]}


def test_a_pin_whose_paper_left_is_dropped(two):
    first, _ = two
    pins.pin(first, "paper", "t-A")
    sessions.save_session({"name": "Deep RL", "exploration": {
        "threads": [paper_thread("B", "Rainbow")]}}, session_id=first)
    assert watched_papers() == {}
    assert store.pins() == []


def test_what_isnt_there_cant_be_pinned(two):
    first, _ = two
    with pytest.raises(pins.PinError):
        pins.pin("gone", "exploration")
    with pytest.raises(pins.PinError):
        pins.pin(first, "paper", "t-Z")
    with pytest.raises(pins.PinError):
        pins.pin(first, "source", "nowhere")  # not sources, for now
    with pytest.raises(pins.PinError):
        pins.pin(first, "chat", "g")


def test_the_listing_marks_what_is_pinned_and_watched(two):
    first, second = two
    assert pins.listing(30)["mode"] == "recent"
    pins.pin(first, "paper", "t-A")
    listing = pins.listing(30)
    assert listing["mode"] == "pins"
    deep, diffusion = sorted(listing["explorations"], key=lambda each: each["name"])
    assert [(paper["title"], paper["pinned"], paper["watched"]) for paper in deep["papers"]] \
        == [("Atari", True, True), ("Rainbow", False, False)]
    assert deep["watched"] and not diffusion["watched"]


def test_unpinning_the_last_pin_watches_every_recent_exploration_again(two):
    first, _ = two
    pins.pin(first, "exploration")
    assert pins.unpin(first, "exploration")
    assert watched_papers() == {"Deep RL": ["A", "B"], "Diffusion": ["C"]}


def test_a_deleted_explorations_pins_go_with_it(two):
    first, _ = two
    pins.pin(first, "exploration")
    store.forget({first})
    assert store.pins() == []


def test_pinning_everything_inside_pins_the_exploration(two):
    first, _ = two
    made = pins.pin(first, "paper", "t-A")
    assert made["kind"] == "paper"
    made = pins.pin(first, "paper", "t-B")
    assert made["kind"] == "exploration"
    assert [(each["kind"], each["ref"]) for each in store.pins()] == [("exploration", "")]


def test_unpinning_an_exploration_clears_everything_in_it(two):
    first, _ = two
    pins.pin(first, "paper", "t-A")
    store.pin(first, "exploration", "", "Deep RL")
    pins.unpin(first, "exploration")
    assert store.pins() == []


def test_unpinning_one_paper_under_a_pinned_exploration_keeps_the_rest(two):
    first, _ = two
    pins.pin(first, "exploration")
    assert pins.unpin(first, "paper", "t-A")
    assert [(each["kind"], each["ref"]) for each in store.pins()] == [("paper", "t-B")]
    assert watched_papers() == {"Deep RL": ["B"]}


def test_pinning_an_exploration_clears_its_paper_pins(two):
    first, _ = two
    pins.pin(first, "paper", "t-A")
    pins.pin(first, "exploration")
    assert [each["kind"] for each in store.pins()] == ["exploration"]
    (entry, _other) = sorted(pins.listing(30)["explorations"], key=lambda each: each["name"])
    assert [(paper["pinned"], paper["inherited"], paper["watched"])
            for paper in entry["papers"]] == [(False, True, True), (False, True, True)]


def test_clear_all_takes_every_pin(two):
    first, second = two
    pins.pin(first, "paper", "t-A")
    pins.pin(second, "exploration")
    assert pins.clear() == 2
    assert watched_papers() == {"Deep RL": ["A", "B"], "Diffusion": ["C"]}


def test_deleting_a_message_takes_its_findings_out_of_the_inbox():
    store.add_items("exp", "Deep RL", [
        {"paper": {"id": "A", "title": "New A"}, "ties": [], "why": None},
        {"paper": {"id": "B", "title": "New B"}, "ties": [], "why": None}], "P")
    store.add_items("other", "Diffusion", [
        {"paper": {"id": "C", "title": "New C"}, "ties": [], "why": None}], "P")
    assert store.delete_messages([("exp", "P")]) == 2
    assert [item["paper"]["id"] for item in store.items()] == ["C"]


def test_a_source_pinned_before_is_left_out(two):
    first, _ = two
    store.pin(first, "source", "src", "My notes")
    assert store.pins() == []
    assert pins.listing(30)["mode"] == "recent"
