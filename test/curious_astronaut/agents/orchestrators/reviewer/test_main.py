"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The reviewer (agents/orchestrators/reviewer): the judge pass's batches, the
grouping, and the id verification that keeps every quote a real critique.
Scripted models only; no network.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import re

from pydantic_ai.messages import ModelResponse, ToolCallPart
from pydantic_ai.models.function import FunctionModel

from curious_astronaut.agents.orchestrators import reviewer
from curious_astronaut.agents.orchestrators.reviewer import main as reviewer_main
from curious_astronaut.agents.orchestrators.tutor import PaperSection

TARGET = reviewer.Target(title="Attention Is All You Need", authors="Vaswani, Shazeer", year=2017)


def sentences(count: int) -> list[reviewer.Sentence]:
    """``count`` sentences; every fifth one names a weakness."""
    return [
        reviewer.Sentence(
            id=f"s{index}",
            text=f"Sentence {index}: " + ("its cost is quadratic [1]." if index % 5 == 0 else "we use [1]."),
            year=2020,
        )
        for index in range(count)
    ]


def answer(info, args: dict) -> ModelResponse:
    """A model response that returns ``args`` as the agent's structured output."""
    return ModelResponse(parts=[ToolCallPart(tool_name=info.output_tools[0].name, args=args)])


def scripted_judge(prompts: list[str]) -> FunctionModel:
    """A judge calling a sentence a critique when it says "quadratic"; records prompts."""

    def judge(messages, info):
        prompt = messages[0].parts[-1].content
        prompts.append(prompt)
        items = [
            {"id": sid, "verdict": "critique" if "quadratic" in text else "not_critique",
             "point": "quadratic cost" if "quadratic" in text else ""}
            for sid, text in re.findall(r"^\[(s\d+)\] (.*)$", prompt, flags=re.MULTILINE)
        ]
        # An id it wasn't given, which must not survive.
        items.append({"id": "s999", "verdict": "critique", "point": "invented"})
        return answer(info, {"items": items})

    return FunctionModel(judge)


def test_review_judges_in_batches_groups_and_verifies_every_id():
    judge_prompts: list[str] = []
    group_prompts: list[str] = []

    def group(messages, info):
        group_prompts.append(messages[0].parts[-1].content)
        return answer(info, {"themes": [
            # s1 isn't a critique and s0 is listed twice: only s0, s5 remain.
            {"name": "Quadratic cost", "summary": "Cost grows with length.",
             "sentence_ids": ["s0", "s1", "s5", "s0"]},
            # Nothing it cites is a critique: dropped whole.
            {"name": "Invented", "summary": "Not supported.", "sentence_ids": ["s2", "s999"]},
        ]})

    with (
        reviewer_main.judge_agent.override(model=scripted_judge(judge_prompts)),
        reviewer_main.group_agent.override(model=FunctionModel(group)),
    ):
        result = reviewer.review(TARGET, sentences(85))

    assert len(judge_prompts) == 3  # 85 sentences in batches of 40
    assert judge_prompts[0].startswith("TARGET: Attention Is All You Need (Vaswani et al., 2017)")
    assert result.judged == 85
    assert result.critiques == 17  # s0, s5, …, s80; never the invented s999
    assert [theme.name for theme in result.themes] == ["Quadratic cost"]
    assert result.themes[0].sentence_ids == ["s0", "s5"]
    assert "[s0] (2020) Sentence 0: its cost is quadratic [1].  -- point: quadratic cost" in group_prompts[0]
    assert "s1]" not in group_prompts[0]  # only critiques reach the grouper


def test_no_critiques_means_no_grouping_call():
    def no_group(messages, info):
        raise AssertionError("grouped nothing")

    def judge_none(messages, info):
        prompt = messages[0].parts[-1].content
        ids = re.findall(r"^\[(s\d+)\]", prompt, flags=re.MULTILINE)
        return answer(info, {"items": [{"id": sid, "verdict": "not_critique"} for sid in ids]})

    with (
        reviewer_main.judge_agent.override(model=FunctionModel(judge_none)),
        reviewer_main.group_agent.override(model=FunctionModel(no_group)),
    ):
        result = reviewer.review(TARGET, sentences(3))
    assert (result.themes, result.critiques, result.judged) == ([], 0, 3)


