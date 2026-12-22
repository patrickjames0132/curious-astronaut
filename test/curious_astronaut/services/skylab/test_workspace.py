"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Skylab's files layer against a real temporary workspace (the autouse
isolation points ``skylab_dir`` at the test's temp dir): containment, the
tree, notes and their on-disk conflict check, names, and the ownership
markers that let a folder survive being renamed in Finder.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from curious_astronaut.config import config
from curious_astronaut.services.skylab import workspace


@pytest.fixture
def trashed(monkeypatch) -> list[Path]:
    """Stand in for the system Trash: record what's thrown away, then remove it.

    Args:
        monkeypatch: pytest's monkeypatch.

    Returns:
        The paths sent to the "Trash", in order.
    """
    sent: list[Path] = []

    def fake_send2trash(path: Path) -> None:
        sent.append(Path(path))
        if Path(path).is_dir():
            for child in sorted(Path(path).rglob("*"), reverse=True):
                child.rmdir() if child.is_dir() else child.unlink()
            Path(path).rmdir()
        else:
            Path(path).unlink()

    monkeypatch.setattr(workspace, "send2trash", fake_send2trash)
    return sent


def test_root_is_made_on_first_use_and_shown_with_a_tilde(monkeypatch, tmp_path):
    assert not (tmp_path / "skylab").exists()
    assert workspace.root() == (tmp_path / "skylab").resolve()
    assert (tmp_path / "skylab").is_dir()

    monkeypatch.setattr(Path, "home", classmethod(lambda cls: tmp_path))
    assert workspace.display_root() == "~/skylab"


def test_default_root_is_home_skylab(monkeypatch, tmp_path):
    monkeypatch.setattr(config.storage, "skylab_dir", None)
    monkeypatch.setattr(Path, "home", classmethod(lambda cls: tmp_path))
    assert config.storage.skylab_root == tmp_path / "skylab"


@pytest.mark.parametrize(
    "path",
    ["../escape.md", "a/../../escape.md", "/etc/passwd", "C:/Windows/x.md", ".skylab.json", "a/.hidden/x.md"],
)
def test_paths_outside_the_root_or_hidden_are_refused(path):
    with pytest.raises(workspace.OutsideRoot):
        workspace.resolve(path)


def test_a_symlink_out_of_the_root_is_refused_and_never_walked(tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "secret.md").write_text("no")
    (workspace.root() / "link").symlink_to(outside, target_is_directory=True)

    with pytest.raises(workspace.OutsideRoot):
        workspace.read_note("link/secret.md")
    listed = workspace.tree()["entries"]
    assert listed == [{"name": "link", "path": "link", "kind": "file"}]


def test_tree_lists_folders_first_and_hides_markers():
    base = workspace.root()
    (base / "b.md").write_text("")
    (base / "a folder").mkdir()
    (base / "a folder" / "inner.md").write_text("")
    (base / "Zeta").mkdir()
    (base / "picture.png").write_bytes(b"")
    (base / ".skylab.json").write_text("{}")

    listing = workspace.tree()
    assert listing["truncated"] is False
    assert [entry["name"] for entry in listing["entries"]] == ["a folder", "Zeta", "b.md", "picture.png"]
    assert listing["entries"][0]["children"] == [
        {"name": "inner.md", "path": "a folder/inner.md", "kind": "note"}
    ]
    assert listing["entries"][3]["kind"] == "file"


def test_tree_says_when_it_was_cut_short(monkeypatch):
    monkeypatch.setattr(workspace, "MAX_TREE_ENTRIES", 2)
    for name in ("a.md", "b.md", "c.md"):
        (workspace.root() / name).write_text("")
    listing = workspace.tree()
    assert len(listing["entries"]) == 2
    assert listing["truncated"] is True


def test_note_round_trip_creates_parent_folders():
    saved = workspace.write_note("deep/er/note.md", "# Hi $x^2$", None)
    assert saved.path == "deep/er/note.md"
    read = workspace.read_note("deep/er/note.md")
    assert read.content == "# Hi $x^2$"
    assert read.mtime_ns == saved.mtime_ns


def test_only_markdown_notes_open():
    (workspace.root() / "data.csv").write_text("a,b")
    with pytest.raises(workspace.SkylabError):
        workspace.read_note("data.csv")
    with pytest.raises(workspace.SkylabError):
        workspace.write_note("data.csv", "x", None)


