"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Model-input parts: skill loading, passage rendering, and history
conversion. (Joining the parts into one prompt is PydanticAI's job — agents
pass ``instructions=[SYSTEM_PROMPT, *skills]`` and it joins with blank
lines.)

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import importlib
import pkgutil
from datetime import date
from types import SimpleNamespace

import pytest
from pydantic_ai import Agent
from pydantic_ai.messages import ModelRequest, ModelResponse
from pydantic_ai.models.test import TestModel

from curious_astronaut.agents import events, prompts
from curious_astronaut.services.graph import Node
from curious_astronaut.services.sources import store as sources_store


def test_skill_loads_prompt_ready_markdown():
    assert prompts.skill("teaching-voice").startswith("# Teaching voice")


def test_every_teaching_voice_knows_its_name_is_nova():
    """v9.0.0: the assistant is Nova, so "Hi Nova" is a greeting it answers."""
    assert "Your name is Nova" in prompts.skill("teaching-voice")


def test_unknown_skill_fails_loudly():
    with pytest.raises(FileNotFoundError):
        prompts.skill("no-such-skill")


def make_node(node_id: str, **overrides) -> Node:
    fields = dict(
        id=node_id,
        arxiv_id=None,
        title="A Paper",
        abstract=None,
        tldr=None,
        year=2015,
        month=None,
        pub_date=None,
        citation_count=None,
        authors=None,
        url=f"https://example.org/{node_id}",
        rels=["reference"],
        is_seed=False,
    )
    fields.update(overrides)
    return Node(**fields)


def test_node_lines_numbers_by_position():
    nodes = [
        make_node("a", title="Old Root", year=1988, citation_count=50000, tldr="TD\nlearning."),
        make_node("b", title="No Year", year=None, rels=[]),
    ]
    lines = prompts.node_lines(nodes).splitlines()
    assert lines[0] == "[1] (1988, 50000 citations; reference) Old Root — TD learning."
    assert lines[1] == "[2] (n.d.; ?) No Year"


def test_node_lines_truncates_long_summaries():
    nodes = [make_node("a", abstract="x" * 500)]
    line = prompts.node_lines(nodes)
    assert len(line) < 400 and line.endswith("x")


def test_node_lines_by_era_bands_by_year_keeping_positional_numbers():
    # Oldest-first (as the orchestrator hands them); the numbers still come from
    # list position, so idx_to_id stays valid, and era headers split the range.
    nodes = [
        make_node("a", title="Roots", year=1990),
        make_node("b", title="Middle", year=2004),
        make_node("c", title="Recent", year=2018),
    ]
    lines = prompts.node_lines_by_era(nodes).splitlines()
    # 1990–2018 span, width 10: three era bands, each with its paper beneath.
    assert lines[0].startswith("--- 1990")
    assert lines[1].startswith("[1] (1990")
    assert any(line.startswith("[3] (2018") for line in lines)
    assert sum(line.startswith("---") for line in lines) == 3


def test_node_lines_by_era_falls_back_without_a_range():
    # A single distinct year has nothing to band — plain node_lines, no headers.
    nodes = [make_node("a", year=2015), make_node("b", year=2015)]
    assert prompts.node_lines_by_era(nodes) == prompts.node_lines(nodes)


def test_node_lines_by_era_sorts_undated_nodes_under_their_own_header():
    nodes = [
        make_node("a", title="Dated", year=2000),
        make_node("b", title="Other", year=2010),
        make_node("c", title="Undated", year=None),
    ]
    lines = prompts.node_lines_by_era(nodes).splitlines()
    assert "--- undated ---" in lines
    assert lines[-1].startswith("[3] (n.d.")


def test_idx_to_id_maps_and_ignores_out_of_range():
    nodes = [make_node("a"), make_node("b")]
    assert prompts.idx_to_id(nodes, [2, 1, 99, 0, -3]) == ["b", "a"]


def test_graph_refs_from_text_maps_used_markers_and_ignores_out_of_range():
    nodes = [make_node("a"), make_node("b"), make_node("c")]
    text = "As [1] showed, and later [3] refined it (see also [9], unrelated to [2])."
    # Only referenced, in-range markers; keyed by the number as a string.
    assert prompts.graph_refs_from_text(nodes, text) == {"1": "a", "3": "c", "2": "b"}
    # No markers -> empty map (a lecture beat that names no papers inline).
    assert prompts.graph_refs_from_text(nodes, "Plain prose, no citations.") == {}


def test_graph_refs_from_text_splits_combined_markers():
    nodes = [make_node("a"), make_node("b"), make_node("c")]
    # A combined marker contributes each of its (in-range) indices, mixing
    # comma and bare-space separators; an out-of-range member is dropped.
    assert prompts.graph_refs_from_text(nodes, "Both [1, 3] agree, and [2 9] diverge.") == {
        "1": "a",
        "3": "c",
        "2": "b",
    }


