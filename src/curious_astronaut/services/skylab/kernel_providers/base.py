"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The seam between Skylab's kernel pool and wherever a kernel actually runs
(v9.91.1, the first step of the Lab's stage 7). A **provider** starts a
kernel and hands back a **connection**; the pool (``kernels.py``) does
everything else (the reader thread, routing output to cells, the restart
gate) through the connection alone, so it never knows whether the kernel is
a process on this machine or one on a remote Jupyter server.

The connection is shaped like ``jupyter_client``'s blocking client on
purpose: Jupyter's messages are the same wherever the kernel runs (a remote
server carries them over a websocket instead of ZeroMQ), so the local
provider is a thin wrapper and a remote one only has to deliver the same
dicts to the same two inboxes.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Protocol

from ..workspace import SkylabError


class NotReady(SkylabError):
    """The provider can't start kernels yet (e.g. the notebooks' Python isn't built)."""


class KernelConnection(Protocol):
    """One started kernel, as the pool drives it.

    The ``send`` methods return the request's message id, which its replies
    and output carry back as ``parent_header.msg_id``. The ``get`` methods
    raise ``queue.Empty`` when nothing arrives in time, and anything else
    when the channel has closed under them.

    **Thread-safety is the caller's job**: like the ZeroMQ sockets behind the
    local one, a connection's channels may be used by one thread at a time.
    The pool's reader is the only thread reading iopub, and the kernel's lock
    guards the shell channel.
    """

    def execute(self, code: str) -> str:
        """Send a cell's code, without stdin.

        Args:
            code: The cell's source.

        Returns:
            The request's message id.
        """
        ...

    def complete(self, code: str, cursor: int) -> str:
        """Send a completion request.

        Args:
            code: The cell's source.
            cursor: The cursor's offset in it.

        Returns:
            The request's message id.
        """
        ...

    def inspect(self, code: str, cursor: int) -> str:
        """Send a docs request for the name at the cursor (detail level 0).

        Args:
            code: The cell's source.
            cursor: The cursor's offset in it.

        Returns:
            The request's message id.
        """
        ...

    def get_iopub_msg(self, timeout: float) -> dict[str, Any]:
        """The next output-channel message.

        Args:
            timeout: How long to wait, in seconds.

        Returns:
            The message, as Jupyter's protocol shapes it.
        """
        ...

    def get_shell_msg(self, timeout: float) -> dict[str, Any]:
        """The next shell-channel reply.

        Args:
            timeout: How long to wait, in seconds; 0 to only look.

        Returns:
            The reply, as Jupyter's protocol shapes it.
        """
        ...

    def interrupt(self) -> None:
        """Interrupt the running cell; the kernel lives on."""
        ...

    def restart(self, timeout: float) -> None:
        """Restart the kernel and wait until it answers again.

        Waiting reads the output channel, so the caller must have stopped
        any reader of its own first.

        Args:
            timeout: How long the new kernel may take to answer, in seconds.
        """
        ...

    def shutdown(self) -> None:
        """Close the channels and stop the kernel for good."""
        ...


class KernelProvider(Protocol):
    """Where kernels come from."""

    def start(self, cwd: Path, timeout: float) -> KernelConnection:
        """Start a kernel and wait until it answers.

        A kernel that never answers is stopped again before this raises, so
        a failed start leaves nothing running.

        Args:
            cwd: Its working directory: the notebook's folder.
            timeout: How long it may take to answer, in seconds.

        Returns:
            The ready kernel's connection.
        """
        ...
