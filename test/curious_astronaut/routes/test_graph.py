"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Graph & paper routes: id normalization at the door, the error taxonomy
(400/404/502 vs degrade-to-unavailable), proxy rewriting, and the SSRF lock.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json

from curious_astronaut.config import config
from curious_astronaut.integrations import openalex, semantic_scholar
from curious_astronaut.routes import graph as graph_routes
from curious_astronaut.services.graph import Counts, Graph, Node, Seed


def frames(response) -> list[tuple[str, dict]]:
    """Parse an SSE response body into ``(event, data)`` tuples."""
    parsed = []
    for chunk in response.data.decode().strip().split("\n\n"):
        event_line, data_line = chunk.split("\n")
        parsed.append(
            (event_line.removeprefix("event: "), json.loads(data_line.removeprefix("data: ")))
        )
    return parsed


def make_graph() -> Graph:
    seed_node = Node(
        id="s2id01", arxiv_id="1312.5602", title="Playing Atari", abstract=None,
        tldr=None, year=2013, month=None, pub_date=None, citation_count=10000,
        authors=None, url="https://example.org/s2id01", rels=["seed"], is_seed=True,
    )
    return Graph(
        seed=Seed(arxiv_id="1312.5602", id="s2id01", title="Playing Atari"),
        nodes=[seed_node],
        edges=[],
        counts=Counts(references=0, citations=0, nodes=1),
    )


def test_graph_normalizes_pasted_urls_and_threads_the_provider(client, monkeypatch):
    seen = {}

    def fake_build(seed, provider="s2", refresh=False, shape=None):
        seen["seed"], seen["provider"], seen["refresh"] = seed, provider, refresh
        return make_graph()

    monkeypatch.setattr(graph_routes.graph_service, "build_graph", fake_build)
    response = client.get(
        "/api/graph?seed=https://arxiv.org/abs/1312.5602v2&provider=openalex&refresh=1"
    )
    assert response.status_code == 200
    # URL + version stripped; the chosen provider is threaded through.
    assert seen == {"seed": "1312.5602", "provider": "openalex", "refresh": True}
    assert response.json["seed"]["id"] == "s2id01"
    assert response.json["counts"]["nodes"] == 1


def test_graph_invalid_provider_falls_back_to_default(client, monkeypatch):
    """A missing / bogus provider degrades to config.providers.default_provider."""
    seen = {}

    def fake_build(seed, provider="s2", refresh=False, shape=None):
        seen["provider"] = provider
        return make_graph()

    monkeypatch.setattr(graph_routes.graph_service, "build_graph", fake_build)
    monkeypatch.setattr(config.providers, "default_provider", "s2")
    client.get("/api/graph?seed=1312.5602&provider=bogus")
    assert seen["provider"] == "s2"


def test_graph_error_taxonomy(client, monkeypatch):
    assert client.get("/api/graph").status_code == 400  # missing seed

    monkeypatch.setattr(
        graph_routes.graph_service, "build_graph", lambda seed, provider="s2", refresh=False, shape=None: None
    )
    assert client.get("/api/graph?seed=1312.5602").status_code == 404  # unknown paper

    def s2_down(seed, provider="s2", refresh=False, shape=None):
        raise semantic_scholar.S2Error("rate limited")

    monkeypatch.setattr(graph_routes.graph_service, "build_graph", s2_down)
    assert client.get("/api/graph?seed=1312.5602").status_code == 502  # S2 down

    def openalex_down(seed, provider="s2", refresh=False, shape=None):
        raise openalex.OpenAlexError("over budget")

    monkeypatch.setattr(graph_routes.graph_service, "build_graph", openalex_down)
    # An OpenAlex failure on the OpenAlex path is a 502 too, named for the provider.
    response = client.get("/api/graph?seed=1312.5602&provider=openalex")
    assert response.status_code == 502
    assert "OpenAlex" in response.json["error"]


def test_graph_stream_reports_progress_then_the_graph(client, monkeypatch):
    def fake_build(seed, provider="s2", refresh=False, shape=None, on_progress=None):
        # A real build fires coarse stages through on_progress before returning.
        if on_progress:
            on_progress(1, 4, "Resolving seed paper…")
            on_progress(3, 4, "Fetching citations…")
        return make_graph()

    monkeypatch.setattr(graph_routes.graph_service, "build_graph", fake_build)
    response = client.get("/api/graph/stream?seed=https://arxiv.org/abs/1312.5602v2")
    assert response.status_code == 200
    assert response.mimetype == "text/event-stream"
    events = frames(response)
    assert [event for event, _ in events] == ["progress", "progress", "done"]
    assert events[0][1] == {"done": 1, "total": 4, "label": "Resolving seed paper…"}
    assert events[-1][1]["seed"]["id"] == "s2id01"  # the serialized graph


