"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Criticisms card: what the field objected to in a paper, each concern
quoted from the later paper that raised it; and (v8.54.0) the Reader's
criticism notes, the cached card pinned to the passages it is about.

The sentences come from Semantic Scholar's citation contexts, the sentence
in which a citing paper cites this one. **Which citers matters more than how
many**: the field's real responses come from its most-cited citers, a ranking
only the offline corpus can serve (its contexts table, ``corpus/contexts.py``).
So:

* **corpus** (preferred) — the :data:`CITERS` most-cited citers that have a
  sentence, ranked across all history.
* **live** (fallback, for a paper the corpus can't serve) — one page of S2's
  newest ~1,000 citers, ranked locally. For a busy paper that's the recent
  conversation, not the field's verdict, and the payload says which it is so
  the card can say so too.

Every sentence of every chosen citer goes to the reviewer
(``agents/orchestrators/reviewer``), which judges, groups and verifies; this
module numbers the sentences, maps the verified ids back to the real
sentences and citing papers, and caches the card.

**The ways** (the Criticisms redesign): each criticism's most-cited citers
are hydrated with their abstracts (one ``POST /paper/batch``) and the
reviewer says which of them address it, how, and at what cost
(``reviewer.address``), quoting the abstract's sentence that shows it (since
v10.20.0; ``v3`` cards on). A citer with no abstract can't be one: the how is
written from it.

**The briefing** (v9.98.0, :func:`briefing_events`): the state of the
critique in a paragraph or two, written on the reader's word from a card
already gathered (``briefer.stream_criticisms``), citing its criticisms by
number. Kept as long as the card, under a key that digests the card's
criticisms, so Gather again's new card never shows the old card's briefing.

**Cached for** :data:`CACHE_SECONDS`. A paper's critiques settle slowly, but
not never: the corpus refreshes weekly, and a new paper gathers citers fast.
A **live** card is a stopgap, so it's kept for :data:`LIVE_CACHE_SECONDS`
only, and never once the corpus can answer for the paper: a card gathered
while the corpus was off (or its contexts table half-built) would otherwise
quote this week's 4-citation papers for a month.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
from typing import Any, Iterator, Literal

from ...agents.orchestrators import briefer, reviewer
from ...agents.orchestrators.reviewer import config as reviewer_config
from ...integrations import semantic_scholar as s2
from ...integrations.semantic_scholar.corpus import source as corpus_source
from ...storage import cache
from ..reader import sections as reader_sections

log = logging.getLogger(__name__)

#: How many citers' sentences are judged. The prototype's: the top 200 by
#: citation count held every theme the field is known for on Attention and
#: DDPM, at ~20-30s a paper.
CITERS = 200

#: How long a card is cached: a month, so a weekly corpus refresh or a young
#: paper's new citers reach it without the card being rebuilt on every open.
CACHE_SECONDS = 30 * 24 * 3600

#: How long a live card is cached: a day, like a graph snapshot. S2's newest
#: citers change daily, and the corpus may come to serve the paper.
LIVE_CACHE_SECONDS = 24 * 3600

#: Bump when the payload's shape or the reviewer's prompts change.
_CACHE_VERSION = "v3"

Source = Literal["corpus", "live"]

_S2_PAPER_ID = re.compile(r"^[0-9a-f]{40}$")
_DOI_URL = re.compile(r"^https?://(?:dx\.)?doi\.org/(.+)$", re.IGNORECASE)


def s2_ref(paper: dict) -> str | None:
    """An id Semantic Scholar accepts for this paper, from any provider's node.

    Args:
        paper: A graph node (S2 or OpenAlex).

    Returns:
        ``arXiv:<id>``, ``CorpusId:<n>``, ``DOI:<doi>`` or a raw S2 paperId,
        in that order of preference; None when the node has none of them (an
        OpenAlex-only paper with no arXiv id or DOI).
    """
    if paper.get("arxiv_id"):
        return f"arXiv:{paper['arxiv_id']}"
    node_id = str(paper.get("id") or "")
    if node_id.lower().startswith("corpusid:") or _S2_PAPER_ID.match(node_id):
        return node_id
    doi = _DOI_URL.match(str(paper.get("url") or ""))
    return f"DOI:{doi.group(1)}" if doi else None


