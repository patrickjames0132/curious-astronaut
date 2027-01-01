"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Jupyter server's address and REST calls (``services/skylab/server.py``,
moved out of the remote kernel provider in v10.25.0): reading a pasted
address, the plain-http warning, an unreachable server, and the token
travelling in a header, never the URL.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import httpx
import pytest

from curious_astronaut.services.skylab.server import JupyterServer, JupyterServerError


def test_a_pasted_address_gives_up_its_token_and_page():
    server = JupyterServer.parse("http://127.0.0.1:8888/lab?token=abc123")
    assert (server.url, server.token) == ("http://127.0.0.1:8888", "abc123")
    assert JupyterServer.parse("https://host/user/me/tree/", "given").url == "https://host/user/me"
    assert JupyterServer.parse("http://h:1/?token=in-url", "typed").token == "typed"
    with pytest.raises(JupyterServerError):
        JupyterServer.parse("127.0.0.1:8888")


def test_plain_http_is_only_fine_on_this_machine():
    assert JupyterServer.parse("http://127.0.0.1:8888").plain_text_warning is None
    assert JupyterServer.parse("http://localhost:8888").plain_text_warning is None
    assert JupyterServer.parse("http://[::1]:8888").plain_text_warning is None
    assert JupyterServer.parse("https://gpu.example.com").plain_text_warning is None
    assert "unencrypted" in JupyterServer.parse("http://10.0.0.5:8888").plain_text_warning


def test_an_unreachable_server_says_so():
    with pytest.raises(JupyterServerError, match=r"Couldn't reach .* is running\.$"):
        JupyterServer.parse("http://127.0.0.1:9").check()


def test_the_token_travels_in_a_header_not_the_url(jupyter_server):
    url, token, _root = jupyter_server
    server = JupyterServer.parse(url, token)
    assert token not in server.socket_url("kernel", "session")
    assert httpx.get(f"{url}/api/kernels", headers={"Authorization": f"token {token}"}).is_success