def test_graph_stream_error_frames(client, monkeypatch):
    # Missing seed is a pre-stream 400 (JSON), never an SSE frame.
    assert client.get("/api/graph/stream").status_code == 400

    monkeypatch.setattr(
        graph_routes.graph_service,
        "build_graph",
        lambda seed, provider="s2", refresh=False, shape=None, on_progress=None: None,
    )
    events = frames(client.get("/api/graph/stream?seed=1312.5602"))
    assert events[-1][0] == "error"  # unknown paper -> error frame, not 404

    def s2_down(seed, provider="s2", refresh=False, shape=None, on_progress=None):
        raise semantic_scholar.S2Error("rate limited")

    monkeypatch.setattr(graph_routes.graph_service, "build_graph", s2_down)
    events = frames(client.get("/api/graph/stream?seed=1312.5602"))
    assert events == [("error", {"message": "Semantic Scholar is unavailable — try again."})]


def test_paper_prefixes_arxiv_ids_but_not_raw_paperids(client, monkeypatch):
    lookups = []

    def fake_get_paper(ref):
        lookups.append(ref)
        return {"id": "s2id01", "title": "Playing Atari"}

    monkeypatch.setattr(graph_routes.semantic_scholar, "get_paper", fake_get_paper)
    assert client.get("/api/paper/1312.5602").status_code == 200
    assert client.get("/api/paper/649def34f8be52c8b66281af98ae884c09aef38b").status_code == 200
    assert lookups == [
        "ARXIV:1312.5602",  # a real arXiv id gets the prefix
        "649def34f8be52c8b66281af98ae884c09aef38b",  # a raw S2 paperId doesn't
    ]


def test_paper_hydrates_from_openalex_when_provider_is_openalex(client, monkeypatch):
    """Under provider=openalex the detail route hydrates via openalex.get_paper
    (by the node id, not an ARXIV: prefix), not S2."""
    seen = {}

    def fake_oa_get(ref):
        seen["ref"] = ref
        return {"id": ref, "title": "From OpenAlex", "fields_of_study": ["Topic Modeling"]}

    def s2_forbidden(ref):
        raise AssertionError("S2 must not be called under the OpenAlex provider")

    monkeypatch.setattr(graph_routes.openalex, "get_paper", fake_oa_get)
    monkeypatch.setattr(graph_routes.semantic_scholar, "get_paper", s2_forbidden)
    response = client.get("/api/paper/DOI:10.65/abc?provider=openalex")
    assert response.status_code == 200
    assert seen["ref"] == "DOI:10.65/abc"  # node id passed through untouched
    assert response.json["title"] == "From OpenAlex"


def test_figures_rewrites_images_to_the_proxy_and_degrades(client, monkeypatch):
    figures = {"available": True, "figures": [{"image": "https://ar5iv.org/f1.png", "caption": "c"}]}
    monkeypatch.setattr(graph_routes.arxiv, "get_figures", lambda ref: figures)
    response = client.get("/api/paper/1312.5602/figures")
    assert response.json["figures"][0]["image"] == (
        "/api/figure_proxy?src=https%3A%2F%2Far5iv.org%2Ff1.png"
    )

    def boom(ref):
        raise TimeoutError("ar5iv slow")

    monkeypatch.setattr(graph_routes.arxiv, "get_figures", boom)
    # The ar5iv failure falls through to OA-PDF mining — keep THAT offline
    # too, and unavailable, so the route's final degrade shape is exercised.
    monkeypatch.setattr(
        graph_routes.pdf_service,
        "get_pdf_floats",
        lambda url: {"available": False, "token": "t0", "floats": []},
    )
    response = client.get("/api/paper/1312.5602/figures")
    assert response.status_code == 200  # degrade, never 500 the panel
    assert response.json == {"available": False, "figures": []}


def test_document_rewrites_nested_images_to_the_proxy(client, monkeypatch):
    image = {"src": "https://ar5iv.labs.arxiv.org/x.png", "alt": "", "width": None, "height": None}
    doc = {
        "available": True,
        "title": [],
        "abstract": [],
        "bibliography": [],
        "sections": [
            {
                "id": "S1",
                "level": 1,
                "number": "1",
                "title": [],
                "blocks": [
                    {"kind": "figure", "images": [dict(image)], "caption": []},
                    {"kind": "list", "items": [[{"kind": "figure", "images": [dict(image)], "caption": []}]]},
                ],
            }
        ],
    }
    seen = {}

    def fake_document(ref):
        seen["ref"] = ref
        return doc

    monkeypatch.setattr(graph_routes.arxiv, "get_document", fake_document)
    response = client.get("/api/paper/arXiv:1706.03762/document")
    assert seen["ref"] == "1706.03762"
    blocks = response.json["sections"][0]["blocks"]
    proxied = "/api/figure_proxy?src=https%3A%2F%2Far5iv.labs.arxiv.org%2Fx.png"
    assert blocks[0]["images"][0]["src"] == proxied
    assert blocks[1]["items"][0][0]["images"][0]["src"] == proxied


