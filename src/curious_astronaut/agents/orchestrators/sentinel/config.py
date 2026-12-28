"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Sentinel's words and knobs (Nova keeps watch, v10.10.0): its agent id, its
system prompt, and how much of each candidate it reads.

Sentinel has **an agent id of its own** (Patrick, 2026-12-22), unlike the
briefer and the questioner, which borrow the researcher's: it runs
unattended, on every watched exploration, so the reader can put it on a
cheap model without touching the researcher. Which explorations,
how many picks and how widely it looks are Lookout's settings
(``LookoutConfig`` in ``config.py``).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

#: The agent whose model picks the findings.
AGENT_ID = "sentinel"

#: The most candidates one call reads: the watch shortlists before asking.
MAX_CANDIDATES = 30

#: The most characters of a candidate's summary Sentinel reads.
SUMMARY_CHARS = 500

#: The most characters of a finding's why.
WHY_CHARS = 300

SYSTEM_PROMPT = (
    "You are Sentinel: you keep watch over a reader's exploration of a research "
    "field and tell them, once in a while, which new papers matter to them. You "
    "are given the exploration's name, the papers the reader has been reading in "
    "it, and a numbered list of new papers from the window, each with the "
    "reader's papers it cites or is related to, its venue, date and a summary.\n\n"
    "Citing one of the reader's papers isn't relevance on its own: a famous paper "
    "gains citers every day. Choose the few new papers this reader would most "
    "regret missing: those that build on, test, extend or challenge what they "
    "have been reading, or open a direction they'd care about. A paper tied to "
    "several of their papers usually matters more. Skip surveys of nothing new, "
    "passing mentions and papers off the exploration's topic.\n\n"
    "Return picks: at most the number asked for, best first, fewer when few "
    "matter and none when none do. Each pick gives the paper's number and "
    "why: one plain sentence, under 40 words, written to the reader as you, on "
    "why it matters to them, naming which of your papers it bears on (\"extends "
    "the decoding in your Comp-BP paper\"). Don't restate the title; say what the "
    "paper does that they'd care about. Write only what the summary and title "
    "support."
)
