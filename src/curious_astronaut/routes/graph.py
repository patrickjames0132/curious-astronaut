"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Graph & paper routes: the neighborhood graph for a seed, single-paper
detail hydration, and a paper's figures (proxied from ar5iv).

GET /api/graph?seed=&refresh=      -> neighborhood graph for a seed paper
GET /api/graph/stream?seed=&refresh= -> same, as SSE with coarse build progress
POST /api/graph/expand             -> one hop of references/citations from any paper
POST /api/graph/links              -> the citations among the papers on a graph
GET /api/paper/<arxiv_id>          -> full details for one paper (panel hydrate)
POST /api/paper/tldr               -> generate (or recall) a paper's TL;DR
GET /api/paper/<ref>/figures       -> figures + captions (ar5iv, else mined OA PDF)
GET /api/paper/<arxiv_id>/document -> the paper as a structured document (Reader card)
GET /api/paper/<arxiv_id>/cited    -> its bibliography matched to papers (Reader's citation cards)
GET /api/paper/<ref>/pdf           -> the paper's PDF, from the local cache (Reader's PDF view)
GET /api/paper/<ref>/pdf-contents  -> its table of contents: outline, else found headings
POST /api/paper/<ref>/pdf-passage -> a PDF highlight's words, from where its drag began to where it ended
POST /api/paper/<ref>/pdf-find    -> where an answer's quotes are in the PDF
GET /api/paper/<arxiv_id>/code     -> code & artifact links (Hugging Face Papers)
GET /api/paper/<arxiv_id>/categories -> the paper's own arXiv category tags
GET /api/pdf_figure/<token>/<n>    -> one mined PDF float, rendered to PNG
GET /api/paper/<ref>/pdf-figures   -> the figures in a paper's PDF, for the PDF view's ✦ (v10.15.0)
GET /api/figures/<digest>          -> a figure a lesson or answer cited, pinned (v9.56.0)
GET /api/figure_proxy?src=         -> same-origin proxy for an ar5iv image

Two failure philosophies live here, on purpose: the *load-bearing* endpoints
(graph, paper) map failures to real HTTP errors (400/404/502), while the
panel *niceties* (figures, code) degrade to ``available: false`` — a missing
figure strip must never 500 the whole detail panel.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import datetime
import logging
import queue
import threading
import urllib.parse
from pathlib import Path
from typing import Iterator

from flask import Blueprint, Response, current_app, jsonify, request, send_file
from flask.typing import ResponseReturnValue

from .. import optional
from ..agents import captions
from ..agents.failures import failure_message
from ..agents.orchestrators import summarizer
from ..integrations import arxiv, caps, huggingface, openalex, semantic_scholar
from ..services import graph as graph_service
from ..services import pdf as pdf_service
from ..services import reader as reader_service
from ..services.graph import Provider, growth, surveys
from ..services.graph.shape import BuildShape
from ..services.pdf import passages as pdf_passages
from ..services.sources import figures as sources_figures
from ..storage import cache
from ..storage import figures as pinned_figures
from .sse import sse, sse_response

bp = Blueprint("graph", __name__)

# The stream generator runs after the request/app context is gone, so it (and
# its worker thread) must use a module logger, never ``current_app`` — see
# routes/sse.py.
log = logging.getLogger(__name__)

# A graph build now talks to exactly one academic-data backend; either provider's
# client can fail. Both surface to the client as a 502.
_BUILD_ERRORS = (semantic_scholar.S2Error, openalex.OpenAlexError)

#: Bounds for the user-supplied band shape. The year floor predates any paper
#: the providers index; the band ceiling keeps a hand-typed number from spawning
#: a hundred throttled per-year queries; the per-band ceiling is OpenAlex's page
#: cap, which neither provider can exceed in one query.
_MIN_BAND_YEAR = 1800
_MAX_BANDS = 50
_MAX_PER_BAND = 200


def _requested_provider() -> Provider:
    """The academic-data backend to build from, parsed from the request.

    Reads the ``provider`` query arg (the header dropdown's choice) and validates
    it through the shared ``graph_service.resolve_provider`` — a stale/forged
    value degrades to ``config.providers.default_provider`` rather than erroring.

    Returns:
        ``"s2"`` or ``"openalex"``.
    """
    return graph_service.resolve_provider(request.args.get("provider"))


def _bounded_int(arg: str, fallback: int, low: int, high: int) -> int:
    """One clamped integer query arg, for the build-shape parser.

    Args:
        arg: The query-arg name.
        fallback: The value to keep when the arg is absent or unparseable.
        low: Smallest accepted value.
        high: Largest accepted value.

    Returns:
        The parsed value clamped into ``[low, high]``, or ``fallback``.
    """
    raw = request.args.get(arg)
    if raw is None:
        return fallback
    try:
        return max(low, min(high, int(raw)))
    except ValueError:
        return fallback


