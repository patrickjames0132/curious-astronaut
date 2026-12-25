"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The remote kernel provider against a **real Jupyter server** (the
``jupyter_server`` fixture: a local port, a token, its root a temporary
folder that stands in for a mounted Skylab folder), driven through the pool
as the app drives it: output in ``.ipynb`` form, the working folder mapped
across, completion and docs, interrupt, restart, shutdown leaving nothing on
the server, a wrong token refused, a server that drops a kernel ending its
waiting cell, and choosing the provider from Settings. The address parsing
and the plain-http warning need no server.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import threading
import time

import httpx
import pytest

from curious_astronaut.config import config
from curious_astronaut.services.skylab import kernels
from curious_astronaut.services.skylab.kernel_providers import (
    KernelServer,
    KernelServerError,
    LocalProvider,
    NotReady,
    RemoteProvider,
)

pytest.importorskip("websockets")


@pytest.fixture
def remote(jupyter_server, monkeypatch):
    """A pool on the test server, Skylab's folder its root; stopped afterwards.

    Args:
        jupyter_server: The running server.
        monkeypatch: pytest's monkeypatch.

    Yields:
        ``(pool, server, root)``.
    """
    url, token, root = jupyter_server
    monkeypatch.setattr(config.storage, "skylab_dir", root)
    server = KernelServer.parse(url, token)
    pool = kernels.KernelPool(provider=RemoteProvider(server, root))
    yield pool, server, root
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


# --- the address, no server needed ---


def test_a_pasted_address_gives_up_its_token_and_page():
    server = KernelServer.parse("http://127.0.0.1:8888/lab?token=abc123")
    assert (server.url, server.token) == ("http://127.0.0.1:8888", "abc123")
    assert KernelServer.parse("https://host/user/me/tree/", "given").url == "https://host/user/me"
    assert KernelServer.parse("http://h:1/?token=in-url", "typed").token == "typed"
    with pytest.raises(KernelServerError):
        KernelServer.parse("127.0.0.1:8888")


def test_plain_http_is_only_fine_on_this_machine():
    assert KernelServer.parse("http://127.0.0.1:8888").plain_text_warning is None
    assert KernelServer.parse("http://localhost:8888").plain_text_warning is None
    assert KernelServer.parse("http://[::1]:8888").plain_text_warning is None
    assert KernelServer.parse("https://gpu.example.com").plain_text_warning is None
    assert "unencrypted" in KernelServer.parse("http://10.0.0.5:8888").plain_text_warning


def test_settings_choose_the_provider(monkeypatch, tmp_path):
    assert isinstance(kernels.configured_provider(), LocalProvider)
    monkeypatch.setattr(config.skylab.kernel_server, "url", "http://127.0.0.1:8888")
    assert isinstance(kernels.configured_provider(), RemoteProvider)
    assert kernels.configured_server().host == "127.0.0.1:8888"


# --- against the real server ---


def test_a_cell_runs_remotely_in_the_notebooks_folder(remote):
    pool, _server, root = remote
    folder = root / "Deep RL" / "Atari"
    folder.mkdir(parents=True)
    kernel_id = pool.start(folder)
    events = run(pool, kernel_id, "import os\nx = 41\nprint(os.getcwd())\nx + 1")
    assert events[0] == {"type": "count", "execution_count": 1}
    assert events[-1] == {"type": "done"}
    printed, result = outputs(events)
    assert printed["text"].strip().endswith("Atari")
    assert result["data"] == {"text/plain": "42"}
    assert outputs(run(pool, kernel_id, "print(x)"))[0]["text"] == "41\n"


def test_completion_and_docs_come_from_the_remote_kernel(remote):
    pool, _server, root = remote
    kernel_id = pool.start(root)
    run(pool, kernel_id, "learning_rate = 0.1")
    assert "learning_rate" in pool.complete(kernel_id, "learning_", 9)["matches"]
    assert "len" in (pool.inspect(kernel_id, "len", 3) or "")


def test_interrupt_and_restart_through_the_server(remote):
    pool, _server, root = remote
    kernel_id = pool.start(root)
    run(pool, kernel_id, "kept = 1")
    threading.Timer(1.0, pool.interrupt, args=(kernel_id,)).start()
    started = time.monotonic()
    events = run(pool, kernel_id, "import time\nend = time.time() + 30\nwhile time.time() < end:\n    pass")
    assert time.monotonic() - started < 10
    assert outputs(events)[0]["ename"] == "KeyboardInterrupt"
    assert outputs(run(pool, kernel_id, "print(kept)"))[0]["text"] == "1\n"

    pool.restart(kernel_id)
    assert outputs(run(pool, kernel_id, "kept"))[0]["ename"] == "NameError"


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
    wrong = KernelServer.parse(url, "not-the-token")
    with pytest.raises(KernelServerError, match="refused the token"):
        wrong.check()
    with pytest.raises(KernelServerError, match="refused the token"):
        RemoteProvider(wrong, root).start(root, timeout=10)
    assert KernelServer.parse(url, token).check() == {"kernel": "python3"}


def test_an_unreachable_server_says_so(tmp_path):
    with pytest.raises(KernelServerError, match="Couldn't reach"):
        KernelServer.parse("http://127.0.0.1:9").check()


def test_a_folder_outside_skylab_is_refused(remote, tmp_path):
    pool, _server, _root = remote
    with pytest.raises(NotReady):
        pool.start(tmp_path / "elsewhere")


def test_the_token_travels_in_a_header_not_the_url(jupyter_server):
    url, token, _root = jupyter_server
    server = KernelServer.parse(url, token)
    assert token not in server.socket_url("kernel", "session")
    assert httpx.get(f"{url}/api/kernels", headers={"Authorization": f"token {token}"}).is_success
