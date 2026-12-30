"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The tutor: live traces and discoveries while it works, streamed answer
tokens from the structured output, cited as reads + named indices, budget
exhaustion steering, and the library-gated source tool.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json

from pydantic_ai import BinaryContent
from pydantic_ai.models.function import DeltaToolCall, FunctionModel
from pydantic_ai.profiles import ModelProfile

from curious_astronaut.agents import events
from curious_astronaut.agents.orchestrators import researcher
from curious_astronaut.agents.orchestrators.researcher import config as researcher_config
from curious_astronaut.agents.workers.search import papers as papers_worker
from curious_astronaut.agents.workers.search import web as web_worker
from curious_astronaut.services.graph import Node


def make_node(node_id: str, title: str, **overrides) -> Node:
    fields = dict(
        id=node_id,
        arxiv_id=None,
        title=title,
        abstract=None,
        tldr=None,
        year=2015,
        month=None,
        pub_date=None,
        citation_count=100,
        authors=None,
        url=f"https://example.org/{node_id}",
        rels=["reference"],
        is_seed=False,
    )
    fields.update(overrides)
    return Node(**fields)


SEED = make_node("seed01", "Playing Atari with Deep RL", is_seed=True, rels=[],
                 arxiv_id="1312.5602", abstract="We present DQN.", tldr="DQN works.")
NODES = [
    SEED,
    make_node("node02", "Q-learning", year=1992, abstract="Q-learning proof.", tldr="Q converges."),
    make_node("node03", "TD Learning", year=1988, abstract="TD intro."),
]


def scripted(*turns, seen: dict | None = None) -> FunctionModel:
    """A model that streams the given tool calls, one `turns` entry per model
    request. Each entry is [(tool_name, args_json_chunks), ...]."""
    state = {"turn": 0}

    async def stream(messages, info):
        if seen is not None:
            seen.setdefault("turns", []).append(messages)
            seen["tools"] = [tool.name for tool in info.function_tools]
            seen["tool_defs"] = {tool.name: tool for tool in info.function_tools}
        calls = turns[state["turn"]]
        state["turn"] += 1
        for index, (name, chunks) in enumerate(calls):
            yield {index: DeltaToolCall(name=name, json_args=chunks[0])}
            for chunk in chunks[1:]:
                yield {index: DeltaToolCall(json_args=chunk)}

    return FunctionModel(stream_function=stream)


def final(text: str, cited: list[int], kind: str = "answered") -> tuple[str, list[str]]:
    """One scripted final_result call.

    ``kind`` defaults to ``answered``; the tests that exercise the
    look-before-you-answer guard set it explicitly.
    """
    return ("final_result", [json.dumps({"kind": kind, "text": text, "cited": cited})])


def stub_scout(monkeypatch, found=None, summary="nothing new"):
    """Swap the paper scout for a fixed result.

    The researcher's dependency is the *worker*, not the provider call two
    levels down — stubbing `traversal.search` would leave a real scout agent
    running (and, with model requests barred, failing) in between.

    Args:
        monkeypatch: The test's monkeypatch fixture.
        found: Raw provider node dicts the scout "found"; empty by default.
        summary: The scout's own note about the search.
    """

    async def fake_scout(need, provider, known_ids, **filters):
        return papers_worker.ScoutResult(found=list(found or []), summary=summary, queries=[need])

    monkeypatch.setattr(researcher.tools.papers, "scout", fake_scout)


def stub_web(monkeypatch, sources=(), summary="nothing on the web", paper_leads=()):
    """Swap the web scout for a fixed result.

    Args:
        monkeypatch: The test's monkeypatch fixture.
        sources: WebSource models the scout "found".
        summary: The scout's own note.
        paper_leads: Titles of paper pages the scout set aside.
    """

    async def fake_scout(need):
        return web_worker.WebReport(
            summary=summary, sources=list(sources), paper_leads=list(paper_leads)
        )

    monkeypatch.setattr(researcher.tools.web, "scout", fake_scout)


def run(model, monkeypatch, library=None, **kwargs) -> list:
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: library or [])
    with researcher.agent.override(model=model):
        return list(researcher.answer("why does this work?", SEED, NODES, **kwargs))


def cited_of(out: list) -> events.Cited:
    """The run's single Cited event.

    Args:
        out: The event stream the run produced.

    Returns:
        The Cited event.
    """
    return next(event for event in out if isinstance(event, events.Cited))


def provenance_of(out: list) -> events.Provenance:
    """The run's single Provenance event.

    Args:
        out: The event stream the run produced.

    Returns:
        The Provenance event.
    """
    return next(event for event in out if isinstance(event, events.Provenance))


def test_answer_streams_token_deltas_and_maps_cited(monkeypatch):
    model = scripted(
        [
            (
                "final_result",
                ['{"kind": "answered", "text": "Momentum smooths', ' updates.", "cited": [2]}'],
            )
        ]
    )
    out = run(model, monkeypatch)
    tokens = [event for event in out if isinstance(event, events.Token)]
    assert "".join(token.text for token in tokens) == "Momentum smooths updates."
    assert len(tokens) >= 2  # streamed as the args JSON grew, not one lump
    assert cited_of(out) == events.Cited(node_ids=["node02"])


def test_the_chat_bars_model_pick_reaches_the_factory(monkeypatch):
    """v8.33.0: a conversation's picked model is the one the researcher runs on;
    without a pick, the factory gets None and builds the configured one."""
    asked = []
    real = researcher.main.factory.model_for

    def spy(agent_id, model=None):
        asked.append((agent_id, model))
        return real(agent_id)

    monkeypatch.setattr(researcher.main.factory, "model_for", spy)
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    final = [("final_result", ['{"kind": "answered", "text": "Yes.", "cited": []}'])]
    for pick in ("openai:gpt-test", None):
        with researcher.agent.override(model=scripted(final)):
            list(researcher.answer("why?", SEED, NODES, model=pick))
    assert asked == [("researcher", "openai:gpt-test"), ("researcher", None)]


def test_read_traces_live_and_joins_cited(monkeypatch):
    seen: dict = {}
    model = scripted(
        [("read_paper", ['{"index": 2, "detail": "summary"}'])],
        [final("Q-learning proves convergence.", [3])],
        seen=seen,
    )
    out = run(model, monkeypatch)
    trace = next(event for event in out if isinstance(event, events.ReadTrace))
    # The paper's id and page ride along, so the chip opens it (v9.41.0).
    assert trace == events.ReadTrace(
        ok=True,
        index=2,
        title="Q-learning",
        detail="summary",
        paper="node02",
        url=trace.url,
    )
    assert trace.url
    # The read's text reached the model as the tool result.
    returns = [part for part in seen["turns"][1][-1].parts if part.part_kind == "tool-return"]
    assert "TL;DR: Q converges." in returns[0].content
    # Cited = the paper actually read first, then the one it named.
    assert cited_of(out) == events.Cited(node_ids=["node02", "node03"])


def test_a_rate_limited_read_degrades_instead_of_killing_the_answer(monkeypatch):
    """v9.16.0: an S2 429 while hydrating a discovered paper's abstract escaped
    read_paper and ended the whole answer mid-stream. It now reads as a paper
    whose abstract is unavailable, and the answer still lands."""

    def rate_limited(paper_id):
        raise researcher.tools.s2.S2Error("S2 POST paper/batch: HTTP 429", status=429)

    monkeypatch.setattr(researcher.tools.s2, "get_paper", rate_limited)
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    bare = make_node("bare04", "A discovered paper")  # no abstract, no TL;DR
    seen: dict = {}
    model = scripted(
        [("read_paper", ['{"index": 2, "detail": "summary"}'])],
        [final("Answered anyway.", [])],
        seen=seen,
    )
    with researcher.agent.override(model=model):
        out = list(researcher.answer("why?", SEED, [SEED, bare]))
    returns = [part for part in seen["turns"][1][-1].parts if part.part_kind == "tool-return"]
    assert "Abstract: (unavailable)" in returns[0].content
    assert "rate-limiting" in returns[0].content
    # The chip says the read failed rather than pretending it worked.
    trace = next(event for event in out if isinstance(event, events.ReadTrace))
    assert trace.ok is False
    assert cited_of(out) == events.Cited(node_ids=["bare04"])


