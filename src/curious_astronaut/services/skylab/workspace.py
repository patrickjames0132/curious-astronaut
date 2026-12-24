"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Skylab workspace on disk: list it, read and write its Markdown notes and
(since v9.19.0) notebooks, make, rename, move and trash its folders and
files, and find (or make) the folder an exploration or a paper owns.

**Every path is relative to the root and stays inside it.** The browser only
ever names paths like ``Attention/notes.md``; :func:`resolve` turns one into
a real path and refuses anything that would land outside the root (``..``,
an absolute path, a symlink pointing out), or that names a hidden file. Hidden
files are where the ownership markers live, so the reader's UI can neither
see nor overwrite them.

**A folder knows whose it is by a hidden marker** (:data:`MARKER`, a small
JSON file inside it holding ``{"kind", "id"}``, and for a paper its
``exploration`` too), not by its name or place. Folders are named after the
exploration or paper when they're made; the reader may rename them in Finder
or drag them anywhere in the tree (:func:`move`), and the marker is how
Skylab still finds them, searching the whole tree. Renaming
an exploration in the app leaves its folder's name alone (Patrick,
2026-12-02): the files are the reader's, and renaming them behind their back
would be wrong.

**A library source has a folder too** (2026-12-22, :func:`locate_source`):
``Library/<source>``, one top-level ``Library`` folder (marker kind
``library``) holding a folder per source (kind ``source``), found by marker
like the rest. A file there belongs to the source as a paper's file belongs
to its paper (:func:`paper_of` gives ``source:<id>`` as its ref), and the
folder outlives the source: removing it from the library leaves the notes.

**Saves refuse to clobber an edit made elsewhere.** A note is read with its
modification time, and a save names the time it expects; if the file has
changed on disk since (an editor, a sync client), the save raises
:class:`Conflict` instead of overwriting, and the reader chooses.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from send2trash import send2trash

from ...config import config

#: The hidden file inside an exploration's or paper's folder naming its owner.
MARKER = ".skylab.json"
#: How a library source is addressed, by the Reader and the PDF routes alike.
SOURCE_PREFIX = "source:"
#: The top-level folder library sources' folders are made in (2026-12-22).
LIBRARY_FOLDER = "Library"

#: The file kinds Skylab opens and writes: Markdown notes, and since v9.19.0
#: notebooks. Everything else in the folder shows in the tree, read-only.
NOTE_SUFFIX = ".md"
NOTEBOOK_SUFFIX = ".ipynb"
OPENABLE = (NOTE_SUFFIX, NOTEBOOK_SUFFIX)

#: Largest notebook Skylab opens or saves, in bytes: its plots travel inside it
#: as base64 PNGs, so it outgrows a note's limit fast.
MAX_NOTEBOOK_BYTES = 50_000_000

#: What a new notebook holds: no cells, and the metadata Jupyter and VS Code
#: expect, so it opens anywhere.
EMPTY_NOTEBOOK = {
    "cells": [],
    "metadata": {
        "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
        "language_info": {"name": "python"},
    },
    "nbformat": 4,
    "nbformat_minor": 5,
}

#: Where a notebook keeps the paper it was made beside, in its own metadata
#: (v9.21.0): ``metadata.curious_astronaut.paper`` = ``{id, ref, title,
#: exploration?}``. A notebook moved out of its paper's folder still knows
#: its paper, so Nova still reads it and its links still open it, where a
#: folder would name another paper or none. Notes are plain Markdown with
#: nowhere to keep it: they go by their folder.
NOTEBOOK_KEY = "curious_astronaut"

#: Largest note the editor will open, in bytes. Notes are prose; a file this
#: big is something else that happens to end in .md.
MAX_NOTE_BYTES = 2_000_000

#: Most entries the tree lists. The reader can drop anything in the folder;
#: past this the listing stops and says it was cut short.
MAX_TREE_ENTRIES = 5000

#: Longest folder or file name Skylab makes from a title, in characters.
MAX_NAME_CHARS = 80

#: Characters no file name may hold on any of the three platforms.
_FORBIDDEN = re.compile(r'[\x00-\x1f<>:"/\\|?*]')

#: Names Windows reserves for devices, whatever the extension.
_RESERVED = {"con", "prn", "aux", "nul"} | {f"{port}{num}" for port in ("com", "lpt") for num in range(1, 10)}