def test_document_degrades_with_a_reason(client, monkeypatch):
    assert client.get("/api/paper/abc123def/document").json == {"available": False, "reason": "not_arxiv"}

    monkeypatch.setattr(graph_routes.arxiv, "get_document", lambda ref: {"available": False})
    assert client.get("/api/paper/1412.6980/document").json == {"available": False, "reason": "no_render"}

    def boom(ref):
        raise TimeoutError("ar5iv slow")

    monkeypatch.setattr(graph_routes.arxiv, "get_document", boom)
    response = client.get("/api/paper/1412.6980/document")
    assert response.status_code == 200  # degrade, never 500
    assert response.json == {"available": False, "reason": "error"}


def test_figures_fall_back_to_mined_pdf_floats(client, monkeypatch):
    """No ar5iv render → the paper's OA PDF is mined; mined floats come back
    as /api/pdf_figure image URLs. For an arXiv ref the PDF URL needs no
    provider lookup (arxiv.org/pdf is always OA)."""
    monkeypatch.setattr(
        graph_routes.arxiv, "get_figures", lambda ref: {"available": False, "figures": []}
    )
    seen = {}

    def fake_floats(url):
        seen["url"] = url
        return {
            "available": True,
            "token": "abc123",
            "floats": [
                {"kind": "figure", "page": 3, "caption": "Figure 1: The model.", "region": [0, 0, 1, 1]},
                {"kind": "table", "page": 5, "caption": "Table 2: Results.", "region": [0, 0, 1, 1]},
            ],
        }

    monkeypatch.setattr(graph_routes.pdf_service, "get_pdf_floats", fake_floats)
    response = client.get("/api/paper/1312.5602/figures")
    assert seen["url"] == "https://arxiv.org/pdf/1312.5602"
    assert response.json == {
        "available": True,
        "figures": [
            {"image": "/api/pdf_figure/abc123/0", "caption": "Figure 1: The model."},
            {"image": "/api/pdf_figure/abc123/1", "caption": "Table 2: Results."},
        ],
    }


def test_figures_for_non_arxiv_ref_resolve_via_provider(client, monkeypatch):
    """A non-arXiv ref (a node id) skips ar5iv entirely and asks the OA-PDF
    resolver, honoring the provider param; no OA PDF → unavailable."""
    calls = {}

    def fake_resolve(node_id, provider):
        calls["args"] = (node_id, provider)
        return None

    monkeypatch.setattr(graph_routes.pdf_service, "resolve_oa_pdf", fake_resolve)
    response = client.get("/api/paper/DOI:10.1038/x/figures?provider=openalex")
    assert calls["args"] == ("DOI:10.1038/x", "openalex")
    assert response.json == {"available": False, "figures": []}


def test_pdf_figure_route_serves_png_and_404s_unknown(client, monkeypatch):
    """The mined-float image route: PNG bytes on success, 404 (not 500) for
    unknown tokens/indices."""
    monkeypatch.setattr(
        graph_routes.pdf_service, "render_figure", lambda token, index: b"\x89PNG fake"
    )
    response = client.get("/api/pdf_figure/abc123/0")
    assert response.status_code == 200
    assert response.mimetype == "image/png"
    assert response.data == b"\x89PNG fake"

    def unknown(token, index):
        raise graph_routes.pdf_service.PdfError("unknown token")

    monkeypatch.setattr(graph_routes.pdf_service, "render_figure", unknown)
    assert client.get("/api/pdf_figure/nope/0").status_code == 404


def test_tldr_generates_once_then_serves_from_cache(client, monkeypatch):
    """The first toggle generates and caches; every later request — including
    after a reload — answers from the cache without touching the model. The
    permanent cache is the whole 'each paper bills at most once' contract."""
    calls = []

    def fake_summarize(title, abstract):
        calls.append((title, abstract))
        return "Introduces DQN, which learns Atari from pixels."

    monkeypatch.setattr(graph_routes.summarizer, "summarize", fake_summarize)
    body = {"id": "W123", "title": "Playing Atari", "abstract": "We present DQN."}
    first = client.post("/api/paper/tldr", json=body)
    second = client.post("/api/paper/tldr", json=body)
    assert first.status_code == second.status_code == 200
    assert first.json == second.json == {"tldr": "Introduces DQN, which learns Atari from pixels."}
    assert len(calls) == 1  # the second answer came from the cache


def test_tldr_validates_its_input(client):
    assert client.post("/api/paper/tldr", json={"abstract": "text"}).status_code == 400
    response = client.post("/api/paper/tldr", json={"id": "W123", "abstract": "  "})
    assert response.status_code == 400
    assert "no abstract" in response.json["error"]