def test_a_missing_note_is_not_found():
    with pytest.raises(workspace.NotFound):
        workspace.read_note("gone.md")


def test_a_save_refuses_to_clobber_an_edit_made_elsewhere():
    first = workspace.write_note("n.md", "mine", None)
    path = workspace.root() / "n.md"
    path.write_text("theirs")
    os.utime(path, ns=(first.mtime_ns + 5_000_000_000, first.mtime_ns + 5_000_000_000))

    with pytest.raises(workspace.Conflict) as caught:
        workspace.write_note("n.md", "mine again", first.mtime_ns)
    assert path.read_text() == "theirs"
    # Naming the current time is a deliberate overwrite.
    workspace.write_note("n.md", "mine again", caught.value.mtime_ns)
    assert path.read_text() == "mine again"


def test_a_save_leaves_no_temporary_file_behind():
    workspace.write_note("n.md", "text", None)
    assert sorted(child.name for child in workspace.root().iterdir()) == ["n.md"]


def test_new_notes_and_folders_are_numbered_when_the_name_is_taken():
    assert workspace.create_note("").path == "Untitled.md"
    assert workspace.create_note("").path == "Untitled 2.md"
    assert workspace.create_note("", "Ideas.md").path == "Ideas.md"
    assert workspace.create_folder("") == "New folder"
    assert workspace.create_folder("") == "New folder 2"
    assert workspace.create_folder("New folder", "Sub") == "New folder/Sub"


@pytest.mark.parametrize(
    ("title", "expected"),
    [
        ("Attention: Is All You Need?", "Attention Is All You Need"),
        ("  a/b\\c  ", "a b c"),
        ("...", "Fallback"),
        ("CON", "CON_"),
        ("x" * 200, "x" * workspace.MAX_NAME_CHARS),
    ],
)
def test_clean_name_is_safe_on_every_platform(title, expected):
    assert workspace.clean_name(title, "Fallback") == expected


def test_rename_keeps_a_note_a_note_and_refuses_a_taken_name():
    workspace.write_note("old.md", "x", None)
    workspace.write_note("taken.md", "y", None)
    assert workspace.rename("old.md", "new") == "new.md"
    assert workspace.rename("new.md", "newer.md") == "newer.md"
    with pytest.raises(workspace.AlreadyExists):
        workspace.rename("newer.md", "taken")
    with pytest.raises(workspace.SkylabError):
        workspace.rename("", "root")


def test_trash_sends_to_the_trash_and_never_the_root(trashed):
    workspace.create_folder("", "Old")
    workspace.trash("Old")
    assert [path.name for path in trashed] == ["Old"]
    with pytest.raises(workspace.SkylabError):
        workspace.trash("")
    with pytest.raises(workspace.NotFound):
        workspace.trash("Old")


def test_locate_makes_an_exploration_and_paper_folder_once():
    path = workspace.locate("exp-1", "RL: the basics", "paper-9", "Playing Atari")
    assert path == "RL the basics/Playing Atari"
    marker = json.loads((workspace.root() / "RL the basics" / workspace.MARKER).read_text())
    assert marker == {"kind": "exploration", "id": "exp-1"}
    paper = json.loads((workspace.root() / path / workspace.MARKER).read_text())
    assert paper == {"kind": "paper", "id": "paper-9", "exploration": "exp-1", "title": "Playing Atari"}
    # Asking again finds the same folders rather than making new ones.
    assert workspace.locate("exp-1", "RL: the basics", "paper-9", "Playing Atari") == path
    assert workspace.locate("exp-1", "RL: the basics") == "RL the basics"


def test_locate_survives_a_rename_in_finder_and_ignores_the_new_app_name():
    workspace.locate("exp-1", "First name", "paper-9", "Atari")
    (workspace.root() / "First name").rename(workspace.root() / "My own name")
    assert workspace.locate("exp-1", "Renamed in the app", "paper-9", "Atari") == "My own name/Atari"


def test_locate_never_takes_over_someone_elses_folder():
    workspace.create_folder("", "Shared name")
    assert workspace.locate("exp-1", "Shared name") == "Shared name 2"
    assert workspace.locate("exp-2", "Shared name") == "Shared name 3"


def test_move_into_a_folder_and_back_to_the_top():
    workspace.write_note("a.md", "x", None)
    workspace.create_folder("", "Box")
    assert workspace.move("a.md", "Box") == "Box/a.md"
    assert workspace.move("Box/a.md", "") == "a.md"
    # Already there: nothing to do.
    assert workspace.move("a.md", "") == "a.md"


