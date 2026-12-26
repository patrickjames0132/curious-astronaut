"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Frontier card's **What's still open** (stage 4, v9.101.0): the problems the
window's papers say they left unsolved, read from their own limitations and
future-work sections and grouped into a few open questions.

* **Which papers**: the window's rows on arXiv (only arXiv's HTML render
  gives sections to read; Patrick, 2026-12-21), picked as the briefing picks
  (:func:`~curious_astronaut.services.frontier.pick_rows`), at most
  :data:`MAX_READ`.
* **What it reads** (:func:`passages`): sections headed limitations, future
  work, open problems, outlook or challenges; a paper with none of those
  gives its conclusion or discussion instead. A venue's checklist (NeurIPS's
  "Limitations: [Yes]") is skipped: it's boilerplate, not the paper's view.
  Their sentences are numbered across the window, at most
  :data:`SENTENCES_PER_PAPER` a paper, the dedicated sections' first.
* **Who groups them**: the ``questioner`` agent, whose ids code checks, so
  every quote is the paper's own sentence.

Streamed as ``("progress", {read, total})`` while the papers are fetched,
then one ``("done", answer)``; cached a day like the card it reads, and
``peek`` asks only for that.

**A narrower window reuses a wider one** (v10.20.0, Patrick: the card now
finds its open questions by itself as soon as the papers land, so every
window looked at would be a model call). With no answer of its own, a
window inside one already answered today (same provider, paper and
``related_from``) is cut from it (:func:`narrowed`): each question keeps
only the quotes of papers inside the window, a question left with none
goes, and the answer says which window it came from (``narrowed_from``).
No model call; Look again (``fresh``) finds the window's own.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date
from typing import Any, Iterator

from ...agents.orchestrators import questioner
from ...integrations.arxiv import document as arxiv_document
from ...storage import cache
from ..graph import Provider
from . import CACHE_SECONDS, RELATED_FROM, RELATED_FROM_MAX, latest, pick_rows

log = logging.getLogger(__name__)

#: The most papers one window's open questions read: each is a render to
#: fetch (cached after), and their sections fill the prompt.
MAX_READ = 30

#: The most sentences read from one paper, its dedicated sections' first.
SENTENCES_PER_PAPER = 14

#: Renders fetched at once.
_WORKERS = 4

#: A section given over to what's left open.
_DEDICATED = re.compile(
    r"limitation|future (work|direction|research)|open (problem|question|challenge|issue)"
    r"|outlook|remaining challenge|challenges and", re.IGNORECASE)

#: A section that often says it in passing, read when there's no dedicated one.
_CLOSING = re.compile(r"conclu|discussion", re.IGNORECASE)

#: A sentence in a conclusion or discussion that points at something open.
#: A conclusion opens by restating the paper ("In this work, we presented the
#: Transformer…"), so from one only these are read; a dedicated section is
#: read whole.
_OPEN_CUE = re.compile(
    r"future|limitation|limited|remain|open (problem|question)|unclear|unknown|unsolved"
    r"|challeng|however|not yet|beyond|plan to|we hope|left for|leave|direction"
    r"|could be|would be|further|extend", re.IGNORECASE)

#: A venue's checklist, whose "Limitations" is a form, not the paper's view.
_CHECKLIST = re.compile(r"checklist|justification:|answer:\s*\[", re.IGNORECASE)

#: A sentence boundary, as ``services/sources/chunking`` splits: end
#: punctuation (and closing quotes or brackets), space, then a capital or
#: digit. "e.g. Smith" splits; a wrong split only costs a boundary.
_SENTENCE_END = re.compile(r"(?<=[.!?])[\"'”’)\]]*\s+(?=[\"'“‘(\[]?[A-Z0-9])")

#: A sentence too short to say anything, or too long to quote.
_SENTENCE_CHARS = (40, 600)


def _section_texts(doc: dict[str, Any], pattern: re.Pattern[str]) -> list[tuple[str, str]]:
    """Each section whose heading matches, with the sections under it.

    Args:
        doc: The paper's structured document.
        pattern: What the heading must say.

    Returns:
        ``(heading, text)`` pairs: the text is the section's prose and lists
        and its subsections', whitespace folded.
    """
    sections = doc.get("sections") or []
    found: list[tuple[str, str]] = []
    index = 0
    while index < len(sections):
        section = sections[index]
        heading = arxiv_document.section_heading(section)
        if not pattern.search(heading) or _CHECKLIST.search(heading):
            index += 1
            continue
        level = section.get("level", 1)
        parts = [section]
        index += 1
        while index < len(sections) and sections[index].get("level", 1) > level:
            parts.append(sections[index])
            index += 1
        blocks = [
            arxiv_document.block_text(block)
            for part in parts for block in part.get("blocks", [])
            if block.get("kind") in {"paragraph", "list"}
        ]
        text = " ".join(" ".join(blocks).split())
        if text and not _CHECKLIST.search(text):
            found.append((heading, text))
    return found