class SkylabError(Exception):
    """A request Skylab can't honour; the message is safe to show the reader."""


class OutsideRoot(SkylabError):
    """The path would leave the workspace, or names a hidden file."""


class NotFound(SkylabError):
    """Nothing is at that path."""


class AlreadyExists(SkylabError):
    """Something already has that name."""


class Conflict(SkylabError):
    """The note changed on disk since the editor read it."""

    def __init__(self, message: str, mtime_ns: int) -> None:
        """Carry the file's current modification time with the message.

        Args:
            message: What happened, for the reader.
            mtime_ns: The file's modification time now, so the editor can
                overwrite deliberately by naming it.
        """
        super().__init__(message)
        self.mtime_ns = mtime_ns


@dataclass(frozen=True)
class Note:
    """One note's text and the modification time it was read at."""

    path: str
    content: str
    mtime_ns: int


def root() -> Path:
    """The workspace folder, created if missing.

    Returns:
        The absolute root, resolved (so containment checks compare like with
        like on a machine where the home folder is a symlink).
    """
    folder = config.storage.skylab_root
    folder.mkdir(parents=True, exist_ok=True)
    return folder.resolve()


def display_root() -> str:
    """The root as the reader would write it, with ``~`` for the home folder.

    Returns:
        The path, shortened under the home folder.
    """
    folder = root()
    home = Path.home().resolve()
    return f"~/{folder.relative_to(home).as_posix()}" if folder.is_relative_to(home) else str(folder)


def resolve(relative: str) -> Path:
    """Turn a workspace-relative path into a real one inside the root.

    Args:
        relative: A ``/``-separated path relative to the root; empty or
            ``.`` is the root itself.

    Returns:
        The absolute path. It need not exist yet.

    Raises:
        OutsideRoot: The path is absolute, climbs out of the root, passes
            through a symlink that points outside it, or names a hidden
            file or folder.
    """
    base = root()
    parts = [part for part in relative.replace("\\", "/").split("/") if part not in ("", ".")]
    if relative.startswith(("/", "\\")) or re.match(r"^[A-Za-z]:", relative):
        raise OutsideRoot("Paths are relative to the Skylab folder.")
    if any(part == ".." or part.startswith(".") for part in parts):
        raise OutsideRoot("That path is outside the Skylab folder.")
    candidate = base.joinpath(*parts)
    # A symlink inside the root may point anywhere; resolve before comparing.
    if not candidate.resolve().is_relative_to(base):
        raise OutsideRoot("That path is outside the Skylab folder.")
    return candidate


def relative_to_root(path: Path) -> str:
    """The workspace-relative, ``/``-separated form of a real path.

    Args:
        path: A path inside the root.

    Returns:
        Its path relative to the root ("" for the root itself).
    """
    relative = path.resolve().relative_to(root()).as_posix()
    return "" if relative == "." else relative


def tree() -> dict[str, Any]:
    """List the whole workspace, folders first, hidden files left out.

    Returns:
        ``{root, entries, truncated}``: the root for display, a nested list
        of ``{name, path, kind, children?}`` (``kind`` is ``folder``,
        ``note``, ``notebook`` or ``file``), and whether :data:`MAX_TREE_ENTRIES` cut it
        short.
    """
    base = root()
    budget = [MAX_TREE_ENTRIES]

    def walk(folder: Path) -> list[dict[str, Any]]:
        try:
            children = [child for child in folder.iterdir() if not child.name.startswith(".")]
        except OSError:
            return []
        children.sort(key=lambda child: (not child.is_dir(), child.name.casefold()))
        entries: list[dict[str, Any]] = []
        for child in children:
            if budget[0] <= 0:
                break
            budget[0] -= 1
            # Relative by name, not resolved: a symlink may point anywhere,
            # and it is listed where it sits but never walked into.
            path = child.relative_to(base).as_posix()
            if child.is_dir() and not child.is_symlink():
                entries.append({"name": child.name, "path": path, "kind": "folder", "children": walk(child)})
            else:
                suffix = child.suffix.lower()
                kind = {NOTE_SUFFIX: "note", NOTEBOOK_SUFFIX: "notebook"}.get(suffix, "file")
                entries.append({"name": child.name, "path": path, "kind": kind})
        return entries

    entries = walk(base)
    return {
        "root": display_root(),
        "root_path": str(root()),
        "entries": entries,
        "truncated": budget[0] <= 0,
    }


