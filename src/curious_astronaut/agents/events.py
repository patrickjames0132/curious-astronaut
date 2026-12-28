"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The typed event stream every agent workflow emits.

A workflow (a lecture, a Q&A turn, a library chat) doesn't return one value —
it *streams*: narration arrives beat by beat, an agent's tool steps surface as
they happen, discovered papers merge into the live graph mid-answer. This
module defines that stream's vocabulary as Pydantic models, replacing the old
teacher's ad-hoc ``("kind", data)`` tuples, so every payload shape is declared,
validated, and greppable in one place.

Two discriminated unions tie it together:

* ``Trace`` — the "watch the agent work" events, discriminated by ``action``
  (one variant per thing an agent can do: read, expand, search, ...).
* ``Event`` — everything a workflow may yield, discriminated by ``type``.
  The routes layer (Phase 5) serializes each event as an SSE frame named by
  its ``type``; the frontend switches on the same tag.

``Discovery`` reuses the graph's own ``Node``/``Edge`` models (via
``DiscoveredNode``) so a paper an agent finds mid-answer has exactly the same
shape as one ``build_graph`` produced — the frontend merges them into one
canvas and can't tell the difference.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from typing import Annotated, Literal, TypeAlias

from pydantic import BaseModel, ConfigDict, Field

from ..services.graph import Edge, Node, Provider


class BeatFigure(BaseModel):
    """A real paper figure attached to a lecture beat: a same-origin proxied
    image URL, the paper's own caption, and the figure's number in the
    lecture's figure list. ``title`` names the source paper when the lecture
    drew from several (history/evolution); None when every figure is the
    seed's own (intuition).
    """

    model_config = ConfigDict(extra="forbid")

    image: str
    caption: str
    number: int
    title: str | None = None
    label: str | None = None
    """The float's own designation off its caption ("Figure 3") — split off
    as an answer's figure's is (v9.68.0); None when the caption has none, and
    on lectures saved before."""
    link: str | None = None
    """The paper's arXiv page (v9.68.0), where the card's label and credit
    lead when the app can't open the paper itself."""
    paper: str | None = None
    """The paper's node id (v9.68.0): the frontend opens its Reader at the
    figure, in a thread of its own when the exploration has none for it."""


