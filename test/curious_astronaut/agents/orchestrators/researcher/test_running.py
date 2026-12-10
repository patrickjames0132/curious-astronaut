"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Nova running a notebook's cells (Skylab stage 5's spike): ``run_cell`` is
offered only beside a kernel, its output streams out **while the cell is
still running** (``drive``'s heartbeat), the model reads it back trimmed,
and a bad cell number, a Markdown cell or a spent budget come back as text.
One test runs a real ipykernel, as the kernel pool's own tests do.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import sys
import threading
from pathlib import Path

import pytest

from curious_astronaut.agents import events
from curious_astronaut.agents.orchestrators import researcher
from curious_astronaut.agents.orchestrators.researcher import running
from curious_astronaut.agents.orchestrators.researcher.tools import NotebookCell
from curious_astronaut.services.skylab import kernels

from .test_main import final, scripted

NOTEBOOK_CELLS = [("code", "x = 21 * 2\nprint(x)"), ("markdown", "# Notes"), ("code", "1 / 0")]


def notebook() -> list[NotebookCell]:
    """A fresh copy of the test notebook: the edit tools change theirs in place.

    Returns:
        Its cells.
    """
    return [NotebookCell(kind=kind, source=source) for kind, source in NOTEBOOK_CELLS]  # type: ignore[arg-type]


NOTEBOOK = notebook()


class FakePool:
    """A kernel pool whose one cell prints, waits to be let go, then ends."""

    def __init__(self, events_out, release=None):
        self.events_out = events_out
        self.release = release
        self.sent: list[str] = []
        self.interrupted = False
        #: Whether the test let the cell go, rather than the wait timing out.
        self.released = False

    def execute(self, kernel_id, code):
        self.sent.append(code)
        return "cell-1"

    def stream(self, kernel_id, cell_id):
        def events_in():
            yield self.events_out[0]
            if self.release is not None:
                # The cell is "still running" until the test has seen its
                # first output come out of the answer's stream.
                self.released = self.release.wait(timeout=5)
            yield from self.events_out[1:]

        return events_in()

    def interrupt(self, kernel_id):
        self.interrupted = True


def ask(model, monkeypatch, **kwargs):
    """The researcher's events for a Skylab question, as a live generator.

    Args:
        model: The scripted model.
        monkeypatch: The test's monkeypatch fixture.
        **kwargs: More arguments for ``answer``.

    Returns:
        The generator, not yet started.
    """
    # The final answers below are scripted `conversational`, so the
    # look-before-you-answer guard (which wants the web) stays out of it.
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    # As the app asks from Skylab: no paper search.
    return researcher.answer(
        "does cell 1 work?", workspace="The notebook nb.ipynb", paper_search=False, **kwargs
    )


def test_run_cell_is_offered_only_beside_a_kernel(monkeypatch):
    for kernel, expected in [(None, False), ("k1", True)]:
        seen: dict = {}
        model = scripted([final("ok", [], kind="conversational")], seen=seen)
        with researcher.agent.override(model=model):
            list(ask(model, monkeypatch, kernel=kernel, notebook=notebook()))
        assert ("run_cell" in seen["tools"]) is expected
        assert ("write_cell" in seen["tools"]) is expected
        assert ("insert_cell" in seen["tools"]) is expected


def test_the_prompt_says_whether_nova_can_run(monkeypatch):
    for kernel, phrase in [(None, "You cannot run code here"), ("k1", "You change the notebook yourself, with tools")]:
        seen: dict = {}
        model = scripted([final("ok", [], kind="conversational")], seen=seen)
        with researcher.agent.override(model=model):
            list(ask(model, monkeypatch, kernel=kernel, notebook=notebook()))
        assert phrase in str(seen["turns"][0])


def test_a_cells_output_streams_out_before_the_cell_finishes(monkeypatch):
    release = threading.Event()
    printed = {"type": "output", "output": {"output_type": "stream", "name": "stdout", "text": "42\n"}}
    pool = FakePool([printed, {"type": "done"}], release=release)
    monkeypatch.setattr(running.kernels, "pool", pool)
    seen: dict = {}
    model = scripted(
        [("run_cell", ['{"cell": 1}'])],
        [final("It prints 42.", [], kind="conversational")],
        seen=seen,
    )
    out = []
    with researcher.agent.override(model=model):
        for event in ask(model, monkeypatch, kernel="k1", notebook=notebook()):
            out.append(event)
            if isinstance(event, events.CellRun) and event.event["type"] == "output":
                # Seen while the cell still waits: the heartbeat let it out.
                assert not release.is_set()
                release.set()
    # Without the heartbeat the output would wait for the cell to end, and
    # the cell would only end by timing out.
    assert pool.released
    runs = [event.event["type"] for event in out if isinstance(event, events.CellRun)]
    assert runs == ["start", "output", "done"]
    assert pool.sent == [NOTEBOOK_CELLS[0][1]]
    returns = [part for part in seen["turns"][1][-1].parts if part.part_kind == "tool-return"]
    assert returns[0].content == "Cell 1 ran\n42\n"


def test_an_error_comes_back_with_its_traceback_plain():
    outputs = [
        {
            "output_type": "error",
            "ename": "ZeroDivisionError",
            "evalue": "division by zero",
            "traceback": ["\x1b[0;31mZeroDivisionError\x1b[0m: division by zero"],
        }
    ]
    assert running._summary(outputs) == "ZeroDivisionError: division by zero\n"


def test_a_plot_is_named_not_sent():
    outputs = [{"output_type": "display_data", "data": {"image/png": "...", "text/plain": "<Figure>"}}]
    assert running._summary(outputs) == "[image/png, text/plain]\n"


@pytest.mark.parametrize(
    ("cell", "runs_left", "expected"),
    [
        (9, 10, "There is no cell 9"),
        (2, 10, "Cell 2 is a Markdown cell"),
        (1, 0, "No cell runs left"),
    ],
)
def test_what_cannot_run_comes_back_as_text(cell, runs_left, expected):
    deps = researcher.tools.ResearcherDeps(
        nodes=[],
        known_ids=set(),
        scope=None,
        has_sources=False,
        kernel="k1",
        notebook=notebook(),
        cell_runs_left=runs_left,
    )

    class Context:
        pass

    context = Context()
    context.deps = deps  # type: ignore[attr-defined]
    assert running.run_cell(context, cell).startswith(expected)  # type: ignore[arg-type]
    assert deps.drain() == []


def test_a_real_kernel_runs_the_cell_and_nova_reads_it(monkeypatch, tmp_path):
    pytest.importorskip("jupyter_client")
    pytest.importorskip("ipykernel")
    pool = kernels.KernelPool(python=Path(sys.executable))
    monkeypatch.setattr(running.kernels, "pool", pool)
    try:
        kernel = pool.start(tmp_path)
        seen: dict = {}
        model = scripted(
            [("run_cell", ['{"cell": 1}'])],
            [("run_cell", ['{"cell": 3}'])],
            [final("Cell 3 divides by zero.", [], kind="conversational")],
            seen=seen,
        )
        with researcher.agent.override(model=model):
            out = list(ask(model, monkeypatch, kernel=kernel, notebook=notebook(), notebook_path="RL/dqn.ipynb"))
    finally:
        pool.shutdown_all()
    first = [part for part in seen["turns"][1][-1].parts if part.part_kind == "tool-return"]
    third = [part for part in seen["turns"][2][-1].parts if part.part_kind == "tool-return"]
    assert first[0].content == "Cell 1 ran\n42\n"
    assert third[0].content.startswith("Cell 3 failed:")
    assert "ZeroDivisionError" in third[0].content
    cells = [event.cell for event in out if isinstance(event, events.CellRun)]
    assert set(cells) == {1, 3}
    # Each run is a step of the answer: pending as it starts, then finished,
    # naming the notebook and the cell for the chip to open.
    chips = [(event.cell, event.pending, event.failed) for event in out if isinstance(event, events.RunTrace)]
    assert chips == [(1, True, False), (1, False, False), (3, True, False), (3, False, True)]
    assert {event.file for event in out if isinstance(event, events.RunTrace)} == {"RL/dqn.ipynb"}


def test_skylab_answers_are_not_sent_back_to_search(monkeypatch):
    # The look-before-you-answer guard is the general chat's: in Skylab the
    # notebook and its paper are the sources, so an answer that searched
    # nothing stands, library and web available or not.
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [{"id": "s1", "title": "RL book"}])
    model = scripted([final("Cell 7 needs Box2D: run cell 4 first.", [])])
    with researcher.agent.override(model=model):
        out = list(
            researcher.answer(
                "rerun cell 7", workspace="The notebook nb.ipynb", paper_search=False, kernel="k1", notebook=notebook()
            )
        )
    provenance = next(event for event in out if isinstance(event, events.Provenance))
    assert provenance.kind == "answered"
    assert provenance.searches == 0 and provenance.web_searches == 0