def test_tldr_generation_failure_maps_to_502(client, monkeypatch):
    """Since v10.2.0 the error says why, rather than guessing at a missing key."""
    from pydantic_ai.exceptions import ModelHTTPError

    def refused(title, abstract):
        raise ModelHTTPError(401, "claude", {"error": {"message": "invalid x-api-key"}})

    monkeypatch.setattr(graph_routes.summarizer, "summarize", refused)
    body = {"id": "W123", "title": "T", "abstract": "A."}
    response = client.post("/api/paper/tldr", json=body)
    assert response.status_code == 502
    assert response.json["error"] == (
        "Nova couldn't write a TL;DR: the model provider refused the API key "
        "(invalid x-api-key): check it in Settings ▸ Model Providers."
    )
    monkeypatch.setattr(graph_routes.summarizer, "summarize", lambda title, abstract: None)
    response = client.post("/api/paper/tldr", json=body)
    assert response.status_code == 502
    assert "answered with nothing" in response.json["error"]


def test_paper_backfills_a_generated_tldr_but_never_overwrites_a_native_one(
    client, monkeypatch
):
    """Hydration reads the TL;DR cache (a generated summary rides along free on
    later opens) but only fills a HOLE — a provider's own TL;DR wins, and
    hydration never generates (that would bill on every open)."""
    from curious_astronaut.storage import cache

    cache.set("tldr:v1:W123", "Cached summary.")
    monkeypatch.setattr(
        graph_routes.openalex,
        "get_paper",
        lambda ref: {"id": "W123", "title": "From OpenAlex", "tldr": None},
    )
    response = client.get("/api/paper/W123?provider=openalex")
    assert response.json["tldr"] == "Cached summary."

    cache.set("tldr:v1:s2id01", "Must not appear.")
    monkeypatch.setattr(
        graph_routes.semantic_scholar,
        "get_paper",
        lambda ref: {"id": "s2id01", "title": "From S2", "tldr": "S2's own TLDR."},
    )
    response = client.get("/api/paper/1312.5602")
    assert response.json["tldr"] == "S2's own TLDR."


def test_code_links_degrade_to_the_empty_envelope(client, monkeypatch):
    def boom(ref):
        raise TimeoutError("hf slow")

    monkeypatch.setattr(graph_routes.huggingface, "get_code_links", boom)
    response = client.get("/api/paper/1312.5602/code")
    assert response.status_code == 200
    assert response.json["available"] is False


def test_categories_degrades_on_failure(client, monkeypatch):
    tags = {"available": True, "categories": [{"code": "cs.LG", "name": "Machine Learning"}]}
    monkeypatch.setattr(graph_routes.arxiv, "get_categories", lambda ref: tags)
    response = client.get("/api/paper/1706.03762/categories")
    assert response.json == tags

    def boom(ref):
        raise TimeoutError("arxiv slow")

    monkeypatch.setattr(graph_routes.arxiv, "get_categories", boom)
    response = client.get("/api/paper/1706.03762/categories")
    assert response.status_code == 200  # degrade, never 500 the panel
    assert response.json == {"available": False, "categories": []}


def test_figure_proxy_is_locked_to_ar5iv(client, monkeypatch):
    assert client.get("/api/figure_proxy?src=https://evil.example/x.png").status_code == 400

    monkeypatch.setattr(
        graph_routes.arxiv, "fetch_image", lambda src: (b"\x89PNG", "image/png")
    )
    response = client.get(
        "/api/figure_proxy?src=https://ar5iv.labs.arxiv.org/html/1312.5602/x.png"
    )
    assert response.status_code == 200
    assert response.data == b"\x89PNG"
    assert response.headers["Cache-Control"] == "public, max-age=86400"
    # Author-supplied bytes on our origin: sandboxed if opened directly.
    assert "sandbox" in response.headers["Content-Security-Policy"]
    assert response.headers["X-Content-Type-Options"] == "nosniff"


def _shape_for(client, monkeypatch, query: str):
    """Build the graph behind ``query`` and hand back the shape the route parsed."""
    seen = {}

    def fake_build(seed, provider="s2", refresh=False, shape=None):
        seen["shape"] = shape
        return make_graph()

    monkeypatch.setattr(graph_routes.graph_service, "build_graph", fake_build)
    client.get(f"/api/graph?seed=1312.5602&{query}")
    return seen["shape"]


def test_shape_defaults_to_adaptive(client, monkeypatch):
    """No shape args at all — the app sizes itself, as it always did."""
    assert _shape_for(client, monkeypatch, "").adaptive is True


def test_adaptive_off_carries_the_users_band_shape(client, monkeypatch):
    shape = _shape_for(
        client, monkeypatch, "adaptive=0&cluster_start=2015&bands=8&per_band=25"
    )
    assert shape.adaptive is False
    assert shape.cluster_start == 2015
    assert shape.number_of_bands == 8
    assert shape.nodes_per_band == 25


def test_band_args_are_ignored_while_adaptive_is_on(client, monkeypatch):
    """Adaptive wins outright — a stale band arg must not shape an adaptive build."""
    shape = _shape_for(client, monkeypatch, "cluster_start=2015&bands=8&per_band=25")
    assert shape.adaptive is True
    assert shape.cache_suffix() == ""


