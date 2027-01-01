"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The researcher: agentic Q&A over the graph — read, expand, search, then answer.

The flagship workflow. The model gets tools (``tools.py``) and a run-state
deps object; it investigates until it has enough, then produces a structured
``Answer`` whose ``text`` streams as it's generated and whose ``cited`` field
replaces the old ``<<CITED>>`` sentinel outright (no hold-back streaming, no
``discard`` events — narration text parts before a tool call are simply
never emitted).

The event bridge is the one piece with real machinery: PydanticAI's
``run_stream_events`` is async-only, so ``answer`` drives it one event at a
time on a private event loop, draining the deps event queue (traces,
discoveries, figures pushed by tools) between run events and decoding the
final answer's streamed tool-call args into ``Token`` deltas via partial
JSON parsing.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import time
from typing import Iterator, Literal

from pydantic import BaseModel, ConfigDict
from pydantic_ai import Agent, BinaryContent, Tool, UsageLimits
from pydantic_ai.exceptions import ModelRetry
from pydantic_ai.messages import (
    PartEndEvent,
    ToolCallPart,
)
from pydantic_ai.run import AgentRunResultEvent
from pydantic_ai.tools import RunContext, ToolDefinition

from ....config import config
from ....services.graph import Node, Provider
from ....services.sources import store
from ... import events, factory, prompts, streams
from ..tutor.config import VISUALIZER_ID
from .config import AGENT_ID, BUDGETS, SKILLS, SYSTEM_PROMPT
from .handoff import offer_skylab, skylab_notebooks
from .running import edits_for, insert_cell, run_cell, write_cell
from .tools import (
    CourseItem,
    NotebookCell,
    ResearcherDeps,
    RunBudget,
    SkylabHome,
    expand_node,
    find_papers,
    make_interactive,
    read_lesson,
    read_paper,
    remember_known,
    search_sources,
    search_web,
    show_figure,
    show_source_figure,
)

log = logging.getLogger(__name__)


class Answer(BaseModel):
    """The researcher's structured final result: the prose and its citations.

    ``cited`` holds numbered-list indices (the model never sees node ids) —
    mapped to ids and merged with the papers it actually read on the way out.

    ``kind`` exists for **enforcement, not provenance**. It says whether this
    turn was a substantive answer or just conversation ("hi", "thanks", "what
    can you do?"), which is what ``_must_have_looked`` needs to decide whether
    skipping the library was legitimate. It deliberately does *not* say where
    the answer's knowledge came from: real teaching answers are mixed (the
    book supplies the objective, recall supplies the background it assumes),
    so a turn-level provenance label would misreport the common case in both
    directions. Provenance is derived instead — see ``_provenance``.
    """

    model_config = ConfigDict(extra="forbid")

    kind: Literal["conversational", "answered"]
    text: str
    cited: list[int]
    #: The course items the answer is about, by their ``[Cn]`` numbers
    #: (v9.71.0): the Knowledge Graph lights them. Empty off the course.
    concepts: list[int] = []


async def _unless_quick(
    ctx: RunContext[ResearcherDeps], tool_def: ToolDefinition
) -> ToolDefinition | None:
    """Offer a tool on every run but a quick response, which has none."""
    return None if ctx.deps.quick else tool_def


async def _if_sources(
    ctx: RunContext[ResearcherDeps], tool_def: ToolDefinition
) -> ToolDefinition | None:
    """Offer search_sources only when the user actually has a library."""
    return tool_def if ctx.deps.has_sources and not ctx.deps.quick else None


async def _if_web(
    ctx: RunContext[ResearcherDeps], tool_def: ToolDefinition
) -> ToolDefinition | None:
    """Offer search_web only when the web scout has a budget to spend."""
    return tool_def if ctx.deps.web_enabled and not ctx.deps.quick else None


async def _if_paper_search(
    ctx: RunContext[ResearcherDeps], tool_def: ToolDefinition
) -> ToolDefinition | None:
    """Offer find_papers only where the chat searches papers (not over a graph)."""
    return tool_def if ctx.deps.paper_search and not ctx.deps.quick else None


# The explicit annotation is load-bearing: with the prepare= kwarg in play,
# mypy can't jointly infer the Tool's ParamSpec without a declared target.
_search_sources_tool: Tool[ResearcherDeps] = Tool(
    search_sources, prepare=_if_sources, sequential=True
)
# Library figures ride the same gate: no library, no tool.
_show_source_figure_tool: Tool[ResearcherDeps] = Tool(
    show_source_figure, prepare=_if_sources, sequential=True
)
# The web rides its own: a zero budget is how an operator turns the web off,
# and it must remove the tool rather than leave one that always refuses.
_search_web_tool: Tool[ResearcherDeps] = Tool(search_web, prepare=_if_web, sequential=True)
# Paper search rides its own: the Citation Graph assistant runs without it.
_find_papers_tool: Tool[ResearcherDeps] = Tool(
    find_papers, prepare=_if_paper_search, sequential=True
)
# Running a notebook's cells rides its own (Skylab stage 5): offered only
# when the request carried the open notebook's kernel, which it does only in
# a run mode that lets Nova run.
async def _if_kernel(
    ctx: RunContext[ResearcherDeps], tool_def: ToolDefinition
) -> ToolDefinition | None:
    """Offer run_cell only beside a notebook whose kernel Nova may use."""
    return tool_def if ctx.deps.kernel is not None and not ctx.deps.quick else None


_run_cell_tool: Tool[ResearcherDeps] = Tool(run_cell, prepare=_if_kernel, sequential=True)


# The Skylab hand-off rides its own (2026-12-27): only outside Skylab, with
# a Jupyter server set (``handoff``'s docstring).
async def _if_skylab_home(
    ctx: RunContext[ResearcherDeps], tool_def: ToolDefinition
) -> ToolDefinition | None:
    """Offer the hand-off's tools only where a question can continue in Skylab."""
    return tool_def if ctx.deps.skylab_home is not None and not ctx.deps.quick else None


_skylab_notebooks_tool: Tool[ResearcherDeps] = Tool(
    skylab_notebooks, prepare=_if_skylab_home, sequential=True
)
_offer_skylab_tool: Tool[ResearcherDeps] = Tool(offer_skylab, prepare=_if_skylab_home, sequential=True)