def test_expand_discovers_numbers_and_directs_edges(monkeypatch):
    hits = [
        {"node": dict(id="anc01", arxiv_id=None, title="Bellman 1957", abstract=None,
                      tldr=None, year=1957, month=None, pub_date=None,
                      citation_count=50000, authors=None, url="https://example.org/anc01"),
         "influential": True},
        {"node": dict(id="node03", arxiv_id=None, title="TD Learning", abstract=None,
                      tldr=None, year=1988, month=None, pub_date=None,
                      citation_count=1, authors=None, url="https://example.org/node03")},
    ]
    monkeypatch.setattr(
        researcher.tools.traversal, "neighbors",
        lambda paper_id, relation, limit, provider="s2": hits,
    )
    model = scripted(
        [("expand_node", ['{"index": 1, "relation": "references"}'])],
        [final("It rests on Bellman.", [4])],
    )
    out = run(model, monkeypatch)
    trace = next(event for event in out if isinstance(event, events.ExpandTrace))
    assert trace.found == 1  # node03 was already on the graph
    discovery = next(event for event in out if isinstance(event, events.Discovery))
    assert [node.id for node in discovery.nodes] == ["anc01"]
    assert discovery.nodes[0].idx == 4 and discovery.nodes[0].discovered is True
    # reference edges point expanded paper -> neighbor; both hits carry edges.
    assert [(edge.source, edge.target, edge.type) for edge in discovery.edges] == [
        ("seed01", "anc01", "reference"),
        ("seed01", "node03", "reference"),
    ]
    # Only reads record citations; the model named [4] -> the discovered paper.
    assert cited_of(out) == events.Cited(node_ids=["anc01"])


def test_expand_uses_the_selected_provider(monkeypatch):
    """answer(provider=…) reaches the tools: expand_node hops through the chosen
    provider, not always S2."""
    seen: dict = {}

    def fake_neighbors(paper_id, relation, limit, provider="s2"):
        seen["provider"] = provider
        return []

    monkeypatch.setattr(researcher.tools.traversal, "neighbors", fake_neighbors)
    model = scripted(
        [("expand_node", ['{"index": 1, "relation": "references"}'])],
        [final("ok", [])],
    )
    run(model, monkeypatch, provider="openalex")
    assert seen["provider"] == "openalex"


def test_search_sources_offered_only_with_a_library(monkeypatch):
    for library, expected in [
        (None, False),
        ([{"id": "s1", "title": "Deep Learning", "kind": "pdf", "pages": 800}], True),
    ]:
        seen: dict = {}
        model = scripted([final("ok", [], kind="conversational")], seen=seen)
        run(model, monkeypatch, library=library)
        assert ("search_sources" in seen["tools"]) is expected


def test_user_scope_overrides_the_models_source_pick(monkeypatch):
    calls: dict = {}

    def spy(query, **kwargs):
        calls["kwargs"] = kwargs
        return []

    monkeypatch.setattr(researcher.tools.retrieval, "search", spy)
    library = [
        {"id": "s1", "title": "Deep Learning", "kind": "pdf", "pages": 800},
        {"id": "s2", "title": "RL Book", "kind": "pdf", "pages": 500},
    ]
    model = scripted(
        [("search_sources", ['{"query": "momentum", "source": 1}'])],
        [final("Not in your sources.", [])],
    )
    run(model, monkeypatch, library=library, source_ids=["s2"])
    assert calls["kwargs"]["source_ids"] == ["s2"]  # the model asked for s1; scope wins


def test_unticking_your_only_source_takes_the_tool_away(monkeypatch):
    """The far end of the picker's None button, for the case that motivated
    showing the picker at one source at all (v7.2.0).

    An empty scope must not merely make retrieval return nothing — it has to
    remove `search_sources` from the tool list, so the model can't spend a step
    being refused and, more importantly, the coverage guard stops counting a
    library the reader has just excluded."""
    seen: dict = {}
    model = scripted([final("From the papers alone: [1].", [1])], seen=seen)
    out = run(
        model,
        monkeypatch,
        library=[{"id": "s1", "title": "My Only Book", "kind": "pdf", "pages": 300}],
        source_ids=[],
    )
    assert "search_sources" not in seen["tools"]
    # Not bounced for skipping the library, and reported as having none.
    text = "".join(event.text for event in out if isinstance(event, events.Token))
    assert text == "From the papers alone: [1]."
    assert provenance_of(out).had_library is False


def test_step_budget_steers_the_model_to_answer(monkeypatch):
    monkeypatch.setitem(researcher_config.BUDGETS, "max_steps", 1)
    seen: dict = {}
    model = scripted(
        [
            ("read_paper", ['{"index": 2, "detail": "summary"}']),
            ("read_paper", ['{"index": 3, "detail": "summary"}']),
        ],
        [final("Answering with what I have.", [])],
        seen=seen,
    )
    out = run(model, monkeypatch)
    traces = [event for event in out if isinstance(event, events.ReadTrace)]
    assert [trace.ok for trace in traces] == [True, False]
    returns = [part for part in seen["turns"][1][-1].parts if part.part_kind == "tool-return"]
    assert researcher.tools.STEPS_EXHAUSTED in returns[1].content


def test_search_budget_exhausted_is_distinguished_from_an_error(monkeypatch):
    monkeypatch.setitem(researcher_config.BUDGETS, "searches", 1)
    stub_scout(monkeypatch)
    model = scripted(
        [
            ("find_papers", ['{"need": "momentum methods"}']),
            ("find_papers", ['{"need": "second order optimizers"}']),
        ],
        [final("Answering with what I have.", [])],
    )
    out = run(model, monkeypatch)
    # Pending traces are filtered out: this test is about the *outcomes*, and
    # each search now also announces itself before it starts.
    traces = [
        event for event in out if isinstance(event, events.SearchTrace) and not event.pending
    ]
    assert [(trace.ok, trace.reason) for trace in traces] == [
        (True, None),
        (False, "budget_exhausted"),
    ]


def test_show_figure_attaches_with_proxy_url_and_slot(monkeypatch):
    monkeypatch.setattr(
        researcher.tools.figures_mod,
        "get_figures",
        lambda arxiv_id: {"figures": [{"image": "https://ar5iv.org/f1.png", "caption": "The net"}]},
    )
    model = scripted(
        [("show_figure", ['{"index": 1, "figure": 1}'])],
        [final("As the figure shows. <<FIG 1>>", [1])],
    )
    out = run(model, monkeypatch)
    figure = next(event for event in out if isinstance(event, events.Figure))
    assert figure.image == "/api/figure_proxy?src=https%3A%2F%2Far5iv.org%2Ff1.png"
    assert figure.slot == 1 and figure.title == "Playing Atari with Deep RL"
    # Its credit leads to the paper, as a lesson image's does.
    assert figure.link == "https://arxiv.org/abs/1312.5602"
    # And its paper's id, for the link to open its Reader when it has a thread.
    assert figure.paper == "seed01"
    assert figure.provider == "s2"  # opens under the provider it's an id of (v9.68.0)
    trace = next(event for event in out if isinstance(event, events.FigureTrace))
    assert trace.ok is True


def test_show_source_figure_attaches_a_library_figure(monkeypatch):
    """The library twin of show_figure: page-addressed, image served by the
    sources figure route, no numbered-paper index."""
    monkeypatch.setattr(
        researcher.tools.library_figures.source_figures.store,
        "get_source",
        lambda source_id: {"id": source_id, "title": "My Textbook", "kind": "pdf", "pages": 300},
    )
    monkeypatch.setattr(
        researcher.tools.library_figures.source_figures,
        "get_source_figures",
        lambda source_id: {
            "available": True,
            "floats": [
                {"kind": "table", "page": 3, "caption": "Table 1: Setup.", "region": [0, 0, 1, 1]},
                {"kind": "figure", "page": 12, "caption": "Figure 3.1: Backprop.",
                 "region": [0, 0, 1, 1]},
            ],
        },
    )
    library = [{"id": "src1", "title": "My Textbook", "kind": "pdf", "pages": 300}]
    model = scripted(
        [("search_sources", ['{"query": "x"}'])],
        [("show_source_figure", ['{"source": 1, "page": 12}'])],
        [final("See the book's figure. <<FIG 1>>", [])],
    )
    out = run(model, monkeypatch, library=library)
    figure = next(event for event in out if isinstance(event, events.Figure))
    # The first figure on page 12, addressed by page and position (v9.64.0).
    assert figure.image == "/api/sources/src1/page/12/figure/1"
    assert figure.index is None and figure.title == "My Textbook"
    # The designation splits off as `label`; the caption keeps the rest.
    assert figure.label == "Figure 3.1" and figure.caption == "Backprop."
    # Its credit leads to the book at the figure's page (the library viewer).
    # …with its box, for the viewer to light (v9.67.0).
    assert figure.link == "/api/sources/src1/pdf#page=12&box=0.0,0.0,1.0,1.0"
    trace = next(event for event in out if isinstance(event, events.FigureTrace))
    assert trace.ok is True and trace.index is None


def test_show_source_figure_wrong_page_reports_figure_pages(monkeypatch):
    monkeypatch.setattr(
        researcher.tools.library_figures.source_figures.store,
        "get_source",
        lambda source_id: {"id": source_id, "title": "My Textbook", "kind": "pdf", "pages": 300},
    )
    monkeypatch.setattr(
        researcher.tools.library_figures.source_figures,
        "get_source_figures",
        lambda source_id: {
            "available": True,
            "floats": [
                {"kind": "figure", "page": 12, "caption": "Figure 3.1.", "region": [0, 0, 1, 1]},
            ],
        },
    )
    library = [{"id": "src1", "title": "My Textbook", "kind": "pdf", "pages": 300}]
    seen: dict = {}
    model = scripted(
        [("search_sources", ['{"query": "x"}'])],
        [("show_source_figure", ['{"source": 1, "page": 5}'])],
        [final("No figure then.", [])],
        seen=seen,
    )
    out = run(model, monkeypatch, library=library)
    trace = next(event for event in out if isinstance(event, events.FigureTrace))
    assert trace.ok is False
    assert not any(isinstance(event, events.Figure) for event in out)