def _requested_shape() -> BuildShape:
    """The build shape to size this request's graph with, parsed from the request.

    The shape is the user's, carried by the browser, so it arrives as query args
    rather than from config (see :mod:`curious_astronaut.services.graph.shape`). Parsed the
    same way as the provider: **every value degrades**, never errors — a forged
    or nonsensical arg falls back to the adaptive default or clamps into range,
    because a bad query string should cost the user a differently-sized graph,
    not a failed build.

    Query args:
        adaptive: Falsy (``0``/``false``/``no``) hands sizing to the user; any
            other value (including absent) keeps the app's adaptive sizing.
        cluster_start: The Latest bands' first year. Absent keeps the fixed span.
        bands: How many one-year bands the fixed span covers.
        per_band: The top-N citers each band keeps.

    Returns:
        The parsed shape. Non-adaptive args are ignored — and left at their
        defaults — while ``adaptive`` stays on.
    """
    adaptive = request.args.get("adaptive", "").lower() not in ("0", "false", "no")
    if adaptive:
        return BuildShape()
    # A cluster start outside the plausible publication era is a forged value,
    # not a preference — drop it and take the fixed span, the same fallback an
    # unplaceable tau rule lands on.
    cluster_start: int | None = None
    raw_start = request.args.get("cluster_start")
    if raw_start:
        try:
            year = int(raw_start)
        except ValueError:
            year = 0
        if _MIN_BAND_YEAR <= year <= datetime.date.today().year:
            cluster_start = year
    return BuildShape(
        adaptive=False,
        cluster_start=cluster_start,
        # The upper bound is OpenAlex's 200-row page cap: a larger per-band ask
        # can't be served by one provider, so it's clamped rather than honored
        # unevenly across the two.
        number_of_bands=_bounded_int("bands", caps.LATEST_NUMBER_OF_BANDS, 1, _MAX_BANDS),
        nodes_per_band=_bounded_int("per_band", caps.LATEST_NODES_PER_BAND, 1, _MAX_PER_BAND),
    )


def _provider_name(provider: Provider) -> str:
    """Human-readable provider name for user-facing error messages."""
    return "OpenAlex" if provider == "openalex" else "Semantic Scholar"


def normalize_arxiv_id(raw: str) -> str:
    """Pull a bare arXiv id out of a pasted id / abs-or-pdf URL.

    Args:
        raw: Whatever the client sent as a seed/paper reference.

    Returns:
        The bare, version-stripped id (via ``arxiv.extract_id``); falls back
        to the stripped input when it doesn't look like an arXiv id at all
        (it may be a raw S2 paperId).
    """
    return arxiv.extract_id(raw) or (raw or "").strip()


@bp.get("/api/graph")
def api_graph() -> ResponseReturnValue:
    """Build the neighborhood graph for a seed paper.

    Query args:
        seed: An arXiv id, a pasted abs/pdf URL, or a raw provider node id.
        provider: ``s2`` or ``openalex`` — which backend to build from (defaults
            to ``config.providers.default_provider``).
        refresh: Truthy (``1``/``true``/``yes``) bypasses the cached snapshot.
        adaptive, cluster_start, bands, per_band: The build shape — how much of
            the neighborhood to ship (see :func:`_requested_shape`).

    Returns:
        JSON ``{seed, nodes, edges, counts}`` on success; ``{error}`` with
        HTTP 400 for a missing seed, 404 when the provider has no such paper, or
        502 when the provider is unavailable.
    """
    seed = normalize_arxiv_id(request.args.get("seed", ""))
    if not seed:
        return jsonify({"error": "missing 'seed' arXiv id"}), 400
    provider = _requested_provider()
    refresh = request.args.get("refresh", "").lower() in ("1", "true", "yes")
    try:
        result = graph_service.build_graph(
            seed, provider=provider, refresh=refresh, shape=_requested_shape()
        )
    except _BUILD_ERRORS as exc:
        current_app.logger.warning("graph build failed for %s (%s): %s", seed, provider, exc)
        return jsonify({"error": f"{_provider_name(provider)} is unavailable — try again."}), 502
    if not result:
        return jsonify({"error": f"No paper found on {_provider_name(provider)} for {seed}."}), 404
    return jsonify(result.model_dump())


def _build_stream(
    seed: str, provider: Provider, refresh: bool, shape: BuildShape
) -> Iterator[str]:
    """Build a seed's graph in a worker thread, streaming progress as SSE.

    ``build_graph`` is synchronous and reports coarse stages through a
    callback; a queue bridges those callbacks into this generator (the same
    shape as source ingestion in ``routes/sources.py``). The worker owns all
    error mapping so a failure always ends the stream with an ``error`` frame
    rather than a dropped connection.

    A cache hit fires no ``progress`` frames — ``build_graph`` returns before
    the first stage — so the stream jumps straight to ``done`` and the overlay
    barely flickers.

    Args:
        seed: The normalized seed reference (arXiv id / provider node id).
        provider: Which backend to build from (``s2`` / ``openalex``).
        refresh: Bypass the cached snapshot and rebuild from the provider.
        shape: How much of the neighborhood to ship. Parsed by the *route* and
            handed in, because this generator and its worker thread run after
            the request context is gone — the same reason ``provider`` and
            ``refresh`` arrive as arguments rather than being read here.

    Yields:
        ``progress`` frames (``{done, total, label}``), then exactly one
        ``done`` (the serialized graph) or ``error`` (``{message}``) frame.
    """
    frames: queue.Queue[tuple[str, object]] = queue.Queue()
    provider_name = _provider_name(provider)

    def worker() -> None:
        try:
            result = graph_service.build_graph(
                seed,
                provider=provider,
                refresh=refresh,
                shape=shape,
                on_progress=lambda done, total, label: frames.put(
                    ("progress", {"done": done, "total": total, "label": label})
                ),
            )
            if not result:
                frames.put(
                    ("error", {"message": f"No paper found on {provider_name} for {seed}."})
                )
            else:
                frames.put(("done", result.model_dump()))
        except _BUILD_ERRORS as exc:
            log.warning("graph build failed for %s (%s): %s", seed, provider, exc)
            frames.put(("error", {"message": f"{provider_name} is unavailable — try again."}))
        except Exception:
            log.exception("graph build failed for %s", seed)
            frames.put(("error", {"message": "Could not build that graph."}))

    threading.Thread(target=worker, daemon=True).start()
    while True:
        kind, data = frames.get()
        yield sse(kind, data)
        if kind in ("done", "error"):
            return


