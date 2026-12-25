"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The watch routes (routes/watch.py): the inbox, Check now, read and dismiss.
The check itself is stubbed.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from curious_astronaut.routes import watch as route
from curious_astronaut.storage import sessions
from curious_astronaut.storage import watch as store


def test_the_inbox_check_now_read_and_dismiss(client, monkeypatch):
    started = []
    monkeypatch.setattr(route.watch, "start_check", lambda: started.append(1) or len(started) == 1)
    # A saved exploration: the inbox forgets findings of one that's gone.
    exploration = sessions.save_session({"name": "Quantum", "exploration": {"threads": []}})["id"]
    store.add_items(exploration, "Quantum", [
        {"paper": {"id": "A", "title": "A"}, "ties": ["Seed"], "why": "Matters."},
        {"paper": {"id": "B", "title": "B"}, "ties": ["Seed"], "why": None}])
    inbox = client.get("/api/watch").get_json()
    assert inbox["unread"] == 2 and len(inbox["items"]) == 2
    assert client.post("/api/watch/check").status_code == 202
    second = client.post("/api/watch/check")
    assert second.status_code == 409 and "already" in second.get_json()["error"]
    monkeypatch.setattr(route.watch, "stop_check", lambda: False)
    assert client.post("/api/watch/check/stop").status_code == 409
    monkeypatch.setattr(route.watch, "stop_check", lambda: True)
    assert client.post("/api/watch/check/stop").status_code == 202
    first = inbox["items"][0]["id"]
    assert client.post("/api/watch/read", json={"ids": "nope"}).status_code == 400
    assert client.post("/api/watch/read", json={"ids": []}).get_json() == {"marked": 0}
    assert client.post("/api/watch/read", json={"ids": [first]}).get_json() == {"marked": 1}
    assert client.get("/api/watch").get_json()["unread"] == 1
    assert client.post("/api/watch/read").get_json() == {"marked": 1}
    assert client.delete(f"/api/watch/items/{first}").status_code == 204
    assert client.delete("/api/watch/items/nope").status_code == 404
    assert len(client.get("/api/watch").get_json()["items"]) == 1


def test_being_seen_answers_with_welcome_back_or_null(client, monkeypatch):
    monkeypatch.setattr(route.welcome, "seen", lambda: None)
    assert client.post("/api/watch/seen").get_json() == {"welcome": None}
    monkeypatch.setattr(route.welcome, "seen", lambda: {"away_days": 4})
    assert client.post("/api/watch/seen").get_json() == {"welcome": {"away_days": 4}}


def test_pins_are_set_and_taken_away(client):
    from curious_astronaut.storage import sessions
    exploration = sessions.save_session({"name": "Deep RL", "exploration": {"threads": []}})["id"]
    made = client.post("/api/watch/pins", json={"exploration_id": exploration,
                                                "kind": "exploration"})
    assert made.status_code == 200
    assert made.get_json()["pins"] == [{"exploration_id": exploration, "kind": "exploration",
                                        "ref": ""}]
    assert client.get("/api/watch").get_json()["pins"] == made.get_json()["pins"]
    assert client.get("/api/watch/watching").get_json()["mode"] == "pins"
    gone = client.delete("/api/watch/pins", json={"exploration_id": exploration,
                                                  "kind": "exploration"})
    assert gone.get_json() == {"pins": []}


def test_a_bad_or_missing_pin_is_refused(client):
    assert client.post("/api/watch/pins", json={"kind": "exploration"}).status_code == 400
    assert client.post("/api/watch/pins", json={"exploration_id": "x",
                                                "kind": "paper"}).status_code == 400
    assert client.post("/api/watch/pins", json={"exploration_id": "gone",
                                                "kind": "exploration"}).status_code == 404


def test_clear_all_empties_the_inbox_and_the_pins(client):
    from curious_astronaut.storage import sessions
    store.add_items("exp", "Deep RL", [{"paper": {"id": "A", "title": "New A"}, "ties": [],
                                        "why": None}])
    assert client.delete("/api/watch/items").get_json() == {"cleared": 1}
    exploration = sessions.save_session({"name": "Deep RL", "exploration": {"threads": []}})["id"]
    client.post("/api/watch/pins", json={"exploration_id": exploration, "kind": "exploration"})
    assert client.delete("/api/watch/pins", json={"all": True}).get_json() == {"pins": []}