def test_nova_writes_a_cell_then_runs_what_it_wrote(monkeypatch):
    pool = FakePool([{"type": "done"}])
    monkeypatch.setattr(running.kernels, "pool", pool)
    model = scripted(
        [("write_cell", ['{"cell": 3, "source": "print(1 / 1)"}'])],
        [("run_cell", ['{"cell": 3}'])],
        [final("Fixed cell 3.", [], kind="conversational")],
    )
    with researcher.agent.override(model=model):
        out = list(ask(model, monkeypatch, kernel="k1", notebook=notebook(), notebook_path="RL/dqn.ipynb"))
    # The kernel ran the new source, not the cell as the request sent it.
    assert pool.sent == ["print(1 / 1)"]
    edit = next(event for event in out if isinstance(event, events.CellEdit))
    assert (edit.operation, edit.cell, edit.cell_type, edit.source) == ("write", 3, "code", "print(1 / 1)")
    chip = next(event for event in out if isinstance(event, events.EditTrace))
    assert (chip.file, chip.cell, chip.operation) == ("RL/dqn.ipynb", 3, "write")


def test_an_insert_moves_the_later_cells_down(monkeypatch):
    pool = FakePool([{"type": "done"}])
    monkeypatch.setattr(running.kernels, "pool", pool)
    seen: dict = {}
    model = scripted(
        [("insert_cell", ['{"after": 1, "source": "Why we divide.", "markdown": true}'])],
        [("insert_cell", ['{"after": 2, "source": "y = 2"}'])],
        # The old cell 3 is cell 5 now.
        [("run_cell", ['{"cell": 5}'])],
        [final("Done.", [], kind="conversational")],
        seen=seen,
    )
    with researcher.agent.override(model=model):
        out = list(ask(model, monkeypatch, kernel="k1", notebook=notebook(), notebook_path="RL/dqn.ipynb"))
    edits = [(event.operation, event.cell, event.cell_type) for event in out if isinstance(event, events.CellEdit)]
    assert edits == [("insert", 2, "markdown"), ("insert", 3, "code")]
    assert pool.sent == ["1 / 0"]
    returns = [part for part in seen["turns"][1][-1].parts if part.part_kind == "tool-return"]
    assert returns[0].content.startswith("Added cell 2")


@pytest.mark.parametrize(
    ("tool", "args", "edits_left", "expected"),
    [
        ("write", {"cell": 9, "source": "x"}, 30, "There is no cell 9"),
        ("insert", {"after": 9, "source": "x"}, 30, "There is no cell 9 to add after"),
        ("write", {"cell": 1, "source": "x"}, 0, "No cell edits left"),
    ],
)
def test_what_cannot_be_edited_comes_back_as_text(tool, args, edits_left, expected):
    deps = researcher.tools.ResearcherDeps(
        nodes=[],
        known_ids=set(),
        scope=None,
        has_sources=False,
        kernel="k1",
        notebook=notebook(),
        cell_edits_left=edits_left,
    )

    class Context:
        pass

    context = Context()
    context.deps = deps  # type: ignore[attr-defined]
    function = running.write_cell if tool == "write" else running.insert_cell
    assert function(context, **args).startswith(expected)  # type: ignore[arg-type]
    assert deps.drain() == []
    assert [cell.source for cell in deps.notebook] == [source for _kind, source in NOTEBOOK_CELLS]