def _citers(paper: dict) -> tuple[Source, list[dict]] | None:
    """The chosen citers and their sentences, from the corpus or else live.

    Args:
        paper: The paper's graph node.

    Returns:
        ``(source, [{"node", "sentences"}])``, most-cited citer first; None
        when neither source can find the paper.

    Raises:
        s2.S2Error: When the live fetch fails.
    """
    ref = s2_ref(paper)
    if ref is None:
        return None
    from_corpus = corpus_source.citing_sentences(paper, ref, limit=CITERS)
    if from_corpus is not None:
        return "corpus", from_corpus
    try:
        return "live", s2.citing_sentences(ref, limit=CITERS)
    except s2.S2Error as error:
        if error.status == 404:
            return None
        raise


def _byline(paper: dict) -> reviewer.Target:
    """The paper as the reviewer is told about it.

    Args:
        paper: The paper's graph node.

    Returns:
        Its title, authors and year.
    """
    year = paper.get("year")
    return reviewer.Target(
        title=str(paper.get("title") or "(untitled)"),
        authors=paper.get("authors") or None,
        year=year if isinstance(year, int) else None,
    )


def _citer_card(node: dict) -> dict:
    """What the card shows of a citing paper (and opens it by).

    Args:
        node: The citer's graph node.

    Returns:
        A trimmed node: id, arXiv id, title, year, authors, citation count, url.
    """
    fields = ("id", "arxiv_id", "title", "year", "authors", "citation_count", "url")
    return {field: node.get(field) for field in fields}


#: The fields the ways' hydration asks Semantic Scholar for.
_ABSTRACT_FIELDS = "paperId,externalIds,title,abstract"


def _ways(paper: dict, themes: list[dict]) -> list[list[dict]]:
    """Each theme's ways, from its most-cited citers' abstracts.

    Args:
        paper: The paper's graph node.
        themes: The card's themes, quotes already ranked by citation count.

    Returns:
        One list per theme, in order, of ``{approach, how, tradeoff, quote,
        paper}``: ``paper`` a trimmed citer node, ``quote`` the abstract's
        sentence showing it (None when the model's wasn't in the abstract),
        ``tradeoff`` None when no
        source states one. Empty lists (and no call) when no citer has an
        abstract.

    Raises:
        s2.S2Error: When the abstracts can't be fetched.
        Exception: Model failures propagate from the reviewer.
    """
    raisers: list[list[tuple[dict, str]]] = []
    for theme in themes:
        firsts: dict[str, tuple[dict, str]] = {}
        for quote in theme["quotes"]:
            firsts.setdefault(quote["paper"]["id"], (quote["paper"], quote["text"]))
        raisers.append(list(firsts.values())[: reviewer_config.ADDRESS_CITERS])
    wanted = list(dict.fromkeys(node["id"] for entries in raisers for node, _text in entries))
    abstracts = {
        paper_id: (node.get("abstract") or "").strip()
        for paper_id, node in s2.get_papers(wanted, fields=_ABSTRACT_FIELDS).items()
    }
    candidates: dict[int, list[reviewer.Candidate]] = {}
    by_key: dict[str, dict] = {}
    for number, entries in enumerate(raisers, start=1):
        for node, text in entries:
            if not abstracts.get(node["id"]):
                continue
            key = f"P{len(by_key) + 1}"
            by_key[key] = node
            candidates.setdefault(number, []).append(reviewer.Candidate(
                id=key, title=str(node.get("title") or "(untitled)"),
                year=node.get("year"), abstract=abstracts[node["id"]], sentence=text,
            ))
    criticisms = [
        reviewer.Criticism(number=number, name=theme["name"], summary=theme["summary"])
        for number, theme in enumerate(themes, start=1)
    ]
    ways: list[list[dict]] = [[] for _theme in themes]
    for way in reviewer.address(_byline(paper), criticisms, candidates):
        ways[way.criticism - 1].append({
            "approach": way.approach, "how": way.how, "tradeoff": way.tradeoff,
            "quote": way.quote,
            "paper": by_key[way.paper],
        })
    return ways


