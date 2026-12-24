"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Sentinel (agents/orchestrators/sentinel): the prompt's numbered candidates
and their ties, and the check that keeps only real picks, each once, at
most the number asked. Scripted models only; no network.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from pydantic_ai.messages import ModelResponse, ToolCallPart
from pydantic_ai.models.function import FunctionModel

from curious_astronaut.agents.orchestrators import sentinel

TARGET = sentinel.Target(name="Quantum Computing", papers=["Comp-BP", "Below threshold"])
CANDIDATES = [
    sentinel.Candidate(title="A streaming decoder", ties=["Comp-BP"], venue="arXiv",
                       pub_date="2026-12-21", summary="A code-agnostic decoder."),
    sentinel.Candidate(title="Loss-aware decoding", ties=["Comp-BP", "Below threshold"]),
]


def answer(info, args: dict) -> ModelResponse:
    """A model response that returns ``args`` as the agent's structured output."""
    return ModelResponse(parts=[ToolCallPart(tool_name=info.output_tools[0].name, args=args)])


def test_the_prompt_numbers_the_candidates_with_their_ties_and_the_room():
    seen: list[str] = []

    def model(messages, info):
        seen.append(messages[-1].parts[-1].content)
        return answer(info, {"picks": [{"number": 2, "why": "  Extends   your Comp-BP decoding. "}]})

    with sentinel.sentinel_agent.override(model=FunctionModel(model)):
        picks = sentinel.pick(TARGET, CANDIDATES, 3)
    prompt = seen[0]
    assert "Exploration: Quantum Computing" in prompt
    assert "- Comp-BP\n- Below threshold" in prompt and "Pick at most 3." in prompt
    assert ("[1] A streaming decoder (arXiv, 2026-12-21)\n  Tied to: Comp-BP\n"
            "  A code-agnostic decoder.") in prompt
    assert "[2] Loss-aware decoding\n  Tied to: Comp-BP; Below threshold" in prompt
    assert picks == [sentinel.Pick(index=1, why="Extends your Comp-BP decoding.")]


def test_picks_keep_real_numbers_once_and_at_most_the_room():
    draft = sentinel.Draft(picks=[
        sentinel.DraftPick(number=9, why="Not given."),
        sentinel.DraftPick(number=1, why="First."),
        sentinel.DraftPick(number=1, why="Again."),
        sentinel.DraftPick(number=0, why="Zero."),
        sentinel.DraftPick(number=2, why="x" * 400),
    ])
    kept = sentinel.verify(draft, count=2, picks=5)
    assert [(item.index, item.why[:5]) for item in kept] == [(0, "First"), (1, "xxxxx")]
    assert len(kept[1].why) == 300 and kept[1].why.endswith("…")
    assert len(sentinel.verify(draft, count=2, picks=1)) == 1


def test_no_candidates_means_no_call():
    def model(messages, info):  # pragma: no cover - must not run
        raise AssertionError("called")

    with sentinel.sentinel_agent.override(model=FunctionModel(model)):
        assert sentinel.pick(TARGET, [], 5) == []
        assert sentinel.pick(TARGET, CANDIDATES, 0) == []
