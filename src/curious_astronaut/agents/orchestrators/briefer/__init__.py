"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The briefer: the Frontier card's briefing, a window's papers summarized in
Nova's lecture voice and grouped into labelled themes, every citation a
real row of the card's table.

* ``main``   — the ``Agent``, its output models, the number verification,
  and the ``brief`` entry point.
* ``config`` — the borrowed agent id, the system prompt, and how much it reads.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from .config import AGENT_ID, MAX_PAPERS, MAX_THEMES
from .main import (
    Briefing,
    BriefPaper,
    Draft,
    DraftTheme,
    Target,
    Theme,
    brief,
    brief_agent,
    partial_summary,
    stream_brief,
    verify,
)

__all__ = [
    "AGENT_ID",
    "MAX_PAPERS",
    "MAX_THEMES",
    "BriefPaper",
    "Briefing",
    "Draft",
    "DraftTheme",
    "Target",
    "Theme",
    "brief",
    "brief_agent",
    "partial_summary",
    "stream_brief",
    "verify",
]