def build(paper: dict) -> dict[str, Any]:
    """The Criticisms card for one paper, uncached.

    Args:
        paper: The paper's graph node.

    Returns:
        ``{source, citers, sentences, critiques, themes}``. ``source`` is
        ``"corpus"``, ``"live"`` or None (the paper couldn't be found); each
        theme is ``{name, summary, papers, quotes: [{text, paper}], ways:
        [{approach, how, tradeoff, quote, paper}]}``, its quotes ordered by the
        citing paper's citation count, ``papers`` the number of distinct
        papers raising it, and ``ways`` how some of them addressed it (none
        when none did). No themes is an answer, not
        a failure: the counts say how much was read.

    Raises:
        s2.S2Error: When the live fetch fails.
        Exception: Model failures propagate from the reviewer.
    """
    found = _citers(paper)
    if found is None:
        return {"source": None, "citers": 0, "sentences": 0, "critiques": 0, "themes": []}
    source, citers = found
    sentences: list[reviewer.Sentence] = []
    owners: dict[str, dict] = {}
    for entry in citers:
        for text in entry["sentences"]:
            sentence_id = f"s{len(sentences)}"
            sentences.append(
                reviewer.Sentence(id=sentence_id, text=text, year=entry["node"].get("year"))
            )
            owners[sentence_id] = entry["node"]
    texts = {sentence.id: sentence.text for sentence in sentences}
    result = reviewer.review(_byline(paper), sentences)
    themes: list[dict[str, Any]] = []
    for theme in result.themes:
        ranked = sorted(
            theme.sentence_ids,
            key=lambda sid: owners[sid].get("citation_count") or 0,
            reverse=True,
        )
        quotes: list[dict[str, Any]] = [
            {"text": texts[sid], "paper": _citer_card(owners[sid])} for sid in ranked
        ]
        themes.append({
            "name": theme.name,
            "summary": theme.summary,
            "papers": len({quote["paper"]["id"] for quote in quotes}),
            "quotes": quotes,
        })
    for shown, ways in zip(themes, _ways(paper, themes) if themes else [], strict=True):
        shown["ways"] = ways
    return {
        "source": source,
        "citers": len(citers),
        "sentences": result.judged,
        "critiques": result.critiques,
        "themes": themes,
    }


def cache_key(paper: dict) -> str | None:
    """The card's cache key, or None when the paper has no S2 id to key it by.

    Args:
        paper: The paper's graph node.

    Returns:
        ``reviews:<version>:<S2 ref>``.
    """
    ref = s2_ref(paper)
    return f"reviews:{_CACHE_VERSION}:{ref}" if ref else None


def _stale_live(paper: dict, key: str) -> bool:
    """Whether a cached live card should be gathered again.

    Args:
        paper: The paper's graph node.
        key: Its cache key.

    Returns:
        True when the card is older than :data:`LIVE_CACHE_SECONDS`, or the
        corpus can now answer for the paper (one ~1s query).
    """
    if cache.get(key, max_age=LIVE_CACHE_SECONDS) is None:
        return True
    ref = s2_ref(paper)
    return ref is not None and corpus_source.citing_sentences(paper, ref, limit=1) is not None


def peer_reviews(paper: dict, *, fresh: bool = False) -> dict[str, Any]:
    """The Criticisms card for one paper, from the cache when it's there.

    Args:
        paper: The paper's graph node.
        fresh: Skip the cached card and replace it.

    Returns:
        The card (see :func:`build`).

    Raises:
        s2.S2Error: When the live fetch fails.
        Exception: Model failures propagate from the reviewer.
    """
    key = cache_key(paper)
    if key is not None and not fresh:
        cached = cache.get(key, max_age=CACHE_SECONDS)
        if isinstance(cached, dict) and (
            cached.get("source") != "live" or not _stale_live(paper, key)
        ):
            return cached
    card = build(paper)
    if key is not None:
        cache.set(key, card)
    return card


def cached(paper: dict) -> dict[str, Any] | None:
    """A paper's card if one has been gathered, never gathering it.

    The Reader's criticism notes (v8.54.0) show only once the card exists
    (Patrick): opening the Reader must not start a half-minute gather.

    Args:
        paper: The paper's graph node.

    Returns:
        The cached card, as :func:`peer_reviews` would return it (a live one
        only while :data:`LIVE_CACHE_SECONDS` old); None when there's none.
    """
    key = cache_key(paper)
    if key is None:
        return None
    card = cache.get(key, max_age=CACHE_SECONDS)
    if not isinstance(card, dict):
        return None
    if card.get("source") == "live" and cache.get(key, max_age=LIVE_CACHE_SECONDS) is None:
        return None
    return card