def passages(doc: dict[str, Any]) -> list[tuple[str, str]]:
    """The sentences a paper says what it left open in.

    Args:
        doc: The paper's structured document.

    Returns:
        ``(section heading, sentence)`` pairs, at most
        :data:`SENTENCES_PER_PAPER`: its limitations, future work and the like
        first, else its conclusion or discussion. None when the render isn't
        available or has neither. From a conclusion or discussion, only the
        sentences that point at something open (:data:`_OPEN_CUE`).
    """
    if not doc.get("available"):
        return []
    sections = _section_texts(doc, _DEDICATED)
    cue: re.Pattern[str] | None = None
    if not sections:
        sections, cue = _section_texts(doc, _CLOSING), _OPEN_CUE
    shortest, longest = _SENTENCE_CHARS
    found: list[tuple[str, str]] = []
    for heading, text in sections:
        for sentence in _SENTENCE_END.split(text):
            sentence = sentence.strip()
            if (shortest <= len(sentence) <= longest and "$$" not in sentence
                    and (cue is None or cue.search(sentence))):
                found.append((heading, sentence))
    return found[:SENTENCES_PER_PAPER]


def _document(arxiv_id: str) -> dict[str, Any]:
    """A paper's document, or an unavailable one when the fetch fails.

    Args:
        arxiv_id: Its arXiv id.

    Returns:
        The document; a failed fetch is ``{available: False, failed: True}``,
        so the answer it's part of isn't cached.
    """
    try:
        return arxiv_document.get_document(arxiv_id)
    except Exception:
        log.warning("frontier: no render for %s", arxiv_id, exc_info=True)
        return {"available": False, "failed": True}


def _cache_key(paper: dict, provider: Provider, since: str, until: str, related_from: int) -> str:
    """The open questions' cache key: per provider, paper, window and
    ``related_from``, like the card they read.

    Args:
        paper: The thread's paper.
        provider: The thread's provider.
        since: The window's first day.
        until: Its last day.
        related_from: As for :func:`~curious_astronaut.services.frontier.latest`.

    Returns:
        The key.
    """
    return f"{_key_prefix(paper, provider)}{since}:{until}:{related_from}"


def _key_prefix(paper: dict, provider: Provider) -> str:
    """What every window's key for a paper and provider starts with.

    ``v2`` (v10.20.0): answers name the papers they read (``tried_ids``,
    ``read_ids``), so a narrower window can be cut from them.

    Args:
        paper: The thread's paper.
        provider: The thread's provider.

    Returns:
        The prefix.
    """
    return f"frontier:v2:open:{provider}:{paper['id']}:"


def narrowed(
    paper: dict, provider: Provider, since: str, until: str, related_from: int
) -> dict[str, Any] | None:
    """The window's open questions cut from a wider window answered today,
    if there is one; the narrowest such window, so the fewest quotes go.

    Args:
        paper: The thread's paper.
        provider: The thread's provider.
        since: The window's first day.
        until: Its last day.
        related_from: Already clamped.

    Returns:
        The answer, with ``narrowed_from: {since, until}``; None when no wider
        window is answered, or when the cut leaves no question.
    """
    prefix = _key_prefix(paper, provider)
    best: tuple[int, str, str, dict[str, Any]] | None = None
    now = time.time()
    for key, value, created in cache.scan(prefix):
        parts = key[len(prefix):].rsplit(":", 2)
        if len(parts) != 3 or not isinstance(value, dict) or now - created > CACHE_SECONDS:
            continue
        wide_since, wide_until, wide_from = parts
        if wide_from != str(related_from) or "narrowed_from" in value:
            continue
        if not (wide_since <= since and until <= wide_until) or (wide_since, wide_until) == (since, until):
            continue
        span = (date.fromisoformat(wide_until) - date.fromisoformat(wide_since)).days
        if best is None or span < best[0]:
            best = (span, wide_since, wide_until, value)
    if best is None:
        return None
    _span, wide_since, wide_until, wide = best
    card = latest(paper, provider, since, until, related_from=related_from)
    inside = {row["id"] for row in card["papers"]}
    questions = []
    for question in wide.get("questions", []):
        raisers = [raiser for raiser in question.get("raisers", []) if raiser.get("paper_id") in inside]
        if raisers:
            questions.append({**question, "raisers": raisers})
    if not questions:
        return None
    tried = [paper_id for paper_id in wide.get("tried_ids", []) if paper_id in inside]
    read = [paper_id for paper_id in wide.get("read_ids", []) if paper_id in inside]
    return {
        "questions": questions,
        "read": len(read),
        "tried": len(tried),
        "arxiv": sum(1 for row in card["papers"] if row.get("arxiv_id")),
        "total": len(card["papers"]),
        "tried_ids": tried,
        "read_ids": read,
        "narrowed_from": {"since": wide_since, "until": wide_until},
    }