class Beat(BaseModel):
    """One lecture beat: a signpost heading, one tight narration paragraph,
    the nodes to light up on the graph while it's spoken, and optionally one
    of the seed paper's own figures to show inline (intuition mode).
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["beat"] = "beat"
    heading: str
    text: str
    node_ids: list[str]
    # Map from an inline ``[n]`` marker in ``text`` to the node id it points at,
    # resolved against the same numbered list the lecturer saw. Lets the
    # frontend make each ``[n]`` clickable. Resolved here (not frontend-side)
    # because a lecture's numbered list is the mode-filtered ``_story_nodes``,
    # which the frontend never sees.
    graph_refs: dict[str, str] = Field(default_factory=dict)
    figure: BeatFigure | None = None
    # A guided read's beat (v8.50.0, the Reader's lecture) is about a passage
    # of the paper, not papers on a graph: the paper's exact words, and the
    # labels it covers ("(1)", "Figure 2"), which the Reader lights in either
    # of its views. Empty on a graph lecture's beat.
    quote: str | None = None
    labels: list[str] = Field(default_factory=list)


class Token(BaseModel):
    """A chunk of streamed answer prose, emitted as the model produces it."""

    model_config = ConfigDict(extra="forbid")

    type: Literal["token"] = "token"
    text: str


class DiscoveredNode(Node):
    """A paper an agent found mid-workflow, ready to merge into the live graph.

    Exactly a graph ``Node`` plus two annotations: ``discovered`` marks it as
    agent-found (the frontend styles these differently), and ``idx`` is the
    number the model knows it by — set when a researcher tool added it to the
    numbered list. (``None`` is tolerated for saved sessions from the era
    when lecture backfills discovered un-numbered papers.)
    """

    idx: int | None = None
    discovered: Literal[True] = True


class Discovery(BaseModel):
    """Papers (and the edges linking them) to merge into the live graph.

    Emitted by the researcher's ``expand_node`` — and only when the growth
    genuinely **attaches** to a paper already on the canvas (v7.3.0; see
    ``researcher/tools.py``'s ``_canvas_growth``). Only the researcher ever
    grows the graph; lectures narrate it as-is.

    ``find_papers`` no longer emits one at all. Its hits used to arrive as
    edgeless nodes floating beside the graph — a topic search links to no
    specific paper — which was the only way to surface them back when a chat
    citation couldn't hand a paper back. It can now, so a found paper stays in
    the numbered list until the reader promotes it by clicking.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["discovery"] = "discovery"
    nodes: list[DiscoveredNode]
    edges: list[Edge]


class Figure(BaseModel):
    """A real figure the researcher attached to its answer — a paper's
    (``show_figure``) or one from the user's own uploaded library
    (``show_source_figure``).

    The frontend interleaves the image at the ``<<FIG slot>>`` marker the
    model placed in its prose (falling back to the end of the answer if the
    marker never appears). ``index``/``figure`` echo which paper and which of
    its figures this is — ``index`` is None for a library figure, which
    belongs to no numbered paper (``title`` then names the source); ``image``
    is the URL to fetch the image from.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["figure"] = "figure"
    image: str
    caption: str
    title: str | None
    index: int | None
    figure: int
    slot: int
    label: str | None = None
    """The float's own designation parsed off its caption ("Figure 12.4",
    "Table 2") — what the card heading and trace chips display, with
    ``caption`` holding the remaining text. None when the caption carries no
    designation (the frontend then numbers attachments by slot); absent on
    pre-v5.28 saved sessions."""
    link: str | None = None
    """Where the card's credit leads, as a lesson image's does (v8.24.0):
    the paper's page for a paper's figure, the source's PDF at the figure's
    page for a library one (which the frontend opens in the library's own
    viewer). None on saved sessions from before it."""
    paper: str | None = None
    """The paper's node id, for a paper's figure (v9.41.0): the frontend
    opens the paper's Reader at the figure — in a thread of its own, in the
    same exploration, when it has none for it (v9.68.0). None for a library
    figure and on saved sessions from before it."""
    provider: str | None = None
    """The data provider ``paper`` is an id of (v9.68.0), so the paper opens
    under it even after the reader switched providers. None for a library
    figure and on saved sessions from before it."""


class Cited(BaseModel):
    """The final citation event: the node ids the answer draws on, for the
    frontend to highlight. Emitted exactly once, after the prose.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["cited"] = "cited"
    node_ids: list[str]
    #: The Knowledge Graph's concepts the answer draws on (v9.71.0): the
    #: lessons it read, then the items it named, as course node ids, for the
    #: course to light. Empty off the course.
    concepts: list[str] = []


class SourceRef(BaseModel):
    """One numbered library source an answer may cite, resolved to its real id.

    The model only ever writes an index (``[S3, p.243]``); this is what that
    index means. ``title`` rides along so the frontend can render the marker
    as the human-readable *"(Deep Learning, p.243)"* without a second fetch.
    ``pdf`` says whether the source has a stored PDF, so the frontend can make
    the marker a link that opens it at the cited page. A URL source has none,
    so ``url`` carries the web page it was added from for the link to open
    instead; a pre-v5.28 upload has neither and stays plain text.
    """

    model_config = ConfigDict(extra="forbid")

    source_id: str
    title: str
    pdf: bool = False
    url: str | None = None


class SourceRefs(BaseModel):
    """The library index for one answer: ``[Sn]`` marker index → source.

    Emitted **before** the prose, unlike ``Cited``: the map is page-free (the
    page is in the marker itself), so it can be sent as soon as retrieval
    settles, and every marker resolves the instant it streams in.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["source_refs"] = "source_refs"
    refs: dict[str, SourceRef]


class PaperRef(BaseModel):
    """One numbered paper an answer cites, resolved to something readable.

    The frontend normally resolves ``[n]`` itself — it holds the same
    numbered grounding list the model was shown. That breaks in graph-free
    mode, where every paper arrives mid-answer from ``find_papers`` and
    there is no canvas to merge it into: the marker would render as dead
    text with no way to learn what paper ``[1]`` even was. ``title``/``url``
    make the citation readable and reachable without a graph.
    """

    model_config = ConfigDict(extra="forbid")

    node_id: str
    title: str
    #: The paper's landing page (Semantic Scholar / arXiv / publisher), for a
    #: citation that can't point at a graph node. May be empty.
    url: str
    #: Which backend minted ``node_id``. A paper id means nothing outside the
    #: provider that issued it — an S2 paperId handed to OpenAlex resolves to
    #: nothing — so the reference carries its own, and the click that maps it
    #: builds under this backend rather than whatever the dropdown says now.
    provider: Provider


class PaperRefs(BaseModel):
    """The papers an answer's ``[n]`` markers point at, keyed by index.

    Emitted after the prose (unlike ``SourceRefs``, which precedes it): the
    map covers only the markers the finished answer actually used, and the
    numbered list is still growing while the agent works.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["paper_refs"] = "paper_refs"
    refs: dict[str, PaperRef]


