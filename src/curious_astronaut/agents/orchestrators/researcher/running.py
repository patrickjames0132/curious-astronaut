"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Nova running the open notebook's cells (Skylab stage 5's spike): the
``run_cell`` tool. It runs a cell in **the kernel the notebook's editor
started** (``services/skylab/kernels``), so its variables are the reader's
and what it prints lands in the notebook they see: each of the kernel's
events goes out as a ``CellRun`` the moment it arrives (``drive``'s
heartbeat is what lets it out while the tool is still running), and the
model gets the outputs back as text to read, trimmed as the prompt trims
them.

Like every researcher tool, a failure comes back to the model as text, never
raised: a cell that doesn't exist, a spent budget, a kernel that's gone.

**What the spike leaves for later** (the OnePager's stage 5): the cells are
the ones the request carried, so a change Nova proposes and the reader
accepts mid-answer isn't what runs; a time limit per cell, not per answer;
and the budget is fixed rather than the reader's per-request control.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import re
import time
from typing import Any

from pydantic_ai import RunContext

from ....services.skylab import kernels
from ... import events
from .tools import ResearcherDeps

#: How many cells Nova may run in one answer, for now.
CELL_RUNS = 10

#: How long one cell may run before Nova stops it, in seconds.
CELL_SECONDS = 120.0

#: How much of a cell's printed output the model reads back, in characters
#: (the tail: the end of a long log is where its result is).
OUTPUT_LIMIT = 4_000

#: How many lines of a traceback the model reads (its last: where it failed).
TRACEBACK_LINES = 20

_ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


def _summary(outputs: list[dict[str, Any]]) -> str:
    """A cell's outputs as text for the model: printed text, results, errors.

    Args:
        outputs: The cell's outputs, in ``.ipynb`` form.

    Returns:
        The outputs as plain text; a plot or other picture is named, not sent.
    """
    lines: list[str] = []
    for output in outputs:
        kind = output.get("output_type")
        if kind == "stream":
            lines.append(str(output.get("text", "")))
        elif kind in ("execute_result", "display_data"):
            data = output.get("data") or {}
            if "text/plain" in data and not any(key.startswith("image/") for key in data):
                plain = data["text/plain"]
                lines.append(plain if isinstance(plain, str) else "".join(plain))
            else:
                lines.append(f"[{', '.join(sorted(data)) or 'a display'}]\n")
        elif kind == "error":
            traceback = [_ANSI.sub("", line) for line in output.get("traceback", [])]
            tail = "\n".join(traceback)[-OUTPUT_LIMIT:].splitlines()[-TRACEBACK_LINES:]
            lines.append("\n".join(tail) + "\n")
    text = "".join(lines)
    return text if len(text) <= OUTPUT_LIMIT else "…" + text[-OUTPUT_LIMIT:]


def run_cell(ctx: RunContext[ResearcherDeps], cell: int) -> str:
    """Run one code cell of the notebook in its kernel and read what it printed.

    It runs in the notebook's own kernel, so it sees every variable the cells
    run before it made, and the student sees it run, its output filling in
    under the cell. Run cells in order when a later one needs an earlier one.

    Args:
        ctx: The run context.
        cell: The cell's number, as the notebook is numbered above (1-based).

    Returns:
        What the cell printed, its result and any error with its traceback;
        or why it couldn't run.
    """
    deps = ctx.deps
    if deps.kernel is None:
        return "The notebook has no running kernel, so nothing can run."
    if deps.cell_runs_left <= 0:
        return "No cell runs left for this answer: answer now with what you have seen."
    if not 1 <= cell <= len(deps.notebook):
        return f"There is no cell {cell}: the notebook has {len(deps.notebook)} cells."
    source = deps.notebook[cell - 1]
    if source is None:
        return f"Cell {cell} is a Markdown cell; only code cells run."
    deps.cell_runs_left -= 1

    def chip(ok: bool = True, failed: bool = False, pending: bool = False) -> None:
        """Show the run as a step of the answer: pending, then finished.

        Args:
            ok: It ran (False: it couldn't).
            failed: It ran and raised, or was stopped.
            pending: It's running now.
        """
        deps.emit(events.RunTrace(ok=ok, file=deps.notebook_path, cell=cell, failed=failed, pending=pending))

    chip(pending=True)
    deps.emit(events.CellRun(cell=cell, event={"type": "start"}))
    outputs: list[dict[str, Any]] = []
    try:
        cell_id = kernels.pool.execute(deps.kernel, source)
        stream = kernels.pool.stream(deps.kernel, cell_id)
    except kernels.NoSuchKernel as error:
        deps.emit(events.CellRun(cell=cell, event={"type": "gone"}))
        chip(ok=False)
        return f"Cell {cell} couldn't run: {error}"
    deadline = time.monotonic() + CELL_SECONDS
    interrupted = False
    for event in stream:
        if event["type"] != "ping":
            deps.emit(events.CellRun(cell=cell, event=event))
        if event["type"] == "output":
            outputs.append(event["output"])
        elif event["type"] == "clear":
            outputs.clear()
        elif event["type"] == "gone":
            chip(ok=False)
            return f"Cell {cell} stopped: its kernel restarted or shut down."
        if not interrupted and time.monotonic() > deadline:
            interrupted = True
            kernels.pool.interrupt(deps.kernel)
    text = _summary(outputs)
    failed = interrupted or any(output.get("output_type") == "error" for output in outputs)
    chip(failed=failed)
    if interrupted:
        return f"Cell {cell} ran past {CELL_SECONDS:.0f} seconds and was stopped:\n{text}"
    head = f"Cell {cell} failed:" if failed else f"Cell {cell} ran"
    return f"{head}\n{text}" if text.strip() else f"{head}, printing nothing."
