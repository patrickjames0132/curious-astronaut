"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The knowledge network's routes: the paper's expansion sees its real
reference list (a lesson never fetches it), results are cached so a course is
never paid for twice (unless a breakdown is asked for fresh), a failed reference fetch degrades quietly, and bad
input is a 400. A lesson hears every item that needs it, and its closing
section can be rewritten alone (v8.23.0). A synthesis (v8.23.0) is named once per group, whatever order
its members come in, and its lesson streams and replays like any other.
A lesson is written with images (v8.24.0): its steps and images stream and
replay from the cache, a quick response is its own lesson without them (as
is every lesson with the knob at 0), and the web-image proxy serves only a
handle a search registered. A highlighted passage's concept (v8.25.0) is
named once and cached, empty when it names the lesson's own item. A library
source's own course (2026-12-22) breaks down from its outline, never its
references, and its lessons and pictures read that source alone. Since
2026-12-27 a paper with contents can break down into them first, with no
model call (``by: "contents"``, the Knowledge Graph's per-course switch since
2026-12-28), and a section breaks down into its concepts grounded in its own
text. Since Memory's stage 2 (2026-12-31) a concept the tutor judges an item
in Memory covers arrives marked ``already_known``, checked against Memory on
every serve, and a lesson builds on Memory too, keyed by it.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json

import pytest

from curious_astronaut.agents import events
from curious_astronaut.agents.orchestrators import tutor
from curious_astronaut.routes import knowledge
from curious_astronaut.services.reader import contents, sections

ITEM = {"title": "Playing Atari", "kind": "paper", "paper_id": "dqn"}


@pytest.fixture(autouse=True)
def _no_paper_reads(monkeypatch):
    """The paper's own lesson reads its full text (v10.27.0): offline here."""
    monkeypatch.setattr(knowledge.tutor, "paper_text", lambda *args: "")


@pytest.fixture(autouse=True)
def _no_contents(monkeypatch):
    """A paper breaks down by its contents first (2026-12-27): none here, so
    the breakdown goes by concepts unless a test gives it contents."""
    monkeypatch.setattr(knowledge.contents_service, "document_contents", lambda *args: [])


def _frames(response) -> list[tuple[str, dict]]:
    """Parse an SSE response into (event, data) pairs."""
    frames = []
    for chunk in response.data.decode().strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in chunk.splitlines())
        frames.append((lines["event"], json.loads(lines["data"])))
    return frames


def test_expand_shows_the_paper_its_references_and_caches(client, monkeypatch):
    fetched = []
    seen = {}

    def neighbors(paper_id, relation, limit, provider):
        fetched.append((paper_id, relation, provider))
        return [{"node": {"id": "ql", "title": "Q-learning", "year": 1992, "extra": "dropped"}}]

    def expand(item, path, references, existing, outline=None, section_text="", section_pages="", known=""):
        seen["references"] = references
        return [tutor.Child(name="Q-learning", why="w")]

    monkeypatch.setattr(knowledge.traversal, "neighbors", neighbors)
    monkeypatch.setattr(knowledge.tutor, "expand", expand)
    body = {"item": ITEM, "path": [], "existing": [], "provider": "s2"}
    first = client.post("/api/knowledge/expand", json=body)
    assert first.status_code == 200
    assert first.json["children"] == [{"name": "Q-learning", "why": "w"}]
    assert fetched == [("dqn", "references", "s2")]
    # Trimmed to the fields the frontend uses.
    assert "extra" not in seen["references"][0]

    second = client.post("/api/knowledge/expand", json=body)
    assert second.json == first.json
    assert len(fetched) == 1  # served from the cache


def test_a_fresh_breakdown_skips_and_replaces_the_cache(client, monkeypatch):
    answers = iter([[tutor.Child(name="Q-learning", why="w")], [tutor.Child(name="MDPs", why="v")]])
    monkeypatch.setattr(knowledge.tutor, "expand", lambda *_args: next(answers))
    item = {"title": "Eigenvectors", "kind": "concept"}
    body = {"item": item, "path": []}
    assert client.post("/api/knowledge/expand", json=body).json["children"][0]["name"] == "Q-learning"
    # "Break it down again" asks the tutor once more, on purpose ...
    again = client.post("/api/knowledge/expand", json={**body, "fresh": True})
    assert again.json["children"][0]["name"] == "MDPs"
    # ... and the new breakdown is what the cache serves from then on.
    assert client.post("/api/knowledge/expand", json=body).json["children"][0]["name"] == "MDPs"


def test_a_child_already_in_memory_arrives_known(client, monkeypatch):
    from curious_astronaut.storage import known

    known.add_manual("MDPs")
    monkeypatch.setattr(
        knowledge.tutor,
        "expand",
        lambda *_args: [tutor.Child(name="MDPs", why="w"), tutor.Child(name="Q-learning", why="v")],
    )
    item = {"title": "Eigenvectors", "kind": "concept"}
    children = client.post("/api/knowledge/expand", json={"item": item, "path": []}).json["children"]
    assert children[0] == {"name": "MDPs", "why": "w", "already_known": True}
    assert children[1] == {"name": "Q-learning", "why": "v"}


def test_the_tutor_judges_what_memory_covers_and_memory_has_the_last_word(client, monkeypatch):
    from curious_astronaut.storage import known

    kept = known.add_manual("MDPs")
    seen = {}

    def expand(*args):
        seen["known"] = args[-1]
        return [
            tutor.Child(name="Markov decision processes", why="w", known_as="MDPs"),
            tutor.Child(name="Q-learning", why="v", known_as="Something made up"),
        ]

    monkeypatch.setattr(knowledge.tutor, "expand", expand)
    body = {"item": {"title": "Eigenvectors", "kind": "concept"}, "path": []}
    children = client.post("/api/knowledge/expand", json=body).json["children"]
    assert seen["known"] == "- MDPs"
    assert children == [
        {"name": "Markov decision processes", "why": "w", "already_known": True},
        {"name": "Q-learning", "why": "v"},  # no such item in Memory
    ]
    # The cached breakdown follows Memory as it changes, with no new call.
    monkeypatch.setattr(knowledge.tutor, "expand", lambda *_args: [])
    known.remove(kept["id"])
    known.add_manual("q-learning")
    children = client.post("/api/knowledge/expand", json=body).json["children"]
    assert [child.get("already_known") for child in children] == [None, True]


def test_memory_off_never_marks_a_child_already_known(client, monkeypatch):
    from curious_astronaut.config import config
    from curious_astronaut.storage import known

    known.add_manual("MDPs")
    monkeypatch.setattr(config.known, "enabled", False)
    monkeypatch.setattr(knowledge.tutor, "expand", lambda *_args: [tutor.Child(name="MDPs", why="w")])
    item = {"title": "Eigenvectors", "kind": "concept"}
    children = client.post("/api/knowledge/expand", json={"item": item, "path": []}).json["children"]
    assert children == [{"name": "MDPs", "why": "w"}]


def test_a_failed_reference_fetch_still_expands(client, monkeypatch):
    def neighbors(*_args):
        raise RuntimeError("S2 down")

    seen = {}

    def expand(item, path, references, existing, outline=None, section_text="", section_pages="", known=""):
        seen["references"] = references
        return []

    monkeypatch.setattr(knowledge.traversal, "neighbors", neighbors)
    monkeypatch.setattr(knowledge.tutor, "expand", expand)
    response = client.post("/api/knowledge/expand", json={"item": ITEM, "path": []})
    assert response.status_code == 200
    assert seen["references"] == []


def test_a_concept_is_never_grounded_in_references(client, monkeypatch):
    def neighbors(*_args):
        raise AssertionError("a concept has no reference list")

    monkeypatch.setattr(knowledge.traversal, "neighbors", neighbors)
    monkeypatch.setattr(knowledge.tutor, "expand", lambda *_args: [])
    item = {"title": "Eigenvectors", "kind": "concept", "paper_id": "ignored"}
    assert client.post("/api/knowledge/expand", json={"item": item}).status_code == 200


def test_expand_failure_is_a_502(client, monkeypatch):
    def expand(*_args):
        raise RuntimeError("model down")

    monkeypatch.setattr(knowledge.tutor, "expand", expand)
    item = {"title": "Eigenvectors", "kind": "concept"}
    assert client.post("/api/knowledge/expand", json={"item": item}).status_code == 502