def test_no_sentences_means_no_model_call_at_all():
    def never(messages, info):
        raise AssertionError("called a model with nothing to judge")

    with reviewer_main.judge_agent.override(model=FunctionModel(never)):
        result = reviewer.review(TARGET, [])
    assert (result.themes, result.critiques, result.judged) == ([], 0, 0)


def test_the_byline_is_as_much_as_is_known():
    assert reviewer_main._target_line(reviewer.Target(title="DQN")) == "TARGET: DQN"
    assert reviewer_main._target_line(reviewer.Target(title="DQN", year=2013)) == "TARGET: DQN (2013)"


SECTIONS = [
    PaperSection(id="S3.SS2", heading="3.2 Attention",
                 text="Self-attention relates every position to every other, at quadratic cost in the length."),
    PaperSection(id="S5", heading="5 Training", text="We trained on 8 GPUs for 3.5 days."),
]
CRITICISMS = [
    reviewer.Criticism(number=1, name="Quadratic cost", summary="It scales badly."),
    reviewer.Criticism(number=2, name="Never tried long inputs", summary="Only short sentences."),
]


def test_a_pin_is_kept_only_where_its_quote_is_the_papers_own_words():
    pins = reviewer.Pins(pins=[
        # The real words, with different spacing and case: kept.
        reviewer.Pin(criticism=1, section="S3.SS2", quote="at  QUADRATIC cost in the length"),
        # Words the section doesn't have: dropped.
        reviewer.Pin(criticism=1, section="S5", quote="training was quadratic in cost"),
        # A criticism or section that doesn't exist: dropped.
        reviewer.Pin(criticism=9, section="S5", quote="We trained on 8 GPUs for 3.5 days"),
        reviewer.Pin(criticism=2, section="S9", quote="We trained on 8 GPUs for 3.5 days"),
        # Too short to point at anything: dropped.
        reviewer.Pin(criticism=2, section="S5", quote="We trained"),
    ])
    kept = reviewer.verify_pins(pins, CRITICISMS, SECTIONS)
    assert [(pin.criticism, pin.section, pin.quote) for pin in kept] == [
        (1, "S3.SS2", "at QUADRATIC cost in the length"),
    ]


def test_a_criticism_gets_at_most_two_pins_and_none_twice():
    quote = "Self-attention relates every position to every other"
    pins = reviewer.Pins(pins=[
        reviewer.Pin(criticism=1, section="S5", quote="We trained on 8 GPUs for 3.5 days"),
        reviewer.Pin(criticism=1, section="S3.SS2", quote=quote),
        reviewer.Pin(criticism=1, section="S3.SS2", quote=quote),
        reviewer.Pin(criticism=1, section="S3.SS2", quote="at quadratic cost in the length"),
    ])
    kept = reviewer.verify_pins(pins, CRITICISMS, SECTIONS)
    # Two at most, in the paper's order.
    assert [(pin.section, pin.quote) for pin in kept] == [
        ("S3.SS2", quote),
        ("S5", "We trained on 8 GPUs for 3.5 days"),
    ]


def test_place_shows_the_model_every_section_and_criticism():
    prompts = []

    def placer(messages, info):
        prompts.append(messages[0].parts[-1].content)
        return answer(info, {"pins": [{"criticism": 1, "section": "S3.SS2",
                                       "quote": "at quadratic cost in the length"}]})

    with reviewer_main.place_agent.override(model=FunctionModel(placer)):
        pins = reviewer.place(CRITICISMS, SECTIONS)
    assert [pin.criticism for pin in pins] == [1]
    assert "[S3.SS2] 3.2 Attention" in prompts[0] and "2. Never tried long inputs" in prompts[0]


def test_place_without_criticisms_or_sections_asks_nothing():
    assert reviewer.place([], SECTIONS) == []
    assert reviewer.place(CRITICISMS, []) == []


CANDIDATES = {
    1: [
        reviewer.Candidate(id="P1", title="FlashAttention-2", year=2023,
                           abstract="Exact attention in tiles. " + "x" * 3000, sentence="Attention is quadratic."),
        reviewer.Candidate(id="P2", title="Restormer", year=2021,
                           abstract="Attention across channels.", sentence="SA grows with resolution."),
    ],
    2: [reviewer.Candidate(id="P3", title="BLOOM", year=2022, abstract="ALiBi.", sentence="Fixed embeddings did worse.")],
}