def _note_path(relative: str) -> Path:
    """Resolve a path that must name a note or a notebook.

    Args:
        relative: The workspace-relative path.

    Returns:
        The absolute path.

    Raises:
        SkylabError: It doesn't end in ``.md`` or ``.ipynb``.
    """
    path = resolve(relative)
    if path.suffix.lower() not in OPENABLE:
        raise SkylabError("Skylab opens Markdown notes (.md) and notebooks (.ipynb).")
    return path


def _size_limit(path: Path) -> int:
    """The largest file of this kind Skylab opens or saves.

    Args:
        path: The note or notebook.

    Returns:
        The limit in bytes.
    """
    return MAX_NOTEBOOK_BYTES if path.suffix.lower() == NOTEBOOK_SUFFIX else MAX_NOTE_BYTES


def read_note(relative: str) -> Note:
    """Read one note.

    Args:
        relative: The note's workspace-relative path.

    Returns:
        Its text and the modification time it was read at.

    Raises:
        NotFound: No such file.
        SkylabError: It's too large, or not UTF-8 text.
    """
    path = _note_path(relative)
    if not path.is_file():
        raise NotFound("That note isn't there any more.")
    stat = path.stat()
    if stat.st_size > _size_limit(path):
        raise SkylabError("That file is too large to open here.")
    try:
        content = path.read_text(encoding="utf-8")
    except UnicodeDecodeError as error:
        raise SkylabError("That file isn't text Skylab can read.") from error
    return Note(path=relative_to_root(path), content=content, mtime_ns=stat.st_mtime_ns)


def write_note(relative: str, content: str, expected_mtime_ns: int | None) -> Note:
    """Save a note, refusing to overwrite a change made elsewhere.

    The write goes to a temporary file beside the note, then replaces it, so
    a crash mid-save never leaves half a note.

    Args:
        relative: The note's workspace-relative path.
        content: The whole new text.
        expected_mtime_ns: The modification time the editor read the note
            at; None writes regardless (a note that didn't exist, or the
            reader choosing to overwrite).

    Returns:
        The saved note with its new modification time.

    Raises:
        Conflict: The file changed on disk since ``expected_mtime_ns``.
        SkylabError: The text is too large, or a notebook's isn't a notebook.
    """
    path = _note_path(relative)
    data = content.encode("utf-8")
    if len(data) > _size_limit(path):
        raise SkylabError("That is too large to save.")
    if path.suffix.lower() == NOTEBOOK_SUFFIX:
        _check_notebook(content)
    if expected_mtime_ns is not None and path.exists():
        current = path.stat().st_mtime_ns
        if current != expected_mtime_ns:
            raise Conflict("This note changed on disk since you opened it.", current)
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, temporary = tempfile.mkstemp(dir=path.parent, prefix=".skylab-", suffix=".tmp")
    try:
        with os.fdopen(handle, "wb") as stream:
            stream.write(data)
        os.replace(temporary, path)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)
        raise
    return Note(path=relative_to_root(path), content=content, mtime_ns=path.stat().st_mtime_ns)


def clean_name(title: str, fallback: str) -> str:
    """Make a title safe to use as a file or folder name on every platform.

    Args:
        title: The exploration's, paper's or reader's chosen name.
        fallback: The name to use when nothing usable is left.

    Returns:
        The title without characters any platform forbids, its whitespace
        collapsed, trimmed of the dots and spaces Windows drops, at most
        :data:`MAX_NAME_CHARS` long, never hidden and never a reserved
        device name.
    """
    name = _FORBIDDEN.sub(" ", title)
    name = re.sub(r"\s+", " ", name).strip(" .")[:MAX_NAME_CHARS].strip(" .")
    if not name:
        name = fallback
    if name.split(".")[0].casefold() in _RESERVED:
        name = f"{name}_"
    return name


def _free_name(folder: Path, name: str, suffix: str = "") -> Path:
    """The first ``name``, ``name 2``, ``name 3``… not yet taken in a folder.

    Args:
        folder: Where the new entry goes.
        name: The name it would like.
        suffix: Its extension, kept after the number (``.md``).

    Returns:
        A path in ``folder`` that doesn't exist yet.
    """
    candidate = folder / f"{name}{suffix}"
    number = 2
    while candidate.exists():
        candidate = folder / f"{name} {number}{suffix}"
        number += 1
    return candidate


