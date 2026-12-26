"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Criticisms card's service (services/reviews): which source answers,
how verified ids become quotes from real citing papers, and the cache.
Both sources and the reviewer are stubbed; no network, no model.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest

from curious_astronaut.agents.orchestrators import reviewer
from curious_astronaut.agents.orchestrators.tutor import PaperSection
from curious_astronaut.integrations import semantic_scholar as s2
from curious_astronaut.services import reviews

PAPER = {"id": "CorpusId:1", "arxiv_id": "1706.03762", "title": "Attention Is All You Need",
         "authors": "Vaswani, Shazeer", "year": 2017, "url": "https://arxiv.org/abs/1706.03762"}


def citer(corpus_id: int, title: str, citations: int, *sentences: str) -> dict:
    """A ``{"node", "sentences"}`` entry as either source returns it."""
    node = {"id": f"CorpusId:{corpus_id}", "arxiv_id": None, "title": title, "year": 2020,
            "authors": "Someone", "citation_count": citations, "url": "", "abstract": None}
    return {"node": node, "sentences": list(sentences)}


CITERS = [
    citer(2, "Linformer", 3000, "Self-attention is quadratic [1].", "We fix that."),
    citer(3, "FlashAttention", 5000, "Standard attention [1] is memory-bound."),
]


@pytest.fixture()
def calls(monkeypatch):
    """Stub both sources and the reviewer; record what was asked."""
    seen: dict = {"live": 0, "review": [], "abstracts": [], "address": []}

    monkeypatch.setattr(reviews.corpus_source, "citing_sentences",
                        lambda paper, ref, limit: CITERS)

    def live(ref, limit):
        seen["live"] += 1
        return CITERS

    monkeypatch.setattr(reviews.s2, "citing_sentences", live)

    def review(target, sentences):
        seen["review"].append((target, sentences))
        return reviewer.Review(
            themes=[reviewer.Theme(name="Quadratic cost", summary="It scales badly.",
                                   sentence_ids=["s0", "s2"])],
            critiques=2, judged=len(sentences),
        )

    monkeypatch.setattr(reviews.reviewer, "review", review)

    def get_papers(ids, fields):
        seen["abstracts"].append(list(ids))
        # FlashAttention has an abstract; Linformer doesn't.
        return {"CorpusId:3": {"abstract": "IO-aware exact attention."}, "CorpusId:2": {"abstract": None}}

    monkeypatch.setattr(reviews.s2, "get_papers", get_papers)

    def address(target, criticisms, candidates):
        seen["address"].append((criticisms, candidates))
        return [reviewer.Way(criticism=1, paper="P1", approach="Tiled exact attention",
                             how="Computes it in on-chip tiles.", tradeoff=None,
                             quote="IO-aware exact attention.")]

    monkeypatch.setattr(reviews.reviewer, "address", address)
    return seen


def test_s2_ref_prefers_arxiv_then_s2_ids_then_doi():
    assert reviews.s2_ref(PAPER) == "arXiv:1706.03762"
    assert reviews.s2_ref({"id": "CorpusId:9"}) == "CorpusId:9"
    assert reviews.s2_ref({"id": "a" * 40}) == "a" * 40
    assert reviews.s2_ref({"id": "W123", "url": "https://doi.org/10.1/x"}) == "DOI:10.1/x"
    assert reviews.s2_ref({"id": "W123", "url": "https://openalex.org/W123"}) is None


def test_build_turns_verified_ids_into_quotes_from_real_citers(calls):
    card = reviews.build(PAPER)
    assert card["source"] == "corpus" and calls["live"] == 0
    assert (card["citers"], card["sentences"], card["critiques"]) == (2, 3, 2)
    target, sentences = calls["review"][0]
    assert target.title == PAPER["title"] and target.year == 2017
    assert [sentence.id for sentence in sentences] == ["s0", "s1", "s2"]
    [theme] = card["themes"]
    assert theme["papers"] == 2
    # Quotes are ordered by the citing paper's citation count, word for word.
    assert [(quote["text"], quote["paper"]["title"]) for quote in theme["quotes"]] == [
        ("Standard attention [1] is memory-bound.", "FlashAttention"),
        ("Self-attention is quadratic [1].", "Linformer"),
    ]
    assert set(theme["quotes"][0]["paper"]) == {
        "id", "arxiv_id", "title", "year", "authors", "citation_count", "url"
    }


