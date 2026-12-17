"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The figure finder (v9.64.0): a one-shot vision agent that boxes every figure,
diagram, table and algorithm on one page of an uploaded PDF, captioned or not.

* ``main``   — the ``Agent``, its ``FoundFigure``/``PageFigures`` output
  models, and ``find_figures``.
* ``config`` — the agent id and the prompt.

Called only by ``services/sources/figures.py``, which owns everything around
the call (see its README section).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from .config import AGENT_ID
from .main import FoundFigure, PageFigures, agent, find_figures

__all__ = ["AGENT_ID", "FoundFigure", "PageFigures", "agent", "find_figures"]
