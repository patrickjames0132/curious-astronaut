"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Frontier card's open questions (stage 4, v9.101.0): what recent papers around a
paper say they left unsolved, grouped into a few questions, each backed by
the papers' own sentences.

The caller (``services/frontier/open``) reads the papers' limitations and
future-work sections and numbers their sentences; the researcher's model
groups the sentence ids into questions; code checks them (``verify``), as
the reviewer checks its quotes:

* an id it wasn't given is dropped, and **a sentence sits in at most one
  question** (the first that names it);
* a question left with no sentences is dropped;
* each question's papers come out in the order first named, each with the
  first of its sentences as its quote.

So the model chooses and groups; every quote on the card is a sentence the
paper wrote, word for word. No sentences means no call. Model failures
propagate (the route says so in its stream's ``error``).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging

from pydantic import BaseModel, ConfigDict
from pydantic_ai import Agent

from ... import factory, prompts, streams
from .config import AGENT_ID, MAX_QUESTIONS, SYSTEM_PROMPT

log = logging.getLogger(__name__)


class Target(BaseModel):
    """The paper the window is around, and the window."""

    model_config = ConfigDict(extra="forbid")

    title: str
    since: str
    until: str


class Sentence(BaseModel):
    """One numbered sentence from a paper's limitations or future work."""

    model_config = ConfigDict(extra="forbid")

    id: int
    text: str
    section: str


class OpenPaper(BaseModel):
    """One of the window's papers, with the sentences read from it."""

    model_config = ConfigDict(extra="forbid")

    id: str
    title: str
    relation: str = "citer"
    pub_date: str | None = None
    sentences: list[Sentence]


class DraftQuestion(BaseModel):
    """One question, as the model returns it."""

    model_config = ConfigDict(extra="forbid")

    question: str
    summary: str
    sentence_ids: list[int]


class Draft(BaseModel):
    """The model's structured output, unverified."""

    model_config = ConfigDict(extra="forbid")

    questions: list[DraftQuestion]


class Raiser(BaseModel):
    """A paper naming a question, with the sentence that does."""

    model_config = ConfigDict(extra="forbid")

    paper_id: str
    quote: str
    section: str


class Question(BaseModel):
    """A verified open question: the papers naming it, each quoted."""

    model_config = ConfigDict(extra="forbid")

    question: str
    summary: str
    raisers: list[Raiser]


# No model at construction: each run passes `factory.model_for`, so a blank
# key fails on the call, not on import.
question_agent: Agent[None, Draft] = Agent(
    output_type=Draft, instructions=[SYSTEM_PROMPT, prompts.today]
)


def _prompt(target: Target, papers: list[OpenPaper]) -> str:
    """The prompt: the paper, the window, and each paper's numbered sentences.

    Args:
        target: The paper and window.
        papers: The papers read.

    Returns:
        The prompt.
    """
    blocks = []
    for paper in papers:
        kind = "RELATED" if paper.relation == "related" else "CITES"
        head = f"{kind} | {paper.title}" + (f" ({paper.pub_date})" if paper.pub_date else "")
        lines = [f"  [{sentence.id}] {sentence.text}" for sentence in paper.sentences]
        blocks.append("\n".join([head, *lines]))
    return (f"Paper: {target.title}\nWindow: {target.since} to {target.until}\n\nPapers:\n\n"
            + "\n\n".join(blocks))


def verify(draft: Draft, papers: list[OpenPaper]) -> list[Question]:
    """Check the model's questions against the sentences it was given.

    Args:
        draft: The model's output.
        papers: The papers it read.

    Returns:
        The questions whose sentences are real, each sentence used once, in
        the model's order, at most ``MAX_QUESTIONS``.
    """
    owner = {sentence.id: (paper, sentence) for paper in papers for sentence in paper.sentences}
    used: set[int] = set()
    questions: list[Question] = []
    for draft_question in draft.questions:
        raisers: dict[str, Raiser] = {}
        for sentence_id in draft_question.sentence_ids:
            if sentence_id not in owner:
                log.warning("questioner: a question cited sentence %s, which it wasn't given",
                            sentence_id)
                continue
            if sentence_id in used:
                continue
            used.add(sentence_id)
            paper, sentence = owner[sentence_id]
            raisers.setdefault(paper.id, Raiser(paper_id=paper.id, quote=sentence.text,
                                                section=sentence.section))
        if raisers:
            questions.append(Question(question=draft_question.question.strip(),
                                      summary=draft_question.summary.strip(),
                                      raisers=list(raisers.values())))
    return questions[:MAX_QUESTIONS]


async def _ask(target: Target, papers: list[OpenPaper]) -> list[Question]:
    """The call and the check, on the agent loop.

    Args:
        target: The paper and window.
        papers: The papers read.

    Returns:
        The verified questions.
    """
    result = await question_agent.run(_prompt(target, papers), model=factory.model_for(AGENT_ID))
    return verify(result.output, papers)


def ask(target: Target, papers: list[OpenPaper]) -> list[Question]:
    """The window's open questions.

    Args:
        target: The paper the window is around, and the window.
        papers: The papers read, each with its numbered sentences.

    Returns:
        The verified questions; none, with no model call, when there are no
        sentences.

    Raises:
        Exception: Model failures propagate.
    """
    if not any(paper.sentences for paper in papers):
        return []
    return streams.run(_ask(target, papers))
