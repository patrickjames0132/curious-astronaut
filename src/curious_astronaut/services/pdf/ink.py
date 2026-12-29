"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Page geometry for the vision figure scout (v9.64.0): render a page for a
model to look at, then turn the boxes it returns into clean PDF regions.

The vision finder (``agents/orchestrators/figure_scout``) finds figures by
looking at a page image; nothing here finds anything. This module does the
three geometric chores around that call:

* **Render a page a model won't resize** (``page_image``). Claude downsizes
  an image past a size limit, and its boxes then come back in the downsized
  image's pixels. Rendering at the largest size that fits the *standard* tier
  (1568 px on the long edge, 1568 visual tokens) avoids that on every Claude
  model, so pixels map straight back to points. Other vendors get the same
  image; the agent asks Gemini on its own 0-1000 scale and converts.
* **Shrink a box to the ink inside it** (``tighten``). A model's box is
  close but loose by a few points. The page's own content — text spans,
  vector drawings, image placements — that sits mostly inside the box (padded
  a little) is unioned, and the box becomes that union, never larger than the
  padded box. Text counts as ink on purpose: axis labels and legends are
  text, and the miner's drawings-only geometry cuts them off. Content mostly
  outside the box (the grey panel an example sits in, the paragraph beside a
  chart) is ignored, so it can't pull the box out. A box with no ink inside
  (a scanned page is one big image) stays as the model drew it.
* **Drop nested duplicates** (``drop_nested``): a box mostly inside a bigger
  one (an inset plot listed beside its chart) goes.

Why not snap to the drawings instead? Tried in the 2026-12-15 spike: snapping
to ``cluster_drawings`` dropped text labels and latched onto background
panels, which is the miner's own failure.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import math
from typing import TYPE_CHECKING, Any

from ... import optional

if TYPE_CHECKING:  # the `pdf` extra; imported for real via optional.require
    import fitz

#: Claude's standard-tier image limits (every Claude model accepts these
#: without resizing): the long edge, and visual tokens of 28x28 pixels.
MAX_EDGE = 1568
MAX_TOKENS = 1568
_TILE = 28

PAD = 8
"""Points of slack around a model's box when gathering its ink, and the most
the tightened box may grow past the model's own."""

_INSIDE = 0.6
"""How much of a piece of ink must lie inside the padded box to count."""

_NESTED = 0.8
"""How much of a box must lie inside a bigger one to be dropped as a part."""


def _fits(width: int, height: int) -> bool:
    """Whether an image this size passes through without resizing.

    Args:
        width: Width in pixels.
        height: Height in pixels.

    Returns:
        True when both the edge and the token limits hold.
    """
    tiles_x, tiles_y = math.ceil(width / _TILE), math.ceil(height / _TILE)
    return (
        tiles_x * _TILE <= MAX_EDGE
        and tiles_y * _TILE <= MAX_EDGE
        and tiles_x * tiles_y <= MAX_TOKENS
    )


def page_image(page: fitz.Page) -> tuple[bytes, int, int]:
    """Render a page at the largest size a model sees without resizing.

    Args:
        page: The loaded page.

    Returns:
        ``(png, width, height)``.
    """
    fitz = optional.require("fitz", "pdf")
    # Start from the scale where the long edge hits the limit, then back off
    # until the token budget holds too (it binds first on a portrait page).
    scale = MAX_EDGE / max(page.rect.width, page.rect.height)
    while True:
        pixmap = page.get_pixmap(matrix=fitz.Matrix(scale, scale))
        if _fits(pixmap.width, pixmap.height):
            return pixmap.tobytes("png"), pixmap.width, pixmap.height
        scale *= 0.98


