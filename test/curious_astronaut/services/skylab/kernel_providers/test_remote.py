"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The remote kernel provider's own concerns against a **real Jupyter server**
(the ``jupyter_server`` fixture), driven through the pool as the app drives
it: shutdown leaving nothing on the server, a server that drops a kernel
ending its waiting cell, a wrong token refused, and Settings naming the
server. Running cells there (output, the working folder, completion,
interrupt, restart) is ``../test_kernels.py``, since v10.25.0 also on the
server; the address itself is ``../test_server.py``.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import threading
import time

import pytest

from curious_astronaut.config import config
from curious_astronaut.services.skylab import kernels
from curious_astronaut.services.skylab.errors import NoServer
from curious_astronaut.services.skylab.kernel_providers import RemoteProvider
from curious_astronaut.services.skylab.server import (
    JupyterServer,
    JupyterServerError,
    configured_server,
)

pytest.importorskip("websockets")


@pytest.fixture
def remote(jupyter_server, skylab):
    """A pool on the test server, in the test's own folder; stopped afterwards.

    Args:
        jupyter_server: The running server.
        skylab: The test's Skylab folder.

    Yields:
        ``(pool, server, root)``: ``root`` the test folder as the server
        names it.
    """
    url, token, _root = jupyter_server
    server = JupyterServer.parse(url, token)
    pool = kernels.KernelPool(provider=RemoteProvider(server))
    yield pool, server, skylab.name
    pool.shutdown_all()


def run(pool, kernel_id, code):
    """Run a cell and collect its events until it finishes.

    Args:
        pool: The pool.
        kernel_id: The kernel.
        code: The cell's source.

    Returns:
        Its events, pings left out.
    """
    cell = pool.execute(kernel_id, code)
    return [event for event in pool.stream(kernel_id, cell) if event["type"] != "ping"]


def outputs(events):
    """Just the outputs from a cell's events.

    Args:
        events: The cell's events.

    Returns:
        Its ``.ipynb`` outputs.
    """
    return [event["output"] for event in events if event["type"] == "output"]


def server_kernels(server):
    """The kernels the server is running.

    Args:
        server: The server.

    Returns:
        Their ids.
    """
    return {kernel["id"] for kernel in server.request("GET", "/api/kernels")}


def test_settings_name_the_server_kernels_run_on(monkeypatch):
    with pytest.raises(NoServer):
        kernels.configured_provider()
    monkeypatch.setattr(config.skylab.kernel_server, "url", "http://127.0.0.1:8888")
    assert isinstance(kernels.configured_provider(), RemoteProvider)
    assert configured_server().host == "127.0.0.1:8888"


def test_shutdown_stops_the_kernel_on_the_server(remote):
    pool, server, root = remote
    before = server_kernels(server)
    kernel_id = pool.start(root)
    assert len(server_kernels(server) - before) == 1
    pool.shutdown(kernel_id)
    assert server_kernels(server) == before
    assert pool.running() == 0


def test_a_kernel_the_server_drops_ends_its_waiting_cell(remote):
    # Culled, or stopped by someone else: the waiting cell must end, not ping
    # forever, and the pool must forget the kernel, so the notebook's next
    # cell gets the 404 that makes it start a fresh one.
    pool, server, root = remote
    before = server_kernels(server)
    kernel_id = pool.start(root)
    (remote_id,) = server_kernels(server) - before
    cell = pool.execute(kernel_id, "import time\ntime.sleep(30)")
    stream = pool.stream(kernel_id, cell)
    threading.Timer(0.5, server.request, args=("DELETE", f"/api/kernels/{remote_id}")).start()
    started = time.monotonic()
    events = [event for event in stream if event["type"] != "ping"]
    assert events[-1] == {"type": "gone"}
    assert time.monotonic() - started < 15
    with pytest.raises(kernels.NoSuchKernel):
        pool.execute(kernel_id, "1")
    assert pool.running() == 0


def test_a_wrong_token_is_refused_and_leaves_nothing(jupyter_server, tmp_path):
    url, token, root = jupyter_server
    wrong = JupyterServer.parse(url, "not-the-token")
    with pytest.raises(JupyterServerError, match="refused the token"):
        wrong.check()
    with pytest.raises(JupyterServerError, match="refused the token"):
        RemoteProvider(wrong).start("", timeout=10)
    assert JupyterServer.parse(url, token).check() == {"kernel": "python3"}