def test_show_source_figure_gated_on_the_library(monkeypatch):
    """No library, no tool — same prepare gate as search_sources."""
    seen: dict = {}
    model = scripted([final("done", [], kind="conversational")], seen=seen)
    run(model, monkeypatch, library=None)
    assert "show_source_figure" not in seen["tools"]

    seen_with: dict = {}
    model = scripted([final("done", [], kind="conversational")], seen=seen_with)
    run(model, monkeypatch, library=[{"id": "s", "title": "T", "kind": "pdf", "pages": 1}])
    assert "show_source_figure" in seen_with["tools"]


def test_library_index_precedes_the_prose(monkeypatch):
    """The [Sn] map is emitted before any token, so a marker renders as a real
    title while the answer is still streaming (not after it lands, like Cited).
    """
    library = [
        {"id": "src1", "title": "My Textbook", "kind": "pdf", "pages": 300},
        {"id": "src2", "title": "A Web Page", "kind": "url"},
    ]
    model = scripted([final("Grounded [S1, p.12].", [], kind="conversational")])
    out = run(model, monkeypatch, library=library)
    assert out[0] == events.SourceRefs(
        refs={
            "1": events.SourceRef(source_id="src1", title="My Textbook"),
            "2": events.SourceRef(source_id="src2", title="A Web Page"),
        }
    )


def test_no_library_index_without_a_library(monkeypatch):
    out = run(scripted([final("ok", [])]), monkeypatch, library=None)
    assert not any(isinstance(event, events.SourceRefs) for event in out)


def test_prompt_numbers_the_library_and_hides_ids(monkeypatch):
    seen: dict = {}
    library = [{"id": "src-hex-id", "title": "My Textbook", "kind": "pdf", "pages": 300}]
    run(
        scripted([final("ok", [], kind="conversational")], seen=seen),
        monkeypatch,
        library=library,
    )
    prompt = seen["turns"][0][-1].parts[-1].content
    assert '[S1] "My Textbook" (300pp)' in prompt
    # The id is what the model must never see — an index is the only token it
    # can reproduce exactly (see prompts.source_lines).
    assert "src-hex-id" not in prompt


def test_out_of_range_source_number_comes_back_as_text(monkeypatch):
    """A hallucinated [Sn] is steerable information, never a raise — the house
    rule for every researcher tool."""
    library = [{"id": "src1", "title": "My Textbook", "kind": "pdf", "pages": 300}]
    model = scripted(
        [("search_sources", ['{"query": "momentum", "source": 9}'])],
        # The bad index never reached retrieval, so the guard is still unmet —
        # the model lands this turn conversationally rather than claiming an
        # answer it never looked for.
        [final("Couldn't find it.", [], kind="conversational")],
    )
    out = run(model, monkeypatch, library=library)
    trace = next(
        event
        for event in out
        if isinstance(event, events.SourceSearchTrace) and not event.ok
    )
    assert trace.query == "momentum"


# --- look before you answer -------------------------------------------------
#
# The guard that replaces the librarian's grounding-by-construction. When
# retrieval ran before the model, it could not answer without the passages;
# as a tool it can skip them and answer from memory, which a student would
# reasonably mistake for their own book talking.

LIBRARY = [{"id": "src1", "title": "My Textbook", "kind": "pdf", "pages": 300}]


def test_answering_without_searching_an_available_library_is_retried(monkeypatch):
    monkeypatch.setattr(researcher.tools.retrieval, "search", lambda query, **kwargs: [])
    model = scripted(
        [final("Momentum smooths updates.", [])],  # skipped the library
        [("search_sources", ['{"query": "momentum"}'])],  # bounced, so it looks
        [final("Your library has nothing on it, but: momentum smooths.", [])],
    )
    out = run(model, monkeypatch, library=LIBRARY)
    prose = "".join(event.text for event in out if isinstance(event, events.Token))
    assert prose == "Your library has nothing on it, but: momentum smooths."
    assert provenance_of(out).searches == 1


def test_the_retried_answer_never_reaches_the_stream(monkeypatch):
    """The rejected attempt must not stream and then be replaced on screen —
    prose is withheld until the attempt is known-good (see `_doomed`)."""
    monkeypatch.setattr(researcher.tools.retrieval, "search", lambda query, **kwargs: [])
    model = scripted(
        [final("WRONG: answered from memory.", [])],
        [("search_sources", ['{"query": "q"}'])],
        [final("Right answer.", [])],
    )
    out = run(model, monkeypatch, library=LIBRARY)
    prose = "".join(event.text for event in out if isinstance(event, events.Token))
    assert "WRONG" not in prose
    assert prose == "Right answer."


def test_an_empty_search_satisfies_the_guard(monkeypatch):
    """The rule is that the library was *consulted*, not that it helped —
    otherwise an empty library would make every answer unreachable."""
    monkeypatch.setattr(researcher.tools.retrieval, "search", lambda query, **kwargs: [])
    model = scripted(
        [("search_sources", ['{"query": "momentum"}'])],
        [final("Nothing in your library covers it.", [])],
    )
    out = run(model, monkeypatch, library=LIBRARY)
    assert "Nothing in your library" in "".join(
        event.text for event in out if isinstance(event, events.Token)
    )
    provenance = provenance_of(out)
    assert provenance.searches == 1 and provenance.passages == 0


def test_a_conversational_turn_never_searches(monkeypatch):
    """Saying hello is not a research question. This is the whole point of the
    ticket: the librarian searched the student's books to answer "hi"."""

    def explode(query, **kwargs):
        raise AssertionError("a greeting must not search the library")

    monkeypatch.setattr(researcher.tools.retrieval, "search", explode)
    model = scripted([final("Hi! What are you working on?", [], kind="conversational")])
    out = run(model, monkeypatch, library=LIBRARY)
    assert not any(isinstance(event, events.SourceSearchTrace) for event in out)
    assert provenance_of(out).searches == 0


def test_no_library_means_no_guard(monkeypatch):
    """Nothing to look in — search_sources isn't even registered."""
    model = scripted([final("From what I know: momentum smooths.", [])])
    out = run(model, monkeypatch, library=None)
    assert provenance_of(out) == events.Provenance(
        kind="answered", had_library=False, searches=0, passages=0,
        paper_searches=0, cited_sources=0, cited_papers=0,
    )


# --- graph-free mode --------------------------------------------------------


def test_answers_with_no_seed_or_nodes(monkeypatch):
    """The path the librarian used to own — the researcher with an empty
    numbered list."""
    seen: dict = {}
    model = scripted([final("Happy to help.", [], kind="conversational")], seen=seen)
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    with researcher.agent.override(model=model):
        out = list(researcher.answer("what can you do?"))
    prose = "".join(event.text for event in out if isinstance(event, events.Token))
    assert prose == "Happy to help."
    prompt = seen["turns"][0][-1].parts[-1].content
    assert "No citation graph is open" in prompt
    assert "SEED paper" not in prompt


def test_provenance_counts_what_the_prose_cites(monkeypatch):
    monkeypatch.setattr(
        researcher.tools.retrieval,
        "search",
        lambda query, **kwargs: [
            {"source_id": "src1", "source_title": "My Textbook", "page": 12, "text": "Momentum."}
        ],
    )
    model = scripted(
        [("search_sources", ['{"query": "momentum"}'])],
        [final("Your book covers it [S1, p.12], and so does [1].", [1])],
    )
    out = run(model, monkeypatch, library=LIBRARY)
    provenance = provenance_of(out)
    assert provenance.had_library is True
    assert provenance.searches == 1 and provenance.passages == 1
    # Counted off the finished prose, not the model's say-so.
    assert provenance.cited_sources == 1
    assert provenance.cited_papers == 1


def test_paper_refs_resolve_the_markers_the_prose_used(monkeypatch):
    """With no graph the frontend holds no numbered list, so [n] can only be
    resolved server-side — otherwise it renders as dead text."""
    model = scripted([final("As shown in [2], and [9] is out of range.", [])])
    out = run(model, monkeypatch)
    refs = next(event for event in out if isinstance(event, events.PaperRefs)).refs
    assert set(refs) == {"2"}  # the hallucinated index is dropped
    assert refs["2"].node_id == "node02"
    assert refs["2"].title == "Q-learning"


def test_paper_refs_carry_the_backend_that_minted_the_ids(monkeypatch):
    """A node id resolves only in the provider that issued it, so the reference
    carries its own — the click that maps it has nothing else to go on once the
    dropdown has moved on."""
    model = scripted([final("As shown in [2].", [])])
    out = run(model, monkeypatch, provider="openalex")
    refs = next(event for event in out if isinstance(event, events.PaperRefs)).refs
    assert refs["2"].provider == "openalex"


