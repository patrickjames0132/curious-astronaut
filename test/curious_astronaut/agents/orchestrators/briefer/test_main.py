"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The briefer (agents/orchestrators/briefer): the numbered prompt, and the
verification that keeps every citation and theme member a paper it was
given. Scripted models only; no network.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json

from pydantic_ai.messages import ModelResponse, ToolCallPart
from pydantic_ai.models.function import DeltaToolCall, FunctionModel

from curious_astronaut.agents.orchestrators import briefer
from curious_astronaut.agents.orchestrators.briefer import main as briefer_main

TARGET = briefer.Target(title="Playing Atari", since="2026-11-01", until="2026-12-19")

PAPERS = [
    briefer.BriefPaper(id="CorpusId:1", title="Offline DQN", venue="ICML", citation_count=12,
                       pub_date="2026-12-01", tldr="Learns from logged play."),
    briefer.BriefPaper(id="CorpusId:2", title="World models again", relation="related",
                       abstract="A" * 2000),
    briefer.BriefPaper(id="CorpusId:3", title="Atari at scale"),
]


def answer(info, args: dict) -> ModelResponse:
    """A model response that returns ``args`` as the agent's structured output."""
    return ModelResponse(parts=[ToolCallPart(tool_name=info.output_tools[0].name, args=args)])


def test_the_prompt_numbers_the_papers_and_marks_their_kind():
    seen: list[str] = []

    def write(messages, info):
        seen.append(messages[0].parts[-1].content)
        return answer(info, {"summary": "Offline play [1].", "themes": []})

    with briefer_main.brief_agent.override(model=FunctionModel(write)):
        briefer.brief(TARGET, PAPERS)
    prompt = seen[0]
    assert "Window: 2026-11-01 to 2026-12-19" in prompt
    assert "[1] CITES | Offline DQN (2026-12-01, ICML, 12 citations) -- Learns from logged play." in prompt
    # An abstract is cut; a paper with neither says so.
    assert "[2] RELATED | World models again () -- " + "A" * 700 + "\n" in prompt
    assert "[3] CITES | Atari at scale () -- (no summary)" in prompt


def test_citations_and_themes_keep_only_papers_it_was_given():
    def write(messages, info):
        return answer(info, {
            "summary": "Offline play took off [1][9], and world models came back [2].",
            "themes": [
                {"label": "Offline RL", "summary": "From logs.", "paper_numbers": [1, 9]},
                {"label": "Invented", "summary": "None real.", "paper_numbers": [42]},
                {"label": "World models", "summary": "Back.", "paper_numbers": [2, 1]},
            ],
        })

    with briefer_main.brief_agent.override(model=FunctionModel(write)):
        found = briefer.brief(TARGET, PAPERS)
    assert found.summary == "Offline play took off [1], and world models came back [2]."
    assert found.sources == {"1": "CorpusId:1", "2": "CorpusId:2"}
    assert [theme.label for theme in found.themes] == ["Offline RL", "World models"]
    assert found.themes[0].paper_ids == ["CorpusId:1"]
    # A paper is in one theme only: the first that names it.
    assert found.themes[1].paper_ids == ["CorpusId:2"]
    assert found.read == 3


def test_a_stray_citation_before_punctuation_leaves_no_gap():
    draft = briefer.Draft(summary="It moved on [7]. Then [1].", themes=[])
    assert briefer.verify(draft, PAPERS).summary == "It moved on. Then [1]."


def test_themes_are_capped():
    papers = [briefer.BriefPaper(id=f"CorpusId:{index}", title=f"P{index}") for index in range(1, 10)]
    themes = [briefer.DraftTheme(label=f"T{index}", summary="", paper_numbers=[index])
              for index in range(1, 10)]
    found = briefer.verify(briefer.Draft(summary="", themes=themes), papers)
    assert len(found.themes) == briefer.MAX_THEMES


def test_no_papers_is_no_call():
    def never(messages, info):
        raise AssertionError("called the model")

    with briefer_main.brief_agent.override(model=FunctionModel(never)):
        found = briefer.brief(TARGET, [])
    assert found.read == 0 and found.themes == [] and found.summary == ""


