"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Skylab routes over the real app and, since v10.25.0, a real Jupyter server
(each test's ``skylab`` fixture is a folder of its own there): the note round
trip, the conflict a change made elsewhere raises, the folder actions,
locating an exploration's or paper's folder, each refusal's status code, and
the 409 every route answers while no server is set.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from curious_astronaut.services.skylab import workspace


def test_note_round_trip_and_tree(client, skylab):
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
    # The folder's server, for the breadcrumb (v10.25.0).
    assert tree["root_path"] == workspace.store().root_path()
    assert [entry["path"] for entry in tree["entries"]] == ["Untitled.md"]
    assert tree["truncated"] is False


def test_the_version_is_a_string_that_round_trips_exactly(client, skylab):
    # The regression: as a JSON number, a 19-digit nanosecond time is rounded
    # by the browser (past 2**53), so every save named a time the file never
    # had and was refused as a conflict.
    created = client.post("/api/skylab/notes", json={"name": "n"}).json
    assert isinstance(created["version"], str)
    # The server keeps times to the microsecond.
    assert abs(int(created["version"]) - (skylab / "n.md").stat().st_mtime_ns) <= 1000
    assert int(created["version"]) > 2**53  # what made a number unsafe

    first = client.put("/api/skylab/note", json={"path": "n.md", "content": "a", "version": created["version"]})
    second = client.put("/api/skylab/note", json={"path": "n.md", "content": "b", "version": first.json["version"]})
    assert (first.status_code, second.status_code) == (200, 200)


def test_a_version_sent_as_a_number_is_refused(client, skylab):
    created = client.post("/api/skylab/notes", json={"name": "n"}).json
    response = client.put(
        "/api/skylab/note", json={"path": "n.md", "content": "x", "version": int(created["version"])}
    )
    assert response.status_code == 400


def test_a_change_made_elsewhere_is_a_409_conflict(client, skylab):
    created = client.post("/api/skylab/notes", json={"name": "n"}).json
    path = skylab / "n.md"
    path.write_text("edited elsewhere")
    stale = str(int(created["version"]) - 1)

    response = client.put("/api/skylab/note", json={"path": "n.md", "content": "x", "version": stale})
    assert response.status_code == 409
    assert response.json["conflict"] is True
    assert abs(int(response.json["version"]) - path.stat().st_mtime_ns) <= 1000
    assert path.read_text() == "edited elsewhere"


def test_folder_rename_and_trash(client, skylab):

    assert client.post("/api/skylab/folders", json={"name": "Ideas"}).json == {"path": "Ideas"}
    assert client.post("/api/skylab/rename", json={"path": "Ideas", "name": "Thoughts"}).json == {
        "path": "Thoughts"
    }
    assert client.post("/api/skylab/trash", json={"path": "Thoughts"}).json == {"trashed": True}
    assert not (skylab / "Thoughts").exists()


def test_move_and_its_refusals(client, skylab):
    client.post("/api/skylab/folders", json={"name": "Box"})
    client.post("/api/skylab/notes", json={"name": "n"})
    assert client.post("/api/skylab/move", json={"path": "n.md", "to": "Box"}).json == {"path": "Box/n.md"}
    assert client.post("/api/skylab/move", json={"path": "Box", "to": "Box"}).status_code == 400
    assert client.post("/api/skylab/move", json={"path": "Box/n.md"}).status_code == 400
    client.post("/api/skylab/notes", json={"name": "n"})
    assert client.post("/api/skylab/move", json={"path": "n.md", "to": "Box"}).status_code == 409


def test_copy_and_its_refusals(client, skylab):
    client.post("/api/skylab/folders", json={"name": "Box"})
    client.post("/api/skylab/notes", json={"name": "n"})
    assert client.post("/api/skylab/copy", json={"path": "n.md", "to": "Box"}).json == {"path": "Box/n.md"}
    assert client.post("/api/skylab/copy", json={"path": "n.md", "to": ""}).json == {"path": "n 2.md"}
    assert client.post("/api/skylab/copy", json={"path": "Box", "to": "Box"}).status_code == 400
    assert client.post("/api/skylab/copy", json={"path": "n.md"}).status_code == 400
    assert client.post("/api/skylab/copy", json={"path": "gone.md", "to": ""}).status_code == 404


def test_locate_makes_the_papers_folder(client, skylab):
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


def test_locate_makes_a_library_sources_folder(client, skylab):
    """2026-12-22: ``{source}`` instead of an exploration."""
    body = {"source": {"id": "book1", "title": "Sutton & Barto"}}
    assert client.post("/api/skylab/locate", json=body).json == {"path": "Library/Sutton & Barto"}


def test_refusals_map_to_status_codes(client, skylab):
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


def test_chats_names_the_explorations_that_asked_about_a_file(client, skylab):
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


def test_chats_names_the_exploration_a_file_was_made_in(client, skylab):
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


def test_paper_names_the_paper_a_files_folder_belongs_to(client, skylab):
    """GET /api/skylab/paper (v9.21.0): what Nova's section links open."""
    from curious_astronaut.services.skylab import workspace

    folder = workspace.locate("exp-1", "RL", "p1", "Playing Atari", paper_ref="1312.5602")
    response = client.get("/api/skylab/paper", query_string={"path": f"{folder}/notes.md"})
    assert response.get_json() == {
        "paper": {"id": "p1", "ref": "1312.5602", "title": "Playing Atari", "exploration": "exp-1"}
    }
    assert client.get("/api/skylab/paper", query_string={"path": "loose.md"}).get_json() == {"paper": None}
    assert client.get("/api/skylab/paper").status_code == 400


def test_rename_and_move_carry_the_chats_asked_beside_a_file(client, skylab):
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


def test_without_a_server_every_route_says_where_to_set_one(client):
    # No ``skylab`` fixture: the isolation leaves no server set.
    for response in (
        client.get("/api/skylab/tree"),
        client.get("/api/skylab/note", query_string={"path": "n.md"}),
        client.post("/api/skylab/notes", json={}),
        client.post("/api/skylab/locate", json={"exploration": {"id": "e", "name": "E"}}),
    ):
        assert response.status_code == 409
        assert response.json["noServer"] is True and "Settings" in response.json["error"]
    # What only lends context to Nova degrades instead.
    assert client.get("/api/skylab/paper", query_string={"path": "n.md"}).json == {"paper": None}


# --- Continue in Skylab (the hand-off, 2026-12-27) ---------------------------


def test_handoff_makes_the_papers_folder_and_a_new_notebook(client, skylab):
    body = {
        "exploration": {"id": "exp-1", "name": "Deep RL"},
        "paper": {"id": "p1", "title": "Playing Atari with Deep RL"},
        "notebook": "dqn-loss.ipynb",
    }
    first = client.post("/api/skylab/handoff", json=body).json
    assert first == {"path": "Deep RL/Playing Atari with Deep RL/dqn-loss.ipynb", "created": True}
    # The second click lands on the notebook the first one made.
    assert client.post("/api/skylab/handoff", json=body).json == {**first, "created": False}


def test_handoff_finds_a_notebook_by_its_name_below_the_folder(client, skylab):
    folder = workspace.locate("exp-1", "Deep RL", "p1", "DQN")
    sub = workspace.create_folder(folder, "old")
    workspace.create_notebook(sub, "Try")
    body = {"exploration": {"id": "exp-1"}, "paper": {"id": "p1"}, "notebook": "try"}
    assert client.post("/api/skylab/handoff", json=body).json == {"path": f"{sub}/Try.ipynb", "created": False}


def test_handoff_without_a_paper_or_an_exploration(client, skylab):
    exploration = {"exploration": {"id": "exp-1", "name": "Deep RL"}, "notebook": "scratch"}
    assert client.post("/api/skylab/handoff", json=exploration).json["path"] == "Deep RL/scratch.ipynb"
    assert client.post("/api/skylab/handoff", json={"notebook": "top"}).json["path"] == "top.ipynb"
    source = {"source": {"id": "book1", "title": "Sutton & Barto"}, "notebook": "td"}
    assert client.post("/api/skylab/handoff", json=source).json["path"] == "Library/Sutton & Barto/td.ipynb"
    assert client.post("/api/skylab/handoff", json={}).status_code == 400