def test_no_paper_refs_when_the_prose_cites_nothing(monkeypatch):
    out = run(scripted([final("No papers needed.", [])]), monkeypatch)
    assert not any(isinstance(event, events.PaperRefs) for event in out)


def test_provenance_carries_the_models_own_classification(monkeypatch):
    """The one self-reported field on Provenance, carried so a `conversational`
    turn that skipped the library can be checked against what it produced —
    the loophole the output guard can't close from the inside."""
    model = scripted([final("The Odyssey is an epic poem.", [], kind="conversational")])
    out = run(model, monkeypatch, library=LIBRARY)
    provenance = provenance_of(out)
    assert provenance.kind == "conversational"
    assert provenance.had_library is True and provenance.searches == 0


def test_provenance_counts_paper_searches_separately(monkeypatch):
    """A trip to Semantic Scholar and an answer written from the model's own
    weights are very different things to report — and were indistinguishable
    until paper searches were counted."""
    stub_scout(monkeypatch)
    model = scripted(
        [("find_papers", ['{"need": "black holes"}'])],
        [final("Nothing turned up; here is what I know.", [])],
    )
    out = run(model, monkeypatch, library=None)
    provenance = provenance_of(out)
    assert provenance.paper_searches == 1
    assert provenance.searches == 0  # library searches stay their own count


#: The shape traversal.search hands back: a full node dict, un-numbered. `url`
#: is a plain str there (never None), which DiscoveredNode enforces. It carries
#: an abstract so a read of it stays offline — a hit with neither abstract nor
#: TL;DR hydrates from the live provider on first read.
FOUND = [
    make_node(
        "new1", "A Very Recent Result", year=2026, url="", abstract="Below threshold, at last."
    ).model_dump(exclude={"rels", "is_seed"})
]


def test_the_scout_finds_the_papers_and_the_researcher_numbers_them(monkeypatch):
    """The division of labour that keeps `[n]` meaningful: the worker returns
    raw provider nodes and the researcher assigns every index, so one agent
    owns the numbered list the prose, the citation resolver and the frontend
    all read."""
    stub_scout(monkeypatch, found=FOUND, summary="Two queries; the first was all landmarks.")
    model = scripted(
        [("find_papers", ['{"need": "what is new in error correction"}'])],
        [final("As shown in [4].", [4])],
    )
    out = run(model, monkeypatch)

    # NODES is three papers long, so the scout's find takes index 4 — assigned
    # here, never by the worker. Since v7.3.0 the numbering is observable
    # through the paper refs rather than through a graph discovery, which is
    # also how the reader reaches it: `[4]` becomes the chip that maps it.
    refs = next(event for event in out if isinstance(event, events.PaperRefs))
    assert refs.refs["4"].node_id == "new1"
    assert refs.refs["4"].title == "A Very Recent Result"
    trace = next(
        event
        for event in out
        if isinstance(event, events.SearchTrace) and not event.pending
    )
    assert trace.ok and trace.found == 1


def test_the_graph_can_only_be_grown_along_a_citation(monkeypatch):
    """v7.5.0: a citation map should be made of citations.

    `expand_node` used to offer a third hop, "similar" — papers related by
    *embedding*, not by an edge anyone wrote. They arrived purple, they arrived
    with edges (so v7.3.0's attach rule didn't touch them), and they claimed a
    relationship the literature never asserted. The capability didn't go
    anywhere: the paper scout hops the same data as a second way to **search**
    (v7.4.0), handing back ordinary papers instead of graph nodes.

    The enforcement is the `CitationHop` type, which is why this test reads the
    *schema* rather than calling the tool: a similar hop isn't refused at
    runtime, it can't be asked for. Widening that Literal back to
    `traversal.Relation` would silently restore the old behaviour and break
    nothing else — this is what notices."""
    seen: dict = {}
    run(scripted([final("Answering.", [])], seen=seen), monkeypatch)
    schema = seen["tool_defs"]["expand_node"].parameters_json_schema
    assert schema["properties"]["relation"]["enum"] == ["references", "citations"]


def test_a_found_paper_is_numbered_but_not_drawn(monkeypatch):
    """The v7.3.0 rule: **the canvas grows only where a new paper attaches to a
    paper already on it.**

    Free-text hits used to arrive as edgeless pink dots floating beside the
    graph — the only way to surface them back when the chat couldn't hand a
    paper back. It can now (a citation seeds its own graph, carrying its
    provider), so a found paper stays in the numbered list until the reader
    promotes it by clicking. Everything else about it is unchanged: it can be
    read, expanded and cited."""
    stub_scout(monkeypatch, found=FOUND)
    model = scripted(
        [("find_papers", ['{"need": "what is new"}'])],
        [("read_paper", ['{"index": 4, "detail": "summary"}'])],  # numbered, so readable
        [final("As shown in [4].", [4])],
    )
    out = run(model, monkeypatch)
    assert not [event for event in out if isinstance(event, events.Discovery)]
    read = next(event for event in out if isinstance(event, events.ReadTrace))
    assert read.ok and read.title == "A Very Recent Result"


def test_expanding_an_undrawn_paper_draws_nothing(monkeypatch):
    """The same rule, and the reason it's one rule rather than a special case
    in `find_papers`.

    An expansion hangs its edges off the paper it expanded. If that paper isn't
    on the canvas, those edges point at a node the frontend hasn't got — and a
    link with a missing endpoint isn't a stray line, it's a d3-force raise that
    takes the whole graph down. So expanding a found paper still numbers its
    neighbours for the model and draws nothing."""
    stub_scout(monkeypatch, found=FOUND)
    monkeypatch.setattr(
        researcher.tools.traversal,
        "neighbors",
        lambda paper_id, relation, limit, provider="s2": [
            {"node": dict(id="anc01", arxiv_id=None, title="Bellman 1957", abstract=None,
                          tldr=None, year=1957, month=None, pub_date=None,
                          citation_count=50000, authors=None, url="https://example.org/anc01")}
        ],
    )
    model = scripted(
        [("find_papers", ['{"need": "what is new"}'])],          # numbers [4], undrawn
        [("expand_node", ['{"index": 4, "relation": "references"}'])],
        [final("It rests on [5].", [5])],
    )
    out = run(model, monkeypatch)
    assert not [event for event in out if isinstance(event, events.Discovery)]
    # ...but the neighbour IS numbered, and reachable through its paper ref.
    refs = next(event for event in out if isinstance(event, events.PaperRefs))
    assert refs.refs["5"].node_id == "anc01"


def test_an_edge_promotes_an_undrawn_paper_onto_the_canvas(monkeypatch):
    """The far side of the rule, and the reason it's phrased as *attaches*
    rather than *came from expand_node*.

    A paper found by search is undrawn for want of an edge. When a later
    expansion of a paper that IS on the canvas turns up that same paper as a
    neighbour, the edge it was missing now exists — so it's drawn, with the
    relation that brought it in appended so it colours as that rather than
    staying search-pink."""
    stub_scout(monkeypatch, found=FOUND)
    monkeypatch.setattr(
        researcher.tools.traversal,
        "neighbors",
        lambda paper_id, relation, limit, provider="s2": [
            {"node": dict(id="new1", arxiv_id=None, title="A Very Recent Result", abstract=None,
                          tldr=None, year=2026, month=None, pub_date=None,
                          citation_count=1, authors=None, url="")}
        ],
    )
    model = scripted(
        [("find_papers", ['{"need": "what is new"}'])],           # numbers [4], undrawn
        [("expand_node", ['{"index": 1, "relation": "citations"}'])],  # [1] is the seed: drawn
        [final("Answering.", [])],
    )
    out = run(model, monkeypatch)
    discovery = next(event for event in out if isinstance(event, events.Discovery))
    (drawn,) = discovery.nodes
    assert drawn.id == "new1" and drawn.idx == 4  # its original number, kept
    # It arrived from find_papers with NO relation — it wasn't on the graph, so
    # it had none — and gains exactly the one that drew it (v7.5.0; it used to
    # carry a `search` rel purely to colour a node that is no longer drawn).
    assert drawn.rels == ["citation"]
    assert [(edge.source, edge.target) for edge in discovery.edges] == [("new1", "seed01")]


def test_a_repeated_need_does_not_re_run_the_scout(monkeypatch):
    """Deduping moved with the query: the researcher writes needs now, not
    query strings, so the visited-set has to key on the need."""
    calls: list[str] = []

    async def counting_scout(need, provider, known_ids, **filters):
        calls.append(need)
        return papers_worker.ScoutResult(found=[], summary="none", queries=[need])

    monkeypatch.setattr(researcher.tools.papers, "scout", counting_scout)
    model = scripted(
        [
            ("find_papers", ['{"need": "recent error correction"}']),
            ("find_papers", ['{"need": "Recent Error Correction"}']),
        ],
        [final("Answering.", [])],
    )
    run(model, monkeypatch)
    assert calls == ["recent error correction"]  # the second was a cache hit


