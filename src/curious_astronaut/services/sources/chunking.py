"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Chunking: cut a source's extracted text into the passages the embedder indexes.

Extraction hands over a source as a list of :class:`Block` — a paragraph-ish
run of text with its page, and a flag for the blocks that open a section of
the PDF's outline. A :class:`ChunkSpec` then says how to cut it: four
strategies, sizes counted in characters or in the embedding model's tokens.

Every strategy is the same two steps at a different grain:

1. **Pieces.** The text becomes a list of pieces that are never split if they
   fit: words (``fixed``), sentences (``sentence``), or blocks — paragraphs —
   (``paragraph``, ``section``). A piece too big for a passage on its own is
   broken one level down (a paragraph into sentences, a sentence into words,
   a word into hard character cuts), so no passage ever overflows.
2. **Packing.** Pieces are packed greedily into passages up to the size; when
   the next piece won't fit, the passage closes and the next one opens with
   the trailing whole pieces that fit inside ``overlap``.

Packing runs inside a **span**, which no passage crosses: a page for the first
three strategies (so a passage cites one exact page), a section for
``section`` (which may cross pages, citing the page it starts on).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass

from ...config import ChunkingStrategy, ChunkingUnit, config
from . import embeddings
from .errors import SourceError


@dataclass(frozen=True)
class Block:
    """One paragraph-ish run of a source's text, as extraction found it.

    Attributes:
        page: Its 1-based page (PDFs), or None for a pageless source.
        text: The block's text; whitespace is normalized at chunking time.
        starts_section: True when the PDF's outline puts a heading here.
    """

    page: int | None
    text: str
    starts_section: bool = False


@dataclass(frozen=True)
class ChunkSpec:
    """How to chunk one source — the config's ``Chunking`` block, as a value.

    Stored with each source (``sources.chunking``) so the Library can show,
    and re-chunk from, what a source was actually cut with.

    Attributes:
        strategy: Where passage boundaries fall (see the module docstring).
        unit: What ``size`` and ``overlap`` count.
        size: The passage size limit.
        overlap: How much of a passage's end is carried into the next.
    """

    strategy: ChunkingStrategy
    unit: ChunkingUnit
    size: int
    overlap: int

    @classmethod
    def from_config(cls) -> ChunkSpec:
        """The library's default spec, from ``config.sources.chunking``.

        Returns:
            The spec new uploads are chunked with.
        """
        chunking = config.sources.chunking
        return cls(chunking.strategy, chunking.unit, chunking.size, chunking.overlap)

    def to_dict(self) -> dict:
        """The spec as the JSON the store and the API carry.

        Returns:
            ``{strategy, unit, size, overlap}``.
        """
        return asdict(self)


@dataclass(frozen=True)
class _Piece:
    """One unit of packing: text never split across passages, and its size."""

    page: int | None
    text: str
    size: int


Measure = Callable[[list[str]], list[int]]
"""Sizes a batch of texts in the spec's unit."""


def blocks_from_text(page: int | None, text: str) -> list[Block]:
    """Split plain text into blocks on its blank lines.

    For sources whose extractor hands over one string — a web page, whose
    ``html_to_text`` joins its block elements with blank lines.

    Args:
        page: The page every block is on (None for a pageless source).
        text: The text.

    Returns:
        One block per blank-line-separated paragraph, blanks dropped.
    """
    return [Block(page, part) for part in re.split(r"\n\s*\n", text) if part.strip()]


def chunk_blocks(blocks: Sequence[Block], spec: ChunkSpec) -> tuple[list[tuple[int | None, str]], ChunkSpec]:
    """Cut a source's blocks into passages, the way ``spec`` says.

    Args:
        blocks: The source's text, in reading order.
        spec: How to cut it.

    Returns:
        ``([(page, passage_text)], applied_spec)``. The applied spec differs
        from ``spec`` in two cases, so what's stored says what really
        happened: ``section`` on a source with no outline headings becomes
        ``paragraph``, and a token size above the model's input limit is
        lowered to that limit.

    Raises:
        SourceError: When the unit is tokens and the embedding model (which
            owns the tokenizer) is unavailable.
    """
    measure, gap, spec = _measurer(spec)
    if spec.strategy == "section" and not any(block.starts_section for block in blocks):
        spec = ChunkSpec("paragraph", spec.unit, spec.size, spec.overlap)
    passages: list[tuple[int | None, str]] = []
    for span in _spans(blocks, by_section=spec.strategy == "section"):
        pieces = _pieces(span, spec, measure)
        passages.extend(_pack(pieces, spec.size, spec.overlap, gap))
    return passages, spec


def _measurer(spec: ChunkSpec) -> tuple[Measure, int, ChunkSpec]:
    """Pick how sizes are counted, and what the space between pieces costs.

    Args:
        spec: The requested spec.

    Returns:
        ``(measure, gap, spec)``: a batch sizer, the size of the space joining
        two pieces (one character; no tokens — whitespace isn't a word-piece),
        and the spec with a token size clamped to the model's limit.

    Raises:
        SourceError: When counting tokens without an embedding model.
    """
    if spec.unit == "characters":
        return (lambda texts: [len(text) for text in texts]), 1, spec
    limit = embeddings.max_tokens()
    if limit is None:
        raise SourceError("Embedding model unavailable — cannot count tokens.")
    if spec.size > limit:
        spec = ChunkSpec(spec.strategy, spec.unit, limit, min(spec.overlap, limit - 1))

    def measure(texts: list[str]) -> list[int]:
        counts = embeddings.count_tokens(texts)
        if counts is None:
            raise SourceError("Embedding model unavailable — cannot count tokens.")
        return counts

    return measure, 0, spec