@bp.get("/api/graph/stream")
def api_graph_stream() -> ResponseReturnValue:
    """Build a seed's neighborhood graph, streaming coarse build progress.

    The determinate-progress twin of ``/api/graph``: identical result, but
    delivered as an SSE stream so the frontend's "Building graph…" overlay can
    show a real percent bar (stage / total) instead of a bare spinner.

    Query args:
        seed: An arXiv id, a pasted abs/pdf URL, or a raw provider node id.
        provider: ``s2`` or ``openalex`` — which backend to build from (defaults
            to ``config.providers.default_provider``).
        refresh: Truthy (``1``/``true``/``yes``) bypasses the cached snapshot.
        adaptive, cluster_start, bands, per_band: The build shape — how much of
            the neighborhood to ship (see :func:`_requested_shape`).

    Returns:
        HTTP 400 (JSON) for a missing seed; otherwise an SSE stream of
        ``progress`` frames then ``done`` (the graph) or ``error``. Build
        failures surface as ``error`` frames, not HTTP status — the connection
        is already streaming by then.
    """
    seed = normalize_arxiv_id(request.args.get("seed", ""))
    if not seed:
        return jsonify({"error": "missing 'seed' arXiv id"}), 400
    provider = _requested_provider()
    refresh = request.args.get("refresh", "").lower() in ("1", "true", "yes")
    return sse_response(_build_stream(seed, provider, refresh, _requested_shape()))


@bp.post("/api/graph/expand")
def api_graph_expand() -> ResponseReturnValue:
    """Expand any paper on the Citation Graph: one hop of references or citations.

    The detail panel's two Expand buttons (v8.18.0). The reader's twin of the
    researcher's ``expand_node``, without an agent run, and sized like the
    seed's own neighbourhood (``growth.hop_hits``): every reference, and the
    citers the tau rule picks over the paper's whole history, by the same
    build shape the graph was built with. Until v8.18.0's polish it took the
    researcher's ``expand_limit`` (8) per hop, its citers the newest few.

    JSON body:
        id: The paper to expand (a node id on the graph).
        hop: ``references`` or ``citations``.
        provider: The graph's provider.
        known_ids: Every paper id on the graph now, so the hop adds new papers
            and only links the ones already there.
        arxiv_id: The paper's arXiv id, when it has one (optional; the corpus
            resolves citers on it first).

    Query args:
        adaptive, cluster_start, bands, per_band: The reader's build shape,
            as the graph stream takes it (see :func:`_requested_shape`).

    Returns:
        JSON ``{nodes, edges}``: the new papers (flagged ``discovered``, as the
        researcher's are) and the edges. HTTP 400 for a missing id or a bad
        hop, 502 when the provider is unavailable.
    """
    payload = request.get_json(silent=True) or {}
    node_id = str(payload.get("id") or "").strip()
    hop = payload.get("hop")
    if not node_id or hop not in ("references", "citations"):
        return jsonify({"error": "need an 'id' and a 'hop' of references or citations"}), 400
    provider = graph_service.resolve_provider(payload.get("provider"))
    known = payload.get("known_ids")
    known_ids = {str(item) for item in known} if isinstance(known, list) else set()
    arxiv_id = str(payload.get("arxiv_id") or "").strip() or None
    try:
        hits = growth.hop_hits(node_id, hop, provider, _requested_shape(), arxiv_id)
    except _BUILD_ERRORS as exc:
        current_app.logger.warning("expand failed for %s (%s, %s): %s", node_id, hop, provider, exc)
        return jsonify({"error": f"{_provider_name(provider)} is unavailable — try again."}), 502
    grown = growth.expand(node_id, hop, hits, known_ids)
    surveys.flag_surveys(grown.nodes)
    return jsonify(
        {
            "nodes": [{**node.model_dump(), "discovered": True} for node in grown.nodes],
            "edges": [edge.model_dump() for edge in grown.edges],
        }
    )


@bp.post("/api/graph/links")
def api_graph_links() -> ResponseReturnValue:
    """The citations among the papers on a graph, for its "Links between
    papers" switch (v8.18.0).

    JSON body:
        ids: The papers on the graph.
        provider: The graph's provider.

    Returns:
        JSON ``{links: [{source, target}]}``, each pointing from the citing
        paper to the cited one. HTTP 400 when ``ids`` isn't a list, 502 when
        the provider is unavailable.
    """
    payload = request.get_json(silent=True) or {}
    ids = payload.get("ids")
    if not isinstance(ids, list):
        return jsonify({"error": "need 'ids', a list of paper ids"}), 400
    provider = graph_service.resolve_provider(payload.get("provider"))
    try:
        pairs = growth.links_between([str(item) for item in ids], provider)
    except _BUILD_ERRORS as exc:
        current_app.logger.warning("links lookup failed (%s): %s", provider, exc)
        return jsonify({"error": f"{_provider_name(provider)} is unavailable — try again."}), 502
    return jsonify({"links": [{"source": source, "target": target} for source, target in pairs]})