def _library_hits() -> list[dict]:
    """Two passages from two sources, one of them page-less (a web page).

    Returns:
        The passage dicts, as ``services.sources.search`` returns them.
    """
    return [
        {
            "source_id": "src-dl",
            "source_title": "Deep Learning",
            "page": 243,
            "text": "Momentum   helps\nconverge.",
        },
        {
            "source_id": "src-web",
            "source_title": "A Web Page",
            "page": None,
            "text": "Regularization notes.",
        },
    ]


def test_format_passages_tags_the_marker_to_copy():
    hits = _library_hits()
    rendered = prompts.format_passages(hits, prompts.source_order(hits))
    # The tag IS the citation marker — the model copies it rather than
    # rewording a title, and a page-less source drops the page half.
    assert "[S1, p.243] Momentum helps converge." in rendered
    assert "[S2] Regularization notes." in rendered


def test_format_passages_falls_back_to_the_title_when_unnumbered():
    # A surface with no numbered library (nothing can resolve a marker there)
    # still shows the passage, attributed by title — never silently dropped.
    rendered = prompts.format_passages(_library_hits(), [])
    assert "[Deep Learning, p.243] Momentum helps converge." in rendered
    assert "[A Web Page] Regularization notes." in rendered


def test_source_order_dedupes_by_source_first_seen():
    hits = _library_hits() + [
        {"source_id": "src-dl", "source_title": "Deep Learning", "page": 12, "text": "More."}
    ]
    assert prompts.source_order(hits) == [
        {"id": "src-dl", "title": "Deep Learning"},
        {"id": "src-web", "title": "A Web Page"},
    ]


def test_source_lines_numbers_the_library_with_extent():
    lines = prompts.source_lines(
        [
            {"id": "src-dl", "title": "Deep Learning", "pages": 800},
            {"id": "src-web", "title": "A Web Page", "kind": "url"},
            {"id": "src-bare", "title": "No Extent"},
        ]
    )
    assert lines == '[S1] "Deep Learning" (800pp)\n[S2] "A Web Page" (url)\n[S3] "No Extent"'


def test_source_refs_resolves_only_the_markers_used():
    sources = prompts.source_order(_library_hits())
    # S9 is hallucinated and dropped; the page in the marker is ignored here
    # (it rides on the marker, not the map).
    refs = prompts.source_refs(sources, "As shown [S1, p.243] and [S9, p.1] — also [S2].")
    assert refs == {
        "1": {"source_id": "src-dl", "title": "Deep Learning", "pdf": False},
        "2": {"source_id": "src-web", "title": "A Web Page", "pdf": False},
    }


def test_source_refs_flags_a_source_with_a_stored_pdf():
    # A stored PDF makes the marker a link to it; a URL source has none.
    sources_store.pdf_path("src-dl").write_bytes(b"%PDF-1.4")
    refs = prompts.source_refs(prompts.source_order(_library_hits()), "")
    assert refs["1"]["pdf"] is True
    assert refs["2"]["pdf"] is False


def _stored_source(source_id: str, kind: str, origin: str) -> None:
    """Put a bare source row in the library (no chunks, so no embedding needed).

    Args:
        source_id: The row's id.
        kind: ``"pdf"`` or ``"url"``.
        origin: The filename or address it was added from.
    """
    with sources_store.connect() as conn:
        conn.execute(
            "INSERT INTO sources (id, title, kind, origin, pages, n_chunks) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (source_id, source_id, kind, origin, None, 0),
        )


def test_source_refs_link_a_url_source_to_its_page():
    # A web page has no PDF to open; its citation opens the page itself.
    _stored_source("src-web", "url", "https://example.org/diffusion")
    _stored_source("src-dl", "pdf", "deep_learning.pdf")
    refs = prompts.source_refs(prompts.source_order(_library_hits()), "")
    assert refs["2"]["url"] == "https://example.org/diffusion"
    assert "url" not in refs["1"]  # a PDF source's filename is no address


def test_every_source_ref_fits_the_event_it_streams_in():
    # The orchestrators wrap each ref as `events.SourceRef(**ref)`, which
    # forbids unknown fields: a key added here must be added there too.
    _stored_source("src-web", "url", "https://example.org/diffusion")
    sources_store.pdf_path("src-dl").write_bytes(b"%PDF-1.4")
    refs = prompts.source_refs(prompts.source_order(_library_hits()), "")
    wrapped = {key: events.SourceRef(**ref) for key, ref in refs.items()}
    assert wrapped["2"].url == "https://example.org/diffusion"
    assert wrapped["1"].pdf is True


@pytest.mark.parametrize("origin", ["javascript:alert(1)", "file:///etc/passwd", ""])
def test_source_refs_link_only_a_web_address(origin):
    # The address becomes a link's href: nothing but http(s) goes there.
    _stored_source("src-web", "url", origin)
    refs = prompts.source_refs(prompts.source_order(_library_hits()), "")
    assert "url" not in refs["2"]