def test_the_web_tool_is_absent_when_its_budget_is_zero(monkeypatch):
    """Zero budget is the web's off switch, and it must remove the tool rather
    than leave one that always refuses — an offered tool that can never work
    wastes a step every time the model reaches for it."""
    seen: dict = {}
    model = scripted([final("Answering.", [])], seen=seen)
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 0)
    run(model, monkeypatch)
    assert "search_web" not in seen["tools"]


def test_the_web_tool_is_offered_when_it_has_a_budget(monkeypatch):
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    stub_web(monkeypatch)
    seen: dict = {}
    model = scripted(
        [("search_web", ['{"need": "did it ship"}'])],
        [final("Answering.", [])],
        seen=seen,
    )
    out = run(model, monkeypatch)
    assert "search_web" in seen["tools"]
    trace = next(event for event in out if isinstance(event, events.WebSearchTrace))
    assert trace.ok and trace.need == "did it ship"


def tool_return(seen: dict, turn: int) -> str:
    """The tool-result text the model saw at the start of a given turn.

    Args:
        seen: The dict `scripted` recorded the model's requests into.
        turn: Which model request to read the incoming tool results from.

    Returns:
        Every tool-return part of that request's last message, joined.
    """
    parts = seen["turns"][turn][-1].parts
    return "\n".join(part.content for part in parts if part.part_kind == "tool-return")


WEB_PAGE = web_worker.WebSource(
    title="Meet Willow", url="https://blog.test/willow", note="the chip announcement"
)


def test_the_web_result_hands_the_search_back_to_the_literature(monkeypatch):
    """The join, and why it lives in the tool result. Measured on real
    transcripts before this shipped: every logged paper search restated the
    user's question at topic level, never once carrying a name the web had
    just supplied. The system prompt asks for the join too, but this is the
    moment the decision is made — the pages are in front of the model, and a
    rule read a thousand tokens earlier competes with everything else there."""
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    stub_web(monkeypatch, sources=[WEB_PAGE])
    seen: dict = {}
    model = scripted(
        [("search_web", ['{"need": "did it ship"}'])],
        [final("It shipped.", [])],
        seen=seen,
    )
    run(model, monkeypatch)
    assert "call find_papers" in tool_return(seen, 1)


def test_the_hand_off_is_withheld_when_no_search_is_left_to_make(monkeypatch):
    """An instruction the model cannot follow is worse than none: it burns a
    step to be refused, and teaches the model that the next one may be fiction
    too."""
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    monkeypatch.setitem(researcher_config.BUDGETS, "searches", 0)
    stub_web(monkeypatch, sources=[WEB_PAGE])
    seen: dict = {}
    model = scripted(
        [("search_web", ['{"need": "did it ship"}'])],
        [final("It shipped.", [])],
        seen=seen,
    )
    run(model, monkeypatch)
    result = tool_return(seen, 1)
    assert "blog.test/willow" in result  # the pages still came back
    assert "find_papers" not in result


def test_answering_without_searching_the_web_is_retried(monkeypatch):
    """Coverage, extended: the guard now spans every available source, not just
    the library. Same shape as the library rule — bounce the substantive answer,
    tell the next attempt what to call."""
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    stub_web(monkeypatch)
    model = scripted(
        [final("Straight from memory.", [])],
        [("search_web", ['{"need": "the actual state of it"}'])],
        [final("Now grounded.", [])],
    )
    out = run(model, monkeypatch)
    text = "".join(event.text for event in out if isinstance(event, events.Token))
    assert text == "Now grounded."  # the bounced attempt never reached the reader


def test_a_spent_step_budget_ends_the_coverage_obligation(monkeypatch):
    """The deadlock this guard walked into, and the reason reachability is
    checked (v7.1.0).

    Observed live: a graph question spent all 12 steps on reads before it ever
    reached the web. `search_web` then refused (step budget), so
    `web_searches_run` stayed 0, so the guard bounced the answer telling it to
    call search_web, so it called search_web, so it was refused... until the
    `UsageLimits` backstop killed the run and the reader got NOTHING — which is
    strictly worse than the ungrounded answer the guard was protecting them
    from. A guard may demand a source the model skipped; it may not demand one
    the model can no longer reach."""
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    monkeypatch.setitem(researcher_config.BUDGETS, "max_steps", 1)
    stub_web(monkeypatch)
    model = scripted(
        [("read_paper", ['{"index": 2, "detail": "summary"}'])],  # spends the only step
        [final("Grounded in what I could reach.", [2])],
    )
    out = run(model, monkeypatch)
    text = "".join(event.text for event in out if isinstance(event, events.Token))
    assert text == "Grounded in what I could reach."  # answered, not bounced
    # ...and the provenance still reports the gap honestly, which is what makes
    # letting the answer through safe.
    assert provenance_of(out).web_searches == 0


def test_a_spent_source_budget_ends_the_library_obligation(monkeypatch):
    """The same rule one budget down — and the library is where it genuinely
    bites, because its two counters can diverge.

    Everywhere else, "budget spent" and "source consulted" move together, so a
    source can't be both unreached and unreachable. `search_sources` charges
    its budget *before* retrieval and counts the consult only *after* it
    returns, so a retrieval that throws spends the budget without satisfying
    the guard. With one source search configured, that left the old guard
    demanding a library the model had no call left to reach."""
    monkeypatch.setitem(researcher_config.BUDGETS, "source_searches", 1)
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 0)

    def explode(query, **kwargs):
        raise RuntimeError("the embedder fell over")

    monkeypatch.setattr(researcher.tools.retrieval, "search", explode)
    model = scripted(
        [("search_sources", ['{"query": "gap engineering"}'])],  # spends it, counts nothing
        [final("Your library is unreachable right now; from the papers: [1].", [1])],
    )
    out = run(model, monkeypatch, library=LIBRARY)
    text = "".join(event.text for event in out if isinstance(event, events.Token))
    assert text.startswith("Your library is unreachable")
    assert provenance_of(out).searches == 0  # honestly reported as never consulted


def test_a_conversational_turn_never_triggers_the_sweep(monkeypatch):
    """The v6.7.0 bug, three times worse: a mandatory sweep on every turn would
    make saying hello search the library, the literature and the web."""
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    seen: dict = {}
    model = scripted([final("Hello!", [], kind="conversational")], seen=seen)
    out = run(model, monkeypatch)
    text = "".join(event.text for event in out if isinstance(event, events.Token))
    assert text == "Hello!"
    assert not [event for event in out if isinstance(event, events.WebSearchTrace)]


def test_the_open_graph_counts_as_consulting_the_literature(monkeypatch):
    """A source already in front of the model is consulted. The graph's papers
    came from the provider, so a question about them must not be bounced for
    failing to re-search the literature it was built from."""
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 0)
    model = scripted([final("Paper [1] covers it.", [1])])
    out = run(model, monkeypatch)  # NODES is non-empty: a graph is open
    text = "".join(event.text for event in out if isinstance(event, events.Token))
    assert text == "Paper [1] covers it."


def test_the_citation_graph_assistant_has_no_paper_search(monkeypatch):
    """v8.28.0: over a graph the graph is the map, and new papers come from
    growing it along citations, so find_papers is taken away rather than left
    to refuse. The prompt says so, since the system prompt describes the tool
    for every chat, and expand_node stays."""
    seen: dict = {}
    model = scripted([final("Paper [1] covers it.", [1])], seen=seen)
    run(model, monkeypatch, paper_search=False)
    assert "find_papers" not in seen["tools"]
    assert "expand_node" in seen["tools"]
    prompt = "".join(
        str(part.content) for part in seen["turns"][0][-1].parts if part.part_kind == "user-prompt"
    )
    assert "This chat has no find_papers" in prompt


def test_without_paper_search_the_web_hands_nothing_off(monkeypatch):
    """The web result's hand-off says "call find_papers"; with no such tool
    that is an instruction the model cannot follow."""
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    stub_web(monkeypatch, sources=[WEB_PAGE])
    seen: dict = {}
    model = scripted(
        [("search_web", ['{"need": "did it ship"}'])],
        [final("It shipped.", [])],
        seen=seen,
    )
    run(model, monkeypatch, paper_search=False)
    assert "find_papers" not in tool_return(seen, 1)


def test_paper_pages_come_back_as_leads_for_find_papers(monkeypatch):
    """v9.60.0: a paper's own page is not a web source. Its title reaches the
    researcher as a lead for the paper search, never as a link to cite."""
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    stub_web(monkeypatch, sources=[WEB_PAGE], paper_leads=["Conformalized Quantile Regression"])
    seen: dict = {}
    model = scripted(
        [("search_web", ['{"need": "conformal prediction for decisions"}'])],
        [final("Answering.", [])],
        seen=seen,
    )
    run(model, monkeypatch)
    result = tool_return(seen, 1)
    assert '- "Conformalized Quantile Regression"' in result
    assert "don't link them" in result
    assert "find it with find_papers" in result


