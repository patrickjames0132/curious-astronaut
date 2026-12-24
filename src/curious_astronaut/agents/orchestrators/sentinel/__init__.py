"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Sentinel, the agent behind Nova keeps watch (v10.10.0): see ``main``.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from . import welcome
from .config import AGENT_ID, MAX_CANDIDATES
from .main import Candidate, Draft, DraftPick, Pick, Target, pick, ready, sentinel_agent, verify

__all__ = [
    "AGENT_ID",
    "MAX_CANDIDATES",
    "Candidate",
    "Draft",
    "DraftPick",
    "Pick",
    "Target",
    "pick",
    "ready",
    "sentinel_agent",
    "verify",
    "welcome",
]
