"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Kernels on a Jupyter server the reader runs (v10.18.0, the Lab's stage 7):
in a Docker container on this machine, or on their own AWS. Skylab is given
the server's address and token (``skylab.kernel_server``), and nothing else
about it, so the app never drives Docker and never needs to know where the
server is.

**The kernel gateway API**, which plain Jupyter servers and Jupyter
Enterprise Gateway share: ``POST /api/kernels`` starts one, its messages
travel over the websocket at ``/api/kernels/<id>/channels`` (JSON, each
tagged with its ``channel``), and interrupt, restart and shutdown are REST
calls. The token goes in the ``Authorization`` header, never the URL, so it
stays out of the server's access logs.

**Files stay the app's.** The server's root folder must be Skylab's folder,
mounted: a kernel is started at the notebook folder's workspace-relative
path, which the server turns into its working directory. A server that
mounts nothing still runs code, but its relative paths find nothing
(syncing files to such a server is stage 7's step 3).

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

import ipaddress
import json
import logging
import queue
import threading
import time
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import Any
from urllib.parse import parse_qs, urlsplit, urlunsplit

from ....optional import require
from ..workspace import SkylabError
from .base import NotReady

logger = logging.getLogger(__name__)

#: How long a plain REST call may take, in seconds.
REQUEST_TIMEOUT = 10.0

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


class KernelServerError(SkylabError):
    """The Jupyter server couldn't be reached, or refused what was asked."""

    def __init__(self, message: str, status: int | None = None) -> None:
        """Say what went wrong.

        Args:
            message: Why, for the reader.
            status: The server's HTTP status, when it answered at all.
        """
        super().__init__(message)
        self.status = status


@dataclass(frozen=True)
class KernelServer:
    """Where a Jupyter server is, and how to get in."""

    #: Its base URL, with no trailing slash (``http://127.0.0.1:8888``).
    url: str
    token: str

    @classmethod
    def parse(cls, url: str, token: str = "") -> KernelServer:
        """Read the address a reader typed or pasted.

        Jupyter prints its address as ``http://127.0.0.1:8888/lab?token=…``,
        so a pasted one is taken as it comes: the token is read from the
        query when none is given, and a trailing ``/lab`` or ``/tree`` (the
        web pages, not the API) is dropped.

        Args:
            url: The address.
            token: The token; taken from the address when empty.

        Returns:
            The server.

        Raises:
            KernelServerError: The address isn't an http(s) URL.
        """
        parts = urlsplit(url.strip())
        if parts.scheme not in ("http", "https") or not parts.netloc:
            raise KernelServerError(
                "The Jupyter server's address should start with http:// or https://."
            )
        if not token.strip():
            token = parse_qs(parts.query).get("token", [""])[0]
        path = parts.path.rstrip("/")
        for page in ("/lab", "/tree"):
            if path.endswith(page):
                path = path[: -len(page)]
        return cls(urlunsplit((parts.scheme, parts.netloc, path, "", "")), token.strip())

    @property
    def host(self) -> str:
        """Its host and port, to name it to the reader.

        Returns:
            ``host:port`` as typed.
        """
        return urlsplit(self.url).netloc

    @property
    def plain_text_warning(self) -> str | None:
        """Why this address isn't safe, if it isn't.

        The token is remote code execution on the server's machine, and
        plain ``http`` sends it, and every cell, readable by anyone on the
        network between. Loopback never leaves this machine (an SSH or SSM
        tunnel arrives there too), so it is fine.

        Returns:
            The warning, or None for ``https`` or a loopback address.
        """
        parts = urlsplit(self.url)
        if parts.scheme == "https":
            return None
        hostname = parts.hostname or ""
        if hostname == "localhost":
            return None
        try:
            if ipaddress.ip_address(hostname).is_loopback:
                return None
        except ValueError:
            pass
        return (
            "This address is plain http to another machine: the token and your code "
            "cross the network unencrypted. Use https, or a tunnel (SSH, SSM) to localhost."
        )

    def _headers(self) -> dict[str, str]:
        """The headers every request carries.

        Returns:
            The token's ``Authorization`` header, when there is a token.
        """
        return {"Authorization": f"token {self.token}"} if self.token else {}

    def request(
        self,
        method: str,
        endpoint: str,
        timeout: float = REQUEST_TIMEOUT,
        body: dict[str, Any] | None = None,
    ) -> Any:
        """Call the server's REST API.

        Args:
            method: The HTTP method.
            endpoint: The API path, from ``/api``.
            timeout: How long it may take, in seconds.
            body: The JSON body, if any.

        Returns:
            The parsed JSON reply, or None for an empty one.

        Raises:
            KernelServerError: The server couldn't be reached, refused the
                token, or answered with an error.
        """
        httpx = require("httpx", "lab")
        try:
            response = httpx.request(
                method,
                self.url + endpoint,
                headers=self._headers(),
                json=body,
                timeout=timeout,
            )
        except httpx.HTTPError as error:
            raise KernelServerError(
                f"Couldn't reach the Jupyter server at {self.host}: {error}"
            ) from error
        if response.status_code in (401, 403):
            raise KernelServerError(
                f"The Jupyter server at {self.host} refused the token.", response.status_code
            )
        if response.is_error:
            detail = response.text.strip()[:200]
            raise KernelServerError(
                f"The Jupyter server at {self.host} answered {response.status_code}: {detail}",
                response.status_code,
            )
        return response.json() if response.content else None

    def check(self) -> dict[str, Any]:
        """Whether the server answers and accepts the token.

        Returns:
            ``{kernel}``: the server's default kernel's name (``python3``).
        """
        specs = self.request("GET", "/api/kernelspecs")
        return {"kernel": specs.get("default", "") if isinstance(specs, dict) else ""}

    def socket_url(self, kernel_id: str, session: str) -> str:
        """The websocket address of a kernel's channels.

        Args:
            kernel_id: The server's id for the kernel.
            session: Our session id, which the server echoes in replies.

        Returns:
            ``ws(s)://…/api/kernels/<id>/channels?session_id=…``.
        """
        scheme = "wss" if self.url.startswith("https") else "ws"
        rest = self.url.split("://", 1)[1]
        return f"{scheme}://{rest}/api/kernels/{kernel_id}/channels?session_id={session}"

    def connect(self, kernel_id: str, session: str) -> Any:
        """Open a kernel's websocket.

        Args:
            kernel_id: The server's id for the kernel.
            session: Our session id.

        Returns:
            The open ``websockets`` connection.

        Raises:
            KernelServerError: The socket wouldn't open.
        """
        client = require("websockets.sync.client", "lab")
        try:
            return client.connect(
                self.socket_url(kernel_id, session),
                additional_headers=self._headers(),
                open_timeout=REQUEST_TIMEOUT,
                max_size=None,  # a plot's PNG arrives as one message
            )
        except Exception as error:
            raise KernelServerError(
                f"Couldn't open the kernel's connection on {self.host}: {error}"
            ) from error


class RemoteConnection:
    """One kernel on a Jupyter server, over its websocket."""

    def __init__(self, server: KernelServer, kernel_id: str, socket: Any, session: str) -> None:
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
            KernelServerError: The connection is closed.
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
            raise KernelServerError(f"The kernel on {self._server.host} has stopped.")
        try:
            with self._send_lock:
                self._socket.send(json.dumps(message))
        except Exception as error:
            raise KernelServerError(
                f"The kernel on {self._server.host} is unreachable: {error}"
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
            KernelServerError: The connection closed.
        """
        message = inbox.get(timeout=timeout) if timeout > 0 else inbox.get_nowait()
        if message is _CLOSED:
            inbox.put(_CLOSED)  # every later read sees it too
            raise KernelServerError("The kernel's connection closed.")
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
        :data:`READY_RETRY_SECONDS` until a reply to any of them arrives.
        Other shell replies met meanwhile are dropped: nothing waits for
        them while the pool's reader is stopped.

        Args:
            timeout: How long it may take, in seconds.

        Raises:
            KernelServerError: It didn't answer in time.
        """
        deadline = time.monotonic() + timeout
        asked: set[str] = set()
        while time.monotonic() < deadline:
            asked.add(self._send("kernel_info_request", {}))
            retry = min(deadline, time.monotonic() + READY_RETRY_SECONDS)
            while time.monotonic() < retry:
                try:
                    reply = self.get_shell_msg(max(0.01, retry - time.monotonic()))
                except queue.Empty:
                    break
                if reply.get("parent_header", {}).get("msg_id") in asked:
                    return
        raise KernelServerError(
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
            KernelServerError: The server couldn't be asked.
        """
        self.close()
        try:
            self._server.request("DELETE", f"/api/kernels/{self._kernel_id}")
        except KernelServerError as error:
            if error.status != 404:
                raise


class RemoteProvider:
    """Starts kernels on a Jupyter server whose root is Skylab's folder."""

    def __init__(self, server: KernelServer, root: Path) -> None:
        """Make the provider.

        Args:
            server: The Jupyter server.
            root: Skylab's folder here, which the server's root mirrors.
        """
        self._server = server
        self._root = root

    def _api_path(self, cwd: Path) -> str:
        """A notebook folder's path as the server names it.

        Args:
            cwd: The folder, here.

        Returns:
            Its path relative to Skylab's folder, with forward slashes
            (empty for the folder itself).

        Raises:
            NotReady: The folder isn't inside Skylab's folder.
        """
        try:
            relative = cwd.resolve().relative_to(self._root.resolve())
        except ValueError as error:
            raise NotReady(
                "Only notebooks inside Skylab's folder run on a Jupyter server."
            ) from error
        posix = PurePosixPath(*relative.parts)
        return "" if str(posix) == "." else str(posix)

    def start(self, cwd: Path, timeout: float) -> RemoteConnection:
        """Start a kernel on the server, in the notebook's folder, and wait until it answers.

        Args:
            cwd: The notebook's folder, here.
            timeout: How long it may take to answer, in seconds.

        Returns:
            The ready kernel's connection.
        """
        started = self._server.request(
            "POST", "/api/kernels", timeout, {"path": self._api_path(cwd)}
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
            except KernelServerError:
                logger.warning(
                    "Couldn't stop a kernel that never answered on %s", self._server.host
                )
            raise
        return connection
