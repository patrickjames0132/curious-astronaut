"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The briefer's Sentinel jobs (agents/orchestrators/briefer/watch): an
exploration's weekly briefing, its picks marked and every citation and theme
member checked, and the overview across them, cut to length, uncited.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest
from pydantic_ai.messages import ModelResponse, ToolCallPart
from pydantic_ai.models.function import FunctionModel

from curious_astronaut.agents import factory
from curious_astronaut.agents.orchestrators import briefer
from curious_astronaut.agents.orchestrators.briefer import watch, welcome

EXPLORATION = watch.Exploration(name="Deep RL", papers=["Playing Atari", "Rainbow"],
                                since="2026-12-15", until="2026-12-22")

PAPERS = [
    briefer.BriefPaper(id="A", title="Offline DQN", venue="ICML", tldr="Learns from logs."),
    briefer.BriefPaper(id="B", title="World models again", relation="related"),
] + [briefer.BriefPaper(id=f"P{number}", title=f"Paper {number}") for number in range(5)]


def answer(info, args: dict) -> ModelResponse:
    """A model response that returns ``args`` as the agent's structured output."""
    return ModelResponse(parts=[ToolCallPart(tool_name=info.output_tools[0].name, args=args)])


def test_the_digest_names_the_exploration_and_marks_the_picks():
    seen: list[str] = []

    def write(messages, info):
        seen.append(messages[0].parts[-1].content)
        return answer(info, {"summary": "Offline play [1][9].", "themes": [
            {"label": f"Theme {number}", "summary": "S.", "paper_numbers": [number + 1]}
            for number in range(6)]})

    with watch.digest_agent.override(model=FunctionModel(write)):
        found = watch.digest(EXPLORATION, PAPERS, {"B"})
    prompt = seen[0]
    assert "Exploration: Deep RL\nIts papers:\n- Playing Atari\n- Rainbow" in prompt
    assert "Window: 2026-12-15 to 2026-12-22" in prompt
    assert "[1] CITES | Offline DQN (ICML) -- Learns from logs." in prompt
    assert "[2] RELATED | PICKED | World models again () -- (no summary)" in prompt
    # Checked as Frontier's briefing is: [9] struck; themes cut to four.
    assert found.summary == "Offline play [1]." and found.sources == {"1": "A"}
    assert len(found.themes) == watch.DIGEST_THEMES and found.read == len(PAPERS)


def test_no_papers_no_call():
    def never(messages, info):
        raise AssertionError("no call without papers")

    with watch.digest_agent.override(model=FunctionModel(never)):
        assert watch.digest(EXPLORATION, [], set()).summary == ""
    with watch.overview_agent.override(model=FunctionModel(never)):
        assert watch.overview([watch.Part(exploration="Deep RL", summary="  ")]) == ""


def test_the_overview_reads_each_briefing_without_its_citations():
    seen: list[str] = []

    def write(messages, info):
        seen.append(messages[0].parts[-1].content)
        return answer(info, {"summary": "Deep RL [2] moved.  " + "word " * 300})

    parts = [watch.Part(exploration="Deep RL", summary="Offline play [1][2] grew.",
                        picked=["Offline DQN"])]
    with watch.overview_agent.override(model=FunctionModel(write)):
        line = watch.overview(parts)
    assert seen[0] == "Exploration “Deep RL”\nBriefing: Offline play grew.\nFlagged: Offline DQN"
    assert line.startswith("Deep RL moved. word") and "[2]" not in line
    assert len(line) == watch.OVERVIEW_CHARS and line.endswith("…")


def test_the_news_line_reads_the_items_and_is_cut():
    seen: list[str] = []

    def write(messages, info):
        seen.append(messages[0].parts[-1].content)
        return answer(info, {"summary": "**Big** " + "news " * 200 + "[3]"})

    with watch.news_agent.override(model=FunctionModel(write)):
        assert watch.news("Quantum", []) == ""
        line = watch.news("Quantum", [watch.NewsItem(title="Chip", source="Lab", note="Fast.")])
    assert "- Chip (Lab): Fast." in seen[0] and "Quantum" in seen[0]
    assert line.startswith("Big news") and "**" not in line and "[3]" not in line
    assert len(line) <= watch.NEWS_CHARS and line.endswith("…")


def test_the_picks_line_reads_why_each_was_picked_and_is_cut():
    """The line atop Picked for you says why they were picked for the reader
    (Patrick, 2026-12-26), from Sentinel's reasons."""
    seen: list[str] = []

    def write(messages, info):
        seen.append(messages[0].parts[-1].content)
        return answer(info, {"summary": "**Picked** " + "because " * 200 + "[1]"})

    with watch.picks_agent.override(model=FunctionModel(write)):
        assert watch.picks("Quantum", []) == ""
        line = watch.picks("Quantum", [watch.PickedPaper(title="Gates", why="Extends your codes.")])
    assert "- Gates: Extends your codes." in seen[0] and "Quantum" in seen[0]
    assert line.startswith("Picked because") and "**" not in line and "[1]" not in line
    assert len(line) <= watch.NEWS_CHARS and line.endswith("…")


def test_every_job_runs_on_the_briefers_own_model(monkeypatch):
    """Not the researcher's or Sentinel's (v10.39.0)."""
    asked = []

    def model_for(agent_id):
        asked.append(agent_id)
        raise RuntimeError("asked enough")

    monkeypatch.setattr(factory, "model_for", model_for)
    back = welcome.Return(away_days=4, places=[])
    for job in (
        lambda: briefer.brief(briefer.Target(title="T", since="a", until="b"), PAPERS),
        lambda: list(briefer.stream_brief(briefer.Target(title="T", since="a", until="b"), PAPERS)),
        lambda: watch.digest(EXPLORATION, PAPERS, set()),
        lambda: watch.overview([watch.Part(exploration="Q", summary="S.", picked=[])]),
        lambda: watch.news("Q", [watch.NewsItem(title="N", source="S", note="")]),
        lambda: watch.picks("Q", [watch.PickedPaper(title="P", why="W")]),
        lambda: welcome.choose(back, [welcome.Step(text="Go")]),
    ):
        with pytest.raises(RuntimeError, match="asked enough"):
            job()
    assert asked == ["briefer"] * 7