def _folder_or_root(relative: str) -> Path:
    """Resolve a path that must be an existing folder.

    Args:
        relative: The workspace-relative path ("" is the root).

    Returns:
        The absolute folder.

    Raises:
        NotFound: It isn't a folder.
    """
    folder = resolve(relative)
    if not folder.is_dir():
        raise NotFound("That folder isn't there any more.")
    return folder


def create_note(folder: str, name: str | None = None) -> Note:
    """Start an empty note in a folder, numbered if the name is taken.

    Args:
        folder: The workspace-relative folder ("" is the root).
        name: The note's name without ``.md``; None for "Untitled".

    Returns:
        The new, empty note.
    """
    parent = _folder_or_root(folder)
    stem = clean_name(name.removesuffix(NOTE_SUFFIX), "Untitled") if name else "Untitled"
    path = _free_name(parent, stem, NOTE_SUFFIX)
    path.write_text("", encoding="utf-8")
    return Note(path=relative_to_root(path), content="", mtime_ns=path.stat().st_mtime_ns)


def _check_notebook(content: str) -> None:
    """Refuse to save something that isn't a notebook over a ``.ipynb``.

    Only the shape Jupyter needs to open it: a JSON object with a list of
    cells. The browser owns the format beyond that.

    Args:
        content: The notebook's JSON.

    Raises:
        SkylabError: It isn't JSON, or has no list of cells.
    """
    try:
        data = json.loads(content)
    except ValueError as error:
        raise SkylabError("That notebook isn't valid JSON.") from error
    if not isinstance(data, dict) or not isinstance(data.get("cells"), list):
        raise SkylabError("That isn't a notebook: it has no list of cells.")


def create_notebook(folder: str, name: str | None = None) -> Note:
    """Start an empty notebook in a folder, numbered if the name is taken.

    Args:
        folder: The workspace-relative folder ("" is the root).
        name: Its name without ``.ipynb``; None for "Untitled".

    Returns:
        The new notebook.
    """
    parent = _folder_or_root(folder)
    stem = clean_name(name.removesuffix(NOTEBOOK_SUFFIX), "Untitled") if name else "Untitled"
    path = _free_name(parent, stem, NOTEBOOK_SUFFIX)
    notebook = json.loads(json.dumps(EMPTY_NOTEBOOK))
    # Made beside a paper: it carries the paper from the start.
    paper = _paper_above(parent)
    if paper:
        notebook["metadata"][NOTEBOOK_KEY] = {"paper": paper}
    content = json.dumps(notebook, indent=1, ensure_ascii=False) + "\n"
    path.write_text(content, encoding="utf-8")
    return Note(path=relative_to_root(path), content=content, mtime_ns=path.stat().st_mtime_ns)


def create_folder(parent: str, name: str | None = None) -> str:
    """Make a folder, numbered if the name is taken.

    Args:
        parent: The workspace-relative folder it goes in ("" is the root).
        name: Its name; None for "New folder".

    Returns:
        The new folder's workspace-relative path.
    """
    base = _folder_or_root(parent)
    path = _free_name(base, clean_name(name, "New folder") if name else "New folder")
    path.mkdir()
    return relative_to_root(path)


def rename(relative: str, new_name: str) -> str:
    """Rename a file or folder where it sits.

    A note keeps its ``.md`` whether or not the new name repeats it.

    Args:
        relative: What to rename.
        new_name: Its new name (a name, not a path).

    Returns:
        Its new workspace-relative path.

    Raises:
        SkylabError: It's the root itself.
        NotFound: Nothing is there.
        AlreadyExists: The name is taken in that folder.
    """
    path = resolve(relative)
    if path == root():
        raise SkylabError("The Skylab folder itself can't be renamed here.")
    if not path.exists():
        raise NotFound("That isn't there any more.")
    suffix = path.suffix.lower()
    if path.is_file() and suffix in OPENABLE:
        target = path.with_name(clean_name(new_name.removesuffix(path.suffix), "Untitled") + path.suffix)
    else:
        target = path.with_name(clean_name(new_name, path.name))
    if target == path:
        return relative_to_root(path)
    # Case-only renames are the same file on macOS and Windows; let them through.
    if target.exists() and not (target.resolve() == path.resolve()):
        raise AlreadyExists(f"Something called “{target.name}” is already there.")
    path.rename(target)
    return relative_to_root(target)