def test_move_refuses_a_folder_into_itself_a_taken_name_and_the_root():
    workspace.create_folder("", "Outer")
    workspace.create_folder("Outer", "Inner")
    with pytest.raises(workspace.SkylabError):
        workspace.move("Outer", "Outer")
    with pytest.raises(workspace.SkylabError):
        workspace.move("Outer", "Outer/Inner")
    workspace.write_note("n.md", "", None)
    workspace.write_note("Outer/n.md", "", None)
    with pytest.raises(workspace.AlreadyExists):
        workspace.move("n.md", "Outer")
    with pytest.raises(workspace.SkylabError):
        workspace.move("", "Outer")
    with pytest.raises(workspace.NotFound):
        workspace.move("n.md", "Nowhere")
    with pytest.raises(workspace.OutsideRoot):
        workspace.move("n.md", "../elsewhere")


def test_locate_finds_a_paper_folder_dragged_into_another_exploration():
    workspace.locate("exp-1", "RL", "p1", "Atari")
    workspace.locate("exp-2", "Vision")
    moved = workspace.move("RL/Atari", "Vision")
    assert workspace.locate("exp-1", "RL", "p1", "Atari") == moved == "Vision/Atari"


def test_locate_finds_an_exploration_folder_dragged_deeper():
    workspace.locate("exp-1", "RL")
    workspace.create_folder("", "Archive")
    workspace.move("RL", "Archive")
    assert workspace.locate("exp-1", "RL") == "Archive/RL"
    assert workspace.locate("exp-1", "RL", "p1", "Atari") == "Archive/RL/Atari"


def test_one_paper_in_two_explorations_gets_a_folder_in_each():
    first = workspace.locate("exp-1", "RL", "p1", "Atari")
    second = workspace.locate("exp-2", "Games", "p1", "Atari")
    assert (first, second) == ("RL/Atari", "Games/Atari")


def test_a_v9_17_paper_marker_is_recognised_in_place_and_upgraded():
    workspace.locate("exp-1", "RL")
    legacy = workspace.root() / "RL" / "Atari"
    legacy.mkdir()
    (legacy / workspace.MARKER).write_text(json.dumps({"kind": "paper", "id": "p1"}))
    assert workspace.locate("exp-1", "RL", "p1", "Atari") == "RL/Atari"
    upgraded = json.loads((legacy / workspace.MARKER).read_text())
    assert upgraded == {"kind": "paper", "id": "p1", "exploration": "exp-1", "title": "Atari"}


def test_a_folder_copied_in_finder_resolves_to_the_shallowest_copy():
    workspace.locate("exp-1", "RL")
    workspace.create_folder("", "Backup")
    copy = workspace.root() / "Backup" / "RL"
    copy.mkdir()
    (copy / workspace.MARKER).write_text(json.dumps({"kind": "exploration", "id": "exp-1"}))
    assert workspace.locate("exp-1", "RL") == "RL"


def test_a_new_notebook_is_an_empty_ipynb_that_opens_anywhere():
    notebook = workspace.create_notebook("")
    assert notebook.path == "Untitled.ipynb"
    data = json.loads(notebook.content)
    assert data["cells"] == [] and data["nbformat"] == 4
    assert data["metadata"]["kernelspec"]["name"] == "python3"
    assert workspace.create_notebook("").path == "Untitled 2.ipynb"


def test_notebooks_list_open_save_and_rename_like_notes():
    made = workspace.create_notebook("", "Atari")
    assert workspace.tree()["entries"] == [{"name": "Atari.ipynb", "path": "Atari.ipynb", "kind": "notebook"}]
    content = json.dumps({"cells": [{"cell_type": "code", "source": "1"}], "metadata": {}})
    saved = workspace.write_note("Atari.ipynb", content, made.mtime_ns)
    assert workspace.read_note("Atari.ipynb").content == content
    assert saved.path == "Atari.ipynb"
    assert workspace.rename("Atari.ipynb", "Pong") == "Pong.ipynb"


@pytest.mark.parametrize("content", ["not json", "[]", '{"metadata": {}}'])
def test_something_that_is_not_a_notebook_is_never_saved_over_one(content):
    workspace.create_notebook("", "n")
    with pytest.raises(workspace.SkylabError):
        workspace.write_note("n.ipynb", content, None)