class FoundPaper(BaseModel):
    """One paper a step turned up, or an answer cited, named for a list.

    The trace chips and the grounding line used to carry only counts ("6
    new", "grounded in 4 papers"), which left the reader taking the number on
    trust. Each now carries the items behind it, so the count folds open to
    show them (v9.33.0). ``node_id`` is what a click acts on: a spotlight on
    the graph, or a new thread seeded on the paper when there is none.
    """

    model_config = ConfigDict(extra="forbid")

    node_id: str
    #: The ``[n]`` the model knows it by, when it is on the numbered list.
    idx: int | None = None
    title: str
    year: int | None = None
    #: The paper's landing page, for a click with nowhere else to go. May be empty.
    url: str = ""


class FoundPassage(BaseModel):
    """One passage a source search returned, for its chip to list and light.

    The text is the chunk retrieval returned, word for word: the library's
    viewer finds it in the PDF by those words (``/pdf-find``) and lights it
    there, as it lights an answer's quotes (v9.61.0).
    """

    model_config = ConfigDict(extra="forbid")

    #: The 1-based page it sits on; None for a source with no pages (a web page).
    page: int | None = None
    text: str


class FoundSource(BaseModel):
    """One library source a step searched into, or an answer cited.

    Passages are grouped by source rather than listed one by one: five
    passages from the same book are one source read at five pages, and the
    list should say that rather than repeat the title five times. Since
    v9.61.0 the passages themselves come along too (``hits``), listed under
    the title, each opening the viewer with it lit (Patrick).
    """

    model_config = ConfigDict(extra="forbid")

    #: The ``[Sn]`` index into the turn's numbered library, which the
    #: frontend resolves through the turn's ``SourceRefs`` to open it. None
    #: when the source isn't on that list (the passage is then unciteable).
    source: int | None = None
    title: str
    #: How many of the step's passages came from it (0 on a cited source).
    passages: int = 0
    #: The pages those passages sit on, ascending and distinct.
    pages: list[int] = []
    #: The passages themselves, in page order (best-ranked first within a
    #: page): empty on a cited source, and on turns saved before v9.61.0.
    hits: list[FoundPassage] = []


class FoundPage(BaseModel):
    """One web page the web scout came back with."""

    model_config = ConfigDict(extra="forbid")

    title: str
    url: str


def found_paper(node: Node, idx: int | None) -> FoundPaper:
    """Name a numbered paper for a trace's or the grounding line's list.

    Args:
        node: The paper.
        idx: Its ``[n]`` on the numbered list, when it has one.

    Returns:
        The paper, as the lists carry it.
    """
    return FoundPaper(node_id=node.id, idx=idx, title=node.title, year=node.year, url=node.url)


class FoundLesson(BaseModel):
    """One of the Knowledge Graph's lessons an answer read whole (v9.71.0),
    for the grounding line to name and open.
    """

    model_config = ConfigDict(extra="forbid")

    #: The course node's id, which opens its lesson.
    id: str
    title: str


