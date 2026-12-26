"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Skylab's kernel pool against real kernels on the test Jupyter server (since
v10.23.0 the only place kernels run; its kernels are ipykernel from the app's
own Python, a dev dependency), started in the test's own folder there: output
in ``.ipynb`` form, state kept between cells, errors, interrupt, restart
ending a waiting cell, and a shutdown that leaves no process behind. One test drives the pool through a
scripted fake provider instead, proving it needs nothing beyond the
``kernel_providers`` seam.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import os
import queue
import signal
import threading
import time
from pathlib import Path

import pytest

from curious_astronaut.services.skylab import kernels, workspace
from curious_astronaut.services.skylab.errors import NoServer

pytest.importorskip("websockets")
pytest.importorskip("ipykernel")


class FakeConnection:
    """A kernel that answers every cell with one line of output, in protocol form."""

    def __init__(self):
        """Start with empty channels."""
        self.iopub = queue.Queue()
        self.shell = queue.Queue()
        self.sent = []
        self.calls = []

    def _message(self, kind, parent, content):
        """A Jupyter message replying to ``parent``.

        Args:
            kind: Its ``msg_type``.
            parent: The request's message id.
            content: Its content.

        Returns:
            The message.
        """
        return {"msg_type": kind, "parent_header": {"msg_id": parent}, "content": content}

    def execute(self, code):
        """Queue a cell's whole life: count, a stream line, idle.

        Args:
            code: The cell's source.

        Returns:
            Its message id.
        """
        message_id = f"cell-{len(self.sent)}"
        self.sent.append(code)
        self.iopub.put(self._message("execute_input", message_id, {"execution_count": len(self.sent)}))
        self.iopub.put(self._message("stream", message_id, {"name": "stdout", "text": f"ran {code}\n"}))
        self.iopub.put(self._message("status", message_id, {"execution_state": "idle"}))
        self.shell.put(self._message("execute_reply", message_id, {"status": "ok"}))
        return message_id

    def complete(self, code, cursor):
        """Answer a completion with one match.

        Args:
            code: The cell's source.
            cursor: The cursor's offset.

        Returns:
            Its message id.
        """
        content = {"status": "ok", "matches": [code + "_done"], "cursor_start": 0, "cursor_end": cursor}
        self.shell.put(self._message("complete_reply", "ask-complete", content))
        return "ask-complete"

    def inspect(self, code, cursor):
        """Answer a docs request with a fixed text.

        Args:
            code: The cell's source.
            cursor: The cursor's offset.

        Returns:
            Its message id.
        """
        content = {"status": "ok", "found": True, "data": {"text/plain": f"docs for {code}"}}
        self.shell.put(self._message("inspect_reply", "ask-inspect", content))
        return "ask-inspect"

    def get_iopub_msg(self, timeout):
        """The next output message.

        Args:
            timeout: Seconds to wait.

        Returns:
            The message.
        """
        return self.iopub.get(timeout=timeout)

    def get_shell_msg(self, timeout):
        """The next shell reply.

        Args:
            timeout: Seconds to wait.

        Returns:
            The reply.
        """
        return self.shell.get(timeout=timeout) if timeout else self.shell.get_nowait()

    def interrupt(self):
        """Record the interrupt."""
        self.calls.append("interrupt")

    def restart(self, timeout):
        """Record the restart.

        Args:
            timeout: Seconds the kernel may take.
        """
        self.calls.append("restart")

    def shutdown(self):
        """Record the shutdown."""
        self.calls.append("shutdown")


class FakeProvider:
    """Hands out fake connections and remembers where each was started."""

    def __init__(self):
        """Start with nothing started."""
        self.started = []

    def start(self, cwd, timeout):
        """Start a fake kernel.

        Args:
            cwd: Its working folder.
            timeout: Seconds it may take.

        Returns:
            Its connection.
        """
        connection = FakeConnection()
        self.started.append((cwd, connection))
        return connection


@pytest.fixture
def pool(skylab):
    """A pool whose kernels run on the test server, stopped afterwards.

    Args:
        skylab: The test's Skylab folder, which Settings now name.

    Yields:
        The pool.
    """
    made = kernels.KernelPool()
    yield made
    made.shutdown_all()


@pytest.fixture
def here(skylab):
    """The test's folder as the server names it: where its kernels start.

    Args:
        skylab: The test's Skylab folder.

    Returns:
        A notebook at its top's folder, as ``server_folder`` gives it.
    """
    return workspace.server_folder("notebook.ipynb")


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


def test_a_cell_streams_ipynb_outputs_and_keeps_its_variables(pool, here):
    kernel_id = pool.start(here)
    events = run(pool, kernel_id, "x = 41\nprint('hello')\nx + 1")
    assert events[0] == {"type": "count", "execution_count": 1}
    assert events[-1] == {"type": "done"}
    assert outputs(events) == [
        {"output_type": "stream", "name": "stdout", "text": "hello\n"},
        {
            "output_type": "execute_result",
            "data": {"text/plain": "42"},
            "metadata": {},
            "execution_count": 1,
        },
    ]
    # The next cell sees the first one's variables.
    assert outputs(run(pool, kernel_id, "print(x)"))[0]["text"] == "41\n"


def test_a_kernel_runs_in_the_notebooks_folder(pool, skylab):
    (skylab / "Deep RL" / "Atari").mkdir(parents=True)
    kernel_id = pool.start(workspace.server_folder("Deep RL/Atari/n.ipynb"))
    printed = outputs(run(pool, kernel_id, "import os; print(os.getcwd())"))[0]["text"].strip()
    assert Path(printed).resolve() == (skylab / "Deep RL" / "Atari").resolve()


