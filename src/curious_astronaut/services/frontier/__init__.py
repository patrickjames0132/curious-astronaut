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
from typing import Any, Literal

from ...agents import factory
from ...agents.orchestrators import summarizer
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

#: Bump when the payload's shape changes (v2: whole-window light rows).
_CACHE_VERSION = "v2"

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
            "total": 0, "capped": False, "papers": []}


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


def _from_s2(paper: dict, since: str, until: str, fresh: bool) -> dict[str, Any]:
    """The card from Semantic Scholar.

    Args:
        paper: The thread's paper.
        since: The window's first day.
        until: Its last day.
        fresh: Refetch the citer pool.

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
    try:
        filled = s2.get_papers([node["id"] for node in listed], fields=_S2_ROW_FIELDS)
    except s2.S2Error:
        # The rows still have titles, dates and counts; only authors and venues go.
        log.warning("frontier: filling in %d citers of %s failed", len(listed), ref, exc_info=True)
        filled = {}
    merged = []
    for node in listed:
        extra = {field: value for field, value in filled.get(node["id"], {}).items()
                 if value is not None}
        merged.append({**node, **extra})
    rows = [_row(node, node["id"]) for node in merged]
    return {"source": "s2", "since": since, "until": until,
            "total": len(matching), "capped": not complete, "papers": rows}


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
            "total": total, "capped": False, "papers": rows}


def latest(
    paper: dict, provider: Provider, since: str, until: str, *, fresh: bool = False
) -> dict[str, Any]:
    """The Frontier card's papers: who cited this paper within the window.

    Args:
        paper: The thread's paper: ``{id, arxiv_id?, title?, url?, …}``.
        provider: The thread's provider.
        since: The window's first day, ``YYYY-MM-DD``.
        until: Its last day, ``YYYY-MM-DD``.
        fresh: Skip the caches and replace them.

    Returns:
        ``{source, since, until, total, capped, papers}``. ``source`` is the
        provider that answered, or None when it couldn't find the paper;
        ``total`` counts every citer in the window (a lower bound when
        ``capped``), ``papers`` lists the newest :data:`LISTED` of them, newest
        first, each ``{id, detail_id, arxiv_id, title, authors, year,
        pub_date, venue, citation_count, url, oa_pdf, is_survey}``. Their
        summaries come from :func:`details`.

    Raises:
        s2.S2Error: When Semantic Scholar fails.
        openalex.OpenAlexError: When OpenAlex fails.
    """
    key = f"frontier:{_CACHE_VERSION}:latest:{provider}:{paper['id']}:{since}:{until}"
    if not fresh:
        cached = cache.get(key, max_age=CACHE_SECONDS)
        if isinstance(cached, dict):
            return cached
    if provider == "openalex":
        card = _from_openalex(paper, since, until)
    else:
        card = _from_s2(paper, since, until, fresh)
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
        """Write one TL;DR from its abstract."""
        return summarizer.summarize("", summaries[detail_id]["abstract"] or "")

    with ThreadPoolExecutor(max_workers=min(SUMMARY_WORKERS, len(wanting))) as pool:
        tldrs = list(pool.map(write_one, wanting))
    for detail_id, tldr in zip(wanting, tldrs, strict=True):
        if tldr:
            summaries[detail_id]["tldr"] = tldr
            summaries[detail_id]["written"] = True
            cache.set(_tldr_key(detail_id), tldr)
