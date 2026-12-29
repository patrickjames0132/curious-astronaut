"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The figure scout: a one-shot vision agent that boxes the figures on a page.

``services/sources/figures.py`` renders a page of an uploaded PDF, hands the
image here, and gets back one ``FoundFigure`` per visual element, with its box
in the image's pixels. Everything around the call — which pages, caching,
turning pixels into PDF points, shrinking the box to the ink inside it, and
falling back to the caption-anchored miner — is the service's, so this module
stays the model call and nothing else.

Unlike the summarizer, a failure **raises**: the caller decides between
falling back to the layout miner and reporting it, and needs to know which
page failed to do either.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai import Agent, BinaryContent

from ... import factory, prompts
from .config import AGENT_ID, PIXELS_PROMPT, SCALED_PROMPT, SYSTEM_PROMPT

FigureKind = Literal[
    "figure", "diagram", "chart", "photo", "table", "algorithm", "code"
]


class _Element(BaseModel):
    """One visual element on the page, before its box."""

    model_config = ConfigDict(extra="forbid")

    kind: FigureKind
    label: str | None = Field(description="Its printed designation, or null.")
    caption: str | None = Field(description="Its caption as printed, or null.")
    description: str = Field(description="One sentence on what it shows.")


class FoundFigure(_Element):
    """One visual element on the page, boxed in the image's pixels."""

    x0: int = Field(description="Left edge, in pixels.")
    y0: int = Field(description="Top edge, in pixels.")
    x1: int = Field(description="Right edge, in pixels.")
    y1: int = Field(description="Bottom edge, in pixels.")


class PageFigures(BaseModel):
    """The finder's structured output: every visual element on the page."""

    model_config = ConfigDict(extra="forbid")

    figures: list[FoundFigure]


class ScaledFigure(_Element):
    """One visual element as Gemini boxes it (``SCALED_PROMPT``)."""

    box_2d: list[int] = Field(
        min_length=4,
        max_length=4,
        description="[ymin, xmin, ymax, xmax], each normalized to 0-1000.",
    )

    def in_pixels(self, width: int, height: int) -> FoundFigure:
        """The same element, boxed in the image's pixels.

        Args:
            width: The image's width in pixels.
            height: The image's height in pixels.

        Returns:
            The element as every caller expects it.
        """
        top, left, bottom, right = self.box_2d
        return FoundFigure(
            **self.model_dump(exclude={"box_2d"}),
            x0=round(left * width / 1000),
            y0=round(top * height / 1000),
            x1=round(right * width / 1000),
            y1=round(bottom * height / 1000),
        )


class ScaledPageFigures(BaseModel):
    """Gemini's structured output: every visual element on the page."""

    model_config = ConfigDict(extra="forbid")

    figures: list[ScaledFigure]


# No model at construction: it is passed per run by `factory.model_for`, so a
# blank config can't stop the app booting and a settings edit needs no restart.
agent: Agent[None, PageFigures] = Agent(
    output_type=PageFigures, instructions=[SYSTEM_PROMPT, prompts.today]
)


async def find_figures(png: bytes, width: int, height: int) -> list[FoundFigure]:
    """Ask the configured model for the visual elements on one page.

    Args:
        png: The page, rendered to PNG at a size the model won't resize
            (see ``services/sources/figures.py``), so its pixel coordinates
            map straight back to the page.
        width: The image's width in pixels.
        height: The image's height in pixels.

    Returns:
        Every element the model found, boxes in the image's pixels (not yet
        clamped: the caller clamps and converts).

    Raises:
        Exception: Whatever the run raises — no key, a model that can't read
            images, a network failure, output that won't validate.
    """
    image = BinaryContent(data=png, media_type="image/png")
    model = factory.model_for(AGENT_ID)
    if factory.agent_entry(AGENT_ID).provider == "google":
        scaled = await agent.run(
            [SCALED_PROMPT, image], model=model, output_type=ScaledPageFigures
        )
        return [figure.in_pixels(width, height) for figure in scaled.output.figures]
    prompt = PIXELS_PROMPT.format(width=width, height=height)
    result = await agent.run([prompt, image], model=model)
    return result.output.figures
