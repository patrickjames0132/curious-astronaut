"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Skylab workspace: list it, read and write its Markdown notes and
(since v9.19.0) notebooks, make, rename, move and trash its folders and
files, and find (or make) the folder an exploration or a paper owns.

**Every path is relative to the root and stays inside it.** The browser only
ever names paths like ``Attention/notes.md``; :func:`_clean` normalises one
and refuses anything that would land outside the root (``..``, an absolute
path), or that names a hidden file. Hidden
files are where the ownership markers live, so the reader's UI can neither
see nor overwrite them.

**A folder knows whose it is by a hidden marker** (:data:`MARKER`, a small
JSON file inside it holding ``{"kind", "id"}``, and for a paper its
``exploration`` too), not by its name or place. Folders are named after the
exploration or paper when they're made; the reader may rename them (in
JupyterLab too) or drag them anywhere in the tree (:func:`move`), and the marker is how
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
changed since (JupyterLab, a kernel, another tab), the save raises
:class:`Conflict` instead of overwriting, and the reader chooses.

**The files live on a Jupyter server, never on this device** (v10.25.0, the
Lab's stage 7, step 3; Patrick, 2026-12-26: Skylab works only over HTTP).
Everything here works on workspace-relative paths and asks :func:`store`,
the server's contents API (``stores/``), to list, read and write them. With
no server set, every call raises :class:`NoServer`, and Skylab shows the
reader where to set one. What the files *mean* (notes, notebooks, markers,
conflicts) is decided here, the store only carries them.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import posixpath
import re
from dataclasses import dataclass
from pathlib import PurePosixPath
from typing import Any

from .errors import AlreadyExists, Conflict, NoServer, NotFound, OutsideRoot, SkylabError
from .server import configured_server
from .stores import Entry, JupyterStore, Store, is_within, join, parent

__all__ = ["AlreadyExists", "Conflict", "NoServer", "NotFound", "OutsideRoot", "SkylabError"]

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


@dataclass(frozen=True)
class Note:
    """One note's text and the modification time it was read at."""

    path: str
    content: str
    mtime_ns: int


def store() -> JupyterStore:
    """Where the Skylab folder is: the Jupyter server Settings name.

    Returns:
        The store holding it, made for this one request.

    Raises:
        NoServer: No server is set.
    """
    server = configured_server()
    if server is None:
        raise NoServer()
    return JupyterStore(server)


def display_root() -> str:
    """The folder's name for the tree's heading: the server's host.

    Returns:
        ``host:port``.
    """
    return store().display_root()


def _clean(relative: str) -> str:
    """Turn the browser's path into a safe workspace-relative one.

    Args:
        relative: A ``/``-separated path relative to the root; empty or
            ``.`` is the root itself.

    Returns:
        The path, normalised (``""`` for the root). It need not exist yet.

    Raises:
        OutsideRoot: The path is absolute, climbs out of the root, or names
            a hidden file or folder.
    """
    parts = [part for part in relative.replace("\\", "/").split("/") if part not in ("", ".")]
    if relative.startswith(("/", "\\")) or re.match(r"^[A-Za-z]:", relative):
        raise OutsideRoot("Paths are relative to the Skylab folder.")
    if any(part == ".." or part.startswith(".") for part in parts):
        raise OutsideRoot("That path is outside the Skylab folder.")
    return "/".join(parts)


def server_folder(relative: str) -> str:
    """The folder a notebook sits in, as the server names it: where its
    kernel starts, so its relative paths find its neighbours.

    Args:
        relative: The notebook's workspace-relative path.

    Returns:
        Its folder's path from the server's root.
    """
    return store().server_path(parent(_clean(relative)))


def _suffix(path: str) -> str:
    """A path's extension, lower-cased (``.md``).

    Args:
        path: The path.

    Returns:
        Its suffix as :class:`pathlib.PurePath` gives it, lower-cased.
    """
    return PurePosixPath(path).suffix.lower()


def _kind(name: str) -> str:
    """What the tree calls a file.

    Args:
        name: Its name.

    Returns:
        ``note``, ``notebook`` or ``file``.
    """
    return {NOTE_SUFFIX: "note", NOTEBOOK_SUFFIX: "notebook"}.get(_suffix(name), "file")


def tree() -> dict[str, Any]:
    """List the whole workspace, folders first, hidden files left out.

    Returns:
        ``{root, root_path, entries, truncated}``: the root for display and
        in full, a nested list of ``{name, path, kind, children?}``
        (``kind`` is ``folder``, ``note``, ``notebook`` or ``file``), and
        whether :data:`MAX_TREE_ENTRIES` cut it short.
    """
    files = store()
    budget = [MAX_TREE_ENTRIES]

    def walk(folder: str) -> list[dict[str, Any]]:
        try:
            children = files.list(folder)
        except OSError:
            return []
        children.sort(key=lambda child: (not child.folder, child.name.casefold()))
        entries: list[dict[str, Any]] = []
        for child in children:
            if budget[0] <= 0:
                break
            budget[0] -= 1
            # A symlink may point anywhere: it is listed where it sits but
            # never walked into.
            if child.folder and not child.link:
                entries.append({"name": child.name, "path": child.path, "kind": "folder",
                                "children": walk(child.path)})
            else:
                entries.append({"name": child.name, "path": child.path, "kind": _kind(child.name)})
        return entries

    entries = walk("")
    return {
        "root": files.display_root(),
        "root_path": files.root_path(),
        "entries": entries,
        "truncated": budget[0] <= 0,
    }


def _walk_files(files: Store, folder: str) -> list[Entry]:
    """Every file at any depth in a folder, hidden ones and links' insides
    left out, within the tree's own entry cap.

    Args:
        files: The store.
        folder: The workspace-relative folder.

    Returns:
        The files' entries, in no set order.
    """
    found: list[Entry] = []
    budget = MAX_TREE_ENTRIES
    queue = [folder]
    while queue and budget > 0:
        current = queue.pop(0)
        try:
            children = files.list(current)
        except OSError:
            continue
        for child in children:
            budget -= 1
            if child.folder:
                if not child.link:
                    queue.append(child.path)
            else:
                found.append(child)
    return found


def files_under(folder: str) -> list[Entry]:
    """The notes and notebooks at any depth in a folder (v10.25.0, for
    Welcome back, which looks in an exploration's folders).

    Args:
        folder: The workspace-relative folder, as :func:`folders_of` gives it.

    Returns:
        Their entries, in no set order.
    """
    return [entry for entry in _walk_files(store(), folder) if _suffix(entry.name) in OPENABLE]


def _note_path(relative: str) -> str:
    """Clean a path that must name a note or a notebook.

    Args:
        relative: The workspace-relative path.

    Returns:
        The path.

    Raises:
        SkylabError: It doesn't end in ``.md`` or ``.ipynb``.
    """
    path = _clean(relative)
    if _suffix(path) not in OPENABLE:
        raise SkylabError("Skylab opens Markdown notes (.md) and notebooks (.ipynb).")
    return path


def _size_limit(path: str) -> int:
    """The largest file of this kind Skylab opens or saves.

    Args:
        path: The note or notebook.

    Returns:
        The limit in bytes.
    """
    return MAX_NOTEBOOK_BYTES if _suffix(path) == NOTEBOOK_SUFFIX else MAX_NOTE_BYTES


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
    files = store()
    path = _note_path(relative)
    entry = files.stat(path)
    if entry is None or entry.folder:
        raise NotFound("That note isn't there any more.")
    if entry.size > _size_limit(path):
        raise SkylabError("That file is too large to open here.")
    try:
        content = files.read(path).decode("utf-8")
    except FileNotFoundError as error:
        raise NotFound("That note isn't there any more.") from error
    except UnicodeDecodeError as error:
        raise SkylabError("That file isn't text Skylab can read.") from error
    return Note(path=path, content=content, mtime_ns=entry.mtime_ns)


def write_note(relative: str, content: str, expected_mtime_ns: int | None) -> Note:
    """Save a note, refusing to overwrite a change made elsewhere.

    The store writes it whole or not at all, so a crash mid-save never
    leaves half a note.

    Args:
        relative: The note's workspace-relative path.
        content: The whole new text.
        expected_mtime_ns: The modification time the editor read the note
            at; None writes regardless (a note that didn't exist, or the
            reader choosing to overwrite).

    Returns:
        The saved note with its new modification time.

    Raises:
        Conflict: The file changed since ``expected_mtime_ns``.
        SkylabError: The text is too large, or a notebook's isn't a notebook.
    """
    files = store()
    path = _note_path(relative)
    data = content.encode("utf-8")
    if len(data) > _size_limit(path):
        raise SkylabError("That is too large to save.")
    if _suffix(path) == NOTEBOOK_SUFFIX:
        _check_notebook(content)
    if expected_mtime_ns is not None:
        current = files.stat(path)
        if current is not None and current.mtime_ns != expected_mtime_ns:
            raise Conflict("This note changed on disk since you opened it.", current.mtime_ns)
    saved = files.write(path, data)
    return Note(path=path, content=content, mtime_ns=saved.mtime_ns)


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


def _free_name(files: Store, folder: str, name: str, suffix: str = "") -> str:
    """The first ``name``, ``name 2``, ``name 3``… not yet taken in a folder.

    Args:
        files: The store.
        folder: Where the new entry goes.
        name: The name it would like.
        suffix: Its extension, kept after the number (``.md``).

    Returns:
        A workspace-relative path in ``folder`` that doesn't exist yet.
    """
    candidate = join(folder, f"{name}{suffix}")
    number = 2
    while files.stat(candidate) is not None:
        candidate = join(folder, f"{name} {number}{suffix}")
        number += 1
    return candidate


def _folder_or_root(relative: str, files: Store) -> str:
    """Clean a path that must be an existing folder.

    Args:
        relative: The workspace-relative path ("" is the root).
        files: The store.

    Returns:
        The folder's path.

    Raises:
        NotFound: It isn't a folder.
    """
    folder = _clean(relative)
    entry = files.stat(folder)
    if entry is None or not entry.folder:
        raise NotFound("That folder isn't there any more.")
    return folder


def _existing(relative: str, files: Store, verb: str) -> tuple[str, Entry]:
    """Clean a path that must name something other than the root.

    Args:
        relative: The workspace-relative path.
        files: The store.
        verb: What is being done, for the refusal (``renamed``).

    Returns:
        The path and its entry.

    Raises:
        SkylabError: It's the root itself.
        NotFound: Nothing is there.
    """
    path = _clean(relative)
    if not path:
        raise SkylabError(f"The Skylab folder itself can't be {verb} here.")
    entry = files.stat(path)
    if entry is None:
        raise NotFound("That isn't there any more.")
    return path, entry


def create_note(folder: str, name: str | None = None) -> Note:
    """Start an empty note in a folder, numbered if the name is taken.

    Args:
        folder: The workspace-relative folder ("" is the root).
        name: The note's name without ``.md``; None for "Untitled".

    Returns:
        The new, empty note.
    """
    files = store()
    parent_folder = _folder_or_root(folder, files)
    stem = clean_name(name.removesuffix(NOTE_SUFFIX), "Untitled") if name else "Untitled"
    path = _free_name(files, parent_folder, stem, NOTE_SUFFIX)
    return Note(path=path, content="", mtime_ns=files.write(path, b"").mtime_ns)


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
    files = store()
    parent_folder = _folder_or_root(folder, files)
    stem = clean_name(name.removesuffix(NOTEBOOK_SUFFIX), "Untitled") if name else "Untitled"
    path = _free_name(files, parent_folder, stem, NOTEBOOK_SUFFIX)
    notebook = json.loads(json.dumps(EMPTY_NOTEBOOK))
    # Made beside a paper: it carries the paper from the start.
    paper = _paper_above(files, parent_folder)
    if paper:
        notebook["metadata"][NOTEBOOK_KEY] = {"paper": paper}
    content = json.dumps(notebook, indent=1, ensure_ascii=False) + "\n"
    return Note(path=path, content=content, mtime_ns=files.write(path, content.encode("utf-8")).mtime_ns)


def create_folder(parent_folder: str, name: str | None = None) -> str:
    """Make a folder, numbered if the name is taken.

    Args:
        parent_folder: The workspace-relative folder it goes in ("" is the root).
        name: Its name; None for "New folder".

    Returns:
        The new folder's workspace-relative path.
    """
    files = store()
    base = _folder_or_root(parent_folder, files)
    path = _free_name(files, base, clean_name(name, "New folder") if name else "New folder")
    files.make_folder(path)
    return path


def rename(relative: str, new_name: str) -> str:
    """Rename a file or folder where it sits.

    A note keeps its ``.md`` whether or not the new name repeats it.

    Args:
        relative: What to rename.
        new_name: Its new name (a name, not a path).

    Returns:
        Its new workspace-relative path.

    Raises:
        AlreadyExists: The name is taken in that folder.
    """
    files = store()
    path, entry = _existing(relative, files, "renamed")
    name = posixpath.basename(path)
    suffix = PurePosixPath(name).suffix
    if not entry.folder and suffix.lower() in OPENABLE:
        target = join(parent(path), clean_name(new_name.removesuffix(suffix), "Untitled") + suffix)
    else:
        target = join(parent(path), clean_name(new_name, name))
    if target == path:
        return path
    if files.stat(target) is not None:
        raise AlreadyExists(f"Something called “{posixpath.basename(target)}” is already there.")
    files.rename(path, target)
    return target


def move(relative: str, folder: str) -> str:
    """Move a file or folder into another folder, keeping its name.

    Args:
        relative: What to move.
        folder: The folder it goes into ("" is the top).

    Returns:
        Its new workspace-relative path (unchanged if it was already there).

    Raises:
        SkylabError: A folder going inside itself.
        AlreadyExists: The destination already has something by that name.
    """
    files = store()
    path, entry = _existing(relative, files, "moved")
    destination = _folder_or_root(folder, files)
    if is_within(destination, path):
        raise SkylabError("A folder can't go inside itself.")
    if destination == parent(path):
        return path
    name = posixpath.basename(path)
    target = join(destination, name)
    if files.stat(target) is not None:
        raise AlreadyExists(f"Something called “{name}” is already there.")
    # Notebooks leaving their paper's folder take the paper with them.
    _carry_papers_under(files, path, entry)
    files.rename(path, target)
    return target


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
        SkylabError: A folder copied inside itself.
    """
    files = store()
    path, entry = _existing(relative, files, "copied")
    destination = _folder_or_root(folder, files)
    if entry.folder and is_within(destination, path):
        raise SkylabError("A folder can't be copied inside itself.")
    name = PurePosixPath(posixpath.basename(path))
    if entry.folder:
        target = _free_name(files, destination, name.name)
        files.copy(path, target)
        copied = [
            (join(path, each.path[len(target) + 1:]), each.path)
            for each in _walk_files(files, target)
            if _suffix(each.name) == NOTEBOOK_SUFFIX
        ]
    else:
        target = _free_name(files, destination, name.stem, name.suffix)
        files.copy(path, target)
        copied = [(path, target)]
    for original, duplicate in copied:
        if _suffix(duplicate) != NOTEBOOK_SUFFIX:
            continue
        paper = _paper_above(files, parent(original))
        if paper:
            _carry_paper(files, duplicate, paper)
    return target


def trash(relative: str) -> None:
    """Throw a file or folder away, recoverably (the system Trash on this
    device); never delete it outright.

    Args:
        relative: What to throw away.
    """
    files = store()
    path, _ = _existing(relative, files, "thrown away")
    files.trash(path)


def _marker(files: Store, folder: str) -> dict[str, str] | None:
    """Read a folder's ownership marker.

    Args:
        files: The store.
        folder: The folder to check.

    Returns:
        The marker's string fields (``kind``, ``id``, and for a paper since
        v9.18.0 ``exploration``), or None for a folder of the reader's own
        (or a marker that can't be read).
    """
    try:
        data = json.loads(files.read(join(folder, MARKER)))
    except (OSError, ValueError):
        return None
    if not (isinstance(data, dict) and isinstance(data.get("kind"), str) and isinstance(data.get("id"), str)):
        return None
    return {key: value for key, value in data.items() if isinstance(value, str)}


def _mark(files: Store, folder: str, marker: dict[str, str]) -> None:
    """Write a folder's ownership marker.

    Args:
        files: The store.
        folder: The folder.
        marker: Its owner: ``kind``, ``id``, and a paper's ``exploration``.
    """
    files.write(join(folder, MARKER), json.dumps(marker).encode("utf-8"))


def _marked_folders(files: Store) -> list[tuple[str, dict[str, str]]]:
    """Every folder in the workspace that carries a marker, shallowest first.

    The whole tree is searched (v9.18.0, Patrick: a folder dragged anywhere
    is still its owner's), never through a symlink, and within the tree's
    own entry cap. Shallowest first, then by name, so a folder copied in
    Finder (two folders with one marker) resolves the same way every time.

    Args:
        files: The store.

    Returns:
        ``(folder, marker)`` pairs.
    """
    found: list[tuple[str, dict[str, str]]] = []
    budget = MAX_TREE_ENTRIES
    queue = [""]
    while queue and budget > 0:
        folder = queue.pop(0)
        try:
            children = sorted(files.list(folder), key=lambda child: child.name)
        except OSError:
            continue
        for child in children:
            budget -= 1
            if not child.folder or child.link:
                continue
            marker = _marker(files, child.path)
            if marker:
                found.append((child.path, marker))
            queue.append(child.path)
    return found


def folders_of(exploration_id: str) -> list[str]:
    """The folders an exploration owns: its own, and its papers' (v10.16.0,
    Welcome back looks in them for a notebook whose last run failed).

    Args:
        exploration_id: The exploration.

    Returns:
        Their workspace-relative paths, shallowest first; none when it has no
        folder yet.
    """
    return [folder for folder, marker in _marked_folders(store())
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
        None when no folder above it belongs to a paper, or the server
        can't be asked (no server set, or one that fails: Nova still
        answers, only without the paper).
    """
    try:
        files = store()
        path = _clean(relative)
        return _carried_paper(files, path) or _paper_above(files, parent(path))
    except SkylabError:
        return None


def _paper_above(files: Store, folder: str) -> dict[str, str] | None:
    """The paper of the nearest folder at or above this one marked a paper's.

    Args:
        files: The store.
        folder: Where to start looking, upwards.

    Returns:
        ``{id, ref, title, exploration?}``, or for a library source's folder
        ``{id, ref, title, source}`` (``id`` and ``ref`` its ``source:<id>``),
        or None.
    """
    while folder:
        marker = _marker(files, folder)
        if marker and marker.get("kind") == "source":
            # A library source's folder (2026-12-22): read by the address the
            # Reader and the PDF routes know it by, owned by no exploration.
            address = SOURCE_PREFIX + marker["id"]
            return {
                "id": address,
                "ref": address,
                "title": marker.get("title") or posixpath.basename(folder),
                "source": marker["id"],
            }
        if marker and marker.get("kind") == "paper":
            found = {
                "id": marker["id"],
                "ref": marker.get("ref") or marker["id"],
                "title": marker.get("title") or posixpath.basename(folder),
            }
            owner = marker.get("exploration") or _exploration_above(files, parent(folder))
            return {**found, "exploration": owner} if owner else found
        folder = parent(folder)
    return None


def _read_notebook(files: Store, path: str) -> dict[str, Any] | None:
    """A notebook's JSON, if it is a notebook that can be read.

    Args:
        files: The store.
        path: The file.

    Returns:
        The notebook, or None: not a notebook, unreadable, or not an object.
    """
    if _suffix(path) != NOTEBOOK_SUFFIX:
        return None
    entry = files.stat(path)
    if entry is None or entry.folder:
        return None
    try:
        notebook = json.loads(files.read(path))
    except (OSError, ValueError):
        return None
    return notebook if isinstance(notebook, dict) else None


def _carried_paper(files: Store, path: str) -> dict[str, str] | None:
    """The paper a notebook carries in its own metadata, if it carries one.

    Args:
        files: The store.
        path: The file.

    Returns:
        The paper, or None: not a notebook, unreadable, or carrying none.
    """
    notebook = _read_notebook(files, path)
    metadata = notebook.get("metadata") if notebook else None
    ours = metadata.get(NOTEBOOK_KEY) if isinstance(metadata, dict) else None
    paper = ours.get("paper") if isinstance(ours, dict) else None
    if not isinstance(paper, dict) or not isinstance(paper.get("id"), str):
        return None
    return {key: str(value) for key, value in paper.items() if isinstance(value, str) and value}


def _carry_paper(files: Store, path: str, paper: dict[str, str]) -> None:
    """Write a paper into a notebook's metadata, unless it carries one.

    Written whole like a save, keeping the file's own indentation of one
    space, as Jupyter writes it.

    Args:
        files: The store.
        path: The notebook.
        paper: The paper to carry.
    """
    if _carried_paper(files, path) is not None:
        return
    notebook = _read_notebook(files, path)
    if notebook is None:
        return
    metadata = notebook.setdefault("metadata", {})
    if not isinstance(metadata, dict):
        return
    ours = metadata.setdefault(NOTEBOOK_KEY, {})
    if not isinstance(ours, dict):
        return
    ours["paper"] = paper
    files.write(path, (json.dumps(notebook, indent=1, ensure_ascii=False) + "\n").encode("utf-8"))


def _carry_papers_under(files: Store, path: str, entry: Entry) -> None:
    """Before a move: every notebook at or under this path takes the paper
    its folder gives it now, if it carries none, so it keeps it wherever it
    lands.

    Args:
        files: The store.
        path: The file or folder about to move.
        entry: Its entry.
    """
    notebooks = [each.path for each in _walk_files(files, path)] if entry.folder else [path]
    for notebook in notebooks:
        if _suffix(notebook) != NOTEBOOK_SUFFIX:
            continue
        paper = _paper_above(files, parent(notebook))
        if paper:
            _carry_paper(files, notebook, paper)


def exploration_of(relative: str) -> str | None:
    """The exploration a file was made in: the one whose folder it sits in
    (v9.21.0), for the banner over it in another exploration.

    Args:
        relative: The file's workspace-relative path.

    Returns:
        The exploration's id, or None (Skylab's top level, or a folder no
        exploration made, or the server can't be asked).
    """
    try:
        files = store()
        path = _clean(relative)
        paper = _paper_above(files, parent(path))
        if paper and paper.get("exploration"):
            return paper["exploration"]
        return _exploration_above(files, parent(path))
    except SkylabError:
        return None


def _exploration_above(files: Store, folder: str) -> str | None:
    """The exploration whose folder holds this one, for a paper marker made
    before markers named it.

    Args:
        files: The store.
        folder: Where to start looking, upwards.

    Returns:
        The exploration's id, or None.
    """
    while folder:
        marker = _marker(files, folder)
        if marker and marker.get("kind") == "exploration":
            return str(marker["id"])
        folder = parent(folder)
    return None


def _new_owned_folder(files: Store, parent_folder: str, marker: dict[str, str], title: str, fallback: str) -> str:
    """Make an owner's folder, named after it and numbered if the name is taken.

    Args:
        files: The store.
        parent_folder: Where it goes.
        marker: Its owner.
        title: Its owner's name now.
        fallback: The name to use when the title leaves nothing usable.

    Returns:
        The new folder's path.
    """
    folder = _free_name(files, parent_folder, clean_name(title, fallback))
    files.make_folder(folder)
    _mark(files, folder, marker)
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
    files = store()
    marked = _marked_folders(files)
    owner = {"kind": "paper", "id": paper_id or "", "exploration": exploration_id}
    # What the marker also carries for Nova (v9.21.0); not part of who owns it.
    extra = {key: value for key, value in (("ref", paper_ref), ("title", paper_title)) if value}
    if paper_id:
        for folder, marker in marked:
            if all(marker.get(key) == value for key, value in owner.items()):
                if any(marker.get(key) != value for key, value in extra.items()):
                    _mark(files, folder, {**marker, **extra})
                return folder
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
            files, "", {"kind": "exploration", "id": exploration_id}, exploration_name, "Untitled exploration"
        )
    if not paper_id:
        return exploration
    for child in sorted(files.list(exploration), key=lambda each: each.name):
        legacy = _marker(files, child.path) if child.folder else None
        if legacy == {"kind": "paper", "id": paper_id}:
            _mark(files, child.path, {**owner, **extra})
            return child.path
    return _new_owned_folder(files, exploration, {**owner, **extra}, paper_title or "", "Untitled paper")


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
    files = store()
    marked = _marked_folders(files)
    for folder, marker in marked:
        if marker.get("kind") == "source" and marker.get("id") == source_id:
            if source_title and marker.get("title") != source_title:
                _mark(files, folder, {**marker, "title": source_title})
            return folder
    library = next((folder for folder, marker in marked if marker.get("kind") == "library"), None)
    if library is None:
        library = _new_owned_folder(files, "", {"kind": "library", "id": "library"}, LIBRARY_FOLDER, LIBRARY_FOLDER)
    owner = {"kind": "source", "id": source_id, **({"title": source_title} if source_title else {})}
    return _new_owned_folder(files, library, owner, source_title or "", "Untitled source")


