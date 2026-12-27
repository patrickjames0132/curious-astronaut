"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Jupyter store against a real Jupyter server (v10.25.0): what the
workspace relies on when it lists, reads, writes, renames, copies and throws
away by workspace-relative path, all over the contents API. What the files
*mean* is tested through the workspace in ``test_workspace.py``.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest

from curious_astronaut.services.skylab import workspace
from curious_astronaut.services.skylab.server import JupyterServer, JupyterServerError
from curious_astronaut.services.skylab.stores import (
    HiddenRefused,
    JupyterStore,
    is_within,
    join,
    parent,
)
from curious_astronaut.services.skylab.stores.jupyter import _nanoseconds


@pytest.fixture
def files(skylab) -> JupyterStore:
    """The store over this test's folder on the test server.

    Args:
        skylab: The test's folder, on disk.

    Returns:
        The store.
    """
    return workspace.store()


def test_paths_join_and_split_from_the_top():
    assert join("", "a.md") == "a.md" and join("RL", "a.md") == "RL/a.md"
    assert parent("RL/Atari/a.md") == "RL/Atari" and parent("a.md") == ""
    assert is_within("RL/Atari", "RL") and is_within("RL", "RL") and is_within("RL", "")
    assert not is_within("RL two", "RL")


def test_the_servers_times_become_exact_nanoseconds():
    assert _nanoseconds("1970-01-01T00:00:01.000002Z") == 1_000_002_000
    assert _nanoseconds("2026-12-26T10:00:00+00:00") == _nanoseconds("2026-12-26T10:00:00Z")
    assert _nanoseconds(None) == 0 and _nanoseconds("not a time") == 0


def test_a_write_makes_its_folders_and_reads_back(files, skylab):
    written = files.write("Deep RL/Atari/notes.md", "# Notes ✓".encode())
    assert (skylab / "Deep RL" / "Atari" / "notes.md").read_text(encoding="utf-8") == "# Notes ✓"
    assert files.read("Deep RL/Atari/notes.md") == "# Notes ✓".encode()
    assert written.path == "Deep RL/Atari/notes.md" and written.size == 11 and not written.folder
    assert written.mtime_ns > 0
    assert files.stat("Deep RL/Atari/notes.md") == written
    assert files.stat("Deep RL").folder and files.stat("missing.md") is None


def test_a_notebook_travels_as_its_own_bytes(files, skylab):
    text = '{"cells": [], "metadata": {}, "nbformat": 4, "nbformat_minor": 5}\n'
    files.write("n.ipynb", text.encode())
    assert (skylab / "n.ipynb").read_text() == text
    assert files.read("n.ipynb") == text.encode()


def test_a_listing_leaves_hidden_names_out_yet_they_read_by_name(files, skylab):
    files.write("RL/notes.md", b"")
    files.write("RL/.skylab.json", b"{}")
    files.make_folder("RL/data")
    listed = sorted((entry.name, entry.path, entry.folder) for entry in files.list("RL"))
    assert listed == [("data", "RL/data", True), ("notes.md", "RL/notes.md", False)]
    assert (skylab / "RL" / ".skylab.json").read_text() == "{}"
    assert files.read("RL/.skylab.json") == b"{}"


def test_a_missing_file_raises_file_not_found(files):
    with pytest.raises(FileNotFoundError):
        files.read("nothing.md")
    files.make_folder("Empty")
    files.list("Empty")
    with pytest.raises(FileNotFoundError):
        files.read("Empty/.skylab.json")


def test_rename_copy_and_trash(files, skylab):
    files.write("RL/notes.md", b"one")
    files.write("RL/Inner/deep.md", b"two")
    files.write("RL/.skylab.json", b"{}")
    files.make_folder("Box")
    files.copy("RL", "Box/RL")
    assert files.read("Box/RL/notes.md") == b"one" and files.read("Box/RL/Inner/deep.md") == b"two"
    assert not (skylab / "Box" / "RL" / ".skylab.json").exists()
    files.rename("Box/RL/notes.md", "Box/notes.md")
    assert files.stat("Box/RL/notes.md") is None and files.read("Box/notes.md") == b"one"
    files.trash("Box")
    assert not (skylab / "Box").exists() and files.stat("Box") is None


def test_names_with_spaces_and_accents_survive_the_url(files, skylab):
    files.write("Deep RL/Café & co/#1 notes.md", b"x")
    assert (skylab / "Deep RL" / "Café & co" / "#1 notes.md").read_bytes() == b"x"
    assert [entry.name for entry in files.list("Deep RL/Café & co")] == ["#1 notes.md"]


def test_a_rewrite_changes_the_version(files):
    first = files.write("notes.md", b"one")
    second = files.write("notes.md", b"two, longer")
    assert second.size == 11 and files.read("notes.md") == b"two, longer"
    assert (second.mtime_ns, second.size) != (first.mtime_ns, first.size)


def test_the_tree_is_headed_by_the_server(files, jupyter_server):
    url, _token, _root = jupyter_server
    assert files.display_root() == url.split("://")[1] and files.root_path() == url


def test_a_server_refusing_hidden_files_says_how_to_fix_it(files, monkeypatch):
    real = JupyterServer.request

    def refuse_hidden(self, method, endpoint, timeout=10.0, body=None):
        if method == "PUT" and "/." in endpoint:
            raise JupyterServerError("Cannot create file or directory", 400)
        return real(self, method, endpoint, timeout, body)

    monkeypatch.setattr(JupyterServer, "request", refuse_hidden)
    with pytest.raises(HiddenRefused, match="allow_hidden=True"):
        files.write("RL/.skylab.json", b"{}")
    assert files.keeps_hidden() is False
    monkeypatch.setattr(JupyterServer, "request", real)
    assert files.keeps_hidden() is True