@bp.get("/api/paper/<path:paper_ref>")
def api_paper(paper_ref: str) -> ResponseReturnValue:
    """Fetch full details for one paper, from the selected provider.

    Used to hydrate a node's detail panel on click — graph neighbors arrive
    without abstract/tldr. Hydration comes from the same backend the graph was
    built with, so an OpenAlex node fills in from OpenAlex (abstract + topic
    tags; no TL;DR) and an S2 node from S2.

    Args:
        paper_ref: The paper's arXiv id, a pasted abs/pdf URL, or a raw provider
            node id (papers without an arXiv id hydrate by that id).

    Query args:
        provider: ``s2`` or ``openalex`` (defaults to
            ``config.providers.default_provider``).

    Returns:
        The JSON node details on success; ``{error}`` with HTTP 404 when the
        provider has no such paper, or 502 when it's unavailable.
    """
    ref = normalize_arxiv_id(paper_ref)
    provider = _requested_provider()
    try:
        if provider == "openalex":
            node = openalex.get_paper(ref)
        else:
            # Same discrimination as build_graph's seed lookup: only an actual
            # arXiv id gets the ARXIV: prefix — a raw S2 paperId passes through.
            lookup = f"ARXIV:{ref}" if arxiv.looks_arxiv(ref) else ref
            node = semantic_scholar.get_paper(lookup)
    except _BUILD_ERRORS as exc:
        current_app.logger.warning("paper fetch failed for %s (%s): %s", ref, provider, exc)
        return jsonify({"error": f"{_provider_name(provider)} is unavailable — try again."}), 502
    if not node:
        return jsonify({"error": f"No paper found for {ref}."}), 404
    # Back-fill a previously GENERATED TL;DR (the summarizer's, cached
    # forever) so it rides hydration for free on later opens. Read-only:
    # hydration must never trigger a generation — see api_paper_tldr.
    if not node.get("tldr"):
        node["tldr"] = cache.get(_tldr_cache_key(str(node["id"])))
    # Prime the OA-PDF resolver from this hydration (the URL and DOI rode
    # along for free), so the figures fetch that follows a panel open — and
    # any later full read — doesn't re-ask the provider.
    oa_pdf, doi = node.get("oa_pdf"), node.get("doi")
    pdf_service.prime(
        str(node["id"]),
        oa_pdf if isinstance(oa_pdf, str) and oa_pdf else None,
        doi if isinstance(doi, str) and doi else None,
    )
    return jsonify(node)


def _tldr_cache_key(node_id: str) -> str:
    """The cache key for a paper's generated TL;DR (permanent; ``v1`` is the
    invalidation lever if the summarizer's prompt materially changes).

    Args:
        node_id: The paper's provider node id.

    Returns:
        The cache key.
    """
    return f"tldr:v1:{node_id}"


@bp.post("/api/paper/tldr")
def api_paper_tldr() -> ResponseReturnValue:
    """Generate — or recall — the TL;DR for one paper.

    The detail panel's TL;DR toggle calls this for a paper that has no
    TL;DR of its own (every OpenAlex paper; the S2 papers S2 never
    summarized). A summary is generated only on a reader's gesture: this
    toggle, or a page of the Frontier table shown (``services/frontier``,
    v9.90.0); never during builds or hydration, so a paper nobody reads
    never bills (Patrick's rule). Results cache permanently by node id: each paper
    costs at most one model call, ever.

    The client sends the abstract it already holds (hydrated moments
    earlier) rather than this route re-fetching the paper — one fewer
    provider round trip, and the provider APIs stay off the hot path.

    JSON body:
        id: The paper's provider node id (the cache key).
        title: The paper's title.
        abstract: The abstract to summarize.

    Returns:
        ``{tldr}`` on success (cached or fresh); ``{error}`` with HTTP 400
        when the id or abstract is missing, or 502 when generation fails
        (no key, model unavailable) — the panel keeps the abstract either
        way.
    """
    payload = request.get_json(silent=True) or {}
    node_id = str(payload.get("id") or "").strip()
    title = str(payload.get("title") or "").strip()
    abstract = str(payload.get("abstract") or "").strip()
    if not node_id:
        return jsonify({"error": "missing 'id'"}), 400
    if not abstract:
        return jsonify({"error": "This paper has no abstract to summarize."}), 400
    key = _tldr_cache_key(node_id)
    cached = cache.get(key)
    if cached:
        return jsonify({"tldr": cached})
    try:
        tldr = summarizer.summarize(title, abstract)
    except Exception as error:
        current_app.logger.warning("TL;DR generation failed for %s", node_id, exc_info=True)
        return jsonify({"error": failure_message("write a TL;DR", error)}), 502
    if tldr is None:
        return jsonify({"error": "Nova couldn't write a TL;DR: the model answered with nothing. Try again."}), 502
    cache.set(key, tldr)
    return jsonify({"tldr": tldr})


