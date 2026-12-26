"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The seam between Skylab's files layer (``workspace.py``) and wherever the
files actually are (v10.25.0, the Lab's stage 7, step 3). A **store** holds
the Skylab folder: it lists, reads, writes, renames, copies and throws away
what is in it, by **workspace-relative paths** (``/``-separated, ``""`` for
the top), and nothing else. Everything Skylab *means* by those files (what
is a note, which folder a paper owns, refusing to clobber an edit made
elsewhere) stays in ``workspace.py``, written once for every store.

The store trusts the path it is given. Turning what the browser sends into a
safe path (no ``..``, nothing hidden, nothing absolute) is the workspace's
job, done before any store sees it.

A store signals trouble the way the filesystem does, with ``OSError`` and
its subclasses (``FileNotFoundError`` for a missing path), so the workspace
turns them into the reader's messages in one place, whichever store it has.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import posixpath
from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass(frozen=True)
class Entry:
    """One file or folder in a store, as listed or looked up.

    Attributes:
        name: Its own name.
        path: Its workspace-relative path.
        folder: Whether it is a folder.
        link: Whether it is a symlink: listed where it sits, never walked
            into, so the tree can't loop (the Jupyter store never reports
            one: the server keeps its own paths inside its root).
        mtime_ns: When it last changed, in nanoseconds since the epoch: the
            version a save names to refuse clobbering a change.
        size: Its size in bytes (0 for a folder).
    """

    name: str
    path: str
    folder: bool
    link: bool
    mtime_ns: int
    size: int


def join(folder: str, name: str) -> str:
    """A workspace-relative path inside a folder.

    Args:
        folder: The folder's workspace-relative path ("" is the top).
        name: A name, or a ``/``-separated path below it.

    Returns:
        The joined path.
    """
    return posixpath.join(folder, name) if folder else name


def parent(path: str) -> str:
    """The folder a workspace-relative path sits in.

    Args:
        path: The path.

    Returns:
        Its folder ("" for something at the top).
    """
    return posixpath.dirname(path)


def is_within(path: str, folder: str) -> bool:
    """Whether a path is a folder or anything inside it.

    Args:
        path: The path to test.
        folder: The folder.

    Returns:
        True when ``path`` is ``folder`` or below it ("" holds everything).
    """
    return not folder or path == folder or path.startswith(f"{folder}/")


class Store(ABC):
    """Where the Skylab folder's files are, by workspace-relative path."""

    @abstractmethod
    def display_root(self) -> str:
        """The folder as the reader would write it (``~/skylab``).

        Returns:
            The top of the store, for the tree's heading.
        """

    @abstractmethod
    def root_path(self) -> str:
        """The folder's full address, for copying a path out of the tree.

        Returns:
            The top of the store, in full.
        """

    @abstractmethod
    def stat(self, path: str) -> Entry | None:
        """Look one path up.

        Args:
            path: The workspace-relative path ("" is the top).

        Returns:
            Its entry, or None when nothing is there.
        """

    @abstractmethod
    def list(self, folder: str) -> list[Entry]:
        """What a folder holds, hidden names left out, in no set order.

        Args:
            folder: The workspace-relative folder ("" is the top).

        Returns:
            Its entries.

        Raises:
            OSError: It can't be listed.
        """

    @abstractmethod
    def read(self, path: str) -> bytes:
        """A file's bytes.

        Args:
            path: The workspace-relative file.

        Returns:
            Its whole content.

        Raises:
            OSError: It can't be read (``FileNotFoundError`` when missing).
        """

    @abstractmethod
    def write(self, path: str, data: bytes) -> Entry:
        """Write a whole file, its folders made as needed.

        The write must never leave half a file behind.

        Args:
            path: The workspace-relative file.
            data: Its whole new content.

        Returns:
            The written file's entry, with its new modification time.

        Raises:
            OSError: It can't be written.
        """

    @abstractmethod
    def make_folder(self, path: str) -> None:
        """Make a folder, and any folders above it that are missing.

        Args:
            path: The workspace-relative folder.

        Raises:
            OSError: It can't be made.
        """

    @abstractmethod
    def rename(self, path: str, target: str) -> None:
        """Rename or move a file or folder.

        Args:
            path: What to move.
            target: Its new workspace-relative path; its folder exists.

        Raises:
            OSError: It can't be moved.
        """

    @abstractmethod
    def copy(self, path: str, target: str) -> None:
        """Copy a file, or a folder and everything in it but hidden files.

        Args:
            path: What to copy.
            target: The copy's workspace-relative path; nothing is there yet.

        Raises:
            OSError: It can't be copied.
        """

    @abstractmethod
    def trash(self, path: str) -> None:
        """Throw a file or folder away, recoverably where the store can.

        Args:
            path: What to throw away.

        Raises:
            OSError: It can't be thrown away.
        """