ADDRESSED = [
    reviewer.Criticism(number=1, name="Quadratic cost", summary="Cost grows with length."),
    reviewer.Criticism(number=2, name="Positional embeddings", summary="Fixed ones underperform."),
]


def test_address_keeps_only_ways_by_a_criticisms_own_citers():
    prompts: list[str] = []

    def addresser(messages, info):
        prompts.append(messages[0].parts[-1].content)
        return answer(info, {"ways": [
            {"criticism": 1, "paper": "P1", "approach": "Tiled exact attention",
             "how": "Never writes the full matrix.", "tradeoff": "  "},
            # The same paper twice for one criticism: kept once.
            {"criticism": 1, "paper": "P1", "approach": "Again", "how": "Again.", "tradeoff": None},
            # P3 raised criticism 2, not 1: dropped.
            {"criticism": 1, "paper": "P3", "approach": "ALiBi", "how": "Biases.", "tradeoff": None},
            {"criticism": 2, "paper": "P3", "approach": "A distance penalty", "how": "ALiBi.",
             "tradeoff": "Favours nearby tokens."},
            # No such criticism, and an invented paper: both dropped.
            {"criticism": 9, "paper": "P1", "approach": "X", "how": "Y.", "tradeoff": None},
            {"criticism": 2, "paper": "P9", "approach": "X", "how": "Y.", "tradeoff": None},
        ]})

    with reviewer_main.address_agent.override(model=FunctionModel(addresser)):
        ways = reviewer.address(TARGET, ADDRESSED, CANDIDATES)

    assert [(way.criticism, way.paper, way.tradeoff) for way in ways] == [
        (1, "P1", None), (2, "P3", "Favours nearby tokens.")]
    [prompt] = prompts
    # Each criticism with its candidates, their sentences and cut abstracts.
    assert "CRITICISM 1. Quadratic cost" in prompt and "[P2] Restormer (2021)" in prompt
    assert "raises it: Fixed embeddings did worse." in prompt
    assert "x" * 3000 not in prompt


def test_a_ways_quote_is_kept_only_when_its_in_the_abstract():
    abstract = ("We propose FlashAttention, an IO-aware exact attention algorithm that uses tiling "
                "to reduce memory reads. It trains Transformers faster.")
    candidates = {1: [reviewer.Candidate(id="P1", title="FlashAttention", abstract=abstract, sentence="Slow."),
                      reviewer.Candidate(id="P2", title="Other", abstract="Something else entirely.",
                                         sentence="Slow.")]}
    ways = reviewer.Ways(ways=[
        # Its own words, spacing and case aside: kept, its spacing tidied.
        reviewer.Way(criticism=1, paper="P1", approach="Tiles", how="Tiles it.",
                     quote="we propose  FlashAttention, an IO-aware exact attention algorithm that uses "
                           "tiling to reduce memory reads."),
        # Words its abstract doesn't hold: the way stays, the quote goes.
        reviewer.Way(criticism=1, paper="P2", approach="Else", how="Does else.",
                     quote="We make attention linear in sequence length."),
    ])
    kept = reviewer.verify_ways(ways, candidates)
    assert [way.quote for way in kept] == [
        "we propose FlashAttention, an IO-aware exact attention algorithm that uses tiling to reduce "
        "memory reads.",
        None,
    ]
    # Too short to say anything, or blank: none.
    short = reviewer.Ways(ways=[reviewer.Way(criticism=1, paper="P1", approach="A", how="B.", quote="It trains.")])
    assert reviewer.verify_ways(short, candidates)[0].quote is None


def test_address_caps_the_ways_per_criticism():
    many = {1: [reviewer.Candidate(id=f"P{index}", title=f"Paper {index}", abstract="A fix.", sentence="Bad.")
                for index in range(1, 6)]}
    ways = reviewer.Ways(ways=[
        reviewer.Way(criticism=1, paper=f"P{index}", approach="A fix", how="Fixes it.") for index in range(1, 6)
    ])
    assert [way.paper for way in reviewer.verify_ways(ways, many)] == ["P1", "P2", "P3"]


def test_no_candidates_means_no_address_call():
    def never(messages, info):
        raise AssertionError("the model was called")

    with reviewer_main.address_agent.override(model=FunctionModel(never)):
        assert reviewer.address(TARGET, ADDRESSED, {}) == []
        assert reviewer.address(TARGET, ADDRESSED, {1: []}) == []
