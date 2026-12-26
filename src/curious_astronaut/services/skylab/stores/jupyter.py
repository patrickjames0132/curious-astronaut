"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Skylab's folder on a Jupyter server (v10.25.0, the Lab's stage 7, step 3):
every file read and written over the server's **contents API**, the one
JupyterLab's file browser uses, so the app touches no files of its own.

- ``GET /api/contents/<path>?content=0`` looks one path up; ``content=1``
  on a folder lists it.
- Files travel as **base64** (``type=file``), notebooks included: the
  workspace owns their JSON, and the server would otherwise reshape it.
- ``PUT`` writes a whole file or makes a folder, ``PATCH`` renames, and
  ``DELETE`` throws away (the server's own trash where it keeps one).
- There is no copy for a folder, so a copy is a walk: each file read and
  written again, hidden files left behind.

**The ownership markers are hidden files** (``.skylab.json``), which a Jupyter
server refuses unless it runs with ``--ContentsManager.allow_hidden=True``
(the kernel image does). A refused marker write says so in words the reader
can act on. With the flag, listings include hidden names; the store keeps
them out of what it returns, but remembers them, so looking for the marker of
a folder it has just listed costs no request.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import base64
import posixpath
import uuid
from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote

from ..errors import SkylabError
from ..server import JupyterServer, JupyterServerError
from .base import Entry, Store, join, parent

#: The flag a server needs before it lets Skylab keep its markers.
HIDDEN_FLAG = "--ContentsManager.allow_hidden=True"

#: The epoch, for turning the server's ISO times into nanoseconds exactly.
_EPOCH = datetime(1970, 1, 1, tzinfo=UTC)


class HiddenRefused(SkylabError):
    """The server won't keep hidden files, so Skylab can't mark its folders."""

    def __init__(self, host: str) -> None:
        """Say how to fix it.

        Args:
            host: The server, to name it.
        """
        super().__init__(
            f"The Jupyter server at {host} refuses hidden files, where Skylab keeps which "
            f"folder is whose. Start it with {HIDDEN_FLAG}."
        )


def _nanoseconds(stamp: object) -> int:
    """The server's ``last_modified`` as nanoseconds since the epoch.

    Args:
        stamp: The ISO time (``2026-12-26T10:00:00.123456Z``).

    Returns:
        The time, exact to the microsecond the server gives; 0 if unreadable.
    """
    if not isinstance(stamp, str):
        return 0
    try:
        moment = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    except ValueError:
        return 0
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    delta = moment - _EPOCH
    return (delta.days * 86_400 + delta.seconds) * 1_000_000_000 + delta.microseconds * 1_000


class JupyterStore(Store):
    """Skylab's folder on a Jupyter server, over its contents API."""

    def __init__(self, server: JupyterServer, root: str = "") -> None:
        """Hold the server.

        Args:
            server: The Jupyter server.
            root: The folder on it that is Skylab's, relative to the server's
                own root ("" for the whole server, as the app uses it; the
                tests give each test a folder of its own).
        """
        self._server = server
        self._root = root.strip("/")
        #: Every name, hidden ones included, of each folder listed so far.
        self._listed: dict[str, set[str]] = {}

    def server_path(self, path: str) -> str:
        """A workspace-relative path as the server names it.

        Args:
            path: The workspace-relative path.

        Returns:
            Its path from the server's root.
        """
        return join(self._root, path) if path else self._root

    def _endpoint(self, path: str, query: str = "") -> str:
        """The contents API address of a path.

        Args:
            path: The workspace-relative path.
            query: The query string, without its ``?``.

        Returns:
            ``/api/contents/<quoted path>[?query]``.
        """
        address = "/api/contents/" + quote(self.server_path(path), safe="/")
        return f"{address}?{query}" if query else address

    def _call(self, method: str, path: str, query: str = "", body: dict[str, Any] | None = None) -> Any:
        """Ask the contents API, a missing path raised as the filesystem would.

        Args:
            method: The HTTP method.
            path: The workspace-relative path.
            query: The query string.
            body: The JSON body, if any.

        Returns:
            The server's reply.

        Raises:
            FileNotFoundError: Nothing is at that path.
            JupyterServerError: The server refused or couldn't be reached.
        """
        try:
            return self._server.request(method, self._endpoint(path, query), body=body)
        except JupyterServerError as error:
            if error.status == 404:
                raise FileNotFoundError(path) from error
            raise

    def _entry(self, model: dict[str, Any], path: str) -> Entry:
        """Turn the server's model of a file or folder into an entry.

        Args:
            model: The server's reply.
            path: Its workspace-relative path.

        Returns:
            The entry.
        """
        folder = model.get("type") == "directory"
        size = model.get("size")
        return Entry(
            name=posixpath.basename(path) or str(model.get("name") or ""),
            path=path,
            folder=folder,
            link=False,
            mtime_ns=_nanoseconds(model.get("last_modified")),
            size=size if isinstance(size, int) and not folder else 0,
        )

    def display_root(self) -> str:
        """The server's host and port (``127.0.0.1:8888``).

        Returns:
            The server, for the tree's heading.
        """
        return self._server.host

    def root_path(self) -> str:
        """The server's address.

        Returns:
            Its URL.
        """
        return self._server.url

    def inside(self, path: str) -> bool:
        """Always: the server keeps paths inside its own root itself.

        Args:
            path: The workspace-relative path.

        Returns:
            True.
        """
        return True

    def stat(self, path: str) -> Entry | None:
        """Look one path up.

        Args:
            path: The workspace-relative path.

        Returns:
            Its entry, or None.
        """
        name = posixpath.basename(path)
        known = self._listed.get(parent(path))
        if path and known is not None and name not in known:
            return None
        try:
            model = self._call("GET", path, "content=0")
        except FileNotFoundError:
            return None
        return self._entry(model, path)

    def list(self, folder: str) -> list[Entry]:
        """What a folder holds, hidden names left out (but remembered).

        Args:
            folder: The workspace-relative folder.

        Returns:
            Its entries.

        Raises:
            NotADirectoryError: It's a file.
        """
        model = self._call("GET", folder, "content=1")
        children = model.get("content") if isinstance(model, dict) else None
        if not isinstance(children, list):
            raise NotADirectoryError(folder)
        names = {str(child.get("name")) for child in children if isinstance(child, dict)}
        self._listed[folder] = names
        return [
            self._entry(child, join(folder, str(child.get("name"))))
            for child in children
            if isinstance(child, dict) and not str(child.get("name", ".")).startswith(".")
        ]

    def read(self, path: str) -> bytes:
        """A file's bytes, as base64 over the wire.

        Args:
            path: The workspace-relative file.

        Returns:
            Its content.

        Raises:
            FileNotFoundError: Nothing is there (known from a listing
                already, or the server's 404).
            IsADirectoryError: It's a folder.
        """
        known = self._listed.get(parent(path))
        if known is not None and posixpath.basename(path) not in known:
            raise FileNotFoundError(path)
        model = self._call("GET", path, "type=file&format=base64&content=1")
        content = model.get("content") if isinstance(model, dict) else None
        if not isinstance(content, str):
            raise IsADirectoryError(path)
        return base64.b64decode(content)

    def write(self, path: str, data: bytes) -> Entry:
        """Write a whole file, its folders made first.

        The server writes it atomically (Jupyter's default), so a failure
        never leaves half a file.

        Args:
            path: The workspace-relative file.
            data: Its whole new content.

        Returns:
            Its entry after the write.

        Raises:
            HiddenRefused: It's a hidden file and the server won't keep one.
        """
        self.make_folder(parent(path))
        body = {"type": "file", "format": "base64", "content": base64.b64encode(data).decode("ascii")}
        try:
            model = self._call("PUT", path, body=body)
        except JupyterServerError as error:
            if posixpath.basename(path).startswith(".") and error.status == 400:
                raise HiddenRefused(self._server.host) from error
            raise
        self._remember(path)
        return self._entry(model, path)

    def _remember(self, path: str) -> None:
        """Note a new name in its folder's remembered listing.

        Args:
            path: What was just made.
        """
        known = self._listed.get(parent(path))
        if known is not None:
            known.add(posixpath.basename(path))

    def make_folder(self, path: str) -> None:
        """Make a folder and any missing above it, from the top down.

        Args:
            path: The workspace-relative folder ("" is already there).
        """
        if not path or self.stat(path) is not None:
            return
        self.make_folder(parent(path))
        self._call("PUT", path, body={"type": "directory"})
        self._remember(path)

    def rename(self, path: str, target: str) -> None:
        """Rename or move, one PATCH.

        Args:
            path: What to move.
            target: Where it goes.
        """
        self._call("PATCH", path, body={"path": self.server_path(target)})
        self._listed.pop(parent(path), None)
        self._remember(target)

    def copy(self, path: str, target: str) -> None:
        """Copy a file, or walk a folder copying each file but hidden ones.

        Args:
            path: What to copy.
            target: Where the copy goes.
        """
        entry = self.stat(path)
        if entry is None:
            raise FileNotFoundError(path)
        if not entry.folder:
            self.write(target, self.read(path))
            return
        self.make_folder(target)
        for child in self.list(path):
            self.copy(child.path, join(target, child.name))

    def keeps_hidden(self) -> bool:
        """Whether the server lets Skylab keep its hidden markers, for
        Settings' Check: a hidden probe file written and thrown away again.

        Returns:
            True when the server allows hidden files.
        """
        probe = f".skylab-check-{uuid.uuid4().hex[:12]}"
        try:
            self.write(probe, b"")
        except HiddenRefused:
            return False
        self._call("DELETE", probe)
        return True

    def trash(self, path: str) -> None:
        """Throw away: the server's DELETE, to its trash where it keeps one.

        Args:
            path: What to throw away.
        """
        self._call("DELETE", path)
        self._listed.pop(parent(path), None)