def move(relative: str, folder: str) -> str:
    """Move a file or folder into another folder, keeping its name.

    Args:
        relative: What to move.
        folder: The folder it goes into ("" is the top).

    Returns:
        Its new workspace-relative path (unchanged if it was already there).

    Raises:
        SkylabError: It's the root itself, or a folder going inside itself.
        NotFound: Nothing is there, or the destination isn't a folder.
        AlreadyExists: The destination already has something by that name.
    """
    path = resolve(relative)
    if path == root():
        raise SkylabError("The Skylab folder itself can't be moved here.")
    if not path.exists():
        raise NotFound("That isn't there any more.")
    destination = _folder_or_root(folder)
    if destination == path or destination.is_relative_to(path):
        raise SkylabError("A folder can't go inside itself.")
    if destination == path.parent:
        return relative_to_root(path)
    target = destination / path.name
    if target.exists():
        raise AlreadyExists(f"Something called “{path.name}” is already there.")
    # Notebooks leaving their paper's folder take the paper with them.
    _carry_papers_under(path)
    path.rename(target)
    return relative_to_root(target)


def copy(relative: str, folder: str) -> str:
    """Copy a file or folder into a folder (v9.54.0): the tree's Copy, then
    Paste.

    The copy keeps the name, numbered when it's taken (``notes 2.md``), so
    pasting where the original sits makes a second one beside it. **Hidden
    files are left behind**, the ownership markers among them: a copied
    paper folder is the reader's plain folder, never a second home for the
    paper (:func:`locate` searches the whole tree by marker). Notebooks in
    the copy keep the paper they had where they were copied from, as a moved
    one does; notes go by where they land.

    Args:
        relative: What to copy.
        folder: The folder the copy goes into ("" is the top).

    Returns:
        The copy's workspace-relative path.

    Raises:
        SkylabError: It's the root itself, or a folder copied inside itself.
        NotFound: Nothing is there, or the destination isn't a folder.
    """
    path = resolve(relative)
    if path == root():
        raise SkylabError("The Skylab folder itself can't be copied here.")
    if not path.exists():
        raise NotFound("That isn't there any more.")
    destination = _folder_or_root(folder)
    if path.is_dir() and (destination == path or destination.is_relative_to(path)):
        raise SkylabError("A folder can't be copied inside itself.")
    if path.is_file():
        target = _free_name(destination, path.stem, path.suffix)
        shutil.copy2(path, target)
        copied = [(path, target)]
    else:
        target = _free_name(destination, path.name)
        shutil.copytree(path, target, ignore=shutil.ignore_patterns(".*"))
        copied = [
            (path / each.relative_to(target), each)
            for each in target.rglob(f"*{NOTEBOOK_SUFFIX}")
            if each.is_file()
        ]
    for original, duplicate in copied:
        if duplicate.suffix.lower() != NOTEBOOK_SUFFIX:
            continue
        paper = _paper_above(original.parent)
        if paper:
            _carry_paper(duplicate, paper)
    return relative_to_root(target)


def trash(relative: str) -> None:
    """Move a file or folder to the system Trash; never delete it outright.

    Args:
        relative: What to throw away.

    Raises:
        SkylabError: It's the root itself.
        NotFound: Nothing is there.
    """
    path = resolve(relative)
    if path == root():
        raise SkylabError("The Skylab folder itself can't be thrown away here.")
    if not path.exists():
        raise NotFound("That isn't there any more.")
    send2trash(path)


def absolute(relative: str) -> Path:
    """The real path of something in the workspace, for opening it elsewhere.

    Args:
        relative: Its workspace-relative path.

    Returns:
        Its absolute path.

    Raises:
        NotFound: Nothing is there.
    """
    path = resolve(relative)
    if not path.exists():
        raise NotFound("That isn't there any more.")
    return path


