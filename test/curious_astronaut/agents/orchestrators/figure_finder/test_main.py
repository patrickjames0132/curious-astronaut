"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The figure finder: the model's structured output reaches the caller intact,
the page image and its size are what the model is shown, and a failure
raises (the caller falls back to the layout miner for that page).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest
from pydantic_ai import BinaryContent
from pydantic_ai.messages import UserPromptPart
from pydantic_ai.models.function import AgentInfo, FunctionModel
from pydantic_ai.models.test import TestModel

from curious_astronaut.agents import streams
from curious_astronaut.agents.orchestrators import figure_finder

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
    with figure_finder.agent.override(model=model):
        found = streams.run(figure_finder.find_figures(PNG, 1000, 1300))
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

    with figure_finder.agent.override(model=FunctionModel(look)), pytest.raises(RuntimeError):
        streams.run(figure_finder.find_figures(PNG, 1000, 1300))
    text, image = shown["content"]
    assert "1000x1300 pixels" in text
    assert isinstance(image, BinaryContent) and image.data == PNG


def test_a_failure_raises_for_the_caller_to_fall_back():
    def boom(messages, info):
        raise RuntimeError("this model can't read images")

    with figure_finder.agent.override(model=FunctionModel(boom)), pytest.raises(RuntimeError):
        streams.run(figure_finder.find_figures(PNG, 1000, 1300))
