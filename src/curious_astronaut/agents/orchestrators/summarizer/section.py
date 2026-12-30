"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
A section's lesson, summarized (v10.38.0): what the Knowledge Graph's
Contents view shows for a chapter or section unless the reader asks the tutor
to teach it.

Built to be quick and cheap, since a book has a hundred sections: one call on
the summarizer's model, no tools. The section's own figures are listed in the
prompt by caption, and the summary places one by writing its marker, so
nothing is searched for (Patrick: only figures from the source).

**The whole section is read**, unlike the tutor's opening pages. One longer
than ``READ_CHARS`` is read in stretches, noted side by side, and summarized
from the notes.

It speaks the tutor's own events (``Token``, ``LessonImage``,
``LessonSources``, ``LessonSummary``), so the lesson route streams, caches and
replays it as it does any lesson.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import re
from typing import Iterator

from pydantic import BaseModel, ConfigDict
from pydantic_ai import Agent

from ... import captions, events, factory, prompts, streams
from ..tutor import LessonEvent, LessonSources, LessonSummary, SectionRead, images
from .config import AGENT_ID, SECTION_NOTES_PROMPT, SECTION_SYSTEM_PROMPT

#: The most of a section one call reads: some 40,000 tokens, about fifty book
#: pages, which most chapters fit. Twice that fits a model's window too, but a
#: small model's notes on it skipped whole topics.
READ_CHARS = 120_000
#: The most figures listed for it to choose from.
FIGURES_LISTED = 40

#: A marker as the model writes it: a listed letter, or (it does) the book's own
#: number, "<<FIG 1.10>>".
_MARKER = re.compile(r"<<\s*FIG(?:URE)?\.?\s*([^<>\n]{1,24}?)\s*>>", re.IGNORECASE)
#: The end of a piece that may be a marker still arriving.
_UNFINISHED = re.compile(r"<(?:<[^<>\n]{0,32}>?)?$")
#: A printed figure number, "1.10" or "2.2(b)".
_NUMBER = re.compile(r"[A-Z]?\d+(?:[.\-]\d+)*")


class SectionSummary(BaseModel):
    """A section's summary: typed fields, so no preamble leaks in."""

    model_config = ConfigDict(extra="forbid")

    text: str
    #: One plain sentence, for the section's card on the pyramid.
    summary: str = ""


section_agent: Agent[None, SectionSummary] = Agent(
    output_type=SectionSummary,
    instructions=[SECTION_SYSTEM_PROMPT, prompts.reader_skills, prompts.today],
)
section_notes_agent: Agent[None, str] = Agent(
    output_type=str, instructions=[SECTION_NOTES_PROMPT, prompts.today]
)