def test_malformed_bodies_are_rejected(client):
    assert client.post("/api/knowledge/expand", json={}).status_code == 400
    bad_kind = {"item": {"title": "X", "kind": "video"}}
    assert client.post("/api/knowledge/expand", json=bad_kind).status_code == 400
    bad_path = {"item": {"title": "X", "kind": "concept"}, "path": "nope"}
    assert client.post("/api/knowledge/lesson", json=bad_path).status_code == 400


def test_a_lesson_streams_without_references_and_replays_from_the_cache(client, monkeypatch):
    calls = []
    seen_needs = []

    def neighbors(paper_id, relation, limit, provider):
        raise AssertionError("a lesson must not fetch the reference list")

    def lesson(item, why, path, abstract, needed_by, pictures=None, passages=None, full_text="", section=None, known=""):
        calls.append(item.title)
        seen_needs.append([need.title for need in needed_by])
        yield events.Token(text="Q-learning ")
        yield events.Token(text="learns values.")

    monkeypatch.setattr(knowledge.traversal, "neighbors", neighbors)
    monkeypatch.setattr(knowledge.tutor, "lesson", lesson)
    body = {
        "item": {"title": "Q-learning", "kind": "concept"},
        "why": "w",
        "path": [],
        "needed_by": [
            {"title": "Playing Atari", "kind": "paper", "why": "DQN approximates Q."},
            {"title": "Experience replay", "kind": "concept", "why": "It replays Q targets."},
        ],
        "paper_id": "dqn",
    }
    first = _frames(client.post("/api/knowledge/lesson", json=body))
    assert first == [
        ("token", {"text": "Q-learning "}),
        ("token", {"text": "learns values."}),
        ("done", {}),
    ]
    again = _frames(client.post("/api/knowledge/lesson", json=body))
    assert again == [("token", {"text": "Q-learning learns values."}), ("done", {})]
    assert calls == ["Q-learning"]
    # After a "Break it down again", a lesson is asked for fresh: written
    # again, past the cache, and what the cache serves from then on.
    _frames(client.post("/api/knowledge/lesson", json={**body, "fresh": True}))
    assert calls == ["Q-learning", "Q-learning"]
    calls.pop()
    # Every item that needs it reaches the tutor, in a stable order.
    assert seen_needs[0] == ["Experience replay", "Playing Atari"]
    # The same set in another order is the same cached lesson.
    swapped = {**body, "needed_by": list(reversed(body["needed_by"]))}
    _frames(client.post("/api/knowledge/lesson", json=swapped))
    assert calls == ["Q-learning"]


def test_a_lesson_built_on_the_library_relays_and_replays_its_sources(client, monkeypatch):
    """v9.76.0: the library's passages reach the tutor, its ``sources`` frame
    streams and replays from the cache, and a library that now holds the
    subject keys a new lesson."""
    library: list[dict] = []
    given = []
    grounding = tutor.LessonSources(
        sources=[events.FoundSource(source=1, title="Sutton & Barto", passages=1, pages=[131])],
        refs={"1": events.SourceRef(source_id="sutton", title="Sutton & Barto", pdf=True)},
    )

    def lesson(item, why, path, abstract, needed_by, pictures=None, passages=None, full_text="", section=None, known=""):
        given.append(passages)
        yield events.Token(text="TD bootstraps.")
        if passages:
            yield grounding

    monkeypatch.setattr(knowledge.tutor, "library_passages", lambda subject, source_ids=None: list(library))
    monkeypatch.setattr(knowledge.tutor, "lesson", lesson)
    body = {"item": {"title": "TD learning", "kind": "concept"}, "path": [], "paper_id": "dqn"}
    _frames(client.post("/api/knowledge/lesson", json=body))
    assert given == [[]]
    # The library gains the subject: a new lesson, built on it.
    library.append({"source_id": "sutton", "source_title": "Sutton & Barto", "page": 131, "text": "TD."})
    first = _frames(client.post("/api/knowledge/lesson", json=body))
    sent = grounding.model_dump(exclude={"type"})
    assert first[-2:] == [("sources", sent), ("done", {})]
    assert len(given) == 2 and given[1][0]["source_id"] == "sutton"
    again = _frames(client.post("/api/knowledge/lesson", json=body))
    assert again == [("token", {"text": "TD bootstraps."}), ("sources", sent), ("done", {})]
    assert len(given) == 2


def test_a_lesson_relays_and_replays_its_summary(client, monkeypatch):
    """v9.79.0: the one-line ``summary`` frame streams after the text and
    replays from the cache with it."""
    calls = []

    def lesson(item, why, path, abstract, needed_by, pictures=None, passages=None, full_text="", section=None, known=""):
        calls.append(item)
        yield events.Token(text="TD bootstraps.")
        yield tutor.LessonSummary(text="Learning from your own guesses.")

    monkeypatch.setattr(knowledge.tutor, "library_passages", lambda subject, source_ids=None: [])
    monkeypatch.setattr(knowledge.tutor, "lesson", lesson)
    body = {"item": {"title": "TD learning", "kind": "concept"}, "path": [], "paper_id": "dqn"}
    first = _frames(client.post("/api/knowledge/lesson", json=body))
    summary = ("summary", {"text": "Learning from your own guesses."})
    assert first[-2:] == [summary, ("done", {})]
    again = _frames(client.post("/api/knowledge/lesson", json=body))
    assert again == [("token", {"text": "TD bootstraps."}), summary, ("done", {})]
    assert len(calls) == 1


def test_a_failed_lesson_is_not_cached(client, monkeypatch):
    def lesson(item, why, path, abstract, needed_by, pictures=None, passages=None, full_text="", section=None, known=""):
        yield events.Token(text="half a les")
        raise RuntimeError("stream dropped")

    monkeypatch.setattr(knowledge.tutor, "lesson", lesson)
    body = {"item": {"title": "Q-learning", "kind": "concept"}}
    frames = _frames(client.post("/api/knowledge/lesson", json=body))
    assert frames[-1][0] == "error"
    monkeypatch.setattr(
        knowledge.tutor, "lesson", lambda *_args: iter([events.Token(text="whole")])
    )
    frames = _frames(client.post("/api/knowledge/lesson", json=body))
    assert frames[0] == ("token", {"text": "whole"})


SYNTHESIS = {
    "members": [
        {"title": "Q-learning", "kind": "concept"},
        {"title": "Experience replay", "kind": "concept"},
    ],
    "toward": {"title": "Playing Atari", "kind": "paper"},
    "path": [],
    "paper_id": "dqn",
}


def test_a_synthesis_is_named_once_per_group(client, monkeypatch):
    calls = []

    def name_synthesis(members, toward, path):
        calls.append([member.title for member in members])
        return tutor.SynthesisName(name="Stable value learning", why="DQN needs both.")

    monkeypatch.setattr(knowledge.tutor, "name_synthesis", name_synthesis)
    first = client.post("/api/knowledge/synthesis", json=SYNTHESIS)
    assert first.get_json() == {"name": "Stable value learning", "why": "DQN needs both."}
    # The same group in the other order is the same synthesis: cached.
    swapped = {**SYNTHESIS, "members": list(reversed(SYNTHESIS["members"]))}
    assert client.post("/api/knowledge/synthesis", json=swapped).get_json()["name"] == (
        "Stable value learning"
    )
    assert len(calls) == 1


def test_a_synthesis_needs_two_members_and_a_target(client):
    lone = {**SYNTHESIS, "members": SYNTHESIS["members"][:1]}
    assert client.post("/api/knowledge/synthesis", json=lone).status_code == 400
    assert client.post("/api/knowledge/synthesis", json={**SYNTHESIS, "toward": {}}).status_code == 400
    nameless = {**SYNTHESIS, "name": ""}
    assert client.post("/api/knowledge/synthesis/lesson", json=nameless).status_code == 400


def test_a_failed_synthesis_name_is_a_502(client, monkeypatch):
    def name_synthesis(*_args):
        raise RuntimeError("model down")

    monkeypatch.setattr(knowledge.tutor, "name_synthesis", name_synthesis)
    assert client.post("/api/knowledge/synthesis", json=SYNTHESIS).status_code == 502


