"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Skylab routes over the real app and a temporary workspace: the note round
trip, the conflict a change on disk raises, the folder actions, locating an
exploration's or paper's folder, and each refusal's status code.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from pathlib import Path

from curious_astronaut.services.skylab import workspace


def test_note_round_trip_and_tree(client):
    created = client.post("/api/skylab/notes", json={}).json
    assert created["path"] == "Untitled.md"

    saved = client.put(
        "/api/skylab/note",
        json={"path": "Untitled.md", "content": "# Notes", "version": created["version"]},
    ).json
    assert saved["content"] == "# Notes"

    read = client.get("/api/skylab/note", query_string={"path": "Untitled.md"}).json
    assert read == saved

    tree = client.get("/api/skylab/tree").json
    # The folder on disk too, whole, for the breadcrumb's copy (v9.21.0).
    from curious_astronaut.services.skylab import workspace

    assert tree["root_path"] == str(workspace.root())
    assert [entry["path"] for entry in tree["entries"]] == ["Untitled.md"]
    assert tree["truncated"] is False


def test_the_version_is_a_string_that_round_trips_exactly(client):
    # The regression: as a JSON number, a 19-digit nanosecond time is rounded
    # by the browser (past 2**53), so every save named a time the file never
    # had and was refused as a conflict.
    created = client.post("/api/skylab/notes", json={"name": "n"}).json
    assert isinstance(created["version"], str)
    assert int(created["version"]) == (workspace.root() / "n.md").stat().st_mtime_ns
    assert int(created["version"]) > 2**53  # what made a number unsafe

    first = client.put("/api/skylab/note", json={"path": "n.md", "content": "a", "version": created["version"]})
    second = client.put("/api/skylab/note", json={"path": "n.md", "content": "b", "version": first.json["version"]})
    assert (first.status_code, second.status_code) == (200, 200)


def test_a_version_sent_as_a_number_is_refused(client):
    created = client.post("/api/skylab/notes", json={"name": "n"}).json
    response = client.put(
        "/api/skylab/note", json={"path": "n.md", "content": "x", "version": int(created["version"])}
    )
    assert response.status_code == 400


def test_a_change_on_disk_is_a_409_conflict(client):
    created = client.post("/api/skylab/notes", json={"name": "n"}).json
    path = workspace.root() / "n.md"
    path.write_text("edited elsewhere")
    stale = str(int(created["version"]) - 1)

    response = client.put("/api/skylab/note", json={"path": "n.md", "content": "x", "version": stale})
    assert response.status_code == 409
    assert response.json["conflict"] is True
    assert response.json["version"] == str(path.stat().st_mtime_ns)
    assert path.read_text() == "edited elsewhere"


def test_folder_rename_and_trash(client, monkeypatch):
    sent: list[str] = []
    monkeypatch.setattr(workspace, "send2trash", lambda path: sent.append(Path(path).name))

    assert client.post("/api/skylab/folders", json={"name": "Ideas"}).json == {"path": "Ideas"}
    assert client.post("/api/skylab/rename", json={"path": "Ideas", "name": "Thoughts"}).json == {
        "path": "Thoughts"
    }
    assert client.post("/api/skylab/trash", json={"path": "Thoughts"}).json == {"trashed": True}
    assert sent == ["Thoughts"]


def test_move_and_its_refusals(client):
    client.post("/api/skylab/folders", json={"name": "Box"})
    client.post("/api/skylab/notes", json={"name": "n"})
    assert client.post("/api/skylab/move", json={"path": "n.md", "to": "Box"}).json == {"path": "Box/n.md"}
    assert client.post("/api/skylab/move", json={"path": "Box", "to": "Box"}).status_code == 400
    assert client.post("/api/skylab/move", json={"path": "Box/n.md"}).status_code == 400
    client.post("/api/skylab/notes", json={"name": "n"})
    assert client.post("/api/skylab/move", json={"path": "n.md", "to": "Box"}).status_code == 409


def test_copy_and_its_refusals(client):
    client.post("/api/skylab/folders", json={"name": "Box"})
    client.post("/api/skylab/notes", json={"name": "n"})
    assert client.post("/api/skylab/copy", json={"path": "n.md", "to": "Box"}).json == {"path": "Box/n.md"}
    assert client.post("/api/skylab/copy", json={"path": "n.md", "to": ""}).json == {"path": "n 2.md"}
    assert client.post("/api/skylab/copy", json={"path": "Box", "to": "Box"}).status_code == 400
    assert client.post("/api/skylab/copy", json={"path": "n.md"}).status_code == 400
    assert client.post("/api/skylab/copy", json={"path": "gone.md", "to": ""}).status_code == 404