@bp.get("/api/paper/<path:paper_ref>/figures")
def api_figures(paper_ref: str) -> Response:
    """Fetch a paper's figures + captions for the detail panel.

    Two sources, best first: the ar5iv render (real ``<figcaption>``s) when
    the paper has one, else floats mined from its open-access PDF — figures,
    tables, and algorithm boxes with caption-anchored extraction (see
    ``services/pdf``). ar5iv image URLs are rewritten to the same-origin
    proxy; manifest entries are served as rendered PNGs by ``api_pdf_figure``.

    Args:
        paper_ref: The paper's arXiv id, or its provider node id for papers
            not on arXiv (the frontend sends ``arxiv_id ?? id``).

    Query args:
        provider: ``s2`` or ``openalex`` — who to ask for the OA-PDF URL on
            a cache miss (defaults to ``config.providers.default_provider``).

    Returns:
        JSON ``{available, figures: [{image, caption}]}``. Papers with
        neither an ar5iv render nor a minable OA PDF come back as
        ``available: false`` — not an error — and any outage degrades the
        same way rather than 500-ing the panel.
    """
    ref = normalize_arxiv_id(paper_ref)
    is_arxiv = arxiv.looks_arxiv(ref)
    if is_arxiv:
        try:
            result = arxiv.get_figures(ref)
        except Exception:  # ar5iv down/slow — try the PDF fallback instead
            current_app.logger.warning("figure fetch failed for %s", ref, exc_info=True)
            result = {"available": False, "figures": []}
        if result.get("figures"):
            for figure in result["figures"]:
                figure["image"] = "/api/figure_proxy?src=" + urllib.parse.quote(
                    figure["image"], safe=""
                )
            return jsonify(result)

    # No ar5iv render (or not an arXiv paper at all): mine the OA PDF.
    try:
        oa_url: str | None
        if is_arxiv:
            oa_url = pdf_service.arxiv_pdf_url(ref)
        else:
            oa_url = pdf_service.resolve_oa_pdf(ref, _requested_provider())
        if not oa_url:
            return jsonify({"available": False, "figures": []})
        mined = pdf_service.get_pdf_floats(oa_url)
    except Exception:  # download/mining trouble — degrade, don't 500 the panel
        current_app.logger.warning("PDF figure mining failed for %s", ref, exc_info=True)
        return jsonify({"available": False, "figures": []})
    token = mined.get("token")
    figures = [
        {"image": f"/api/pdf_figure/{token}/{position}", "caption": entry.get("caption") or ""}
        for position, entry in enumerate(mined.get("floats") or [])
    ]
    return jsonify({"available": bool(figures), "figures": figures})


@bp.get("/api/paper/<path:paper_ref>/document")
def api_document(paper_ref: str) -> Response:
    """Fetch a paper's structured document for the Reader card.

    ar5iv only for now: the Reader's citation links and section structure
    come from its render, and a PDF has neither (the PDF fallback viewer is
    the Reader's v2, see the OnePager).

    Args:
        paper_ref: The paper's arXiv id (the frontend sends ``arxiv_id ?? id``,
            so a paper not on arXiv arrives as its provider id).

    Returns:
        JSON: ``integrations.arxiv.document``'s shape, figure images rewritten
        to the same-origin proxy. When there's nothing to read it is
        ``{available: false, reason}``, where ``reason`` is ``not_arxiv``,
        ``no_render`` (ar5iv couldn't convert it) or ``error`` (ar5iv
        unreachable) — the panel-nicety philosophy, never a 500.
    """
    ref = normalize_arxiv_id(paper_ref)
    if not arxiv.looks_arxiv(ref):
        return jsonify({"available": False, "reason": "not_arxiv"})
    try:
        document = arxiv.get_document(ref)
    except Exception:  # ar5iv down/slow
        current_app.logger.warning("document fetch failed for %s", ref, exc_info=True)
        return jsonify({"available": False, "reason": "error"})
    if not document.get("available"):
        return jsonify({"available": False, "reason": "no_render"})
    _proxy_images(document["sections"])
    return jsonify(document)


@bp.get("/api/paper/<path:paper_ref>/cited")
def api_paper_cited(paper_ref: str) -> Response:
    """The papers a Reader document's bibliography names, for its citation
    cards (v8.43.0; ``services/reader/citations.py``).

    Args:
        paper_ref: The paper's arXiv id.

    Query args:
        provider: Whose papers to match to, ``s2`` or ``openalex``.

    Returns:
        JSON ``{papers: {<bibliography entry id>: node}}``. A nicety: a paper
        not on arXiv, a provider that's down, or a render that can't be had
        all come back as ``{papers: {}}``, and the cards show the
        bibliography's own text.
    """
    ref = normalize_arxiv_id(paper_ref)
    if not arxiv.looks_arxiv(ref):
        return jsonify({"papers": {}})
    try:
        papers = reader_service.get_citations(ref, _requested_provider())
    except Exception:  # the provider or the render unreachable
        current_app.logger.warning("citation matching failed for %s", ref, exc_info=True)
        return jsonify({"papers": {}})
    return jsonify({"papers": papers})


def _proxy_images(sections: list[dict]) -> None:
    """Point every figure image in a document at the same-origin proxy, in place.

    Args:
        sections: The document's sections (figures can nest in a float's or
            a list's blocks, so the walk goes all the way down).
    """

    def walk(blocks: list[dict]) -> None:
        """Rewrite one list of blocks and everything nested in it.

        Args:
            blocks: The blocks.
        """
        for block in blocks:
            for image in block.get("images", []):
                image["src"] = "/api/figure_proxy?src=" + urllib.parse.quote(image["src"], safe="")
            walk(block.get("blocks", []))
            for item in block.get("items", []):
                walk(item)

    for section in sections:
        walk(section["blocks"])