def notes(
    paper: dict,
    document: str,
    source: Literal["text", "pdf"],
    provider: Literal["s2", "openalex"],
) -> dict[str, Any]:
    """The Reader's criticism notes: the cached card, pinned to the paper.

    Nothing is gathered here: no card, no notes. The pins are asked of the
    reviewer once per card and source (``reviewer.place``) and cached as
    long as the card is, keyed by its criticisms, so a card gathered again
    is pinned again and the same card never is.

    Args:
        paper: The paper's graph node (the card's key).
        document: What the Reader reads: the arXiv id, or for the PDF a
            provider id too.
        source: The text's sections, or the PDF's contents entries.
        provider: Who to ask for a non-arXiv paper's open-access PDF.

    Returns:
        ``{card, pins}``: the card (None when there is none) and its pins,
        ``[{criticism, section, quote}]``, ``criticism`` the card's number
        for it (from 1, in its order), ``section`` a document section id or
        ``pdf:<n>``.

    Raises:
        Exception: Model failures propagate from the reviewer.
    """
    card = cached(paper)
    themes = (card or {}).get("themes") or []
    if card is None or not themes:
        return {"card": card, "pins": []}
    criticisms = [
        reviewer.Criticism(number=index + 1, name=theme["name"], summary=theme["summary"])
        for index, theme in enumerate(themes)
    ]
    key = "reviews:pins:v1:" + _digest([
        cache_key(paper),
        document,
        source,
        provider if source == "pdf" else "",
        [criticism.name for criticism in criticisms],
    ])
    hit = cache.get(key, max_age=CACHE_SECONDS)
    if isinstance(hit, list):
        return {"card": card, "pins": hit}
    try:
        sections = reader_sections.paper_sections(document, source, provider)
    except Exception:  # the render or the PDF unreachable: nothing to pin to, this time
        log.warning("criticism notes: reading %s's %s failed", document, source, exc_info=True)
        return {"card": card, "pins": []}
    pins = [pin.model_dump() for pin in reviewer.place(criticisms, sections)]
    if sections:
        cache.set(key, pins)
    return {"card": card, "pins": pins}


def _digest(parts: list[Any]) -> str:
    """A short, stable digest of a cache key's parts.

    Args:
        parts: JSON-serialisable parts.

    Returns:
        16 hex characters.
    """
    return hashlib.sha256(json.dumps(parts, sort_keys=True).encode()).hexdigest()[:16]


def _years(theme: dict) -> str:
    """The years a criticism was raised in, as the card shows them.

    Args:
        theme: One of the card's criticisms.

    Returns:
        "2020–2023", "2021", or "" when no paper raising it has a year.
    """
    years = [quote["paper"].get("year") for quote in theme.get("quotes", [])]
    known = sorted(year for year in years if isinstance(year, int))
    if not known:
        return ""
    return str(known[0]) if known[0] == known[-1] else f"{known[0]}–{known[-1]}"


def _brief_input(theme: dict) -> briefer.CriticismBrief:
    """One of the card's criticisms, as the briefer reads it.

    Args:
        theme: The criticism.

    Returns:
        Its name, summary, paper count, years and ways.
    """
    return briefer.CriticismBrief(
        name=theme["name"],
        summary=theme.get("summary") or "",
        papers=theme.get("papers") or len(theme.get("quotes", [])),
        years=_years(theme),
        ways=[
            briefer.CriticismWay(
                approach=way["approach"], how=way.get("how") or "", tradeoff=way.get("tradeoff")
            )
            for way in theme.get("ways", [])
        ],
    )


def briefing_events(
    paper: dict, *, fresh: bool = False, peek: bool = False
) -> Iterator[tuple[str, Any]]:
    """The Criticisms card's briefing, streamed: the state of the critique.

    Written only from a card already gathered (:func:`cached`); kept as long
    as the card, keyed by a digest of its criticisms, so a regathered card
    gets its own.

    Args:
        paper: The thread's paper.
        fresh: Write it anew instead of using the kept one.
        peek: Only the kept one: nothing when there's none, never a write.

    Yields:
        ``("summary", text)`` as it's written, then ``("done", briefing)``
        once: ``{summary, cited, read}``. Nothing at all when the paper has
        no card yet, or when peeking finds none kept.

    Raises:
        Exception: Model failures propagate.
    """
    card = cached(paper)
    key = cache_key(paper)
    if card is None or key is None:
        return
    themes = card.get("themes") or []
    brief_key = f"{key}:brief:{_digest([[theme['name'], len(theme.get('ways', []))] for theme in themes])}"
    if not fresh:
        kept = cache.get(brief_key, max_age=CACHE_SECONDS)
        if isinstance(kept, dict):
            yield "done", kept
            return
    if peek:
        return
    criticisms = [_brief_input(theme) for theme in themes]
    for item in briefer.stream_criticisms(paper.get("title") or "", criticisms):
        if isinstance(item, str):
            yield "summary", item
            continue
        answer = item.model_dump()
        if criticisms:
            cache.set(brief_key, answer)
        yield "done", answer