def test_a_synthesis_lesson_streams_and_replays_from_the_cache(client, monkeypatch):
    calls = []

    def synthesis_lesson(name, members, toward, path, pictures=None, known=""):
        calls.append(name)
        yield events.Token(text="Together, ")
        yield events.Token(text="they stabilise learning.")

    monkeypatch.setattr(knowledge.tutor, "synthesis_lesson", synthesis_lesson)
    body = {**SYNTHESIS, "name": "Stable value learning"}
    first = _frames(client.post("/api/knowledge/synthesis/lesson", json=body))
    assert [frame[0] for frame in first] == ["token", "token", "done"]
    again = _frames(client.post("/api/knowledge/synthesis/lesson", json=body))
    assert again == [
        ("token", {"text": "Together, they stabilise learning."}),
        ("done", {}),
    ]
    assert calls == ["Stable value learning"]


def test_a_fit_section_is_rewritten_once_per_change(client, monkeypatch):
    calls = []

    def fit_section(item, body, needed_by):
        calls.append([need.title for need in needed_by])
        return "It serves both."

    monkeypatch.setattr(knowledge.tutor, "fit_section", fit_section)
    body = {
        "item": {"title": "Q-learning", "kind": "concept"},
        "lesson": "Q-learning learns values.",
        "needed_by": [
            {"title": "Playing Atari", "kind": "paper", "why": "w"},
            {"title": "Experience replay", "kind": "concept", "why": "v"},
        ],
    }
    first = client.post("/api/knowledge/fit", json=body)
    assert first.json == {"text": "It serves both."}
    assert client.post("/api/knowledge/fit", json=body).json == first.json
    assert calls == [["Experience replay", "Playing Atari"]]
    # Nothing to fit into, or no lesson to draw on: refused.
    assert client.post("/api/knowledge/fit", json={**body, "needed_by": []}).status_code == 400
    assert client.post("/api/knowledge/fit", json={**body, "lesson": ""}).status_code == 400


def test_a_failed_fit_section_is_a_502(client, monkeypatch):
    def fit_section(*_args):
        raise RuntimeError("model down")

    monkeypatch.setattr(knowledge.tutor, "fit_section", fit_section)
    body = {
        "item": {"title": "Q-learning", "kind": "concept"},
        "lesson": "Q-learning learns values.",
        "needed_by": [{"title": "Playing Atari", "kind": "paper", "why": "w"}],
    }
    assert client.post("/api/knowledge/fit", json=body).status_code == 502


LESSON_BODY = {
    "item": {"title": "Q-learning", "kind": "concept"},
    "why": "w",
    "path": [{"title": "Playing Atari", "kind": "paper"}],
    "paper_id": "s2id",
    "paper": {"id": "s2id", "arxiv_id": "1312.5602", "title": "Playing Atari"},
    "provider": "openalex",
}

PLACED = tutor.images.LessonImage(
    slot=1,
    image="/api/web_image/abc",
    caption="The Q table",
    label="Image",
    title="RL notes",
    link="https://notes.example",
    description="What to see.",
    origin="web",
)


def test_a_lesson_with_images_streams_its_steps_and_replays_them(client, monkeypatch):
    seen = []

    def lesson(item, why, path, abstract, needed_by, pictures=None, passages=None, full_text="", section=None, known=""):
        seen.append(pictures)
        yield tutor.images.Step(text="Searching the web for a Q table…")
        yield events.Token(text="Q-learning fills a table.\n\n<<FIG 1>>")
        yield PLACED

    monkeypatch.setattr(knowledge.tutor, "lesson", lesson)
    first = _frames(client.post("/api/knowledge/lesson", json=LESSON_BODY))
    image = PLACED.model_dump(exclude={"type"})
    assert first == [
        ("step", {"text": "Searching the web for a Q table…"}),
        ("token", {"text": "Q-learning fills a table.\n\n<<FIG 1>>"}),
        ("image", image),
        ("done", {}),
    ]
    # The arXiv id is the paper's reference when it has one.
    assert seen == [tutor.Pictures(paper_ref="1312.5602", paper_title="Playing Atari", provider="openalex")]
    again = _frames(client.post("/api/knowledge/lesson", json=LESSON_BODY))
    assert again == [
        ("token", {"text": "Q-learning fills a table.\n\n<<FIG 1>>"}),
        ("image", image),
        ("done", {}),
    ]
    assert len(seen) == 1


def test_a_quick_response_is_its_own_lesson_written_without_images(client, monkeypatch):
    seen = []

    def lesson(item, why, path, abstract, needed_by, pictures=None, passages=None, full_text="", section=None, known=""):
        seen.append(pictures)
        yield events.Token(text="Quick." if pictures is None else "With images.")

    monkeypatch.setattr(knowledge.tutor, "lesson", lesson)
    quick = _frames(client.post("/api/knowledge/lesson", json={**LESSON_BODY, "quick": True}))
    assert quick[0] == ("token", {"text": "Quick."})
    full = _frames(client.post("/api/knowledge/lesson", json=LESSON_BODY))
    assert full[0] == ("token", {"text": "With images."})
    assert seen == [None, seen[1]] and seen[1] is not None
    # With the knob at 0 every lesson is quick, and served from the quick copy.
    entry = knowledge.factory.agent_entry("tutor")
    monkeypatch.setitem(entry.extras, "images", 0)
    off = _frames(client.post("/api/knowledge/lesson", json=LESSON_BODY))
    assert off[0] == ("token", {"text": "Quick."})
    assert len(seen) == 2


def test_a_synthesis_lesson_is_written_with_images_too(client, monkeypatch):
    seen = []

    def synthesis_lesson(name, members, toward, path, pictures=None, known=""):
        seen.append(pictures)
        yield events.Token(text="Together.")
        yield PLACED

    monkeypatch.setattr(knowledge.tutor, "synthesis_lesson", synthesis_lesson)
    body = {**SYNTHESIS, "name": "Deep Q", "paper": LESSON_BODY["paper"], "provider": "s2"}
    frames = _frames(client.post("/api/knowledge/synthesis/lesson", json=body))
    assert [kind for kind, _ in frames] == ["token", "image", "done"]
    assert seen[0].paper_ref == "1312.5602"


def test_the_web_image_proxy_serves_only_registered_handles(client, monkeypatch):
    assert client.get("/api/web_image/0123456789abcdef").status_code == 404
    knowledge.cache.set("webimg:abc", {"url": "https://notes.example/loop.png"})
    monkeypatch.setattr(
        knowledge.tutor.images, "_read_image", lambda url: (b"png-bytes", "image/png")
    )
    response = client.get("/api/web_image/abc")
    assert response.status_code == 200
    assert (response.mimetype, response.data) == ("image/png", b"png-bytes")
    # An image that is gone, or no longer an image, is a 404.
    monkeypatch.setattr(knowledge.tutor.images, "_read_image", lambda url: None)
    assert client.get("/api/web_image/abc").status_code == 404


PHRASE = {
    "phrase": "the Bellman backup",
    "item": {"title": "Q-learning", "kind": "concept"},
    "path": [{"title": "Playing Atari", "kind": "paper"}],
    "existing": ["MDPs"],
}


def test_a_phrase_is_named_once_and_cached(client, monkeypatch):
    calls = []

    def name_phrase(phrase, item, path, existing):
        calls.append((phrase, item.title, [step.title for step in path], existing))
        return tutor.Child(name="Bellman equations", why="Its update.")

    monkeypatch.setattr(knowledge.tutor, "name_phrase", name_phrase)
    first = client.post("/api/knowledge/phrase", json=PHRASE)
    assert first.get_json() == {"child": {"name": "Bellman equations", "why": "Its update."}}
    assert client.post("/api/knowledge/phrase", json=PHRASE).get_json() == first.get_json()
    assert calls == [("the Bellman backup", "Q-learning", ["Playing Atari"], ["MDPs"])]


def test_a_phrase_naming_its_own_lesson_comes_back_empty(client, monkeypatch):
    monkeypatch.setattr(knowledge.tutor, "name_phrase", lambda *_args: None)
    assert client.post("/api/knowledge/phrase", json=PHRASE).get_json() == {"child": None}


