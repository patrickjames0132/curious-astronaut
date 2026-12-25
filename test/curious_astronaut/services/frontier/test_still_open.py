"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
What's still open (services/frontier/still_open): which sections a paper's
open problems are read from, which papers are read, and the streamed,
cached answer. The card, the renders and the model are stubbed; no network.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from curious_astronaut.agents.orchestrators import questioner
from curious_astronaut.services.frontier import still_open

PAPER = {"id": "CorpusId:1", "arxiv_id": "1312.5602", "title": "Playing Atari", "url": None}


def section(title: str, *paragraphs: str, level: int = 1) -> dict:
    """A document section with paragraphs, as ``parse_document`` builds them."""
    return {
        "title": [{"kind": "text", "text": title}],
        "level": level,
        "blocks": [{"kind": "paragraph", "inlines": [{"kind": "text", "text": text}]}
                   for text in paragraphs],
    }


def document(*sections: dict) -> dict:
    """An available document."""
    return {"available": True, "sections": list(sections)}


def test_a_dedicated_section_is_read_whole_with_its_subsections():
    doc = document(
        section("1 Introduction", "We study something that remains open in the intro."),
        section("6 Limitations and Future Work", "Our method needs a large replay buffer to work."),
        section("6.1 Scaling", "Scaling past one billion frames is left for future work.", level=2),
        section("7 Conclusion", "In the future, this conclusion should not be read at all."),
    )
    found = still_open.passages(doc)
    assert [sentence for _heading, sentence in found] == [
        "Our method needs a large replay buffer to work.",
        "Scaling past one billion frames is left for future work.",
    ]
    assert found[0][0] == "6 Limitations and Future Work"


def test_without_one_a_conclusion_gives_only_its_forward_looking_sentences():
    doc = document(section(
        "7 Conclusion",
        "In this work, we presented a new model for playing Atari games. "
        "However, credit assignment over long horizons remains an open problem.",
    ))
    assert [sentence for _heading, sentence in still_open.passages(doc)] == [
        "However, credit assignment over long horizons remains an open problem.",
    ]


def test_a_venue_checklist_and_an_unavailable_render_give_nothing():
    checklist = document(section(
        "NeurIPS Paper Checklist",
        "Limitations: Answer: [Yes] Justification: we discuss our limitations at length.",
    ), section("Limitations", "Answer: [Yes] Justification: see the section on what we left."))
    assert still_open.passages(checklist) == []
    assert still_open.passages({"available": False}) == []


def test_it_reads_the_arxiv_rows_streams_progress_and_is_cached(monkeypatch):
    card = {
        "source": "s2",
        "papers": [
            {"id": "CorpusId:2", "arxiv_id": "2612.00001", "title": "Older", "relation": "citer",
             "pub_date": "2026-11-05", "citation_count": 3},
            {"id": "CorpusId:3", "arxiv_id": "2612.00002", "title": "Newer", "relation": "related",
             "pub_date": "2026-12-10", "recommended_by": 2},
            {"id": "CorpusId:4", "arxiv_id": None, "title": "Not on arXiv", "relation": "citer"},
        ],
    }
    monkeypatch.setattr(still_open, "latest", lambda *args, **kwargs: card)
    fetched: list[str] = []

    def get_document(arxiv_id):
        fetched.append(arxiv_id)
        return document(section("Limitations", f"Paper {arxiv_id} leaves long horizons open."))

    monkeypatch.setattr(still_open.arxiv_document, "get_document", get_document)
    asked = []

    def ask(target, papers):
        asked.append(papers)
        ids = [sentence.id for paper in papers for sentence in paper.sentences]
        return questioner.verify(questioner.Draft(questions=[questioner.DraftQuestion(
            question="Can long horizons be learned?", summary="Hard.", sentence_ids=ids)]), papers)

    monkeypatch.setattr(questioner, "ask", ask)
    window = (PAPER, "s2", "2026-11-01", "2026-12-19")
    assert list(still_open.open_events(*window, peek=True)) == []
    events = list(still_open.open_events(*window))
    kinds = [kind for kind, _value in events]
    assert kinds == ["progress", "progress", "progress", "done"]
    assert events[0][1] == {"read": 0, "total": 2} and events[2][1] == {"read": 2, "total": 2}
    assert sorted(fetched) == ["2612.00001", "2612.00002"]
    # Sentences are numbered across the window, paper by paper.
    assert [sentence.id for paper in asked[0] for sentence in paper.sentences] == [1, 2]
    done = events[-1][1]
    assert (done["read"], done["tried"], done["arxiv"], done["total"]) == (2, 2, 2, 3)
    # It names the papers it read, so a narrower window can be cut from it.
    assert sorted(done["tried_ids"]) == sorted(done["read_ids"]) == ["CorpusId:2", "CorpusId:3"]
    # The newest paper raising it first.
    assert [raiser["paper_id"] for raiser in done["questions"][0]["raisers"]] == [
        "CorpusId:3", "CorpusId:2"]
    # Cached: a peek and a plain ask both answer at once, with no fetch.
    assert list(still_open.open_events(*window, peek=True)) == [("done", done)]
    assert list(still_open.open_events(*window)) == [("done", done)] and len(asked) == 1
    list(still_open.open_events(*window, fresh=True))
    assert len(asked) == 2


