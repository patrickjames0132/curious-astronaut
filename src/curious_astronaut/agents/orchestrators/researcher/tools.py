"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The researcher's model-callable tool surface, plus the run-state (deps) the
tools share.

Every tool follows the old runners' one hard rule: **failures are reported in
the tool-result text, never raised** — a spent budget, an invalid index, or a
failed fetch is information the model steers by ("answer now with what
you've gathered"), not an error that kills the answer. Each tool also pushes
typed events (``Trace`` / ``Discovery`` / ``Figure``) onto the deps queue,
which ``main.answer`` drains into the workflow's event stream so the user
watches the agent work live.

Budgets come from ``config.BUDGETS`` (the agent entry's ``extras``): a total
step cap across all tools, plus per-tool budgets. Visited-sets and the read
cache make repeats free instead of wasteful.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import threading
import urllib.parse
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Literal

from pydantic_ai import RunContext

from ....integrations import openalex
from ....integrations import semantic_scholar as s2
from ....integrations.arxiv import figures as figures_mod
from ....integrations.arxiv import fulltext
from ....services import pdf as pdf_service
from ....services.graph import Edge, Node, Provider, surveys
from ....services.reader import figures as reader_figures
from ....services.sources import retrieval
from ....storage import figures as pinned
from ....storage import known as known_store
from ... import captions, events, library_figures, prompts, traversal
from ...workers.search import papers, web
from .config import BUDGETS

# A hop or search can fail on either provider's client; both come back to the
# model as steerable text, never raised.
_TRAVERSAL_ERRORS = (s2.S2Error, openalex.OpenAlexError)

log = logging.getLogger(__name__)


@dataclass
class NotebookCell:
    """One cell of the notebook open in Skylab, as Nova may run and edit it.

    Attributes:
        kind: ``code`` or ``markdown``.
        source: Its text.
        runs: How many times Nova has run it this answer, against the
            budget's attempts per cell; a rewrite (``running.write_cell``)
            keeps the count.
        id: Its nbformat cell id, as the notebook sent it (a cell Nova adds
            gets a fresh one). Events and chips carry it, so the notebook
            finds the cell even after the reader adds or deletes cells
            around it; the numbers are only the model's view.
    """

    kind: Literal["code", "markdown"]
    source: str
    runs: int = 0
    id: str = ""


@dataclass(frozen=True)
class CourseItem:
    """One item of the Knowledge Graph's course, as Nova reads it (v9.71.0).

    The outline numbers the items ``[C1]``, ``[C2]``, … in teaching order;
    ``read_lesson`` takes that number and the answer names its concepts by
    it, so the model never sees a node id, as with ``[n]`` papers.

    Attributes:
        number: Its ``[Cn]`` number, 1-based.
        id: The course node's id, which the graph lights.
        title: Its name.
        lesson: Its lesson as written so far, image markers removed; ''
            when none is written yet.
        chosen: The student picked it on the graph: the answer is grounded
            in its lesson, which the prompt carries whole.
        open: Its lesson is the one the student has open, which the prompt
            carries whole too.
    """

    number: int
    id: str
    title: str
    lesson: str = ""
    chosen: bool = False
    open: bool = False


@dataclass(frozen=True)
class RunBudget:
    """How much running one Autonomous answer may do (Skylab stage 5).

    The reader sets it per request in Nova's panel, beside the run mode
    (``assistant/context.skylab_budget`` reads it, clamped to
    ``RUN_BUDGET_BOUNDS``); these are its defaults.

    Attributes:
        runs: Cell runs in the whole answer.
        attempts: Runs of any one cell: how often Nova may retry a cell
            that fails before it stops and says what's wrong.
        minutes: Wall clock for the answer, from when it starts: past it,
            a running cell is interrupted and nothing more runs or changes.
    """

    runs: int = 20
    attempts: int = 3
    minutes: int = 10


#: Each budget's least and most, so a hand-made request can't ask for an
#: answer that runs for a day.
RUN_BUDGET_BOUNDS: dict[str, tuple[int, int]] = {"runs": (1, 100), "attempts": (1, 10), "minutes": (1, 60)}


@dataclass(frozen=True)
class SkylabHome:
    """Where a question asked outside Skylab would continue in it (the
    hand-off, 2026-12-27): the folder its paper, library source or
    exploration owns, named by its owner. All empty for an exploration not
    saved yet, whose hand-off lands at Skylab's top.
    """

    exploration_id: str = ""
    paper_id: str = ""
    source_id: str = ""


@dataclass
class ResearcherDeps:
    """One question's run-state, shared by the loop and every tool.

    ``nodes`` is the numbered list — a paper's index is its position + 1,
    and expansion/search append so new papers take the next indices. The
    ``queue`` is how tool-side happenings (traces, discoveries, figures)
    reach the workflow's event stream: tools push, ``main.answer`` drains
    between run events. (Not named ``events`` — that would shadow the
    ``events`` module inside this class's annotations.)
    """

    nodes: list[Node]
    known_ids: set[str]
    scope: list[str] | None  # user-pinned source_ids; overrides the model's pick
    has_sources: bool
    #: The numbered library ``[Sn]`` markers and the source tools index into —
    #: the same list ``prompts.source_lines`` renders into the prompt, so a
    #: citation and a tool call can't disagree about which source ``S3`` is.
    sources: list[dict] = field(default_factory=list)
    #: Which of ``nodes`` the reader can actually **see** — the canvas, as
    #: opposed to the numbered list. The two diverged in v7.3.0, when
    #: ``find_papers`` stopped putting its hits on the graph: a searched paper
    #: is numbered, readable, expandable and citable, and simply isn't drawn
    #: until the reader promotes it by clicking its citation. Tracked rather
    #: than inferred, because the edge cases all live here — see
    #: ``_canvas_growth``.
    on_canvas: set[str] = field(default_factory=set)
    provider: Provider = "s2"  # the graph provider — expand/search/hydrate follow it
    #: The reader's search filters, forwarded verbatim to every scout
    #: ``find_papers`` sends out. They live in the chat bar next to the
    #: direct-search toggle, so they belong to *the bar* rather than to one of
    #: its two modes: a reader who narrows to 2020+ compsci means it whether
    #: they then search directly or ask a question.
    #:
    #: **Scoped to discovery, deliberately.** They bind ``find_papers``, which
    #: goes looking for papers that could be anything, and NOT ``expand_node``,
    #: which walks citations somebody actually wrote. Filtering a reference
    #: list by year wouldn't narrow a search, it would hide real edges and
    #: leave the graph quietly lying about what cites what.
    filter_year_from: int | None = None
    filter_year_to: int | None = None
    filter_fields: list[str] = field(default_factory=list)
    #: Whether the web scout is on this run at all. False turns the tool off
    #: AND takes the web out of the coverage guard's reckoning — availability
    #: is one fact, and both consumers must read the same one or the guard
    #: demands a source the model has no way to reach.
    web_enabled: bool = False
    #: Whether ``find_papers`` is on this run at all (v8.28.0). Off for the
    #: Citation Graph assistant: there the graph *is* the reader's map of the
    #: literature, and new papers come from growing it, not from a scout the
    #: assistant sends past it. Off also zeroes ``searches_left``, which is
    #: what the web hand-off and the coverage guard already read, so neither
    #: asks for a search the model has no tool to make.
    paper_search: bool = True
    #: A quick response (v8.30.0; see ``main.answer``): the reader asked for
    #: the model's own take, now, so every tool is withheld and the coverage
    #: guard demands nothing.
    quick: bool = False
    steps_left: int = 0
    full_reads_left: int = 0
    summary_reads_left: int = 0
    hops_left: int = 0
    searches_left: int = 0
    web_searches_left: int = 0
    source_searches_left: int = 0
    figures_left: int = 0
    read_cache: dict[tuple[str, str], str] = field(default_factory=dict)
    expanded: set[tuple[str, str]] = field(default_factory=set)
    #: Needs already handed to a scout, lower-cased. Keyed by the *need* now
    #: rather than by (query, year_from, year_to): the researcher no longer
    #: writes queries — the scout does, and it may write several per need.
    searched: set[str] = field(default_factory=set)
    web_searched: set[str] = field(default_factory=set)
    figures_shown: dict[tuple[str, int], int] = field(default_factory=dict)
    #: Each figure shown in this answer, by its ``<<FIG n>>`` slot: its
    #: image link, designation and where it is from (v10.11.0), so
    #: ``make_interactive`` can rebuild one. Filled by ``emit``.
    figure_slots: dict[int, events.Figure] = field(default_factory=dict)
    #: The pictures sent with the question (v10.11.0): a box over the
    #: Reader's PDF, pictured, or the figures a box over its text took.
    pictured: list[bytes] = field(default_factory=list)
    #: The label and paper of a picture that came from a figure card, by
    #: its 1-based place in ``pictured`` (its ✦, v10.11.0).
    picture_credits: dict[int, tuple[str | None, str | None]] = field(default_factory=dict)
    #: How many interactive visuals this answer may still ask for.
    visuals_left: int = 0
    cited_ids: list[str] = field(default_factory=list)
    queue: list[events.Event] = field(default_factory=list)
    #: Guards ``queue``: a notebook run (``running.run_cell``) emits from the
    #: tool's worker thread while the request thread drains on each tick.
    queue_lock: threading.Lock = field(default_factory=threading.Lock)
    #: Skylab stage 5's spike: the open notebook's kernel, when Nova may run
    #: its cells (the reader's run mode allows it); None otherwise, and then
    #: ``run_cell`` isn't offered.
    kernel: str | None = None
    #: That notebook's workspace-relative path, for the run's chip.
    notebook_path: str = ""
    #: That notebook's cells, 1-based by position: as the request sent them,
    #: then as Nova's own edits (``running.write_cell`` / ``insert_cell``)
    #: change them, so a cell it just wrote is what runs.
    notebook: list[NotebookCell] = field(default_factory=list)
    #: Where this question would continue in Skylab (the hand-off,
    #: 2026-12-27), when it can: a Jupyter server set, asked outside
    #: Skylab. None otherwise, and then ``skylab_notebooks`` and
    #: ``offer_skylab`` aren't offered.
    skylab_home: SkylabHome | None = None
    #: The notebooks ``skylab_notebooks`` found, for ``offer_skylab`` to tell
    #: an existing one from a new name.
    skylab_listed: list[str] = field(default_factory=list)
    #: Whether this answer has offered Skylab already (once an answer).
    skylab_offered: bool = False
    #: The Knowledge Graph's course, numbered (v9.71.0): what ``read_lesson``
    #: reads and the answer's ``concepts`` index into. Empty off the course,
    #: and then ``read_lesson`` isn't offered.
    course: list[CourseItem] = field(default_factory=list)
    #: The course items whose lessons Nova read this answer, by node id, in
    #: the order read: they light on the graph with the concepts it names.
    lessons_read: list[str] = field(default_factory=list)
    #: How many more cell edits Nova may make this answer.
    cell_edits_left: int = 0
    #: How many more cells Nova may run this answer.
    cell_runs_left: int = 0
    #: The reader's budget for this answer's running (attempts per cell and
    #: its wall clock are read from it; runs and edits count down above).
    run_budget: RunBudget = field(default_factory=RunBudget)
    #: When the answer's running must end (``time.monotonic``), from
    #: ``run_budget.minutes``; 0 when Nova may not run.
    run_deadline: float = 0.0
    #: Whether the look-before-you-answer guard demands the library and the
    #: web (``main._unconsulted``). Not in Skylab, where the notebook and its
    #: paper are the sources and searching is the exception: demanded there,
    #: a cell's error sent Nova to search the library for "Box2D" and the
    #: web too, only to get its answer accepted (stage 5's browser test).
    demand_sources: bool = True
    #: How many times ``search_sources`` actually reached retrieval this run,
    #: and how many passages came back in total. Both are *observed facts*, not
    #: model self-report — they drive the "did it look?" output guard and the
    #: derived provenance the UI shows. A run with ``searches_run`` at 0 never
    #: consulted the student's library, whatever the answer claims.
    source_searches_run: int = 0
    source_hits: int = 0
    #: How many times ``find_papers`` ran a scout. Counted for the
    #: same reason: an answer that went to Semantic Scholar and an answer that
    #: came from the model's own weights are very different things to report,
    #: and without this they were indistinguishable in the provenance record.
    paper_searches_run: int = 0
    #: The same observed-fact counters for the web, kept separate because
    #: "went to the literature" and "went to the web" are different claims
    #: about an answer's footing (see ``events.Provenance``).
    web_searches_run: int = 0
    web_pages_found: int = 0
    #: The pages behind ``web_pages_found``, distinct, in the order found —
    #: what the grounding line folds open to (v9.33.0).
    web_pages: list[events.FoundPage] = field(default_factory=list)

    def source_id(self, number: int) -> str | None:
        """Resolve a model-written ``[Sn]`` index to a real source id.

        Args:
            number: The 1-based index as the model wrote it.

        Returns:
            The source id, or None when the index is out of range (a
            hallucinated number comes back to the model as text, not a raise).
        """
        if 1 <= number <= len(self.sources):
            return str(self.sources[number - 1]["id"])
        return None

    def emit(self, event: events.Event) -> None:
        """Queue a trace/discovery event for the stream bridge to flush.

        Args:
            event: The typed event to queue.
        """
        if isinstance(event, events.Figure):
            self.figure_slots[event.slot] = event
        with self.queue_lock:
            self.queue.append(event)

    def drain(self) -> list[events.Event]:
        """Take (and clear) everything queued since the last drain.

        Returns:
            The queued events, oldest first.
        """
        with self.queue_lock:
            queued, self.queue = self.queue, []
        return queued


STEPS_EXHAUSTED = "Step budget exhausted — answer now with what you've gathered."


def _spend_step(deps: ResearcherDeps) -> bool:
    """Charge the total step budget; False when it's already spent."""
    if deps.steps_left <= 0:
        return False
    deps.steps_left -= 1
    return True


def _node_at(deps: ResearcherDeps, index: int) -> Node | None:
    """The numbered-list node for a model-given 1-based index, or None."""
    if 1 <= index <= len(deps.nodes):
        return deps.nodes[index - 1]
    return None


def _record_cited(deps: ResearcherDeps, node_id: str) -> None:
    if node_id not in deps.cited_ids:
        deps.cited_ids.append(node_id)


def _off_canvas(deps: ResearcherDeps, node_id: str) -> events.DiscoveredNode | None:
    """A numbered paper the reader can't see yet, if that's what this id is.

    Args:
        deps: The run's deps.
        node_id: The paper id to look up.

    Returns:
        Its ``DiscoveredNode``, or None when the paper is already drawn (or
        isn't one this run discovered — a paper handed in with the graph is on
        the canvas by definition and isn't a ``DiscoveredNode`` at all).
    """
    if node_id in deps.on_canvas:
        return None
    for candidate in deps.nodes:
        if candidate.id == node_id and isinstance(candidate, events.DiscoveredNode):
            return candidate
    return None


def _canvas_growth(
    deps: ResearcherDeps,
    origin_id: str,
    nodes: list[events.DiscoveredNode],
    edges: list[Edge],
) -> None:
    """Emit a ``Discovery`` — but only for growth that actually attaches.

    **The invariant, since v7.3.0: the canvas grows only where a new paper
    attaches to a paper already on it.** Before, free-text hits were drawn as
    edgeless pink dots floating beside the graph, which was the only way to
    surface them back when the chat couldn't hand a paper back. It can now (a
    citation seeds its own graph, v6.11.0, carrying its provider, v6.14.0), so
    a found paper is numbered and citable and the reader promotes it
    deliberately instead of finding it already scattered on their canvas.

    That leaves one thing this function exists to prevent. If the expanded
    paper is itself off-canvas, its edges point at a node the frontend hasn't
    got — and a link with a missing endpoint is not a cosmetic problem:
    d3-force raises on it and takes the whole graph down. So an expansion from
    an unseen paper still numbers its neighbors for the model and simply draws
    nothing. One rule, applied twice, rather than a special case per tool.

    Args:
        deps: The run's deps — its ``on_canvas`` set is updated here.
        origin_id: The paper the growth hangs off (the expanded node).
        nodes: The papers to draw, newly discovered or promoted.
        edges: The edges to draw. Every endpoint is either ``origin_id`` or one
            of ``nodes``, which is what makes the on-canvas check sufficient.
    """
    if origin_id not in deps.on_canvas or not (nodes or edges):
        return
    deps.on_canvas.update(node.id for node in nodes)
    deps.emit(events.Discovery(nodes=nodes, edges=edges))


def _oa_pdf_url(node: Node, provider: Provider) -> str | None:
    """The paper's open-access PDF URL, cheapest source first.

    An arXiv id needs no lookup (``arxiv.org/pdf`` is always OA); a hydrated
    node may carry ``oa_pdf`` already; otherwise the shared resolver asks the
    graph's provider (cached).

    Args:
        node: The numbered-list node.
        provider: The graph's academic-data backend.

    Returns:
        The URL, or None when the paper has no known OA PDF.
    """
    if node.arxiv_id:
        return pdf_service.arxiv_pdf_url(node.arxiv_id)
    if node.oa_pdf:
        return node.oa_pdf
    return pdf_service.resolve_oa_pdf(node.id, provider)


def _node_figures(node: Node, provider: Provider) -> list[dict]:
    """The paper's showable figures, as ``{"image", "caption"}`` dicts
    (a PDF float's also carry its ``token`` and ``position``, for pinning).

    One list, one numbering — ``_figure_list`` prints it and ``show_figure``
    indexes into it, so the number the model reads is always the figure it
    gets. ar5iv figures (with their real captions) when the paper has a
    render; otherwise floats mined from its open-access PDF — figures,
    tables, and algorithm boxes alike. Image URLs come back ready for the
    browser (same-origin proxy / PDF-figure route). Empty on any failure —
    figures are a nicety, not the read.

    Args:
        node: The numbered-list node.
        provider: The graph's academic-data backend.

    Returns:
        The figure dicts, in display order.
    """
    if node.arxiv_id:
        try:
            result = figures_mod.get_figures(node.arxiv_id)
        except Exception:
            log.warning("figure list fetch failed for %s", node.arxiv_id, exc_info=True)
            result = {}
        figs = result.get("figures") or []
        if figs:
            return [
                {
                    "image": "/api/figure_proxy?src="
                    + urllib.parse.quote(figure["image"], safe=""),
                    "caption": figure.get("caption") or "",
                }
                for figure in figs
            ]
    url = _oa_pdf_url(node, provider)
    if not url:
        return []
    try:
        mined = pdf_service.get_pdf_floats(url)
    except Exception:
        log.warning("PDF float mining failed for %s", node.id, exc_info=True)
        return []
    token = mined.get("token")
    return [
        {
            "image": f"/api/pdf_figure/{token}/{position}",
            "caption": entry.get("caption") or "",
            "token": token,
            "position": position,
        }
        for position, entry in enumerate(mined.get("floats") or [])
    ]


def _cited_link(figure: dict) -> str:
    """The link a shown figure is kept under: pinned, for a mined PDF float.

    A PDF float's live link names its place in the mined manifest, which a
    re-mine can renumber, so its pixels are pinned as cited (v9.56.0,
    ``storage/figures.py``). An ar5iv figure keeps the proxy link to arXiv's
    own render.

    Args:
        figure: One of ``_node_figures``' dicts.

    Returns:
        Its pinned link, or its live one.
    """
    token, position = figure.get("token"), figure.get("position")
    if not isinstance(token, str) or not isinstance(position, int):
        return str(figure["image"])
    return pinned.pinned_or(
        lambda: pdf_service.render_figure(token, position), str(figure["image"])
    )


def _figure_list(node: Node, provider: Provider, index: int) -> str:
    """A full read's "Figures" block, so the model can show_figure the right
    one. Empty when the paper has none extractable — figures are a nicety,
    not the read.
    """
    figs = _node_figures(node, provider)
    if not figs:
        return ""
    lines = [
        f"{number}. {(figure.get('caption') or '(no caption)')[:200]}"
        for number, figure in enumerate(figs, 1)
    ]
    return (
        f"\n\nFigures (show one with show_figure(index={index}, figure=N)):\n"
        + "\n".join(lines)
    )


def _paper_text(node: Node, detail: str, index: int, provider: Provider) -> tuple[str, bool]:
    """The text handed back for one paper read, and whether the read worked.

    Discovered neighbors arrive without abstract/tldr, so those hydrate on
    demand — from the graph's provider (OpenAlex fills the abstract from its
    inverted index; it has no TL;DR). A full read tries the ar5iv render
    first, then falls back to the paper's open-access PDF (journal papers,
    and the arXiv papers ar5iv couldn't convert) — either way truncated to
    the ``fulltext_max_chars`` budget. Only when neither exists does it
    degrade to the summary form with a note.

    A provider error while hydrating (an S2 429, most often) degrades the
    same way — to "Abstract: (unavailable)" — rather than raising: uncaught,
    it escaped the tool and killed the whole answer mid-stream (v9.16.0).
    The flag comes back False then, so the trace chip shows the failure
    instead of a read that never happened.
    """
    hydrated_ok = True
    abstract, tldr = node.abstract, node.tldr
    if abstract is None and tldr is None:
        try:
            if provider == "openalex":
                hydrated = openalex.get_paper(node.id)
            else:
                lookup = f"ARXIV:{node.arxiv_id}" if node.arxiv_id else node.id
                hydrated = s2.get_paper(lookup)
        except _TRAVERSAL_ERRORS as exc:
            log.warning("read_paper couldn't hydrate %r: %s", node.id, exc)
            hydrated = None
            hydrated_ok = False
        if hydrated:
            abstract = hydrated.get("abstract")
            tldr = hydrated.get("tldr")
            if not node.oa_pdf and hydrated.get("oa_pdf"):
                node.oa_pdf = hydrated["oa_pdf"]

    header = f"Title: {node.title}" + (f" ({node.year})" if node.year else "")
    if detail == "full":
        limit = BUDGETS["fulltext_max_chars"]
        if node.arxiv_id:
            text = fulltext.get_fulltext(node.arxiv_id)
            if text.get("available") and text.get("text"):
                body = text["text"][:limit]
                tail = "\n\n[...truncated]" if len(text["text"]) > limit else ""
                figs = _figure_list(node, provider, index)
                return f"{header}\nTL;DR: {tldr or '—'}\n\nFull text:\n{body}{tail}{figs}", True
        oa_url = _oa_pdf_url(node, provider)
        if oa_url:
            pdf_text = pdf_service.get_pdf_text(oa_url)
            if pdf_text.get("available") and pdf_text.get("text"):
                body = pdf_text["text"][:limit]
                tail = "\n\n[...truncated]" if len(pdf_text["text"]) > limit else ""
                figs = _figure_list(node, provider, index)
                return (
                    f"{header}\nTL;DR: {tldr or '—'}\n\n"
                    f"Full text (extracted from the paper's PDF):\n{body}{tail}{figs}",
                    True,
                )

    parts = [header]
    if tldr:
        parts.append(f"TL;DR: {tldr}")
    parts.append(f"Abstract: {abstract}" if abstract else "Abstract: (unavailable)")
    if detail == "full":
        parts.append("(No full text available for this paper — summary only.)")
    if not hydrated_ok:
        parts.append("(Couldn't fetch this paper's details — the provider is rate-limiting.)")
    return "\n".join(parts), hydrated_ok


def read_paper(
    ctx: RunContext[ResearcherDeps], index: int, detail: Literal["summary", "full"]
) -> str:
    """Read one of the numbered papers to ground your answer.

    Args:
        ctx: The run context carrying the researcher's deps (framework-injected).
        index: The [n] index of the paper from the numbered list.
        detail: "summary" for its abstract + TL;DR (cheap); "full" for the
            full text — from ar5iv, or extracted from the paper's open-access
            PDF when there's no arXiv render — use sparingly, it has a
            smaller budget. A full read also lists the paper's figures (and
            for PDF-mined papers, tables and algorithms) for show_figure.

    Returns:
        The paper's text — title + TL;DR + abstract (summary), or the full
        text plus its figure list (full) — or a budget/validity message.
    """
    deps = ctx.deps
    node = _node_at(deps, index)
    if node is None:
        deps.emit(events.ReadTrace(ok=False, index=index, title=None, detail=detail))
        return f"No paper at index {index}."
    if not _spend_step(deps):
        deps.emit(events.ReadTrace(ok=False, index=index, title=node.title, detail=detail))
        return STEPS_EXHAUSTED

    # A full read downgrades to summary when the full budget is spent.
    if detail == "full" and deps.full_reads_left <= 0:
        detail = "summary"
    budget_attr = "full_reads_left" if detail == "full" else "summary_reads_left"
    if getattr(deps, budget_attr) <= 0:
        deps.emit(events.ReadTrace(ok=False, index=index, title=node.title, detail=detail))
        _record_cited(deps, node.id)
        return "Read budget exhausted — answer now with what you've already gathered."

    cache_key = (node.id, detail)
    read_ok = True
    if cache_key in deps.read_cache:
        text = deps.read_cache[cache_key]
    else:
        text, read_ok = _paper_text(node, detail, index, deps.provider)
        # A failed read still spends its budget (no retry loop against a
        # rate limit) but isn't cached, so a later read can still succeed.
        if read_ok:
            deps.read_cache[cache_key] = text
        setattr(deps, budget_attr, getattr(deps, budget_attr) - 1)
    deps.emit(
        events.ReadTrace(
            ok=read_ok,
            index=index,
            title=node.title,
            detail=detail,
            paper=node.id if read_ok else None,
            url=(node.url or None) if read_ok else None,
        )
    )
    _record_cited(deps, node.id)
    return text


def expand_node(
    ctx: RunContext[ResearcherDeps], index: int, relation: traversal.CitationHop
) -> str:
    """Follow the citations of a numbered paper, adding what you find to the
    graph as new numbered papers you can then read. For related work that
    *isn't* a citation, use find_papers — the scout searches by meaning as well
    as by words, and hands back papers rather than growing the graph.

    Args:
        ctx: The run context carrying the researcher's deps (framework-injected).
        index: The [n] index of the paper to expand from.
        relation: "references" (papers it cites) or "citations" (papers citing
            it).

    Returns:
        The newly numbered neighbors (title + year each), or a
        budget/validity message.
    """
    deps = ctx.deps
    node = _node_at(deps, index)
    if node is None:
        deps.emit(events.ExpandTrace(ok=False, index=index, title=None, relation=relation))
        return f"No paper at index {index}."
    if not _spend_step(deps):
        deps.emit(events.ExpandTrace(ok=False, index=index, title=node.title, relation=relation))
        return STEPS_EXHAUSTED
    if deps.hops_left <= 0:
        deps.emit(events.ExpandTrace(ok=False, index=index, title=node.title, relation=relation))
        return "Expansion budget exhausted — work with what's already on the graph."

    visit_key = (node.id, relation)
    if visit_key in deps.expanded:
        deps.emit(
            events.ExpandTrace(ok=True, index=index, title=node.title, relation=relation, found=0)
        )
        return f'Already expanded {relation} of "{node.title}" — see the numbered papers above.'
    deps.expanded.add(visit_key)
    deps.hops_left -= 1

    try:
        hits = traversal.neighbors(node.id, relation, BUDGETS["expand_limit"], deps.provider)
    except _TRAVERSAL_ERRORS as exc:
        log.warning("expand_node failed for %r (%s): %s", node.id, relation, exc)
        deps.emit(events.ExpandTrace(ok=False, index=index, title=node.title, relation=relation))
        return f'Couldn\'t expand {relation} of "{node.title}": {exc}'

    rel_tag = traversal.REL_TAG[relation]
    new_nodes: list[events.DiscoveredNode] = []
    new_edges: list[Edge] = []
    lines: list[str] = []
    found: list[events.FoundPaper] = []
    for hit in hits:
        neighbor = hit["node"]
        neighbor_id = neighbor["id"]
        if neighbor_id == node.id:
            continue
        # Direction encodes citation semantics, same rules as build_graph:
        # reference = expanded paper cites neighbor; citation = neighbor cites
        # it. Two cases and no fallback, because `relation` is a CitationHop:
        # every edge this tool can draw is one somebody actually wrote.
        if rel_tag == "reference":
            edge = Edge(source=node.id, target=neighbor_id, type="reference",
                        influential=hit.get("influential", False))
        else:
            edge = Edge(source=neighbor_id, target=node.id, type="citation",
                        influential=hit.get("influential", False))
        new_edges.append(edge)

        if neighbor_id in deps.known_ids:
            # Already numbered — but possibly only in the list, never drawn (a
            # find_papers hit). This edge is exactly what it was missing, so
            # promote it: the rule is "attached papers are drawn", and it just
            # became attached. The extra rel makes it colour as the relation
            # that brought it in rather than staying search-pink.
            promoted = _off_canvas(deps, neighbor_id)
            if promoted is not None:
                promoted.rels.append(rel_tag)
                new_nodes.append(promoted)
            continue
        deps.known_ids.add(neighbor_id)
        discovered = events.DiscoveredNode(
            **neighbor, rels=[rel_tag], is_seed=False, idx=len(deps.nodes) + 1
        )
        deps.nodes.append(discovered)
        new_nodes.append(discovered)
        lines.append(f"[{discovered.idx}] ({discovered.year or 'n.d.'}) {discovered.title}")
        found.append(events.found_paper(discovered, discovered.idx))

    deps.emit(
        events.ExpandTrace(
            ok=True,
            index=index,
            title=node.title,
            relation=relation,
            found=len(lines),
            papers=found,
        )
    )
    # The new papers' survey flags, where the hop's provider left them unknown.
    surveys.flag_surveys(new_nodes)
    _canvas_growth(deps, node.id, new_nodes, new_edges)
    if not lines:
        return f'No new papers — {relation} of "{node.title}" is already on the graph.'
    return (
        f'Expanded {relation} of "{node.title}" — {len(lines)} new paper(s) added:\n'
        + "\n".join(lines)
    )


async def find_papers(ctx: RunContext[ResearcherDeps], need: str) -> str:
    """Send a scout to find papers across the whole academic corpus — NOT limited
    to the graph's citation neighborhood. Say what you need in your own words,
    including any recency requirement ("work from the last two years on X"); the
    scout writes and re-writes the queries itself and reports back. Whatever it
    finds gets numbered and added for you to read.

    Call it more than once when the question earns it — in particular, after
    the web scout names a specific system, model or result, send this one
    after the paper behind that name.

    Args:
        ctx: The run context carrying the researcher's deps (framework-injected).
        need: What you're looking for, in plain words — a description, not a
            query string. A thing's name is a fine need ("the paper behind
            Google's Willow chip"); the scout knows the paper is usually
            titled after the result rather than the product.

    Returns:
        The newly numbered papers (title + year each) plus the scout's own
        account of the search, or a budget/validity message.
    """
    deps = ctx.deps
    need = need.strip()
    if not need:
        deps.emit(events.SearchTrace(ok=False, query=need, provider=deps.provider, reason="empty_query"))
        return "Invalid find_papers call (empty need)."
    if not _spend_step(deps):
        deps.emit(events.SearchTrace(
                ok=False, query=need, provider=deps.provider, reason="steps_exhausted"
            ))
        return STEPS_EXHAUSTED
    if deps.searches_left <= 0:
        deps.emit(events.SearchTrace(
                ok=False, query=need, provider=deps.provider, reason="budget_exhausted"
            ))
        return "Search budget exhausted — answer with what you've found."
    if need.lower() in deps.searched:
        deps.emit(events.SearchTrace(ok=True, query=need, provider=deps.provider, found=0))
        return f'Already searched for "{need}" — see the numbered papers above.'
    deps.searched.add(need.lower())
    deps.searches_left -= 1
    deps.paper_searches_run += 1

    result = await papers.scout(
        need,
        deps.provider,
        deps.known_ids,
        year_from=deps.filter_year_from,
        year_to=deps.filter_year_to,
        fields=deps.filter_fields,
    )

    # Index assignment happens HERE and nowhere else. The scout returns raw
    # provider nodes precisely so it cannot number them: `[n]` must mean the
    # same paper to the prose, the citation resolver and the frontend, and
    # that invariant only holds while one agent owns the list.
    #
    # What it does NOT do is put them on the canvas — see ``_canvas_growth``.
    # They are numbered, readable, expandable and citable; they're just not
    # drawn until the reader clicks the citation that maps one.
    lines = []
    named: list[events.FoundPaper] = []
    for found in result.found:
        if found["id"] in deps.known_ids:
            continue
        deps.known_ids.add(found["id"])
        # No relation: it has none. It isn't on the canvas, and if an
        # expansion later promotes it there, it gains the relation that
        # brought it in (see _canvas_growth). The `search` rel this used to
        # carry existed only to colour a node that is no longer drawn.
        discovered = events.DiscoveredNode(
            **found, rels=[], is_seed=False, idx=len(deps.nodes) + 1
        )
        deps.nodes.append(discovered)
        lines.append(f"[{discovered.idx}] ({discovered.year or 'n.d.'}) {discovered.title}")
        named.append(events.found_paper(discovered, discovered.idx))

    # Logged, not only traced: the trace shows the reader one query, while the
    # question "did the web's names reach the paper search?" is answered by the
    # need — and only after the fact, from a run nobody was watching. Grepping
    # data/curious-astronaut.log for these two lines in sequence is how the join is
    # measured (the alternative, asking the model whether it joined, is a
    # self-report with nothing behind it).
    log.info("find_papers need=%r queries=%r new=%d", need, result.queries, len(lines))

    # The trace shows the scout's LAST query rather than the need: the reader
    # is watching a search happen, and "quantum error correction 2024–" is
    # what a search looks like. The need is the researcher's words, not the
    # search's.
    deps.emit(
        events.SearchTrace(
            ok=True,
            query=result.queries[-1] if result.queries else need,
            provider=deps.provider,
            found=len(lines),
            papers=named,
        )
    )
    if lines:
        found_text = f"{len(lines)} new paper(s) added to your numbered list:\n" + "\n".join(lines)
    else:
        found_text = "no new papers."
    return f"Scout searched for \"{need}\" — {found_text}\n\nScout's note: {result.summary}"


#: The hand-off from the web back to the literature, appended to a web result
#: that has something to hand off and a paper-search budget left to spend.
#:
#: It lives in the tool *result* rather than only in the system prompt because
#: this is the moment the decision is made: the pages are in front of the
#: model, and a rule read a thousand tokens earlier competes with everything
#: else in the prompt. The measurement that motivated it (v7.1.0) found the
#: paper search restating the user's question at topic level in every logged
#: run — never once carrying a name the web had just supplied.
_WEB_HANDOFF = (
    "\n\nNow finish the join: if any of this names something specific — a "
    "system, model, chip, dataset, benchmark or lab result — call find_papers "
    "on THAT name. A page is a link the student can read; the paper behind it "
    "is a node they can seed a whole graph from, which is what they came here "
    "for. If none of it names anything a paper would be written about, say so "
    "and move on."
)


def _paper_leads(titles: list[str], can_search: bool) -> str:
    """The papers the web search turned up, as leads rather than citations.

    The scout sets a paper's own page (arXiv, OpenReview, a publisher) aside
    instead of reporting it as a web source (v9.60.0): as a link it is a
    worse copy of the paper academic search returns, with a graph node and a
    reader behind it. Its title is still worth having, so it comes back here.

    Args:
        titles: The scout's ``paper_leads``.
        can_search: Whether a paper search is left to spend. Without one the
            leads are listed but find_papers isn't offered: an instruction the
            model can't follow only burns a step to be refused (see
            ``_WEB_HANDOFF``'s gate).

    Returns:
        A paragraph to append to the tool's result, or "" when there are none.
    """
    if not titles:
        return ""
    listed = "\n".join(f'- "{title}"' for title in titles)
    action = (
        "if one matters and isn't already in your papers, find it with "
        "find_papers and cite its [n]"
        if can_search
        else "cite one only if it is already in your papers, by its [n]"
    )
    return (
        "\n\nPapers the search turned up (their pages are not web sources, "
        f"so don't link them; {action}):\n{listed}"
    )


async def search_web(ctx: RunContext[ResearcherDeps], need: str) -> str:
    """Send a scout to search the open web — announcements, release notes,
    project pages, documentation, benchmarks. Use it for anything where the
    news breaks before the paper does, and for checking whether something
    described in a paper actually shipped. Cite what it returns as inline
    markdown links.

    Args:
        ctx: The run context carrying the researcher's deps (framework-injected).
        need: What you're looking for, in plain words — a description, not a
            query string.

    Returns:
        The scout's summary plus each page it found with its URL, or a
        budget/validity message.
    """
    deps = ctx.deps
    need = need.strip()
    if not need:
        deps.emit(events.WebSearchTrace(ok=False, need=need))
        return "Invalid search_web call (empty need)."
    if not _spend_step(deps):
        deps.emit(events.WebSearchTrace(ok=False, need=need))
        return STEPS_EXHAUSTED
    if deps.web_searches_left <= 0:
        deps.emit(events.WebSearchTrace(ok=False, need=need))
        return "Web-search budget spent — answer with what you've gathered."
    if need.lower() in deps.web_searched:
        deps.emit(events.WebSearchTrace(ok=True, need=need, found=0))
        return f'Already searched the web for "{need}" — see above.'
    deps.web_searched.add(need.lower())
    deps.web_searches_left -= 1
    deps.web_searches_run += 1

    findings = await web.scout(need)
    deps.web_pages_found += len(findings.sources)
    pages = [events.FoundPage(title=src.title, url=src.url) for src in findings.sources]
    deps.web_pages.extend(page for page in pages if page not in deps.web_pages)
    # The summary is logged too: it is what the researcher actually reads, and
    # without it a disappointing answer can't be pinned on the scout or on the
    # researcher without re-running the search (v9.16.0).
    log.info(
        "search_web need=%r pages=%d summary=%r urls=%r paper_leads=%r",
        need,
        len(findings.sources),
        findings.summary,
        [source.url for source in findings.sources],
        findings.paper_leads,
    )
    deps.emit(events.WebSearchTrace(ok=True, need=need, found=len(findings.sources), pages=pages))
    leads = _paper_leads(findings.paper_leads, can_search=deps.searches_left > 0)
    if not findings.sources:
        return f"Web scout found nothing usable. Scout's note: {findings.summary}{leads}"
    listed = "\n".join(f"- [{src.title}]({src.url}) — {src.note}" for src in findings.sources)
    result = (
        f"Web scout on \"{need}\":\n{findings.summary}\n\nPages (cite these as "
        f"markdown links):\n{listed}{leads}"
    )
    # Only when there is a search left to spend it on: an instruction the model
    # cannot follow is worse than none — it burns a step to be refused, and
    # teaches the model its next instruction may be fiction too.
    return result + _WEB_HANDOFF if deps.searches_left > 0 else result


def show_figure(ctx: RunContext[ResearcherDeps], index: int, figure: int) -> str:
    """Place one of a paper's own figures (image + caption — from ar5iv, or
    mined from its open-access PDF, where tables and algorithm boxes count
    too) into your answer. Only for a paper you've read in full — the full
    read lists its figures. The result gives you a <<FIG n>> marker: put it
    on its own line in your prose exactly where the figure belongs.

    Args:
        ctx: The run context carrying the researcher's deps (framework-injected).
        index: The [n] index of the paper the figure comes from.
        figure: The figure's number as listed in the full read (1-based).

    Returns:
        The ``<<FIG n>>`` marker to place in your prose, or a
        budget/validity message.
    """
    deps = ctx.deps
    node = _node_at(deps, index)
    if node is None or figure < 1:
        deps.emit(events.FigureTrace(ok=False, index=index, title=None, figure=figure))
        return f"Invalid show_figure call (index={index}, figure={figure})."
    if not _spend_step(deps):
        deps.emit(events.FigureTrace(ok=False, index=index, title=node.title, figure=figure))
        return STEPS_EXHAUSTED
    if deps.figures_left <= 0:
        deps.emit(events.FigureTrace(ok=False, index=index, title=node.title, figure=figure))
        return "Figure budget spent — answer with the figures already shown."

    shown_key = (node.id, figure)
    if shown_key in deps.figures_shown:
        deps.emit(events.FigureTrace(ok=True, index=index, title=node.title, figure=figure))
        return (
            f'Figure {figure} of "{node.title}" is already shown — its marker is '
            f"<<FIG {deps.figures_shown[shown_key]}>>."
        )

    # Same list (and numbering) the full read printed — ar5iv render or
    # mined OA-PDF floats, with browser-ready image URLs either way.
    figs = _node_figures(node, deps.provider)
    if not figs:
        deps.emit(events.FigureTrace(ok=False, index=index, title=node.title, figure=figure))
        return f'"{node.title}" has no extractable figures to show.'
    if figure > len(figs):
        deps.emit(events.FigureTrace(ok=False, index=index, title=node.title, figure=figure))
        return f'"{node.title}" has only {len(figs)} figure(s); {figure} doesn\'t exist.'

    slot = len(deps.figures_shown) + 1
    deps.figures_shown[shown_key] = slot
    deps.figures_left -= 1
    chosen = figs[figure - 1]
    # The float's own designation ("Figure 3", "Table 2") heads the card and
    # the chip; the caption travels without it so it isn't shown twice.
    label, caption_text = captions.split_label(chosen.get("caption") or "")
    deps.emit(
        events.FigureTrace(ok=True, index=index, title=node.title, figure=figure, label=label)
    )
    deps.emit(
        events.Figure(
            image=_cited_link(chosen),
            caption=caption_text,
            title=node.title,
            index=index,
            figure=figure,
            slot=slot,
            label=label,
            link=f"https://arxiv.org/abs/{node.arxiv_id}" if node.arxiv_id else node.url,
            paper=node.id,
            provider=deps.provider,
        )
    )
    return (
        f'Attached Figure {figure} of "{node.title}" to your answer. Place the '
        f"marker <<FIG {slot}>> on its own line in your prose at exactly the "
        f"point where this figure belongs."
    )


def show_source_figure(
    ctx: RunContext[ResearcherDeps], source: int, page: int, figure: int = 1
) -> str:
    """Place a figure/table from one of the student's OWN uploaded sources
    into your answer — the library twin of show_figure. Use it when a
    passage you're citing (search_sources tags each with its marker)
    refers to a figure the student would benefit from seeing. The result
    gives you a <<FIG n>> marker: put it on its own line in your prose
    exactly where the figure belongs.

    Args:
        ctx: The run context carrying the researcher's deps (framework-injected).
        source: Which source, as its number in "Your library" — the ``3`` of
            ``[S3]``.
        page: The 1-based page the figure is on (usually the cited
            passage's page).
        figure: Which figure on that page, 1-based, when it has several.

    Returns:
        The ``<<FIG n>>`` marker to place in your prose, or a
        budget/validity message (a page with no figures lists the source's
        pages that do have them).
    """
    deps = ctx.deps
    if not _spend_step(deps):
        deps.emit(events.FigureTrace(ok=False, index=None, title=None, figure=figure))
        return STEPS_EXHAUSTED
    source_id = deps.source_id(source)
    if source_id is None:
        deps.emit(events.FigureTrace(ok=False, index=None, title=None, figure=figure))
        return f"No source [S{source}] in your library — check the numbered list."
    # Everything past the step charge — resolution, dedupe, slot, events —
    # lives in agents/library_figures.py.
    return library_figures.attach_source_figure(deps, source_id, page, figure)


def _pinned_figure(link: str) -> str | None:
    """A shown figure's pinned link, pinning it first when it isn't (v10.11.0).

    A PDF float or a library figure is pinned when shown; an ar5iv figure
    keeps the proxy's link, so its image is fetched (held to the proxy's
    allowlist) and pinned here.

    Args:
        link: The figure's image link, as its card shows it.

    Returns:
        ``/api/figures/<digest>``, or None when it can't be had.
    """
    found = pinned.referenced([link])
    if link.startswith(pinned.URL_PREFIX) and len(found) == 1:
        path = pinned.path_of(next(iter(found)))
        if path is not None and path.is_file():
            return link
    images = reader_figures.figure_pngs([link])
    return pinned.pin(images[0]) if images else None


def make_interactive(
    ctx: RunContext[ResearcherDeps], concept: str, brief: str, figure: int = 0, picture: int = 1
) -> str:
    """Have the visualizer rebuild a figure as an interactive visual the
    reader can play with, drawn under your answer. Call it ONLY when the
    reader asks for that ("make it interactive", "can I play with figure
    3?"), never on your own. The figure is either one sent with their
    question (a box they drew or a figure they chose, pictured: figure=0,
    the default; picture=n for the nth when several came) or one you
    showed in this answer with show_figure or show_source_figure (figure=n,
    its <<FIG n>>). Read the figure first. The visualizer judges whether it
    has anything to explore and, when it hasn't (a photograph, a table that
    is only read), says why on the visual with what it would draw instead,
    a button away; so call this whenever asked, and don't decline it
    yourself. Then say in a sentence or two
    what the visual will let them explore; don't describe the visual's
    controls, which it explains itself, and place no marker for it.

    Args:
        ctx: The run context carrying the researcher's deps (framework-injected).
        concept: The idea it shows, in a few words ("Q-learning's update",
            "how momentum smooths descent").
        brief: For the visualizer: what the figure shows (its axes,
            curves, panels, the claim it supports) and what the reader
            should be able to vary or step through to understand it.
        figure: 0 for a picture sent with the question; n for the figure
            you showed as <<FIG n>>.
        picture: Which picture sent with the question, 1-based, when
            several were (a box over several figures).

    Returns:
        That the visual is on its way, or why it can't be.
    """
    deps = ctx.deps
    if not _spend_step(deps):
        return STEPS_EXHAUSTED
    if deps.visuals_left <= 0:
        return "No more interactive visuals in this answer: answer with the one already asked for."
    shown: events.Figure | None = None
    label: str | None = None
    title: str | None = None
    if figure > 0:
        shown = deps.figure_slots.get(figure)
        if shown is None:
            return f"There is no <<FIG {figure}>> in this answer: show the figure first."
        link = _pinned_figure(shown.image)
        label, title = shown.label, shown.title
    elif 1 <= picture <= len(deps.pictured):
        link = pinned.pin(deps.pictured[picture - 1])
        label, title = deps.picture_credits.get(picture, (None, None))
    else:
        return "No picture came with the question: show the figure with show_figure first."
    if link is None:
        return "That figure's image can't be read, so it can't be rebuilt."
    deps.visuals_left -= 1
    deps.emit(
        events.Visual(
            id=uuid.uuid4().hex,
            concept=" ".join(concept.split())[:120] or "This figure",
            brief=brief.strip()[:4000],
            figure=link,
            label=label,
            title=title,
        )
    )
    return (
        "The visualizer is drawing it under your answer (about a minute), or will say "
        "there why it can't and what it would draw instead. Say in a sentence or two "
        "what it will let them explore, and stop."
    )


#: The most of one lesson ``read_lesson`` returns: a lesson runs to a few
#: thousand characters, so this only stops a pathological one.
LESSON_CHARS = 20000


def read_lesson(ctx: RunContext[ResearcherDeps], concept: int) -> str:
    """Read the whole lesson the course has written on one of its items.
    Start here when a question is about a concept whose lesson is written:
    reuse what it teaches, and add your own knowledge or a search only where
    it falls short.

    Args:
        ctx: The run context carrying the researcher's deps (framework-injected).
        concept: The item's number in the course outline, the ``3`` of ``[C3]``.

    Returns:
        The lesson, or a message saying it isn't written yet or the number is
        wrong.
    """
    deps = ctx.deps
    item = next((entry for entry in deps.course if entry.number == concept), None)
    if item is None:
        deps.emit(events.LessonTrace(ok=False, concept=None, title=None))
        return f"No [C{concept}] in the course — check the numbered outline."
    if not item.lesson:
        deps.emit(events.LessonTrace(ok=False, concept=item.id, title=item.title))
        return (
            f"The lesson on {item.title} [C{concept}] isn't written yet. Answer from "
            "the outline and your own knowledge."
        )
    # Reading one twice is free: the text is already in front of the model.
    if item.id not in deps.lessons_read:
        if not _spend_step(deps):
            deps.emit(events.LessonTrace(ok=False, concept=item.id, title=item.title))
            return STEPS_EXHAUSTED
        deps.lessons_read.append(item.id)
    deps.emit(events.LessonTrace(ok=True, concept=item.id, title=item.title))
    return f"THE LESSON ON {item.title} [C{concept}]:\n\n{item.lesson[:LESSON_CHARS]}"


def _passage_sources(hits: list[dict], sources: Sequence[dict]) -> list[events.FoundSource]:
    """Group a search's passages by the source they came from, for its chip.

    Args:
        hits: The passages retrieval returned (``source_id``, ``source_title``,
            optional ``page``, ``text``).
        sources: The turn's numbered library, which ``[Sn]`` indexes into.

    Returns:
        One entry per source, in the order its first passage ranked.
    """
    numbers = {source["id"]: number for number, source in enumerate(sources, start=1)}
    grouped: dict[str, events.FoundSource] = {}
    for hit in hits:
        key = hit.get("source_id") or hit["source_title"]
        entry = grouped.get(key)
        if entry is None:
            entry = events.FoundSource(
                source=numbers.get(hit.get("source_id", "")), title=hit["source_title"]
            )
            grouped[key] = entry
        entry.passages += 1
        page = hit.get("page")
        if page and page not in entry.pages:
            entry.pages.append(page)
        entry.hits.append(events.FoundPassage(page=page or None, text=hit.get("text", "")))
    for entry in grouped.values():
        entry.pages.sort()
        # Reading order, as the pages are listed; a stable sort keeps the
        # better-ranked first of two passages on one page.
        entry.hits.sort(key=lambda passage: passage.page or 0)
    return list(grouped.values())


def search_sources(ctx: RunContext[ResearcherDeps], query: str, source: int | None = None) -> str:
    """Semantic search over the student's OWN uploaded sources (books, PDFs,
    web pages) — not the citation graph. Returns the most relevant passages
    with source title and page; attribute them inline in your prose.

    Args:
        ctx: The run context carrying the researcher's deps (framework-injected).
        query: What to look for — a concept or question, not an id.
        source: Restrict to one source, as its number in "Your library" —
            the ``3`` of ``[S3]`` (optional; omit to search everything).

    Returns:
        The most relevant passages, each tagged with the ``[Sn, p.N]`` marker
        to cite it by, or a budget/validity message.
    """
    deps = ctx.deps
    query = query.strip()
    if not query:
        deps.emit(events.SourceSearchTrace(ok=False, query=query))
        return "Invalid search_sources call (empty query)."
    if not _spend_step(deps):
        deps.emit(events.SourceSearchTrace(ok=False, query=query))
        return STEPS_EXHAUSTED
    if deps.source_searches_left <= 0:
        deps.emit(events.SourceSearchTrace(ok=False, query=query))
        return "Source-search budget exhausted — answer with what you've found."
    deps.source_searches_left -= 1

    # A user-pinned scope wins over the model's own pick, so the search can't
    # stray outside the chosen sources.
    if deps.scope is not None:
        source_ids: list[str] | None = deps.scope
    elif source is not None:
        pinned = deps.source_id(source)
        if pinned is None:
            deps.emit(events.SourceSearchTrace(ok=False, query=query))
            return f"No source [S{source}] in your library — check the numbered list."
        source_ids = [pinned]
    else:
        source_ids = None
    try:
        hits = retrieval.search(query, source_ids=source_ids)
    except Exception as exc:
        log.exception("search_sources failed")
        deps.emit(events.SourceSearchTrace(ok=False, query=query))
        return f"Couldn't search your sources: {exc}"

    # Counted the moment retrieval returns, hits or not: the guard downstream
    # asks whether the library was *consulted*, which an empty result answers
    # just as well as a full one.
    deps.source_searches_run += 1
    deps.source_hits += len(hits)

    deps.emit(
        events.SourceSearchTrace(
            ok=True, query=query, found=len(hits), sources=_passage_sources(hits, deps.sources)
        )
    )
    if not hits:
        return f'No passages in your library matched "{query}".'
    return f'Passages from your library for "{query}":\n\n' + prompts.format_passages(
        hits, deps.sources
    )


def remember_known(ctx: RunContext[ResearcherDeps], title: str) -> str:
    """Record something the reader just told you they already know.

    Part of Memory (2026-12-30, renamed from "What You Know" 2026-12-31): a
    shared list of what the reader knows, read on every answer (never
    cited, never grounding — it only shapes how you explain) and shown on
    its own page.

    Call this ONLY when they say so themselves, in their own words ("I know
    linear algebra well", "I already took a course on this"). Never call it
    because of how advanced a question sounds, how they phrase something, or
    a guess at what they must already know — a wrong inference would make a
    later answer skip past something they actually needed.

    Args:
        ctx: The run context carrying the researcher deps (framework-injected,
            unused here — the write goes straight to storage).
        title: What they said they know, in a few words ("linear algebra",
            not the whole sentence they said it in).

    Returns:
        A short confirmation to work into the reply, or a refusal when
        "title" is blank.
    """
    del ctx
    cleaned = title.strip()[:200]
    if not cleaned:
        return "No title given; nothing recorded."
    item = known_store.add_chat(cleaned)
    return f"Recorded in Memory: {item['title']!r}."