def reveal(relative: str) -> None:
    """Show a file or folder in the system's file manager (Finder, Explorer…).

    The file itself is selected where the platform allows (macOS, Windows);
    elsewhere its folder opens.

    Args:
        relative: Its workspace-relative path.

    Raises:
        NotFound: Nothing is there.
    """
    path = absolute(relative)
    if sys.platform == "darwin":
        command = ["open", "-R", str(path)]
    elif os.name == "nt":
        command = ["explorer", f"/select,{path}"]
    else:
        command = ["xdg-open", str(path if path.is_dir() else path.parent)]
    subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def _marker(folder: Path) -> dict[str, str] | None:
    """Read a folder's ownership marker.

    Args:
        folder: The folder to check.

    Returns:
        The marker's string fields (``kind``, ``id``, and for a paper since
        v9.18.0 ``exploration``), or None for a folder of the reader's own
        (or a marker that can't be read).
    """
    try:
        data = json.loads((folder / MARKER).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not (isinstance(data, dict) and isinstance(data.get("kind"), str) and isinstance(data.get("id"), str)):
        return None
    return {key: value for key, value in data.items() if isinstance(value, str)}


def _mark(folder: Path, marker: dict[str, str]) -> None:
    """Write a folder's ownership marker.

    Args:
        folder: The folder.
        marker: Its owner: ``kind``, ``id``, and a paper's ``exploration``.
    """
    (folder / MARKER).write_text(json.dumps(marker), encoding="utf-8")


def _marked_folders() -> list[tuple[Path, dict[str, str]]]:
    """Every folder in the workspace that carries a marker, shallowest first.

    The whole tree is searched (v9.18.0, Patrick: a folder dragged anywhere
    is still its owner's), never through a symlink, and within the tree's
    own entry cap. Shallowest first, then by name, so a folder copied in
    Finder (two folders with one marker) resolves the same way every time.

    Returns:
        ``(folder, marker)`` pairs.
    """
    found: list[tuple[Path, dict[str, str]]] = []
    budget = MAX_TREE_ENTRIES
    queue = [root()]
    while queue and budget > 0:
        folder = queue.pop(0)
        try:
            children = sorted(child for child in folder.iterdir() if not child.name.startswith("."))
        except OSError:
            continue
        for child in children:
            budget -= 1
            if not child.is_dir() or child.is_symlink():
                continue
            marker = _marker(child)
            if marker:
                found.append((child, marker))
            queue.append(child)
    return found


def folders_of(exploration_id: str) -> list[Path]:
    """The folders an exploration owns: its own, and its papers' (v10.16.0,
    Welcome back looks in them for a notebook whose last run failed).

    Args:
        exploration_id: The exploration.

    Returns:
        The folders, shallowest first; none when it has no folder yet.
    """
    return [folder for folder, marker in _marked_folders()
            if (marker.get("kind") == "exploration" and marker.get("id") == exploration_id)
            or (marker.get("kind") == "paper" and marker.get("exploration") == exploration_id)]


def paper_of(relative: str) -> dict[str, str] | None:
    """The paper a file belongs to, if any: for Nova's grounding and links.

    A notebook's own metadata first (``NOTEBOOK_KEY``: the paper it was made
    beside, which it carries when moved), then the nearest folder at or
    above it marked as a paper's (v9.21.0). A paper's folder may have been
    dragged anywhere, so it's the marker that counts, not the path's shape.

    Args:
        relative: The file's workspace-relative path.

    Returns:
        ``{id, ref, title, exploration?}`` (``ref`` how Nova reads it,
        falling back to the id; ``title`` falling back to the folder's name;
        ``exploration`` the one whose folder it sits in, so a link from
        another exploration goes to that exploration's paper thread), or
        None when no folder above it belongs to a paper.
    """
    try:
        path = resolve(relative)
    except SkylabError:
        return None
    carried = _carried_paper(path)
    return carried or _paper_above(path.parent)


def _paper_above(folder: Path) -> dict[str, str] | None:
    """The paper of the nearest folder at or above this one marked a paper's.

    Args:
        folder: Where to start looking, upwards.

    Returns:
        ``{id, ref, title, exploration?}``, or for a library source's folder
        ``{id, ref, title, source}`` (``id`` and ``ref`` its ``source:<id>``),
        or None.
    """
    base = root()
    while folder.is_relative_to(base) and folder != base:
        marker = _marker(folder)
        if marker and marker.get("kind") == "source":
            # A library source's folder (2026-12-22): read by the address the
            # Reader and the PDF routes know it by, owned by no exploration.
            address = SOURCE_PREFIX + marker["id"]
            return {
                "id": address,
                "ref": address,
                "title": marker.get("title") or folder.name,
                "source": marker["id"],
            }
        if marker and marker.get("kind") == "paper":
            found = {
                "id": marker["id"],
                "ref": marker.get("ref") or marker["id"],
                "title": marker.get("title") or folder.name,
            }
            owner = marker.get("exploration") or _exploration_above(folder.parent, base)
            return {**found, "exploration": owner} if owner else found
        folder = folder.parent
    return None


def _carried_paper(path: Path) -> dict[str, str] | None:
    """The paper a notebook carries in its own metadata, if it carries one.

    Args:
        path: The file.

    Returns:
        The paper, or None: not a notebook, unreadable, or carrying none.
    """
    if path.suffix.lower() != NOTEBOOK_SUFFIX or not path.is_file():
        return None
    try:
        notebook = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    metadata = notebook.get("metadata") if isinstance(notebook, dict) else None
    ours = metadata.get(NOTEBOOK_KEY) if isinstance(metadata, dict) else None
    paper = ours.get("paper") if isinstance(ours, dict) else None
    if not isinstance(paper, dict) or not isinstance(paper.get("id"), str):
        return None
    return {key: str(value) for key, value in paper.items() if isinstance(value, str) and value}


def _carry_paper(path: Path, paper: dict[str, str]) -> None:
    """Write a paper into a notebook's metadata, unless it carries one.

    Written in place like a save (a temporary file, then a rename), keeping
    the file's own indentation of one space, as Jupyter writes it.

    Args:
        path: The notebook.
        paper: The paper to carry.
    """
    if _carried_paper(path) is not None:
        return
    try:
        notebook = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return
    if not isinstance(notebook, dict):
        return
    metadata = notebook.setdefault("metadata", {})
    if not isinstance(metadata, dict):
        return
    ours = metadata.setdefault(NOTEBOOK_KEY, {})
    if not isinstance(ours, dict):
        return
    ours["paper"] = paper
    handle, temporary = tempfile.mkstemp(dir=path.parent, prefix=".skylab-", suffix=".tmp")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as stream:
            stream.write(json.dumps(notebook, indent=1, ensure_ascii=False) + "\n")
        os.replace(temporary, path)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)
        raise