def open_events(
    paper: dict,
    provider: Provider,
    since: str,
    until: str,
    *,
    fresh: bool = False,
    peek: bool = False,
    related_from: int = RELATED_FROM,
) -> Iterator[tuple[str, Any]]:
    """The window's open questions, with progress while the papers are read.

    Args:
        paper: The thread's paper: ``{id, arxiv_id?, title?, url?}``.
        provider: The thread's provider.
        since: The window's first day.
        until: Its last day.
        fresh: Ask anew instead of using today's.
        peek: Only today's, if there is one: nothing else is read or asked.
        related_from: As for :func:`~curious_astronaut.services.frontier.latest`.

    Yields:
        ``("progress", {read, total})`` as each paper is fetched, then
        ``("done", answer)`` once: ``{questions, read, tried, arxiv, total}``,
        each question ``{question, summary, raisers}`` and each raiser
        ``{paper_id, quote, section}``, newest paper first; ``read`` counts
        the papers that gave sentences, ``tried`` those fetched, ``arxiv``
        the window's rows on arXiv and ``total`` all its rows;
        ``tried_ids`` and ``read_ids`` name them. With no answer of the
        window's own, one cut from a wider window (:func:`narrowed`), on a
        peek too.

    Raises:
        s2.S2Error: When Semantic Scholar fails.
        openalex.OpenAlexError: When OpenAlex fails.
        Exception: Model failures propagate.
    """
    related_from = max(0, min(RELATED_FROM_MAX, related_from))
    key = _cache_key(paper, provider, since, until, related_from)
    if not fresh:
        cached = cache.get(key, max_age=CACHE_SECONDS)
        if isinstance(cached, dict):
            yield "done", cached
            return
        # Cut from a wider window answered today, when there is one: not
        # cached, so it never outlives the answer it came from.
        cut = narrowed(paper, provider, since, until, related_from)
        if cut is not None:
            yield "done", cut
            return
    if peek:
        return
    card = latest(paper, provider, since, until, related_from=related_from)
    on_arxiv = [row for row in card["papers"] if row.get("arxiv_id")]
    rows = pick_rows(on_arxiv, MAX_READ)
    yield "progress", {"read": 0, "total": len(rows)}
    documents: dict[str, dict[str, Any]] = {}
    with ThreadPoolExecutor(max_workers=_WORKERS) as pool:
        futures = {pool.submit(_document, str(row["arxiv_id"])): row["id"] for row in rows}
        for future in as_completed(futures):
            documents[futures[future]] = future.result()
            yield "progress", {"read": len(documents), "total": len(rows)}
    papers: list[questioner.OpenPaper] = []
    next_id = 1
    for row in rows:
        found = passages(documents.get(row["id"], {}))
        sentences = [questioner.Sentence(id=next_id + offset, text=text, section=heading)
                     for offset, (heading, text) in enumerate(found)]
        next_id += len(sentences)
        if sentences:
            papers.append(questioner.OpenPaper(
                id=row["id"], title=row.get("title") or "Untitled",
                relation=row.get("relation") or "citer", pub_date=row.get("pub_date"),
                sentences=sentences))
    target = questioner.Target(title=paper.get("title") or "this paper", since=since, until=until)
    questions = questioner.ask(target, papers)
    dates = {row["id"]: row.get("pub_date") or "" for row in rows}
    answer = {
        "questions": [
            {**question.model_dump(),
             "raisers": sorted((raiser.model_dump() for raiser in question.raisers),
                               key=lambda raiser: dates.get(raiser["paper_id"], ""), reverse=True)}
            for question in questions
        ],
        "read": len(papers),
        "tried": len(rows),
        "arxiv": len(on_arxiv),
        "total": len(card["papers"]),
        "tried_ids": [row["id"] for row in rows],
        "read_ids": [open_paper.id for open_paper in papers],
    }
    # Not when a fetch failed: arXiv down would keep "nothing open" for a day.
    # The renders that came are cached on their own, so asking again is cheap.
    failed = any(document.get("failed") for document in documents.values())
    if card["source"] is not None and rows and not failed:
        cache.set(key, answer)
    yield "done", answer
