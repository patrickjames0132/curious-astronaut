"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Kernels on a Jupyter server the reader runs (v10.18.0, the Lab's stage 7;
since v10.25.0 the only place they run): in a Docker container on this
machine, or on their own AWS. Skylab is given the server's address and token
(``skylab.kernel_server``, see ``../server.py``), and nothing else about it,
so the app never drives Docker and never needs to know where the server is.

**The kernel gateway API**, which plain Jupyter servers and Jupyter
Enterprise Gateway share: ``POST /api/kernels`` starts one, its messages
travel over the websocket at ``/api/kernels/<id>/channels`` (JSON, each
tagged with its ``channel``), and interrupt, restart and shutdown are REST
calls.

**The files are the server's too** (v10.25.0): Skylab's folder *is* the
server's, read and written over its contents API (``../stores/jupyter.py``),
so a kernel started at the notebook folder's server path finds the notebook's
neighbours where they are. Nothing is mounted or copied by the app.

**One reader per connection.** A daemon thread receives every frame and
sorts it onto the iopub or shell inbox, which ``get_iopub_msg`` and
``get_shell_msg`` drain, so the pool sees the same two channels the local
provider gives it. Binary frames (comm buffers, for widgets) are dropped:
no cell shows them.

**A kernel the server stops ends the connection.** The server keeps the
websocket open after a kernel it stopped (culled as idle, or shut down by
someone else): it only broadcasts a ``shutdown_reply`` with ``restart``
false on iopub (the probe of 2026-12-21 found this). Missing it, a waiting
cell would ping forever and the next one vanish, so the reader takes it as
the end: the inboxes close, and the pool ends the waiting cells ``gone``
and forgets the kernel, so the notebook starts a fresh one.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import logging
import queue
import threading
import time
import uuid
from datetime import UTC, datetime
from typing import Any

from ..server import JupyterServer, JupyterServerError

logger = logging.getLogger(__name__)

#: How often the reader looks up from the websocket, in seconds: also how
#: long a closing connection may take to notice.
RECEIVE_SECONDS = 0.5

#: How long each kernel_info request waits before another is sent, while
#: waiting for a kernel to answer. A kernel still starting drops requests.
READY_RETRY_SECONDS = 1.0

#: The Jupyter messaging protocol version our requests claim.
PROTOCOL_VERSION = "5.3"

#: Marks the end of a connection on its inboxes: the reader stopped.
_CLOSED: dict[str, Any] = {"closed": True}