def test_garbage_shape_args_degrade_rather_than_error(client, monkeypatch):
    """A forged query string costs a differently-sized graph, never a failed build."""
    shape = _shape_for(
        client, monkeypatch, "adaptive=no&cluster_start=abc&bands=xyz&per_band="
    )
    assert shape.adaptive is False
    assert shape.cluster_start is None  # unparseable -> fixed span
    assert shape.number_of_bands == graph_routes.caps.LATEST_NUMBER_OF_BANDS
    assert shape.nodes_per_band == graph_routes.caps.LATEST_NODES_PER_BAND


def test_out_of_range_shape_args_are_clamped(client, monkeypatch):
    shape = _shape_for(
        client, monkeypatch, "adaptive=0&cluster_start=1200&bands=9999&per_band=9999"
    )
    assert shape.cluster_start is None  # before any indexed paper -> dropped
    assert shape.number_of_bands == graph_routes._MAX_BANDS
    assert shape.nodes_per_band == graph_routes._MAX_PER_BAND  # OpenAlex's page cap


def test_stream_parses_the_shape_in_the_request_context(client, monkeypatch):
    """The worker thread outlives the request, so the route must parse it first."""
    seen = {}

    def fake_build(seed, provider="s2", refresh=False, shape=None, on_progress=None):
        seen["shape"] = shape
        return make_graph()

    monkeypatch.setattr(graph_routes.graph_service, "build_graph", fake_build)
    frames(client.get("/api/graph/stream?seed=1312.5602&adaptive=0&per_band=30"))
    assert seen["shape"].adaptive is False
    assert seen["shape"].nodes_per_band == 30


def test_expand_adds_new_papers_flagged_discovered(client, monkeypatch):
    seen = {}

    def fake_hop(node_id, hop, provider, shape, arxiv_id=None):
        seen.update(node_id=node_id, hop=hop, provider=provider, arxiv_id=arxiv_id,
                     per_band=shape.nodes_per_band)
        base = {"arxiv_id": None, "abstract": None, "tldr": None, "year": 2020, "month": None,
                "pub_date": None, "citation_count": 5, "authors": None, "url": "u"}
        return [{"node": {**base, "id": "known", "title": "K"}}] + [
            {"node": {**base, "id": f"fresh{index}", "title": "F"}} for index in range(12)
        ]

    monkeypatch.setattr(graph_routes.growth, "hop_hits", fake_hop)
    response = client.post(
        "/api/graph/expand?adaptive=0&per_band=30",
        json={"id": "p1", "hop": "citations", "provider": "openalex", "known_ids": ["p1", "known"],
              "arxiv_id": "1509.06461"},
    )
    assert response.status_code == 200
    # The reader's build shape and the paper's arXiv id reach the hop.
    assert seen == {"node_id": "p1", "hop": "citations", "provider": "openalex",
                    "arxiv_id": "1509.06461", "per_band": 30}
    # Every new paper the hop picked comes in: no per-hop cap any more.
    assert len(response.json["nodes"]) == 12
    assert response.json["nodes"][0]["discovered"] is True
    assert ("known", "p1") in {(edge["source"], edge["target"]) for edge in response.json["edges"]}


def test_expand_flags_the_new_papers_surveys(client, monkeypatch):
    """An expansion's citers can come from the corpus, which doesn't know which
    are surveys, so the route sends the new papers through the survey pass."""
    base = {"arxiv_id": None, "abstract": None, "tldr": None, "year": 2020, "month": None,
            "pub_date": None, "citation_count": 5, "authors": None, "url": "u", "title": "T"}
    monkeypatch.setattr(graph_routes.growth, "hop_hits", lambda *args: [
        {"node": {**base, "id": "CorpusId:1"}},
        {"node": {**base, "id": "CorpusId:2"}},
    ])
    monkeypatch.setattr(graph_routes.surveys, "lookup_review_flags",
                        lambda node_ids: {"CorpusId:1": True, "CorpusId:2": False})
    response = client.post("/api/graph/expand", json={"id": "p1", "hop": "citations"})
    assert {node["id"]: node["is_survey"] for node in response.json["nodes"]} == {
        "CorpusId:1": True,
        "CorpusId:2": False,
    }


def test_expand_rejects_a_bad_request_and_maps_provider_failure(client, monkeypatch):
    assert client.post("/api/graph/expand", json={"id": "p1", "hop": "similar"}).status_code == 400
    assert client.post("/api/graph/expand", json={"hop": "references"}).status_code == 400

    def down(*args):
        raise semantic_scholar.S2Error("rate limited")

    monkeypatch.setattr(graph_routes.growth, "hop_hits", down)
    response = client.post("/api/graph/expand", json={"id": "p1", "hop": "references"})
    assert response.status_code == 502