class Provenance(BaseModel):
    """Where an answer's knowledge actually came from — observed, not claimed.

    Every field is a fact the server watched happen: whether the library was
    consulted, what it returned, and what the finished prose ended up citing.
    None of it is the model's self-report, which is the point — a model has no
    reliable access to which of its sentences came from a retrieved passage
    and which from its own weights, so asking it would produce a confident
    label with nothing behind it.

    Deliberately raw counts rather than a single verdict: the "grounded vs
    recall" line is presentation, and the frontend renders it (see
    ``teacher/transcript``). Emitted once, after the prose, alongside
    ``Cited``.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["provenance"] = "provenance"
    #: How the model classified the turn. The one *self-reported* field here,
    #: and it is carried precisely so the claim can be checked against the
    #: counts beside it: a ``conversational`` turn that produced a full answer
    #: is the model excusing itself from the library, which is exactly the
    #: loophole the guard can't close from the inside.
    kind: Literal["conversational", "answered"]
    #: Whether a library was available to search at all. False means the
    #: student has uploaded nothing (or scoped everything out) — "no sources
    #: cited" then says nothing about the answer.
    had_library: bool
    #: How many times the agent reached retrieval. 0 with ``had_library`` true
    #: is only reachable on a conversational turn — the output guard bounces
    #: any substantive answer that never looked.
    searches: int
    #: Total passages retrieval handed back across those searches.
    passages: int
    #: How many times the agent searched for papers (Semantic Scholar /
    #: OpenAlex). Separate from ``searches`` because the two say different
    #: things: one is "did it consult the student's own material", the other
    #: "did it go to the literature". Without it, an answer that searched the
    #: web of papers and cited none of them was indistinguishable from one
    #: written purely from the model's own knowledge.
    paper_searches: int
    #: How many times the agent sent the web scout looking, and how many
    #: pages came back with a usable URL across those runs. The web is the
    #: third grounded source, so it gets its own pair rather than being
    #: folded into the paper counts: "searched the literature" and "searched
    #: the web" answer different questions about an answer's footing.
    web_searches: int = 0
    web_pages: int = 0
    #: The Knowledge Graph's lessons the agent read whole (v9.71.0): by
    #: ``read_lesson``, or handed over because the student selected their
    #: concepts. They ground the answer as a library's passages do.
    lessons: list[FoundLesson] = []
    #: Distinct library sources the finished prose actually cites (``[Sn]``
    #: markers), and graph papers it cites (``[n]``). Zero on both means
    #: nothing grounded the answer but the model's own knowledge.
    cited_sources: int
    cited_papers: int
    #: What those counts are counting (v9.33.0), so the grounding line folds
    #: open to name them: the cited papers and library sources, and every page
    #: the web scout came back with (web pages are counted, not cited — see
    #: ``web_pages``). The counts stay alongside, because saved turns from
    #: before carry nothing else and the line still renders from them.
    papers: list[FoundPaper] = []
    sources: list[FoundSource] = []
    pages: list[FoundPage] = []


class CellRun(BaseModel):
    """Nova ran a notebook cell in Skylab (stage 5's spike): one step of it.

    The kernel's own cell events (``services/skylab/kernels``: ``count``,
    ``output``, ``clear``, ``done``, ``gone``), passed through as they happen,
    plus a ``start`` before the first, so the open notebook shows the run the
    way it shows one of the reader's own: the ``*`` while it runs, and the
    outputs filling in under the cell.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["cell_run"] = "cell_run"
    #: The cell, 1-based, as the notebook was numbered for the model.
    cell: int
    #: Its nbformat id, which the notebook finds it by (the number only when
    #: it's empty: a notebook that sent no ids).
    cell_id: str = ""
    event: dict


class CellEdit(BaseModel):
    """Nova changed the open notebook (Skylab stage 5): a cell written or added.

    The notebook applies it at once, as an edit Undo can take back. ``cell``
    is the cell's number after the edit; an ``insert`` goes after ``cell - 1``.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["cell_edit"] = "cell_edit"
    operation: Literal["write", "insert"]
    cell: int
    #: The cell written or added, by its nbformat id (a new cell's is made
    #: by the server, and the notebook gives the cell that id).
    cell_id: str = ""
    #: An insert's place: the id of the cell it follows, "" for first; None
    #: for a write.
    after_id: str | None = None
    cell_type: Literal["code", "markdown"]
    source: str


class SkylabOffer(BaseModel):
    """Nova offers to take a request to implement something into Skylab
    (the hand-off, 2026-12-27): a "Continue in Skylab" button under the
    answer, which opens the notebook and asks ``task`` there.

    The researcher's ``offer_skylab`` tool emits it, at most once an answer.
    Where the notebook's folder is (the paper's, the exploration's) is the
    frontend's to work out when the button is clicked, from where the
    question was asked, as the paper's Skylab card does.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["skylab_offer"] = "skylab_offer"
    notebook: str
    """The notebook: one already in the folder, by its path below it, or a
    new one's name, ending ``.ipynb``."""
    task: str
    """What to do there, written as the reader's request to Nova in Skylab."""
    existing: bool = False
    """Whether ``notebook`` is one already in the folder."""


