"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Jupyter server Skylab works on (v10.18.0 for kernels; since v10.25.0
its files too, so it moved here from ``kernel_providers/remote.py``): its
address and token as Settings name them (``skylab.kernel_server``), and its
REST API. The token goes in the ``Authorization`` header, never the URL, so
it stays out of the server's access logs.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import ipaddress
import logging
from dataclasses import dataclass
from typing import Any
from urllib.parse import parse_qs, urlsplit, urlunsplit

from ...config import config
from ...optional import require
from .errors import SkylabError

log = logging.getLogger(__name__)

#: How long a plain REST call may take, in seconds.
REQUEST_TIMEOUT = 10.0


class JupyterServerError(SkylabError):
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
class JupyterServer:
    """Where a Jupyter server is, and how to get in."""

    #: Its base URL, with no trailing slash (``http://127.0.0.1:8888``).
    url: str
    token: str

    @classmethod
    def parse(cls, url: str, token: str = "") -> JupyterServer:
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
            JupyterServerError: The address isn't an http(s) URL.
        """
        parts = urlsplit(url.strip())
        if parts.scheme not in ("http", "https") or not parts.netloc:
            raise JupyterServerError(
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
            JupyterServerError: The server couldn't be reached, refused the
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
            # The library's own words ("[Errno 61] Connection refused") are for
            # the log: the reader needs what to check.
            log.warning("Jupyter server at %s: %s", self.host, error)
            raise JupyterServerError(
                f"Couldn't reach the Jupyter server at {self.host}. "
                "Check that it, or its Docker container, is running."
            ) from error
        if response.status_code in (401, 403):
            raise JupyterServerError(
                f"The Jupyter server at {self.host} refused the token. "
                "Check it in Settings → Skylab.",
                response.status_code,
            )
        if response.is_error:
            detail = response.text.strip()[:200]
            raise JupyterServerError(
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
            JupyterServerError: The socket wouldn't open.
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
            log.warning("kernel connection on %s: %s", self.host, error)
            raise JupyterServerError(
                f"Couldn't open the kernel's connection on {self.host}. "
                "Check that the Jupyter server is still running."
            ) from error


def configured_server() -> JupyterServer | None:
    """The Jupyter server Settings name, if any.

    Returns:
        The server, or None when none is set.
    """
    settings = config.skylab.kernel_server
    return JupyterServer.parse(settings.url, settings.token) if settings.url.strip() else None