def test_leads_alone_still_reach_the_researcher(monkeypatch):
    """Every page the scout found was a paper: no web sources, but the names
    are still worth passing on."""
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    stub_web(monkeypatch, summary="Only papers.", paper_leads=["Smart Predict, then Optimize"])
    seen: dict = {}
    model = scripted(
        [("search_web", ['{"need": "predict then optimize"}'])],
        [final("Answering.", [])],
        seen=seen,
    )
    run(model, monkeypatch)
    result = tool_return(seen, 1)
    assert "found nothing usable" in result
    assert '- "Smart Predict, then Optimize"' in result


def test_leads_offer_no_find_papers_without_a_search_left(monkeypatch):
    """The same gate as the hand-off: no instruction the model can't follow."""
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    monkeypatch.setitem(researcher_config.BUDGETS, "searches", 0)
    stub_web(monkeypatch, sources=[WEB_PAGE], paper_leads=["Conformalized Quantile Regression"])
    seen: dict = {}
    model = scripted(
        [("search_web", ['{"need": "conformal prediction"}'])],
        [final("Answering.", [])],
        seen=seen,
    )
    run(model, monkeypatch)
    result = tool_return(seen, 1)
    assert '- "Conformalized Quantile Regression"' in result
    assert "find_papers" not in result


def test_a_quick_response_has_no_tools_and_answers_anyway(monkeypatch):
    """v8.30.0: a quick response withholds every tool, so the coverage guard
    must demand nothing: an `answered` turn with a library and the web on, which
    would otherwise be bounced for skipping them, streams as written."""
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    seen: dict = {}
    model = scripted([final("From what I know, it learns Q-values.", [])], seen=seen)
    out = run(model, monkeypatch, library=[{"id": "s1", "title": "RL Book"}], quick=True)
    assert seen["tools"] == []
    text = "".join(event.text for event in out if isinstance(event, events.Token))
    assert text == "From what I know, it learns Q-values."
    prompt = "".join(
        str(part.content) for part in seen["turns"][0][-1].parts if part.part_kind == "user-prompt"
    )
    assert "QUICK RESPONSE" in prompt
    provenance = next(event for event in out if isinstance(event, events.Provenance))
    assert provenance.searches == 0 and provenance.web_searches == 0


def test_a_normal_run_keeps_its_tools(monkeypatch):
    seen: dict = {}
    model = scripted([final("Paper [1] covers it.", [1])], seen=seen)
    run(model, monkeypatch)
    assert {"read_paper", "expand_node", "show_figure"} <= set(seen["tools"])


def test_paper_search_is_on_by_default(monkeypatch):
    seen: dict = {}
    model = scripted([final("Answering.", [])], seen=seen)
    run(model, monkeypatch)
    assert "find_papers" in seen["tools"]


def test_provenance_carries_the_web_counts(monkeypatch):
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    stub_web(
        monkeypatch,
        sources=[web_worker.WebSource(title="Release notes", url="https://x.test", note="v2 shipped")],
    )
    model = scripted(
        [("search_web", ['{"need": "did it ship"}'])],
        [final("It shipped.", [])],
    )
    out = run(model, monkeypatch)
    provenance = provenance_of(out)
    assert provenance.web_searches == 1
    assert provenance.web_pages == 1


def test_a_scout_announces_itself_before_it_runs(monkeypatch):
    """Nothing reaches the stream while a tool executes — `answer` drains the
    deps queue between run events, and a tool call produces none until it
    returns. A scouting run several provider calls deep therefore showed an
    empty panel for its whole duration, which reads as a hang. The pending
    trace rides the tool-CALL event, which arrives before execution."""
    stub_scout(monkeypatch)
    model = scripted(
        [("find_papers", ['{"need": "recent work"}'])],
        [final("Answering.", [])],
    )
    out = run(model, monkeypatch)
    traces = [event for event in out if isinstance(event, events.SearchTrace)]
    assert [(trace.pending, trace.query) for trace in traces] == [
        (True, "recent work"),   # announced, before the scout ran
        (False, "recent work"),  # and reported, after
    ]


def test_a_paper_search_names_the_corpus_it_ran_against(monkeypatch):
    """The chip says "Searching OpenAlex", then "Searched OpenAlex" — and it is
    the event that carries the name, not the dropdown at render time, so a
    turn replayed after the reader switched providers still tells the truth.
    Both the announcement and the report name it: the pending chip is on
    screen for the whole run, and that is when the reader is looking."""
    stub_scout(monkeypatch)
    model = scripted(
        [("find_papers", ['{"need": "recent work"}'])],
        [final("Answering.", [])],
    )
    out = run(model, monkeypatch, provider="openalex")
    traces = [event for event in out if isinstance(event, events.SearchTrace)]
    assert [trace.provider for trace in traces] == ["openalex", "openalex"]


def test_the_chat_bars_filters_reach_the_scout_the_researcher_sends_out(monkeypatch):
    """One set of filters for the whole bar, not one per mode: a reader who
    narrows to 2020+ compsci means it whether they direct-search or ask."""
    seen = {}

    async def recording_scout(need, provider, known_ids, **filters):
        seen.update(filters)
        return papers_worker.ScoutResult(found=[], summary="none", queries=[need])

    monkeypatch.setattr(researcher.tools.papers, "scout", recording_scout)
    model = scripted(
        [("find_papers", ['{"need": "error correction"}'])],
        [final("Answering.", [])],
    )
    run(model, monkeypatch, year_from=2020, year_to=2024, fields=["Computer Science"])
    assert seen == {"year_from": 2020, "year_to": 2024, "fields": ["Computer Science"]}


def test_filters_scope_discovery_and_leave_citation_hops_alone(monkeypatch):
    """Deliberate asymmetry: find_papers goes looking for papers that could be
    anything, expand_node walks edges somebody actually wrote. Filtering a
    reference list by year wouldn't narrow a search — it would hide real
    citations and leave the graph quietly lying about what cites what."""
    seen = {}
    monkeypatch.setattr(
        researcher.tools.traversal, "neighbors",
        lambda node_id, relation, limit, provider: seen.update(
            relation=relation, args=(node_id, limit, provider)
        ) or [],
    )
    model = scripted(
        [("expand_node", ['{"index": 1, "relation": "references"}'])],
        [final("Answering.", [])],
    )
    run(model, monkeypatch, year_from=2020, fields=["Computer Science"])
    # neighbors takes no filter arguments at all — the hop is unfiltered by
    # construction, which is the guarantee this test pins.
    assert seen["relation"] == "references"


def test_a_course_without_paper_search_says_so(monkeypatch):
    """v8.28.0: the course's assistant runs without find_papers, and with no
    graph either there is nothing to number, so the prompt must not promise
    [n] citations from a search it can't make."""
    seen: dict = {}
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    model = scripted([final("ok", [], kind="conversational")], seen=seen)
    with researcher.agent.override(model=model):
        list(researcher.answer("what next?", course="THE COURSE", paper_search=False))
    prompt = seen["turns"][0][-1].parts[-1].content
    assert "no find_papers here" in prompt
    assert "find_papers can find some" not in prompt
    assert "find_papers" not in seen["tools"]


def test_the_paper_being_read_stands_where_the_graph_would(monkeypatch):
    """The Reader's assistant (v8.38.0): graph-free, the paper laid out in the
    prompt, framed as a reading companion, and no paper search."""
    seen: dict = {}
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    model = scripted([final("ok", [], kind="conversational")], seen=seen)
    with researcher.agent.override(model=model):
        list(
            researcher.answer(
                "explain this",
                reading="THE PAPER BEING READ: 'Attention Is All You Need'",
                paper_search=False,
            )
        )
    prompt = seen["turns"][0][-1].parts[-1].content
    assert "reading a research paper in the Reader" in prompt
    # Its quotes are what the Reader lights in the paper (v8.45.0).
    assert "\u27e6the exact words\u27e7" in prompt
    assert "THE PAPER BEING READ: 'Attention Is All You Need'" in prompt
    assert "No citation graph is open" not in prompt
    assert "find_papers" not in seen["tools"]


def test_skylab_frames_the_notebook_and_asks_for_whole_cells(monkeypatch):
    """Skylab's assistant (v9.21.0): graph-free, the note or notebook laid out,
    code changes asked for as whole cells (what Replace and Insert take), no
    paper search, and no Reader framing."""
    seen: dict = {}
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    model = scripted([final("ok", [], kind="conversational")], seen=seen)
    with researcher.agent.override(model=model):
        list(researcher.answer("why does cell 3 fail?", workspace="--- Cell 3 (code) ---", paper_search=False))
    prompt = seen["turns"][0][-1].parts[-1].content
    assert "working in Skylab" in prompt
    # The paper first, and fences that name where each cell goes.
    assert "you have already read it" in prompt and "Don't search the web" in prompt
    assert "```python cell=3 replaces cell 3" in prompt
    assert "```python new after=7 is a new code cell after cell 7" in prompt
    assert "at the end of the notebook" in prompt
    assert "```markdown append" in prompt and "```markdown note" in prompt
    # Code isn't held to the voice's brevity, and never left half-written.
    assert "exempt from keeping answers short" in prompt and "placeholder" in prompt
    # Places in the paper named as it numbers them, so they link into the Reader.
    assert "'Section 4.2', 'Eq. (5)'" in prompt
    # The notebook explains itself, in Markdown cells beside the code.
    assert "```markdown new cell before each code cell" in prompt
    assert "--- Cell 3 (code) ---" in prompt
    assert "reading a research paper in the Reader" not in prompt
    assert "find_papers" not in seen["tools"]