def test_a_declined_phrase_says_why(client, monkeypatch):
    """v10.4.0: the tutor's judgement reaches the reader, and is cached like a name."""
    calls = []

    def name_phrase(*_args):
        calls.append(1)
        return tutor.Declined(reason="A fragment, with no idea in it.")

    monkeypatch.setattr(knowledge.tutor, "name_phrase", name_phrase)
    expected = {"child": None, "declined": "A fragment, with no idea in it."}
    assert client.post("/api/knowledge/phrase", json=PHRASE).get_json() == expected
    assert client.post("/api/knowledge/phrase", json=PHRASE).get_json() == expected
    assert len(calls) == 1


def test_a_phrase_needs_text_and_an_item(client, monkeypatch):
    monkeypatch.setattr(knowledge.tutor, "name_phrase", lambda *_args: None)
    assert client.post("/api/knowledge/phrase", json={**PHRASE, "phrase": "  "}).status_code == 400
    assert client.post("/api/knowledge/phrase", json={**PHRASE, "item": {}}).status_code == 400


def test_a_failed_phrase_is_a_502(client, monkeypatch):
    def name_phrase(*_args):
        raise RuntimeError("model down")

    monkeypatch.setattr(knowledge.tutor, "name_phrase", name_phrase)
    assert client.post("/api/knowledge/phrase", json=PHRASE).status_code == 502


def _section(section_id, level, number, title, text):
    """A Reader document section with one paragraph."""
    return {
        "id": section_id,
        "level": level,
        "number": number,
        "title": [{"kind": "text", "text": title}],
        "blocks": [{"kind": "paragraph", "inlines": [{"kind": "text", "text": text}]}],
    }


ATTENTION_DOC = {
    "available": True,
    "sections": [
        _section("S3.SS1", 2, "3.1", "Encoder and Decoder Stacks", "Two sub-layers."),
        # A paragraph heading: its text belongs to 3.1.
        _section("S3.SS1.SSS0.Px1", 4, "", "Encoder:", "We employ a residual connection, then layer normalization."),
        _section("S5.SS4", 2, "5.4", "Regularization", "Label smoothing."),
    ],
}


def test_concepts_are_placed_once_per_course_and_cached(client, monkeypatch):
    """The Reader's margin notes (v8.44.0)."""
    calls = []
    monkeypatch.setattr(knowledge.arxiv, "get_document", lambda paper: ATTENTION_DOC)

    def place(sections, concepts):
        calls.append(([(section.id, section.text) for section in sections], concepts))
        return {"Layer normalization": ["S3.SS1"], "Label smoothing": ["S5.SS4"], "Residual connections": ["S3.SS1"]}

    monkeypatch.setattr(knowledge.tutor, "place", place)
    body = {"paper": "1706.03762v7", "concepts": ["Residual connections", "Layer normalization", "Label smoothing"]}
    first = client.post("/api/knowledge/place", json=body)
    # By section, each list in the course's order.
    assert first.get_json() == {
        "sections": {"S3.SS1": ["Residual connections", "Layer normalization"], "S5.SS4": ["Label smoothing"]}
    }
    assert client.post("/api/knowledge/place", json=body).get_json() == first.get_json()
    assert len(calls) == 1
    sections, concepts = calls[0]
    # The paragraph heading's text folded into its subsection.
    assert sections[0][0] == "S3.SS1"
    assert "residual connection, then layer normalization" in sections[0][1]
    assert [section_id for section_id, _text in sections] == ["S3.SS1", "S5.SS4"]
    assert concepts == body["concepts"]


def test_placing_needs_an_arxiv_paper_and_concepts(client, monkeypatch):
    monkeypatch.setattr(knowledge.tutor, "place", lambda *_args: {})
    assert client.post("/api/knowledge/place", json={"paper": "abc123", "concepts": ["x"]}).status_code == 400
    assert client.post("/api/knowledge/place", json={"paper": "1706.03762"}).status_code == 400
    assert client.post("/api/knowledge/place", json={"paper": "1706.03762", "concepts": []}).get_json() == {
        "sections": {}
    }


def test_placing_degrades_without_text_and_fails_loudly_on_the_model(client, monkeypatch):
    monkeypatch.setattr(knowledge.arxiv, "get_document", lambda paper: {"available": False, "sections": []})
    body = {"paper": "1412.6980", "concepts": ["Momentum"]}
    assert client.post("/api/knowledge/place", json=body).get_json() == {"sections": {}}

    monkeypatch.setattr(knowledge.arxiv, "get_document", lambda paper: ATTENTION_DOC)

    def place(*_args):
        raise RuntimeError("model down")

    monkeypatch.setattr(knowledge.tutor, "place", place)
    assert client.post("/api/knowledge/place", json=body).status_code == 502


def test_a_pdf_only_paper_is_placed_in_its_pdfs_contents(client, monkeypatch):
    """The PDF view of a paper with no text (v8.44.0): sections are the PDF's
    contents entries, each with the pages it spans, the reference list left out."""
    asked = []
    monkeypatch.setattr(
        sections.pdf_service, "paper_pdf_url", lambda ref, provider: asked.append((ref, provider)) or "https://x/p.pdf"
    )
    entries = [
        {"title": "1 Introduction", "level": 1, "page": 1},
        {"title": "2 Algorithm", "level": 1, "page": 1},
        {"title": "3 Bias correction", "level": 1, "page": 2},
        {"title": "References", "level": 1, "page": 4},
        {"title": "A Appendix", "level": 1, "page": 5},
    ]
    monkeypatch.setattr(sections.pdf_service, "get_pdf_contents", lambda url: {"source": "headings", "entries": entries})
    pages = ["page one", "page two", "page three", "page four", "page five"]
    monkeypatch.setattr(sections.pdf_service, "get_pdf_pages", lambda url: {"available": True, "pages": pages})
    seen = []

    def place(sections, concepts):
        seen.extend((section.id, section.heading, section.text) for section in sections)
        return {"Momentum": ["pdf:1"]}

    monkeypatch.setattr(knowledge.tutor, "place", place)
    body = {"paper": "abc123", "concepts": ["Momentum"], "source": "pdf", "provider": "openalex"}
    assert client.post("/api/knowledge/place", json=body).get_json() == {"sections": {"pdf:1": ["Momentum"]}}
    # A provider id is fine for a PDF; the provider finds its open-access copy.
    assert asked == [("abc123", "openalex")]
    assert seen == [
        # The next entry starts on the same page: this page alone.
        ("pdf:0", "1 Introduction", "page one"),
        ("pdf:1", "2 Algorithm", "page one"),
        # Up to the next entry's page (the reference list's, still a boundary).
        ("pdf:2", "3 Bias correction", "page two\n\npage three"),
        # References skipped; the ids still count the contents as listed.
        ("pdf:4", "A Appendix", "page five"),
    ]


def test_a_pdf_placement_without_the_pdf_extra_is_empty(client, monkeypatch):
    monkeypatch.setattr(sections.pdf_service, "paper_pdf_url", lambda ref, provider: "https://x/p.pdf")

    def missing(url):
        raise sections.optional.MissingExtra("pdf", "fitz")

    monkeypatch.setattr(sections.pdf_service, "get_pdf_contents", missing)
    body = {"paper": "1412.6980", "concepts": ["Momentum"], "source": "pdf"}
    assert client.post("/api/knowledge/place", json=body).get_json() == {"sections": {}}


def test_a_widget_is_written_once_and_a_repair_replaces_it(client, monkeypatch):
    """Interactive visuals (v9.107.0): cached by concept and lesson; a repair
    sends the attempt and its problems, and replaces the cached one; so does
    a fresh one (Regenerate)."""
    calls = []

    def write_widget(
        concept, lesson, previous, problems, current="", asked="", turns=None, on_screen="", figure=None, brief=""
    ):
        calls.append((concept, lesson, previous, problems))
        return knowledge.tutor.widgets.WidgetAnswer(f"return {len(calls)}")

    monkeypatch.setattr(knowledge.tutor.widgets, "write_widget", write_widget)
    body = {"concept": " Momentum ", "lesson": "It averages."}
    assert client.post("/api/knowledge/widget", json=body).get_json() == {"source": "return 1"}
    assert client.post("/api/knowledge/widget", json=body).get_json() == {"source": "return 1"}
    assert calls == [("Momentum", "It averages.", "", [])]

    repair = {**body, "previous": "return 1", "problems": ["It has no title.", " "]}
    assert client.post("/api/knowledge/widget", json=repair).get_json() == {"source": "return 2"}
    assert calls[-1] == ("Momentum", "It averages.", "return 1", ["It has no title."])
    assert client.post("/api/knowledge/widget", json=body).get_json() == {"source": "return 2"}

    # Regenerate: a fresh one, which replaces the cached one too.
    fresh = {**body, "fresh": True}
    assert client.post("/api/knowledge/widget", json=fresh).get_json() == {"source": "return 3"}
    assert calls[-1] == ("Momentum", "It averages.", "", [])
    assert client.post("/api/knowledge/widget", json=body).get_json() == {"source": "return 3"}
    assert len(calls) == 3


