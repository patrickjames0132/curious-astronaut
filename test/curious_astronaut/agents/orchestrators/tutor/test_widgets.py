"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The tutor's interactive visuals (v9.107.0): the prompt carries the worked
examples from the built frontend without their license headers (and goes
without them, warning, when the frontend isn't built), a first attempt and a
repair ask for different things, and the module comes back out of its fence.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest
from pydantic_ai.models.function import FunctionModel
from pydantic_ai.models.test import TestModel

from curious_astronaut.agents.orchestrators import tutor
from curious_astronaut.agents.orchestrators.tutor import widgets


@pytest.fixture
def built(tmp_path, monkeypatch):
    """A built frontend's examples folder, holding two small examples.

    Args:
        tmp_path: pytest's temporary folder.
        monkeypatch: pytest's patcher.

    Yields:
        The folder.
    """
    folder = tmp_path / "nova-examples"
    folder.mkdir()
    for name in widgets.EXAMPLES:
        (folder / name).write_text(
            f"/**\n * Copyright (c) 2026 someone.\n */\n\nexport default function {name[:-4]}() {{}}\n",
            encoding="utf-8",
        )
    monkeypatch.setattr(widgets, "examples_dir", lambda: folder)
    widgets.examples_block.cache_clear()
    yield folder
    widgets.examples_block.cache_clear()


def _prompt_for(**arguments) -> tuple[str, str]:
    """The instructions and the user prompt one call sends.

    Args:
        **arguments: ``write_widget``'s arguments.

    Returns:
        The system instructions and the prompt.
    """
    seen = {}

    def record(messages, info):
        seen["instructions"] = messages[0].instructions
        seen["prompt"] = messages[0].parts[-1].content
        raise RuntimeError("stop after recording")

    with widgets.widget_agent.override(model=FunctionModel(record)):
        try:
            tutor.widgets.write_widget(**arguments)
        except RuntimeError:
            pass
    return seen["instructions"], seen["prompt"]


def test_the_prompt_carries_both_examples_without_their_headers(built):
    block = widgets.examples_block()
    assert "EXAMPLE 1 (MarkovDecision.tsx):\n```tsx\nexport default function MarkovDecision" in block
    assert "EXAMPLE 2 (Convolution.tsx)" in block
    assert "Copyright" not in block
    instructions, _ = _prompt_for(concept="Momentum")
    assert "- 'house': the frame every visual sits in" in instructions
    assert "EXAMPLE 2 (Convolution.tsx)" in instructions


def test_without_a_built_frontend_the_prompt_goes_without_examples(tmp_path, monkeypatch, caplog):
    monkeypatch.setattr(widgets, "examples_dir", lambda: tmp_path / "absent")
    widgets.examples_block.cache_clear()
    try:
        assert widgets.examples_block() == ""
    finally:
        widgets.examples_block.cache_clear()
    assert "build the frontend" in caplog.text


def test_a_first_attempt_asks_for_the_visual_with_its_lesson(built):
    _, prompt = _prompt_for(concept="Momentum", lesson="Momentum keeps a running average.")
    assert prompt.startswith("CONCEPT: Momentum\n\nITS LESSON:\nMomentum keeps a running average.")
    assert prompt.endswith("Write the visual.")
    assert "PROBLEMS" not in prompt


def test_a_repair_sends_the_attempt_and_what_was_wrong(built):
    _, prompt = _prompt_for(
        concept="Momentum", previous="export default 1", problems=["It has no title.", "boom"]
    )
    assert "PREVIOUS:\n```tsx\nexport default 1\n```" in prompt
    assert "PROBLEMS:\n- It has no title.\n- boom" in prompt
    assert prompt.endswith("Fix every problem and return the whole corrected module.")


def test_the_module_comes_out_of_its_fence(built):
    answer = "Here it is.\n\n```tsx\nexport default function Visual() {}\n```\n"
    with widgets.widget_agent.override(model=TestModel(custom_output_text=answer)):
        assert tutor.widgets.write_widget("Momentum").source == "export default function Visual() {}"
    # The longest block wins; a cut-off fence still yields its code; no fence, the whole answer.
    assert widgets.extract_code("```ts\nshort\n```\n```tsx\nthe longer one\n```") == "the longer one"
    assert widgets.extract_code("```tsx\nexport default 1") == "export default 1"
    assert widgets.extract_code("export default 2") == "export default 2"


def test_a_turn_sends_the_visual_the_message_and_the_conversation(built):
    """v10.9.0: the chat replaces the one-shot Refine; Nova sees what was said."""
    earlier = [widgets.Turn(nova=False, text=f"ask {index}") for index in range(12)]
    earlier += [
        widgets.Turn(nova=False, text="make it   slower"),
        widgets.Turn(nova=True, text="I slowed each step to two seconds.", version=2),
        widgets.Turn(nova=True, text="   "),
        widgets.Turn(nova=True, text="It converges because the steps shrink."),
    ]
    _, prompt = _prompt_for(
        concept="MCMC",
        current="export default 1",
        request="Add a graph of the distribution beside the state graph.",
        conversation=earlier,
        on_screen="2 of 3",
    )
    assert "CONVERSATION, oldest first:\nReader: ask 4\n" in prompt
    assert "ask 3\n" not in prompt
    assert (
        "Reader: make it slower\nNova (changed the visual, version 2): I slowed each step to two seconds.\n"
        "Nova: It converges because the steps shrink.\n\n"
    ) in prompt
    assert "ON SCREEN: version 2 of 3\n\nCURRENT:\n```tsx\nexport default 1\n```\n\nMESSAGE: Add a graph" in prompt
    assert prompt.endswith("Reply to the message: a change with the whole module, or an answer in words.")


def test_a_turn_answers_with_a_change_or_in_words(built):
    """v10.9.0: prose before the fence is the reply; no fence, the answer is words alone."""
    turn = {"current": "export default 1", "request": "slower"}
    changed = "I slowed each step.\n\n```tsx\nexport default 2\n```\n"
    with widgets.widget_agent.override(model=TestModel(custom_output_text=changed)):
        assert widgets.write_widget("MDPs", **turn) == widgets.WidgetAnswer("export default 2", "I slowed each step.")
    spoken = "  The value settles because\neach step shrinks.  "
    with widgets.widget_agent.override(model=TestModel(custom_output_text=spoken)):
        assert widgets.write_widget("MDPs", **turn) == widgets.WidgetAnswer(
            None, "The value settles because\neach step shrinks."
        )
    # A conversation never declines: a stray prefix is dropped and the reason is the reply.
    refused = "DECLINE: A visual can't taste of anything."
    with widgets.widget_agent.override(model=TestModel(custom_output_text=refused)):
        assert widgets.write_widget("MDPs", **turn) == widgets.WidgetAnswer(None, "A visual can't taste of anything.")


def test_a_change_that_failed_is_repaired_with_its_request(built):
    _, prompt = _prompt_for(
        concept="MCMC",
        previous="export default 2",
        problems=["It shows NaN."],
        current="export default 1",
        request="Add a graph.",
        conversation=[widgets.Turn(nova=False, text="slower")],
    )
    assert "REQUEST: Add a graph.\n\nPREVIOUS:\n```tsx\nexport default 2\n```" in prompt
    assert "CURRENT" not in prompt
    assert "CONVERSATION" not in prompt
    assert prompt.endswith("Fix every problem and return the whole corrected module.")


def test_the_conversation_goes_only_with_a_message(built):
    _, prompt = _prompt_for(concept="MCMC", conversation=[widgets.Turn(nova=False, text="slower")])
    assert "CONVERSATION" not in prompt
    assert prompt.endswith("Write the visual.")


def test_it_runs_on_the_visualizers_model_not_the_tutors(built, monkeypatch):
    """v10.1.0: the visuals have their own agent entry, so a model can be
    chosen for them alone."""
    asked: list[str] = []
    answer = "```tsx\nexport default function Visual() {}\n```"

    def model_for(agent_id: str) -> TestModel:
        asked.append(agent_id)
        return TestModel(custom_output_text=answer)

    monkeypatch.setattr(widgets.factory, "model_for", model_for)
    assert widgets.write_widget("Momentum").source == "export default function Visual() {}"
    assert asked == ["visualizer"]


def test_the_visualizer_declines_what_makes_no_sense_but_never_a_repair(built):
    """v10.4.0: a "DECLINE:" answer is the reader's reason, not a module."""
    answer = "DECLINE: “we” is not an idea\nanyone could picture: ask about a concept instead."
    with widgets.widget_agent.override(model=TestModel(custom_output_text=answer)):
        with pytest.raises(widgets.VisualDeclined) as caught:
            widgets.write_widget("we")
        assert caught.value.reason == "“we” is not an idea anyone could picture: ask about a concept instead."
        # A repair is never declined: whatever came back goes to the checks.
        repaired = widgets.write_widget("MDPs", previous="export default 1", problems=["boom"])
        assert repaired.source is not None
        assert repaired.source.startswith("DECLINE:")
    # A module wins over a stray word in prose.
    assert widgets.declined("DECLINE: no\n```tsx\nexport default 1\n```") is None
    assert widgets.declined("export default 1") is None


def test_a_figure_goes_with_its_brief_as_an_image(built):
    """v10.11.0: the visualizer reads the figure it rebuilds."""
    seen = {}

    def record(messages, info):
        seen["content"] = messages[0].parts[-1].content
        raise RuntimeError("stop after recording")

    with widgets.widget_agent.override(model=FunctionModel(record)):
        with pytest.raises(RuntimeError):
            widgets.write_widget("Q-learning", figure=b"\x89PNG fake", brief="The curve rises.")
    prompt, image = seen["content"]
    assert "FIGURE: attached, the figure to rebuild.\n\nNOVA'S BRIEF:\nThe curve rises.\n\n" in prompt
    assert prompt.endswith("Write the visual.")
    assert image.data == b"\x89PNG fake" and image.media_type == "image/png"
    # No figure, no brief: a brief alone means nothing.
    _, plain = _prompt_for(concept="Q-learning", brief="The curve rises.")
    assert "BRIEF" not in plain and "FIGURE" not in plain


def test_a_figure_with_nothing_to_explore_is_declined(built):
    """v10.15.0: the visualizer judges a figure as it judges a concept, and
    the prompt asks it to (a photo or a table that is only read)."""
    assert "judge it first: a figure with nothing to explore" in widgets.WIDGET_PROMPT
    answer = "DECLINE: It's a grid of sample photos: ask for the training curve instead."
    with widgets.widget_agent.override(model=TestModel(custom_output_text=answer)):
        with pytest.raises(widgets.VisualDeclined) as caught:
            widgets.write_widget("Samples", figure=b"\x89PNG fake", brief="Sample outputs.")
    assert caught.value.reason.startswith("It's a grid of sample photos")


def test_a_call_that_thinks_past_its_limit_is_asked_once_more(built):
    """v10.15.0: a thinking model can spend the whole budget before writing a
    line; the second try usually fits, a third isn't made."""
    from pydantic_ai.exceptions import OutputTokenLimitExceeded
    from pydantic_ai.messages import ModelResponse, TextPart

    calls = []

    def thinks_too_long(messages, info):
        calls.append(1)
        if len(calls) == 1:
            raise OutputTokenLimitExceeded("Model token limit (32000) exceeded")
        return ModelResponse(parts=[TextPart("```tsx\nexport default 1\n```")])

    with widgets.widget_agent.override(model=FunctionModel(thinks_too_long)):
        answer = widgets.write_widget("Momentum")
    assert answer.source == "export default 1"
    assert len(calls) == 2

    def always(messages, info):
        raise OutputTokenLimitExceeded("Model token limit (32000) exceeded")

    with widgets.widget_agent.override(model=FunctionModel(always)):
        with pytest.raises(OutputTokenLimitExceeded):
            widgets.write_widget("Momentum")


def test_a_decline_may_suggest_what_to_draw_instead_and_the_suggestion_is_drawn(built):
    """v10.15.0: INSTEAD: is the button's request; asked for, it's drawn."""
    answer = "DECLINE: It's a grid of sample photos.\nINSTEAD: the training curve as the step size changes"
    assert widgets.declined(answer) == "It's a grid of sample photos."
    assert widgets.suggestion(answer) == "the training curve as the step size changes"
    assert widgets.suggestion("DECLINE: no idea here") is None
    assert widgets.suggestion("```tsx\nexport default 1\n```") is None
    with widgets.widget_agent.override(model=TestModel(custom_output_text=answer)):
        with pytest.raises(widgets.VisualDeclined) as caught:
            widgets.write_widget("Samples")
    assert caught.value.suggestion == "the training curve as the step size changes"
    # The suggestion asked for: a draft of it, never declined again.
    seen = {}

    def record(messages, info):
        seen["prompt"] = messages[0].parts[-1].content
        raise RuntimeError("stop after recording")

    with widgets.widget_agent.override(model=FunctionModel(record)):
        with pytest.raises(RuntimeError):
            widgets.write_widget("Samples", request="the training curve")
    assert seen["prompt"].endswith("REQUEST: the training curve\n\nWrite the visual the request asks for.")
    with widgets.widget_agent.override(model=TestModel(custom_output_text=answer)):
        assert widgets.write_widget("Samples", request="the training curve").source is not None