def test_a_failed_render_reads_as_nothing_to_read(monkeypatch):
    card = {"source": "s2", "papers": [{"id": "CorpusId:2", "arxiv_id": "2612.00001",
                                        "title": "Broken", "relation": "citer"}]}
    monkeypatch.setattr(still_open, "latest", lambda *args, **kwargs: card)

    def get_document(arxiv_id):
        raise OSError("arXiv down")

    monkeypatch.setattr(still_open.arxiv_document, "get_document", get_document)
    events = list(still_open.open_events(PAPER, "s2", "2026-11-01", "2026-12-19"))
    assert events[-1] == ("done", {"questions": [], "read": 0, "tried": 1, "arxiv": 1, "total": 1,
                                   "tried_ids": ["CorpusId:2"], "read_ids": []})
    # Not kept: arXiv down mustn't read as "nothing open" for a day.
    assert list(still_open.open_events(PAPER, "s2", "2026-11-01", "2026-12-19", peek=True)) == []


def test_a_narrower_window_is_cut_from_a_wider_one_without_a_model_call(monkeypatch):
    wide_card = {"source": "s2", "papers": [
        {"id": "CorpusId:2", "arxiv_id": "2612.00001", "title": "Old", "pub_date": "2026-10-05"},
        {"id": "CorpusId:3", "arxiv_id": "2612.00002", "title": "New", "pub_date": "2026-12-10"},
        {"id": "CorpusId:4", "arxiv_id": None, "title": "Offline", "pub_date": "2026-12-11"},
    ]}
    narrow_card = {"source": "s2", "papers": [row for row in wide_card["papers"] if row["pub_date"] >= "2026-12"]}
    monkeypatch.setattr(still_open, "latest",
                        lambda paper, provider, since, until, **kwargs: wide_card if since < "2026-12" else narrow_card)
    monkeypatch.setattr(still_open.arxiv_document, "get_document",
                        lambda arxiv_id: document(section("Limitations", f"Paper {arxiv_id} leaves long horizons open.")))
    asked = []

    def ask(target, papers):
        asked.append(papers)
        ids = [paper.sentences[0].id for paper in papers]
        return questioner.verify(questioner.Draft(questions=[
            questioner.DraftQuestion(question="Both?", summary="Both.", sentence_ids=ids),
            questioner.DraftQuestion(question="Only the old one?", summary="Old.", sentence_ids=ids[:1]),
        ]), papers)

    monkeypatch.setattr(questioner, "ask", ask)
    narrow = (PAPER, "s2", "2026-12-01", "2026-12-19")
    # Nothing answered yet: a peek has nothing to cut from.
    assert list(still_open.open_events(*narrow, peek=True)) == []
    list(still_open.open_events(PAPER, "s2", "2026-09-01", "2026-12-19"))
    assert len(asked) == 1
    # Inside the answered window: cut from it, on a peek too, with no call.
    [(kind, cut)] = list(still_open.open_events(*narrow, peek=True))
    assert kind == "done" and len(asked) == 1
    assert cut["narrowed_from"] == {"since": "2026-09-01", "until": "2026-12-19"}
    # The old paper's quotes go, and the question only it raised.
    assert [question["question"] for question in cut["questions"]] == ["Both?"]
    assert [raiser["paper_id"] for raiser in cut["questions"][0]["raisers"]] == ["CorpusId:3"]
    assert (cut["read"], cut["tried"], cut["arxiv"], cut["total"]) == (1, 1, 1, 2)
    # Look again finds the window's own.
    events = list(still_open.open_events(*narrow, fresh=True))
    assert "narrowed_from" not in events[-1][1] and len(asked) == 2
    # Another related_from is another window: nothing to cut from.
    assert list(still_open.open_events(*narrow, peek=True, related_from=5)) == []
