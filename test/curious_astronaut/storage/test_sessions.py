"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
storage.sessions: the durable exploration store (conversation + graph reference).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import sqlite3

from curious_astronaut.config import config
from curious_astronaut.storage import sessions


def _touch(session_id: str, updated_at: float) -> None:
    """Force a session's updated_at directly, to make list ordering deterministic."""
    conn = sqlite3.connect(config.storage.sessions_db)
    conn.execute(
        "UPDATE saved_sessions SET updated_at = ? WHERE id = ?", (updated_at, session_id)
    )
    conn.commit()
    conn.close()


def _payload(**overrides) -> dict:
    """A minimal valid session payload, with overrides for the fields under test."""
    base = {
        "name": "Attention mechanisms",
        "seed": {"id": "S2:123", "title": "Attention Is All You Need"},
        "nodes": [{"id": "S2:123"}, {"id": "S2:456"}],
    }
    base.update(overrides)
    return base


def test_save_session_creates_a_new_session_with_a_fresh_id():
    record = sessions.save_session(_payload())
    assert record["id"]
    assert record["name"] == "Attention mechanisms"
    assert record["seed_id"] == "S2:123"
    assert record["seed_title"] == "Attention Is All You Need"
    assert record["n_nodes"] == 2
    assert record["created_at"] == record["updated_at"]


def test_blank_name_becomes_untitled_exploration():
    assert sessions.save_session(_payload(name="   "))["name"] == "Untitled exploration"


def test_get_session_returns_the_full_payload():
    saved = sessions.save_session(_payload())
    fetched = sessions.get_session(saved["id"])
    assert fetched is not None
    assert fetched["data"] == _payload()
    assert fetched["name"] == "Attention mechanisms"


def test_get_session_returns_none_for_a_missing_id():
    assert sessions.get_session("nonexistent") is None


def test_get_session_with_corrupt_blob_reports_empty_data():
    saved = sessions.save_session(_payload())
    conn = sqlite3.connect(config.storage.sessions_db)
    conn.execute("UPDATE saved_sessions SET data = 'not json' WHERE id = ?", (saved["id"],))
    conn.commit()
    conn.close()
    fetched = sessions.get_session(saved["id"])
    assert fetched is not None
    assert fetched["data"] == {}


def test_save_session_with_existing_id_overwrites_in_place():
    saved = sessions.save_session(_payload())

    updated = sessions.save_session(_payload(name="Renamed"), session_id=saved["id"])

    assert updated["id"] == saved["id"]
    assert updated["name"] == "Renamed"
    assert updated["created_at"] == saved["created_at"]  # preserved, not reset


def _threaded(*chats: list) -> dict:
    """A current-shape payload: one thread per chat, in order."""
    return {
        "name": "Attention mechanisms",
        "exploration": {
            "threads": [
                {"id": f"thread-{index}", "data": {"chat": chat}}
                for index, chat in enumerate(chats)
            ],
        },
    }


QUESTION = {"role": "user", "text": "What is attention?"}
ANSWER = {"role": "assistant", "text": "A weighting over the inputs."}


def test_a_save_that_only_moves_the_view_keeps_its_place_in_the_list():
    """Opening an exploration re-saves it (the open thread, the Reader's page,
    the tool beside a paper) — that isn't working on it, so it mustn't jump
    to the top of the list."""
    saved = sessions.save_session(_threaded([QUESTION, ANSWER]))
    _touch(saved["id"], updated_at=1000)

    viewed = _threaded([QUESTION, ANSWER])
    viewed["exploration"]["activeThreadId"] = "thread-0"
    updated = sessions.save_session(viewed, session_id=saved["id"])

    assert updated["updated_at"] == 1000
    assert sessions.list_sessions()[0]["updated_at"] == 1000
    assert sessions.get_session(saved["id"])["data"] == viewed  # still saved


def test_a_new_turn_moves_the_exploration_to_the_top():
    saved = sessions.save_session(_threaded([QUESTION]))
    _touch(saved["id"], updated_at=1000)

    updated = sessions.save_session(_threaded([QUESTION, ANSWER]), session_id=saved["id"])

    assert updated["updated_at"] > 1000


def test_a_turn_in_any_chat_counts_and_an_empty_new_chat_does_not():
    saved = sessions.save_session(_threaded([QUESTION]))
    _touch(saved["id"], updated_at=1000)

    added = sessions.save_session(_threaded([QUESTION], []), session_id=saved["id"])
    assert added["updated_at"] == 1000  # a New chat with nothing said yet

    asked = sessions.save_session(_threaded([QUESTION], [QUESTION]), session_id=saved["id"])
    assert asked["updated_at"] > 1000


