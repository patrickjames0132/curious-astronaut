"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The figure scout: the model's structured output reaches the caller intact,
the page image and its size are what the model is shown, and a failure
raises (the caller falls back to the layout miner for that page).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest
from pydantic_ai import BinaryContent
from pydantic_ai.messages import ModelResponse, ToolCallPart, UserPromptPart
from pydantic_ai.models.function import AgentInfo, FunctionModel
from pydantic_ai.models.test import TestModel

from curious_astronaut.agents import factory, streams
from curious_astronaut.agents.orchestrators import figure_scout

PNG = b"\x89PNG\r\n\x1a\nfake"

BOX = {
    "kind": "diagram",
    "label": None,
    "caption": None,
    "description": "A backup diagram.",
    "x0": 10,
    "y0": 20,
    "x1": 300,
    "y1": 200,
}


def test_found_figures_come_from_the_structured_output():
    model = TestModel(custom_output_args={"figures": [BOX]})
    with figure_scout.agent.override(model=model):
        found = streams.run(figure_scout.find_figures(PNG, 1000, 1300))
    assert [figure.model_dump() for figure in found] == [BOX]


def test_the_model_is_shown_the_page_and_told_its_size():
    shown: dict = {}

    def look(messages, info: AgentInfo):
        part = next(
            part
            for message in messages
            for part in message.parts
            if isinstance(part, UserPromptPart)
        )
        shown["content"] = part.content
        raise RuntimeError("stop here")

    with figure_scout.agent.override(model=FunctionModel(look)), pytest.raises(RuntimeError):
        streams.run(figure_scout.find_figures(PNG, 1000, 1300))
    text, image = shown["content"]
    assert "1000x1300 pixels" in text
    assert isinstance(image, BinaryContent) and image.data == PNG


def _scout_on(monkeypatch, model: str) -> None:
    """Point the agent's config entry at a model."""
    monkeypatch.setattr(factory.agent_entry(figure_scout.AGENT_ID), "model", model)


def test_gemini_is_asked_on_its_own_scale_and_answers_in_pixels(monkeypatch):
    """Asked for pixels, Gemini answers in pixels or in thousandths,
    unpredictably (v10.33.0): Figure 1.2 of Nielsen & Chuang, lit on the
    paragraph above it."""
    _scout_on(monkeypatch, "google:gemini-3.5-flash-lite")
    monkeypatch.setattr(factory, "model_for", lambda agent_id: None)
    shown: dict = {}

    def look(messages, info: AgentInfo):
        shown["text"] = messages[0].parts[-1].content[0]
        shown["schema"] = str(info.output_tools[0].parameters_json_schema)
        element = {key: BOX[key] for key in ("kind", "label", "caption", "description")}
        figures = [{**element, "box_2d": [584, 388, 734, 634]}]
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, {"figures": figures})])

    with figure_scout.agent.override(model=FunctionModel(look)):
        (found,) = streams.run(figure_scout.find_figures(PNG, 886, 1362))
    assert (found.x0, found.y0, found.x1, found.y1) == (344, 795, 562, 1000)
    assert "0-1000" in shown["text"] and "pixels" not in shown["text"]
    assert "box_2d" in shown["schema"]


def test_a_failure_raises_for_the_caller_to_fall_back():
    def boom(messages, info):
        raise RuntimeError("this model can't read images")

    with figure_scout.agent.override(model=FunctionModel(boom)), pytest.raises(RuntimeError):
        streams.run(figure_scout.find_figures(PNG, 1000, 1300))