def test_locate_makes_the_papers_folder(client):
    body = {
        "exploration": {"id": "exp-1", "name": "Deep RL"},
        "paper": {"id": "p1", "title": "Playing Atari with Deep RL"},
    }
    assert client.post("/api/skylab/locate", json=body).json == {
        "path": "Deep RL/Playing Atari with Deep RL"
    }
    assert client.post("/api/skylab/locate", json={"exploration": {"id": "exp-1"}}).json == {
        "path": "Deep RL"
    }


def test_locate_makes_a_library_sources_folder(client):
    """2026-12-22: ``{source}`` instead of an exploration."""
    body = {"source": {"id": "book1", "title": "Sutton & Barto"}}
    assert client.post("/api/skylab/locate", json=body).json == {"path": "Library/Sutton & Barto"}


def test_refusals_map_to_status_codes(client):
    assert client.get("/api/skylab/note", query_string={"path": "../x.md"}).status_code == 400
    assert client.get("/api/skylab/note", query_string={"path": "gone.md"}).status_code == 404
    assert client.put("/api/skylab/note", json={"path": "x.md"}).status_code == 400
    assert client.post("/api/skylab/rename", json={"path": "x.md"}).status_code == 400
    assert client.post("/api/skylab/trash", json={}).status_code == 400
    assert client.post("/api/skylab/locate", json={}).status_code == 400

    client.post("/api/skylab/notes", json={"name": "a"})
    client.post("/api/skylab/notes", json={"name": "b"})
    taken = client.post("/api/skylab/rename", json={"path": "a.md", "name": "b"})
    assert taken.status_code == 409


def test_chats_names_the_explorations_that_asked_about_a_file(client):
    """GET /api/skylab/chats (v9.21.0): where a file's chats with Nova are."""
    from curious_astronaut.storage import sessions

    saved = sessions.save_session(
        {
            "name": "Deep RL",
            "chat": [{"role": "user", "text": "why?", "tag": {"tool": "skylab", "path": "RL/n.md"}}],
        }
    )
    response = client.get("/api/skylab/chats", query_string={"path": "RL/n.md"})
    assert response.get_json() == {
        "explorations": [{"id": saved["id"], "name": "Deep RL", "questions": 1, "chat": None}],
        # A file at the top of no exploration's folder was made in none.
        "home": None,
    }
    assert client.get("/api/skylab/chats").status_code == 400


def test_chats_names_the_exploration_a_file_was_made_in(client):
    """The banner over a file says where it was made: its folder's exploration."""
    from curious_astronaut.services.skylab import workspace
    from curious_astronaut.storage import sessions

    saved = sessions.save_session({"name": "Deep RL"})
    paper = workspace.locate(saved["id"], "Deep RL", "p1", "Playing Atari")
    workspace.write_note(f"{paper}/dqn.ipynb", '{"cells": [], "metadata": {}}', None)
    folder = workspace.locate(saved["id"], "Deep RL")
    workspace.write_note(f"{folder}/n.md", "x", None)
    for file in (f"{paper}/dqn.ipynb", f"{folder}/n.md"):
        home = client.get("/api/skylab/chats", query_string={"path": file}).get_json()["home"]
        assert home == {"id": saved["id"], "name": "Deep RL", "chat": None}


def test_paper_names_the_paper_a_files_folder_belongs_to(client):
    """GET /api/skylab/paper (v9.21.0): what Nova's section links open."""
    from curious_astronaut.services.skylab import workspace

    folder = workspace.locate("exp-1", "RL", "p1", "Playing Atari", paper_ref="1312.5602")
    response = client.get("/api/skylab/paper", query_string={"path": f"{folder}/notes.md"})
    assert response.get_json() == {
        "paper": {"id": "p1", "ref": "1312.5602", "title": "Playing Atari", "exploration": "exp-1"}
    }
    assert client.get("/api/skylab/paper", query_string={"path": "loose.md"}).get_json() == {"paper": None}
    assert client.get("/api/skylab/paper").status_code == 400


def test_rename_and_move_carry_the_chats_asked_beside_a_file(client):
    """v9.21.0: the routes follow the file in the saved chats."""
    from curious_astronaut.services.skylab import workspace
    from curious_astronaut.storage import sessions

    workspace.create_folder("", "RL")
    workspace.write_note("RL/n.md", "x", None)
    saved = sessions.save_session(
        {"name": "E", "chat": [{"role": "user", "text": "?", "tag": {"tool": "skylab", "path": "RL/n.md"}}]}
    )
    renamed = client.post("/api/skylab/rename", json={"path": "RL/n.md", "name": "notes"}).get_json()["path"]
    assert sessions.get_session(saved["id"])["data"]["chat"][0]["tag"]["path"] == renamed == "RL/notes.md"
    moved = client.post("/api/skylab/move", json={"path": renamed, "to": ""}).get_json()["path"]
    assert sessions.get_session(saved["id"])["data"]["chat"][0]["tag"]["path"] == moved == "notes.md"
