"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The notebook squiggles against real ruff: syntax errors and undefined names
are errors, placed in the right cell (counting Markdown cells); a name from an
earlier cell and IPython's magics are fine; unused imports and this repo's own
ruff config stay out.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json

import pytest

from curious_astronaut.services.skylab import lint

pytest.importorskip("ruff")


def notebook(*cells: tuple[str, str]) -> str:
    """A notebook's text from (kind, source) pairs.

    Args:
        *cells: Each cell's kind and source.

    Returns:
        The ``.ipynb`` text.
    """
    made = []
    for index, (kind, source) in enumerate(cells):
        cell = {"cell_type": kind, "id": f"c{index}", "metadata": {}, "source": source}
        if kind == "code":
            cell |= {"execution_count": None, "outputs": []}
        made.append(cell)
    return json.dumps({"cells": made, "metadata": {}, "nbformat": 4, "nbformat_minor": 5})


def test_a_syntax_error_is_an_error_in_its_cell_counting_markdown():
    found = lint.lint_notebook(notebook(("markdown", "# Atari"), ("code", "x = 1"), ("code", "def f(:\n    pass")))
    assert found and all(item["cell"] == 2 for item in found)
    assert found[0]["severity"] == "error"
    assert found[0]["start"] == {"row": 1, "column": 7}


def test_names_carry_across_cells_and_magics_are_fine():
    found = lint.lint_notebook(
        notebook(("code", "%pip install numpy\nimport numpy as np\nx = np.arange(3)"), ("code", "print(x)\n!ls"))
    )
    assert found == []


def test_an_undefined_name_is_an_error():
    found = lint.lint_notebook(notebook(("code", "print(y)")))
    assert [(item["code"], item["severity"], item["cell"]) for item in found] == [("F821", "error", 0)]


def test_other_problems_are_warnings_and_unused_imports_are_left_alone():
    found = lint.lint_notebook(notebook(("code", "import os\nif x == None:\n    pass\nx = 1")))
    assert {item["code"] for item in found} == {"E711", "F821"}
    assert next(item for item in found if item["code"] == "E711")["severity"] == "warning"


def test_the_repos_own_ruff_config_never_applies():
    # This repo's pyproject selects import sorting (I001); a notebook's checks must not change with it.
    found = lint.lint_notebook(notebook(("code", "import sys\nimport os\nprint(os, sys)")))
    assert found == []


def test_something_ruff_cannot_read_has_no_squiggles():
    assert lint.lint_notebook("not a notebook") == []