def to_points(
    page: fitz.Page, box: tuple[float, float, float, float], width: int, height: int
) -> fitz.Rect | None:
    """Convert a model's pixel box on ``page_image`` to a clamped PDF rect.

    Args:
        page: The page the image was rendered from.
        box: ``(x0, y0, x1, y1)`` in the image's pixels, in any order.
        width: The image's width in pixels.
        height: The image's height in pixels.

    Returns:
        The rect in PDF points, inside the page — or None when it's empty.
    """
    fitz = optional.require("fitz", "pdf")
    x0, y0, x1, y1 = box
    scale_x, scale_y = page.rect.width / width, page.rect.height / height
    rect = fitz.Rect(
        min(x0, x1) * scale_x, min(y0, y1) * scale_y, max(x0, x1) * scale_x, max(y0, y1) * scale_y
    ) & page.rect
    return None if rect.is_empty or rect.width < 4 or rect.height < 4 else rect


def ink(page: fitz.Page) -> list[fitz.Rect]:
    """Every piece of ink on the page: text spans, drawings, image placements.

    Args:
        page: The loaded page.

    Returns:
        Their rects. Hairlines (zero width or height) are kept: they are rules
        and axes, and ``tighten`` handles them by their endpoints.
    """
    fitz = optional.require("fitz", "pdf")
    # `Any`: the local `fitz` (from optional.require) shadows the type-only
    # import for annotations, as in floats.py.
    rects: list[Any] = []
    for block in page.get_text("dict")["blocks"]:
        if block.get("type") == 1:  # an image block
            rects.append(fitz.Rect(block["bbox"]))
            continue
        for line in block.get("lines", []):
            for span in line.get("spans", []):
                if span.get("text", "").strip():
                    rects.append(fitz.Rect(span["bbox"]))
    rects.extend(fitz.Rect(drawing["rect"]) for drawing in page.get_drawings())
    for image in page.get_images(full=True):
        rects.extend(fitz.Rect(rect) for rect in page.get_image_rects(image[0]))
    return rects


def _mostly_inside(piece: fitz.Rect, area: fitz.Rect) -> bool:
    """Whether a piece of ink belongs to the area.

    Args:
        piece: The ink's rect (possibly a zero-height or zero-width hairline).
        area: The padded box.

    Returns:
        True when at least ``_INSIDE`` of the piece lies in the area; a
        hairline counts when both its ends do.
    """
    if piece.width <= 0 or piece.height <= 0:
        return area.contains(piece.tl) and area.contains(piece.br)
    overlap = piece & area
    if overlap.is_empty:
        return False
    return overlap.width * overlap.height >= _INSIDE * piece.width * piece.height


def tighten(box: fitz.Rect, pieces: list[fitz.Rect]) -> fitz.Rect:
    """Shrink a model's box to the ink inside it.

    Args:
        box: The model's box, in PDF points.
        pieces: The page's ink (``ink``).

    Returns:
        The union of the ink mostly inside the padded box, clipped to it; the
        box itself when no ink is inside.
    """
    fitz = optional.require("fitz", "pdf")
    padded = fitz.Rect(box) + (-PAD, -PAD, PAD, PAD)
    region: Any = None  # a fitz.Rect once ink is found (see `ink` on `Any`)
    for piece in pieces:
        if not _mostly_inside(piece, padded):
            continue
        # Built from coordinates, not `|`: a hairline is an EMPTY rect, and
        # `Rect.__or__` silently ignores empty operands (see floats.py).
        if region is None:
            region = fitz.Rect(piece)
        else:
            region = fitz.Rect(
                min(region.x0, piece.x0),
                min(region.y0, piece.y0),
                max(region.x1, piece.x1),
                max(region.y1, piece.y1),
            )
    if region is None:
        return fitz.Rect(box)
    clipped = region & padded
    return fitz.Rect(box) if clipped.is_empty else clipped


def drop_nested(rects: list[fitz.Rect]) -> list[int]:
    """Indices of the rects to keep: those not mostly inside a bigger one.

    Args:
        rects: The page's boxes, in the model's order.

    Returns:
        Indices into ``rects``, in order.
    """
    keep = []
    for index, rect in enumerate(rects):
        area = rect.width * rect.height
        nested = False
        for other_index, other in enumerate(rects):
            if other_index == index or other.width * other.height <= area:
                continue
            overlap = rect & other
            if not overlap.is_empty and overlap.width * overlap.height >= _NESTED * area:
                nested = True
                break
        if not nested:
            keep.append(index)
    return keep
