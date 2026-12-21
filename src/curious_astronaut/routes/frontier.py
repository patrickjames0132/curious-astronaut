"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Frontier card's routes (v9.90.0): the papers that cited a paper within a
date window, from the thread's provider, and the summaries of one page of
them. Thin over ``services/frontier``, which fetches, filters and caches.

Plain JSON requests: there's no model in them, and a cached card answers at
once. A cold Semantic Scholar pool for a busy paper takes ~10-45s (up to nine
pages of citers, longer keyless), which the card's loading line covers.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging

from flask import Blueprint, jsonify, request
from flask.typing import ResponseReturnValue

from ..integrations import openalex
from ..integrations import semantic_scholar as s2
from ..services import frontier
from ..services import graph as graph_service

log = logging.getLogger(__name__)

bp = Blueprint("frontier", __name__)

#: The node fields the service reads; anything else in the body is ignored.
_PAPER_FIELDS = ("id", "arxiv_id", "title", "url")


@bp.post("/api/frontier")
def api_frontier() -> ResponseReturnValue:
    """The Frontier card's "What's new" for one paper and window: every row.

    Body:
        ``{paper: {id, arxiv_id?, title?, url?}, provider?, since, until,
        fresh?, related_from?}``. ``provider`` is the thread's
        (anything else falls back to the configured default); ``since`` and
        ``until`` are ISO dates, both inclusive; ``related_from`` is how many
        of the window's newest citers S2 is asked for related papers (the
        reader's setting, kept in the browser; default
        ``frontier.RELATED_FROM``, 0 for none).

    Returns:
        The card (``services.frontier.latest``). HTTP 400 for a body with no
        paper id or a bad window, 502 when the provider fails.
    """
    payload = request.get_json(silent=True) or {}
    raw = payload.get("paper")
    if not isinstance(raw, dict) or not raw.get("id"):
        return jsonify({"error": "paper.id is required"}), 400
    try:
        since, until = frontier.parse_window(payload.get("since"), payload.get("until"))
    except ValueError:
        return jsonify({"error": "since and until must be dates, since first"}), 400
    paper = {field: raw.get(field) for field in _PAPER_FIELDS}
    raw_from = payload.get("related_from")
    related_from = (raw_from if isinstance(raw_from, int) and not isinstance(raw_from, bool)
                    else frontier.RELATED_FROM)
    provider = graph_service.resolve_provider(payload.get("provider"))
    try:
        card = frontier.latest(paper, provider, since, until, fresh=payload.get("fresh") is True,
                               related_from=related_from)
    except s2.S2Error:
        log.warning("frontier: S2 failed for %s", paper["id"], exc_info=True)
        return jsonify({"error": "Semantic Scholar didn't answer — try again in a moment."}), 502
    except openalex.OpenAlexError:
        log.warning("frontier: OpenAlex failed for %s", paper["id"], exc_info=True)
        return jsonify({"error": "OpenAlex didn't answer — try again in a moment."}), 502
    return jsonify(card)


@bp.post("/api/frontier/details")
def api_frontier_details() -> ResponseReturnValue:
    """The summaries of the rows on one page of a Frontier card.

    Body:
        ``{provider: "s2" | "openalex", ids: [detail_id, …], write?}``. ``provider``
        is the card's ``source`` (the rows' ids are its own), not resolved
        from settings; ``ids`` are the rows' ``detail_id`` values, at most
        ``frontier.DETAILS_MAX``. ``write`` (default true) has the summarizer
        write the TL;DRs the provider lacks; the card sends false to read a
        page at once, then true for the rows still missing one.

    Returns:
        ``{details: {detail_id: {tldr, abstract, written}}}``. HTTP 400 for an unknown
        provider or no ids, 502 when the provider fails.
    """
    payload = request.get_json(silent=True) or {}
    provider = payload.get("provider")
    ids = payload.get("ids")
    if provider not in ("s2", "openalex"):
        return jsonify({"error": "provider must be s2 or openalex"}), 400
    if not isinstance(ids, list) or not ids:
        return jsonify({"error": "ids is required"}), 400
    detail_ids = [str(detail_id) for detail_id in ids if isinstance(detail_id, str) and detail_id]
    try:
        found = frontier.details(provider, detail_ids, write=payload.get("write") is not False)
    except s2.S2Error:
        log.warning("frontier: S2 summaries failed", exc_info=True)
        return jsonify({"error": "Semantic Scholar didn't answer — try again in a moment."}), 502
    except openalex.OpenAlexError:
        log.warning("frontier: OpenAlex summaries failed", exc_info=True)
        return jsonify({"error": "OpenAlex didn't answer — try again in a moment."}), 502
    return jsonify({"details": found})
