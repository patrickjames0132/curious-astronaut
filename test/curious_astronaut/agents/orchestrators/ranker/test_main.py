"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The ranker (agents/orchestrators/ranker): the prompt's numbered concepts,
their links and the levels they had; the check that keeps only real
numbers and levels; an incomplete answer sent back; and no call when there is
nothing to rank. Scripted models only; no network.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from pydantic_ai.messages import ModelResponse, ToolCallPart
from pydantic_ai.models.function import FunctionModel

from curious_astronaut.agents.orchestrators import ranker

CONCEPTS = [
    ranker.Concept(title="Q-learning", needs=[1, 2]),
    ranker.Concept(title="MDPs", level=2),
    ranker.Concept(title="Experience replay"),
]


def answer(info, *placed: tuple[int, int]) -> ModelResponse:
    """A model response giving (number, level) pairs as the structured output."""
    args = {"placed": [{"number": number, "level": level} for number, level in placed]}
    return ModelResponse(parts=[ToolCallPart(tool_name=info.output_tools[0].name, args=args)])


def test_the_prompt_shows_the_links_and_the_levels_before_as_a_guide():
    seen: list[str] = []

    def model(messages, info):
        seen.append(messages[-1].parts[-1].content)
        return answer(info, (1, 4), (2, 3), (3, 3))

    with ranker.ranker_agent.override(model=FunctionModel(model)):
        assert ranker.rank("Playing Atari", CONCEPTS) == [4, 3, 3]
    assert seen == [
        "Paper: Playing Atari\n\nConcepts:\n"
        "1. Q-learning (new; needs 2, 3)\n"
        "2. MDPs (was level 2)\n"
        "3. Experience replay (new)"
    ]


def test_an_answer_that_leaves_a_concept_out_is_sent_back():
    calls = []

    def model(messages, info):
        calls.append(messages[-1].parts[-1])
        return answer(info, (1, 4), (2, 2)) if len(calls) == 1 else answer(info, (1, 4), (2, 2), (3, 3))

    with ranker.ranker_agent.override(model=FunctionModel(model)):
        assert ranker.rank("Playing Atari", CONCEPTS) == [4, 2, 3]
    assert len(calls) == 2 and "still need a level from 1 to 5: 3." in calls[1].content


def test_only_concepts_given_and_levels_on_the_scale_count():
    draft = ranker.Draft(
        placed=[
            ranker.Placed(number=9, level=1),
            ranker.Placed(number=1, level=0),
            ranker.Placed(number=1, level=3),
            ranker.Placed(number=1, level=5),
            ranker.Placed(number=2, level=6),
        ]
    )
    assert ranker.verify(draft, 2) == {1: 3}


def test_no_concepts_means_no_call():
    def model(messages, info):  # pragma: no cover - must not run
        raise AssertionError("called")

    with ranker.ranker_agent.override(model=FunctionModel(model)):
        assert ranker.rank("Paper", []) == []