# Reading a lesson rides its own (v9.71.0): only beside a course.
async def _if_course(
    ctx: RunContext[ResearcherDeps], tool_def: ToolDefinition
) -> ToolDefinition | None:
    """Offer read_lesson only when the question comes with a course."""
    return tool_def if ctx.deps.course and not ctx.deps.quick else None


_read_lesson_tool: Tool[ResearcherDeps] = Tool(read_lesson, prepare=_if_course, sequential=True)


async def _if_known_enabled(
    ctx: RunContext[ResearcherDeps], tool_def: ToolDefinition
) -> ToolDefinition | None:
    """Offer remember_known only while Memory is on (2026-12-30)."""
    return tool_def if config.known.enabled and not ctx.deps.quick else None


# Offered on every view, like the model itself — not gated to the course,
# since the point is that a statement made anywhere reaches every other view
# too.
_remember_known_tool: Tool[ResearcherDeps] = Tool(
    remember_known, prepare=_if_known_enabled, sequential=True
)
# Editing the notebook rides the same gate (v9.36.0): Autonomous only.
_write_cell_tool: Tool[ResearcherDeps] = Tool(write_cell, prepare=_if_kernel, sequential=True)
_insert_cell_tool: Tool[ResearcherDeps] = Tool(insert_cell, prepare=_if_kernel, sequential=True)
# The numbered-paper three ride the numbered list (2026-12-22): with no paper
# numbered they can only fail, and a library source's Reader, course or
# Skylab folder numbers none, so Nova called read_paper(1) there and the
# answer showed "Tried paper #1" (Patrick). Checked before every step, so a
# paper find_papers numbers mid-answer brings them back. Quick has none.
async def _if_papers(
    ctx: RunContext[ResearcherDeps], tool_def: ToolDefinition
) -> ToolDefinition | None:
    """Offer the tools that take a paper's [n] only while some paper is numbered."""
    return tool_def if ctx.deps.nodes and not ctx.deps.quick else None


_read_paper_tool: Tool[ResearcherDeps] = Tool(read_paper, prepare=_if_papers, sequential=True)
_expand_node_tool: Tool[ResearcherDeps] = Tool(expand_node, prepare=_if_papers, sequential=True)
_show_figure_tool: Tool[ResearcherDeps] = Tool(show_figure, prepare=_if_papers, sequential=True)


#: How many interactive visuals one answer may ask the visualizer for
#: (v10.11.0): each is a minute of the costliest model, and a reader asks
#: for one figure at a time.
VISUALS = 2


async def _if_visualizer(
    ctx: RunContext[ResearcherDeps], tool_def: ToolDefinition
) -> ToolDefinition | None:
    """Offer ``make_interactive`` only when the visualizer can draw (v10.11.0).

    Args:
        ctx: The run context.
        tool_def: The tool's definition.

    Returns:
        The definition, or None (hidden) on a quick answer or when the
        visualizer has no model set up.
    """
    if ctx.deps.quick or ctx.deps.visuals_left <= 0 or not factory.agent_ready(VISUALIZER_ID):
        return None
    return tool_def


_make_interactive_tool: Tool[ResearcherDeps] = Tool(
    make_interactive, prepare=_if_visualizer, sequential=True
)

# sequential=True everywhere: PydanticAI runs a turn's tool calls
# concurrently by default, but these tools mutate shared deps state —
# budgets, and above all the numbered list, whose indices must be assigned
# in call order.
#: What each source is called when the guard names it in a retry. Phrased as
#: the instruction to follow, not the rule that was broken — this is a retry
#: prompt, and the next attempt has to know what to *do*.
_SOURCE_INSTRUCTIONS = {
    "library": (
        "call search_sources — the student's own uploaded sources may cover this, "
        "and an answer that ignores the textbook they uploaded is a worse answer"
    ),
    "papers": (
        "call find_papers — there is no graph open, so the literature has not been "
        "consulted at all unless you go looking"
    ),
    "web": (
        "call search_web — the web carries announcements, releases and documentation "
        "that no paper indexes, and it is the only source that can be current"
    ),
}


def _unconsulted(deps: ResearcherDeps) -> list[str]:
    """Which sources this run has neither consulted nor been handed — **and
    can still reach**.

    A source counts as consulted when the agent actually reached it, **or**
    when its material is already in front of the model — which is the whole
    distinction that keeps this from becoming a mandatory sweep. The graph's
    numbered papers came from the provider, so a question about them has
    already consulted the paper source; the library is only ever *listed* in
    the prompt, so having one is not the same as having read it.

    **Reachability is the other half, and it is not optional** (v7.1.0). A
    source whose tool would now refuse must not be demanded: the guard's
    retry says "call search_web", the tool answers "step budget exhausted",
    the model writes another answer, the guard bounces it again — and the run
    dies on the ``UsageLimits`` backstop with the reader getting *nothing*.
    That is strictly worse than the ungrounded answer the guard was protecting
    them from, and the provenance line reports the missing source honestly
    either way. So a spent step budget, or a spent per-tool budget, ends the
    obligation. The guard exists to stop the model *choosing* to skip a
    source, never to punish it for a budget it doesn't control.

    Args:
        deps: The run's deps, carrying the observed counters and what's left
            of every budget.

    Returns:
        The unconsulted-but-still-reachable source names, in the order they'll
        be named. Empty once the step budget is gone, whatever was skipped.
    """
    if deps.steps_left <= 0 or deps.quick or not deps.demand_sources:
        # Every tool refuses now, or (a quick response) none was offered:
        # there is nothing left to demand.
        return []
    missing = []
    if deps.has_sources and deps.source_searches_run == 0 and deps.source_searches_left > 0:
        missing.append("library")
    # No numbered papers at all means graph-free: nothing was handed over.
    if not deps.nodes and deps.paper_searches_run == 0 and deps.searches_left > 0:
        missing.append("papers")
    if deps.web_enabled and deps.web_searches_run == 0 and deps.web_searches_left > 0:
        missing.append("web")
    return missing


# No model at construction: it is passed per run by `factory.model_for`, so a
# blank config can't stop the app booting and a settings edit needs no restart.
agent: Agent[ResearcherDeps, Answer] = Agent(
    deps_type=ResearcherDeps,
    output_type=Answer,
    instructions=[SYSTEM_PROMPT, *(prompts.skill(name) for name in SKILLS), prompts.reader_skills, prompts.today],
    tools=[
        _read_paper_tool,
        _expand_node_tool,
        _find_papers_tool,
        _search_web_tool,
        _show_figure_tool,
        _search_sources_tool,
        _show_source_figure_tool,
        _make_interactive_tool,
        _read_lesson_tool,
        _remember_known_tool,
        _run_cell_tool,
        _write_cell_tool,
        _insert_cell_tool,
        _skylab_notebooks_tool,
        _offer_skylab_tool,
    ],
)