def test_a_pictured_highlight_goes_with_the_question(monkeypatch):
    """v8.45.0: a passage highlighted in the Reader's PDF view is sent as a
    picture beside the prompt, so the model reads an equation off the page."""
    seen: dict = {}
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    model = scripted([final("ok", [], kind="conversational")], seen=seen)
    with researcher.agent.override(model=model):
        list(researcher.answer("explain this", reading="THE PAPER", paper_search=False, images=[b"\x89PNG"]))
    content = seen["turns"][0][-1].parts[-1].content
    assert isinstance(content, list) and "THE PAPER" in content[0]
    assert isinstance(content[1], BinaryContent) and content[1].data == b"\x89PNG"
    assert content[1].media_type == "image/png"

def test_a_course_stands_where_the_graph_would(monkeypatch):
    """The Knowledge Graph's assistant (v8.25.0): graph-free, with the course
    laid out in the prompt and the student told whose assistant this is."""
    seen: dict = {}
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    model = scripted([final("ok", [], kind="conversational")], seen=seen)
    with researcher.agent.override(model=model):
        list(researcher.answer("what next?", course="THE COURSE, on the paper 'DQN':\n- DQN (paper)"))
    prompt = seen["turns"][0][-1].parts[-1].content
    assert "the course's assistant" in prompt
    assert "THE COURSE, on the paper 'DQN'" in prompt
    assert "No citation graph is open" not in prompt


def test_the_course_paper_is_numbered_for_its_figures(monkeypatch):
    """v9.80.0: over a course, the paper is the one numbered paper, and the
    prompt says how to read it and show its figures."""
    seen: dict = {}
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    model = scripted([final("ok", [], kind="conversational")], seen=seen)
    paper = make_node("dqn", "Playing Atari")
    with researcher.agent.override(model=model):
        list(researcher.answer("show the network", course="THE COURSE", nodes=[paper], paper_search=False))
    prompt = seen["turns"][0][-1].parts[-1].content
    assert "The course's paper is the one numbered paper" in prompt
    assert "[1]" in prompt and "Playing Atari" in prompt
    assert "show_figure(index=1" in prompt
    assert "there are no numbered papers" not in prompt
    assert "find_papers" not in seen["tools"]
    assert "show_figure" in seen["tools"] and "read_paper" in seen["tools"]


# --- the course's lessons (v9.71.0) -----------------------------------------

COURSE_ITEMS = [
    researcher.tools.CourseItem(number=1, id="root", title="Playing Atari"),
    researcher.tools.CourseItem(
        number=2, id="q learning", title="Q-learning", lesson="Q-learning learns values."
    ),
    researcher.tools.CourseItem(number=3, id="mdps", title="MDPs"),
]


def ask_course(model, monkeypatch) -> list:
    """Ask the course's assistant, with no library and the web off."""
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    monkeypatch.setitem(researcher.main.BUDGETS, "web_searches", 0)
    with researcher.agent.override(model=model):
        return list(
            researcher.answer(
                "how does Q-learning work?",
                course="THE COURSE",
                course_items=COURSE_ITEMS,
                paper_search=False,
            )
        )


def test_nova_reads_a_lesson_and_the_course_lights_what_it_used(monkeypatch):
    seen: dict = {}
    answer = json.dumps(
        {"kind": "answered", "text": "It learns values.", "cited": [], "concepts": [3, 2, 9]}
    )
    model = scripted(
        [("read_lesson", ['{"concept": 2}'])],
        [("final_result", [answer])],
        seen=seen,
    )
    out = ask_course(model, monkeypatch)
    assert "read_lesson" in seen["tools"]
    # The lesson reached the model whole.
    returned = seen["turns"][1][-1].parts[0].content
    assert "THE LESSON ON Q-learning [C2]" in returned
    assert "Q-learning learns values." in returned
    chip = next(event for event in out if isinstance(event, events.LessonTrace))
    assert chip == events.LessonTrace(ok=True, concept="q learning", title="Q-learning")
    # Lessons read first, then the items named; a number the course lacks drops.
    assert cited_of(out) == events.Cited(node_ids=[], concepts=["q learning", "mdps"])
    assert provenance_of(out).lessons == [events.FoundLesson(id="q learning", title="Q-learning")]


def test_an_unwritten_or_unknown_lesson_is_said_so(monkeypatch):
    model = scripted(
        [("read_lesson", ['{"concept": 3}']), ("read_lesson", ['{"concept": 7}'])],
        [final("ok", [])],
    )
    out = ask_course(model, monkeypatch)
    chips = [event for event in out if isinstance(event, events.LessonTrace)]
    assert chips == [
        events.LessonTrace(ok=False, concept="mdps", title="MDPs"),
        events.LessonTrace(ok=False, concept=None, title=None),
    ]
    assert cited_of(out).concepts == []
    assert provenance_of(out).lessons == []


def test_selected_lessons_are_read_and_ground_the_answer(monkeypatch):
    """v9.71.0: lessons the student picked come in whole, so they count as
    read up front: a chip each (an unwritten one says so), lit, grounding."""
    picked = [
        researcher.tools.CourseItem(number=1, id="root", title="Playing Atari"),
        researcher.tools.CourseItem(
            number=2, id="q learning", title="Q-learning", lesson="Values.", chosen=True
        ),
        researcher.tools.CourseItem(number=3, id="mdps", title="MDPs", chosen=True),
    ]
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    monkeypatch.setitem(researcher.main.BUDGETS, "web_searches", 0)
    with researcher.agent.override(model=scripted([final("ok", [])])):
        out = list(
            researcher.answer("compare", course="THE COURSE", course_items=picked, paper_search=False)
        )
    chips = [event for event in out if isinstance(event, events.LessonTrace)]
    assert chips == [
        events.LessonTrace(ok=True, concept="q learning", title="Q-learning"),
        events.LessonTrace(ok=False, concept="mdps", title="MDPs"),
    ]
    assert cited_of(out).concepts == ["q learning"]
    assert provenance_of(out).lessons == [events.FoundLesson(id="q learning", title="Q-learning")]


def test_the_open_lesson_grounds_an_answer_about_it(monkeypatch):
    """The open lesson is in the prompt whole, never read with the tool: it
    grounds the answer when the answer lists it among its concepts."""
    items = [
        researcher.tools.CourseItem(
            number=1, id="q learning", title="Q-learning", lesson="Values.", open=True
        ),
        researcher.tools.CourseItem(number=2, id="mdps", title="MDPs", lesson="States."),
    ]
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    monkeypatch.setitem(researcher.main.BUDGETS, "web_searches", 0)

    def ask(concepts):
        answer = json.dumps({"kind": "answered", "text": "ok", "cited": [], "concepts": concepts})
        with researcher.agent.override(model=scripted([("final_result", [answer])])):
            return list(
                researcher.answer("explain", course="C", course_items=items, paper_search=False)
            )

    assert [lesson.id for lesson in provenance_of(ask([1])).lessons] == ["q learning"]
    # Named but not open: lit, yet not grounding, since its lesson wasn't read.
    out = ask([2])
    assert provenance_of(out).lessons == []
    assert cited_of(out).concepts == ["mdps"]


def test_read_lesson_is_offered_only_beside_a_course(monkeypatch):
    seen: dict = {}
    run(scripted([final("ok", [], kind="conversational")], seen=seen), monkeypatch)
    assert "read_lesson" not in seen["tools"]


def test_the_numbered_paper_tools_are_offered_only_with_a_paper_numbered(monkeypatch):
    """2026-12-22: a library source's views number no paper, and read_paper(1)
    there could only fail ("Tried paper #1", Patrick)."""
    for nodes, expected in [(NODES, True), ([], False)]:
        seen: dict = {}
        model = scripted([final("ok", [], kind="conversational")], seen=seen)
        monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
        with researcher.agent.override(model=model):
            list(researcher.answer("why?", None if not nodes else SEED, nodes))
        for name in ("read_paper", "expand_node", "show_figure"):
            assert (name in seen["tools"]) is expected, name


# --- what the counts are counting (v9.33.0) ----------------------------------


