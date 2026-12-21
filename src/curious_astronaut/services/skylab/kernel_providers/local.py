"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Kernels as processes on this machine (v9.19.0; behind the provider seam
since v9.91.1): started in the notebooks' own Python (``environment``) and
driven through ``jupyter_client``. Stage 2's spike settled this over
``jupyter_server``: no second server, port, token or websocket.

**The app's own kernel spec.** ``jupyter_client`` launches a kernel from a
spec (``kernel.json``, naming the Python to run). We write ours into a private
folder under the data folder and point a ``KernelSpecManager`` at that folder
alone, so the user's global Jupyter setup is never read or touched.

A crash of the app takes these kernels with it: ipykernel watches the
process that started it (the spike checked this with ``kill -9``).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ....config import config
from ....optional import require
from .. import environment
from .base import NotReady


class LocalConnection:
    """A kernel process on this machine: its ``jupyter_client`` manager and client."""

    def __init__(self, manager: Any, client: Any) -> None:
        """Wrap a started kernel.

        Args:
            manager: Its ``KernelManager``.
            client: Its blocking client, channels started.
        """
        self._manager = manager
        self._client = client

    def execute(self, code: str) -> str:
        """Send a cell's code, without stdin.

        Args:
            code: The cell's source.

        Returns:
            The request's message id.
        """
        message_id: str = self._client.execute(code, allow_stdin=False)
        return message_id

    def complete(self, code: str, cursor: int) -> str:
        """Send a completion request.

        Args:
            code: The cell's source.
            cursor: The cursor's offset in it.

        Returns:
            The request's message id.
        """
        message_id: str = self._client.complete(code, cursor_pos=cursor)
        return message_id

    def inspect(self, code: str, cursor: int) -> str:
        """Send a docs request for the name at the cursor.

        Args:
            code: The cell's source.
            cursor: The cursor's offset in it.

        Returns:
            The request's message id.
        """
        message_id: str = self._client.inspect(code, cursor_pos=cursor, detail_level=0)
        return message_id

    def get_iopub_msg(self, timeout: float) -> dict[str, Any]:
        """The next output-channel message.

        Args:
            timeout: How long to wait, in seconds.

        Returns:
            The message.
        """
        message: dict[str, Any] = self._client.get_iopub_msg(timeout=timeout)
        return message

    def get_shell_msg(self, timeout: float) -> dict[str, Any]:
        """The next shell-channel reply.

        Args:
            timeout: How long to wait, in seconds.

        Returns:
            The reply.
        """
        reply: dict[str, Any] = self._client.get_shell_msg(timeout=timeout)
        return reply

    def interrupt(self) -> None:
        """Interrupt the running cell (a signal on POSIX, an event on Windows)."""
        self._manager.interrupt_kernel()

    def restart(self, timeout: float) -> None:
        """Restart the kernel process and wait until it answers.

        ``wait_for_ready`` reads iopub, which is why the pool stops its
        reader first (a concurrent read hung the first test run).

        Args:
            timeout: How long the new kernel may take, in seconds.
        """
        self._manager.restart_kernel(now=True)
        self._client.wait_for_ready(timeout=timeout)

    def shutdown(self) -> None:
        """Close the channels and stop the process at once."""
        self._client.stop_channels()
        self._manager.shutdown_kernel(now=True)


class LocalProvider:
    """Starts kernels as processes on this machine."""

    def __init__(self, python: Path | None = None) -> None:
        """Make the provider.

        Args:
            python: The interpreter kernels run in; the notebooks' own
                environment's when None (tests pass the app's own, which has
                ipykernel as a dev dependency).
        """
        self._python = python

    def _spec_folder(self, python: Path) -> Path:
        """Write the app's private kernel spec, naming ``python``.

        Args:
            python: The interpreter the kernel runs in.

        Returns:
            The folder holding the ``skylab`` spec.
        """
        folder = config.storage.data_dir / "skylab-kernels"
        (folder / "skylab").mkdir(parents=True, exist_ok=True)
        spec = {
            "argv": [str(python), "-m", "ipykernel_launcher", "-f", "{connection_file}"],
            "display_name": "Skylab",
            "language": "python",
        }
        (folder / "skylab" / "kernel.json").write_text(json.dumps(spec), encoding="utf-8")
        return folder

    def start(self, cwd: Path, timeout: float) -> LocalConnection:
        """Start a kernel process and wait until it answers.

        Args:
            cwd: Its working directory: the notebook's folder.
            timeout: How long it may take to answer, in seconds.

        Returns:
            The ready kernel's connection.

        Raises:
            NotReady: The notebooks' Python isn't built yet.
        """
        client_module = require("jupyter_client", "lab")
        kernelspec = require("jupyter_client.kernelspec", "lab")

        python = self._python
        if python is None:
            if environment.status()["state"] != "ready":
                raise NotReady("Skylab's Python for notebooks isn't set up yet.")
            python = environment.python()
        specs = kernelspec.KernelSpecManager(
            kernel_dirs=[str(self._spec_folder(python))], ensure_native_kernel=False
        )
        manager = client_module.KernelManager(kernel_name="skylab", kernel_spec_manager=specs)
        manager.start_kernel(cwd=str(cwd))
        client = manager.client()
        client.start_channels()
        try:
            client.wait_for_ready(timeout=timeout)
        except Exception:
            client.stop_channels()
            manager.shutdown_kernel(now=True)
            raise
        return LocalConnection(manager, client)