@bp.get("/api/paper/<path:paper_ref>/pdf")
def api_paper_pdf(paper_ref: str) -> ResponseReturnValue:
    """Serve a paper's PDF for the Reader's PDF view (v8.40.0).

    The file comes from ``services/pdf``'s on-disk cache, downloaded once, so
    the browser reads it from our origin (pdf.js needs same-origin bytes, and
    the paper isn't re-downloaded on every open). The URL is resolved here,
    never taken from the client: arXiv's PDF for an arXiv id, else the
    provider's open-access PDF.

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.

    Query args:
        provider: Who to ask for a non-arXiv paper's open-access PDF.

    Returns:
        The PDF with ``nosniff``; ``{error}`` with 404 when the paper has no
        open-access PDF, or 502 when the download fails.
    """
    ref = normalize_arxiv_id(paper_ref)
    url = pdf_service.paper_pdf_url(ref, _requested_provider())
    if not url:
        return jsonify({"error": "This paper has no open-access PDF."}), 404
    try:
        path = pdf_service.fetch_pdf(url)
    except pdf_service.PdfError as exc:
        current_app.logger.warning("PDF download failed for %s: %s", ref, exc)
        return jsonify({"error": "Couldn't download this paper's PDF."}), 502
    response = send_file(path, mimetype="application/pdf", max_age=86400)
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@bp.get("/api/paper/<path:paper_ref>/pdf-contents")
def api_paper_pdf_contents(paper_ref: str) -> Response:
    """A paper's PDF table of contents, for the Reader's PDF view (v8.40.0).

    The PDF's own outline when it has one, else the section headings found in
    its text (``services/pdf/headings.py``): many arXiv PDFs carry no outline.

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.

    Query args:
        provider: Who to ask for a non-arXiv paper's open-access PDF.

    Returns:
        JSON ``{source, entries: [{title, level, page, top?}]}``. A panel nicety: no
        PDF, no ``pdf`` extra, or a failed download all come back as
        ``{source: "none", entries: []}``, never an error.
    """
    none = {"source": "none", "entries": []}
    ref = normalize_arxiv_id(paper_ref)
    url = pdf_service.paper_pdf_url(ref, _requested_provider())
    if not url:
        return jsonify(none)
    try:
        return jsonify(pdf_service.get_pdf_contents(url))
    except Exception:  # no pdf extra, or an unreadable file: no contents
        current_app.logger.warning("PDF contents failed for %s", ref, exc_info=True)
        return jsonify(none)


def _cached_pdf(paper_ref: str) -> Path | None:
    """The file of a paper's PDF for the passage routes, or None.

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.

    Returns:
        The PDF on disk (downloaded if the cache let it go), or None when the
        paper has none, the download fails, or the ``pdf`` extra is missing.
    """
    if not optional.available("pdf"):
        return None
    url = pdf_service.paper_pdf_url(normalize_arxiv_id(paper_ref), _requested_provider())
    if not url:
        return None
    try:
        return pdf_service.fetch_pdf(url)
    except pdf_service.PdfError:
        current_app.logger.warning("PDF download failed for %s", paper_ref, exc_info=True)
        return None


def _pictured(path: Path, places: list[pdf_passages.Place]) -> bool:
    """Whether a box holds a picture, False when that can't be told (v10.11.0).

    Args:
        path: The cached PDF.
        places: The box.

    Returns:
        ``pdf_passages.pictured_in``'s answer; False when it fails, which
        only means the Reader doesn't offer to rebuild the box.
    """
    try:
        return pdf_passages.pictured_in(path, places)
    except pdf_service.PdfError:
        current_app.logger.warning("PDF picture check failed for %s", path, exc_info=True)
        return False


@bp.post("/api/paper/<path:paper_ref>/pdf-passage")
def api_paper_pdf_passage(paper_ref: str) -> Response:
    """What a highlight in the Reader's PDF view covers (v8.45.0).

    The browser knows where the drag began and ended but reads the words
    between out of order; this reads them from the PDF in reading order,
    across columns and pages (``services/pdf/passages.py``).

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.

    Body:
        ``{span: {start: {page, left, top}, end: {page, left, top}}}``, the drag's two
        ends in PDF points; or ``{places}``, rectangles to read inside.

    Query args:
        provider: Who to ask for a non-arXiv paper's open-access PDF.

    Returns:
        JSON ``{text, places, labels, pictured}``: the words, their lines'
        rectangles, the labels they cover (v8.48.0: "Figure 1", "(6)"),
        which the text view lights the same things by, and for a box
        whether it holds a picture (v10.11.0), which the Reader offers to
        rebuild as an interactive visual. A nicety: anything
        that goes wrong comes back empty, and the Reader keeps the browser's
        own reading.
    """
    none: dict = {"text": "", "places": [], "labels": [], "pictured": False}
    payload = request.get_json(silent=True) or {}
    span = pdf_passages.clean_span(payload.get("span"))
    places = pdf_passages.clean_places(payload.get("places"))
    path = _cached_pdf(paper_ref) if span or places else None
    if path is None:
        return jsonify(none)
    try:
        read = pdf_passages.passage_between(path, *span) if span else pdf_passages.passage_at(path, places)
        # A box's own rectangle reaches past its words (a figure has none).
        covered = read["places"] + (places if not span else [])
        labels = _labels_in(paper_ref, path, covered)
        # A box over a picture can be rebuilt as an interactive visual (v10.11.0).
        pictured = bool(places) and not span and _pictured(path, places)
        return jsonify({**read, "labels": labels, "pictured": pictured})
    except pdf_service.PdfError:
        current_app.logger.warning("PDF passage failed for %s", paper_ref, exc_info=True)
        return jsonify(none)


