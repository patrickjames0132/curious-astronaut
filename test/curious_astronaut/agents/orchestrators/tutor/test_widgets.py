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
        assert tutor.widgets.write_widget("Momentum") == "export default function Visual() {}"
    # The longest block wins; a cut-off fence still yields its code; no fence, the whole answer.
    assert widgets.extract_code("```ts\nshort\n```\n```tsx\nthe longer one\n```") == "the longer one"
    assert widgets.extract_code("```tsx\nexport default 1") == "export default 1"
    assert widgets.extract_code("export default 2") == "export default 2"


def test_a_refinement_sends_the_visual_the_request_and_the_earlier_requests(built):
    _, prompt = _prompt_for(
        concept="MCMC",
        current="export default 1",
        request="Add a graph of the distribution beside the state graph.",
        earlier=["one", "two", "three", "four", "make it slower"],
    )
    assert "EARLIER REQUESTS, oldest first, already made:\n- two\n- three\n- four\n- make it slower" in prompt
    assert "- one" not in prompt
    assert "CURRENT:\n```tsx\nexport default 1\n```\n\nREQUEST: Add a graph of the distribution" in prompt
    assert prompt.endswith("Change the visual as asked and return the whole module.")


def test_a_refinement_that_failed_is_repaired_with_its_request(built):
    _, prompt = _prompt_for(
        concept="MCMC",
        previous="export default 2",
        problems=["It shows NaN."],
        request="Add a graph.",
    )
    assert "REQUEST: Add a graph.\n\nPREVIOUS:\n```tsx\nexport default 2\n```" in prompt
    assert "CURRENT" not in prompt
    assert prompt.endswith("Fix every problem and return the whole corrected module.")


def test_earlier_requests_go_only_with_a_request(built):
    _, prompt = _prompt_for(concept="MCMC", earlier=["make it slower"])
    assert "EARLIER" not in prompt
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
    assert widgets.write_widget("Momentum") == "export default function Visual() {}"
    assert asked == ["visualizer"]


def test_the_visualizer_declines_what_makes_no_sense_but_never_a_repair(built):
    """v10.4.0: a "DECLINE:" answer is the reader's reason, not a module."""
    answer = "DECLINE: “we” is not an idea\nanyone could picture: ask about a concept instead."
    with widgets.widget_agent.override(model=TestModel(custom_output_text=answer)):
        with pytest.raises(widgets.VisualDeclined) as caught:
            widgets.write_widget("we")
        assert caught.value.reason == "“we” is not an idea anyone could picture: ask about a concept instead."
        with pytest.raises(widgets.VisualDeclined):
            widgets.write_widget("MDPs", current="export default 1", request="make it taste better")
        # A repair is never declined: whatever came back goes to the checks.
        assert widgets.write_widget("MDPs", previous="export default 1", problems=["boom"]).startswith("DECLINE:")
    # A module wins over a stray word in prose.
    assert widgets.declined("DECLINE: no\n```tsx\nexport default 1\n```") is None
    assert widgets.declined("export default 1") is None