def find_owned(exploration_id: str = "", paper_id: str = "", source_id: str = "") -> str | None:
    """The folder a paper, a library source or an exploration owns, never made.

    The look-only half of :func:`locate` and :func:`locate_source`, for Nova
    asking what notebooks are already there (the Skylab hand-off,
    2026-12-27): a question must not make folders as a side effect, so one
    not made yet is simply None.

    Args:
        exploration_id: The exploration; '' for none (an unsaved one).
        paper_id: The paper, inside that exploration; '' for the
            exploration's own folder.
        source_id: A library source, instead of a paper.

    Returns:
        The folder's workspace-relative path, or None when it isn't there.
    """
    if source_id:
        wanted = {"kind": "source", "id": source_id}
    elif not exploration_id:
        return None
    elif paper_id:
        wanted = {"kind": "paper", "id": paper_id, "exploration": exploration_id}
    else:
        wanted = {"kind": "exploration", "id": exploration_id}
    return next(
        (
            folder
            for folder, marker in _marked_folders(store())
            if all(marker.get(key) == value for key, value in wanted.items())
        ),
        None,
    )


def notebooks_in(folder: str) -> list[str]:
    """The notebooks at any depth in a folder, relative to it, sorted.

    Args:
        folder: The workspace-relative folder.

    Returns:
        Their paths below ``folder`` (``dqn.ipynb``, ``old/try.ipynb``).
    """
    prefix = f"{folder}/" if folder else ""
    return sorted(
        entry.path.removeprefix(prefix)
        for entry in _walk_files(store(), folder)
        if _suffix(entry.name) == NOTEBOOK_SUFFIX
    )