def test_source_refs_with_no_text_maps_the_whole_library():
    # The up-front emit: no prose exists yet, so every source is resolvable.
    sources = prompts.source_order(_library_hits())
    assert set(prompts.source_refs(sources, "")) == {"1", "2"}


def test_history_converts_turns_and_skips_malformed():
    turns = [
        {"role": "user", "content": "q1"},
        {"role": "assistant", "content": "a1"},
        {"role": "system", "content": "not a chat role"},
        {"role": "user", "content": 42},
        {"content": "no role"},
    ]
    messages = prompts.history(turns)
    assert [type(message) for message in messages] == [ModelRequest, ModelResponse]
    assert prompts.history(None) == []


def _dateless_agents() -> set[int]:
    """Agents allowed to run without ``prompts.today``, by identity (packages
    re-export their agents, so one agent can have several dotted names).

    The router's message agent gets the date appended to its *message*
    instead, because its prompt counts back from "the date given after the
    message".
    """
    from curious_astronaut.agents.orchestrators.router import main as router_main

    return {id(router_main.agent)}


def _every_agent() -> dict[str, Agent]:
    """Every module-level Agent under ``curious_astronaut.agents``, by dotted name."""
    import curious_astronaut.agents as agents_package

    found: dict[str, Agent] = {}
    for module_info in pkgutil.walk_packages(agents_package.__path__, "curious_astronaut.agents."):
        module = importlib.import_module(module_info.name)
        for attribute, value in vars(module).items():
            if isinstance(value, Agent):
                found[f"{module_info.name}.{attribute}"] = value
    return found


def test_today_names_the_current_date():
    assert date.today().isoformat() in prompts.today()


def test_every_agent_is_told_the_date():
    """v9.16.0: an agent that doesn't know the date reads this year's news as
    the future and argues with it — the Millennium Prize answer came back
    "unable to find" while the web scout held the page. Structural, so a new
    agent can't quietly ship without it."""
    agents = _every_agent()
    exempt = _dateless_agents()
    assert len(agents) > 20, "agent discovery found too few agents to trust"
    missing = [
        name
        for name, agent in agents.items()
        if id(agent) not in exempt
        and not any(sourced.instruction is prompts.today for sourced in agent._instructions)
    ]
    assert missing == []


def test_the_date_is_read_on_every_run_not_at_import(monkeypatch):
    """A server left up past midnight must tell the model the new date."""
    from curious_astronaut.agents.orchestrators.router import place

    def instructions_on(day: date) -> str:
        monkeypatch.setattr(prompts, "date", SimpleNamespace(today=lambda: day))
        with place.agent.override(model=TestModel()):
            result = place.agent.run_sync("where does this go?")
        request = result.all_messages()[0]
        assert isinstance(request, ModelRequest)
        return request.instructions or ""

    assert "2031-01-02" in instructions_on(date(2031, 1, 2))
    assert "2031-01-03" in instructions_on(date(2031, 1, 3))


def test_cited_pages_reads_each_sources_pages_off_its_markers():
    """The grounding line's pages (v9.62.0): each page once, ascending, by
    source; a source cited without a page still counts, with none."""
    text = "Per [S2, p.88] and [S1, p.40], again [S2,p.36]; see [S2, p.88] and [S3]."
    assert prompts.cited_pages(text) == {2: [36, 88], 1: [40], 3: []}
    assert prompts.cited_pages("No markers.") == {}


def test_every_agent_that_answers_the_reader_carries_their_skills():
    """The reader's skills reach all of Nova that writes to them: chat,
    lectures, readings and lessons — just before the date, so our own
    prompt's prefix cache survives a skill changing."""
    from curious_astronaut.agents.orchestrators.lecturer import main as lecturer
    from curious_astronaut.agents.orchestrators.lecturer import reading
    from curious_astronaut.agents.orchestrators.researcher import main as researcher
    from curious_astronaut.agents.orchestrators.tutor import main as tutor

    answering = [
        researcher.agent,
        lecturer.agent,
        reading.agent,
        tutor.lesson_agent,
        tutor.synthesis_agent,
        tutor.illustrated_lesson_agent,
        tutor.illustrated_synthesis_agent,
        tutor.fit_agent,
    ]
    for agent in answering:
        parts = [sourced.instruction for sourced in agent._instructions]
        assert parts[-2:] == [prompts.reader_skills, prompts.today]


def test_the_readers_skills_are_read_on_every_run():
    """Switched on or edited, a skill applies to the next question, no restart."""
    from curious_astronaut.agents.orchestrators.lecturer import reading
    from curious_astronaut.services.skills import store

    def instructions() -> str:
        with reading.agent.override(model=TestModel()):
            result = reading.agent.run_sync("read me this")
        request = result.all_messages()[0]
        assert isinstance(request, ModelRequest)
        return request.instructions or ""

    assert "How this reader wants you to work" not in instructions()
    skill = store.create("Answer like a pirate.", name="Pirate")
    assert "Answer like a pirate." in instructions()
    store.set_enabled(skill.id, False)
    assert "Answer like a pirate." not in instructions()
