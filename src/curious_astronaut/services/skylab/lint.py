"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The red squiggles under a notebook's broken code (v9.20.0): **ruff**, run
over the whole notebook as an ``.ipynb``, so it reads it the way Python will
run it. A name defined in cell 1 and used in cell 3 is not "undefined", and
IPython's ``%pip`` and ``!ls`` are not syntax errors.

**Always ``--isolated``, with the rules spelled out** (:data:`RULES`). ruff
otherwise picks up the nearest ``pyproject.toml`` (this repo's, in a
checkout), and a notebook should get the same checks wherever it lives: the
first probe flagged import sorting, which is this repo's taste, not a bug.

ruff numbers cells from 1 across **all** of them, Markdown included, with
rows and columns (1-based) inside the cell; :func:`lint_notebook` hands back
0-based cell indexes in the same count, so the browser can match them to its
cells directly. A diagnostic pointing outside the cells (ruff can report an
unexpected end of file oddly) is dropped rather than guessed at.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import logging
import subprocess
from typing import Literal, TypedDict

from ...optional import require

logger = logging.getLogger(__name__)

#: ruff's default rule set (pyflakes, and pycodestyle's error classes), less
#: the ones that are noise while a notebook is being written: an unused
#: import (it's often for a cell not written yet) and imports below the top
#: (every cell may import).
RULES = ("E4", "E7", "E9", "F")
IGNORED = ("F401", "E402")

#: Shown red, because the cell will fail: it won't parse, or a name it uses
#: doesn't exist. Everything else is a warning.
ERRORS = {"invalid-syntax", "F821", "F822", "F823", "E999"}

#: How long a lint may take, in seconds, before the squiggles are skipped.
TIMEOUT = 5.0


class Point(TypedDict):
    """A place in a cell: 1-based row, 1-based column."""

    row: int
    column: int


class Diagnostic(TypedDict):
    """One problem ruff found, placed in its cell."""

    #: 0-based index among all the notebook's cells, Markdown included.
    cell: int
    start: Point
    end: Point
    code: str
    message: str
    severity: Literal["error", "warning"]


def lint_notebook(content: str) -> list[Diagnostic]:
    """Lint a notebook's code cells as ruff would lint the ``.ipynb``.

    Args:
        content: The notebook's ``.ipynb`` text.

    Returns:
        Its problems, each placed in its cell; none when ruff can't read it
        (a half-written notebook isn't an error worth showing).

    Raises:
        MissingExtra: The ``lab`` extra (which ships ruff) isn't installed.
    """
    ruff_main = require("ruff.__main__", "lab")
    command = [
        ruff_main.find_ruff_bin(),
        "check",
        "--isolated",
        "--select",
        ",".join(RULES),
        "--ignore",
        ",".join(IGNORED),
        "--output-format",
        "json",
        "--exit-zero",
        "--stdin-filename",
        "notebook.ipynb",
        "-",
    ]
    try:
        done = subprocess.run(
            command, input=content, capture_output=True, text=True, timeout=TIMEOUT, check=False
        )
        found = json.loads(done.stdout or "[]")
    except (subprocess.TimeoutExpired, ValueError, OSError) as error:
        logger.debug("Skylab lint skipped: %s", error)
        return []
    try:
        cell_count = len(json.loads(content).get("cells", []))
    except (ValueError, AttributeError):
        return []
    diagnostics: list[Diagnostic] = []
    for item in found:
        cell = item.get("cell")
        if not isinstance(cell, int) or not 1 <= cell <= cell_count:
            continue
        code = item.get("code") or "invalid-syntax"
        diagnostics.append(
            {
                "cell": cell - 1,
                "start": {"row": item["location"]["row"], "column": item["location"]["column"]},
                "end": {"row": item["end_location"]["row"], "column": item["end_location"]["column"]},
                "code": code,
                "message": item.get("message", ""),
                "severity": "error" if code in ERRORS else "warning",
            }
        )
    return diagnostics