def test_links_returns_citing_to_cited_pairs(client, monkeypatch):
    seen = {}

    def fake_links(ids, provider):
        seen.update(ids=ids, provider=provider)
        return [("a", "b")]

    monkeypatch.setattr(graph_routes.growth, "links_between", fake_links)
    response = client.post("/api/graph/links", json={"ids": ["a", "b"], "provider": "s2"})
    assert response.json == {"links": [{"source": "a", "target": "b"}]}
    assert seen == {"ids": ["a", "b"], "provider": "s2"}
    assert client.post("/api/graph/links", json={"ids": "a"}).status_code == 400


def test_paper_pdf_serves_the_cached_file(client, monkeypatch, tmp_path):
    """v8.40.0: the Reader's PDF view reads the paper from our origin."""
    pdf = tmp_path / "paper.pdf"
    pdf.write_bytes(b"%PDF-1.7 fake")
    seen = {}

    def fake_url(ref, provider):
        seen["ref"] = ref
        return "https://arxiv.org/pdf/1412.6980"

    monkeypatch.setattr(graph_routes.pdf_service, "paper_pdf_url", fake_url)
    monkeypatch.setattr(graph_routes.pdf_service, "fetch_pdf", lambda url: pdf)
    response = client.get("/api/paper/arXiv:1412.6980/pdf")
    assert response.status_code == 200
    assert response.mimetype == "application/pdf"
    assert response.data == b"%PDF-1.7 fake"
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert seen["ref"] == "1412.6980"
    response.close()


def test_paper_pdf_says_why_there_is_none(client, monkeypatch):
    monkeypatch.setattr(graph_routes.pdf_service, "paper_pdf_url", lambda ref, provider: None)
    response = client.get("/api/paper/abc123/pdf")
    assert response.status_code == 404
    assert "no open-access PDF" in response.json["error"]

    monkeypatch.setattr(
        graph_routes.pdf_service, "paper_pdf_url", lambda ref, provider: "https://journal.example/p.pdf"
    )

    def refuse(url):
        raise graph_routes.pdf_service.PdfError("blocked")

    monkeypatch.setattr(graph_routes.pdf_service, "fetch_pdf", refuse)
    response = client.get("/api/paper/abc123/pdf")
    assert response.status_code == 502


def test_pdf_contents_are_a_nicety_that_never_errors(client, monkeypatch):
    monkeypatch.setattr(graph_routes.pdf_service, "paper_pdf_url", lambda ref, provider: "https://x/p.pdf")
    entries = [{"title": "1 Introduction", "level": 1, "page": 1}]
    monkeypatch.setattr(
        graph_routes.pdf_service, "get_pdf_contents", lambda url: {"source": "headings", "entries": entries}
    )
    assert client.get("/api/paper/1412.6980/pdf-contents").json == {"source": "headings", "entries": entries}

    def boom(url):
        raise RuntimeError("no pdf extra")

    monkeypatch.setattr(graph_routes.pdf_service, "get_pdf_contents", boom)
    response = client.get("/api/paper/1412.6980/pdf-contents")
    assert response.status_code == 200
    assert response.json == {"source": "none", "entries": []}


def test_cited_papers_are_a_nicety_that_never_errors(client, monkeypatch):
    papers = {"bib.bib2": {"id": "nmt", "title": "Neural Machine Translation by Jointly Learning to Align and Translate"}}
    seen = []

    def get_citations(ref, provider):
        seen.append((ref, provider))
        return papers

    monkeypatch.setattr(graph_routes.reader_service, "get_citations", get_citations)
    assert client.get("/api/paper/1706.03762v7/cited?provider=openalex").json == {"papers": papers}
    assert seen == [("1706.03762", "openalex")]
    # Not on arXiv: nothing to match, and nothing asked.
    assert client.get("/api/paper/abc123def/cited").json == {"papers": {}}

    def boom(ref, provider):
        raise TimeoutError("S2 down")

    monkeypatch.setattr(graph_routes.reader_service, "get_citations", boom)
    response = client.get("/api/paper/1706.03762/cited")
    assert response.status_code == 200
    assert response.json == {"papers": {}}


def test_pdf_passage_reads_a_highlight_from_where_it_sits(client, monkeypatch, tmp_path):
    """v8.45.0: the Reader sends a PDF highlight's rectangles; the words come
    back in reading order, snapped to their lines."""
    seen = {}
    monkeypatch.setattr(graph_routes.optional, "available", lambda extra: True)
    monkeypatch.setattr(graph_routes.pdf_service, "paper_pdf_url", lambda ref, provider: "https://x/p.pdf")
    monkeypatch.setattr(graph_routes.pdf_service, "fetch_pdf", lambda url: tmp_path / "p.pdf")

    def fake_passage(path, places):
        seen["places"] = places
        return {"text": "the words", "places": places}

    monkeypatch.setattr(graph_routes.pdf_passages, "passage_at", fake_passage)
    places = [{"page": 2, "rects": [[1, 2, 3, 4]]}]
    response = client.post("/api/paper/1412.6980/pdf-passage", json={"places": places + ["junk"]})
    assert response.json == {
        "text": "the words",
        "places": [{"page": 2, "rects": [[1.0, 2.0, 3.0, 4.0]]}],
        "labels": [],
        # The fake PDF can't be checked for pictures: that only means no ✦.
        "pictured": False,
    }
    assert seen["places"] == [{"page": 2, "rects": [[1.0, 2.0, 3.0, 4.0]]}]