def test_a_turn_is_answered_fresh_and_only_the_kept_version_is_cached(client, monkeypatch):
    """The chat (v10.9.0, after v9.108.0's Refine): the current visual, the
    message, the conversation and the version on screen go to the tutor; the
    answer isn't cached, since the reader may step back; the version they
    keep is. An answer in words comes back without a source."""
    calls = []
    Turn = knowledge.tutor.widgets.Turn
    WidgetAnswer = knowledge.tutor.widgets.WidgetAnswer

    def write_widget(concept, lesson, previous, problems, current, asked, turns, on_screen, figure, brief):
        calls.append((previous, problems, current, asked, turns, on_screen))
        if asked == "Why?":
            return WidgetAnswer(None, "Because.")
        return WidgetAnswer(f"return {len(calls)}", "I added it." if current else "")

    monkeypatch.setattr(knowledge.tutor.widgets, "write_widget", write_widget)
    body = {"concept": "MCMC"}
    assert client.post("/api/knowledge/widget", json=body).get_json() == {"source": "return 1"}

    conversation = [
        {"from": "reader", "text": "slower"},
        {"from": "nova", "text": "Slowed it.", "version": 2},
        {"from": "nova", "text": " "},
        "junk",
        {"from": "nova", "text": "Odd version.", "version": "2"},
    ]
    turn = {**body, "current": "return 1", "request": " Add a graph ", "conversation": conversation, "onScreen": "2 of 2"}
    answer = client.post("/api/knowledge/widget", json=turn).get_json()
    assert answer == {"source": "return 2", "reply": "I added it."}
    assert calls[-1] == (
        "",
        [],
        "return 1",
        "Add a graph",
        [Turn(nova=False, text="slower"), Turn(nova=True, text="Slowed it.", version=2), Turn(nova=True, text="Odd version.")],
        "2 of 2",
    )
    # Not cached: the first draft still answers.
    assert client.post("/api/knowledge/widget", json=body).get_json() == {"source": "return 1"}

    # A question is answered in words alone.
    question = {**turn, "request": "Why?"}
    assert client.post("/api/knowledge/widget", json=question).get_json() == {"reply": "Because."}

    # A change's repair carries its request, and isn't cached either.
    repair = {**body, "previous": "return 2", "problems": ["NaN"], "request": "Add a graph", "current": "return 1"}
    assert client.post("/api/knowledge/widget", json=repair).get_json() == {"source": "return 4"}
    assert calls[-1] == ("return 2", ["NaN"], "return 1", "Add a graph", None, "")
    assert client.post("/api/knowledge/widget", json=body).get_json() == {"source": "return 1"}

    # A request with nothing on screen is a decline's suggestion, accepted
    # (v10.15.0): a first draft of what it asks, never read from the cache.
    suggested = {**body, "request": "Add a graph"}
    assert client.post("/api/knowledge/widget", json=suggested).get_json() == {"source": "return 5"}
    assert calls[-1] == ("", [], "", "Add a graph", None, "")

    keep = client.post("/api/knowledge/widget/keep", json={**body, "source": "return 3"})
    assert keep.get_json() == {"kept": True}
    assert client.post("/api/knowledge/widget", json=body).get_json() == {"source": "return 3"}
    assert client.post("/api/knowledge/widget/keep", json=body).status_code == 400
    assert client.post("/api/knowledge/widget/keep", json={"source": "x"}).status_code == 400


def test_a_declined_widget_says_why_and_is_not_cached(client, monkeypatch):
    """v10.4.0: the visualizer's judgement reaches the reader; asking again asks again."""
    calls = []

    def write_widget(*_args):
        calls.append(1)
        raise knowledge.tutor.widgets.VisualDeclined("Nothing to picture.")

    monkeypatch.setattr(knowledge.tutor.widgets, "write_widget", write_widget)
    body = {"concept": "we"}
    assert client.post("/api/knowledge/widget", json=body).get_json() == {"declined": "Nothing to picture."}
    client.post("/api/knowledge/widget", json=body)
    assert len(calls) == 2


def test_a_widget_needs_a_concept_and_a_failure_is_a_502(client, monkeypatch):
    assert client.post("/api/knowledge/widget", json={"concept": "  "}).status_code == 400

    def fail(*args):
        raise RuntimeError("model down")

    monkeypatch.setattr(knowledge.tutor.widgets, "write_widget", fail)
    response = client.post("/api/knowledge/widget", json={"concept": "Momentum"})
    assert response.status_code == 502
    # Always a reason (v10.1.0), never only "try again".
    assert response.get_json()["error"] == "Nova couldn't draw this: model down."

    # No model set up for the visualizer: said so, before any call.
    monkeypatch.setattr(knowledge.factory, "agent_ready", lambda agent_id: agent_id != "visualizer")
    response = client.post("/api/knowledge/widget", json={"concept": "Momentum"})
    assert response.status_code == 503
    assert "Settings ▸ Agents ▸ Visualizer" in response.get_json()["error"]


SOURCE_ITEM = {"title": "Reinforcement Learning", "kind": "paper", "paper_id": "source:sutton"}


def test_a_source_course_breaks_down_from_its_outline_not_references(client, monkeypatch):
    """2026-12-22: a library source has no reference list; its outline stands in."""
    seen = {}

    def neighbors(*_args):
        raise AssertionError("a library source has no references to fetch")

    def expand(item, path, references, existing, outline=None, section_text="", section_pages="", known=""):
        seen.update(references=references, outline=outline)
        return [tutor.Child(name="Markov decision processes", why="w")]

    asked = []
    monkeypatch.setattr(knowledge.traversal, "neighbors", neighbors)
    monkeypatch.setattr(knowledge.tutor, "expand", expand)
    monkeypatch.setattr(
        knowledge.sections_service,
        "pdf_outline",
        lambda ref, provider: asked.append(ref) or ["Tabular methods", "  Bandits"],
    )
    body = {"item": SOURCE_ITEM, "path": [], "existing": [], "provider": "s2"}
    response = client.post("/api/knowledge/expand", json=body)
    assert response.status_code == 200
    assert asked == ["source:sutton"]
    assert seen == {"references": [], "outline": ["Tabular methods", "  Bandits"]}


def test_a_source_whose_outline_fails_still_breaks_down(client, monkeypatch):
    def outline(*_args):
        raise RuntimeError("the PDF is gone")

    seen = {}

    def expand(item, path, references, existing, outline=None, section_text="", section_pages="", known=""):
        seen["outline"] = outline
        return []

    monkeypatch.setattr(knowledge.sections_service, "pdf_outline", outline)
    monkeypatch.setattr(knowledge.tutor, "expand", expand)
    body = {"item": SOURCE_ITEM, "path": [], "existing": [], "provider": "s2"}
    assert client.post("/api/knowledge/expand", json=body).status_code == 200
    assert seen == {"outline": []}


def test_a_source_lesson_reads_only_that_source(client, monkeypatch):
    """2026-12-22 (Patrick): its passages and its pictures come from the source
    alone, and there is no paper PDF to resolve behind ``source:<id>``."""
    scopes = []
    given = []

    def lesson(item, why, path, abstract, needed_by, pictures=None, passages=None, full_text="", section=None, known=""):
        given.append(pictures)
        yield events.Token(text="An MDP.")

    monkeypatch.setattr(
        knowledge.tutor,
        "library_passages",
        lambda subject, source_ids=None: scopes.append(source_ids) or [],
    )
    monkeypatch.setattr(knowledge.tutor, "lesson", lesson)
    body = {
        "item": {"title": "Markov decision processes", "kind": "concept"},
        "path": [{"title": "Reinforcement Learning", "kind": "paper"}],
        "paper_id": "source:sutton",
        "paper": {"id": "source:sutton", "title": "Reinforcement Learning"},
        "provider": "s2",
    }
    _frames(client.post("/api/knowledge/lesson", json=body))
    assert scopes == [["sutton"]]
    assert given == [
        tutor.Pictures(
            paper_ref="", paper_title="Reinforcement Learning", provider="s2", source_ids=["sutton"]
        )
    ]
    # A paper's lessons still read the whole library.
    _frames(client.post("/api/knowledge/lesson", json=LESSON_BODY))
    assert scopes[-1] is None


