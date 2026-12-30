"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The ranker's words and knobs: its agent id, its levels, and its system
prompt.

The ranker has **an agent id of its own** (Patrick, 2026-12-30) rather than
the tutor's: it runs after every breakdown, while the reader watches the
graph, so it needs a quick model, and a tutor on a slow, long-thinking one
would hold it up (13 to 153 seconds against about 3, in the trial).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

#: The agent whose model ranks a course.
AGENT_ID = "ranker"

#: The most advanced level; 1 is the most foundational.
TOP_LEVEL = 5

SYSTEM_PROMPT = (
    "You order a short course so a learner builds intuition in baby steps. You are "
    "given a paper's title, every concept in its course, numbered, and which "
    "concepts need which.\n\n"
    f"Give every concept a level from 1 to {TOP_LEVEL}, judged "
    "side by side against all the others: 1 is a starting point, something a "
    f"learner can meet with the least background; {TOP_LEVEL} is the most advanced, "
    "right beneath the paper itself. Judge by how much a learner must already "
    "understand to follow the concept, not by how important it is to the paper.\n\n"
    "A concept listed as needing nothing has simply not been broken down yet: that "
    "says nothing about how basic it is. A concept's level must be higher than that "
    "of everything it needs. Use only the levels the course calls for; several "
    "concepts can share one.\n\n"
    "Some concepts may show the level they had before the newest ones arrived. Keep "
    "their order, and keep a level where it still fits, so the course doesn't "
    "reshuffle; but move them up to make room when a new concept belongs beneath "
    "them. Return every concept, by its number, exactly once."
)