@bp.get("/api/paper/<path:paper_ref>/pdf-figures")
def api_paper_pdf_figures(paper_ref: str) -> Response:
    """The figures in a paper's PDF, for the PDF view's ✦ (v10.15.0).

    Each with its page, its region in PDF points (where the page draws the
    ✦), its label, and the address of its mined image, which a figure card's
    ✦ sends with the question as any card's does. A library source's come
    from its own finder, scanning nothing new; any other PDF's from the
    caption-anchored miner, cached with the PDF's other floats.

    Args:
        paper_ref: The paper's arXiv id, its provider node id, or a library
            source's ``source:<id>``.

    Returns:
        ``{figures: [{page, region, label, image}]}``; empty on any failure,
        since the marks are a nicety.
    """
    figures: list[dict] = []
    try:
        if paper_ref.startswith("source:"):
            source_id = paper_ref.removeprefix("source:")
            for page, number, entry in sources_figures.known_figures(source_id):
                if entry.get("kind", "figure") != "figure" or not entry.get("region"):
                    continue
                label, _ = captions.split_label(str(entry.get("caption") or ""))
                figures.append(
                    {
                        "page": page,
                        "region": entry["region"],
                        "label": label,
                        "image": sources_figures.figure_url(source_id, page, number),
                    }
                )
        elif optional.available("pdf"):
            url = pdf_service.paper_pdf_url(normalize_arxiv_id(paper_ref), _requested_provider())
            mined = pdf_service.get_pdf_floats(url) if url else {}
            token = mined.get("token")
            for index, entry in enumerate(mined.get("floats") or []):
                if entry.get("kind") != "figure":
                    continue
                label, _ = captions.split_label(str(entry.get("caption") or ""))
                figures.append(
                    {
                        "page": entry["page"],
                        "region": entry["region"],
                        "label": label,
                        "image": f"/api/pdf_figure/{token}/{index}",
                    }
                )
    except Exception:
        current_app.logger.warning("PDF figures failed for %s", paper_ref, exc_info=True)
        figures = []
    return jsonify({"figures": figures})


@bp.post("/api/paper/<path:paper_ref>/pdf-find")
def api_paper_pdf_find(paper_ref: str) -> Response:
    """Where an answer's quotes are in a paper's PDF (v8.45.0).

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.

    Body:
        ``{quotes: [str], labels?: [str]}``, at most 40 each: labels as the
        text view writes them, "Figure 1", "(6)" (v8.48.0).

    Query args:
        provider: Who to ask for a non-arXiv paper's open-access PDF.

    Returns:
        JSON ``{found: [[{page, rects}]], labelled: [[{page, rects}]]}``, one
        list of places per quote and per label, in order (empty for one not
        found): a float's region, an equation's line. A nicety: anything
        that goes wrong finds nothing.
    """
    payload = request.get_json(silent=True) or {}
    quotes = _strings(payload.get("quotes"))
    labels = _strings(payload.get("labels"))
    none: dict[str, list] = {"found": [[] for _ in quotes], "labelled": [[] for _ in labels]}
    path = _cached_pdf(paper_ref) if quotes or labels else None
    if path is None:
        return jsonify(none)
    try:
        return jsonify(
            {
                "found": pdf_passages.find_quotes(path, quotes),
                "labelled": (
                    pdf_passages.label_places(path, _floats(paper_ref), labels, _contents(paper_ref))
                    if labels
                    else []
                ),
            }
        )
    except pdf_service.PdfError:
        current_app.logger.warning("PDF quote search failed for %s", paper_ref, exc_info=True)
        return jsonify(none)


def _strings(raw: object) -> list[str]:
    """A request's list of strings, capped at 40; anything else is none.

    Args:
        raw: The field.

    Returns:
        Its strings.
    """
    return [item for item in raw[:40] if isinstance(item, str)] if isinstance(raw, list) else []


def _labels_in(paper_ref: str, path: Path, places: list) -> list[str]:
    """The labels a passage's places cover, or none when they can't be read:
    a nicety on a nicety, never the reason a passage comes back empty.

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.
        path: The PDF on disk.
        places: The passage's places.

    Returns:
        Its labels ("Figure 1", "(6)").
    """
    try:
        return pdf_passages.labels_in(path, _floats(paper_ref), places)
    except Exception:
        current_app.logger.warning("PDF labels failed for %s", paper_ref, exc_info=True)
        return []


def _contents(paper_ref: str) -> list[dict]:
    """A paper's PDF contents, for its sections' places (v8.50.0).

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.

    Returns:
        Its outline or found headings; none when there are none.
    """
    url = pdf_service.paper_pdf_url(normalize_arxiv_id(paper_ref), _requested_provider())
    if not url:
        return []
    try:
        return list(pdf_service.get_pdf_contents(url).get("entries") or [])
    except Exception:  # no pdf extra, or an unreadable file: no sections
        current_app.logger.warning("PDF contents failed for %s", paper_ref, exc_info=True)
        return []