def test_a_legacy_chat_moves_the_exploration_when_it_grows():
    saved = sessions.save_session(_payload(chat=[QUESTION]))
    _touch(saved["id"], updated_at=1000)

    same = sessions.save_session(_payload(chat=[QUESTION]), session_id=saved["id"])
    assert same["updated_at"] == 1000

    grown = sessions.save_session(_payload(chat=[QUESTION, ANSWER]), session_id=saved["id"])
    assert grown["updated_at"] > 1000


def test_a_corrupt_stored_blob_counts_as_a_change():
    saved = sessions.save_session(_threaded([QUESTION]))
    _touch(saved["id"], updated_at=1000)
    conn = sqlite3.connect(config.storage.sessions_db)
    conn.execute("UPDATE saved_sessions SET data = 'not json' WHERE id = ?", (saved["id"],))
    conn.commit()
    conn.close()

    updated = sessions.save_session(_threaded([QUESTION]), session_id=saved["id"])

    assert updated["updated_at"] > 1000


def test_save_session_with_an_unknown_id_creates_that_session():
    """Passing a session_id that doesn't exist yet still creates a row (not
    an error) — there's simply no prior created_at to preserve."""
    record = sessions.save_session(_payload(), session_id="brand-new-id")
    assert record["id"] == "brand-new-id"
    assert sessions.get_session("brand-new-id") is not None


def test_list_sessions_omits_the_data_blob():
    saved = sessions.save_session(_payload())
    (listed,) = sessions.list_sessions()
    assert listed["id"] == saved["id"]
    assert "data" not in listed


def test_list_sessions_orders_newest_updated_first():
    older = sessions.save_session(_payload(name="Older"))
    newer = sessions.save_session(_payload(name="Newer"))
    _touch(older["id"], updated_at=1000)
    _touch(newer["id"], updated_at=2000)

    names = [row["name"] for row in sessions.list_sessions()]
    assert names == ["Newer", "Older"]


def test_delete_session_removes_it_and_reports_true():
    saved = sessions.save_session(_payload())
    assert sessions.delete_session(saved["id"]) is True
    assert sessions.get_session(saved["id"]) is None


def test_delete_session_reports_false_for_a_missing_id():
    assert sessions.delete_session("nonexistent") is False


def test_a_graphless_exploration_is_a_valid_row():
    """A conversation held before any graph exists must be storable.

    This is the case the autosave exists for: since the landing chat became
    the front door, refusing to store a graphless sitting throws away exactly
    the work the feature promises to keep.
    """
    record = sessions.save_session(
        {"name": "What is a diffusion model?", "chat": [{"role": "user", "text": "hi"}]}
    )
    assert record["seed_id"] is None
    assert record["n_nodes"] == 0
    fetched = sessions.get_session(record["id"])
    assert fetched is not None
    assert fetched["data"]["chat"] == [{"role": "user", "text": "hi"}]


def test_node_count_spans_the_reference_and_the_discoveries():
    """A reference-shaped save counts the graph it names plus what was found.

    Nothing in this process has fetched the graph, so the base count can only
    come from what the reference recorded; the agent's discoveries are stored
    outright and add to it.
    """
    record = sessions.save_session(
        {
            "name": "Reference shaped",
            "graph_ref": {
                "seed": {"id": "S2:123", "title": "Attention Is All You Need"},
                "seed_ref": "1706.03762",
                "n_nodes": 40,
            },
            "discovered_nodes": [{"id": "S2:999"}, {"id": "S2:998"}],
        }
    )
    assert record["n_nodes"] == 42


def test_a_legacy_inline_graph_still_counts_and_restores():
    """Rows written before the reference shape keep working, untouched."""
    record = sessions.save_session(_payload())
    assert record["n_nodes"] == 2
    fetched = sessions.get_session(record["id"])
    assert fetched is not None
    # The blob is handed back verbatim, so the frontend can spot `nodes` and
    # use them directly instead of rebuilding.
    assert fetched["data"]["nodes"] == [{"id": "S2:123"}, {"id": "S2:456"}]


def test_overwriting_in_place_preserves_created_at():
    """The autosave re-POSTs the same id constantly; that must not fork rows."""
    first = sessions.save_session(_payload())
    again = sessions.save_session(_payload(name="Renamed by a later save"), session_id=first["id"])
    assert again["id"] == first["id"]
    assert again["created_at"] == first["created_at"]
    assert len(sessions.list_sessions()) == 1