def test_pdf_passage_reads_a_drag_from_its_two_ends(client, monkeypatch, tmp_path):
    """v8.45.0: the Reader sends where the drag began and ended; the words
    between come back in reading order."""
    seen = {}
    monkeypatch.setattr(graph_routes.optional, "available", lambda extra: True)
    monkeypatch.setattr(graph_routes.pdf_service, "paper_pdf_url", lambda ref, provider: "https://x/p.pdf")
    monkeypatch.setattr(graph_routes.pdf_service, "fetch_pdf", lambda url: tmp_path / "p.pdf")

    def fake_between(path, start, end):
        seen["ends"] = (start, end)
        return {"text": "every word between", "places": []}

    monkeypatch.setattr(graph_routes.pdf_passages, "passage_between", fake_between)
    span = {"start": {"page": 3, "left": 55, "top": 670}, "end": {"page": 3, "left": 445, "top": 453}}
    response = client.post("/api/paper/1801.01290/pdf-passage", json={"span": span})
    assert response.json == {"text": "every word between", "places": [], "labels": [], "pictured": False}
    assert seen["ends"] == ({"page": 3, "left": 55.0, "top": 670.0}, {"page": 3, "left": 445.0, "top": 453.0})


def test_pdf_passage_and_find_are_niceties_that_never_error(client, monkeypatch):
    monkeypatch.setattr(graph_routes.optional, "available", lambda extra: False)
    places = [{"page": 1, "rects": [[1, 2, 3, 4]]}]
    nothing = {"text": "", "places": [], "labels": [], "pictured": False}
    assert client.post("/api/paper/x/pdf-passage", json={"places": places}).json == nothing
    assert client.post("/api/paper/x/pdf-find", json={"quotes": ["a b c d"]}).json == {"found": [[]], "labelled": []}

    monkeypatch.setattr(graph_routes.optional, "available", lambda extra: True)
    monkeypatch.setattr(graph_routes.pdf_service, "paper_pdf_url", lambda ref, provider: "https://x/p.pdf")

    def refuse(url):
        raise graph_routes.pdf_service.PdfError("blocked")

    monkeypatch.setattr(graph_routes.pdf_service, "fetch_pdf", refuse)
    assert client.post("/api/paper/x/pdf-passage", json={"places": places}).json == nothing
    assert client.post("/api/paper/x/pdf-find", json={"quotes": ["a", 3]}).json == {"found": [[]], "labelled": []}
    assert client.post("/api/paper/x/pdf-find", json={}).json == {"found": [], "labelled": []}


def test_pdf_find_answers_one_list_of_places_per_quote(client, monkeypatch, tmp_path):
    monkeypatch.setattr(graph_routes.optional, "available", lambda extra: True)
    monkeypatch.setattr(graph_routes.pdf_service, "paper_pdf_url", lambda ref, provider: "https://x/p.pdf")
    monkeypatch.setattr(graph_routes.pdf_service, "fetch_pdf", lambda url: tmp_path / "p.pdf")
    found = [[{"page": 3, "rects": [[1, 2, 3, 4]]}], []]
    monkeypatch.setattr(graph_routes.pdf_passages, "find_quotes", lambda path, quotes: found)
    response = client.post("/api/paper/x/pdf-find", json={"quotes": ["one quote", "another"]})
    assert response.json == {"found": found, "labelled": []}