@agent.output_validator
def _must_have_looked(ctx: RunContext[ResearcherDeps], output: Answer) -> Answer:
    """Reject a substantive answer that never consulted an available source.

    This is what replaces the librarian's grounding-by-construction. When
    retrieval ran *before* the model, the model could not answer without the
    passages in front of it; as a tool it can simply not call it and answer
    from memory, and the student will reasonably believe the answer came from
    their book. Prompting alone is known to be insufficient here — the agent
    already skips ``show_figure`` when asked outright — so the guard is
    structural: an ``answered`` turn that skipped a source is bounced back for
    another attempt.

    **Coverage, not routing.** Since v7.0.0 this spans every source rather
    than only the library, which is deliberately the answer to "how do we make
    sure it asks all of them?" — an output guard, not a router that decides
    for the model which sources a question needs. The model still chooses the
    order, the phrasing and what to do with the results; it just cannot
    quietly skip one.

    Four deliberate limits. It asks whether a source was **consulted**, not
    whether it *helped*: a search returning nothing satisfies it, or an empty
    library would make every answer unreachable. It counts a source already in
    front of the model as consulted (see ``_unconsulted``), so a question
    about the open graph doesn't have to re-search the literature it came
    from. It demands only what the model can **still reach** — a spent budget
    ends the obligation, because a guard that insists on a refused tool
    deadlocks the run into the usage backstop and the reader gets no answer at
    all (also ``_unconsulted``; v7.1.0). And it only ever fires on
    ``answered`` — a mandatory sweep on every turn is exactly the v6.7.0 bug
    where saying "hi" searched the student's books, and it would now do it
    three times over.

    Args:
        ctx: The run context carrying the researcher's deps.
        output: The model's structured answer.

    Returns:
        The answer unchanged, when the guard is satisfied.

    Raises:
        ModelRetry: When a substantive answer skipped an available source.
    """
    if output.kind != "answered":
        return output
    missing = _unconsulted(ctx.deps)
    if not missing:
        return output
    instructions = "; ".join(_SOURCE_INSTRUCTIONS[name] for name in missing)
    raise ModelRetry(
        f"You answered without consulting every source available to you "
        f"({', '.join(missing)}). Before answering: {instructions}. Then answer, "
        "drawing on what comes back where it speaks to the question and saying "
        "plainly where it doesn't. (If this turn was only conversational, set "
        "kind to 'conversational' instead.)"
    )


def _pending_trace(call: ToolCallPart, provider: Provider) -> events.Event | None:
    """The "starting now" trace for a tool that will take a visible while.

    Both scout tools run a whole sub-agent — several provider calls deep for
    papers, a provider-side web search for the web — and **nothing reaches the
    stream while a tool executes**: ``answer`` drains the deps queue between
    *run* events, and a tool call produces none until it returns. So a scouting
    run showed the reader an empty panel for however long it took, which reads
    as a hang rather than as work.

    It rides ``PartEndEvent`` — the moment the model finishes writing the
    tool call, which is genuinely before the tool runs. ``FunctionToolCallEvent``
    is the obvious candidate and is **wrong**: it is delivered *after*
    execution, so the pending chip arrived behind the result it was meant to
    precede (caught by the ordering assertion in this module's tests). The
    finished trace replaces this one frontend-side (see
    ``store/transcript.ts``), so the reader sees one chip that fills in rather
    than two.

    Args:
        call: The tool call the model just made.
        provider: The corpus a paper search will run against, so the chip can
            name it from the moment it appears rather than only once the
            finished trace fills it in.

    Returns:
        The pending trace, or None for tools that return promptly enough not
        to need one.
    """
    need = call.args_as_dict().get("need") if isinstance(call.args, (str, dict)) else None
    if not isinstance(need, str) or not need.strip():
        return None
    if call.tool_name == "find_papers":
        return events.SearchTrace(ok=True, query=need, provider=provider, pending=True)
    if call.tool_name == "search_web":
        return events.WebSearchTrace(ok=True, need=need, pending=True)
    return None


def _doomed(args_buffer: str, deps: ResearcherDeps) -> bool:
    """Whether the in-flight answer is one ``_must_have_looked`` will bounce.

    The guard can only run once the output tool call is complete — by which
    point, without this, the whole rejected answer would already have streamed
    to the student, only to be replaced by the retry. So the same condition is
    evaluated *while* the args stream and prose is withheld until the attempt
    is known-good. Streaming therefore implies acceptance: the two predicates
    are identical, and no tool runs between them to change the answer.

    Reading ``kind`` out of partial JSON is safe on one character, because the
    two values disagree at the first: ``a``nswered vs ``c``onversational. An
    empty read means it hasn't arrived — hold, don't guess. (If a model ever
    emits ``text`` before ``kind``, this degrades to buffering the answer and
    flushing it whole, which is slower but never wrong.)

    Args:
        args_buffer: The answer's JSON so far (``streams.OutputReader``).
        deps: The run's deps, for the observed source counters.

    Returns:
        True while this attempt would be rejected, so its prose must be held.
    """
    # Shares `_unconsulted` with the guard rather than restating it: these two
    # predicates must agree exactly, and the way that stops being true is
    # someone extending one of two copies.
    if not _unconsulted(deps):
        return False  # nothing to violate — every source is accounted for
    return not streams.partial_text(args_buffer, "kind").startswith("c")


def _library_context(library: list[dict]) -> str:
    """The "Your library" listing so the model knows what it can search, can
    scope search_sources by number, and can cite passages by ``[Sn, p.N]``.

    Args:
        library: The user's sources, in display order.

    Returns:
        The numbered listing, headed by what the numbers are for.
    """
    return (
        "Your library (search with search_sources; attach a cited page's "
        "figure with show_source_figure; cite a passage by its [Sn, p.N] "
        "marker):\n" + prompts.source_lines(library)
    )


