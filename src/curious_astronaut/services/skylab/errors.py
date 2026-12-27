"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
What Skylab refuses, and why, in words safe to show the reader (moved out
of ``workspace.py`` in v10.25.0, so the server, the stores and the kernels
can raise them without importing the files layer). The routes turn each
into its HTTP status.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations


class SkylabError(Exception):
    """A request Skylab can't honour; the message is safe to show the reader."""


class OutsideRoot(SkylabError):
    """The path would leave the workspace, or names a hidden file."""


class NotFound(SkylabError):
    """Nothing is at that path."""


class AlreadyExists(SkylabError):
    """Something already has that name."""


class Conflict(SkylabError):
    """The note changed since the editor read it."""

    def __init__(self, message: str, mtime_ns: int) -> None:
        """Carry the file's current modification time with the message.

        Args:
            message: What happened, for the reader.
            mtime_ns: The file's modification time now, so the editor can
                overwrite deliberately by naming it.
        """
        super().__init__(message)
        self.mtime_ns = mtime_ns


class NoServer(SkylabError):
    """No Jupyter server is set: Skylab's files and kernels live on one (v10.25.0)."""

    def __init__(self) -> None:
        """Say where to set one."""
        super().__init__("Skylab works on a Jupyter server: set one in Settings → Skylab → Jupyter server.")