def test_pdf_find_and_passage_speak_labels(client, monkeypatch, tmp_path):
    """v8.48.0: the PDF answers by the labels both views share."""
    monkeypatch.setattr(graph_routes.optional, "available", lambda extra: True)
    monkeypatch.setattr(graph_routes.pdf_service, "paper_pdf_url", lambda ref, provider: "https://x/p.pdf")
    monkeypatch.setattr(graph_routes.pdf_service, "fetch_pdf", lambda url: tmp_path / "p.pdf")
    floats = [{"kind": "figure", "page": 6, "caption": "Figure 1. Curves.", "region": [1, 2, 3, 4]}]
    monkeypatch.setattr(graph_routes.pdf_service, "get_pdf_floats", lambda url: {"floats": floats})
    monkeypatch.setattr(graph_routes.pdf_passages, "find_quotes", lambda path, quotes: [[] for _ in quotes])
    seen = {}

    contents = [{"title": "6 Conclusion", "level": 1, "page": 8, "top": 292}]
    monkeypatch.setattr(graph_routes.pdf_service, "get_pdf_contents", lambda url: {"entries": contents})

    def fake_label_places(path, given, labels, sections):
        seen["floats"], seen["labels"], seen["contents"] = given, labels, sections
        return [[{"page": 6, "rects": [[1, 2, 3, 4]]}]]

    monkeypatch.setattr(graph_routes.pdf_passages, "label_places", fake_label_places)
    response = client.post("/api/paper/x/pdf-find", json={"quotes": ["q"], "labels": ["Figure 1"]})
    assert response.json == {"found": [[]], "labelled": [[{"page": 6, "rects": [[1, 2, 3, 4]]}]]}
    assert seen == {"floats": floats, "labels": ["Figure 1"], "contents": contents}

    box = [{"page": 6, "rects": [[1.0, 2.0, 3.0, 4.0]]}]
    monkeypatch.setattr(graph_routes.pdf_passages, "passage_at", lambda path, places: {"text": "", "places": []})
    monkeypatch.setattr(
        graph_routes.pdf_passages, "labels_in", lambda path, given, places: ["Figure 1"] if places == box else []
    )
    # A box with no words (a figure) still reaches its label, by its own rectangle.
    monkeypatch.setattr(graph_routes.pdf_passages, "pictured_in", lambda path, places: places == box)
    response = client.post("/api/paper/x/pdf-passage", json={"places": box})
    # v10.11.0: a box over a picture says so, for the Reader's ✦.
    assert response.json == {"text": "", "places": [], "labels": ["Figure 1"], "pictured": True}


def test_the_readers_pdf_routes_serve_a_library_source(client, monkeypatch, tmp_path):
    """The library's viewer (v9.31.0) reads a book through the Reader's PDF
    routes as ``source:<id>``; an unknown one is a 404, not a lookup."""
    from curious_astronaut.services.sources import store

    (tmp_path / "abc123.pdf").write_bytes(b"%PDF-1.4 a book")
    monkeypatch.setattr(store, "pdf_path", lambda source_id: tmp_path / f"{source_id}.pdf")
    served = client.get("/api/paper/source:abc123/pdf")
    assert served.status_code == 200 and served.data.startswith(b"%PDF")
    assert client.get("/api/paper/source:nope/pdf").status_code == 404


def test_a_pinned_figure_is_served_for_good(client):
    """v9.56.0: a cited figure's pinned link serves its PNG, cacheable forever,
    and nothing that isn't a pinned figure's digest reaches a file."""
    from curious_astronaut.storage import figures

    link = figures.pin(b"\x89PNG\r\n\x1a\npinned")
    response = client.get(link)
    assert response.status_code == 200
    assert response.mimetype == "image/png"
    assert response.data == b"\x89PNG\r\n\x1a\npinned"
    assert "immutable" in response.headers["Cache-Control"]
    response.close()
    assert client.get("/api/figures/" + "0" * 64).status_code == 404
    assert client.get("/api/figures/not-a-digest").status_code == 404


def test_pdf_figures_list_a_papers_mined_figures_with_their_images(client, monkeypatch):
    """v10.15.0: the PDF view's ✦ marks each figure; tables and algorithms
    get none, and each figure names the image its ✦ sends."""
    monkeypatch.setattr(graph_routes.optional, "available", lambda extra: True)
    monkeypatch.setattr(graph_routes.pdf_service, "paper_pdf_url", lambda ref, provider: "https://arxiv.org/pdf/1")
    mined = {
        "token": "tok",
        "floats": [
            {"kind": "table", "page": 1, "caption": "Table 1: Scores", "region": [1, 2, 3, 4]},
            {"kind": "figure", "page": 2, "caption": "Figure 3: The net.", "region": [10, 20, 300, 200]},
        ],
    }
    monkeypatch.setattr(graph_routes.pdf_service, "get_pdf_floats", lambda url: mined)
    data = client.get("/api/paper/1706.03762/pdf-figures").get_json()
    assert data == {
        "figures": [
            {"page": 2, "region": [10, 20, 300, 200], "label": "Figure 3", "image": "/api/pdf_figure/tok/1"}
        ]
    }


def test_pdf_figures_of_a_library_source_come_from_its_finder(client, monkeypatch):
    monkeypatch.setattr(
        graph_routes.sources_figures,
        "known_figures",
        lambda source_id: [(4, 1, {"caption": "Figure 2.1: Bandits", "region": [1, 2, 3, 4]})],
    )
    data = client.get("/api/paper/source:abc/pdf-figures").get_json()
    assert data["figures"] == [
        {"page": 4, "region": [1, 2, 3, 4], "label": "Figure 2.1", "image": "/api/sources/abc/page/4/figure/1"}
    ]


def test_pdf_figures_are_empty_on_any_failure(client, monkeypatch):
    def broken(source_id):
        raise RuntimeError("boom")

    monkeypatch.setattr(graph_routes.sources_figures, "known_figures", broken)
    assert client.get("/api/paper/source:abc/pdf-figures").get_json() == {"figures": []}