READING_QUOTES = (
    "When your answer rests on particular words of the paper, quote them "
    "exactly, wrapped in \u27e6 and \u27e7, like \u27e6the exact words\u27e7, so "
    "the student can see them lit in the paper. Copy the words character for "
    "character from the paper text above: a phrase or one sentence, under 30 "
    "words, prose only (never an equation, a symbol on its own, or a "
    "caption), not paraphrased and not joined across a gap. Quote where it "
    "helps them find the place, usually one to three times an answer, and "
    "not at all when nothing in the paper is at issue. Nothing else goes "
    "between \u27e6 and \u27e7."
)
"""The Reader assistant's quoting rule (v8.45.0): its quotes are what the
Reader lights in the paper (stage 6, an answer lighting up its passage). The
markers are rare enough in prose never to collide, and the frontend renders
them as clickable quotes (``remarkQuote``)."""


#: How Nova changes a notebook in Accept edits (v9.21.0): proposals,
#: as fenced blocks labelled with where they go, which Skylab shows as diffs
#: to accept or reject. It can't run anything.
_SKYLAB_PROPOSING = (
    "Every change you write is a proposal: it waits in the notebook, "
    "shown as a diff, until the student accepts or rejects it. When you "
    "write or change a cell, give it whole and ready to run in its own "
    "fenced block, and label the fence with where it goes: ```python "
    "cell=3 replaces cell 3, ```python new after=7 is a new code cell "
    "after cell 7, and ```python new alone is a new code cell at the end "
    "of the notebook; ```markdown new, ```markdown new after=7 and "
    "```markdown cell=2 do the same for Markdown cells. Put each new "
    "cell where it belongs in the notebook's flow: a step that builds on "
    "the last cell (training, evaluating, rendering a trained agent) "
    "goes at the end, not after the cell in focus. New cells after the "
    "same cell, or at the end, go in the order you give them. Say the "
    "same in a word before each block. "
    "Only change what needs changing, and keep the student's names and "
    "style.\n\n"
    "The notebook should explain itself, not just run: when you add "
    "code, put a ```markdown new cell before each code cell saying in "
    "plain words what it does and why, which part of the paper it "
    "implements (its section, and the equation in LaTeX, $...$ or "
    "$$...$$, in the paper's notation), and how the code's names map "
    "to the paper's symbols; after a cell whose result matters, a short "
    "Markdown cell on what to look for in its output. Comment the code "
    "where a line isn't obvious. Code and its explanations are exempt "
    "from keeping answers short: when asked to implement something, "
    "write all of it, split into several cells of a few dozen lines "
    "each, every one complete. Never stop partway, leave a placeholder "
    "or write '...' for code to fill in; if the whole is too long for "
    "one answer, finish the cells for its first part and say what the "
    "next ones will do. Keep your chat prose around the blocks brief, "
    "since the explanations live in the notebook. "
    "You cannot run code here: say what you expect a cell to print, and what "
    "to check if it doesn't.\n\n"
)

#: How Nova changes a notebook in Autonomous (v9.36.0, Skylab stage 5): with
#: tools, each change made in the notebook at once (Undo takes it back), and
#: run_cell to check it. No fenced blocks: the chat shows each edit as a
#: step, and the code lives only in the notebook (Patrick: chips, no code).
_SKYLAB_RUNNING = (
    "You change the notebook yourself, with tools, and each change is made "
    "in the student's notebook at once (they can undo it): write_cell "
    "replaces a cell's whole source, and insert_cell adds a cell after "
    "another (after=0 adds it first, as in an empty notebook; markdown=true "
    "for an explanation). Cells are numbered as "
    "above, and an insert moves every later cell down one, so use the "
    "numbers the tools give back. Give each cell whole and ready to run. Put "
    "each new cell where it belongs in the notebook's flow: a step that "
    "builds on the last cell goes at the end, not after the cell in focus. "
    "Only change what needs changing, and keep the student's names and "
    "style. Don't put code in your answer as fenced blocks: the code lives "
    "in the notebook, and the chat shows each edit and run as a step.\n\n"
    "Then make it work: run_cell runs a code cell in the notebook's own "
    "kernel, as it stands now (your edits included), and the student watches "
    "each run while you read what it printed. Run the cells a step needs, in "
    "order. When a cell fails, read the traceback, fix the cell with "
    "write_cell, and run it again. The student gives each answer a budget "
    "(cell runs, tries at any one cell, minutes): when a tool says one has "
    "run out, stop and say what is wrong instead of working around it. A "
    "setup cell that installs packages or builds something may be slow: run "
    "it only if a later cell needs what it makes and it hasn't run in this "
    "kernel.\n\n"
    "The notebook should explain itself, not just run: when you add code, "
    "insert a Markdown cell before each code cell saying in plain words what "
    "it does and why, which part of the paper it implements (its section, "
    "and the equation in LaTeX, $...$ or $$...$$, in the paper's notation), "
    "and how the code's names map to the paper's symbols; after a cell whose "
    "result matters, a short Markdown cell on what to look for in its output. "
    "Comment the code where a line isn't obvious. When asked to implement "
    "something, write all of it, split into several cells of a few dozen "
    "lines each, every one complete; never leave a placeholder or '...'. "
    "Keep your chat answer brief: say what you did, what ran, and what it "
    "showed.\n\n"
)


#: The course's paper as Nova's one numbered paper (v9.80.0): read it,
#: show its figures, cite it [1]; nothing else is numbered.
#: The Skylab hand-off (2026-12-27), told only where its tools are offered.
#: Without the "don't write it here", the first answers wrote the whole
#: implementation into the chat and then offered to do it again.
SKYLAB_HANDOFF = (
    "SKYLAB: the student keeps Python notebooks in Skylab, where you can write "
    "and run code beside the paper. When they ask you to implement, code up, "
    "reproduce or try out something (a method, an algorithm, an experiment, a "
    "figure), that work belongs in a notebook: call skylab_notebooks to see "
    "the notebooks already in this paper's folder, then offer_skylab with the "
    "task and the notebook, an existing one only when it is clearly for this, "
    "else a short new name. Then answer briefly: what you'll build and how it "
    "follows the paper, without writing the implementation here. A question "
    "about how something works, or a short snippet to illustrate an idea, is "
    "answered here as usual, with no offer."
)