class Done(BaseModel):
    """The workflow finished cleanly. Always the last event on success."""

    model_config = ConfigDict(extra="forbid")

    type: Literal["done"] = "done"


class Error(BaseModel):
    """The workflow failed. Always the last event on failure — the frontend
    shows ``message`` in the panel instead of hanging on a dead stream.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["error"] = "error"
    message: str


# --- Trace variants: one per thing an agent can be watched doing -------------


class ReadTrace(BaseModel):
    """The researcher read (or failed to read) a numbered paper."""

    model_config = ConfigDict(extra="forbid")

    type: Literal["trace"] = "trace"
    action: Literal["read"] = "read"
    ok: bool
    index: int | None
    title: str | None
    detail: Literal["summary", "full"]
    paper: str | None = None
    """The paper's node id, on a read that worked (v9.41.0): the chip's
    "full text" / "summary" opens the paper as its ``[n]`` would."""
    url: str | None = None
    """The paper's page, for a turn asked with no graph to spotlight it on."""


class ExpandTrace(BaseModel):
    """The researcher pulled one hop of neighbors for a numbered paper.

    ``relation`` is ``str | None`` (not a Literal): a failed call may carry
    whatever invalid relation the model asked for, reported as-is.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["trace"] = "trace"
    action: Literal["expand"] = "expand"
    ok: bool
    index: int | None
    title: str | None
    relation: str | None
    found: int | None = None
    #: The new papers behind ``found`` (v9.33.0), for the chip to fold open.
    papers: list[FoundPaper] = []


class SearchTrace(BaseModel):
    """The researcher sent the paper scout out over a provider's corpus.

    ``reason`` distinguishes *why* a failed search never turned anything up —
    "the budget ran out" and "the provider errored" read very differently
    to someone debugging a stuck answer. ``None`` on success, and also on
    saved sessions from before this field existed (the frontend falls back to
    a generic "Tried" for those).
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["trace"] = "trace"
    action: Literal["search"] = "search"
    ok: bool
    query: str
    #: Which corpus the scout searched, so the chip can say "Searched OpenAlex"
    #: rather than a bare "Searched". Recorded on the event and not looked up
    #: from the dropdown at render time: a saved turn replayed after the
    #: reader switched providers must still name the one it actually ran
    #: against. ``None`` on sessions saved before the field existed — the
    #: chip drops the name then.
    provider: Provider | None = None
    found: int | None = None
    year_from: int | None = None
    year_to: int | None = None
    reason: Literal["empty_query", "steps_exhausted", "budget_exhausted", "error"] | None = None
    #: The new papers behind ``found`` (v9.33.0), for the chip to fold open.
    papers: list[FoundPaper] = []
    #: Emitted *before* the work starts, so the reader sees the search begin
    #: rather than a silent gap. A scouting run is several provider calls
    #: deep and nothing else reaches the stream while it runs. The frontend
    #: replaces a pending chip with its finished twin — see
    #: ``store/transcript.ts``.
    pending: bool = False


class SourceSearchTrace(BaseModel):
    """The researcher searched the user's own uploaded library."""

    model_config = ConfigDict(extra="forbid")

    type: Literal["trace"] = "trace"
    action: Literal["search_sources"] = "search_sources"
    ok: bool
    query: str
    found: int | None = None
    #: The sources those passages came from (v9.33.0), for the chip to fold open.
    sources: list[FoundSource] = []