def test_a_pdf_outline_is_its_headings_indented_by_level(monkeypatch):
    """2026-12-22: what a library source's first breakdown reads."""
    monkeypatch.setattr(sections.pdf_service, "paper_pdf_url", lambda ref, provider: "source:sutton")
    monkeypatch.setattr(
        sections.pdf_service,
        "get_pdf_contents",
        lambda url: {
            "entries": [
                {"title": "Tabular  Solution Methods", "level": 1, "page": 3},
                {"title": "Multi-armed Bandits", "level": 2, "page": 4},
                {"title": "References", "level": 1, "page": 500},
            ]
        },
    )
    assert sections.pdf_outline("source:sutton", "s2") == [
        "Tabular Solution Methods",
        "  Multi-armed Bandits",
    ]


def test_a_lesson_reads_only_the_sources_its_exploration_holds(client, monkeypatch):
    """v10.7.0: a paper's course reads the exploration's sources (``source_ids``),
    none when it holds none, and a source's own course that source alone."""
    scopes = []

    def passages(subject, source_ids=None):
        scopes.append(source_ids)
        return []

    def lesson(item, why, path, abstract, needed_by, pictures=None, passages=None, full_text="", section=None, known=""):
        yield events.Token(text="TD bootstraps.")

    monkeypatch.setattr(knowledge.tutor, "library_passages", passages)
    monkeypatch.setattr(knowledge.tutor, "lesson", lesson)
    item = {"title": "TD learning", "kind": "concept"}
    for body in (
        {"item": item, "path": [], "paper_id": "dqn", "source_ids": ["sutton", 3]},
        {"item": item, "path": [], "paper_id": "dqn", "source_ids": []},
        {"item": item, "path": [], "paper_id": "source:feynman", "source_ids": ["sutton"]},
        {"item": item, "path": [], "paper_id": "dqn"},
    ):
        _frames(client.post("/api/knowledge/lesson", json=body))
    assert scopes == [["sutton"], [], ["feynman"], None]


def test_a_visual_from_a_figure_reads_the_pinned_figure_only(client, monkeypatch):
    """v10.11.0: ``figure`` is a pinned figure's link, read from its file;
    any other link is ignored. A figure's visual is cached apart from the
    concept's own."""
    from curious_astronaut.storage import figures as pinned

    calls = []

    def write_widget(concept, lesson, previous, problems, current, asked, turns, on_screen, figure, brief):
        calls.append((figure, brief))
        return knowledge.tutor.widgets.WidgetAnswer(f"return {len(calls)}")

    monkeypatch.setattr(knowledge.tutor.widgets, "write_widget", write_widget)
    link = pinned.pin(b"\x89PNG the figure")
    body = {"concept": "Q-learning", "figure": link, "brief": "The curve rises."}
    assert client.post("/api/knowledge/widget", json=body).get_json() == {"source": "return 1"}
    assert calls[-1] == (b"\x89PNG the figure", "The curve rises.")
    # Cached under the figure: the concept alone is a different visual.
    assert client.post("/api/knowledge/widget", json=body).get_json() == {"source": "return 1"}
    assert client.post("/api/knowledge/widget", json={"concept": "Q-learning"}).get_json() == {"source": "return 2"}
    assert calls[-1] == (None, "")
    # A link that isn't a pinned figure, or one that's gone, is no figure.
    for stray in ("https://evil.example/x.png", "/api/figures/" + "0" * 64, "/api/figures/../x"):
        client.post("/api/knowledge/widget", json={**body, "figure": stray, "fresh": True})
        assert calls[-1] == (None, "")
    # Kept under the figure too.
    client.post("/api/knowledge/widget/keep", json={**body, "source": "kept"})
    assert client.post("/api/knowledge/widget", json=body).get_json() == {"source": "kept"}


def test_a_decline_carries_its_suggestion(client, monkeypatch):
    """v10.15.0: what the visualizer would draw instead reaches the card."""

    def write_widget(*args):
        raise knowledge.tutor.widgets.VisualDeclined("It's a photo.", "the training curve")

    monkeypatch.setattr(knowledge.tutor.widgets, "write_widget", write_widget)
    answer = client.post("/api/knowledge/widget", json={"concept": "Samples"}).get_json()
    assert answer == {"declined": "It's a photo.", "suggestion": "the training curve"}


def test_the_papers_own_lesson_reads_its_full_text(client, monkeypatch):
    """v10.27.0: the paper's lesson is taught from the paper, keyed by what
    it read; a concept's lesson reads nothing."""
    reads, texts = [], []

    def paper_text(arxiv_id, ref, provider):
        reads.append((arxiv_id, ref, provider))
        return "We train a deep Q-network."

    def lesson(item, why, path, abstract, needed_by, pictures=None, passages=None, full_text="", section=None, known=""):
        texts.append(full_text)
        yield events.Token(text="DQN.")

    monkeypatch.setattr(knowledge.tutor, "paper_text", paper_text)
    monkeypatch.setattr(knowledge.tutor, "lesson", lesson)
    body = {
        "item": {"title": "Playing Atari", "kind": "paper"},
        "path": [],
        "abstract": "We present DQN.",
        "paper_id": "dqn",
        "paper": {"id": "dqn", "arxiv_id": "1312.5602", "title": "Playing Atari"},
        "quick": True,
    }
    _frames(client.post("/api/knowledge/lesson", json=body))
    assert reads == [("1312.5602", "dqn", "s2")]
    assert texts == ["We train a deep Q-network."]
    # Without a text, a different lesson: not the one read from the paper.
    monkeypatch.setattr(knowledge.tutor, "paper_text", lambda *args: "")
    _frames(client.post("/api/knowledge/lesson", json=body))
    assert texts[-1] == ""
    concept = {**body, "item": {"title": "Q-learning", "kind": "concept"}}
    monkeypatch.setattr(knowledge.tutor, "paper_text", paper_text)
    _frames(client.post("/api/knowledge/lesson", json=concept))
    assert texts[-1] == "" and len(reads) == 1


PARTS = [
    contents.Part(ref="pdf:3", title="Tabular Solution Methods", level=1, first_page=44, last_page=213),
    contents.Part(ref="pdf:12", title="Multi-armed Bandits", level=2, parent="pdf:3", first_page=47, last_page=68),
]


def test_a_paper_with_contents_breaks_down_into_them_with_no_model_call(client, monkeypatch):
    """2026-12-27: the table of contents is the first breakdown, read not generated."""

    def expand(*_args):
        raise AssertionError("contents are read, never generated")

    asked = []
    monkeypatch.setattr(knowledge.tutor, "expand", expand)
    monkeypatch.setattr(
        knowledge.contents_service,
        "document_contents",
        lambda paper, arxiv_id, provider: asked.append((paper, arxiv_id, provider)) or PARTS,
    )
    item = {**SOURCE_ITEM, "arxiv_id": ""}
    body = {"item": item, "path": [], "existing": [], "by": "contents"}
    response = client.post("/api/knowledge/expand", json=body)
    assert response.status_code == 200
    assert response.json["children"] == []
    assert [part["ref"] for part in response.json["sections"]] == ["pdf:3", "pdf:12"]
    assert response.json["sections"][1]["parent"] == "pdf:3"
    assert asked == [("source:sutton", "", "s2")]


def test_by_concepts_skips_the_contents(client, monkeypatch):
    """Concepts, the default (2026-12-28): no ``by``, no contents read."""
    monkeypatch.setattr(knowledge.contents_service, "document_contents", lambda *args: PARTS)
    monkeypatch.setattr(knowledge.sections_service, "pdf_outline", lambda *args: [])
    monkeypatch.setattr(knowledge.tutor, "expand", lambda *args: [tutor.Child(name="MDPs", why="w")])
    response = client.post("/api/knowledge/expand", json={"item": SOURCE_ITEM, "path": [], "existing": []})
    assert response.json == {"children": [{"name": "MDPs", "why": "w"}]}


