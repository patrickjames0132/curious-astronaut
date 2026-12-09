"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Chunking strategies (sources/chunking.py): what each strategy keeps whole,
the size and overlap contracts every one shares, the spans no passage
crosses, the token unit, and the two cases where the applied spec differs
from the one asked for.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest

from curious_astronaut.services.sources import SourceError, embeddings
from curious_astronaut.services.sources.chunking import (
    Block,
    ChunkSpec,
    blocks_from_text,
    chunk_blocks,
)


def spec(strategy="fixed", unit="characters", size=300, overlap=60) -> ChunkSpec:
    """A spec with test-sized defaults."""
    return ChunkSpec(strategy, unit, size, overlap)


def texts(passages) -> list[str]:
    """Just the passage texts."""
    return [text for _, text in passages]


WORDS = " ".join(f"word{index:03d}" for index in range(200))  # ~1600 chars


# --- the contracts every strategy shares --------------------------------------------

@pytest.mark.parametrize("strategy", ["fixed", "sentence", "paragraph", "section"])
def test_no_passage_overflows_and_no_word_is_lost_or_cut(strategy):
    sentences = " ".join(f"Sentence {index} says word{index:03d} here." for index in range(60))
    blocks = [Block(1, sentences), Block(1, WORDS)]
    passages, _ = chunk_blocks(blocks, spec(strategy))
    for text in texts(passages):
        assert len(text) <= 300
    every_word = set(" ".join(block.text for block in blocks).split())
    assert set(" ".join(texts(passages)).split()) == every_word


def test_blank_text_makes_no_passages():
    assert chunk_blocks([Block(1, "  \n\t ")], spec()) == ([], spec())


def test_overlap_carries_whole_words_into_the_next_passage():
    passages = texts(chunk_blocks([Block(1, WORDS)], spec(size=300, overlap=60))[0])
    assert len(passages) > 3
    for previous, following in zip(passages, passages[1:]):
        carried = following.split()[0]
        assert carried in previous.split()  # a whole word, never part of one
        assert previous.split()[-1] in following.split()
    assert passages[-1].endswith("word199")


def test_no_overlap_means_no_repeated_words():
    passages = texts(chunk_blocks([Block(1, WORDS)], spec(overlap=0))[0])
    joined = " ".join(passages).split()
    assert joined == WORDS.split()


def test_a_word_bigger_than_a_passage_is_cut_rather_than_overflowing():
    passages = texts(chunk_blocks([Block(1, "x" * 1000)], spec(size=300, overlap=0))[0])
    assert all(len(text) <= 300 for text in passages)
    assert "".join(passages) == "x" * 1000


# --- what each strategy keeps whole --------------------------------------------------

def test_sentence_passages_end_on_a_sentence():
    text = " ".join(f"This is sentence number {index} of the page." for index in range(40))
    for passage in texts(chunk_blocks([Block(1, text)], spec("sentence"))[0]):
        assert passage.startswith("This is") and passage.endswith("of the page.")


def test_paragraph_strategy_keeps_paragraphs_whole_when_they_fit():
    paragraphs = [f"Paragraph {index}. " + "filler " * 20 for index in range(6)]
    passages = texts(chunk_blocks([Block(1, text) for text in paragraphs], spec("paragraph"))[0])
    normalized = [" ".join(text.split()) for text in paragraphs]
    for passage in passages:
        # Every passage is a run of whole paragraphs, never a fragment of one.
        assert passage.startswith("Paragraph")
        assert any(passage.endswith(paragraph) for paragraph in normalized)


def test_an_oversized_paragraph_is_split_on_its_sentences():
    long_paragraph = " ".join(f"Claim {index} is made in full here." for index in range(30))
    passages = texts(chunk_blocks([Block(1, long_paragraph)], spec("paragraph"))[0])
    assert len(passages) > 1
    for passage in passages:
        assert passage.startswith("Claim") and passage.endswith("in full here.")


# --- spans: pages, or sections ------------------------------------------------------

def test_page_strategies_never_cross_a_page():
    blocks = [Block(1, "Alpha alpha alpha."), Block(2, "Beta beta beta.")]
    for strategy in ("fixed", "sentence", "paragraph"):
        passages, _ = chunk_blocks(blocks, spec(strategy))
        assert passages == [(1, "Alpha alpha alpha."), (2, "Beta beta beta.")]


def test_section_passages_cross_pages_but_never_a_heading():
    blocks = [
        Block(1, "6.4 Sarsa", starts_section=True),
        Block(1, "Sarsa is on-policy."),
        Block(2, "It learns the safer path."),  # same section, next page
        Block(2, "6.5 Q-learning", starts_section=True),
        Block(2, "Q-learning is off-policy."),
    ]
    passages, applied = chunk_blocks(blocks, spec("section"))
    assert applied.strategy == "section"
    assert passages == [
        (1, "6.4 Sarsa Sarsa is on-policy. It learns the safer path."),  # cites its first page
        (2, "6.5 Q-learning Q-learning is off-policy."),
    ]


def test_section_without_an_outline_falls_back_to_paragraph():
    passages, applied = chunk_blocks([Block(1, "Text."), Block(2, "More.")], spec("section"))
    assert applied == spec("paragraph")
    assert passages == [(1, "Text."), (2, "More.")]  # pages respected again


def test_blocks_from_text_splits_on_blank_lines():
    assert blocks_from_text(None, "One\nline.\n\n  \n\nTwo.") == [
        Block(None, "One\nline."),
        Block(None, "Two."),
    ]


# --- the token unit -----------------------------------------------------------------

def test_tokens_measure_with_the_models_tokenizer(stub_embeddings):
    # The stub counts one token per word.
    passages, applied = chunk_blocks([Block(1, WORDS)], spec(unit="tokens", size=50, overlap=10))
    assert applied.size == 50
    assert all(len(text.split()) <= 50 for text in texts(passages))
    assert texts(passages)[1].split()[:10] == texts(passages)[0].split()[-10:]


def test_a_token_size_past_the_model_limit_is_lowered_to_it(stub_embeddings):
    passages, applied = chunk_blocks(
        [Block(1, WORDS + " " + WORDS)], spec(unit="tokens", size=1000, overlap=20)
    )
    assert (applied.size, applied.overlap) == (254, 20)  # the stub's MiniLM budget
    assert all(len(text.split()) <= 254 for text in texts(passages))


def test_tokens_need_the_embedding_model(monkeypatch):
    monkeypatch.setattr(embeddings, "max_tokens", lambda: None)
    with pytest.raises(SourceError, match="count tokens"):
        chunk_blocks([Block(1, "text")], spec(unit="tokens"))
