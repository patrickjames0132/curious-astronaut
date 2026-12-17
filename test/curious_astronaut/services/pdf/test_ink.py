"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Page geometry for the vision figure finder (services/pdf/ink.py): a page image
no Claude model resizes, pixel boxes back to points, a loose box shrunk to the
ink inside it (text labels kept, a surrounding panel ignored), and nested
boxes dropped.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import fitz

from curious_astronaut.services.pdf import ink


def _page() -> tuple[fitz.Document, fitz.Page]:
    """A letter page: a grey panel around a chart, the chart's frame and an
    axis label outside the frame, and a paragraph line beside it."""
    doc = fitz.open()
    page = doc.new_page(width=612, height=792)
    page.draw_rect(fitz.Rect(60, 250, 560, 520), color=None, fill=(0.9, 0.9, 0.9))  # panel
    page.draw_rect(fitz.Rect(220, 300, 420, 450), color=(0, 0, 0), width=1)  # chart frame
    page.draw_line(fitz.Point(220, 460), fitz.Point(420, 460))  # an axis hairline
    page.insert_text((180, 380), "Reward")  # the y-axis label, left of the frame
    page.insert_text((70, 600), "A paragraph of body text well below the chart.")
    return doc, page


def test_the_page_image_fits_without_resizing():
    doc, page = _page()
    png, width, height = ink.page_image(page)
    assert png.startswith(b"\x89PNG")
    assert ink._fits(width, height)
    # Close to the limit, so the model sees the page as large as it can.
    assert width * height > 0.85 * ink.MAX_TOKENS * 28 * 28
    doc.close()


def test_pixel_boxes_convert_to_points_and_clamp():
    doc, page = _page()
    rect = ink.to_points(page, (612, 792, -50, 0), 1224, 1584)  # corners swapped, off-page
    assert (rect.x0, rect.y0, rect.x1, rect.y1) == (0, 0, 306, 396)
    assert ink.to_points(page, (10, 10, 11, 11), 1224, 1584) is None  # too small
    doc.close()


def test_a_loose_box_shrinks_to_its_ink_keeping_the_label():
    doc, page = _page()
    loose = fitz.Rect(170, 290, 430, 470)  # the model's box: slack all round
    tight = ink.tighten(loose, ink.ink(page))
    assert 170 <= tight.x0 < 182  # reaches the "Reward" label, which is text
    assert 299 <= tight.y0 <= 301
    assert 419 <= tight.x1 <= 421
    assert 459 <= tight.y1 <= 462  # the hairline axis counts
    # The panel the chart sits in is mostly outside the box: ignored.
    assert tight.x0 > 60 and tight.y1 < 520
    doc.close()


def test_a_box_with_no_ink_stays_as_drawn():
    doc, page = _page()
    empty = fitz.Rect(450, 650, 560, 760)
    assert ink.tighten(empty, ink.ink(page)) == empty
    doc.close()


def test_a_box_never_grows_past_its_padding():
    doc, page = _page()
    # A box cutting the frame: the frame is mostly inside, but the result is
    # clipped to the padded box rather than following it out.
    partial = fitz.Rect(220, 300, 400, 450)
    tight = ink.tighten(partial, ink.ink(page))
    assert tight.x1 <= 400 + ink.PAD
    doc.close()


def test_nested_boxes_are_dropped():
    rects = [fitz.Rect(0, 0, 100, 100), fitz.Rect(10, 10, 50, 50), fitz.Rect(200, 0, 300, 100)]
    assert ink.drop_nested(rects) == [0, 2]
