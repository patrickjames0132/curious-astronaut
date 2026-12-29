"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The briefer's words and knobs: its agent id, its two system
prompts (Frontier's window, and the Criticisms card's state of the
critique), and how much each reads.

**An agent id of its own** (Patrick, 2026-12-29: agents are jobs, and none
uses another's settings). Until then it borrowed the researcher's model for
the cards and Sentinel's for the watch, so changing either changed the
briefings unsaid. One model writes them all now.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

#: The agent whose model writes the briefing.
AGENT_ID = "briefer"

#: The most papers one briefing reads. A window can list 1,000; the caller
#: picks which (``services/frontier.briefing``).
MAX_PAPERS = 80

#: The most themes a briefing returns.
MAX_THEMES = 6

#: The most characters of a paper's abstract the briefer reads, when it has
#: no TL;DR: enough for what the paper does, at 80 papers a prompt.
ABSTRACT_CHARS = 700

SYSTEM_PROMPT = (
    "You write the weekly briefing for a reader following a research paper: "
    "what has come out around it in a window of time. You are given the "
    "paper, the window, and the window's papers as a numbered list, each "
    "marked as one that CITES the paper or one that is RELATED to its newest "
    "citers without citing it, with its title, venue, citation count and a "
    "summary.\n\n"
    "Return:\n"
    "- summary: one or two short paragraphs, in the voice of a good lecturer "
    "talking to one student: where the field took this paper in the window, "
    "what is new, what is worth a look and why. Concrete, not a list of "
    "titles. Cite every claim inline with the papers' numbers in square "
    "brackets, as [3] or [3][7]. Use only what the summaries say; never add "
    "a result, a number or a claim of your own.\n"
    "- themes: the papers grouped into the directions the window took, each "
    "with a label (at most 6 words, plain and specific: 'Offline RL from "
    "logged play', not 'Reinforcement learning'), a one-sentence summary "
    "grounded in its papers, and paper_numbers: the numbers of every paper "
    "in it.\n\n"
    f"At most {MAX_THEMES} themes, the biggest first. A paper belongs to at "
    "most one theme; leave a paper out rather than force it into one, and "
    "leave out a theme of a single paper unless it stands apart. Narrate the "
    "papers, never the list: don't remark on how many there are or on what "
    "the list does or doesn't include."
)

#: The most characters of a criticism's summary, or of a way's account of
#: how it works, the Criticisms briefing reads.
CRITICISM_CHARS = 600

CRITICISMS_SYSTEM_PROMPT = (
    "You write the briefing at the top of a paper's Criticisms card: the "
    "state of the critique the later literature made of it. You are given the "
    "paper and its criticisms as a numbered list, each with how many papers "
    "raised it and when, a summary, and the ways papers raising it addressed "
    "it, each with its trade-off where one is known.\n\n"
    "Return summary: one or two short paragraphs, in the voice of a good "
    "lecturer talking to one student: what the field objects to most and "
    "why it matters, which objections have been addressed and at what cost, "
    "and which still stand open. Concrete: name the substance of each "
    "objection, not just its number. Cite every criticism you discuss inline "
    "with its number in square brackets, as [2] or [1][3].\n\n"
    "Addressed is never solved or settled: a way has its own downsides, and a "
    "criticism met one way can stay live. Never say a criticism was "
    "answered, solved, fixed or overcome. Use only what the list says; never "
    "add a result, a number, a paper or a claim of your own. Narrate the "
    "criticisms, never the list: don't remark on how many there are or on "
    "what the list does or doesn't include."
)