def _stretches(text: str) -> list[str]:
    """A long text in pieces one call can read, cut between paragraphs.

    Args:
        text: The section's text.

    Returns:
        Pieces of at most :data:`READ_CHARS`, in order, nothing left out.
    """
    pieces: list[str] = []
    while len(text) > READ_CHARS:
        cut = text.rfind("\n\n", READ_CHARS // 2, READ_CHARS)
        cut = cut if cut > 0 else READ_CHARS
        pieces.append(text[:cut])
        text = text[cut:]
    return [*pieces, text]


def _noted(title: str, text: str) -> Iterator[images.Step | str]:
    """Notes on a section too long for one call, its stretches read side by side.

    Args:
        title: The section's title.
        text: The section's text.

    Yields:
        A ``Step`` per stretch read, then the notes, in order.
    """
    pieces = _stretches(text)
    # What to do comes after the text: a prompt that was only the text had the
    # model carry on writing the book instead of noting it.
    reading = [
        streams.submit(
            section_notes_agent.run(
                f"PART {number} OF {len(pieces)} OF THE SECTION “{title}”:\n{piece}\n\n"
                "END OF THE TEXT. Write your notes on this part now, from its first topic to its last.",
                model=factory.model_for(AGENT_ID),
            )
        )
        for number, piece in enumerate(pieces, start=1)
    ]
    notes: list[str] = []
    try:
        for number, future in enumerate(reading, start=1):
            yield images.Step(text=f"Reading part {number} of {len(pieces)}…")
            notes.append(f"NOTES ON PART {number} OF {len(pieces)}:\n{future.result().output.strip()}")
    finally:
        # One failed, or the reader stopped it: the rest needn't finish.
        for future in reading:
            future.cancel()
    yield "\n\n".join(notes)


def _letter(position: int) -> str:
    """A listed figure's letter: A to Z, then AA, AB… Letters, since numbers
    were mistaken for the document's own figure numbers.

    Args:
        position: Its 0-based place in the list.

    Returns:
        The letter.
    """
    last = chr(ord("A") + position % 26)
    return last if position < 26 else _letter(position // 26 - 1) + last


class _Placer:
    """Turns the markers the model writes into ones that show a figure.

    A listed letter names its figure; the document's own number does too, by
    the figure's label. One inside a sentence would cut it in two, so the
    sentence keeps the figure's name and the figure follows its paragraph.
    """

    def __init__(self, listed: list[images.Candidate], limit: int) -> None:
        """Set out the figures by what the model may call them.

        Args:
            listed: The figures offered, in order.
            limit: The most to show.
        """
        self.listed = listed
        self.limit = limit
        self.shown: set[int] = set()
        self.names: list[str] = []
        self.slots: dict[str, int] = {}
        for slot, figure in enumerate(listed, start=1):
            self.slots[_letter(slot - 1)] = slot
            name = captions.split_label(figure.caption)[0] or figure.label or ""
            self.names.append(name)
            number = _NUMBER.search(name)
            if number:
                self.slots.setdefault(number.group(0), slot)
        self._held = ""
        self._line = ""
        self._after: list[int] = []

    def _find(self, named: str) -> int | None:
        """The slot of the figure a marker names.

        Args:
            named: What the marker holds.

        Returns:
            Its slot, or None when no listed figure is called that.
        """
        named = named.upper()
        number = _NUMBER.search(named)
        return self.slots.get(named) or (self.slots.get(number.group(0)) if number else None)

    def _show(self, slot: int) -> Iterator[events.Token | images.LessonImage]:
        """A figure, then its marker on a line of its own.

        Args:
            slot: The figure's slot.

        Yields:
            The image and its marker; nothing once shown, or past the limit.
        """
        if slot in self.shown or len(self.shown) >= self.limit:
            return
        self.shown.add(slot)
        figure = self.listed[slot - 1]
        yield images.placed(figure, slot, figure.caption)
        yield events.Token(text=f"<<FIG {slot}>>")

    def _say(self, text: str) -> Iterator[events.Token | images.LessonImage]:
        """Plain text, a paragraph's figures following its line.

        Args:
            text: Text with no marker in it.

        Yields:
            It, and the figures waiting for each line's end.
        """
        for line in text.splitlines(keepends=True):
            words = line.rstrip("\n")
            if words:
                self._line += words
                yield events.Token(text=words)
            if line.endswith("\n"):
                yield from self._end_line()
                yield events.Token(text="\n")

    def _end_line(self) -> Iterator[events.Token | images.LessonImage]:
        """Close a line, showing the figures named inside it.

        Yields:
            Those figures, each a paragraph of its own.
        """
        waiting, self._after, self._line = self._after, [], ""
        for slot in waiting:
            if slot not in self.shown and len(self.shown) < self.limit:
                yield events.Token(text="\n\n")
                yield from self._show(slot)

    def feed(self, piece: str, last: bool = False) -> Iterator[events.Token | images.LessonImage]:
        """Take the next piece of the summary.

        Args:
            piece: The text as the model wrote it.
            last: No more is coming.

        Yields:
            What the reader gets: text, and each image ahead of its marker.
        """
        text = self._held + piece
        unfinished = None if last else _UNFINISHED.search(text)
        self._held = unfinished.group(0) if unfinished else ""
        text = text[: len(text) - len(self._held)]
        start = 0
        for marker in _MARKER.finditer(text):
            yield from self._say(text[start : marker.start()])
            start = marker.end()
            slot = self._find(marker.group(1))
            before = self._line.rstrip()
            if not before:
                if slot is not None:
                    yield from self._show(slot)
                continue
            if before[-1] not in ".!?:;":
                name = self.names[slot - 1] if slot is not None else ""
                number = _NUMBER.match(marker.group(1))
                words = name or (f"Figure {marker.group(1)}" if number else "the figure")
                yield from self._say(words)
            if slot is not None:
                self._after.append(slot)
        yield from self._say(text[start:])
        if last:
            yield from self._end_line()


def section_summary(
    title: str,
    section: SectionRead,
    figures: list[images.Candidate],
    *,
    words: int,
    limit: int,
    inside: list[str] | None = None,
    outline: list[str] | None = None,
) -> Iterator[LessonEvent]:
    """Summarize one section, streamed as a lesson.

    Args:
        title: The section's title.
        section: Its whole text, its document's title and its place.
        figures: The figures that appear in it (``contents.part_figures``).
        words: About how long the summary may run.
        limit: The most figures to show.
        inside: The titles of the sections directly inside it, for a summary
            that covers each.
        outline: The document's outline around it (``contents.outline_around``),
            for the closing "How it fits in" (v10.40.3); none, no such section.

    Yields:
        ``Token``s, each figure's ``LessonImage`` just before the text that
        marks its place, then ``LessonSources`` naming the section and
        ``LessonSummary`` for its card. For a very long section, a ``Step``
        per stretch read comes first.

    Raises:
        RuntimeError: When the run ends without a summary.
    """
    text = section.text.strip()
    heading = "THE SECTION'S TEXT"
    if len(text) > READ_CHARS:
        heading = "NOTES ON THE WHOLE SECTION, IN ORDER"
        for step in _noted(title, text):
            if isinstance(step, str):
                text = step
            else:
                yield step
        yield images.Step(text="Writing the summary…")
    listed = figures[:FIGURES_LISTED]
    parts = [f"SECTION: {title}\n"]
    if section.document:
        parts.append(f"IN: {section.document}{f', {section.place}' if section.place else ''}\n")
    parts.append(f"\n{heading}:\n{text}\n\n")
    if inside:
        parts.append(
            "THE SECTIONS INSIDE IT (the summary covers every one, in this order):\n"
            + "\n".join(f"- {name}" for name in inside)
            + "\n\n"
        )
    if listed:
        lines = [
            f"{_letter(position)}. {'' if figure.page is None else f'(p. {figure.page}) '}"
            f"{f'{figure.label}: ' if figure.label else ''}{figure.caption}"
            for position, figure in enumerate(listed)
        ]
        parts.append(f"FIGURES, BY LETTER (show at most {limit}):\n" + "\n".join(lines) + "\n\n")
    if outline:
        parts.append("THE OUTLINE:\n" + "\n".join(outline) + "\n\n")
    parts.append(
        f"Aim for about {words} words, fewer when the section is short"
        f"{', not counting how it fits in' if outline else ''}."
    )

    outcome: list[SectionSummary] = []
    placer = _Placer(listed, limit)
    for piece in streams.prose(section_agent, "".join(parts), outcome, model=factory.model_for(AGENT_ID)):
        yield from placer.feed(piece)
    yield from placer.feed("", last=True)
    yield LessonSources(paper=section.document or None, place=section.place or None)
    line = " ".join(outcome[-1].summary.split())
    if line:
        yield LessonSummary(text=line)
