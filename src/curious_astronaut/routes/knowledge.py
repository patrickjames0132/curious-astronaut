"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The knowledge network's routes (Phase 5b): expand one course item into
the concepts it needs, stream one item's lesson, and since v8.23.0 name a
**synthesis** (several concepts synthesized toward the item they build
toward) and stream its lesson. Since v8.24.0 a lesson is written with
inline images unless the reader asks for a quick response, and a web image
it placed is served here (``/api/web_image/<handle>``). All are thin over the ``tutor`` agent. What lives here is the grounding (fetching the paper's real
reference list, which informs the paper's expansion; lessons stopped citing
it in v8.17.0) and the caching.

Since v8.25.0 it also names the concept behind a passage the reader
highlighted in a lesson (``/api/knowledge/phrase``, the lesson's "Expand"),
and since v8.44.0 finds where in the paper each of the course's concepts is
needed (``/api/knowledge/place``), for the Reader's margin notes. The
``ranker`` agent levels a course from foundational to advanced
(``/api/knowledge/rank``), for the pyramid's rows and the teaching order.
The course's assistant, which answers over the course, is the one assistant
in its ``knowledge`` view: ``/api/assistant`` in ``routes/agents.py``.

**Both results are cached permanently**, like generated TL;DRs: a lesson on
Bellman equations under DQN is the same lesson tomorrow, and a reader
re-opening a course should never pay for it twice. The cache keys include the
tutor's two knobs, so changing ``children`` or ``lesson_words`` in settings
misses the old entries instead of serving lessons written to the old length.
A breakdown asked for ``fresh`` (v8.23.0, "Break it down again") is the one
way past the cache: it writes over its entry. There is no TTL on purpose.
A lesson's key also holds the reader's library passages on its subject
(v9.76.0), when there are any, since the lesson builds on them: a library
that gains the subject writes a new lesson.
The reader's "ALREADY IN THE COURSE" list is deliberately *not* in the key:
it only nudges naming, and the frontend merges repeats by name either way.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
from typing import Any, Iterator, Literal

from flask import Blueprint, Response, jsonify, request
from flask.typing import ResponseReturnValue
from pydantic import ValidationError

from ..agents import events, factory, streams, traversal
from ..agents.failures import failure_message
from ..agents.orchestrators import ranker, summarizer, tutor
from ..agents.orchestrators.assistant.context import known_context
from ..config import config
from ..integrations import arxiv, youtube
from ..services.graph import Provider
from ..services.reader import contents as contents_service
from ..services.reader import sections as sections_service
from ..storage import cache
from ..storage import figures as pinned_figures
from ..storage import known as known_store
from .sse import sse, sse_response

log = logging.getLogger(__name__)

bp = Blueprint("knowledge", __name__)

REFERENCE_LIMIT = 40
"""How much of a paper's reference list the tutor sees. Enough for a
landmark's real prerequisites (the list is ranked most-cited first); more
only adds prompt tokens the model has to read past."""

_REFERENCE_FIELDS = ("id", "title", "year", "url")
"""What the tutor needs from a reference: a title to read and number, and the
id and url a lesson citation resolves to."""


def _digest(payload: Any) -> str:
    """A short, stable hash of a JSON-able payload, for a cache key.

    Args:
        payload: Anything ``json.dumps`` accepts.

    Returns:
        16 hex characters.
    """
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()[:16]


def _steps(raw: Any) -> list[tutor.Step]:
    """Validate the client's course path.

    Args:
        raw: The ``path`` field: a list of ``{title, kind}``.

    Returns:
        The path, root first.

    Raises:
        ValidationError: When an entry is malformed.
        TypeError: When ``raw`` is not a list.
    """
    if not isinstance(raw, list):
        raise TypeError("path must be a list")
    return [tutor.Step.model_validate(step) for step in raw]


#: The most items needing a subject that a lesson is told about.
NEEDS_LIMIT = 20


def _needs(raw: Any) -> list[tutor.Need]:
    """Validate the items that need a lesson's subject (v8.23.0).

    Args:
        raw: The ``needed_by`` field: a list of ``{title, kind, why}``, or
            nothing.

    Returns:
        The items, sorted by title so the same set keys the same cache entry
        whatever order it came in, and capped at ``NEEDS_LIMIT``.

    Raises:
        ValidationError: When an entry is malformed.
        TypeError: When ``raw`` is present but not a list.
    """
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise TypeError("needed_by must be a list")
    needs = [tutor.Need.model_validate(need) for need in raw[:NEEDS_LIMIT]]
    return sorted(needs, key=lambda need: (need.title, need.kind))


def _references(paper_id: str, provider: str) -> list[dict]:
    """The paper's reference list as trimmed node dicts, or [] when unavailable.

    A failed fetch degrades to a concepts-only expansion rather than an
    error: the reader still gets a course, just without paper nodes.

    Args:
        paper_id: The provider's id for the paper.
        provider: ``s2`` or ``openalex``.

    Returns:
        Up to ``REFERENCE_LIMIT`` reference nodes, most-cited first.
    """
    try:
        hits = traversal.neighbors(
            paper_id,
            "references",
            REFERENCE_LIMIT,
            "openalex" if provider == "openalex" else "s2",
        )
    except Exception:
        log.warning("reference fetch failed for %s (%s)", paper_id, provider, exc_info=True)
        return []
    return [
        {field: hit["node"].get(field) for field in _REFERENCE_FIELDS}
        for hit in hits
        if hit.get("node", {}).get("title")
    ]


def _outline(source_ref: str) -> list[str]:
    """A library source's contents headings, or [] when they can't be read.

    Like a failed reference fetch, a PDF that won't open degrades to a
    breakdown from the title alone rather than an error.

    Args:
        source_ref: ``source:<id>``.

    Returns:
        Its headings, indented by level (``sections.pdf_outline``).
    """
    try:
        return sections_service.pdf_outline(source_ref, "s2")
    except Exception:
        log.warning("outline read failed for %s", source_ref, exc_info=True)
        return []


def _contents(paper_id: str, arxiv_id: str, provider: Provider) -> list[dict]:
    """A document's parts for its first breakdown by contents, or [] (2026-12-27).

    Like a failed reference fetch, contents that can't be read degrade to a
    breakdown by concepts rather than an error.

    Args:
        paper_id: The course's paper id, or ``source:<id>``.
        arxiv_id: The paper's arXiv id, if any.
        provider: Who to ask for a non-arXiv paper's open-access PDF.

    Returns:
        The parts as dicts (``contents.Part``), in reading order.
    """
    try:
        return [part.model_dump() for part in contents_service.document_contents(paper_id, arxiv_id, provider)]
    except Exception:
        log.warning("contents read failed for %s", paper_id, exc_info=True)
        return []


def _section_place(part: contents_service.Part | None) -> str:
    """Where a section is, in words.

    Args:
        part: The section, or None when it wasn't found.

    Returns:
        ``"pp. x–y"`` from a PDF, a render's section by its number
        (``"§3.2.1"``) or else its title; '' without one.
    """
    if part is None:
        return ""
    if part.first_page is None:
        number = _SECTION_NUMBER.match(part.title)
        return f"§{number.group(1)}" if number else part.title
    last = part.last_page or part.first_page
    return f"p. {part.first_page}" if last == part.first_page else f"pp. {part.first_page}–{last}"


def _section_grounding(paper_id: str, arxiv_id: str, provider: Provider, ref: str) -> tuple[str, str]:
    """A section's own text and where it is, for its breakdown (2026-12-27).

    Args:
        paper_id: The course's paper id, or ``source:<id>``.
        arxiv_id: The paper's arXiv id, if any.
        provider: Who to ask for a non-arXiv paper's open-access PDF.
        ref: The section's ref (``pdf:<n>`` or the render's section id).

    Returns:
        The text and where it is (``_section_place``); empty strings when it
        can't be read, and the section is broken down or taught from its
        title.
    """
    try:
        text, part = contents_service.part_text(paper_id, arxiv_id, provider, ref)
    except Exception:
        log.warning("section read failed for %s %s", paper_id, ref, exc_info=True)
        return "", ""
    return text, _section_place(part)


#: A render section's number, for its place on the grounded line: "3.2.1".
_SECTION_NUMBER = re.compile(r"^((?:[0-9]+|[A-Z])(?:\.[0-9]+)*)\.?\s")


def _marked_known(children: list[dict]) -> list[dict]:
    """Mark the concepts of a breakdown that Memory covers (stage 2).

    The tutor judges the match when it writes the breakdown (``known_as``,
    the Memory item that covers a concept in other words). That claim is
    checked here against Memory as it is now, on every serve: an item the
    model made up, or one removed since the breakdown was cached, marks
    nothing. A concept named exactly as an item is needs no judgement, so
    it's marked from a cached breakdown too.

    Args:
        children: The breakdown as cached: ``{name, why, known_as?}``.

    Returns:
        ``{name, why, already_known?}`` for each, in order.
    """
    titles = known_store.known_titles() if config.known.enabled else set()
    marked = []
    for child in children:
        shown = {"name": child["name"], "why": child["why"]}
        if {child["name"].strip().lower(), child.get("known_as", "").strip().lower()} & titles:
            shown["already_known"] = True
        marked.append(shown)
    return marked


@bp.post("/api/knowledge/expand")
def api_expand() -> ResponseReturnValue:
    """Break one course item into its prerequisites.

    Body:
        ``{item: {title, kind, paper_id?, arxiv_id?, section?}, path: [{title,
        kind}], existing: [names], provider?, fresh?, by?}``. ``paper_id`` is the provider id of the paper
        item (the course's root); with it, the tutor sees the paper's
        reference list when judging which ideas it builds on, or for a
        library source's course (``source:<id>``, 2026-12-22) its outline. ``existing``
        lists names already in the course. ``fresh`` (v8.23.0, "Break it
        down again") skips the cached breakdown and replaces it, so a redo
        costs one call on purpose and later opens see the new one.

        **By contents** (2026-12-27; ``by: "contents"``, the Knowledge
        Graph's per-course Concepts | Contents switch since 2026-12-28, a
        tutor setting before): the paper's own breakdown is its table of
        contents, read with no model call and not cached here (the PDF's
        contents and the render are). A document with no contents to read
        breaks down into concepts instead, as ``by: "concepts"`` (the
        default) does. A section (``kind: "section"``, its ``section`` the
        part's ref, with the course's ``paper_id`` and ``arxiv_id``) breaks
        down into the concepts it needs, grounded in its own text.

    Returns:
        ``{children: [{name, why, already_known?}]}`` — ``already_known``
        true only for a concept an item in Memory covers (stage 2, see
        ``_marked_known``): the frontend checks it off on arrival, so it
        need not be learned twice. Or
        for a paper broken down by contents ``{children: [], sections:
        [{ref, title, level, parent, first_page, last_page}]}``; HTTP 400
        for a malformed body, 502 when the model fails.
    """
    payload = request.get_json(silent=True) or {}
    raw_item = payload.get("item") or {}
    try:
        item = tutor.Step.model_validate(
            {"title": raw_item.get("title"), "kind": raw_item.get("kind")}
        )
        path = _steps(payload.get("path") or [])
    except (ValidationError, TypeError):
        return jsonify({"error": "item/path are malformed"}), 400
    provider: Provider = "openalex" if payload.get("provider") == "openalex" else "s2"
    existing = [name for name in payload.get("existing") or [] if isinstance(name, str)][:200]
    fresh = payload.get("fresh") is True
    extras = factory.agent_entry("tutor").extras
    course_paper = _course_ref(raw_item.get("paper_id"))
    arxiv_id = str(raw_item.get("arxiv_id") or "")
    section_ref = str(raw_item.get("section") or "") if item.kind == "section" else ""

    if item.kind == "paper" and course_paper and payload.get("by") == "contents":
        parts = _contents(course_paper, arxiv_id, provider)
        if parts:
            return jsonify({"children": [], "sections": parts})

    paper_id = course_paper or None if item.kind == "paper" else None
    children_knob = extras["children"]
    identity: list[Any] = [provider, children_knob, item.model_dump(), paper_id, [step.model_dump() for step in path]]
    if section_ref:  # two chapters' sections can share a title
        identity += [course_paper, section_ref]
    key = "tutor:expand:v2:" + _digest(identity)
    cached = None if fresh else cache.get(key)
    if cached is not None:
        return jsonify({"children": _marked_known(cached)})

    # A library source's course (2026-12-22) has no reference list: its
    # breakdown reads the source's outline instead.
    scope = _source_scope(paper_id)
    references = _references(str(paper_id), provider) if paper_id and not scope else []
    outline = _outline(str(paper_id)) if scope else []
    section_text, section_pages = (
        _section_grounding(course_paper, arxiv_id, provider, section_ref) if section_ref and course_paper else ("", "")
    )
    try:
        children = tutor.expand(item, path, references, existing, outline, section_text, section_pages, known_context())
    except Exception as error:
        log.exception("tutor expansion failed for %r", item.title)
        return jsonify({"error": failure_message("break this down", error)}), 502
    dumped = [child.model_dump() for child in children]
    cache.set(key, dumped)
    return jsonify({"children": _marked_known(dumped)})


#: The most concepts one ranking reads.
RANK_LIMIT = 200


@bp.post("/api/knowledge/rank")
def api_rank() -> ResponseReturnValue:
    """Rank a course's concepts from foundational to advanced.

    The pyramid's rows and the teaching order: the ``ranker`` agent reads
    every concept and its links in one call and levels them all. Cached permanently like the rest of a course, by the ranker's
    model too, since another one may rank it differently.

    Body:
        ``{title, concepts: [{title, needs: [index], level?}]}``: the paper's
        title and the course's concepts, each with the ones it needs by their
        index in the list, and the level it had, if any, as a guide.

    Returns:
        ``{levels: [int]}``, 1 (foundational) to ``ranker.TOP_LEVEL``, one per
        concept in the order given; HTTP 400 for a malformed body, 502 when
        the model fails.
    """
    payload = request.get_json(silent=True) or {}
    title = str(payload.get("title") or "").strip()
    raw = payload.get("concepts")
    if not title or not isinstance(raw, list) or not 0 < len(raw) <= RANK_LIMIT:
        return jsonify({"error": "title and concepts are required"}), 400
    try:
        concepts = [ranker.Concept.model_validate(concept) for concept in raw]
    except ValidationError:
        return jsonify({"error": "concepts are malformed"}), 400
    if any(not 0 <= index < len(concepts) for concept in concepts for index in concept.needs):
        return jsonify({"error": "concepts are malformed"}), 400
    model = factory.agent_entry(ranker.AGENT_ID).model
    key = "ranker:rank:v1:" + _digest([model, title, [concept.model_dump() for concept in concepts]])
    cached = cache.get(key)
    if cached is not None:
        return jsonify({"levels": cached})
    try:
        levels = ranker.rank(title, concepts)
    except Exception as error:
        log.exception("ranking the course failed for %r", title)
        return jsonify({"error": failure_message("rank the course", error)}), 502
    cache.set(key, levels)
    return jsonify({"levels": levels})


#: The longest concept name a widget is asked for.
WIDGET_CONCEPT_LIMIT = 200


def _widget_key(concept: str, lesson: str, figure: str = "") -> str:
    """The cache key of a concept's visual.

    Args:
        concept: The concept, normalized.
        lesson: Its lesson, if any.
        figure: The pinned figure it rebuilds (v10.11.0), if any.

    Returns:
        The key: unchanged for a visual with no figure.
    """
    parts = [concept, lesson[: tutor.widgets.LESSON_LIMIT]]
    return "tutor:widget:v2:" + _digest([*parts, figure] if figure else parts)


def _widget_figure(payload: dict[str, Any]) -> tuple[str, bytes | None]:
    """A request's figure to rebuild (v10.11.0): a pinned figure's link.

    Only a figure pinned on this server (``/api/figures/<digest>``) is read,
    from its file: the link never reaches the network, so it can't be made
    to fetch anything.

    Args:
        payload: The request body.

    Returns:
        The link and the PNG; ``("", None)`` without one, or when it is not a
        pinned figure's link or the figure is gone.
    """
    link = str(payload.get("figure") or "").strip()
    found = pinned_figures.referenced([link])
    if not link.startswith(pinned_figures.URL_PREFIX) or len(found) != 1:
        return "", None
    path = pinned_figures.path_of(next(iter(found)))
    if path is None or not path.is_file():
        return "", None
    return link, path.read_bytes()


def _widget_concept(payload: dict[str, Any]) -> str:
    """A request's concept, normalized and cut.

    Args:
        payload: The request body.

    Returns:
        The concept, or empty.
    """
    return " ".join(str(payload.get("concept") or "").split())[:WIDGET_CONCEPT_LIMIT]


def _widget_turns(payload: dict[str, Any]) -> list[tutor.widgets.Turn]:
    """A request's conversation so far, as turns (v10.9.0).

    Args:
        payload: The request body; ``conversation`` is a list of
            ``{from: "reader" | "nova", text, version?}``.

    Returns:
        The turns that say something, oldest first, at most 40.
    """
    turns = []
    for item in payload.get("conversation") or []:
        if not isinstance(item, dict) or not str(item.get("text") or "").strip():
            continue
        version = item.get("version")
        turns.append(
            tutor.widgets.Turn(
                nova=item.get("from") == "nova",
                text=str(item["text"]),
                version=version if isinstance(version, int) and version > 0 else None,
            )
        )
    return turns[-40:]


@bp.post("/api/knowledge/widget")
def api_widget() -> ResponseReturnValue:
    """Write an interactive visual for a concept (v9.107.0), repair one, or talk about one.

    The tutor writes the visual as a TSX module in the free-form format
    (a React component inside the house kit); the frontend compiles, checks
    and runs it in its sandbox. A failed attempt comes back with ``previous``
    and ``problems``, and the answer is the repaired visual. ``current`` with
    a ``request`` is a turn of the conversation about the visual (v10.9.0,
    replacing v9.108.0's one-shot Refine): the reader's message, the
    ``conversation`` so far and which version is ``onScreen``. Nova answers
    with a ``reply`` and, when it changed the visual, its ``source``; a
    repair of a change carries its ``request``.

    Visuals are cached by concept and lesson. A first draft or its repair is
    cached here, and ``fresh: true`` (Regenerate, and Try again after a
    failure) skips the cached one and replaces it, so asking again never
    brings a broken or unwanted one back. A turn of the conversation isn't:
    the reader may step back from it, so the frontend keeps the version they
    settle on (``/api/knowledge/widget/keep``).

    Body:
        ``{concept, lesson?, previous?, problems?: [str], current?,
        request?, conversation?: [{from, text, version?}], onScreen?,
        fresh?: bool, figure?, brief?}``: ``figure`` a pinned figure's link
        (``/api/figures/<digest>``, v10.11.0) for the visual to rebuild, sent
        on every call with Nova's ``brief``; any other link is ignored.

    Returns:
        ``{source}`` for a draft or a repair; ``{reply, source?}`` for a turn
        of the conversation, with no source when Nova answered in words
        alone; ``{declined: reason}`` when the visualizer judged a draft not
        worth drawing (v10.4.0, uncached); HTTP 400 without a concept, 503
        when the visualizer has no model set up, 502 when the model fails,
        each ``error`` saying why (``agents.failures``, v10.1.0) so the
        reader knows whether trying again can help.
    """
    payload = request.get_json(silent=True) or {}
    concept = _widget_concept(payload)
    if not concept:
        return jsonify({"error": "concept is required"}), 400
    lesson = str(payload.get("lesson") or "")
    previous = str(payload.get("previous") or "")
    problems = [str(item) for item in payload.get("problems") or [] if str(item).strip()][:40]
    current = str(payload.get("current") or "")
    asked = str(payload.get("request") or "").strip()
    repair = bool(previous.strip() and problems)
    talking = bool(asked and current.strip() and not repair)
    # A first draft with a request is a decline's suggestion, accepted
    # (v10.15.0): not the concept's usual visual, so never read from the cache.
    suggested = bool(asked and not repair and not talking)
    fresh = repair or talking or suggested or payload.get("fresh") is True
    figure_link, figure = _widget_figure(payload)
    brief = str(payload.get("brief") or "") if figure else ""

    key = _widget_key(concept, lesson, figure_link)
    cached = None if fresh else cache.get(key)
    if isinstance(cached, dict) and isinstance(cached.get("source"), str):
        return jsonify(cached)
    if not factory.agent_ready(tutor.config.VISUALIZER_ID):
        return jsonify(
            {
                "error": "Nova can't draw visuals yet: the visualizer has no model provider "
                "set up. Choose one in Settings ▸ Agents ▸ Visualizer."
            }
        ), 503
    try:
        answer = tutor.widgets.write_widget(
            concept,
            lesson,
            previous,
            problems,
            current,
            asked,
            _widget_turns(payload) if talking else None,
            str(payload.get("onScreen") or "") if talking else "",
            figure,
            brief,
        )
    except tutor.widgets.VisualDeclined as decline:
        declined: dict[str, str] = {"declined": decline.reason}
        if decline.suggestion:
            declined["suggestion"] = decline.suggestion
        return jsonify(declined)
    except Exception as error:
        log.exception("widget writing failed for %r", concept)
        return jsonify({"error": failure_message("draw this", error)}), 502
    if talking:
        result: dict[str, str] = {"reply": answer.reply}
        if answer.source is not None:
            result["source"] = answer.source
        return jsonify(result)
    result = {"source": answer.source or ""}
    if not repair or not asked:
        cache.set(key, result)
    return jsonify(result)


@bp.post("/api/knowledge/widget/keep")
def api_widget_keep() -> ResponseReturnValue:
    """Keep the version of a visual the reader settled on (v9.108.0).

    After a refinement, or stepping back to an earlier version, that version
    becomes the concept's cached visual, so asking for the concept again
    brings back what the reader last saw. Only a version the sandbox showed
    is sent, and any source is checked again in the sandbox whenever it runs.

    Body:
        ``{concept, lesson?, source, figure?}``, ``figure`` the pinned
        figure a visual rebuilt from (v10.11.0).

    Returns:
        ``{kept: true}``; HTTP 400 without a concept or a source.
    """
    payload = request.get_json(silent=True) or {}
    concept = _widget_concept(payload)
    source = str(payload.get("source") or "")
    if not concept or not source.strip():
        return jsonify({"error": "concept and source are required"}), 400
    lesson = str(payload.get("lesson") or "")
    key = _widget_key(concept, lesson, _widget_figure(payload)[0])
    cache.set(key, {"source": source[: tutor.widgets.SOURCE_LIMIT]})
    return jsonify({"kept": True})


#: The longest highlighted passage the tutor is shown: a phrase or a few
#: sentences. A reader who selects a whole lesson gets its opening.
PHRASE_LIMIT = 1200


@bp.post("/api/knowledge/phrase")
def api_phrase() -> ResponseReturnValue:
    """Name the concept behind a passage highlighted in a lesson (v8.25.0).

    The lesson's "Expand": the frontend hangs the concept under the lesson's
    item as a breakdown would, so a concept already in the course gets an
    edge rather than a second node.

    Body:
        ``{phrase, item: {title, kind}, path: [{title, kind}], existing:
        [names], paper_id?}``. ``paper_id`` only keys the cache.

    Returns:
        ``{child: {name, why}}``; ``{child: null, declined: reason}`` when
        the tutor judged the highlight not worth a concept (v10.4.0: half a
        sentence, a stray word, something the reader knows); ``{child:
        null}`` when the passage names the lesson's own subject or an item
        above it; HTTP 400 for a malformed body, 502 when the model fails.
    """
    payload = request.get_json(silent=True) or {}
    phrase = " ".join(str(payload.get("phrase") or "").split())[:PHRASE_LIMIT]
    raw_item = payload.get("item") or {}
    try:
        item = tutor.Step.model_validate(
            {"title": raw_item.get("title"), "kind": raw_item.get("kind")}
        )
        path = _steps(payload.get("path") or [])
    except (ValidationError, TypeError):
        return jsonify({"error": "item/path are malformed"}), 400
    if not phrase:
        return jsonify({"error": "phrase is required"}), 400
    existing = [name for name in payload.get("existing") or [] if isinstance(name, str)][:200]

    key = "tutor:phrase:v2:" + _digest(
        [phrase, item.model_dump(), [step.model_dump() for step in path], payload.get("paper_id")]
    )
    cached = cache.get(key)
    if isinstance(cached, dict) and "child" in cached:
        return jsonify(cached)
    try:
        child = tutor.name_phrase(phrase, item, path, existing)
    except Exception as error:
        log.exception("phrase naming failed for %r", phrase[:80])
        return jsonify({"error": failure_message("expand this", error)}), 502
    if isinstance(child, tutor.Declined):
        result: dict[str, Any] = {"child": None, "declined": child.reason}
    else:
        result = {"child": child.model_dump(exclude={"known_as"}) if child else None}
    cache.set(key, result)
    return jsonify(result)


#: How long "no video teaches this" stands before a lesson looks again.
NO_VIDEOS_SECONDS = 30 * 24 * 3600


def _shown(chosen: list[dict[str, str]]) -> list[dict[str, Any]]:
    """Chosen videos as a lesson shows them, those that still exist.

    Args:
        chosen: ``[{id, why}]``.

    Returns:
        Each with what YouTube says about it now.

    Raises:
        youtube.YouTubeError: When YouTube couldn't answer.
    """
    why = {pick["id"]: pick["why"] for pick in chosen}
    return [{**video.model_dump(exclude={"description"}), "why": why[video.id]}
            for video in youtube.details(list(why))]


def _videos(
    key: str, item: tutor.Step, path: list[tutor.Step], lesson: str, *, kept_only: bool
) -> Iterator[str]:
    """Stream a lesson's videos, choosing them when none are kept.

    Args:
        key: The choice's cache key.
        item: The lesson's subject.
        path: The course path above it, root first.
        lesson: The lesson.
        kept_only: Never search: with nothing kept, ``videos`` is null.

    Yields:
        ``step`` frames, ``videos`` and ``done``; or ``error``.
    """
    try:
        kept = cache.get(key)
        videos: list[dict[str, Any]] | None = _shown(kept) if kept else []
        if not videos and cache.get(key, max_age=NO_VIDEOS_SECONDS) != []:
            if kept_only:
                yield sse("videos", {"videos": None})
                yield sse("done", {})
                return
            chosen: list[tutor.videos.LessonVideo] = []
            for step in tutor.videos.find_videos(item, path, lesson, chosen):
                yield sse("step", {"text": step.text})
            picks = [pick.model_dump() for pick in chosen]
            cache.set(key, picks)
            videos = _shown(picks)
    except youtube.YouTubeError as error:
        yield sse("error", {"message": str(error)})
        return
    except Exception as error:
        log.exception("lesson videos failed for %r", item.title)
        yield sse("error", {"message": failure_message("find videos", error)})
        return
    yield sse("videos", {"videos": videos})
    yield sse("done", {})


@bp.post("/api/knowledge/videos")
def api_videos() -> ResponseReturnValue:
    """The YouTube videos that go with a lesson (v10.40.0).

    Chosen once per idea and course, then kept: only each video's id and the
    tutor's note, never what YouTube says about it, which its policies let
    nobody store past 30 days. Titles and the rest are looked up on each ask
    (``youtube.details``, kept a week), so a video taken down since drops
    out; when all of them have, the tutor looks again.

    Body:
        ``{item: {title, kind}, path: [{title, kind}], lesson, kept_only?}``.
        ``kept_only`` (v10.40.3) answers from what was chosen before and never
        searches, for a section, whose reader asks for the search.

    Returns:
        SSE since v10.40.3: ``step`` frames while the tutor looks, then
        ``videos`` (``{videos: [{id, title, channel, published, seconds,
        views, why}]}``, empty when none teaches the idea, null when
        ``kept_only`` finds none chosen yet) and ``done``; or
        ``error`` when YouTube or the model fails. HTTP 400 for a malformed
        body, 503 without a YouTube key.
    """
    payload = request.get_json(silent=True) or {}
    lesson = str(payload.get("lesson") or "").strip()
    raw_item = payload.get("item") or {}
    try:
        item = tutor.Step.model_validate(
            {"title": raw_item.get("title"), "kind": raw_item.get("kind")}
        )
        path = _steps(payload.get("path") or [])
    except (ValidationError, TypeError, AttributeError):
        return jsonify({"error": "item/path are malformed"}), 400
    if not lesson:
        return jsonify({"error": "lesson is required"}), 400
    if not youtube.ready():
        return jsonify({"error": youtube.NO_KEY}), 503
    # By the idea and the course's root, not the lesson or the whole path: a
    # rewritten lesson or a rearranged course shouldn't spend another search.
    key = "tutor:videos:v1:" + _digest([item.model_dump(), path[0].title if path else ""])
    return sse_response(
        _videos(key, item, path, lesson, kept_only=payload.get("kept_only") is True)
    )


#: How a library source names itself as a course's paper (2026-12-22): its
#: thread's identity, ``source:<id>``, the PDF routes' address too.
SOURCE_PREFIX = "source:"


def _course_ref(paper_id: object) -> str:
    """A course's paper id as the services know it (2026-12-27).

    A library source's thread has been ``source:<id>#<suffix>`` since
    v10.7.0 (one source in several explorations), while its identity, the
    ref the PDF and library routes take, stays ``source:<id>``. Courses
    started from such a thread carry the suffixed id, which resolved to no
    PDF and no source: their breakdowns read no outline and their lessons
    no passages. The suffix is dropped here, so saved courses work as they are.

    Args:
        paper_id: The course's paper id, as the body gives it.

    Returns:
        It, a source's suffix dropped; '' when it isn't a string.
    """
    if not isinstance(paper_id, str):
        return ""
    return paper_id.split("#", 1)[0] if paper_id.startswith(SOURCE_PREFIX) else paper_id


def _source_scope(paper_id: object) -> list[str] | None:
    """The library sources a course is scoped to (2026-12-22).

    A library source's own course (its paper is ``source:<id>``) reads that
    source only, by Patrick's choice: its lessons build on its passages and
    its pictures come from its pages, the rest of the library left out.

    Args:
        paper_id: The course's paper id, as the body gives it.

    Returns:
        ``[<id>]`` for a source's course; None for a paper's (no scope).
    """
    ref = _course_ref(paper_id)
    if ref.startswith(SOURCE_PREFIX):
        source_id = ref[len(SOURCE_PREFIX) :]
        return [source_id] if source_id else None
    return None


def _requested_scope(payload: dict, paper_id: object) -> list[str] | None:
    """The library sources a lesson may build on (v10.7.0).

    A library source's own course reads that source alone
    (``_source_scope``). Any other course reads the sources its exploration
    holds, which the app sends as ``source_ids``: since sources joined
    explorations, Nova reads only those (Patrick), and an exploration with
    none sends an empty list, which reads nothing. Absent (an older client),
    the whole library, as before.

    Args:
        payload: The request body.
        paper_id: The course's paper id, as the body gives it.

    Returns:
        The source ids, ``[]`` for none, or None for the whole library.
    """
    own = _source_scope(paper_id)
    if own is not None:
        return own
    raw = payload.get("source_ids")
    if not isinstance(raw, list):
        return None
    return [source_id for source_id in raw if isinstance(source_id, str) and source_id]


def _pictures(payload: dict) -> tutor.Pictures | None:
    """What a lesson written with images needs, or None for a quick response.

    Args:
        payload: The request body: ``quick``, ``paper: {id, arxiv_id?,
            title}``, ``provider``, ``source_ids`` (``_requested_scope``).

    Returns:
        The tutor's ``Pictures``; None when ``quick`` is set or the tutor's
        ``images`` knob is 0.
    """
    if payload.get("quick") is True or factory.agent_entry("tutor").extras["images"] <= 0:
        return None
    raw_paper = payload.get("paper")
    paper: dict = raw_paper if isinstance(raw_paper, dict) else {}
    provider: Provider = "openalex" if payload.get("provider") == "openalex" else "s2"
    ref = str(paper.get("arxiv_id") or paper.get("id") or "")
    own = _source_scope(ref) or _source_scope(payload.get("paper_id"))
    scope = own if own is not None else _requested_scope(payload, None)
    return tutor.Pictures(
        # A source's own figures come through its library search, scoped
        # to it; no paper PDF to resolve behind ``source:<id>``.
        paper_ref="" if own else ref,
        paper_title=str(paper.get("title") or ""),
        provider=provider,
        source_ids=scope,
    )


def _paper_full_text(payload: dict) -> str:
    """The course paper's full text, for its own lesson (v10.27.0).

    Args:
        payload: The request body: ``paper: {id, arxiv_id?}``, ``provider``.

    Returns:
        ``tutor.paper_text``'s text; '' without a paper or a text.
    """
    raw_paper = payload.get("paper")
    paper: dict = raw_paper if isinstance(raw_paper, dict) else {}
    provider: Provider = "openalex" if payload.get("provider") == "openalex" else "s2"
    arxiv_id = str(paper.get("arxiv_id") or "")
    ref = str(paper.get("id") or payload.get("paper_id") or "")
    return tutor.paper_text(arxiv_id, ref, provider)


def _with_images(pictures: tutor.Pictures | None) -> list[Any]:
    """The part of a lesson's cache key that says how it was written.

    A quick lesson and one with images are different lessons: the first
    must not be served when images are wanted, nor the second for a quick
    response. ``images`` and ``min_images`` are in it so a new cap or floor
    misses the old lessons.

    Args:
        pictures: The lesson's ``Pictures``, or None for a quick response.

    Returns:
        ``[]`` for a quick lesson (its key is the one quick lessons always
        had, so lessons written before v8.24.0 still serve), else the knobs
        and the paper.
    """
    if pictures is None:
        return []
    # "lead" (v8.32.0): lessons cached before lead images can't be served as
    # ones that open on their subject's picture.
    extras = factory.agent_entry("tutor").extras
    return ["images", "lead", extras["images"], extras["min_images"], pictures.paper_ref]


def _relay(key: str, cached: Any, lesson: Iterator[tutor.LessonEvent]) -> Iterator[str]:
    """Stream a lesson as SSE, or replay its cached copy; cache it once clean.

    Args:
        key: Its cache key.
        cached: What the cache holds under it (None for a miss, or a fresh
            write).
        lesson: The tutor's stream, started only on a miss.

    Yields:
        ``token`` frames, with images ``step`` and ``image`` frames, then
        ``done``; or ``error``. A cached lesson is one ``token``, its
        ``image`` frames, its ``sources`` frame (v9.76.0) and its
        ``summary`` frame (v9.79.0).
    """
    if isinstance(cached, dict) and isinstance(cached.get("text"), str):
        yield sse("token", {"text": cached["text"]})
        for placed in cached.get("images") or []:
            yield sse("image", placed)
        if isinstance(cached.get("sources"), dict):
            yield sse("sources", cached["sources"])
        if isinstance(cached.get("summary"), str):
            yield sse("summary", {"text": cached["summary"]})
        yield sse("done", {})
        return
    written: list[str] = []
    placed_images: list[dict] = []
    grounding: dict | None = None
    summary: str | None = None
    try:
        for event in streams.terminated(lesson):
            if isinstance(event, events.Token):
                written.append(event.text)
            elif isinstance(event, tutor.images.LessonImage):
                placed_images.append(event.model_dump(exclude={"type"}))
            elif isinstance(event, tutor.LessonSources):
                grounding = event.model_dump(exclude={"type"})
            elif isinstance(event, tutor.LessonSummary):
                summary = event.text
            elif isinstance(event, events.Done) and written:
                entry: dict[str, Any] = {"text": "".join(written), "images": placed_images}
                if grounding is not None:
                    entry["sources"] = grounding
                if summary is not None:
                    entry["summary"] = summary
                cache.set(key, entry)
            yield sse(event.type, event.model_dump(exclude={"type"}))
    except Exception as error:
        log.exception("lesson stream failed")
        yield sse("error", {"message": failure_message("write this lesson", error)})


def _section_read(payload: dict, raw_item: dict) -> tutor.SectionRead | None:
    """A section's own text for its lesson, and where it is (2026-12-27).

    Args:
        payload: The request body: ``paper_id``, ``paper: {arxiv_id?,
            title}``, ``provider``.
        raw_item: The item: its ``section`` is the part's ref.

    Returns:
        The section's text, the document's title and its place; None without
        a ref or a paper, or when the text can't be read (the lesson is
        taught from the title then, with no line).
    """
    ref = str(raw_item.get("section") or "")
    course_paper = _course_ref(payload.get("paper_id"))
    if not ref or not course_paper:
        return None
    raw_paper = payload.get("paper")
    paper: dict = raw_paper if isinstance(raw_paper, dict) else {}
    provider: Provider = "openalex" if payload.get("provider") == "openalex" else "s2"
    text, place = _section_grounding(course_paper, str(paper.get("arxiv_id") or ""), provider, ref)
    if not text.strip():
        return None
    return tutor.SectionRead(text=text, document=str(paper.get("title") or ""), place=place)


def _section_summary(payload: dict, raw_item: dict, title: str) -> Response | None:
    """A section's lesson as the summarizer writes it (v10.38.0, the default).

    Args:
        payload: The request body, as ``api_lesson`` takes it.
        raw_item: The item: its ``section`` is the part's ref.
        title: The section's title.

    Returns:
        The SSE stream, in a lesson's own frames; None when the section's text
        can't be read, and the tutor teaches it from its title.
    """
    ref = str(raw_item.get("section") or "")
    course_paper = _course_ref(payload.get("paper_id"))
    if not ref or not course_paper:
        return None
    raw_paper = payload.get("paper")
    paper: dict = raw_paper if isinstance(raw_paper, dict) else {}
    provider: Provider = "openalex" if payload.get("provider") == "openalex" else "s2"
    arxiv_id = str(paper.get("arxiv_id") or "")
    document = str(paper.get("title") or "")
    try:
        text, part = contents_service.part_text(course_paper, arxiv_id, provider, ref, whole=True)
        inside = contents_service.titles_inside(course_paper, arxiv_id, provider, ref)
        outline = contents_service.outline_around(course_paper, arxiv_id, provider, ref)
    except Exception:
        log.warning("section read failed for %s %s", course_paper, ref, exc_info=True)
        return None
    if part is None or not text.strip():
        return None
    # The summarizer's own knobs, never the tutor's.
    extras = factory.agent_entry(summarizer.AGENT_ID).extras
    words = extras["summary_words"]
    limit = 0 if payload.get("quick") is True else extras["figures"]
    figures: list[tutor.images.Candidate] = []
    if limit:
        try:
            figures = contents_service.part_figures(course_paper, arxiv_id, provider, part, document)
        except Exception:
            log.warning("section figures failed for %s %s", course_paper, ref, exc_info=True)
    section = tutor.SectionRead(text=text, document=document, place=_section_place(part))
    key = "summarizer:section:v3:" + _digest(
        [
            words,
            limit,
            title,
            course_paper,
            ref,
            section.place,
            _digest([text]),
            [figure.key for figure in figures],
            outline,
        ]
    )
    cached = None if payload.get("fresh") is True else cache.get(key)
    return sse_response(
        _relay(
            key,
            cached,
            summarizer.section_summary(
                title, section, figures, words=words, limit=limit, inside=inside, outline=outline
            ),
        )
    )


@bp.post("/api/knowledge/lesson")
def api_lesson() -> ResponseReturnValue:
    """Stream one course item's lesson as SSE ``token`` events.

    Body:
        ``{item: {title, kind}, why?, path: [{title, kind}], needed_by?:
        [{title, kind, why}], abstract?, paper_id?}``. ``paper_id`` is the
        course's paper; it only keys the cache. ``fresh`` (v8.23.0, after a
        "Break it down again") skips the cached lesson and replaces it.
        ``needed_by`` (v8.23.0) is
        every item that needs the subject, for the lesson's closing "How it
        fits in" section. Lessons no longer cite the reference list (v8.17.0),
        so none is fetched here. Since v8.24.0 a lesson is written **with
        images** unless ``quick`` is set: ``paper: {id, arxiv_id?, title}``
        and ``provider`` tell its image tools where the course paper's
        figures are. Since v9.76.0 the reader's library is searched for the
        subject first, and the lesson builds on the passages about it,
        listed in a ``sources`` frame after the text. Since 2026-12-27 a
        section (``item.section`` its ref) is taught from its own text, and
        its ``sources`` frame names the document and the place. Since v10.38.0
        the **summarizer** writes a section's lesson, from the whole section
        and only the figures in it (``_section_summary``); ``writer:
        "tutor"`` has the tutor teach it as before.

    Returns:
        An SSE stream of ``token`` frames (with images, ``step`` frames, one
        status line each, and an ``image`` frame per image placed), a
        ``sources`` frame when it built on the library, then ``done`` or
        ``error``. A cached lesson arrives as one ``token``, its ``image``
        frames and its ``sources``. HTTP 400 for a malformed body.
    """
    payload = request.get_json(silent=True) or {}
    raw_item = payload.get("item") or {}
    try:
        item = tutor.Step.model_validate(
            {"title": raw_item.get("title"), "kind": raw_item.get("kind")}
        )
        path = _steps(payload.get("path") or [])
        needed_by = _needs(payload.get("needed_by"))
    except (ValidationError, TypeError):
        return jsonify({"error": "item/path are malformed"}), 400
    if item.kind == "section" and payload.get("writer") != "tutor":
        summary = _section_summary(payload, raw_item, item.title)
        if summary is not None:
            return summary
    why = str(payload.get("why") or "")
    abstract = str(payload.get("abstract") or "")
    paper_id = payload.get("paper_id")

    words = factory.agent_entry("tutor").extras["lesson_words"]
    pictures = _pictures(payload)
    # The library's passages on the subject (v9.76.0) key the lesson too: a
    # library that now holds the subject writes a new one. Keyed only when
    # there are any, so a reader without a library keeps the cached lessons.
    # A library source's own course reads only that source (2026-12-22),
    # any other the exploration's sources (v10.7.0).
    passages = tutor.library_passages(item.title, _requested_scope(payload, paper_id))
    library = (
        [[[passage["source_id"], passage.get("page"), passage["text"]] for passage in passages]]
        if passages
        else []
    )
    # The paper's own lesson reads the paper (v10.27.0), not its abstract
    # alone; keyed only when there is a text, so other lessons keep theirs.
    full_text = _paper_full_text(payload) if item.kind == "paper" else ""
    read = [["full text", _digest([full_text])]] if full_text else []
    # A section's lesson reads its own text (2026-12-27), keyed by it too.
    section = _section_read(payload, raw_item) if item.kind == "section" else None
    if section is not None:
        read.append(["section", str(raw_item.get("section")), section.place, _digest([section.text])])
    # Memory (stage 2, 2026-12-31) keys the lesson too, as the library's
    # passages do: a reader telling Nova something new writes a fresh lesson.
    # Keyed only when there's anything, so a reader with Memory off or empty
    # keeps the cached lessons.
    known = known_context()
    if known:
        read.append(["known", _digest([known])])
    # v4: lessons end with a marked "How it fits in" section covering every
    # item that needs them (v8.23.0). A v3 entry has no such section.
    key = "tutor:lesson:v4:" + _digest(
        [
            words,
            item.model_dump(),
            why,
            [step.model_dump() for step in path],
            [need.model_dump() for need in needed_by],
            paper_id,
            *_with_images(pictures),
            *library,
            *read,
        ]
    )
    cached = None if payload.get("fresh") is True else cache.get(key)
    if isinstance(cached, dict) and isinstance(cached.get("text"), str):
        return sse_response(_relay(key, cached, iter([])))
    return sse_response(
        _relay(
            key,
            None,
            tutor.lesson(item, why, path, abstract, needed_by, pictures, passages, full_text, section, known),
        )
    )


@bp.post("/api/knowledge/fit")
def api_fit() -> ResponseReturnValue:
    """Rewrite only a lesson's closing "How it fits in" section (v8.23.0).

    A lesson is written once. When the items that need its subject change
    later (another breakdown makes it a shared prerequisite, or one is
    deleted), the panel asks for this one section again rather than the
    whole lesson.

    Body:
        ``{item: {title, kind}, lesson: "<the lesson without its section>",
        needed_by: [{title, kind, why}], paper_id?}``.

    Returns:
        ``{text}``, the section's body without its heading; cached on the
        subject, the lesson and the needing set, so the same change never
        bills twice. HTTP 400 for a malformed body or nothing needing it, 502
        when the model fails.
    """
    payload = request.get_json(silent=True) or {}
    raw_item = payload.get("item") or {}
    try:
        item = tutor.Step.model_validate(
            {"title": raw_item.get("title"), "kind": raw_item.get("kind")}
        )
        needed_by = _needs(payload.get("needed_by"))
    except (ValidationError, TypeError):
        return jsonify({"error": "item/needed_by are malformed"}), 400
    body = str(payload.get("lesson") or "").strip()
    if not body or not needed_by:
        return jsonify({"error": "a lesson and what needs it are required"}), 400

    key = "tutor:fit:v1:" + _digest(
        [
            item.model_dump(),
            body,
            [need.model_dump() for need in needed_by],
            payload.get("paper_id"),
        ]
    )
    cached = cache.get(key)
    if isinstance(cached, str):
        return jsonify({"text": cached})
    try:
        text = tutor.fit_section(item, body, needed_by)
    except Exception as error:
        log.exception("fit section failed for %r", item.title)
        return jsonify({"error": failure_message("update how this fits in", error)}), 502
    cache.set(key, text)
    return jsonify({"text": text})


def _synthesis_body(payload: dict) -> tuple[list[tutor.Step], tutor.Step, list[tutor.Step]]:
    """Validate a synthesis request's concepts, target and path.

    Args:
        payload: The JSON body: ``{members: [{title, kind}], toward: {title,
            kind}, path: [{title, kind}]}``.

    Returns:
        The members (two or more), the item they build toward, and the
        course path above it.

    Raises:
        ValidationError: When an entry is malformed.
        TypeError: When a list is not a list, or fewer than two members came.
    """
    members = _steps(payload.get("members"))
    if len(members) < 2:
        raise TypeError("a synthesis needs two or more members")
    toward = tutor.Step.model_validate(payload.get("toward") or {})
    return members[:12], toward, _steps(payload.get("path") or [])


def _synthesis_key(kind: str, payload: list[Any]) -> str:
    """A synthesis cache key. Members are sorted: the same group is the same synthesis.

    Args:
        kind: ``name`` or ``lesson``.
        payload: What else identifies it.

    Returns:
        The cache key.
    """
    return f"tutor:synthesis:{kind}:v1:" + _digest(payload)


@bp.post("/api/knowledge/synthesis")
def api_synthesis() -> ResponseReturnValue:
    """Name a synthesis: what several concepts become together (v8.23.0).

    Body:
        ``{members: [{title, kind}], toward: {title, kind}, path: [{title,
        kind}], paper_id?}``. ``paper_id`` only keys the cache.

    Returns:
        ``{name, why}``; HTTP 400 for a malformed body, 502 when the model
        fails.
    """
    payload = request.get_json(silent=True) or {}
    try:
        members, toward, path = _synthesis_body(payload)
    except (ValidationError, TypeError):
        return jsonify({"error": "members/toward/path are malformed"}), 400
    key = _synthesis_key(
        "name",
        [
            sorted(member.title for member in members),
            toward.model_dump(),
            [step.model_dump() for step in path],
            payload.get("paper_id"),
        ],
    )
    cached = cache.get(key)
    if isinstance(cached, dict):
        return jsonify(cached)
    try:
        named = tutor.name_synthesis(members, toward, path)
    except Exception as error:
        log.exception("synthesis naming failed for %r", [member.title for member in members])
        return jsonify({"error": failure_message("synthesize these", error)}), 502
    if not named.name:
        return jsonify({"error": "Nova couldn't synthesize these: the model answered with no name. Try again."}), 502
    dumped = named.model_dump()
    cache.set(key, dumped)
    return jsonify(dumped)


@bp.post("/api/knowledge/synthesis/lesson")
def api_synthesis_lesson() -> ResponseReturnValue:
    """Stream a synthesis's lesson as SSE ``token`` events (v8.23.0).

    Body:
        ``{name, members: [{title, kind}], toward: {title, kind}, path:
        [{title, kind}], paper_id?}``, and since v8.24.0 ``quick``, ``paper``
        and ``provider`` as for a lesson (written with images unless quick),
        and ``fresh`` to skip the cached copy and replace it.

    Returns:
        An SSE stream as for a lesson: ``token``, with images ``step`` and
        ``image`` frames, then ``done`` or ``error``; a cached lesson arrives
        as one ``token`` and its ``image`` frames. HTTP 400 for a malformed body.
    """
    payload = request.get_json(silent=True) or {}
    name = str(payload.get("name") or "").strip()
    try:
        members, toward, path = _synthesis_body(payload)
    except (ValidationError, TypeError):
        return jsonify({"error": "members/toward/path are malformed"}), 400
    if not name:
        return jsonify({"error": "name is required"}), 400

    words = factory.agent_entry("tutor").extras["lesson_words"]
    pictures = _pictures(payload)
    # Memory keys the lesson too (stage 2, 2026-12-31), as a concept
    # lesson's does: keyed only when there's anything.
    known = known_context()
    key = _synthesis_key(
        "lesson",
        [
            words,
            name,
            sorted(member.title for member in members),
            toward.model_dump(),
            [step.model_dump() for step in path],
            payload.get("paper_id"),
            *_with_images(pictures),
            *([_digest([known])] if known else []),
        ],
    )
    # ``fresh`` (v8.24.0, ↻ "Rewrite this lesson") skips the cached copy and replaces it.
    cached = None if payload.get("fresh") is True else cache.get(key)
    if isinstance(cached, dict) and isinstance(cached.get("text"), str):
        return sse_response(_relay(key, cached, iter([])))
    return sse_response(
        _relay(key, None, tutor.synthesis_lesson(name, members, toward, path, pictures, known))
    )


#: The most concepts one placement reads (a course rarely nears it).
PLACE_CONCEPTS = 120


@bp.post("/api/knowledge/place")
def api_place() -> ResponseReturnValue:
    """Where in the paper each of the course's concepts is needed (v8.44.0).

    The Reader's Knowledge Graph notes: the tutor reads the paper's sections
    and names the sections each concept matters in (``tutor.place``). From
    the paper's cached document (``integrations/arxiv/document.py``) by
    default; with ``source: "pdf"``, from its PDF's contents and page text,
    for a paper the Reader can only show as a PDF (the PDF view of a paper
    with a text reuses the text's placement, matched to the PDF's headings
    in the browser). Cached permanently, like the lessons, by the paper, the
    source and the course's concepts: a course that changes asks again; the
    same course never does.

    Body:
        ``{paper, concepts: [names], source?: "text" | "pdf", provider?}``.
        ``paper`` is an arXiv id, or for the PDF a provider id too.

    Returns:
        ``{sections: {<section id>: [concept names]}}``, each list in the
        order the concepts were given; section ids are the document's, or
        ``pdf:<n>`` for the PDF's n-th contents entry. ``{sections: {}}``
        when there's nothing to place in. HTTP 400 for a malformed body, 502
        when the model fails.
    """
    payload = request.get_json(silent=True) or {}
    raw_paper = str(payload.get("paper") or "").strip()
    paper = arxiv.extract_id(raw_paper) or raw_paper
    source: Literal["text", "pdf"] = "pdf" if payload.get("source") == "pdf" else "text"
    provider: Provider = "openalex" if payload.get("provider") == "openalex" else "s2"
    raw = payload.get("concepts")
    if not isinstance(raw, list) or not paper or (source == "text" and not arxiv.looks_arxiv(paper)):
        return jsonify({"error": "paper and concepts are required"}), 400
    concepts = list(dict.fromkeys(" ".join(str(name).split()) for name in raw if isinstance(name, str)))
    concepts = [name for name in concepts if name][:PLACE_CONCEPTS]
    if not concepts:
        return jsonify({"sections": {}})
    shape = [sections_service.DEPTH] if source == "text" else ["pdf", provider, sections_service.PDF_PAGES]
    key = "tutor:place:v1:" + _digest([paper, sorted(concepts), *shape])
    cached = cache.get(key)
    if isinstance(cached, dict) and "sections" in cached:
        return jsonify(cached)
    try:
        sections = sections_service.paper_sections(paper, source, provider)
    except Exception:  # the render or the PDF unreachable: nothing to place in, this time
        log.warning("place: reading %s's %s failed", paper, source, exc_info=True)
        return jsonify({"sections": {}})
    if not sections:
        return jsonify({"sections": {}})
    try:
        placed = tutor.place(sections, concepts)
    except Exception as error:
        log.exception("placing concepts failed for %s", paper)
        return jsonify({"error": failure_message("place the course in the paper", error)}), 502
    by_section: dict[str, list[str]] = {}
    for name in concepts:
        for section_id in placed.get(name, []):
            by_section.setdefault(section_id, []).append(name)
    result = {"sections": by_section}
    cache.set(key, result)
    return jsonify(result)


@bp.get("/api/web_image/<handle>")
def api_web_image(handle: str) -> ResponseReturnValue:
    """Serve an image a lesson's image search found on the web (v8.24.0).

    Through our origin, so a page's hotlink rules and the browser's
    mixed-content rules don't break the card, and the host never sees the
    reader. The image is fetched afresh (with a day-long browser cache) and
    never stored: only its address is kept.

    Args:
        handle: The image's handle. Only a handle a search registered
            resolves, so this is no open proxy, and the fetch itself is the
            guarded one (public addresses only).

    Returns:
        The image bytes; 404 for an unknown handle or an image that is gone
        or no longer an image.
    """
    if tutor.images.web_image_url(handle) is None:
        return Response(status=404)
    try:
        data, media_type = tutor.images.image_bytes(f"web:{handle}")
    except Exception:
        log.info("web image proxy failed for %s", handle, exc_info=True)
        return Response(status=404)
    return Response(data, mimetype=media_type, headers={"Cache-Control": "public, max-age=86400"})
