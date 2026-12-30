"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
A section's summary (v10.38.0): it streams, a figure arrives before the text
that marks its place, only listed figures within the limit are shown, it says
which section it read, and a section too long for one call is read whole, in
stretches.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json

import pytest
from pydantic_ai.messages import ModelResponse, TextPart
from pydantic_ai.models.function import DeltaToolCall, FunctionModel

from curious_astronaut.agents import events
from curious_astronaut.agents.orchestrators import summarizer, tutor
from curious_astronaut.agents.orchestrators.summarizer import section as section_module

SECTION = tutor.SectionRead(text="A bandit has k arms.", document="Reinforcement Learning", place="pp. 47–51")


def _figures(count: int) -> list[tutor.images.Candidate]:
    """This many of a source's figures, each with a caption."""
    return [
        tutor.images.library_candidate("rl", 46 + number, 1, {"caption": f"Figure 2.{number}: A plot of arms."}, "RL")
        for number in range(1, count + 1)
    ]


@pytest.fixture(autouse=True)
def _live_links(monkeypatch):
    """No PDF to pin a figure's pixels from: keep its live link."""
    monkeypatch.setattr(tutor.images.pinned, "pinned_or", lambda render, live: live)


def _write(text: str, seen: dict, summary: str = "What bandits are.") -> FunctionModel:
    """A model that streams this summary a few characters at a time."""

    async def stream(messages, info):
        seen["prompt"] = messages[0].parts[-1].content
        args = json.dumps({"text": text, "summary": summary})
        yield {0: DeltaToolCall(name=info.output_tools[0].name, json_args="", tool_call_id="out")}
        for start in range(0, len(args), 7):
            yield {0: DeltaToolCall(json_args=args[start : start + 7])}

    return FunctionModel(stream_function=stream)


def _run(text: str, figures: list, limit: int = 4, section=SECTION) -> tuple[list, dict]:
    """The events of one summary, and what the model saw."""
    seen: dict = {}
    with summarizer.section_agent.override(model=_write(text, seen)):
        found = list(summarizer.section_summary("Bandits", section, figures, words=400, limit=limit))
    return found, seen


def test_it_streams_with_each_figure_ahead_of_its_marker():
    text = "Bandits have arms.\n\n<<FIG B>>\n\nThen values."
    found, seen = _run(text, _figures(2))
    tokens = [event for event in found if isinstance(event, events.Token)]
    assert len(tokens) > 3
    assert "".join(token.text for token in tokens) == text.replace("FIG B", "FIG 2")
    [placed] = [event for event in found if isinstance(event, tutor.images.LessonImage)]
    assert (placed.slot, placed.label, placed.origin) == (2, "Figure 2.2", "library")
    before = "".join(event.text for event in found[: found.index(placed)] if isinstance(event, events.Token))
    assert "<<FIG 2>>" not in before
    assert "B. (p. 48) Figure 2.2: A plot of arms." in seen["prompt"]
    assert "A bandit has k arms." in seen["prompt"]
    assert found[-2] == tutor.LessonSources(paper="Reinforcement Learning", place="pp. 47–51")
    assert found[-1] == tutor.LessonSummary(text="What bandits are.")


def test_it_shows_only_listed_figures_once_each_within_the_limit():
    text = "<<FIG Q>>\n\n<<FIG A>>\n\n<<FIG A>>\n\n<<FIG B>>\n\n<<FIG C>>"
    found, _seen = _run(text, _figures(3), limit=2)
    assert [event.slot for event in found if isinstance(event, tutor.images.LessonImage)] == [1, 2]


def _shown(text: str, figures: list) -> str:
    """The summary's text as the panel gets it."""
    found, _seen = _run(text, figures)
    return "".join(event.text for event in found if isinstance(event, events.Token))


def test_a_marker_by_the_books_own_number_finds_its_figure():
    """A vision-found figure keeps its label apart from its caption."""
    figure = tutor.images.library_candidate(
        "qm", 40, 3, {"caption": "Histogram of spin measurements.", "label": "FIGURE 1.10"}, "QM"
    )
    found, seen = _run("Spin.\n\n<<FIG 1.10>>\n\nMore. <<FIG 9.9>>", [figure])
    [placed] = [event for event in found if isinstance(event, tutor.images.LessonImage)]
    assert (placed.slot, placed.label) == (1, "Figure 1.10")
    assert "A. (p. 40) Figure 1.10: Histogram" in seen["prompt"]


def test_a_marker_inside_a_sentence_becomes_its_name_and_the_figure_follows():
    figures = _figures(2)
    assert _shown("The plot in <<FIG 2.2>> (a) rises.\n\nNext.", figures) == (
        "The plot in Figure 2.2 (a) rises.\n\n<<FIG 2>>\n\nNext."
    )
    # After a full stop it names nothing; at the very end it still shows.
    assert _shown("It rises. <<FIG A>>", figures) == "It rises. \n\n<<FIG 1>>"
    # One nobody listed leaves the words whole, and shows nothing.
    assert _shown("See <<FIG 7.1>> now, if a < b.", []) == "See Figure 7.1 now, if a < b."


def test_without_figures_none_are_offered():
    _found, seen = _run("Words.", [])
    assert "FIGURES" not in seen["prompt"]


def test_it_is_told_the_sections_inside():
    seen: dict = {}
    with summarizer.section_agent.override(model=_write("Words.", seen)):
        list(summarizer.section_summary("Part I", SECTION, [], words=400, limit=4, inside=["Bandits", "MDPs"]))
    assert "- Bandits\n- MDPs" in seen["prompt"]


def test_it_fits_the_section_into_the_outline_when_there_is_one():
    seen: dict = {}
    outline = ["- Bandits  <- THIS SECTION", "- MDPs"]
    with summarizer.section_agent.override(model=_write("Words.", seen)):
        list(summarizer.section_summary("Bandits", SECTION, [], words=400, limit=4, outline=outline))
        assert "THE OUTLINE:\n- Bandits  <- THIS SECTION\n- MDPs" in seen["prompt"]
        list(summarizer.section_summary("Bandits", SECTION, [], words=400, limit=4))
    assert "OUTLINE" not in seen["prompt"]


def test_a_section_too_long_for_one_call_is_read_whole(monkeypatch):
    monkeypatch.setattr(section_module, "READ_CHARS", 60)
    paragraphs = [f"Paragraph {number} says something." for number in range(1, 7)]
    text = "\n\n".join(paragraphs)
    pieces = section_module._stretches(text)
    assert len(pieces) > 1 and "".join(pieces) == text
    assert all(len(piece) <= 60 for piece in pieces)

    prompts = []

    def noted(messages, info):
        prompts.append(messages[0].parts[-1].content)
        return ModelResponse(parts=[TextPart("Noted: " + messages[0].parts[-1].content.strip())])

    long = SECTION.model_copy(update={"text": text})
    with summarizer.section_notes_agent.override(model=FunctionModel(noted)):
        found, seen = _run("The whole.", [], section=long)
    steps = [event.text for event in found if isinstance(event, tutor.images.Step)]
    assert steps[0] == f"Reading part 1 of {len(pieces)}…"
    assert steps[-1] == "Writing the summary…"
    for paragraph in paragraphs:
        assert paragraph in seen["prompt"]
    assert f"NOTES ON PART {len(pieces)} OF {len(pieces)}" in seen["prompt"]
    # The instruction closes each stretch's prompt: with the text last, a
    # small model carried on writing it instead of noting it.
    assert all("END OF THE TEXT" in prompt.rsplit("something.", 1)[-1] for prompt in prompts)