def test_unreadable_contents_fall_back_to_concepts(client, monkeypatch):
    def broken(*_args):
        raise RuntimeError("the PDF is gone")

    monkeypatch.setattr(knowledge.contents_service, "document_contents", broken)
    monkeypatch.setattr(knowledge.sections_service, "pdf_outline", lambda *args: [])
    monkeypatch.setattr(knowledge.tutor, "expand", lambda *args: [tutor.Child(name="MDPs", why="w")])
    body = {"item": SOURCE_ITEM, "path": [], "existing": [], "by": "contents"}
    response = client.post("/api/knowledge/expand", json=body)
    assert response.json == {"children": [{"name": "MDPs", "why": "w"}]}


def test_a_section_breaks_down_grounded_in_its_own_pages(client, monkeypatch):
    """2026-12-27: a bottom section's concepts come from its text, keyed by its ref."""
    seen = []

    def expand(item, path, references, existing, outline=None, section_text="", section_pages="", known=""):
        seen.append((item.kind, references, outline, section_text, section_pages))
        return [tutor.Child(name="Expected value", why="w")]

    read = []
    monkeypatch.setattr(knowledge.tutor, "expand", expand)
    monkeypatch.setattr(
        knowledge.contents_service,
        "part_text",
        lambda paper, arxiv_id, provider, ref: read.append((paper, ref)) or ("The k-armed bandit.", PARTS[1]),
    )
    item = {"title": "Multi-armed Bandits", "kind": "section", "paper_id": "source:sutton", "section": "pdf:12"}
    path = [{"title": "Reinforcement Learning", "kind": "paper"}, {"title": "Tabular Solution Methods", "kind": "section"}]
    body = {"item": item, "path": path, "existing": []}
    response = client.post("/api/knowledge/expand", json=body)
    assert response.json == {"children": [{"name": "Expected value", "why": "w"}]}
    assert read == [("source:sutton", "pdf:12")]
    assert seen == [("section", [], [], "The k-armed bandit.", "pp. 47–68")]

    # Cached by its ref: another chapter's section of the same title asks again.
    client.post("/api/knowledge/expand", json=body)
    assert len(seen) == 1
    client.post("/api/knowledge/expand", json={**body, "item": {**item, "section": "pdf:99"}})
    assert len(seen) == 2


def test_a_source_threads_suffixed_id_still_reads_its_source(client, monkeypatch):
    """Since v10.7.0 a source's thread id is ``source:<id>#<suffix>``, and a
    course started from it carried that id, which resolved to no PDF and no
    source. The suffix is dropped, for its contents and its lessons' scope."""
    asked = []
    monkeypatch.setattr(
        knowledge.contents_service,
        "document_contents",
        lambda paper, arxiv_id, provider: asked.append(paper) or PARTS,
    )
    item = {**SOURCE_ITEM, "paper_id": "source:sutton#Wzc8dwvJ"}
    body = {"item": item, "path": [], "existing": [], "by": "contents"}
    response = client.post("/api/knowledge/expand", json=body)
    assert len(response.json["sections"]) == 2
    assert asked == ["source:sutton"]
    assert knowledge._source_scope("source:sutton#Wzc8dwvJ") == ["sutton"]


def test_a_sections_lesson_reads_its_own_text_and_names_its_place(client, monkeypatch):
    """2026-12-27: a PDF part by its pages, a render section by its number,
    keyed by the section so another of the same title is its own lesson."""
    given = []

    def lesson(item, why, path, abstract, needed_by, pictures=None, passages=None, full_text="", section=None, known=""):
        given.append(section)
        yield events.Token(text="A lesson.")

    monkeypatch.setattr(knowledge.tutor, "library_passages", lambda subject, source_ids=None: [])
    monkeypatch.setattr(knowledge.tutor, "lesson", lesson)
    monkeypatch.setattr(
        knowledge.contents_service,
        "part_text",
        lambda paper, arxiv_id, provider, ref: ("The k-armed bandit.", PARTS[1]),
    )
    body = {
        "item": {"title": "Multi-armed Bandits", "kind": "section", "section": "pdf:12"},
        "path": [{"title": "Reinforcement Learning", "kind": "paper"}],
        "paper_id": "source:sutton#Wzc8dwvJ",
        "paper": {"id": "source:sutton#Wzc8dwvJ", "title": "Reinforcement Learning"},
        "quick": True,
        "writer": "tutor",
    }
    _frames(client.post("/api/knowledge/lesson", json=body))
    assert given == [tutor.SectionRead(text="The k-armed bandit.", document="Reinforcement Learning", place="pp. 47–68")]
    _frames(client.post("/api/knowledge/lesson", json=body))
    assert len(given) == 1  # replayed from the cache
    _frames(client.post("/api/knowledge/lesson", json={**body, "item": {**body["item"], "section": "pdf:99"}}))
    assert len(given) == 2

    render = contents.Part(ref="S3.SS2.SSS1", title="3.2.1 Scaled Dot-Product Attention", level=3)
    monkeypatch.setattr(knowledge.contents_service, "part_text", lambda *args: ("Scaled.", render))
    paper_body = {
        **body,
        "item": {"title": render.title, "kind": "section", "section": render.ref},
        "paper_id": "s2id",
        "paper": {"id": "s2id", "arxiv_id": "1706.03762", "title": "Attention Is All You Need"},
    }
    _frames(client.post("/api/knowledge/lesson", json=paper_body))
    assert given[-1].place == "§3.2.1"
    assert given[-1].document == "Attention Is All You Need"


def test_a_sections_lesson_is_the_summarizers_unless_the_tutor_is_asked_for(client, monkeypatch):
    """v10.38.0: the whole section and its own figures, cached apart from the
    tutor's lesson, which searches the library and the web."""
    given = []
    reads = []

    def summary(title, section, figures, *, words, limit, inside=None, outline=None):
        given.append((title, section.text, section.place, [figure.key for figure in figures], limit))
        assert outline == ["- Multi-armed Bandits  <- THIS SECTION", "- MDPs"]
        yield events.Token(text="A summary.")
        yield tutor.LessonSummary(text="Bandits.")

    def part_text(paper, arxiv_id, provider, ref, whole=False):
        reads.append(whole)
        return "The k-armed bandit.", PARTS[1]

    figure = tutor.images.library_candidate("sutton", 47, 1, {"caption": "Figure 2.1: The testbed."}, "RL")

    def no_library(*args, **kwargs):
        raise AssertionError("a summary searches for nothing")

    monkeypatch.setattr(knowledge.summarizer, "section_summary", summary)
    monkeypatch.setattr(knowledge.contents_service, "part_text", part_text)
    monkeypatch.setattr(knowledge.contents_service, "part_figures", lambda *args: [figure])
    monkeypatch.setattr(
        knowledge.contents_service,
        "outline_around",
        lambda *args: ["- Multi-armed Bandits  <- THIS SECTION", "- MDPs"],
    )
    monkeypatch.setattr(knowledge.tutor, "library_passages", no_library)
    body = {
        "item": {"title": "Multi-armed Bandits", "kind": "section", "section": "pdf:12"},
        "path": [],
        "paper_id": "source:sutton",
        "paper": {"id": "source:sutton", "title": "RL"},
    }
    frames = _frames(client.post("/api/knowledge/lesson", json=body))
    assert [name for name, _ in frames] == ["token", "summary", "done"]
    assert reads == [True]
    title, text, place, keys, limit = given[0]
    assert (title, text, place, keys) == (
        "Multi-armed Bandits", "The k-armed bandit.", "pp. 47–68", ["library:sutton:47:1"],
    )
    assert limit > 0
    _frames(client.post("/api/knowledge/lesson", json=body))
    assert len(given) == 1  # replayed from the cache
    _frames(client.post("/api/knowledge/lesson", json={**body, "fresh": True}))
    assert len(given) == 2

    # The tutor, asked for: its own lesson, never the summary's cached copy.
    monkeypatch.setattr(knowledge.tutor, "library_passages", lambda *args: [])

    def taught(*args):
        yield events.Token(text="A lesson.")

    monkeypatch.setattr(knowledge.tutor, "lesson", taught)
    frames = _frames(client.post("/api/knowledge/lesson", json={**body, "writer": "tutor"}))
    assert frames[0] == ("token", {"text": "A lesson."})

    # A section that can't be read is taught from its title.
    monkeypatch.setattr(knowledge.contents_service, "part_text", lambda *args, **kwargs: ("", None))
    other = {**body, "item": {**body["item"], "section": "pdf:99"}}
    assert _frames(client.post("/api/knowledge/lesson", json=other))[0] == ("token", {"text": "A lesson."})
    assert len(given) == 2