def test_the_seed_columns_are_lifted_from_either_blob_shape():
    """The list view reads these columns instead of parsing every blob, so
    they must survive the seed moving down into ``graph_ref``."""
    reference = sessions.save_session(
        {
            "name": "Reference shaped",
            "graph_ref": {
                "seed": {"id": "S2:123", "title": "Attention Is All You Need"},
                "seed_ref": "1706.03762",
            },
        }
    )
    assert reference["seed_id"] == "S2:123"
    assert reference["seed_title"] == "Attention Is All You Need"

    # Legacy blobs keep the seed at the top level.
    assert sessions.save_session(_payload())["seed_id"] == "S2:123"

    # A graphless exploration has no seed at all, and stores NULL.
    graphless = sessions.save_session({"name": "Just a chat", "chat": []})
    assert graphless["seed_id"] is None
    assert graphless["seed_title"] is None


def _asked(path: str, question: str = "why?") -> dict:
    """A question asked beside a Skylab file, as the chat stores it."""
    return {"role": "user", "text": question, "tag": {"threadId": "", "tool": "skylab", "path": path}}


def test_skylab_chats_finds_the_explorations_that_asked_about_a_file():
    """v9.21.0: Nova's panel points back to a file's chats in other explorations."""
    file = "RL/Atari/try it.ipynb"
    asked = sessions.save_session(
        _payload(name="Deep RL", threads=[{"chat": [_asked(file), {"role": "assistant"}, _asked(file, "and?")]}])
    )
    _touch(asked["id"], 100.0)
    other = sessions.save_session(_payload(name="Other file", threads=[{"chat": [_asked("RL/notes.md")]}]))
    # Named only in an answer's prose, or a different tool's tag: not a question about it.
    sessions.save_session(
        _payload(name="Mentions", chat=[{"role": "assistant", "text": file, "tag": {"tool": "reader", "path": file}}])
    )
    assert sessions.skylab_chats(file) == [
        {"id": asked["id"], "name": "Deep RL", "questions": 2, "chat": None}
    ]
    assert sessions.skylab_chats("RL/notes.md")[0]["id"] == other["id"]
    assert sessions.skylab_chats("nowhere.md") == []


def test_move_skylab_paths_follows_a_moved_file_or_folder_in_every_chat():
    """v9.21.0: after a rename or a move, chats asked beside a file still name it."""
    note, deep, other = "RL/Atari/dqn.ipynb", "RL/Atari/drafts/try.md", "RL/notes.md"
    one = sessions.save_session(_payload(threads=[{"chat": [_asked(note), _asked(deep)]}]))
    two = sessions.save_session(_payload(threads=[{"chat": [_asked(other)]}]))
    _touch(one["id"], 5.0)

    assert sessions.move_skylab_paths("RL/Atari", "Atari") == 1
    data = sessions.get_session(one["id"])["data"]
    assert [turn["tag"]["path"] for turn in data["threads"][0]["chat"]] == [
        "Atari/dqn.ipynb",
        "Atari/drafts/try.md",
    ]
    # Not a working session on it: it keeps its place in the list.
    assert sessions.get_session(one["id"])["updated_at"] == 5.0
    assert sessions.get_session(two["id"])["data"]["threads"][0]["chat"][0]["tag"]["path"] == other
    # A path that only starts the same isn't under it.
    assert sessions.move_skylab_paths("RL/note", "x") == 0


def test_skylab_chats_names_the_chat_that_asked_most():
    """Following earlier chats shows the one that holds them, not whichever was last open."""
    file = "RL/dqn.ipynb"
    blob = {
        "name": "Deep RL",
        "exploration": {
            "threads": [
                {"id": "c1", "data": {"chat": [_asked(file)]}},
                {"id": "c2", "data": {"chat": [_asked(file), _asked(file, "and?")]}},
                {"id": "c3", "data": {"chat": []}},
            ]
        },
    }
    saved = sessions.save_session(blob)
    assert sessions.skylab_chats(file)[0]["chat"] == "c2"
    assert sessions.skylab_chats(file)[0]["id"] == saved["id"]


# --- library sources in explorations (v10.7.0) -----------------------------------


