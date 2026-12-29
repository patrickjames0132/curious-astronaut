"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The briefer: the Frontier card's briefing, a window's papers summarized in
Nova's lecture voice and grouped into labelled themes, every citation a
real row of the card's table; and the Criticisms card's, the state of the
critique, every citation one of the card's criticisms.

* ``main``   — the two ``Agent``s, their output models, the number
  verification, and the ``brief`` / ``stream_brief`` /
  ``stream_criticisms`` entry points.
* ``config`` — the agent id, the system prompts, and how much each reads.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from . import watch, welcome
from .config import AGENT_ID, MAX_PAPERS, MAX_THEMES
from .main import (
    Briefing,
    BriefPaper,
    CriticismBrief,
    CriticismsBriefing,
    CriticismsDraft,
    CriticismWay,
    Draft,
    DraftTheme,
    Target,
    Theme,
    brief,
    brief_agent,
    criticisms_agent,
    partial_summary,
    ready,
    stream_brief,
    stream_criticisms,
    verify,
    verify_criticisms,
)

__all__ = [
    "AGENT_ID",
    "MAX_PAPERS",
    "MAX_THEMES",
    "BriefPaper",
    "Briefing",
    "CriticismBrief",
    "CriticismWay",
    "CriticismsBriefing",
    "CriticismsDraft",
    "Draft",
    "DraftTheme",
    "Target",
    "Theme",
    "brief",
    "brief_agent",
    "criticisms_agent",
    "partial_summary",
    "ready",
    "stream_brief",
    "stream_criticisms",
    "verify",
    "verify_criticisms",
    "watch",
    "welcome",
]