def open_or_create_notebook(folder: str, name: str) -> tuple[str, bool]:
    """The notebook a hand-off lands on: one already in the folder, or a new one.

    ``name`` is what Nova chose (the Skylab hand-off, 2026-12-27): a
    notebook it found with :func:`notebooks_in`, given as its path below the
    folder, or a name for a new one. An existing one is matched by that path
    first, then by its file name anywhere below, case ignored, so
    ``DQN.ipynb`` finds ``old/dqn.ipynb``; nothing matching makes a new one,
    numbered if its name is taken.

    Args:
        folder: The workspace-relative folder ("" is the root).
        name: The notebook's path below the folder, or a new name, with or
            without ``.ipynb``.

    Returns:
        ``(path, created)``: the notebook's workspace-relative path, and
        whether it was just made.
    """
    wanted = name.strip().strip("/")
    if not wanted.casefold().endswith(NOTEBOOK_SUFFIX):
        wanted += NOTEBOOK_SUFFIX
    existing = notebooks_in(folder)
    match = next((each for each in existing if each.casefold() == wanted.casefold()), None)
    if match is None:
        leaf = wanted.rsplit("/", 1)[-1].casefold()
        match = next(
            (each for each in sorted(existing, key=lambda each: each.count("/")) if each.rsplit("/", 1)[-1].casefold() == leaf),
            None,
        )
    if match is not None:
        return join(folder, match), False
    stem = wanted.rsplit("/", 1)[-1].removesuffix(NOTEBOOK_SUFFIX)
    return create_notebook(folder, stem).path, True