def test_paper_of_finds_the_paper_a_file_sits_under_wherever_it_was_dragged():
    folder = workspace.locate("exp-1", "RL", "p1", "Playing Atari", paper_ref="1312.5602")
    workspace.write_note(f"{folder}/deep/try.ipynb", '{"cells": []}', None)
    assert workspace.paper_of(f"{folder}/deep/try.ipynb") == {
        "id": "p1",
        "ref": "1312.5602",
        "title": "Playing Atari",
        "exploration": "exp-1",
    }
    workspace.create_folder("", "Elsewhere")
    moved = workspace.move(folder, "Elsewhere")
    assert workspace.paper_of(f"{moved}/deep/try.ipynb")["ref"] == "1312.5602"
    # A file in an exploration's folder, or the reader's own, has no paper.
    workspace.write_note("RL/loose.md", "x", None)
    assert workspace.paper_of("RL/loose.md") is None
    assert workspace.paper_of("../outside.md") is None


def test_locate_fills_in_a_markers_reading_ref_the_next_time_it_is_opened():
    folder = workspace.locate("exp-1", "RL", "p1", "Atari")
    assert workspace.paper_of(f"{folder}/n.md")["ref"] == "p1"  # the id until a ref is known
    assert workspace.locate("exp-1", "RL", "p1", "Atari", paper_ref="1312.5602") == folder
    assert workspace.paper_of(f"{folder}/n.md")["ref"] == "1312.5602"


def test_paper_of_names_the_exploration_of_a_marker_from_before_markers_did(tmp_path):
    """A paper marker written before v9.21.0 has no exploration; the folder
    above it does, so a link from elsewhere still finds the paper's own."""
    import json

    folder = workspace.locate("exp-1", "RL", "p1", "Playing Atari")
    marker = workspace.resolve(folder) / ".skylab.json"
    marker.write_text(json.dumps({"kind": "paper", "id": "p1"}))
    assert workspace.paper_of(f"{folder}/n.md")["exploration"] == "exp-1"


def test_a_notebook_made_beside_a_paper_carries_it_wherever_it_moves():
    """v9.21.0: moved out of its paper's folder, a notebook still knows its
    paper: to the top, or into another paper's folder, where the folder would
    name the other one."""
    import json

    atari = workspace.locate("exp-1", "RL", "p1", "Playing Atari", paper_ref="1312.5602")
    sac = workspace.locate("exp-2", "Control", "p2", "Soft Actor-Critic", paper_ref="1801.01290")
    made = workspace.create_notebook(atari, "dqn")
    carried = json.loads(made.content)["metadata"]["curious_astronaut"]["paper"]
    assert carried == {"id": "p1", "ref": "1312.5602", "title": "Playing Atari", "exploration": "exp-1"}

    top = workspace.move(made.path, "")
    assert workspace.paper_of(top)["id"] == "p1"
    into_sac = workspace.move(top, sac)
    assert workspace.paper_of(into_sac)["id"] == "p1"
    # A note has nowhere to carry it: its folder says.
    workspace.write_note(f"{sac}/n.md", "x", None)
    assert workspace.paper_of(f"{sac}/n.md")["id"] == "p2"
    # A loose notebook carries nothing, and its folder decides.
    loose = workspace.create_notebook("", "scratch")
    assert "curious_astronaut" not in json.loads(loose.content)["metadata"]


def test_moving_takes_the_paper_into_older_notebooks_first():
    """A notebook made before notebooks carried their paper takes it from its
    folder as it leaves, alone or inside a moved folder; its cells survive."""
    import json

    atari = workspace.locate("exp-1", "RL", "p1", "Playing Atari")
    old = {"cells": [{"cell_type": "code", "source": "x = 1", "metadata": {}, "outputs": [], "execution_count": None}], "metadata": {}, "nbformat": 4, "nbformat_minor": 5}
    workspace.write_note(f"{atari}/old.ipynb", json.dumps(old), None)
    workspace.create_folder(atari, "drafts")
    workspace.write_note(f"{atari}/drafts/deep.ipynb", json.dumps(old), None)

    moved = workspace.move(f"{atari}/old.ipynb", "")
    assert workspace.paper_of(moved)["id"] == "p1"
    assert json.loads(workspace.read_note(moved).content)["cells"][0]["source"] == "x = 1"
    folder = workspace.move(f"{atari}/drafts", "")
    assert workspace.paper_of(f"{folder}/deep.ipynb")["id"] == "p1"