def _carry_papers_under(path: Path) -> None:
    """Before a move: every notebook at or under this path takes the paper
    its folder gives it now, if it carries none, so it keeps it wherever it
    lands.

    Args:
        path: The file or folder about to move.
    """
    notebooks = (
        [path]
        if path.is_file()
        else [
            each
            for each in path.rglob(f"*{NOTEBOOK_SUFFIX}")
            if not any(part.startswith(".") for part in each.relative_to(path).parts)
        ]
    )
    for notebook in notebooks:
        if notebook.suffix.lower() != NOTEBOOK_SUFFIX:
            continue
        paper = _paper_above(notebook.parent)
        if paper:
            _carry_paper(notebook, paper)


def exploration_of(relative: str) -> str | None:
    """The exploration a file was made in: the one whose folder it sits in
    (v9.21.0), for the banner over it in another exploration.

    Args:
        relative: The file's workspace-relative path.

    Returns:
        The exploration's id, or None (Skylab's top level, or a folder no
        exploration made).
    """
    try:
        path = resolve(relative)
    except SkylabError:
        return None
    paper = _paper_above(path.parent)
    if paper and paper.get("exploration"):
        return paper["exploration"]
    return _exploration_above(path.parent, root())


def _exploration_above(folder: Path, base: Path) -> str | None:
    """The exploration whose folder holds this one, for a paper marker made
    before markers named it.

    Args:
        folder: Where to start looking, upwards.
        base: The workspace root, where looking stops.

    Returns:
        The exploration's id, or None.
    """
    while folder.is_relative_to(base) and folder != base:
        marker = _marker(folder)
        if marker and marker.get("kind") == "exploration":
            return str(marker["id"])
        folder = folder.parent
    return None


