"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The skills routes over the real app and a temporary folder: the add, list,
save, switch and Trash round trip, and each refusal's status code.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from pathlib import Path

from curious_astronaut.services.skills import store


def test_add_list_save_switch_and_trash(client, monkeypatch):
    created = client.post("/api/skills", json={"text": "Be brief.", "name": "Brief"})
    assert created.status_code == 201
    skill = created.json
    assert isinstance(skill["version"], str)

    listed = client.get("/api/skills").json
    assert listed["folder_path"] == str(store.root())
    assert listed["max_chars"] == store.MAX_BODY_CHARS
    assert [entry["id"] for entry in listed["skills"]] == ["brief"]

    saved = client.put(
        "/api/skills/brief", json={"name": "Brief", "body": "Briefer.", "version": skill["version"]}
    )
    assert saved.json["body"] == "Briefer."

    switched = client.post("/api/skills/brief/enabled", json={"enabled": False})
    assert switched.json["enabled"] is False

    sent: list[str] = []
    monkeypatch.setattr(store, "send2trash", lambda path: sent.append(Path(path).name))
    assert client.delete("/api/skills/brief").json == {"ok": True}
    assert sent == ["brief.md"]


def test_refusals_carry_their_status(client):
    assert client.post("/api/skills", json={}).status_code == 400
    assert client.post("/api/skills", json={"text": "  "}).status_code == 400
    assert client.post("/api/skills/missing/enabled", json={"enabled": True}).status_code == 404
    assert client.post("/api/skills/missing/enabled", json={"enabled": "yes"}).status_code == 400
    assert client.put("/api/skills/missing", json={"name": "x"}).status_code == 400

    skill = client.post("/api/skills", json={"text": "Old.", "name": "A"}).json
    (store.root() / "a.md").write_text("Edited elsewhere.")
    stale = client.put("/api/skills/a", json={"name": "A", "body": "Mine.", "version": "1"})
    assert stale.status_code == 409
    assert skill["id"] == "a"