def _spans(blocks: Sequence[Block], by_section: bool) -> list[list[Block]]:
    """Group blocks into the runs no passage may cross.

    Args:
        blocks: The source's blocks, in reading order.
        by_section: Break at outline headings (the ``section`` strategy) rather
            than at pages.

    Returns:
        The spans, in order; each non-empty.
    """
    spans: list[list[Block]] = []
    for block in blocks:
        if not spans:
            spans.append([block])
            continue
        if by_section:
            breaks = block.starts_section
        else:
            breaks = block.page != spans[-1][-1].page
        if breaks:
            spans.append([block])
        else:
            spans[-1].append(block)
    return spans


_SENTENCE_END = re.compile(r"(?<=[.!?])[\"'”’)\]]*\s+(?=[\"'“‘(\[]?[A-Z0-9])")
"""A sentence boundary: end punctuation (plus closing quotes/brackets), space,
and a capital or digit next. A heuristic — "e.g. Smith" splits — but a wrong
split only costs a boundary, never text."""


def _sentences(text: str) -> list[str]:
    """Split normalized text into sentences.

    Args:
        text: Whitespace-normalized text.

    Returns:
        The sentences, in order.
    """
    return [part for part in _SENTENCE_END.split(text) if part]


def _pieces(span: list[Block], spec: ChunkSpec, measure: Measure) -> list[_Piece]:
    """Break a span into the strategy's pieces, each small enough to pack.

    Args:
        span: The blocks of one span.
        spec: The (applied) spec.
        measure: The unit's batch sizer.

    Returns:
        The pieces, in order, every one no bigger than ``spec.size``.
    """
    texts = [(block.page, " ".join(block.text.split())) for block in span]
    texts = [(page, text) for page, text in texts if text]
    levels = {"fixed": 2, "sentence": 1, "paragraph": 0, "section": 0}
    start = levels[spec.strategy]
    if start == 1:
        texts = [(page, sentence) for page, text in texts for sentence in _sentences(text)]
    elif start == 2:
        texts = [(page, word) for page, text in texts for word in text.split()]
    return _fit(texts, start, spec.size, measure)


def _fit(texts: list[tuple[int | None, str]], level: int, size: int, measure: Measure) -> list[_Piece]:
    """Measure pieces, breaking any too big one level finer, recursively.

    Levels: 0 = block, 1 = sentence, 2 = word, 3 = hard character cut.

    Args:
        texts: ``(page, text)`` pieces at ``level``.
        level: Their grain.
        size: The passage size limit.
        measure: The unit's batch sizer.

    Returns:
        The pieces with sizes, oversized ones replaced by their finer parts.
    """
    if not texts:
        return []
    sizes = measure([text for _, text in texts])
    pieces: list[_Piece] = []
    for (page, text), piece_size in zip(texts, sizes):
        if piece_size <= size or level >= 3:
            pieces.append(_Piece(page, text, piece_size))
            continue
        if level == 0:
            finer = _sentences(text)
        elif level == 1:
            finer = text.split()
        else:
            # One "word" bigger than a whole passage (a run-on URL, garbage
            # from a broken text layer): cut it into proportional slices.
            slices = -(-piece_size // size)
            width = -(-len(text) // slices)
            finer = [text[offset : offset + width] for offset in range(0, len(text), width)]
        if finer == [text]:  # couldn't break at this level; try the next
            pieces.extend(_fit([(page, text)], level + 1, size, measure))
        else:
            pieces.extend(_fit([(page, part) for part in finer], level + 1, size, measure))
    return pieces


def _pack(pieces: list[_Piece], size: int, overlap: int, gap: int) -> list[tuple[int | None, str]]:
    """Pack pieces greedily into passages, carrying an overlap between them.

    Args:
        pieces: The span's pieces, each no bigger than ``size``.
        size: The passage size limit.
        overlap: How much of a closed passage's tail opens the next.
        gap: What the space joining two pieces costs.

    Returns:
        ``[(page, text)]`` — each passage's page is its first piece's.
    """
    passages: list[tuple[int | None, str]] = []
    window: list[_Piece] = []
    used = 0
    for piece in pieces:
        cost = piece.size + (gap if window else 0)
        if window and used + cost > size:
            passages.append(_emit(window))
            window = _carry(window, min(overlap, size - piece.size - gap), gap)
            used = sum(kept.size for kept in window) + gap * max(len(window) - 1, 0)
            cost = piece.size + (gap if window else 0)
        window.append(piece)
        used += cost
    if window:
        passages.append(_emit(window))
    return passages


def _carry(window: list[_Piece], budget: int, gap: int) -> list[_Piece]:
    """The trailing whole pieces of a closed passage that fit in ``budget``.

    Never the whole window — a passage that only repeats the last one adds
    nothing, and carrying everything would stop packing from advancing.

    Args:
        window: The passage just closed.
        budget: The most the carried pieces may total.
        gap: What the space joining two pieces costs.

    Returns:
        The carried pieces, in order (possibly none).
    """
    carried: list[_Piece] = []
    total = 0
    for piece in reversed(window[1:]):
        cost = piece.size + (gap if carried else 0)
        if total + cost > budget:
            break
        carried.insert(0, piece)
        total += cost
    return carried


def _emit(window: list[_Piece]) -> tuple[int | None, str]:
    """Join a window's pieces into one passage.

    Args:
        window: The passage's pieces.

    Returns:
        ``(page, text)`` — the first piece's page.
    """
    return window[0].page, " ".join(piece.text for piece in window)
