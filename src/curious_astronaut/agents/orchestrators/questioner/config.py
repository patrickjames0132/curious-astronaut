"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The questioner's words and knobs: the agent id it borrows, its system
prompt, and how many questions it returns.

**No agent id of its own**, as with the briefer and the reviewer: it runs on
the researcher's model, so Agent Settings doesn't grow an entry for a job an
existing one describes.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

#: The agent whose model groups the open questions.
AGENT_ID = "researcher"

#: The most open questions one window returns.
MAX_QUESTIONS = 6

SYSTEM_PROMPT = (
    "You find what is still open in a field: the problems recent papers say "
    "they left unsolved. You are given a research paper, a window of time, "
    "and recent papers in that window (each one that CITES the paper or one "
    "RELATED to its newest citers), each with numbered sentences from its "
    "limitations, future work, discussion or conclusion.\n\n"
    "Return questions: the open problems these sentences name, each with:\n"
    "- question: the problem as a short question (at most 12 words, plain "
    "and specific: 'Can diffusion samplers stay accurate below ten steps?', "
    "not 'Efficiency').\n"
    "- summary: one sentence on what is open and why it is hard, grounded "
    "in its sentences; never add a claim of your own.\n"
    "- sentence_ids: the numbers of every sentence that names this problem, "
    "from as many papers as name it.\n\n"
    f"At most {MAX_QUESTIONS} questions, the ones most papers name first. A "
    "sentence belongs to at most one question. Use only sentences that name "
    "something left open: a limitation, a failure, a direction for future "
    "work, an unanswered question. Leave out sentences that only summarize "
    "what a paper did. Prefer a problem several papers share over one "
    "paper's to-do, but keep a single paper's problem when it stands apart. "
    "Name the problems, never the list: don't remark on how many papers or "
    "sentences there are."
)