def _floats(paper_ref: str) -> list[dict]:
    """A paper's mined float manifest, for its labels' regions (v8.48.0).

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.

    Returns:
        The manifest's entries; none when it can't be mined.
    """
    url = pdf_service.paper_pdf_url(normalize_arxiv_id(paper_ref), _requested_provider())
    if not url:
        return []
    try:
        return list(pdf_service.get_pdf_floats(url).get("floats") or [])
    except Exception:  # an unreadable file: labels by equation number only
        current_app.logger.warning("PDF floats failed for %s", paper_ref, exc_info=True)
        return []


@bp.get("/api/paper/<path:paper_ref>/code")
def api_code(paper_ref: str) -> Response:
    """Fetch a paper's code & artifact links (Hugging Face Papers).

    Args:
        paper_ref: The paper's arXiv id (path-encoded).

    Returns:
        JSON ``{available, paper_url, upvotes, github, models, datasets,
        spaces, totals}``. Papers HF has never indexed come back as
        ``available: false`` — not an error — and an HF outage degrades the
        same way rather than 500-ing the panel.
    """
    ref = normalize_arxiv_id(paper_ref)
    try:
        result = huggingface.get_code_links(ref)
    except Exception:  # HF down/slow — degrade gracefully, don't 500 the panel
        current_app.logger.warning("code-links fetch failed for %s", ref, exc_info=True)
        result = huggingface.empty_result()
    return jsonify(result)


@bp.get("/api/paper/<path:paper_ref>/categories")
def api_categories(paper_ref: str) -> Response:
    """Fetch a paper's own arXiv category tags for the detail panel.

    Args:
        paper_ref: The paper's arXiv id (path-encoded). Non-arXiv papers (a
            raw S2 paperId) have none — arXiv's own metadata is the only
            source for this field.

    Returns:
        JSON ``{available, categories: [{code, name}]}``. A bad/withdrawn id
        comes back as ``available: false`` — not an error — and an arXiv
        outage degrades the same way rather than 500-ing the panel.
    """
    ref = normalize_arxiv_id(paper_ref)
    try:
        result = arxiv.get_categories(ref)
    except Exception:  # arXiv down/slow — degrade gracefully, don't 500 the panel
        current_app.logger.warning("category fetch failed for %s", ref, exc_info=True)
        return jsonify({"available": False, "categories": []})
    return jsonify(result)


@bp.get("/api/pdf_figure/<token>/<int:figure_index>")
def api_pdf_figure(token: str, figure_index: int) -> ResponseReturnValue:
    """Serve one mined PDF float as a rendered PNG.

    The image URLs ``api_figures`` (and the researcher's ``show_figure``)
    hand the browser point here. Tokens are minted server-side when a PDF is
    mined — an unknown token resolves to no URL and 404s, which is what keeps
    this from being an open proxy (the browser never supplies a URL).

    Args:
        token: The mined PDF's token (see ``services/pdf``).
        figure_index: 0-based index into that PDF's figure manifest.

    Returns:
        PNG bytes with a day-long cache header; 404 for an unknown
        token/index or when the PDF can't be re-fetched/rendered.
    """
    try:
        payload = pdf_service.render_figure(token, figure_index)
    except pdf_service.PdfError:
        current_app.logger.warning(
            "pdf figure render failed for %s/%d", token, figure_index, exc_info=True
        )
        return Response(status=404)
    return Response(
        payload,
        mimetype="image/png",
        headers={"Cache-Control": "public, max-age=86400"},
    )


@bp.get("/api/figures/<digest>")
def api_pinned_figure(digest: str) -> ResponseReturnValue:
    """Serve a figure a lesson or answer cited, as it was when cited (v9.56.0).

    The link names the pixels' own SHA-256 (``storage/figures.py``), so it
    can never come to mean another picture, and the browser may keep it for
    good.

    Args:
        digest: The figure's SHA-256, 64 lowercase hex digits.

    Returns:
        The PNG, cacheable forever; 404 for a malformed digest or a figure
        that isn't kept (swept, or never pinned here).
    """
    path = pinned_figures.path_of(digest)
    if path is None or not path.is_file():
        return Response(status=404)
    response = send_file(path, mimetype="image/png")
    response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    return response


@bp.get("/api/figure_proxy")
def figure_proxy() -> ResponseReturnValue:
    """Stream an ar5iv image through our origin (dodges hotlink/CORS).

    Locked to the ar5iv host so this can't be used as an open proxy (SSRF).

    Query args:
        src: The absolute ar5iv image URL to fetch.

    Returns:
        The image bytes with a day-long cache header on success; ``{error}``
        with HTTP 400 for a non-ar5iv URL, or an empty 502 when the upstream
        fetch fails.
    """
    src = request.args.get("src", "")
    if not arxiv.is_render_url(src):
        return jsonify({"error": "src must be an ar5iv image URL"}), 400
    try:
        data, content_type = arxiv.fetch_image(src)
    except Exception:
        current_app.logger.warning("figure proxy failed for %s", src, exc_info=True)
        return Response(status=502)
    # The bytes are a paper author's, served from our origin. An SVG (or an
    # HTML page someone points `src` at) opened directly would run its
    # scripts here, so the response is sandboxed; inside an <img> nothing
    # changes, since images never run script.
    return Response(
        data,
        mimetype=content_type,
        headers={
            "Cache-Control": "public, max-age=86400",
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
            "X-Content-Type-Options": "nosniff",
        },
    )