def test_a_source_search_names_its_sources_grouped(monkeypatch):
    """Three passages from one book are one source read at its pages, not the
    title three times — and a page two passages share is listed once."""
    monkeypatch.setattr(
        researcher.tools.retrieval,
        "search",
        lambda query, **kwargs: [
            {"source_id": "src1", "source_title": "My Textbook", "page": 40, "text": "A."},
            {"source_id": "src1", "source_title": "My Textbook", "page": 12, "text": "B."},
            {"source_id": "src1", "source_title": "My Textbook", "page": 40, "text": "C."},
        ],
    )
    model = scripted(
        [("search_sources", ['{"query": "momentum"}'])],
        [final("See [S1, p.12].", [])],
    )
    out = run(model, monkeypatch, library=LIBRARY)
    trace = next(event for event in out if isinstance(event, events.SourceSearchTrace))
    assert trace.sources == [
        events.FoundSource(
            source=1,
            title="My Textbook",
            passages=3,
            pages=[12, 40],
            # Each passage too, in page order, the better-ranked first on a
            # shared page: what the chip lists and the viewer lights.
            hits=[
                events.FoundPassage(page=12, text="B."),
                events.FoundPassage(page=40, text="A."),
                events.FoundPassage(page=40, text="C."),
            ],
        )
    ]
    # The grounding line's source names the page the answer cited (v9.62.0).
    assert provenance_of(out).sources == [
        events.FoundSource(source=1, title="My Textbook", pages=[12])
    ]


def test_a_paper_search_names_the_papers_it_numbered(monkeypatch):
    stub_scout(monkeypatch, found=FOUND)
    model = scripted(
        [("find_papers", ['{"need": "what is new"}'])],
        [final("As shown in [4].", [4])],
    )
    out = run(model, monkeypatch)
    trace = [event for event in out if isinstance(event, events.SearchTrace)][-1]
    assert trace.papers == [
        events.FoundPaper(node_id="new1", idx=4, title="A Very Recent Result", year=2026)
    ]
    # The grounding line names what the prose cited, by its number.
    assert [(paper.node_id, paper.idx) for paper in provenance_of(out).papers] == [("new1", 4)]


def test_the_web_pages_reach_the_chip_and_the_grounding_line(monkeypatch):
    """Web pages are counted, never cited, so the grounding line lists every
    page the scout came back with — each once, however many runs found it."""
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 2)
    page = web_worker.WebSource(title="Release notes", url="https://x.test", note="v2 shipped")
    stub_web(monkeypatch, sources=[page])
    model = scripted(
        [("search_web", ['{"need": "did it ship"}'])],
        [("search_web", ['{"need": "when did it ship"}'])],
        [final("It shipped.", [])],
    )
    out = run(model, monkeypatch)
    found = events.FoundPage(title="Release notes", url="https://x.test")
    traces = [event for event in out if isinstance(event, events.WebSearchTrace) and event.ok]
    assert all(trace.pages == [found] for trace in traces if not trace.pending)
    assert provenance_of(out).pages == [found]


def test_a_shown_pdf_float_is_pinned_and_an_ar5iv_figure_is_not(monkeypatch):
    """v9.56.0: a PDF float's live link names its place in the mined manifest,
    which a re-mine can renumber, so the answer keeps its pixels instead."""
    from curious_astronaut.agents.orchestrators.researcher import tools

    monkeypatch.setattr(
        tools.pdf_service, "render_figure", lambda token, index: b"\x89PNG" + token.encode()
    )
    floated = {"image": "/api/pdf_figure/tok/2", "caption": "", "token": "tok", "position": 2}
    assert tools._cited_link(floated).startswith("/api/figures/")
    ar5iv = {"image": "/api/figure_proxy?src=x", "caption": ""}
    assert tools._cited_link(ar5iv) == "/api/figure_proxy?src=x"


#: A one-pixel PNG, for a picture sent with a question.
PIXEL = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
    b"\x00\x00\x00\rIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _visualizer_ready(monkeypatch, ready: bool = True) -> None:
    """Say whether the visualizer has a model, for ``make_interactive``'s offer.

    Args:
        monkeypatch: The test's monkeypatch fixture.
        ready: It has one.
    """
    monkeypatch.setattr(
        researcher.main.factory,
        "agent_ready",
        lambda agent_id: ready if agent_id == "visualizer" else True,
    )


def test_make_interactive_rebuilds_a_boxed_picture(monkeypatch):
    """v10.11.0: a picture sent with the question is pinned and handed on."""
    _visualizer_ready(monkeypatch)
    args = {"concept": "Q-learning's update", "brief": "The value curve rising; step the updates."}
    model = scripted(
        [("make_interactive", [json.dumps(args)])],
        [final("It will let you step the updates.", [])],
    )
    out = run(model, monkeypatch, images=[PIXEL])
    visual = next(event for event in out if isinstance(event, events.Visual))
    assert visual.concept == "Q-learning's update"
    assert visual.brief == args["brief"]
    assert visual.figure.startswith("/api/figures/")
    assert visual.label is None and visual.title is None
    assert len(visual.id) == 32


def test_make_interactive_credits_a_chosen_figure(monkeypatch):
    """v10.11.0: a figure card's picture names its figure in the visual."""
    _visualizer_ready(monkeypatch)
    model = scripted(
        [("make_interactive", ['{"concept": "The net", "brief": "Its layers.", "picture": 2}'])],
        [final("Play with it below.", [])],
    )
    out = run(model, monkeypatch, images=[PIXEL, PIXEL], picture_credits={2: ("Figure 3", "A paper")})
    visual = next(event for event in out if isinstance(event, events.Visual))
    assert (visual.label, visual.title) == ("Figure 3", "A paper")


def test_make_interactive_rebuilds_a_shown_figure_with_its_credit(monkeypatch):
    _visualizer_ready(monkeypatch)
    monkeypatch.setattr(
        researcher.tools.figures_mod,
        "get_figures",
        lambda arxiv_id: {"figures": [{"image": "https://ar5iv.org/f1.png", "caption": "Figure 2: The net"}]},
    )
    fetched = []
    monkeypatch.setattr(researcher.tools.reader_figures, "figure_pngs", lambda raw: fetched.append(raw) or [PIXEL])
    model = scripted(
        [("show_figure", ['{"index": 1, "figure": 1}'])],
        [("make_interactive", ['{"concept": "The net", "brief": "Its layers.", "figure": 1}'])],
        [final("<<FIG 1>> Play with it below.", [1])],
    )
    out = run(model, monkeypatch)
    visual = next(event for event in out if isinstance(event, events.Visual))
    assert visual.label == "Figure 2" and visual.title == "Playing Atari with Deep RL"
    assert visual.figure.startswith("/api/figures/")
    assert fetched == [["/api/figure_proxy?src=https%3A%2F%2Far5iv.org%2Ff1.png"]]


def test_make_interactive_says_why_it_cant(monkeypatch):
    _visualizer_ready(monkeypatch)
    seen: dict = {}
    model = scripted(
        [("make_interactive", ['{"concept": "x", "brief": "y"}'])],
        [("make_interactive", ['{"concept": "x", "brief": "y", "figure": 4}'])],
        [final("I couldn't.", [])],
        seen=seen,
    )
    out = run(model, monkeypatch)
    assert not any(isinstance(event, events.Visual) for event in out)
    returns = [
        part.content
        for messages in seen["turns"]
        for message in messages
        for part in getattr(message, "parts", [])
        if getattr(part, "part_kind", "") == "tool-return"
    ]
    assert "No picture came with the question" in returns[0]
    assert "There is no <<FIG 4>>" in returns[-1]


def test_make_interactive_is_offered_only_when_the_visualizer_can_draw(monkeypatch):
    seen: dict = {}
    _visualizer_ready(monkeypatch, ready=False)
    run(scripted([final("ok", [])], seen=seen), monkeypatch)
    assert "make_interactive" not in seen["tools"]
    _visualizer_ready(monkeypatch)
    run(scripted([final("ok", [])], seen=seen), monkeypatch)
    assert "make_interactive" in seen["tools"]
    run(scripted([final("ok", [])], seen=seen), monkeypatch, quick=True)
    assert "make_interactive" not in seen["tools"]


def test_an_answer_written_as_text_streams_after_its_tool_calls():
    # Claude and Gemini write the answer as JSON text (native output), after
    # tool calls in earlier turns; it landed all at once (v10.41.1, docs/bugs/).
    text = "DQN learns to play Atari from pixels, and Q-learning is what it builds on."
    document = json.dumps({"kind": "answered", "text": text, "cited": [1]})
    turns = {"count": 0}

    async def write(_messages, info):
        assert not info.output_tools
        turns["count"] += 1
        if turns["count"] == 1:
            yield "Let me read the paper first."
            yield {1: DeltaToolCall(name="read_paper", json_args='{"index": 1, "detail": "summary"}')}
            return
        for start in range(0, len(document), 8):
            yield document[start : start + 8]

    model = FunctionModel(
        stream_function=write,
        profile=ModelProfile(supports_json_schema_output=True, default_structured_output_mode="native"),
    )
    with researcher.agent.override(model=model):
        tokens = [
            event.text
            for event in researcher.answer("What is DQN?", SEED, NODES)
            if isinstance(event, events.Token)
        ]
    assert turns["count"] == 2
    assert "".join(tokens) == text
    assert len(tokens) > 3