class WebSearchTrace(BaseModel):
    """The researcher sent the web scout looking.

    ``need`` is what the researcher *asked for*, in its own words, not a
    search string — the scout writes the queries itself, and there may have
    been several. Showing the need keeps the chip honest about which agent
    decided what: the reader sees the question that was delegated.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["trace"] = "trace"
    action: Literal["search_web"] = "search_web"
    ok: bool
    need: str
    #: How many pages came back carrying a usable URL.
    found: int | None = None
    #: Those pages (v9.33.0), for the chip to fold open.
    pages: list[FoundPage] = []
    #: Emitted before the run starts — see ``SearchTrace.pending``. It matters
    #: most here: a web scout is the longest-running thing in the app.
    pending: bool = False


class RunTrace(BaseModel):
    """Nova ran (or is running) a cell of the open notebook (Skylab stage 5).

    Emitted ``pending`` as the cell starts and replaced by the finished one,
    like a scout's search. ``file`` and ``cell`` say where, so the chip can
    open that notebook at that cell from the chat, later sessions included.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["trace"] = "trace"
    action: Literal["run"] = "run"
    #: False when the cell couldn't run at all (no such cell, a Markdown
    #: cell, the kernel gone); a cell that ran and raised is ``ok`` and
    #: ``failed``.
    ok: bool
    #: The notebook's workspace-relative path.
    file: str
    #: The cell, 1-based, as the notebook was numbered for the model.
    cell: int
    #: Its nbformat id: the chip opens the notebook at it, wherever it has
    #: moved since ("" on chats saved before, which go by the number).
    cell_id: str = ""
    #: It ran and raised (or was stopped at its time limit).
    failed: bool = False
    pending: bool = False


class EditTrace(BaseModel):
    """Nova wrote or added a cell of the open notebook (Skylab stage 5).

    The chat shows it as a step whose blue words open the notebook at that
    cell, as a run's do; the code itself lives only in the notebook.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["trace"] = "trace"
    action: Literal["edit"] = "edit"
    ok: bool
    #: The notebook's workspace-relative path.
    file: str
    #: The cell's number after the edit.
    cell: int
    #: Its nbformat id, as a run chip's.
    cell_id: str = ""
    operation: Literal["write", "insert"]


class FigureTrace(BaseModel):
    """An agent attached (or failed to attach) a figure — a paper's
    (``show_figure``) or an uploaded source's (``show_source_figure``).
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["trace"] = "trace"
    action: Literal["figure"] = "figure"
    ok: bool
    index: int | None
    title: str | None
    figure: int | None
    label: str | None = None
    """The attached float's own designation ("Figure 12.4") for the chip
    text; None on failures and label-less captions (the chip then falls
    back to the per-paper/per-page number in ``figure``)."""


class LessonTrace(BaseModel):
    """Nova read (or tried to read) one of the course's lessons (v9.71.0).

    ``concept`` is the course node's id, so the chip's "lesson" opens that
    lesson in the Knowledge Graph; None when the model named no such item.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["trace"] = "trace"
    action: Literal["lesson"] = "lesson"
    ok: bool
    concept: str | None
    title: str | None


class Visual(BaseModel):
    """An interactive visual Nova asked the visualizer for (v10.11.0), rebuilt
    from a figure: one it showed, or one the reader boxed.

    The researcher's ``make_interactive`` tool emits it; the frontend draws
    the visual in the answer, under the prose, as a visual job
    (``visuals/jobs.ts``) that sends ``figure`` and ``brief`` to the
    visualizer, which reads the figure and writes the module.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["visual"] = "visual"
    id: str
    """The visual's own id, for its job and for keeping it on the turn."""
    concept: str
    """The idea it shows, in a few words: its heading until it is drawn."""
    brief: str
    """What Nova says the figure shows and the visual should let the reader explore."""
    figure: str
    """The figure it rebuilds, pinned: ``/api/figures/<digest>``."""
    label: str | None = None
    """The figure's designation ("Figure 3"), for the credit, when known."""
    title: str | None = None
    """The paper or source the figure is from, for the credit, when known."""


Trace: TypeAlias = Annotated[
    ReadTrace
    | ExpandTrace
    | SearchTrace
    | SourceSearchTrace
    | WebSearchTrace
    | RunTrace
    | EditTrace
    | FigureTrace
    | LessonTrace,
    Field(discriminator="action"),
]
"""Any "watch the agent work" event, discriminated by ``action``."""

Event: TypeAlias = Annotated[
    Beat
    | Token
    | Discovery
    | Figure
    | Visual
    | Cited
    | SourceRefs
    | PaperRefs
    | Provenance
    | CellRun
    | CellEdit
    | SkylabOffer
    | Done
    | Error
    | Trace,
    Field(discriminator="type"),
]
"""Anything a workflow may yield, discriminated by ``type`` (traces nest their
own ``action`` discriminator underneath)."""