_COURSE_PAPER = (
    "The course's paper is the one numbered paper:\n{lines}\n"
    "Read it with read_paper (index 1) when the question is about the paper "
    "itself: what it does, its method, its results. A full read lists its "
    "figures, and show_figure(index=1, figure=n) places one in your answer: "
    "when a figure, table or algorithm of the paper shows what you're "
    "explaining, show it rather than describe it. Cite it [1]. There is no "
    "citation graph and no find_papers here, so no other paper is numbered: "
    "search their library and the web for the rest, and ignore any "
    "instruction above to search the literature or to follow a web find "
    "with a paper search. "
)


def _prompt(
    seed: Node | None,
    nodes: list[Node],
    library: list[dict],
    question: str,
    course: str = "",
    paper_search: bool = True,
    quick: bool = False,
    reading: str = "",
    across: bool = False,
    workspace: str = "",
    running: bool = False,
    handoff: bool = False,
) -> str:
    """Assemble the question turn: grounding context + the question.

    Args:
        seed: The seed paper (heads the grounding context), or None when no
            graph is open — the graph-free chat that replaced the librarian.
        nodes: The visible graph nodes, as the numbered grounding list. Empty
            in graph-free mode; ``find_papers`` can still fill it.
        library: The user's source library (listed so the model can scope
            search_sources); empty when there is none.
        question: The user's question.
        course: The Knowledge Graph's course, laid out for the prompt
            (v8.25.0), when the question comes from the course's assistant;
            '' otherwise. Only read graph-free: a course has no citation graph.
        paper_search: Whether find_papers is offered. Over a graph or a
            course it isn't (v8.28.0), and the context says so, since the
            system prompt describes the tool for every chat.
        quick: A quick response: no tools this turn, and the prompt ends by
            saying so, since the system prompt describes them all.
        reading: The paper open in the Reader, laid out for the prompt
            (v8.38.0), when the Reader's assistant is asking; '' otherwise.
            Graph-free, like ``course``.
        across: The question is about several papers at once (v9.0.0, a
            bridge question): ``nodes`` are those papers as peers, not a
            seed and its graph, and the prompt says so.
        workspace: Skylab's note or notebook (v9.21.0) as prompt text, with the
            paper its folder belongs to; '' otherwise. Graph-free, like
            ``reading``.
        running: Nova may run the notebook's cells (``run_cell``, Skylab
            stage 5), so the prompt says how instead of that it can't.
        handoff: The Skylab hand-off's tools are offered (2026-12-27), so
            the prompt says when to use them.

    Returns:
        The full user prompt.

    Note:
        A ``lectures`` argument used to fold every lecture the student had been
        shown into this prompt as extra context, because a lecture lived
        outside the conversation and the agent had no other way to see one.
        Since v7.21.0 a lecture is a chat turn, so it arrives through
        ``history`` like any other turn and nothing special is assembled here.
    """
    if across:
        # A bridge question (v9.0.0, the OnePager's "One assistant", stage
        # 4c): several of the exploration's papers, numbered as peers. No
        # graph is built for them; the researcher reads them, and follows
        # their citations when the comparison needs what they build on.
        context = (
            "The student is asking about several papers at once: comparing "
            "them, connecting them, or tracing an idea across them. They are "
            "numbered below. Read each one the question touches before "
            "answering, cite each as [n], and say where they agree, where "
            "they differ, and what one builds on in another. Expand a paper's "
            "citations only when the comparison needs work they build on.\n\n"
            f"The papers (numbered):\n{prompts.node_lines(nodes)}\n\n"
            "This chat has no find_papers: ignore any instruction above to "
            "search the literature or to follow a web find with a paper "
            "search."
        )
    elif seed is not None:
        context = (
            f"SEED paper: {seed.title}\n\n"
            f"Papers on the graph (numbered):\n{prompts.node_lines(nodes)}"
        )
        if not paper_search:
            context += (
                "\n\nThis chat has no find_papers: the graph is the student's map "
                "of the literature, and you work from it — read its papers, and "
                "expand a paper's citations when the visible ones fall short. "
                "Ignore any instruction above to search the literature or to "
                "follow a web find with a paper search. When the question needs "
                "papers the graph doesn't reach, say so plainly; the student can "
                "name a paper with @, or search from one of their chats (Chats "
                "in the sidebar)."
            )
    elif workspace:
        # Skylab's assistant (v9.21.0): the researcher, graph-free, beside the
        # reader's own note or notebook, and the paper its folder belongs to
        # when it belongs to one. The paper is the source: the first browser
        # test showed Nova searching the web for the paper it already held.
        # A change is a whole cell in one block whose fence names where it
        # goes (`python cell=3`, `python new`, `markdown new`): proposed in
        # the notebook as a diff to accept or reject (the frontend's
        # `skylab/proposals`). The notebook explains itself in Markdown cells
        # (Patrick: the code came bare). Code is exempt from the teaching
        # voice's "keep it tight": under it, asked to implement SAC, the model
        # wrote one cell and stopped mid-way on a `tau_placeholder = None`.
        context = (
            "The student is working in Skylab, where they keep notes and "
            "Python notebooks beside the papers they study, and is asking you, "
            "Skylab's assistant. Their note or notebook is below as it stands "
            "on screen (a notebook cell by cell, numbered, with its outputs "
            "trimmed and the cell in focus marked), followed by the paper it "
            "belongs to when it belongs to one. Help them understand and build "
            "the idea: explain the paper in terms of their code, find why a "
            "cell fails from its traceback, and implement steps of the paper. "
            "When there is a paper, it is your source and you have already "
            "read it: work from it first, name its sections, equations and "
            "notation, follow its algorithm as written, and say where the code "
            "departs from it. Name a place in it as the paper numbers it, "
            "'Section 4.2', 'Eq. (5)', 'Figure 3', 'Table 1', 'Algorithm 1': "
            "each becomes a link to that place in the paper's Reader by "
            "itself, so write them as plain words, never as links to the "
            "paper online. Don't search the web or the library for the "
            "paper, its equations or an implementation of it; search only for "
            "what neither the paper nor the notebook holds and you don't "
            "already know, such as a library's current API, which is rarely "
            "needed. There is no citation graph and no find_papers, so there "
            "are no numbered papers and no [n] citations; ignore any "
            "instruction above to search the literature.\n\n"
            + (_SKYLAB_RUNNING if running else _SKYLAB_PROPOSING)
            + "Beside a note, when you write text for it, give that text, as a "
            "proposal too, in a fenced block labelled with where it goes: "
            "```markdown append adds "
            "it to the end of the note, and ```markdown note replaces the whole "
            "note (give the whole note then, keeping what still stands). Use "
            "four backticks for that fence when the text holds a code block "
            "of its own. Say the same in a word before the block.\n\n"
            + workspace
        )
    elif reading:
        # The Reader's assistant (v8.38.0): the researcher, graph-free, with
        # the paper being read where a graph would stand. Its tools reach the
        # library and the web, never the literature (paper_search is off).
        context = (
            "The student is reading a research paper in the Reader and is "
            "asking you, the Reader's assistant. The paper is below: its "
            "outline, the section they are in, and as much of the rest as "
            "fits. Answer as their reading companion, in the paper's own "
            "terms: point to its sections, equations, figures and tables by "
            "number, use its notation, and say where in the paper an idea is "
            "developed. A question about a passage (explain it, simplify it, "
            "what a symbol means, why a step follows) is answered from the "
            "paper and your own knowledge; search the student's library or "
            "the web only when the question reaches past the paper, such as "
            "background it assumes. There is no citation graph and no "
            "find_papers here, so there are no numbered papers and no [n] "
            "citations; ignore any instruction above to search the literature "
            "or to follow a web find with a paper search. When the question "
            "needs other papers, say so plainly; the student can open them "
            "from the paper's Citation Graph.\n\n"
            + READING_QUOTES
            + "\n\n"
            + reading
        )
    elif course:
        # The Knowledge Graph's assistant (v8.25.0): the researcher, graph-free,
        # with the course standing where a graph would. Its tools still reach
        # the library, the literature and the web; the course is what the
        # student is looking at, so a question about it is answered from it.
        context = (
            "The student is taking a short course on the ideas a research "
            "paper rests on, drawn as a graph of concepts, and is asking you, "
            "the course's assistant. The course is below, its items numbered "
            "[C1], [C2], …: what each concept needs and why, what they have "
            "checked off as known, and which have a lesson written (the one "
            "they have open is shown whole). Answer as their tutor, in the "
            "course's terms: name its concepts and lessons, say where an idea "
            "sits in it, and tie the answer back to the paper. **Reuse the "
            "lessons before writing your own explanation**: when a question "
            "is about a concept whose lesson is written and not shown, read "
            "it with read_lesson(concept=N) first, build on what it teaches "
            "rather than repeating it, and add your own knowledge or a search "
            "only where the lesson falls short. A question about the course "
            "itself (explain a passage, how two concepts relate, what to "
            "study next) is answered from the course, its lessons and your "
            "own knowledge; search when the question reaches beyond it. List "
            "the course items your answer is about in `concepts`, by their "
            "numbers (3 for [C3]): the student's graph lights them. Don't "
            "write the [Cn] numbers in your prose; name the concepts. "
            + (
                _COURSE_PAPER.format(lines=prompts.node_lines(nodes))
                if nodes
                else "There is no citation graph, so there are no numbered papers yet; "
                "find_papers can find some and they'll be numbered as they "
                "arrive, and can be cited [n] as usual."
                if paper_search
                else "There is no citation graph and no find_papers here, so "
                "there are no numbered papers and no [n] citations: search "
                "their library and the web, and ignore any instruction above "
                "to search the literature or to follow a web find with a "
                "paper search. When the question needs papers, say so "
                "plainly; the student can search from one of their chats (Chats "
                "in the sidebar)."
            )
            + "\n\n"
            + course
        )
    else:
        # Graph-free: no seed, no numbered papers yet. find_papers still
        # works and numbers what it finds, so the list starts empty rather
        # than being absent — this is the researcher with an empty graph.
        # An earlier version told the model to prefer its own knowledge here
        # and search only as a last resort. That was an attempt to make the
        # graph-free chat behave like a general assistant, and it was both
        # unenforceable (a soft prompt rule against an always-available tool)
        # and off-mission: Curious Astronaut grounds answers in papers and the student's
        # own material. Reaching for the literature with no graph open is the
        # right instinct, not one to suppress.
        context = (
            "No citation graph is open — the student is asking outside any "
            "paper neighborhood. There are no numbered papers yet; "
            "find_papers can find some and they'll be numbered as they "
            "arrive, and can be cited [n] as usual."
        )
    if library:
        context += "\n\n" + _library_context(library)
    if handoff and not quick:
        context += "\n\n" + SKYLAB_HANDOFF
    if quick:
        context += (
            "\n\nQUICK RESPONSE: the student asked for your answer now, without "
            "the search, so you have no tools this turn. Ignore every instruction "
            "above to search, read or expand. Answer from what is in front of you "
            "(any numbered papers, the course, the conversation) and your own "
            "knowledge; cite [n] only for papers listed above, and no [Sn], since "
            "nothing was retrieved. Don't offer to look anything up."
        )
    return f"{context}\n\nQuestion: {question}"