def test_a_summary_goes_on_without_figures_that_cant_be_read(client, monkeypatch):
    given = []

    def summary(title, section, figures, *, words, limit, inside=None, outline=None):
        given.append(figures)
        yield events.Token(text="A summary.")

    def broken(*args):
        raise RuntimeError("the PDF is gone")

    monkeypatch.setattr(knowledge.summarizer, "section_summary", summary)
    monkeypatch.setattr(knowledge.contents_service, "part_text", lambda *args, **kwargs: ("Text.", PARTS[1]))
    monkeypatch.setattr(knowledge.contents_service, "part_figures", broken)
    body = {"item": {"title": "B", "kind": "section", "section": "pdf:12"}, "path": [], "paper_id": "source:s"}
    assert _frames(client.post("/api/knowledge/lesson", json=body))[-1][0] == "done"
    assert given == [[]]


def test_a_summary_goes_by_the_summarizers_own_settings(client, monkeypatch):
    """v10.38.0: never the tutor's, and a new length writes a new summary."""
    given = []

    def summary(title, section, figures, *, words, limit, inside=None, outline=None):
        given.append((words, limit))
        yield events.Token(text="A summary.")

    monkeypatch.setattr(knowledge.summarizer, "section_summary", summary)
    monkeypatch.setattr(knowledge.contents_service, "part_text", lambda *args, **kwargs: ("Text.", PARTS[1]))
    monkeypatch.setattr(knowledge.contents_service, "part_figures", lambda *args: [])
    body = {"item": {"title": "B", "kind": "section", "section": "pdf:12"}, "path": [], "paper_id": "source:s"}
    own = knowledge.factory.agent_entry("summarizer").extras
    tutors = knowledge.factory.agent_entry("tutor").extras
    monkeypatch.setitem(own, "summary_words", 640)
    monkeypatch.setitem(own, "figures", 5)
    _frames(client.post("/api/knowledge/lesson", json=body))
    monkeypatch.setitem(tutors, "lesson_words", 123)
    monkeypatch.setitem(tutors, "images", 0)
    _frames(client.post("/api/knowledge/lesson", json=body))
    assert given == [(640, 5)]  # the tutor's changed nothing: replayed
    monkeypatch.setitem(own, "summary_words", 200)
    _frames(client.post("/api/knowledge/lesson", json=body))
    assert given[-1] == (200, 5)


VIDEOS = {
    "item": {"title": "Q-learning", "kind": "concept"},
    "path": [{"title": "Playing Atari", "kind": "paper"}],
    "lesson": "The lesson.",
}


def _ask_videos(client, body):
    """Ask for a lesson's videos.

    Args:
        client: The test client.
        body: The request body.

    Returns:
        The stream's frames, as ``(event, data)``.
    """
    frames = client.post("/api/knowledge/videos", json=body).get_data(as_text=True)
    lines = [frame.split("\n") for frame in frames.strip().split("\n\n")]
    return [(event[7:], json.loads(data[6:])) for event, data in lines]


@pytest.fixture
def youtube_videos(monkeypatch):
    """A keyed YouTube where every video exists; yields ``(finds, gone)``."""
    finds, gone = [], set()
    monkeypatch.setattr(knowledge.youtube, "ready", lambda: True)

    def details(ids):
        return [
            knowledge.youtube.Video(id=video_id, title="Q", channel="C", description="long",
                                    published="2020-01-01", seconds=60, views=5)
            for video_id in ids if video_id not in gone
        ]

    def find_videos(item, path, lesson, chosen):
        finds.append((item.title, lesson))
        yield tutor.images.Step(text="Searching…")
        chosen.append(tutor.videos.LessonVideo(id=f"video{len(finds)}", why="Shows it."))

    monkeypatch.setattr(knowledge.youtube, "details", details)
    monkeypatch.setattr(knowledge.tutor.videos, "find_videos", find_videos)
    return finds, gone


def test_a_lessons_videos_are_chosen_once_even_when_it_is_rewritten(client, youtube_videos):
    finds, _gone = youtube_videos
    step, *found = _ask_videos(client, VIDEOS)
    assert step == ("step", {"text": "Searching…"})
    assert found == [
        ("videos", {"videos": [{"id": "video1", "title": "Q", "channel": "C", "seconds": 60,
                                "published": "2020-01-01", "views": 5, "why": "Shows it."}]}),
        ("done", {}),
    ]
    assert _ask_videos(client, {**VIDEOS, "lesson": "Rewritten."}) == found
    assert finds == [("Q-learning", "The lesson.")]


def test_videos_taken_down_since_are_replaced(client, youtube_videos):
    finds, gone = youtube_videos
    _ask_videos(client, VIDEOS)
    gone.add("video1")
    (video,) = dict(_ask_videos(client, VIDEOS))["videos"]["videos"]
    assert video["id"] == "video2" and len(finds) == 2


def test_a_section_only_checks_what_was_kept_until_asked(client, youtube_videos):
    finds, _gone = youtube_videos
    kept_only = {**VIDEOS, "kept_only": True}
    assert _ask_videos(client, kept_only) == [("videos", {"videos": None}), ("done", {})]
    assert finds == []
    _step, *found = _ask_videos(client, VIDEOS)
    assert _ask_videos(client, kept_only) == found
    assert len(finds) == 1


def test_finding_no_video_is_remembered(client, youtube_videos, monkeypatch):
    calls = []
    monkeypatch.setattr(knowledge.tutor.videos, "find_videos", lambda *_args: calls.append(1) or [])
    for _ask in range(2):
        assert _ask_videos(client, VIDEOS) == [("videos", {"videos": []}), ("done", {})]
    assert len(calls) == 1


def test_videos_need_a_key_a_lesson_and_an_item(client, youtube_videos, monkeypatch):
    assert client.post("/api/knowledge/videos", json={**VIDEOS, "lesson": ""}).status_code == 400
    assert client.post("/api/knowledge/videos", json={**VIDEOS, "item": {}}).status_code == 400
    monkeypatch.setattr(knowledge.youtube, "ready", lambda: False)
    assert client.post("/api/knowledge/videos", json=VIDEOS).status_code == 503


def test_a_youtube_failure_is_said_and_not_kept(client, youtube_videos, monkeypatch):
    def find_videos(*_args):
        raise knowledge.youtube.YouTubeError("The limit is used up.")

    with monkeypatch.context() as patch:
        patch.setattr(knowledge.tutor.videos, "find_videos", find_videos)
        assert _ask_videos(client, VIDEOS) == [("error", {"message": "The limit is used up."})]
    assert dict(_ask_videos(client, VIDEOS))["videos"]["videos"]


def test_a_course_is_ranked_once_and_a_failure_is_a_502(client, monkeypatch):
    asked = []

    def rank(title, concepts):
        asked.append((title, [(concept.title, concept.needs, concept.level) for concept in concepts]))
        if title == "Broken":
            raise RuntimeError("boom")
        return [3, 1]

    monkeypatch.setattr(knowledge.ranker, "rank", rank)
    body = {
        "title": "Playing Atari",
        "concepts": [{"title": "Q-learning", "needs": [1]}, {"title": "MDPs", "needs": [], "level": 1}],
    }
    for _ in range(2):
        assert client.post("/api/knowledge/rank", json=body).get_json() == {"levels": [3, 1]}
    assert asked == [("Playing Atari", [("Q-learning", [1], None), ("MDPs", [], 1)])]
    assert client.post("/api/knowledge/rank", json={**body, "title": "Broken"}).status_code == 502


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"title": "Paper", "concepts": []},
        {"title": "", "concepts": [{"title": "MDPs"}]},
        {"title": "Paper", "concepts": [{"title": "MDPs", "needs": [1]}]},
        {"title": "Paper", "concepts": [{"title": "MDPs", "level": 6}]},
        {"title": "Paper", "concepts": ["MDPs"]},
    ],
)
def test_a_malformed_ranking_is_a_400(client, body):
    assert client.post("/api/knowledge/rank", json=body).status_code == 400