def _space(source_id: str, name: str = "Deep Learning") -> dict:
    """A pre-v10.7.0 library space's blob: an exploration marked with its source."""
    return {"name": name, "chat": [], "exploration": {"library": {"sourceId": source_id}}}


def _holding(*source_ids: str, name: str = "Deep RL") -> dict:
    """An exploration holding library sources: a thread per source, and a chat."""
    threads = [{"id": "chat", "title": "New chat", "identity": None, "data": {"chat": []}}]
    threads += [
        {"id": f"source:{each}", "title": each, "identity": f"source:{each}", "data": {"chat": []}}
        for each in source_ids
    ]
    return {"name": name, "chat": [], "exploration": {"threads": threads, "activeThreadId": "chat"}}


def test_a_space_from_before_becomes_an_ordinary_exploration():
    """A source's own space (v9.31.0) is listed in the rail once its column is cleared."""
    config.storage.ensure_dirs()
    space = sessions.save_session(_space("book1"))
    with sqlite3.connect(config.storage.sessions_db) as conn:
        conn.execute("UPDATE saved_sessions SET source_id = 'book1' WHERE id = ?", (space["id"],))
    assert [row["id"] for row in sessions.list_sessions()] == [space["id"]]
    with sqlite3.connect(config.storage.sessions_db) as conn:
        assert conn.execute("SELECT source_id FROM saved_sessions").fetchone() == (None,)


def test_removing_a_source_takes_its_thread_out_of_every_exploration():
    both = sessions.save_session(_holding("book1", "book2"))
    other = sessions.save_session(_holding("book2", name="Other"))
    old = sessions.save_session(_space("book1"))
    assert sessions.forget_library_source("book1") == 2
    kept = sessions.get_session(both["id"])["data"]["exploration"]["threads"]
    assert [thread["id"] for thread in kept] == ["chat", "source:book2"]
    assert "library" not in sessions.get_session(old["id"])["data"]["exploration"]
    assert len(sessions.get_session(other["id"])["data"]["exploration"]["threads"]) == 2


def test_removing_the_source_in_front_moves_the_active_thread():
    blob = _holding("book1")
    blob["exploration"]["activeThreadId"] = "source:book1"
    saved = sessions.save_session(blob)
    sessions.forget_library_source("book1")
    assert sessions.get_session(saved["id"])["data"]["exploration"]["activeThreadId"] == "chat"


def test_a_store_from_before_spaces_gains_the_column():
    config.storage.ensure_dirs()
    conn = sqlite3.connect(config.storage.sessions_db)
    conn.execute(
        "CREATE TABLE saved_sessions (id TEXT PRIMARY KEY, name TEXT NOT NULL, seed_id TEXT, "
        "seed_title TEXT, n_nodes INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL, "
        "created_at REAL NOT NULL, updated_at REAL NOT NULL)"
    )
    conn.execute("INSERT INTO saved_sessions VALUES ('old', 'Old', NULL, NULL, 0, '{}', 1, 1)")
    conn.commit()
    conn.close()
    assert [row["id"] for row in sessions.list_sessions()] == ["old"]


def _with_chats(name: str, chats: list[tuple[str, str, list]]) -> dict:
    """A blob with chat threads (id, title, turns) and a paper thread."""
    threads = [
        {"id": chat_id, "title": title, "identity": None, "summary": f"About {title}", "data": {"chat": turns}}
        for chat_id, title, turns in chats
    ]
    threads.append({"id": "paper", "title": "A paper", "identity": "s2:x", "data": {"chat": []}})
    return {"name": name, "chat": [], "exploration": {"threads": threads}}


def test_every_talked_in_chat_is_listed_from_every_space():
    asked = [{"role": "user", "text": "What is a policy?"}]
    deep_rl = sessions.save_session(_with_chats("Deep RL", [("one", "Policies", asked), ("two", "New chat", [])]))
    book = sessions.save_session(_with_chats("Sutton & Barto", [("three", "Bellman", asked)]))
    rows = sessions.all_chats()
    assert [(row["space_name"], row["title"]) for row in rows] == [
        ("Sutton & Barto", "Bellman"),
        ("Deep RL", "Policies"),
    ]
    assert rows[0] == {
        "space_id": book["id"],
        "space_name": "Sutton & Barto",
        "chat_id": "three",
        "title": "Bellman",
        "summary": "About Bellman",
    }
    assert sessions.chat_turns(deep_rl["id"], "one") == asked
    assert sessions.chat_turns(deep_rl["id"], "paper") is None
    assert sessions.chat_turns("nowhere", "one") is None