def test_build_asks_for_ways_from_the_citers_with_abstracts(calls):
    [theme] = reviews.build(PAPER)["themes"]
    assert calls["abstracts"] == [["CorpusId:3", "CorpusId:2"]]
    [(criticisms, candidates)] = calls["address"]
    assert [criticism.name for criticism in criticisms] == ["Quadratic cost"]
    # Only the citer with an abstract is a candidate, with the sentence raising it.
    [candidate] = candidates[1]
    assert (candidate.id, candidate.title, candidate.abstract, candidate.sentence) == (
        "P1", "FlashAttention", "IO-aware exact attention.", "Standard attention [1] is memory-bound.")
    [way] = theme["ways"]
    assert (way["approach"], way["how"], way["tradeoff"], way["quote"]) == (
        "Tiled exact attention", "Computes it in on-chip tiles.", None, "IO-aware exact attention.")
    assert way["paper"]["title"] == "FlashAttention" and set(way["paper"]) == set(theme["quotes"][0]["paper"])


def test_no_themes_asks_for_no_abstracts_or_ways(calls, monkeypatch):
    monkeypatch.setattr(reviews.reviewer, "review",
                        lambda target, sentences: reviewer.Review(themes=[], critiques=0, judged=3))
    assert reviews.build(PAPER)["themes"] == []
    assert calls["abstracts"] == [] and calls["address"] == []


def test_build_falls_back_to_live_when_the_corpus_cannot_serve(calls, monkeypatch):
    monkeypatch.setattr(reviews.corpus_source, "citing_sentences", lambda paper, ref, limit: None)
    assert reviews.build(PAPER)["source"] == "live" and calls["live"] == 1


def test_a_paper_semantic_scholar_cannot_name_is_an_answer_not_a_failure(calls, monkeypatch):
    card = reviews.build({"id": "W123", "title": "An OpenAlex-only paper"})
    assert card == {"source": None, "citers": 0, "sentences": 0, "critiques": 0, "themes": []}

    def missing(ref, limit):
        raise s2.S2Error("not found", status=404)

    monkeypatch.setattr(reviews.corpus_source, "citing_sentences", lambda paper, ref, limit: None)
    monkeypatch.setattr(reviews.s2, "citing_sentences", missing)
    assert reviews.build(PAPER)["source"] is None
    assert calls["review"] == []


def test_the_card_is_cached_until_asked_fresh(calls):
    first = reviews.peer_reviews(PAPER)
    assert reviews.peer_reviews(PAPER) == first
    assert len(calls["review"]) == 1
    reviews.peer_reviews(PAPER, fresh=True)
    assert len(calls["review"]) == 2


def test_a_cached_live_card_gives_way_once_the_corpus_can_answer(calls, monkeypatch):
    # Gathered while the corpus couldn't serve the paper (off, or half-built).
    monkeypatch.setattr(reviews.corpus_source, "citing_sentences", lambda paper, ref, limit: None)
    assert reviews.peer_reviews(PAPER)["source"] == "live"
    assert reviews.peer_reviews(PAPER)["source"] == "live"  # still the best there is
    assert len(calls["review"]) == 1
    monkeypatch.setattr(reviews.corpus_source, "citing_sentences", lambda paper, ref, limit: CITERS)
    assert reviews.peer_reviews(PAPER)["source"] == "corpus"
    assert len(calls["review"]) == 2


def test_a_live_card_is_kept_a_day_at_most(calls, monkeypatch):
    monkeypatch.setattr(reviews.corpus_source, "citing_sentences", lambda paper, ref, limit: None)
    reviews.peer_reviews(PAPER)
    monkeypatch.setattr(reviews, "LIVE_CACHE_SECONDS", -1)
    reviews.peer_reviews(PAPER)
    assert len(calls["review"]) == 2


CARD = {"source": "corpus", "citers": 2, "sentences": 3, "critiques": 2,
        "themes": [{"name": "Quadratic cost", "summary": "It scales badly.", "papers": 1, "quotes": []}]}


