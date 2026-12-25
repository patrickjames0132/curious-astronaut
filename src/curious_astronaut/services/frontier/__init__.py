"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Frontier card's "What's new" (stage 1, v9.90.0): the papers that cited
this one within a date window the reader picks, from the thread's provider.
The list needs no model, so it works keyless; a model only writes the
TL;DRs a provider lacks (see :func:`details`).

The card is a table the reader sorts, searches and pages in the browser
(Patrick, 2026-12-20: v0's digest table, in today's style), so this module
answers in two tiers:

* :func:`latest` lists **the whole window** at once, as light rows (date,
  title, authors, venue, citation count, links), newest first, up to
  :data:`LISTED` of them. Sorting by citations or searching by venue needs
  every row in hand, not the first page of one order.
* :func:`details` fetches the **summaries** (S2's TL;DR, the abstract) for
  the rows on one page, when that page is shown. They're the heavy part, and
  most rows are never looked at. A row with an abstract but no TL;DR (every
  OpenAlex row, and the S2 rows S2 never summarized) gets one written by the
  summarizer agent (Patrick, 2026-12-21: "the agent should always summarize
  whatever page is shown"), cached for good under the same key the Citation
  Graph's detail panel uses, so a paper costs one model call ever. Keyless,
  those rows simply have no TL;DR.

The two providers answer the list differently:

* **S2** has no date filter on a paper's citations, and its order is only
  roughly newest-first, so the window can't be read off the first pages.
  This module takes the whole reachable pool (``s2.reachable_citers``, up to
  ~9k citers), caches it for a day per paper so changing the window costs
  nothing, filters it by date and sorts it here, then fills in the rows'
  authors and venues through ``POST /paper/batch`` (the citations endpoint's
  light fields carry neither, and refuse ``tldr``). When the pool hit S2's
  offset ceiling, the count is a lower bound (``capped``).
* **OpenAlex** filters and sorts server-side (``openalex.citers_between``),
  cursor-paged, with an exact total. Its citation links lag for arXiv-only
  papers; the card says so, it isn't corrected here (Patrick, 2026-12-19:
  ship as is, say so).

**Related papers** (stage 2, Patrick, 2026-12-21): on S2, the card also asks
S2's recommendations (SPECTER2 similarity) for each of the window's newest
``related_from`` citers, and keeps the recommended papers that fall in the
same window but don't cite the seed. They widen the field to new work in the
same vertical that a citation list can't see: a paper that grew out of the
same ideas without citing this one. Each row says which kind it is
(``relation``: ``citer`` or ``related``); a related row also says how many
of those citers recommended it (``recommended_by``), the closer to the
vertical the more of them agree. S2's ``recent`` pool is asked first, since
it carries the newest papers (checked live 2026-12-21: half of a fresh
paper's 100 recommendations were from the last six months, against a
quarter from ``all-cs``), then ``all-cs`` when ``recent`` has none. One
citer's recommendations are cached for a day; one that fails is skipped,
never the card. OpenAlex has no related rows yet.

**Cached** for :data:`CACHE_SECONDS`: the list per paper and window (a
preset window moves with the date, so its key changes daily anyway), the
summaries per paper.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import datetime
import logging
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Iterator, Literal

from ...agents import factory
from ...agents.orchestrators import briefer, summarizer
from ...agents.orchestrators.summarizer.config import AGENT_ID as SUMMARIZER_ID
from ...integrations import openalex
from ...integrations import semantic_scholar as s2
from ...storage import cache
from ..reviews import s2_ref

log = logging.getLogger(__name__)

Provider = Literal["s2", "openalex"]

#: The most papers a card lists, newest first. The rest are counted, not
#: listed: two S2 batches fill them in, five OpenAlex pages hold them.
LISTED = 1000

#: The most papers one :func:`details` call fills in: a page of the table.
DETAILS_MAX = 100

#: How long a card, an S2 citer pool and a summary are cached: a day, like a graph.
CACHE_SECONDS = 24 * 3600

#: How many TL;DRs are written at once for one page: a page of 20 in two rounds.
SUMMARY_WORKERS = 10

#: How many of the window's newest citers the related papers come from, by
#: default: a page of the table. Each is one S2 recommendations call.
RELATED_FROM = 20

#: The most citers a card asks recommendations for, whatever the reader sets.
RELATED_FROM_MAX = 100

#: How many recommendations one citer is asked for.
_RECS_PER_CITER = 100

#: How many citers' recommendations are fetched at once (S2's client paces them).
_RECS_WORKERS = 4

#: Bump when the payload's shape changes (v2: whole-window light rows; v3: related rows).
_CACHE_VERSION = "v3"

#: What S2 is asked for to fill in a row: the light citer fields plus the
#: authors, venue and open-access PDF.
_S2_ROW_FIELDS = (
    "paperId,externalIds,title,year,publicationDate,citationCount,publicationTypes,"
    "authors.name,venue,publicationVenue,openAccessPdf"
)

#: What S2 is asked for to fill in a row's summaries.
_S2_DETAIL_FIELDS = "paperId,externalIds,title,abstract,tldr"


def parse_window(since: object, until: object) -> tuple[str, str]:
    """Validate a window's two ISO dates.

    Args:
        since: The first day, as the request gave it.
        until: The last day, as the request gave it.

    Returns:
        ``(since, until)`` as ``YYYY-MM-DD``.

    Raises:
        ValueError: When either isn't a date, or ``since`` is after ``until``.
    """
    first = datetime.date.fromisoformat(str(since))
    last = datetime.date.fromisoformat(str(until))
    if first > last:
        raise ValueError("since is after until")
    return first.isoformat(), last.isoformat()


def _date_key(node: dict) -> str:
    """A citer's publication date as a sortable ``YYYY-MM-DD``.

    A month-only date sorts at the month's first day, a year-only one at
    January 1st, as the Citation Graph's timeline places them.

    Args:
        node: The citer's node.

    Returns:
        The key; ``""`` when the paper has neither a date nor a year.
    """
    pub_date = node.get("pub_date")
    if isinstance(pub_date, str) and pub_date:
        return (pub_date + "-01-01")[:10] if len(pub_date) < 10 else pub_date[:10]
    year = node.get("year")
    return f"{year:04d}-01-01" if isinstance(year, int) else ""


def in_window(node: dict, since: str, until: str) -> bool:
    """Whether a citer was published within a window.

    A dated paper is in when its date is. A paper with only a year is in only
    when that whole year lies inside the window, the conservative read: S2's
    undated recent papers would otherwise all land on January 1st, inside or
    outside a short window by accident.

    Args:
        node: The citer's node.
        since: The window's first day.
        until: Its last day.

    Returns:
        Whether to list it.
    """
    pub_date = node.get("pub_date")
    if isinstance(pub_date, str) and len(pub_date) >= 7:
        return since <= _date_key(node) <= until
    year = node.get("year")
    return isinstance(year, int) and since <= f"{year:04d}-01-01" and f"{year:04d}-12-31" <= until


def _newest_first(nodes: list[dict]) -> list[dict]:
    """Citers newest first.

    Args:
        nodes: The citers.

    Returns:
        A new, sorted list.
    """
    return sorted(nodes, key=_date_key, reverse=True)


def _row(node: dict, detail_id: str | None) -> dict[str, Any]:
    """What a Frontier row shows of a citer, and opens it by.

    Args:
        node: The citer's node.
        detail_id: The id :func:`details` fills its summaries in by: the S2
            id, or the bare OpenAlex ``W…`` id; None when there's none.

    Returns:
        The row.
    """
    fields = ("id", "arxiv_id", "title", "authors", "year", "pub_date", "venue",
              "citation_count", "url", "oa_pdf", "is_survey")
    row = {field: node.get(field) for field in fields}
    row["detail_id"] = detail_id
    row["relation"] = "citer"
    return row


def _empty(since: str, until: str) -> dict[str, Any]:
    """The card for a paper its provider can't find.

    Args:
        since: The window's first day.
        until: Its last day.

    Returns:
        A card with no source and no papers.
    """
    return {"source": None, "since": since, "until": until,
            "total": 0, "capped": False, "related_total": 0, "papers": []}


def _s2_pool(ref: str, fresh: bool) -> tuple[list[dict], bool] | None:
    """A paper's whole reachable S2 citer pool, cached for a day.

    Args:
        ref: The paper's S2 id.
        fresh: Skip the cached pool and replace it.

    Returns:
        ``(nodes, complete)``; None when S2 doesn't know the paper.

    Raises:
        s2.S2Error: When S2 fails other than with a 404.
    """
    key = f"frontier:v1:s2pool:{ref}"
    cached = None if fresh else cache.get(key, max_age=CACHE_SECONDS)
    if isinstance(cached, dict):
        return cached["nodes"], cached["complete"]
    try:
        pool, complete = s2.reachable_citers(ref)
    except s2.S2Error as error:
        if error.status == 404:
            return None
        raise
    nodes = [entry["node"] for entry in pool]
    cache.set(key, {"nodes": nodes, "complete": complete})
    return nodes, complete


def _citer_recs(citer_id: str, fresh: bool) -> list[dict]:
    """One citer's S2 recommendations, newest pool first, cached for a day.

    Args:
        citer_id: The citer's S2 id.
        fresh: Skip the cached list and replace it.

    Returns:
        The recommended papers' nodes; empty when S2 fails for this citer.
    """
    key = f"frontier:v1:recs:{citer_id}"
    cached = None if fresh else cache.get(key, max_age=CACHE_SECONDS)
    if isinstance(cached, list):
        return cached
    try:
        entries = s2.recommendations(citer_id, _RECS_PER_CITER, "recent")
        if not entries:
            entries = s2.recommendations(citer_id, _RECS_PER_CITER, "all-cs")
    except s2.S2Error:
        # One citer's recommendations are a nicety; the card goes on without them.
        log.warning("frontier: recommendations for %s failed", citer_id, exc_info=True)
        return []
    found = [entry["node"] for entry in entries]
    cache.set(key, found)
    return found


def _related(
    citers: list[dict], pool: list[dict], seed: set[str], since: str, until: str, fresh: bool
) -> list[dict]:
    """The papers S2 recommends for the citers that fall in the window but
    don't cite the seed, most recommended first.

    Args:
        citers: The citers to ask for: the window's newest few.
        pool: Every citer of the seed, so none of them comes back as related.
        seed: The seed's ids (the thread's, S2's and its bare arXiv id), so it
            doesn't come back either.
        since: The window's first day.
        until: Its last day.
        fresh: Refetch the recommendations.

    Returns:
        The related papers' nodes, each with ``recommended_by``: how many of
        ``citers`` recommended it.
    """
    if not citers:
        return []
    citing = {node["id"] for node in pool} | seed
    with ThreadPoolExecutor(max_workers=_RECS_WORKERS) as executor:
        lists = list(executor.map(lambda citer: _citer_recs(citer["id"], fresh), citers))
    found: dict[str, dict] = {}
    for recommended in lists:
        for node in {entry["id"]: entry for entry in recommended if entry.get("id")}.values():
            if (node["id"] in citing or node.get("arxiv_id") in seed
                    or not in_window(node, since, until)):
                continue
            kept = found.setdefault(node["id"], {**node, "recommended_by": 0})
            kept["recommended_by"] += 1
    return sorted(found.values(), key=lambda node: -node["recommended_by"])


def _filled(ref: str, ids: list[str], fresh: bool) -> dict[str, dict]:
    """The authors, venues and PDFs of a card's rows, from one day's cache per
    seed, asking S2 only for the rows not filled in yet.

    Windows overlap (the past week sits inside the past three months), so
    the rows one window filled in are reused by the next (Patrick,
    2026-12-21: why rerun what's already here?).

    Args:
        ref: The seed's S2 id, which the cache is kept under.
        ids: The rows' S2 ids.
        fresh: Drop what's cached and fill every row anew.

    Returns:
        ``{id: S2's fields}``; a row S2 couldn't fill in maps to nothing, or
        is missing when S2 failed, and keeps its light fields.
    """
    key = f"frontier:v1:fill:{ref}"
    cached = None if fresh else cache.get(key, max_age=CACHE_SECONDS)
    known: dict[str, dict] = cached if isinstance(cached, dict) else {}
    missing = [paper_id for paper_id in ids if paper_id not in known]
    if missing:
        try:
            answered = s2.get_papers(missing, fields=_S2_ROW_FIELDS)
            # A row S2 didn't answer for is remembered as asked, with nothing
            # to add, so the next window doesn't ask again.
            known = {**known, **{paper_id: {} for paper_id in missing}, **answered}
        except s2.S2Error:
            # The rows still have titles, dates and counts; only authors and venues go.
            log.warning("frontier: filling in %d papers near %s failed",
                        len(missing), ref, exc_info=True)
            return known
        cache.set(key, known)
    return known


def _from_s2(
    paper: dict, since: str, until: str, fresh: bool, related_from: int
) -> dict[str, Any]:
    """The card from Semantic Scholar.

    Args:
        paper: The thread's paper.
        since: The window's first day.
        until: Its last day.
        fresh: Refetch the citer pool and the recommendations.
        related_from: How many of the window's newest citers to ask for
            related papers; 0 for none.

    Returns:
        The card.

    Raises:
        s2.S2Error: When S2 fails.
    """
    ref = s2_ref(paper)
    found = _s2_pool(ref, fresh) if ref else None
    if found is None:
        return _empty(since, until)
    pool, complete = found
    matching = _newest_first([node for node in pool if in_window(node, since, until)])
    listed = matching[:LISTED]
    seed = {str(ref), str(paper["id"])} | ({str(paper["arxiv_id"])} if paper.get("arxiv_id") else set())
    related = _related(matching[:related_from], pool, seed, since, until, fresh)[:LISTED]
    filled = _filled(str(ref), [node["id"] for node in listed + related], fresh)

    def fill(node: dict) -> dict:
        extra = {field: value for field, value in filled.get(node["id"], {}).items()
                 if value is not None}
        return {**node, **extra}

    rows = [_row(fill(node), node["id"]) for node in listed]
    for node in related:
        row = _row(fill(node), node["id"])
        row["relation"] = "related"
        row["recommended_by"] = node["recommended_by"]
        rows.append(row)
    return {"source": "s2", "since": since, "until": until, "total": len(matching),
            "capped": not complete, "related_total": len(related),
            "papers": _newest_first(rows)}


def _from_openalex(paper: dict, since: str, until: str) -> dict[str, Any]:
    """The card from OpenAlex.

    Args:
        paper: The thread's paper.
        since: The window's first day.
        until: Its last day.

    Returns:
        The card.

    Raises:
        openalex.OpenAlexError: When OpenAlex fails.
    """
    ref = paper.get("arxiv_id") or paper.get("id")
    work = openalex.resolve_seed_work(str(ref)) if ref else None
    work_id = openalex.bare_work_id(work) if work else None
    if not work_id:
        return _empty(since, until)
    entries, total = openalex.citers_between(work_id, since, until, limit=LISTED)
    rows = [_row(entry["node"], entry.get("work_id")) for entry in entries]
    return {"source": "openalex", "since": since, "until": until,
            "total": total, "capped": False, "related_total": 0, "papers": rows}


def _latest_key(paper: dict, provider: Provider, since: str, until: str, related_from: int) -> str:
    """The cache key of a window's card.

    Args:
        paper: The thread's paper.
        provider: The thread's provider.
        since: The window's first day.
        until: Its last day.
        related_from: As for :func:`latest`, already clamped.

    Returns:
        The key.
    """
    return f"frontier:{_CACHE_VERSION}:latest:{provider}:{paper['id']}:{since}:{until}:{related_from}"


def cached_latest(
    paper: dict, provider: Provider, since: str, until: str, *, related_from: int = RELATED_FROM
) -> dict[str, Any] | None:
    """A window's card if one is cached, never fetching one: for what can
    do without the papers, so it doesn't wait on them (In the news, v10.20.0).

    Args:
        paper: The thread's paper.
        provider: The thread's provider.
        since: The window's first day.
        until: Its last day.
        related_from: As for :func:`latest`.

    Returns:
        The cached card, or None.
    """
    related_from = max(0, min(RELATED_FROM_MAX, related_from))
    cached = cache.get(_latest_key(paper, provider, since, until, related_from), max_age=CACHE_SECONDS)
    return cached if isinstance(cached, dict) else None


def latest(
    paper: dict,
    provider: Provider,
    since: str,
    until: str,
    *,
    fresh: bool = False,
    related_from: int = RELATED_FROM,
) -> dict[str, Any]:
    """The Frontier card's papers: who cited this paper within the window,
    and (on S2) the papers its newest citers are related to.

    Args:
        paper: The thread's paper: ``{id, arxiv_id?, title?, url?, …}``.
        provider: The thread's provider.
        since: The window's first day, ``YYYY-MM-DD``.
        until: Its last day, ``YYYY-MM-DD``.
        fresh: Skip the caches and replace them.
        related_from: How many of the window's newest citers to ask S2 for
            related papers, clamped to 0..:data:`RELATED_FROM_MAX`; 0 for none.

    Returns:
        ``{source, since, until, total, capped, related_total, papers}``.
        ``source`` is the provider that answered, or None when it couldn't
        find the paper; ``total`` counts every citer in the window (a lower
        bound when ``capped``), ``related_total`` the related papers;
        ``papers`` lists the newest :data:`LISTED` citers and related papers,
        newest first, each ``{id, detail_id, arxiv_id, title, authors, year,
        pub_date, venue, citation_count, url, oa_pdf, is_survey, relation}``,
        a related one also ``recommended_by``. Their summaries come from
        :func:`details`.

    Raises:
        s2.S2Error: When Semantic Scholar fails.
        openalex.OpenAlexError: When OpenAlex fails.
    """
    related_from = max(0, min(RELATED_FROM_MAX, related_from))
    key = _latest_key(paper, provider, since, until, related_from)
    if not fresh:
        cached = cache.get(key, max_age=CACHE_SECONDS)
        if isinstance(cached, dict):
            return cached
    if provider == "openalex":
        card = _from_openalex(paper, since, until)
    else:
        card = _from_s2(paper, since, until, fresh, related_from)
    if card["source"] is not None:
        cache.set(key, card)
    return card


def details(
    provider: Provider, detail_ids: list[str], *, write: bool = True
) -> dict[str, dict[str, Any]]:
    """The summaries of one page of rows: a TL;DR and the abstract.

    The TL;DR is S2's own when it has one, else one the summarizer writes
    from the abstract (:func:`_write_tldrs`). The card asks twice (v9.90.0):
    first without ``write``, so S2's own and those written before show at
    once, then with it for the rows still missing one, so only those wait
    on the model (Patrick, 2026-12-21: the whole page saying "Summarizing…"
    read as summarizing everything).

    Args:
        provider: The provider that listed the rows (the card's ``source``).
        detail_ids: The rows' ``detail_id`` values, at most :data:`DETAILS_MAX`;
            any past that are ignored.
        write: Have the summarizer write the missing TL;DRs; off, only ones
            written before are shown.

    Returns:
        ``{detail_id: {"tldr", "abstract", "written"}}`` for every id asked:
        the TL;DR and abstract each None when there is none (a TL;DR, too,
        when no model is set up), and ``written`` whether the TL;DR is the
        summarizer's rather than the provider's. An id the provider couldn't
        find has no TL;DR nor abstract, so the page doesn't ask again.

    Raises:
        s2.S2Error: When Semantic Scholar fails.
        openalex.OpenAlexError: When OpenAlex fails.
    """
    asked = list(dict.fromkeys(detail_id for detail_id in detail_ids[:DETAILS_MAX] if detail_id))
    found: dict[str, dict[str, str | None]] = {}
    missing: list[str] = []
    for detail_id in asked:
        cached = cache.get(f"frontier:{_CACHE_VERSION}:detail:{provider}:{detail_id}",
                           max_age=CACHE_SECONDS)
        if isinstance(cached, dict):
            found[detail_id] = cached
        else:
            missing.append(detail_id)
    if missing:
        if provider == "openalex":
            abstracts = openalex.abstracts(missing)
            fetched = {work_id: {"tldr": None, "abstract": abstracts.get(work_id)}
                       for work_id in missing}
        else:
            nodes = s2.get_papers(missing, fields=_S2_DETAIL_FIELDS)
            fetched = {paper_id: {"tldr": nodes.get(paper_id, {}).get("tldr"),
                                  "abstract": nodes.get(paper_id, {}).get("abstract")}
                       for paper_id in missing}
        for detail_id, summary in fetched.items():
            cache.set(f"frontier:{_CACHE_VERSION}:detail:{provider}:{detail_id}", summary)
        found.update(fetched)
    summaries: dict[str, dict[str, Any]] = {
        detail_id: {**found[detail_id], "written": False} for detail_id in asked}
    _write_tldrs(summaries, write=write)
    return summaries


def _briefed(card: dict[str, Any]) -> list[dict[str, Any]]:
    """The rows a briefing reads (:func:`pick_rows`, ``briefer.MAX_PAPERS``).

    Args:
        card: The window's card.

    Returns:
        The rows.
    """
    return pick_rows(card["papers"], briefer.MAX_PAPERS)


def pick_rows(rows: list[dict[str, Any]], room: int) -> list[dict[str, Any]]:
    """The rows a model reads, when it can't read them all: all of them when
    there are few, else the most cited citers and the related papers most
    citers recommended. Shared by the briefing and the open questions.

    Args:
        rows: The rows to pick from.
        room: The most to pick.

    Returns:
        At most ``room`` rows: related papers take up to a quarter of the
        room (the most recommended first), the citers the rest (the most
        cited first), and either kind fills what the other leaves.
    """
    if len(rows) <= room:
        return list(rows)
    citers = sorted((row for row in rows if row.get("relation") != "related"),
                    key=lambda row: -(row.get("citation_count") or 0))
    related = sorted((row for row in rows if row.get("relation") == "related"),
                     key=lambda row: -(row.get("recommended_by") or 0))
    related_room = min(len(related), max(room // 4, room - len(citers)))
    return citers[: room - related_room] + related[:related_room]


def _brief_inputs(
    paper: dict, provider: Provider, since: str, until: str, related_from: int
) -> tuple[dict[str, Any], briefer.Target, list[briefer.BriefPaper]]:
    """What a briefing reads: the window's card, and the rows it picks with
    their summaries.

    Args:
        paper: The thread's paper.
        provider: The thread's provider.
        since: The window's first day.
        until: Its last day.
        related_from: As for :func:`latest`.

    Returns:
        ``(card, target, papers)``.

    Raises:
        s2.S2Error: When Semantic Scholar fails.
        openalex.OpenAlexError: When OpenAlex fails.
    """
    card = latest(paper, provider, since, until, related_from=related_from)
    rows = _briefed(card)
    found = (details(card["source"], [row["detail_id"] for row in rows if row.get("detail_id")],
                     write=False)
             if card["source"] and rows else {})
    papers = [
        briefer.BriefPaper(
            id=row["id"], title=row.get("title") or "Untitled",
            relation=row.get("relation") or "citer", venue=row.get("venue"),
            citation_count=row.get("citation_count"), pub_date=row.get("pub_date"),
            tldr=found.get(row.get("detail_id") or "", {}).get("tldr"),
            abstract=found.get(row.get("detail_id") or "", {}).get("abstract"),
        )
        for row in rows
    ]
    target = briefer.Target(title=paper.get("title") or "this paper", since=since, until=until)
    return card, target, papers


def briefing_events(
    paper: dict,
    provider: Provider,
    since: str,
    until: str,
    *,
    fresh: bool = False,
    peek: bool = False,
    related_from: int = RELATED_FROM,
) -> Iterator[tuple[str, Any]]:
    """The window's briefing (stage 3), streamed: its papers summarized in
    Nova's lecture voice and grouped into themes, every claim cited.

    Reads the window's card (cached, see :func:`latest`), picks at most
    ``briefer.MAX_PAPERS`` rows (:func:`_briefed`), fills in their summaries
    without writing any (:func:`details`, ``write=False``: S2's TL;DRs and
    the ones written before, else the abstract), and streams the briefer.
    The finished briefing is cached for a day per provider, paper, window
    and ``related_from``, like the card it reads; a cached one comes back
    whole at once.

    Args:
        paper: The thread's paper: ``{id, arxiv_id?, title?, url?}``.
        provider: The thread's provider.
        since: The window's first day.
        until: Its last day.
        fresh: Write it anew instead of using today's.
        peek: Only today's, if there is one: nothing else is read or
            written (the card asks on load, so a kept briefing survives a
            page refresh without a click).
        related_from: As for :func:`latest`.

    Yields:
        ``("summary", text)`` each time the summary so far grows, then
        ``("done", briefing)`` once: ``{summary, sources, themes, read,
        total}``, the summary citing rows as ``[n]``, ``sources`` mapping each
        ``n`` to a row's ``id``, themes as ``{label, summary, paper_ids}``,
        how many rows were read and how many the card lists.

    Raises:
        s2.S2Error: When Semantic Scholar fails.
        openalex.OpenAlexError: When OpenAlex fails.
        Exception: Model failures propagate.
    """
    related_from = max(0, min(RELATED_FROM_MAX, related_from))
    key = f"frontier:v1:brief:{provider}:{paper['id']}:{since}:{until}:{related_from}"
    if not fresh:
        cached = cache.get(key, max_age=CACHE_SECONDS)
        if isinstance(cached, dict):
            yield "done", cached
            return
    if peek:
        return
    card, target, papers = _brief_inputs(paper, provider, since, until, related_from)
    for item in briefer.stream_brief(target, papers):
        if isinstance(item, str):
            yield "summary", item
            continue
        answer = {**item.model_dump(), "total": len(card["papers"])}
        if card["source"] is not None and papers:
            cache.set(key, answer)
        yield "done", answer


def briefing(
    paper: dict,
    provider: Provider,
    since: str,
    until: str,
    *,
    fresh: bool = False,
    related_from: int = RELATED_FROM,
) -> dict[str, Any]:
    """The window's briefing, whole: :func:`briefing_events`' last.

    Args:
        paper: The thread's paper.
        provider: The thread's provider.
        since: The window's first day.
        until: Its last day.
        fresh: Write it anew instead of using today's.
        related_from: As for :func:`latest`.

    Returns:
        The finished briefing (see :func:`briefing_events`).

    Raises:
        RuntimeError: When the stream ends without one.
    """
    for kind, value in briefing_events(paper, provider, since, until, fresh=fresh,
                                       related_from=related_from):
        if kind == "done":
            return dict(value)
    raise RuntimeError("the briefing ended without an answer")


def _tldr_key(detail_id: str) -> str:
    """Where a written TL;DR is cached: the detail panel's key (routes/graph).

    Kept for good, like the detail panel's, so a paper costs one model call
    ever. Where a row's ``detail_id`` (an S2 paper id, a bare OpenAlex W id)
    is also the paper's graph node id, the two share the TL;DR.

    Args:
        detail_id: The row's ``detail_id``.

    Returns:
        The cache key.
    """
    return f"tldr:v1:{detail_id}"


def _write_tldrs(summaries: dict[str, dict[str, Any]], *, write: bool) -> None:
    """Give every summary with an abstract but no TL;DR one, in place.

    From the cache when one was written before (they never expire), else
    from the summarizer, :data:`SUMMARY_WORKERS` at a time. Without a model
    set up nothing is written; a failed write leaves that TL;DR None and
    isn't cached, so the next look tries again.

    Args:
        summaries: ``{detail_id: {"tldr", "abstract", "written"}}``, changed
            in place; ``written`` turns True with each TL;DR it gives.
        write: Write the missing ones; False reads the cache only.
    """
    wanting: list[str] = []
    for detail_id, summary in summaries.items():
        if summary["tldr"] or not summary["abstract"]:
            continue
        written = cache.get(_tldr_key(detail_id))
        if isinstance(written, str) and written:
            summary["tldr"] = written
            summary["written"] = True
        else:
            wanting.append(detail_id)
    if not write or not wanting or not factory.agent_ready(SUMMARIZER_ID):
        return

    def write_one(detail_id: str) -> str | None:
        """Write one TL;DR from its abstract; a failure leaves it unwritten."""
        try:
            return summarizer.summarize("", summaries[detail_id]["abstract"] or "")
        except Exception:
            log.warning("a frontier TL;DR failed for %s", detail_id, exc_info=True)
            return None

    with ThreadPoolExecutor(max_workers=min(SUMMARY_WORKERS, len(wanting))) as pool:
        tldrs = list(pool.map(write_one, wanting))
    for detail_id, tldr in zip(wanting, tldrs, strict=True):
        if tldr:
            summaries[detail_id]["tldr"] = tldr
            summaries[detail_id]["written"] = True
            cache.set(_tldr_key(detail_id), tldr)
