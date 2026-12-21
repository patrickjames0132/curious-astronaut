"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The briefer's words and knobs: the agent id it borrows, its system prompt,
and how much of a window it reads.

**No agent id of its own**, as with the reviewer: it runs on the
researcher's model, the crew's strongest writer of grounded prose, so Agent
Settings doesn't grow a seventh entry for a job an existing one describes.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

#: The agent whose model writes the briefing.
AGENT_ID = "researcher"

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