@pytest.fixture()
def placing(monkeypatch):
    """Stub the sections and the placer; record what was asked."""
    seen: dict = {"sections": [], "place": []}

    def paper_sections(document, source, provider):
        seen["sections"].append((document, source, provider))
        return [PaperSection(id="S3", heading="3 Attention", text="Attention is quadratic in length.")]

    def place(criticisms, sections):
        seen["place"].append(criticisms)
        return [reviewer.Pin(criticism=1, section="S3", quote="Attention is quadratic in length.")]

    monkeypatch.setattr(reviews.reader_sections, "paper_sections", paper_sections)
    monkeypatch.setattr(reviews.reviewer, "place", place)
    return seen


def test_notes_need_a_card_already_gathered(placing, calls):
    # No card yet: nothing gathered, nothing placed.
    assert reviews.notes(PAPER, "1706.03762", "text", "s2") == {"card": None, "pins": []}
    assert calls["review"] == [] and placing["place"] == []


def test_notes_pin_the_cached_card_once(placing):
    reviews.cache.set(reviews.cache_key(PAPER), CARD)
    first = reviews.notes(PAPER, "1706.03762", "text", "s2")
    assert first["card"] == CARD
    assert first["pins"] == [{"criticism": 1, "section": "S3", "quote": "Attention is quadratic in length."}]
    assert placing["place"][0][0].number == 1 and placing["place"][0][0].name == "Quadratic cost"
    # The same card again: from the cache, no second placement.
    assert reviews.notes(PAPER, "1706.03762", "text", "s2") == first
    assert len(placing["place"]) == 1
    # The PDF is pinned on its own.
    reviews.notes(PAPER, "1706.03762", "pdf", "s2")
    assert placing["sections"][-1] == ("1706.03762", "pdf", "s2") and len(placing["place"]) == 2


def test_a_card_with_no_criticisms_has_no_notes(placing):
    reviews.cache.set(reviews.cache_key(PAPER), {**CARD, "themes": []})
    assert reviews.notes(PAPER, "1706.03762", "text", "s2")["pins"] == []
    assert placing["place"] == []


ADDRESSED_CARD = {**CARD, "themes": [{
    "name": "Quadratic cost", "summary": "It scales badly.", "papers": 2,
    "quotes": [{"text": "a", "paper": {"id": "CorpusId:7", "year": 2021}},
               {"text": "b", "paper": {"id": "CorpusId:8", "year": 2019}}],
    "ways": [{"approach": "Sparse attention", "how": "A few keys.", "tradeoff": None,
              "paper": {"id": "CorpusId:7"}}],
}]}


@pytest.fixture()
def briefing(monkeypatch):
    """Stub the briefer; record what it was given."""
    seen: list = []

    def stream_criticisms(title, criticisms):
        seen.append((title, criticisms))
        yield "Cost"
        yield reviews.briefer.CriticismsBriefing(summary="Cost [1].", cited=[1], read=1)

    monkeypatch.setattr(reviews.briefer, "stream_criticisms", stream_criticisms)
    return seen


def test_the_briefing_needs_a_card_already_gathered(briefing, calls):
    assert list(reviews.briefing_events(PAPER)) == []
    assert briefing == []


def test_the_briefing_reads_the_card_and_is_kept_with_it(briefing):
    reviews.cache.set(reviews.cache_key(PAPER), ADDRESSED_CARD)
    # Peeking before one is written: nothing, and no write.
    assert list(reviews.briefing_events(PAPER, peek=True)) == []
    events = list(reviews.briefing_events(PAPER))
    assert events == [("summary", "Cost"), ("done", {"summary": "Cost [1].", "cited": [1], "read": 1})]
    title, criticisms = briefing[0]
    assert title == "Attention Is All You Need"
    assert criticisms[0].years == "2019–2021" and criticisms[0].papers == 2
    assert criticisms[0].ways[0].approach == "Sparse attention"
    # Kept: a peek or a second ask answers at once, without the briefer.
    assert list(reviews.briefing_events(PAPER, peek=True)) == [events[-1]]
    list(reviews.briefing_events(PAPER))
    assert len(briefing) == 1
    # Fresh writes it anew; a regathered card with other criticisms has its own.
    list(reviews.briefing_events(PAPER, fresh=True))
    assert len(briefing) == 2
    reviews.cache.set(reviews.cache_key(PAPER), {**ADDRESSED_CARD, "themes": [
        {**ADDRESSED_CARD["themes"][0], "name": "Memory"}]})
    assert list(reviews.briefing_events(PAPER, peek=True)) == []