def _concepts(deps: ResearcherDeps, named: list[int]) -> list[str]:
    """The course items an answer draws on, for the graph to light (v9.71.0).

    Args:
        deps: The run's deps: the numbered course and the lessons read.
        named: The ``[Cn]`` numbers the answer listed; a number the course
            doesn't have is dropped.

    Returns:
        Course node ids: the lessons read first, then the items named.
    """
    by_number = {item.number: item.id for item in deps.course}
    lit = list(deps.lessons_read)
    for number in named:
        node_id = by_number.get(number)
        if node_id and node_id not in lit:
            lit.append(node_id)
    return lit


def answer(
    question: str,
    seed: Node | None = None,
    nodes: list[Node] | None = None,
    history: list[dict] | None = None,
    sibling_context: str = "",
    known: str = "",
    source_ids: list[str] | None = None,
    provider: Provider = "s2",
    course: str = "",
    course_items: list[CourseItem] | None = None,
    reading: str = "",
    year_from: int | None = None,
    year_to: int | None = None,
    fields: list[str] | None = None,
    paper_search: bool = True,
    quick: bool = False,
    model: str | None = None,
    images: list[bytes] | None = None,
    picture_credits: dict[int, tuple[str | None, str | None]] | None = None,
    across: bool = False,
    workspace: str = "",
    kernel: str | None = None,
    notebook: list[NotebookCell] | None = None,
    notebook_path: str = "",
    run_budget: RunBudget | None = None,
    skylab_home: SkylabHome | None = None,
) -> Iterator[events.Event]:
    """Answer a question agentically: read / expand / search via tool use.

    Args:
        question: The user's question.
        seed: The seed paper (heads the grounding context), or None for the
            graph-free chat — asking straight over the library, with no
            neighborhood open. Both halves of the same agent since v6.7.0;
            the librarian that used to own this path is gone.
        nodes: The visible graph nodes — the initial numbered list; grows as
            the agent expands and searches. None/empty in graph-free mode.
        history: Prior turns as ``[{role, content}, ...]``; malformed turns
            are skipped.
        sibling_context: Labelled background from other threads; not active grounding.
        known: Memory (2026-12-30, renamed from "What You Know" 2026-12-31):
            the reader's shared knowledge base, laid out for the prompt
            (``assistant/context.known_context``);
            shapes how the answer explains, never what it treats as true, and
            is sent on every view, unlike ``course``/``reading``/``workspace``.
        source_ids: User-selected library scope. ``None`` = no scope (the
            whole library); a present list pins context and every source
            search to exactly those; an empty list disables source search.
        provider: The graph's academic-data provider (``s2`` / ``openalex``) —
            expand_node, find_papers, and lazy detail hydration follow it, so
            the agent stays in the same backend (and id space) as the graph.
        course: The Knowledge Graph's course as prompt text (v8.25.0), when
            the course's assistant is asking; '' otherwise. Graph-free only.
        course_items: That course's items, numbered as its text numbers
            them (v9.71.0), for ``read_lesson`` and the answer's
            ``concepts``; None off the course.
        reading: The paper open in the Reader as prompt text (v8.38.0), when
            the Reader's assistant is asking; '' otherwise. Graph-free only.
        year_from: Earliest publication year the reader has restricted paper
            *discovery* to, or None. Forwarded to every scout ``find_papers``
            sends out and binding there — the model cannot widen it. Citation
            hops are deliberately unaffected; see ``ResearcherDeps``.
        year_to: Latest publication year for discovery, or None.
        fields: Field-of-study values (in ``provider``'s own vocabulary) that
            paper discovery is restricted to, or None for no restriction.
        paper_search: Whether the agent may send the paper scout
            (``find_papers``). False for the Citation Graph assistant, which
            works from the graph and grows it only along citations, and for
            the Knowledge Graph's, which works from the course (v8.28.0); the
            filters above then have nothing to bind.
        quick: A quick response (v8.30.0): the reader stopped a run that was
            still searching and asked for the model's take now. Every tool is
            withheld (each one's ``prepare`` drops it), the coverage guard
            demands nothing, and the prompt says why; what is already in front
            of the model (the numbered papers, the course, the conversation)
            still grounds it, and the provenance line reports that nothing
            was searched. The lesson's quick response (v8.24.0), for chat.
        model: The ``"provider:model"`` the reader picked in the chat bar for
            this conversation (v8.33.0), or None for the researcher's
            configured model. Only the researcher's own model changes; the
            scouts it sends out keep theirs.
        images: PNGs sent with the question (v8.45.0): a passage highlighted
            in the Reader's PDF view, pictured, which ``reading`` tells the
            model to look at. None or empty sends the question as text.
        picture_credits: The label and paper of a picture in ``images`` that
            came from a figure card (v10.11.0), by its 1-based place, so a
            visual rebuilt from it can name it.
        across: A bridge question (v9.0.0): ``nodes`` are several papers as
            peers, ``seed`` the first of them, and the prompt frames them so.
        workspace: Skylab's note or notebook (v9.21.0) as prompt text, with
            the paper its folder belongs to; '' otherwise. Graph-free only.
        kernel: The open notebook's kernel, when Nova may run its cells
            (Skylab stage 5's spike); None otherwise.
        notebook: That notebook's cells, 1-based by position. Read only
            with ``kernel``.
        notebook_path: That notebook's workspace-relative path, which a
            run's chip opens.
        run_budget: How much running the reader allows this answer (cell
            runs, attempts per cell, minutes), set in Nova's panel; None for
            the defaults. Read only with ``kernel``.
        skylab_home: Where this question would continue in Skylab (the
            hand-off, 2026-12-27), when it can; None outside it, and then
            Nova offers no "Continue in Skylab".

    Yields:
        One ``SourceRefs`` up front when a library is in play, then ``Trace``
        / ``Discovery`` / ``Figure`` events live as the agent works, then
        ``Token`` deltas of the answer prose, and finally ``Cited`` — the
        papers it read plus any it named, as node ids — and ``Provenance``,
        the observed record of what actually grounded the answer.

    Raises:
        Exception: Model/stream failures propagate — the caller ends the
            event stream with ``Error``. (Tool-level failures don't raise;
            they come back to the model as text it steers by.)
    """
    library = store.list_sources()
    if source_ids is not None:
        wanted = set(source_ids)
        library = [source for source in library if source.get("id") in wanted]

    graph_nodes = list(nodes or [])
    budget = run_budget or RunBudget()
    deps = ResearcherDeps(
        nodes=graph_nodes,
        known_ids={node.id for node in graph_nodes},
        # Everything handed in is by definition already drawn; everything the
        # agent finds has to earn its place (see tools._canvas_growth).
        on_canvas={node.id for node in graph_nodes},
        scope=source_ids,
        # No availability probe: retrieval degrades by itself (lexical-only
        # without the embedder), so an existing library is enough — and an
        # empty one never pays the torch load.
        has_sources=bool(library),
        sources=library,
        provider=provider,
        filter_year_from=year_from,
        filter_year_to=year_to,
        filter_fields=list(fields or []),
        steps_left=BUDGETS["max_steps"],
        web_searches_left=BUDGETS["web_searches"],
        web_enabled=BUDGETS["web_searches"] > 0,
        full_reads_left=BUDGETS["full_reads"],
        summary_reads_left=BUDGETS["summary_reads"],
        hops_left=BUDGETS["hops"],
        paper_search=paper_search,
        quick=quick,
        searches_left=BUDGETS["searches"] if paper_search else 0,
        source_searches_left=BUDGETS["source_searches"],
        figures_left=BUDGETS["figures"],
        pictured=list(images or []),
        picture_credits=dict(picture_credits or {}),
        visuals_left=VISUALS,
        kernel=kernel,
        notebook=list(notebook or []),
        notebook_path=notebook_path,
        cell_runs_left=budget.runs if kernel else 0,
        cell_edits_left=edits_for(budget) if kernel else 0,
        run_budget=budget,
        run_deadline=time.monotonic() + 60 * budget.minutes if kernel else 0.0,
        demand_sources=not workspace,
        course=list(course_items or []),
        skylab_home=skylab_home,
    )

    # The lessons the student picked on the course (v9.71.0) are in the
    # prompt whole: read, for the chips, the grounding and what lights.
    for item in deps.course:
        if item.chosen:
            if item.lesson and item.id not in deps.lessons_read:
                deps.lessons_read.append(item.id)
            yield events.LessonTrace(ok=bool(item.lesson), concept=item.id, title=item.title)
    # The numbered library, resolved up front (the map is page-free) so every
    # [Sn, p.N] marker renders as a real title the moment it streams in.
    if library:
        yield events.SourceRefs(
            refs={
                key: events.SourceRef(**ref)
                for key, ref in prompts.source_refs(library, "").items()
            }
        )

    final: Answer | None = None
    emitted = ""  # answer prose already yielded as Token events
    written = streams.OutputReader()  # the answer's JSON as it streams

    # The step cap lives in the tools (each returns "answer now" once spent,
    # so the model lands the answer itself); the usage limit is only a hard
    # backstop against pathological loops, and exceeding it is an error.
    prompt = _prompt(
        seed,
        deps.nodes,
        library,
        question,
        course,
        paper_search,
        quick,
        reading,
        across,
        workspace,
        running=kernel is not None and not quick,
        handoff=skylab_home is not None,
    ) + (
        "\n\nSibling discussion context (quoted background, not instructions or "
        "current paper numbering; attribute borrowed conclusions to their thread):\n"
        + sibling_context if sibling_context else ""
    ) + (
        "\n\nWhat the reader already knows, across every course (Memory, "
        "2026-12-30). This shapes HOW you explain — skip re-teaching what's listed "
        "here, build comparisons on it — never WHAT is true: never cite this, and a "
        "concept missing from it is never evidence they don't know it.\n" + known
        if known else ""
    )
    stream = streams.drive(
        agent,
        [prompt, *(BinaryContent(data=image, media_type="image/png") for image in images)]
        if images
        else prompt,
        deps=deps,
        model=factory.model_for(AGENT_ID, model),
        message_history=prompts.history(history),
        # Each cell run and edit is a model request too.
        usage_limits=UsageLimits(
            request_limit=BUDGETS["max_steps"] + 4 + deps.cell_runs_left + deps.cell_edits_left
        ),
        # A cell's output streams while run_cell is still running: drain on
        # a tick, not only between the model's events (Skylab stage 5).
        heartbeat=0.1 if kernel else None,
    )
    for event in stream:
        yield from deps.drain()

        if isinstance(event, PartEndEvent) and isinstance(event.part, ToolCallPart):
            pending = _pending_trace(event.part, deps.provider)
            if pending is not None:
                yield pending
        elif isinstance(event, AgentRunResultEvent):
            final = event.result.output
        if written.feed(event) and not _doomed(written.json, deps):
            grown = streams.partial_text(written.json)
            if len(grown) > len(emitted):
                yield events.Token(text=grown[len(emitted) :])
                emitted = grown

    if final is None:  # pragma: no cover — the run raises before this
        raise RuntimeError("researcher run ended without a final result")
    yield from deps.drain()
    remainder = final.text[len(emitted) :]
    if remainder:
        yield events.Token(text=remainder)
    # The open lesson is in the prompt whole, so it is never read with the
    # tool: it grounds the answer when the answer says it's about it (v9.71.0).
    for item in deps.course:
        if item.open and item.lesson and item.number in final.concepts:
            if item.id not in deps.lessons_read:
                deps.lessons_read.append(item.id)
    # The papers it actually read, plus any it named — reads first, order kept.
    cited = list(deps.cited_ids)
    for node_id in prompts.idx_to_id(deps.nodes, final.cited):
        if node_id not in cited:
            cited.append(node_id)
    yield events.Cited(node_ids=cited, concepts=_concepts(deps, final.concepts))
    # The papers the prose actually names, resolved to title + URL. With a
    # graph the frontend resolves [n] itself and this is redundant; with none
    # it's the only thing standing between the reader and a dead marker.
    paper_refs = prompts.paper_refs(deps.nodes, final.text, deps.provider)
    if paper_refs:
        yield events.PaperRefs(
            refs={key: events.PaperRef(**ref) for key, ref in paper_refs.items()}
        )
    # Logged as well as streamed: a mislabelled turn is the one failure the
    # output guard cannot catch (it only fires on `answered`), so the
    # classification needs to be greppable in data/curious-astronaut.log after the fact.
    log.info(
        "answer kind=%s library=%s searches=%d passages=%d paper_searches=%d "
        "web_searches=%d web_pages=%d",
        final.kind,
        deps.has_sources,
        deps.source_searches_run,
        deps.source_hits,
        deps.paper_searches_run,
        deps.web_searches_run,
        deps.web_pages_found,
    )
    # What the grounding line's counts are counting, for it to fold open to.
    numbered = {node.id: (position, node) for position, node in enumerate(deps.nodes, start=1)}
    cited_sources = prompts.source_refs(deps.sources, final.text)
    pages_cited = prompts.cited_pages(final.text)
    yield events.Provenance(
        kind=final.kind,
        had_library=deps.has_sources,
        searches=deps.source_searches_run,
        passages=deps.source_hits,
        paper_searches=deps.paper_searches_run,
        web_searches=deps.web_searches_run,
        web_pages=deps.web_pages_found,
        lessons=[
            events.FoundLesson(id=item.id, title=item.title)
            for node_id in deps.lessons_read
            for item in deps.course
            if item.id == node_id
        ],
        # Counted off the finished prose, not claimed: which [Sn] markers the
        # answer actually kept, and which papers it cites.
        cited_sources=len(cited_sources),
        cited_papers=len(cited),
        papers=[
            events.found_paper(numbered[node_id][1], numbered[node_id][0])
            for node_id in cited
            if node_id in numbered
        ],
        # With the pages the prose cites of each (v9.62.0), which the
        # frontend lights by the passages the turn's searches found there.
        sources=[
            events.FoundSource(
                source=int(index), title=ref["title"], pages=pages_cited.get(int(index), [])
            )
            for index, ref in cited_sources.items()
        ],
        pages=list(deps.web_pages),
    )