class RemoteConnection:
    """One kernel on a Jupyter server, over its websocket."""

    def __init__(self, server: JupyterServer, kernel_id: str, socket: Any, session: str) -> None:
        """Wrap a started kernel and start reading its socket.

        Args:
            server: Its server.
            kernel_id: The server's id for it.
            socket: Its open websocket.
            session: Our session id on it.
        """
        self._server = server
        self._kernel_id = kernel_id
        self._socket = socket
        self._session = session
        self._iopub: queue.Queue[dict[str, Any]] = queue.Queue()
        self._shell: queue.Queue[dict[str, Any]] = queue.Queue()
        self._send_lock = threading.Lock()
        self._stop = threading.Event()
        #: Set once the reader has ended: the socket closed, or the kernel stopped.
        self._closed = threading.Event()
        self._reader = threading.Thread(target=self._read, name="skylab-remote-kernel", daemon=True)
        self._reader.start()

    def _read(self) -> None:
        """Sort every frame onto its channel's inbox until the socket closes. A thread."""
        while not self._stop.is_set():
            try:
                frame = self._socket.recv(timeout=RECEIVE_SECONDS)
            except TimeoutError:
                continue
            except Exception:  # closed, by us or the server
                if not self._stop.is_set():
                    logger.warning(
                        "Skylab lost its connection to a kernel on %s", self._server.host
                    )
                break
            if isinstance(frame, bytes):
                continue
            message = json.loads(frame)
            channel = message.get("channel")
            message.setdefault("msg_type", message.get("header", {}).get("msg_type", ""))
            if channel == "iopub":
                if message["msg_type"] == "shutdown_reply" and not message.get("content", {}).get(
                    "restart"
                ):
                    if not self._stop.is_set():
                        logger.warning(
                            "A Skylab kernel on %s was stopped by its server", self._server.host
                        )
                    break
                self._iopub.put(message)
            elif channel == "shell":
                self._shell.put(message)
        self._closed.set()
        self._iopub.put(_CLOSED)
        self._shell.put(_CLOSED)

    def _send(self, kind: str, content: dict[str, Any]) -> str:
        """Send a shell request.

        Args:
            kind: Its ``msg_type``.
            content: Its content.

        Returns:
            Its message id.

        Raises:
            JupyterServerError: The connection is closed.
        """
        message_id = uuid.uuid4().hex
        header = {
            "msg_id": message_id,
            "msg_type": kind,
            "session": self._session,
            "username": "skylab",
            "date": datetime.now(UTC).isoformat(),
            "version": PROTOCOL_VERSION,
        }
        message = {
            "header": header,
            "parent_header": {},
            "metadata": {},
            "content": content,
            "channel": "shell",
        }
        if self._closed.is_set():
            raise JupyterServerError(f"The kernel on {self._server.host} has stopped.")
        try:
            with self._send_lock:
                self._socket.send(json.dumps(message))
        except Exception as error:
            logger.warning("sending to the kernel on %s: %s", self._server.host, error)
            raise JupyterServerError(
                f"Lost the kernel on {self._server.host}. "
                "Check that the Jupyter server is still running."
            ) from error
        return message_id

    def execute(self, code: str) -> str:
        """Send a cell's code, without stdin.

        Args:
            code: The cell's source.

        Returns:
            The request's message id.
        """
        return self._send(
            "execute_request",
            {
                "code": code,
                "silent": False,
                "store_history": True,
                "user_expressions": {},
                "allow_stdin": False,
                "stop_on_error": True,
            },
        )

    def complete(self, code: str, cursor: int) -> str:
        """Send a completion request.

        Args:
            code: The cell's source.
            cursor: The cursor's offset in it.

        Returns:
            The request's message id.
        """
        return self._send("complete_request", {"code": code, "cursor_pos": cursor})

    def inspect(self, code: str, cursor: int) -> str:
        """Send a docs request for the name at the cursor.

        Args:
            code: The cell's source.
            cursor: The cursor's offset in it.

        Returns:
            The request's message id.
        """
        return self._send(
            "inspect_request", {"code": code, "cursor_pos": cursor, "detail_level": 0}
        )

    @staticmethod
    def _take(inbox: queue.Queue[dict[str, Any]], timeout: float) -> dict[str, Any]:
        """The next message on an inbox.

        Args:
            inbox: The channel's inbox.
            timeout: How long to wait, in seconds; 0 to only look.

        Returns:
            The message.

        Raises:
            JupyterServerError: The connection closed.
        """
        message = inbox.get(timeout=timeout) if timeout > 0 else inbox.get_nowait()
        if message is _CLOSED:
            inbox.put(_CLOSED)  # every later read sees it too
            raise JupyterServerError("The kernel's connection closed.")
        return message

    def get_iopub_msg(self, timeout: float) -> dict[str, Any]:
        """The next output-channel message.

        Args:
            timeout: How long to wait, in seconds.

        Returns:
            The message.
        """
        return self._take(self._iopub, timeout)

    def get_shell_msg(self, timeout: float) -> dict[str, Any]:
        """The next shell-channel reply.

        Args:
            timeout: How long to wait, in seconds; 0 to only look.

        Returns:
            The reply.
        """
        return self._take(self._shell, timeout)

    def wait_for_ready(self, timeout: float) -> None:
        """Wait until the kernel answers a kernel_info request.

        A kernel still starting drops requests, so one is sent every
        :data:`READY_RETRY_SECONDS` until it has answered on **both**
        channels: the shell reply, and an output-channel message (the
        ``status`` every request causes) from any of them. The shell reply
        alone isn't enough: after a restart the server can still be joining
        the new kernel's output channel, and a cell sent then loses its
        output, its "done" with it, so it waits for ever (v10.25.0, found
        when the kernel tests moved onto a server; JupyterLab "nudges" for
        the same reason). Other messages met meanwhile are dropped: nothing
        waits for them while the pool's reader is stopped.

        Args:
            timeout: How long it may take, in seconds.

        Raises:
            JupyterServerError: It didn't answer in time.
        """
        deadline = time.monotonic() + timeout
        asked: set[str] = set()
        answered = {"shell": False, "iopub": False}
        while time.monotonic() < deadline:
            asked.add(self._send("kernel_info_request", {}))
            retry = min(deadline, time.monotonic() + READY_RETRY_SECONDS)
            while time.monotonic() < retry:
                for channel, inbox in (("shell", self._shell), ("iopub", self._iopub)):
                    while not answered[channel]:
                        try:
                            message = self._take(inbox, 0)
                        except queue.Empty:
                            break
                        if message.get("parent_header", {}).get("msg_id") in asked:
                            answered[channel] = True
                if all(answered.values()):
                    return
                time.sleep(0.02)
        raise JupyterServerError(
            f"The kernel on {self._server.host} didn't answer within {timeout:.0f}s."
        )

    def interrupt(self) -> None:
        """Interrupt the running cell, through the server."""
        self._server.request("POST", f"/api/kernels/{self._kernel_id}/interrupt")

    def restart(self, timeout: float) -> None:
        """Restart the kernel through the server and wait until it answers.

        The websocket survives a restart (the probe of 2026-12-21 checked),
        so only the server's call and the wait are needed.

        Args:
            timeout: How long the new kernel may take, in seconds.
        """
        self._server.request("POST", f"/api/kernels/{self._kernel_id}/restart", timeout=timeout)
        self.wait_for_ready(timeout)

    def close(self) -> None:
        """Close the websocket and stop the reader, leaving the kernel running."""
        self._stop.set()
        try:
            self._socket.close()
        except Exception:
            logger.debug("A kernel's websocket didn't close cleanly", exc_info=True)
        if self._reader is not threading.current_thread():
            self._reader.join(timeout=5)

    def shutdown(self) -> None:
        """Close the websocket and stop the kernel on the server.

        One the server already stopped (culled as idle, or its server
        restarted) is fine: it's gone either way.

        Raises:
            JupyterServerError: The server couldn't be asked.
        """
        self.close()
        try:
            self._server.request("DELETE", f"/api/kernels/{self._kernel_id}")
        except JupyterServerError as error:
            if error.status != 404:
                raise


class RemoteProvider:
    """Starts kernels on the Jupyter server that holds Skylab's folder."""

    def __init__(self, server: JupyterServer) -> None:
        """Make the provider.

        Args:
            server: The Jupyter server.
        """
        self._server = server

    def start(self, cwd: str, timeout: float) -> RemoteConnection:
        """Start a kernel on the server, in the notebook's folder, and wait until it answers.

        Args:
            cwd: The notebook's folder, as the server names it (relative
                to its root).
            timeout: How long it may take to answer, in seconds.

        Returns:
            The ready kernel's connection.
        """
        started = self._server.request(
            "POST", "/api/kernels", timeout, {"path": cwd}
        )
        kernel_id = str(started["id"])
        session = uuid.uuid4().hex
        connection: RemoteConnection | None = None
        try:
            connection = RemoteConnection(
                self._server, kernel_id, self._server.connect(kernel_id, session), session
            )
            connection.wait_for_ready(timeout)
        except Exception:
            if connection is not None:
                connection.close()
            try:
                self._server.request("DELETE", f"/api/kernels/{kernel_id}")
            except JupyterServerError:
                logger.warning(
                    "Couldn't stop a kernel that never answered on %s", self._server.host
                )
            raise
        return connection