def test_rich_display_and_errors(pool, here):
    kernel_id = pool.start(here)
    shown = outputs(run(pool, kernel_id, "from IPython.display import HTML, display\ndisplay(HTML('<b>hi</b>'))"))
    assert shown[0]["output_type"] == "display_data"
    assert shown[0]["data"]["text/html"] == "<b>hi</b>"

    failed = outputs(run(pool, kernel_id, "1/0"))[0]
    assert failed["output_type"] == "error"
    assert failed["ename"] == "ZeroDivisionError"
    assert any("ZeroDivisionError" in line for line in failed["traceback"])


def test_interrupt_stops_a_cell_and_the_kernel_lives_on(pool, here):
    # A busy Python loop, not time.sleep: on Windows an interrupt only lands
    # between Python steps, so a blocking sleep runs to its end first (CI's
    # Windows runner took the full 30s). A loop stops at once everywhere.
    kernel_id = pool.start(here)
    run(pool, kernel_id, "y = 'kept'")
    threading.Timer(1.0, pool.interrupt, args=(kernel_id,)).start()
    started = time.monotonic()
    events = run(pool, kernel_id, "import time\nend = time.time() + 30\nwhile time.time() < end:\n    pass")
    assert time.monotonic() - started < 10
    assert outputs(events)[0]["ename"] == "KeyboardInterrupt"
    assert outputs(run(pool, kernel_id, "print(y)"))[0]["text"] == "kept\n"


def test_restart_ends_a_waiting_cell_and_forgets_variables(pool, here):
    kernel_id = pool.start(here)
    run(pool, kernel_id, "z = 1")
    cell = pool.execute(kernel_id, "import time\ntime.sleep(30)")
    stream = pool.stream(kernel_id, cell)
    threading.Timer(0.5, pool.restart, args=(kernel_id,)).start()
    events = [event for event in stream if event["type"] != "ping"]
    assert events[-1] == {"type": "gone"}
    assert outputs(run(pool, kernel_id, "z"))[0]["ename"] == "NameError"


def test_shutdown_leaves_no_process_and_forgets_the_kernel(pool, here):
    kernel_id = pool.start(here)
    process_id = int(outputs(run(pool, kernel_id, "import os; print(os.getpid())"))[0]["text"])
    pool.shutdown(kernel_id)
    assert pool.running() == 0
    with pytest.raises(kernels.NoSuchKernel):
        pool.execute(kernel_id, "1")
    pool.shutdown(kernel_id)  # twice is fine
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        try:
            os.kill(process_id, 0)
        except OSError:
            break
        time.sleep(0.1)
    else:
        os.kill(process_id, signal.SIGKILL)
        pytest.fail("the kernel process outlived its shutdown")


def test_an_unknown_kernel_or_cell_is_refused_before_streaming(pool, here):
    with pytest.raises(kernels.NoSuchKernel):
        pool.stream("nope", "nope")
    kernel_id = pool.start(here)
    with pytest.raises(kernels.NoSuchKernel):
        pool.stream(kernel_id, "not-a-cell")


def test_without_a_server_no_kernel_starts():
    with pytest.raises(NoServer):
        kernels.KernelPool().start("")


def test_completion_knows_the_live_variables(pool, here):
    kernel_id = pool.start(here)
    run(pool, kernel_id, "learning_rate = 0.1\nlearning_steps = 5")
    found = pool.complete(kernel_id, "print(learning_", 15)
    assert {"learning_rate", "learning_steps"} <= set(found["matches"])
    assert (found["start"], found["end"]) == (6, 15)


def test_docs_for_the_name_at_the_cursor(pool, here):
    kernel_id = pool.start(here)
    text = pool.inspect(kernel_id, "len", 3)
    assert text and "len" in text
    assert pool.inspect(kernel_id, "not_a_name_anywhere", 5) is None


def test_completion_while_a_cell_runs_gives_up_instead_of_freezing(pool, here, monkeypatch):
    monkeypatch.setattr(kernels, "ASK_TIMEOUT", 0.5)
    kernel_id = pool.start(here)
    cell = pool.execute(kernel_id, "import time\nend = time.time() + 3\nwhile time.time() < end:\n    pass")
    started = time.monotonic()
    assert pool.complete(kernel_id, "pri", 3)["matches"] == []
    assert time.monotonic() - started < 2
    list(pool.stream(kernel_id, cell))


def test_the_pool_drives_any_provider_through_the_seam():
    provider = FakeProvider()
    fake_pool = kernels.KernelPool(provider=provider)
    kernel_id = fake_pool.start("Deep RL")
    (cwd, connection), = provider.started
    assert cwd == "Deep RL"

    events = run(fake_pool, kernel_id, "x = 1")
    assert events == [
        {"type": "count", "execution_count": 1},
        {"type": "output", "output": {"output_type": "stream", "name": "stdout", "text": "ran x = 1\n"}},
        {"type": "done"},
    ]
    assert fake_pool.complete(kernel_id, "pri", 3)["matches"] == ["pri_done"]
    assert fake_pool.inspect(kernel_id, "len", 3) == "docs for len"

    fake_pool.interrupt(kernel_id)
    fake_pool.restart(kernel_id)
    fake_pool.shutdown(kernel_id)
    assert connection.calls == ["interrupt", "restart", "shutdown"]
    assert fake_pool.running() == 0