def test_the_summary_streams_as_it_is_written_then_the_checked_whole():
    payload = json.dumps({
        "summary": "Offline play took off [1][9], and world models came back [2].",
        "themes": [{"label": "Offline RL", "summary": "From logs.", "paper_numbers": [1]}],
    })

    async def stream(messages, info):
        # A few characters at a time, so citations arrive half-typed.
        for start in range(0, len(payload), 7):
            chunk = payload[start:start + 7]
            yield {0: DeltaToolCall(name="final_result" if start == 0 else None, json_args=chunk)}

    with briefer_main.brief_agent.override(model=FunctionModel(stream_function=stream)):
        items = list(briefer.stream_brief(TARGET, PAPERS))
    partials = [item for item in items if isinstance(item, str)]
    final = items[-1]
    assert isinstance(final, briefer.Briefing) and len(partials) > 3
    # It grows, never shows a half-typed or unknown citation, and ends whole.
    assert all(later.startswith(earlier.rstrip()) or later.startswith(earlier)
               for earlier, later in zip(partials, partials[1:]))
    assert not any("[9" in text or text.endswith("[") for text in partials)
    assert partials[-1].startswith("Offline play took off [1], and world")
    assert final.summary == "Offline play took off [1], and world models came back [2]."
    assert final.themes[0].paper_ids == ["CorpusId:1"]


def test_a_partial_summary_holds_back_a_citation_being_typed():
    assert briefer.partial_summary("It grew [1", PAPERS) == "It grew"
    assert briefer.partial_summary("It grew [12] and [2]", PAPERS) == "It grew and [2]"


CRITICISMS = [
    briefer.CriticismBrief(
        name="Quadratic cost", summary="Attention scales with the square of length.", papers=3,
        years="2019–2021",
        ways=[briefer.CriticismWay(approach="Sparse attention", how="Attend to a few keys.",
                                   tradeoff="Misses some long-range pairs.")],
    ),
    briefer.CriticismBrief(name="No position extrapolation", summary="Fails past training length.",
                           papers=1),
]


def test_the_criticisms_prompt_numbers_each_with_its_ways():
    seen: list[str] = []

    async def write(messages, info):
        seen.append(messages[0].parts[-1].content)
        yield {0: DeltaToolCall(name="final_result", json_args='{"summary": "Cost [1]."}')}

    with briefer_main.criticisms_agent.override(model=FunctionModel(stream_function=write)):
        list(briefer.stream_criticisms("Attention Is All You Need", CRITICISMS))
    prompt = seen[0]
    assert prompt.startswith("Paper: Attention Is All You Need\n\nCriticisms:\n")
    assert ("[1] Quadratic cost (raised by 3 papers, 2019–2021) -- Attention scales with the "
            "square of length.") in prompt
    assert ("    Addressed: Sparse attention -- Attend to a few keys. Trade-off: Misses some "
            "long-range pairs.") in prompt
    assert "[2] No position extrapolation (raised by 1 paper) -- Fails past training length." in prompt
    assert "    Not yet addressed by any paper raising it." in prompt


def test_the_criticisms_briefing_streams_and_keeps_only_given_numbers():
    payload = json.dumps({"summary": "Cost leads [1][7], and length stays open [2][1]."})

    async def stream(messages, info):
        for start in range(0, len(payload), 6):
            chunk = payload[start:start + 6]
            yield {0: DeltaToolCall(name="final_result" if start == 0 else None, json_args=chunk)}

    with briefer_main.criticisms_agent.override(model=FunctionModel(stream_function=stream)):
        items = list(briefer.stream_criticisms("Attention", CRITICISMS))
    partials = [item for item in items if isinstance(item, str)]
    final = items[-1]
    assert isinstance(final, briefer.CriticismsBriefing) and len(partials) > 3
    assert not any("[7" in text or text.endswith("[") for text in partials)
    assert final.summary == "Cost leads [1], and length stays open [2][1]."
    # Each cited number once, in the order first cited.
    assert final.cited == [1, 2] and final.read == 2


def test_no_criticisms_is_no_briefing_call():
    def never(messages, info):
        raise AssertionError("called the model")

    with briefer_main.criticisms_agent.override(model=FunctionModel(never)):
        items = list(briefer.stream_criticisms("Attention", []))
    assert items == [briefer.CriticismsBriefing(summary="", cited=[], read=0)]
