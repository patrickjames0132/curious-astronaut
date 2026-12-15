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

Since v9.38.0 Nova also edits the notebook as it goes: ``write_cell`` and
``insert_cell`` change the deps' own copy of the cells (so ``run_cell`` runs
what Nova just wrote) and send each change to the notebook on screen as a
``CellEdit``, with an ``EditTrace`` step chip.

**The reader's budget** (v9.42.0, ``RunBudget``, set per request in Nova's
panel) bounds the running: cell runs in the answer, runs of any one cell,
and the answer's wall clock. When one runs out the tool says which, and
tells Nova to stop and report what it last saw and what it would try next.

**Left for later** (the OnePager's stage 5): cells are referred to by
number, so the reader's own inserts mid-answer make the numbers drift.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import re
import time
import uuid
from typing import Any, Literal

from pydantic_ai import RunContext

from ....services.skylab import kernels
from ... import events
from .tools import NotebookCell, ResearcherDeps, RunBudget

#: The fewest cell edits (writes and inserts) Nova may make in one answer;
#: a bigger run budget allows more (``edits_for``).
CELL_EDITS = 30

#: What Nova is told when a budget runs out, after saying which.
_STOP = (
    " Stop now: tell the student which limit ran out, what you last saw, and "
    "what you would try next. They can give the next answer more room in "
    "Nova's run settings."
)

#: How much of a cell's printed output the model reads back, in characters
#: (the tail: the end of a long log is where its result is).
OUTPUT_LIMIT = 4_000

#: How many lines of a traceback the model reads (its last: where it failed).
TRACEBACK_LINES = 20

_ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


def _count(number: int, one: str, many: str) -> str:
    """A number with its noun, singular or plural.

    Args:
        number: How many.
        one: The noun for one.
        many: The noun for any other number.

    Returns:
        Such as "1 cell run" or "5 cell runs".
    """
    return f"{number} {one if number == 1 else many}"


def edits_for(budget: RunBudget) -> int:
    """How many cell edits an answer with this budget may make.

    Args:
        budget: The reader's run budget.

    Returns:
        Room for a Markdown cell, a code cell and a fix per run, and never
        fewer than ``CELL_EDITS``.
    """
    return max(CELL_EDITS, 3 * budget.runs)


def _out_of_time(deps: ResearcherDeps) -> str | None:
    """Why nothing more may run or change, if the answer's time is up.

    Args:
        deps: The run's deps.

    Returns:
        The reason, as text for the model; None while there's time.
    """
    if time.monotonic() < deps.run_deadline:
        return None
    minutes = deps.run_budget.minutes
    return f"The answer's {_count(minutes, 'minute', 'minutes')} of running {'is' if minutes == 1 else 'are'} up." + _STOP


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
    late = _out_of_time(deps)
    if late:
        return late
    if deps.cell_runs_left <= 0:
        return f"The answer's budget of {_count(deps.run_budget.runs, 'cell run', 'cell runs')} is spent." + _STOP
    if not 1 <= cell <= len(deps.notebook):
        return f"There is no cell {cell}: the notebook has {len(deps.notebook)} cells."
    target = deps.notebook[cell - 1]
    if target.kind != "code":
        return f"Cell {cell} is a Markdown cell; only code cells run."
    if target.runs >= deps.run_budget.attempts:
        tries = _count(target.runs, "try", "tries")
        return f"Cell {cell} has had its {tries} this answer, the limit for one cell." + _STOP
    source = target.source
    deps.cell_runs_left -= 1
    target.runs += 1

    def chip(ok: bool = True, failed: bool = False, pending: bool = False) -> None:
        """Show the run as a step of the answer: pending, then finished.

        Args:
            ok: It ran (False: it couldn't).
            failed: It ran and raised, or was stopped.
            pending: It's running now.
        """
        deps.emit(
            events.RunTrace(
                ok=ok, file=deps.notebook_path, cell=cell, cell_id=target.id, failed=failed, pending=pending
            )
        )

    chip(pending=True)
    deps.emit(events.CellRun(cell=cell, cell_id=target.id, event={"type": "start"}))
    outputs: list[dict[str, Any]] = []
    try:
        cell_id = kernels.pool.execute(deps.kernel, source)
        stream = kernels.pool.stream(deps.kernel, cell_id)
    except kernels.NoSuchKernel as error:
        deps.emit(events.CellRun(cell=cell, cell_id=target.id, event={"type": "gone"}))
        chip(ok=False)
        return f"Cell {cell} couldn't run: {error}"
    interrupted = False
    for event in stream:
        if event["type"] != "ping":
            deps.emit(events.CellRun(cell=cell, cell_id=target.id, event=event))
        if event["type"] == "output":
            outputs.append(event["output"])
        elif event["type"] == "clear":
            outputs.clear()
        elif event["type"] == "gone":
            chip(ok=False)
            return f"Cell {cell} stopped: its kernel restarted or shut down."
        if not interrupted and time.monotonic() > deps.run_deadline:
            interrupted = True
            kernels.pool.interrupt(deps.kernel)
    text = _summary(outputs)
    failed = interrupted or any(output.get("output_type") == "error" for output in outputs)
    chip(failed=failed)
    if interrupted:
        return (
            f"Cell {cell} was stopped when the answer's "
            f"{_count(deps.run_budget.minutes, 'minute', 'minutes')} of running ran out:\n{text}\n" + _STOP.strip()
        )
    head = f"Cell {cell} failed:" if failed else f"Cell {cell} ran"
    return f"{head}\n{text}" if text.strip() else f"{head}, printing nothing."


def _edited(deps: ResearcherDeps, operation: Literal["write", "insert"], cell: int) -> None:
    """Send an edit to the open notebook, and its step to the answer.

    Args:
        deps: The run's deps, whose notebook already holds the edit.
        operation: ``write`` (a cell's source replaced) or ``insert`` (a new
            cell, at ``cell``).
        cell: The cell's number after the edit.
    """
    made = deps.notebook[cell - 1]
    # By id, so it lands right even if the reader added or deleted cells
    # meanwhile; an insert names the cell it follows ("" for first). A
    # preceding cell with no id gives None, so the number decides: "" would
    # read as "first".
    after: str | None = None
    if operation == "insert":
        after = (deps.notebook[cell - 2].id or None) if cell > 1 else ""
    deps.emit(
        events.CellEdit(
            operation=operation,
            cell=cell,
            cell_id=made.id,
            after_id=after,
            cell_type=made.kind,
            source=made.source,
        )
    )
    deps.emit(
        events.EditTrace(ok=True, file=deps.notebook_path, cell=cell, cell_id=made.id, operation=operation)
    )


def _may_edit(deps: ResearcherDeps) -> str | None:
    """Why Nova can't edit the notebook now, if it can't.

    Args:
        deps: The run's deps.

    Returns:
        The reason, as text for the model; None when it may.
    """
    if deps.kernel is None:
        return "The notebook can't be edited from here."
    late = _out_of_time(deps)
    if late:
        return late
    if deps.cell_edits_left <= 0:
        return "No cell edits left for this answer." + _STOP
    return None


def write_cell(ctx: RunContext[ResearcherDeps], cell: int, source: str) -> str:
    """Replace a cell's whole source in the notebook, keeping its kind.

    The change is made in the student's notebook at once (they can undo it),
    and run_cell runs the new source. Give the whole cell, ready to run.

    Args:
        ctx: The run context.
        cell: The cell's number, as the notebook is numbered now (1-based).
        source: Its new source, whole.

    Returns:
        What was done, or why it couldn't be.
    """
    deps = ctx.deps
    refused = _may_edit(deps)
    if refused:
        return refused
    if not 1 <= cell <= len(deps.notebook):
        return f"There is no cell {cell}: the notebook has {len(deps.notebook)} cells."
    deps.cell_edits_left -= 1
    old = deps.notebook[cell - 1]
    deps.notebook[cell - 1] = NotebookCell(kind=old.kind, source=source, runs=old.runs, id=old.id)
    _edited(deps, "write", cell)
    return f"Wrote cell {cell}."


def insert_cell(
    ctx: RunContext[ResearcherDeps], after: int, source: str, markdown: bool = False
) -> str:
    """Add a new cell to the notebook after another, code unless said.

    The cell is added in the student's notebook at once (they can undo it).
    Every cell after it moves down one number.

    Args:
        ctx: The run context.
        after: The number of the cell it goes after (1-based); the
            notebook's cell count puts it at the end, and 0 puts it first
            (the only way into an empty notebook).
        source: Its source, whole.
        markdown: True for a Markdown cell (an explanation), False for code.

    Returns:
        The new cell's number, or why it couldn't be added.
    """
    deps = ctx.deps
    refused = _may_edit(deps)
    if refused:
        return refused
    # 0 is "first": without it an empty notebook refused every insert, and
    # Nova fell back to describing the code in prose (Skylab stage 5's review).
    if not 0 <= after <= len(deps.notebook):
        return (
            f"There is no cell {after} to add after: the notebook has {len(deps.notebook)} "
            "cells (0 adds one first)."
        )
    deps.cell_edits_left -= 1
    deps.notebook.insert(
        after,
        NotebookCell(kind="markdown" if markdown else "code", source=source, id=uuid.uuid4().hex[:16]),
    )
    _edited(deps, "insert", after + 1)
    return f"Added cell {after + 1}; the cells after it moved down one."