def _new_owned_folder(parent: Path, marker: dict[str, str], title: str, fallback: str) -> Path:
    """Make an owner's folder, named after it and numbered if the name is taken.

    Args:
        parent: Where it goes.
        marker: Its owner.
        title: Its owner's name now.
        fallback: The name to use when the title leaves nothing usable.

    Returns:
        The new folder.
    """
    folder = _free_name(parent, clean_name(title, fallback))
    folder.mkdir(parents=True)
    _mark(folder, marker)
    return folder


def locate(
    exploration_id: str,
    exploration_name: str,
    paper_id: str | None = None,
    paper_title: str | None = None,
    paper_ref: str | None = None,
) -> str:
    """The folder an exploration (or one of its papers) owns, made if missing.

    Opening a paper's Skylab card is what calls this (Patrick, 2026-12-02:
    the folder appears when the card is opened, not for every paper ever
    opened), so the card always lands somewhere real.

    **The whole tree is searched for the marker** (v9.18.0), so a folder the
    reader dragged anywhere, or renamed in Finder, is still found. A paper's
    marker names its exploration too, because one paper can have a folder in
    each of several explorations. A paper folder made by v9.17.x has no
    exploration in its marker; it is recognised where v9.17.x put it, directly
    inside its exploration's folder, and its marker is upgraded there.

    Args:
        exploration_id: The saved exploration's id.
        exploration_name: Its name now, for a new folder.
        paper_id: The paper's id, for the paper's own subfolder.
        paper_title: The paper's title, for a new subfolder.
        paper_ref: How Nova reads the paper (its arXiv id when it has one,
            else the provider's id; v9.21.0), kept in the marker with its
            title so a question asked in Skylab is grounded in the paper.

    Returns:
        The folder's workspace-relative path.
    """
    marked = _marked_folders()
    owner = {"kind": "paper", "id": paper_id or "", "exploration": exploration_id}
    # What the marker also carries for Nova (v9.21.0); not part of who owns it.
    extra = {key: value for key, value in (("ref", paper_ref), ("title", paper_title)) if value}
    if paper_id:
        for folder, marker in marked:
            if all(marker.get(key) == value for key, value in owner.items()):
                if any(marker.get(key) != value for key, value in extra.items()):
                    _mark(folder, {**marker, **extra})
                return relative_to_root(folder)
    exploration = next(
        (
            folder
            for folder, marker in marked
            if marker.get("kind") == "exploration" and marker.get("id") == exploration_id
        ),
        None,
    )
    if exploration is None:
        exploration = _new_owned_folder(
            root(), {"kind": "exploration", "id": exploration_id}, exploration_name, "Untitled exploration"
        )
    if not paper_id:
        return relative_to_root(exploration)
    for child in sorted(exploration.iterdir()):
        legacy = _marker(child) if child.is_dir() else None
        if legacy == {"kind": "paper", "id": paper_id}:
            _mark(child, {**owner, **extra})
            return relative_to_root(child)
    return relative_to_root(
        _new_owned_folder(exploration, {**owner, **extra}, paper_title or "", "Untitled paper")
    )


def locate_source(source_id: str, source_title: str | None = None) -> str:
    """The folder a library source owns, made if missing (2026-12-22).

    Patrick's choices: it lives in ``Library/<source>``, one top-level
    ``Library`` folder for every source's, since a source belongs to the
    library and not to any exploration; it is named after the source's title
    as it is (a filename included: the reader renames it, and the marker
    still finds it); and removing the source leaves it. Both folders are
    found by their markers wherever the reader has moved them.

    Args:
        source_id: The library source's id.
        source_title: Its title now, for a new folder and for Nova.

    Returns:
        The folder's workspace-relative path.
    """
    marked = _marked_folders()
    for folder, marker in marked:
        if marker.get("kind") == "source" and marker.get("id") == source_id:
            if source_title and marker.get("title") != source_title:
                _mark(folder, {**marker, "title": source_title})
            return relative_to_root(folder)
    library = next((folder for folder, marker in marked if marker.get("kind") == "library"), None)
    if library is None:
        library = _new_owned_folder(root(), {"kind": "library", "id": "library"}, LIBRARY_FOLDER, LIBRARY_FOLDER)
    owner = {"kind": "source", "id": source_id, **({"title": source_title} if source_title else {})}
    return relative_to_root(_new_owned_folder(library, owner, source_title or "", "Untitled source"))
