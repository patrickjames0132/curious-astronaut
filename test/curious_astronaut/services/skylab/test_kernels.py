"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Skylab's kernel pool against a real ipykernel, launched from the app's own
Python (ipykernel is a dev dependency), so no test ever builds the notebooks'
environment or touches the network: output in ``.ipynb`` form, state kept
between cells, errors, interrupt, restart ending a waiting cell, and a
shutdown that leaves no process behind.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import os
import signal
import sys
import threading
import time
from pathlib import Path

import pytest

from curious_astronaut.services.skylab import kernels

pytest.importorskip("jupyter_client")
pytest.importorskip("ipykernel")


@pytest.fixture
def pool(tmp_path):
    """A pool whose kernels run in the app's own Python, stopped afterwards.

    Args:
        tmp_path: pytest's temporary directory, the kernels' working folder.

    Yields:
        The pool.
    """
    made = kernels.KernelPool(python=Path(sys.executable))
    yield made
    made.shutdown_all()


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


def test_a_cell_streams_ipynb_outputs_and_keeps_its_variables(pool, tmp_path):
    kernel_id = pool.start(tmp_path)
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


def test_a_kernel_runs_in_the_notebooks_folder(pool, tmp_path):
    kernel_id = pool.start(tmp_path)
    printed = outputs(run(pool, kernel_id, "import os; print(os.getcwd())"))[0]["text"].strip()
    assert Path(printed).resolve() == tmp_path.resolve()


def test_rich_display_and_errors(pool, tmp_path):
    kernel_id = pool.start(tmp_path)
    shown = outputs(run(pool, kernel_id, "from IPython.display import HTML, display\ndisplay(HTML('<b>hi</b>'))"))
    assert shown[0]["output_type"] == "display_data"
    assert shown[0]["data"]["text/html"] == "<b>hi</b>"

    failed = outputs(run(pool, kernel_id, "1/0"))[0]
    assert failed["output_type"] == "error"
    assert failed["ename"] == "ZeroDivisionError"
    assert any("ZeroDivisionError" in line for line in failed["traceback"])


def test_interrupt_stops_a_cell_and_the_kernel_lives_on(pool, tmp_path):
    # A busy Python loop, not time.sleep: on Windows an interrupt only lands
    # between Python steps, so a blocking sleep runs to its end first (CI's
    # Windows runner took the full 30s). A loop stops at once everywhere.
    kernel_id = pool.start(tmp_path)
    run(pool, kernel_id, "y = 'kept'")
    threading.Timer(1.0, pool.interrupt, args=(kernel_id,)).start()
    started = time.monotonic()
    events = run(pool, kernel_id, "import time\nend = time.time() + 30\nwhile time.time() < end:\n    pass")
    assert time.monotonic() - started < 10
    assert outputs(events)[0]["ename"] == "KeyboardInterrupt"
    assert outputs(run(pool, kernel_id, "print(y)"))[0]["text"] == "kept\n"


def test_restart_ends_a_waiting_cell_and_forgets_variables(pool, tmp_path):
    kernel_id = pool.start(tmp_path)
    run(pool, kernel_id, "z = 1")
    cell = pool.execute(kernel_id, "import time\ntime.sleep(30)")
    stream = pool.stream(kernel_id, cell)
    threading.Timer(0.5, pool.restart, args=(kernel_id,)).start()
    events = [event for event in stream if event["type"] != "ping"]
    assert events[-1] == {"type": "gone"}
    assert outputs(run(pool, kernel_id, "z"))[0]["ename"] == "NameError"


def test_shutdown_leaves_no_process_and_forgets_the_kernel(pool, tmp_path):
    kernel_id = pool.start(tmp_path)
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


def test_an_unknown_kernel_or_cell_is_refused_before_streaming(pool, tmp_path):
    with pytest.raises(kernels.NoSuchKernel):
        pool.stream("nope", "nope")
    kernel_id = pool.start(tmp_path)
    with pytest.raises(kernels.NoSuchKernel):
        pool.stream(kernel_id, "not-a-cell")


def test_the_default_pool_refuses_until_the_notebooks_python_is_built(tmp_path):
    with pytest.raises(kernels.NotReady):
        kernels.KernelPool().start(tmp_path)


def test_its_kernel_spec_is_private_and_names_the_python(pool, tmp_path):
    python = Path("/some/python")
    folder = pool._spec_folder(python)
    spec = json.loads((folder / "skylab" / "kernel.json").read_text())
    # Compared as a path: Windows writes it with backslashes.
    assert Path(spec["argv"][0]) == python
    assert folder.is_relative_to(tmp_path)  # under the test's data folder, never ~/.jupyter


def test_completion_knows_the_live_variables(pool, tmp_path):
    kernel_id = pool.start(tmp_path)
    run(pool, kernel_id, "learning_rate = 0.1\nlearning_steps = 5")
    found = pool.complete(kernel_id, "print(learning_", 15)
    assert {"learning_rate", "learning_steps"} <= set(found["matches"])
    assert (found["start"], found["end"]) == (6, 15)


def test_docs_for_the_name_at_the_cursor(pool, tmp_path):
    kernel_id = pool.start(tmp_path)
    text = pool.inspect(kernel_id, "len", 3)
    assert text and "len" in text
    assert pool.inspect(kernel_id, "not_a_name_anywhere", 5) is None


def test_completion_while_a_cell_runs_gives_up_instead_of_freezing(pool, tmp_path, monkeypatch):
    monkeypatch.setattr(kernels, "ASK_TIMEOUT", 0.5)
    kernel_id = pool.start(tmp_path)
    cell = pool.execute(kernel_id, "import time\nend = time.time() + 3\nwhile time.time() < end:\n    pass")
    started = time.monotonic()
    assert pool.complete(kernel_id, "pri", 3)["matches"] == []
    assert time.monotonic() - started < 2
    list(pool.stream(kernel_id, cell))