def test_copy_a_file_or_folder_numbered_beside_the_original():
    """v9.54.0: Copy then Paste. Pasted where it already is, the copy is
    numbered; a folder comes whole; the original stays."""
    workspace.write_note("a.md", "hello", None)
    workspace.create_folder("", "Box")
    assert workspace.copy("a.md", "") == "a 2.md"
    assert workspace.copy("a.md", "Box") == "Box/a.md"
    assert workspace.read_note("a.md").content == "hello"
    assert workspace.read_note("Box/a.md").content == "hello"
    workspace.create_folder("Box", "Inner")
    assert workspace.copy("Box", "") == "Box 2"
    assert workspace.read_note("Box 2/a.md").content == "hello"
    assert (workspace.root() / "Box 2" / "Inner").is_dir()


def test_copy_refuses_a_folder_into_itself_the_root_and_what_is_gone():
    workspace.create_folder("", "Outer")
    workspace.create_folder("Outer", "Inner")
    with pytest.raises(workspace.SkylabError):
        workspace.copy("Outer", "Outer")
    with pytest.raises(workspace.SkylabError):
        workspace.copy("Outer", "Outer/Inner")
    with pytest.raises(workspace.SkylabError):
        workspace.copy("", "Outer")
    with pytest.raises(workspace.NotFound):
        workspace.copy("gone.md", "")
    with pytest.raises(workspace.NotFound):
        workspace.copy("Outer", "Nowhere")


def test_a_copied_paper_folder_is_a_plain_folder_whose_notebooks_keep_the_paper():
    """The marker stays behind, so the paper still has one folder; a notebook
    in the copy, made before notebooks carried their paper, takes it along."""
    import json

    atari = workspace.locate("exp-1", "RL", "p1", "Playing Atari")
    notebook = workspace.root() / atari / "old.ipynb"
    notebook.write_text(json.dumps({"cells": [], "metadata": {}}), encoding="utf-8")
    copied = workspace.copy(atari, "")
    assert not (workspace.root() / copied / workspace.MARKER).exists()
    assert workspace.locate("exp-1", "RL", "p1", "Playing Atari") == atari
    assert workspace.paper_of(f"{copied}/old.ipynb")["id"] == "p1"
    # The original is untouched: it still goes by its folder.
    assert "curious_astronaut" not in json.loads(notebook.read_text(encoding="utf-8"))["metadata"]


def test_a_library_source_gets_a_folder_in_library_once():
    """2026-12-22 (Patrick): ``Library/<source>``, named after its title as it is."""
    path = workspace.locate_source("book1", "sutton_barto_2018.pdf")
    assert path == "Library/sutton_barto_2018.pdf"
    library = json.loads((workspace.root() / "Library" / workspace.MARKER).read_text())
    assert library == {"kind": "library", "id": "library"}
    marker = json.loads((workspace.root() / path / workspace.MARKER).read_text())
    assert marker == {"kind": "source", "id": "book1", "title": "sutton_barto_2018.pdf"}
    # Found again; a second source shares the one Library folder.
    assert workspace.locate_source("book1", "sutton_barto_2018.pdf") == path
    assert workspace.locate_source("book2", "Deep Learning") == "Library/Deep Learning"


def test_a_source_folder_is_found_wherever_it_was_moved_or_renamed():
    path = workspace.locate_source("book1", "Sutton & Barto")
    (workspace.root() / path).rename(workspace.root() / "Library" / "RL book")
    workspace.create_folder("", "Shelf")
    moved = workspace.move("Library/RL book", "Shelf")
    # A new title only refreshes what Nova calls it, not the folder's name.
    assert workspace.locate_source("book1", "Reinforcement Learning") == moved
    marker = json.loads((workspace.root() / moved / workspace.MARKER).read_text())
    assert marker["title"] == "Reinforcement Learning"


def test_a_file_in_a_source_folder_belongs_to_the_source():
    folder = workspace.locate_source("book1", "Sutton & Barto")
    note = workspace.create_notebook(folder, "bandits")
    expected = {
        "id": "source:book1",
        "ref": "source:book1",
        "title": "Sutton & Barto",
        "source": "book1",
    }
    assert workspace.paper_of(note.path) == expected
    # The notebook carries the source from the start, as one made by a paper does.
    assert json.loads(note.content)["metadata"][workspace.NOTEBOOK_KEY] == {"paper": expected}
    assert workspace.exploration_of(note.path) is None
