# `agents.researcher`

Agentic Q&A over the graph — the flagship. The model reads the visible
papers, expands the graph or searches when they don't suffice, optionally
attaches real figures, then answers grounded in what it actually read, with
the user watching every step live.

## Why it exists

A lecture narrates what's already on screen; a real question often needs
more — the methods section of one paper, a reference two hops away, the
newest work on a topic. The old repo hand-rolled this as a raw Anthropic SDK
loop (`teacher/agentic.py` + 750 lines of `tools.py`): manual stream-event
handling, a `<<CITED>>` sentinel hidden by held-back tails, `discard` events
to disavow streamed preamble, and five hand-written JSON tool schemas. Here
PydanticAI owns the loop, the schemas come from signatures, and the sentinel
apparatus is replaced by one structured output.

## How it works

```
researcher.answer(question, seed, nodes, history, source_ids)      main.py
  1  deps = ResearcherDeps: numbered list, budgets (config extras),
     visited-sets, read cache, event queue                     tools.py
  2  agent.run_stream_events(...) driven one event at a time
     on a private loop (the sync bridge)
  3  tools fire: read_paper / expand_node / find_papers / search_web /
     show_figure / search_sources / show_source_figure /
     make_interactive (v10.11.0) / read_lesson (beside a course) /
     run_cell / write_cell / insert_cell (Skylab, running.py) /
     skylab_notebooks / offer_skylab (outside Skylab, handoff.py) —
     each pushes Trace /
     Discovery / Figure events onto deps.queue, drained into
     the stream between run events (live "watch it work")
  4  the final Answer{text, cited} streams as JSON;
     partial JSON parsing turns the growing `text` into Token
     deltas mid-generation
  5  Cited = papers actually read + papers named by index; beside a
     course, also concepts = lessons read + items named by [Cn]
```

## Reading the course's lessons (v9.71.0)

Beside a Knowledge Graph course, the outline numbers its items `[C1]`,
`[C2]`, … (`assistant/context.course_context`) and marks those with a
lesson written; only the lesson the student has open is in the prompt
whole. Until v9.71.0 every other lesson's first 1,200 characters rode
along on every question; now **`read_lesson(concept)`** fetches one whole,
from `deps.course` (`CourseItem`s, parsed from the same request by
`context.course_items`, so `[C3]` means the same item in both). The prompt
tells Nova to read a written lesson before explaining its concept and to
build on it, adding its own knowledge or a search only where the lesson
falls short.

- **Offered only beside a course** (`_if_course`), and never on a quick
  response. A read charges one step the first time; reading it again is
  free, since the text is already in front of the model.
- **Every call leaves a chip** (`LessonTrace`: the item's node id and
  title), including a lesson not written yet or a number the course lacks,
  which come back as steerable text.
- **What lights.** The answer lists the items it is about in `concepts`
  (`Answer.concepts`, their numbers, never in the prose); `_concepts` turns
  them into node ids after the lessons read, dropping a number the course
  lacks, and they leave on `Cited.concepts` for the course to light.
- **The student's selection is the scope** (as on the Citation Graph): items
  picked on the graph arrive `chosen`, their lessons whole in the prompt
  (`context.course_context`, under a ceiling of their own), with the
  instruction to ground the answer in them. They count as read before the
  run starts: a chip each (one not written yet says so), lit, grounding.
- **The open lesson** is in the prompt whole, so it is never read with the
  tool; it counts as read when the answer lists it among its `concepts`.
- **Provenance** lists the lessons read (`lessons`: id and title), and they
  ground the answer as a library's passages do (Patrick): "grounded in 2
  course lessons", folding open to name them.

## Memory (2026-12-30, renamed from "What You Know" 2026-12-31)

Every view's prompt carries `known` — a bounded bullet list of what the
reader already knows, gathered across every course's check-offs and
anything they've told Nova directly (`assistant.context.known_context()`,
appended exactly where `sibling_context` is). It shapes **how** an answer
is written — skip re-teaching a listed basic, build comparisons on it —
and is explicitly never grounding: the prompt tells the model never to
cite it, and never to read a concept's *absence* from the list as proof
the reader doesn't know it, since stage 1 has no way to ask every course
whether it checked something off.

The chat side is a tool, **`remember_known(title)`**: the reader states
something themselves ("I know linear algebra well") and it's written to
the shared store. The docstring is the whole guard — call it only on an
explicit statement, never inferred from how advanced a question sounds or
how it's phrased, because a wrong guess would make a later answer skip
something they actually needed. Offered everywhere a full run is (`_if_known_enabled`:
on while `config.known.enabled` and not a quick response), the same
breadth as the model itself, and it writes straight to `storage.known` —
no `ResearcherDeps` field needed, since nothing else in a run reads back
what it just said.

## Running a notebook's cells (v9.36.0, Skylab stage 5's spike)

`running.run_cell(cell)` runs a code cell of the open notebook in **the
kernel its editor started** (`services/skylab/kernels`), so the cell sees
the reader's variables and its output lands in the notebook they're looking
at. It's offered only when the request carried that kernel (`_if_kernel`),
which the Skylab view does only in the `autonomous` run mode
(`assistant/context.skylab_kernel`); otherwise the prompt keeps saying Nova
can't run code.

- **Live, through the heartbeat.** Each of the kernel's events goes out as a
  `CellRun` the moment it arrives, but the model's stream is silent while a
  tool runs, and the queue used to drain only between its events. So the
  researcher drives the run with `heartbeat=0.1` when there's a kernel, and
  drains on every `TICK` (see `agents/README.md`, `streams.py`). The deps'
  queue has a lock now: the tool emits from its worker thread while the
  request thread drains.
- **A step chip, `RunTrace`**: pending as the cell starts, replaced when it
  ends, naming the notebook and the cell (the chat's chip opens it there).
  `ok` means it ran; `failed`, that it ran and raised or hit its time limit.
- **What the model reads back** is trimmed as the prompt trims a notebook:
  printed text and results (the tail, 4,000 characters), a traceback's last
  20 lines without ANSI, a picture named not sent.
- **The reader's budget** (v9.42.0, `RunBudget`, set per request in Nova's
  panel and read by `assistant/context.skylab_budget`, each part clamped to
  `RUN_BUDGET_BOUNDS`): **cell runs** in the answer (default 20), **tries**
  at any one cell (3; `NotebookCell.runs` counts them, and a rewrite keeps
  the count) and **minutes** of wall clock from the answer's start (10;
  `ResearcherDeps.run_deadline`: past it a running cell is interrupted and
  nothing more runs or changes). It replaced the spike's fixed 10 runs and
  120 seconds a cell. When one runs out the tool says which and tells Nova
  to stop and report what it last saw and what it would try next; the
  prompt says not to work around it. Runs and edits are added to the usage
  backstop, since each is a model request.
- **What it runs** is the deps' own copy of the notebook
  (`ResearcherDeps.notebook`, a list of `NotebookCell(kind, source)`), which
  Nova's own edits keep current, so it runs what it just wrote.

### Edits as tools (v9.38.0, stage 5 step 1)

In the `autonomous` mode Nova changes the notebook itself rather than
proposing fenced blocks: `write_cell(cell, source)` replaces a cell's whole
source (its kind kept) and `insert_cell(after, source, markdown=False)` adds
a code or Markdown cell after another, `after=0` putting it first. Until
stage 5's review `0` was refused, so an empty notebook refused every insert
and Nova fell back to describing the code in prose. Both are gated like
`run_cell` (only with a kernel), edit the deps' copy first, then emit:

- **`CellEdit`** (`operation`, `cell`, `cell_id`, `after_id`, `cell_type`,
  `source`): the frontend
  applies it to the notebook's session at once, on screen or not, on its Undo
  (`useSkylabView.applyNovaEdit`). Edits go out in order, so the numbering
  the model sees and the notebook's agree; an insert moves every later cell
  down one, and the tool says so.
- **`EditTrace`** (`action="edit"`): the step chip, "✎ Edited cell 3 of
  dqn.ipynb · updated" or "✎ Added cell 4 … · new". The code lives only in
  the notebook, never in the chat.
- **Limit:** three edits per run budgeted, never fewer than 30
  (`edits_for`), so a big job isn't capped by edits before runs.
- **The prompt splits by mode**: `_SKYLAB_PROPOSING` (Ask: the proposal
  instructions, unchanged) and `_SKYLAB_RUNNING` (Autonomous: use the tools,
  no fenced code, an explanation cell before each code cell, run and fix a
  failing cell a few times before saying what's wrong).
- **Cells by id** (v9.52.1, closing the gap the numbers left). The model
  still numbers cells, in its own copy; every `NotebookCell` also carries
  the nbformat id the notebook sent (`context.skylab_kernel`), and a cell
  Nova adds gets a fresh one. `CellRun`, `CellEdit` (with `after_id` for an
  insert, "" for first) and both chips carry `cell_id`, so the notebook
  lands each on the right cell though the reader added or deleted cells
  meanwhile. An empty id (a notebook that sent none) falls back to the
  number.

**The look-before-you-answer guard doesn't apply in Skylab**
(`ResearcherDeps.demand_sources`, off when there's a `workspace`). The notebook
and its paper are the sources there, and the prompt says to search only for
what neither holds. Demanded anyway, a cell's error sent Nova to search the
library for "Box2D" and then the web, only to get its answer accepted. That
had been true of every Skylab answer since v9.21.0.

## The two scouts (v7.0.0)

`find_papers` and `search_web` don't do the searching — they hand a **need**,
in the researcher's own words, to a worker under
[`agents/workers/`](../../workers/README.md), and number or format whatever
comes back. Three things about that seam are load-bearing:

- **The scout finds; the researcher numbers.** The paper scout returns raw
  provider node dicts and `find_papers` assigns every index. `[n]` has to
  mean the same paper to the prose, the citation resolver and the frontend
  chip that builds a graph from it, and that only holds while one agent owns
  the list.
- **A tool call spends one of *this* agent's budgets and then runs a whole
  scout**, which has budgets of its own. So `searches: 3` is three scouting
  runs, not three queries — each may issue several, and since v7.4.0 a paper
  scout's lookups aren't all queries: it can also hop semantically off a paper
  it already found. That difference stays inside the worker. The researcher
  asks for papers and gets papers; **how** they were found is not something it
  or the reader is told, because a chip's appearance says what the *click*
  does, not which API answered.
- **Dedupe keys on the need, not the query.** The researcher no longer writes
  query strings, so the visited-set holds lower-cased needs; asking for the
  same thing twice is a cache hit and never re-runs the scout.

Web pages are cited as **inline markdown links**, never `[n]` — that marker
belongs to papers, and the numbered list is what makes it resolvable. This
also means web grounding is *counted* in provenance (`web_searches`,
`web_pages`) rather than counted off the finished prose the way `[Sn]` and
`[n]` citations are: there is no marker to count.

## What reaches the canvas (v7.3.0)

> **The graph grows only where a new paper attaches to a paper already on it.**

The numbered list and the canvas were the same thing until this rule; now they
differ, and `ResearcherDeps.on_canvas` tracks which of `nodes` the reader can
actually see. `tools._canvas_growth` is the only place a `Discovery` is emitted.

- **`find_papers` draws nothing.** Its hits are numbered, readable, expandable
  and citable — they just aren't on the canvas. They used to arrive as edgeless
  dots floating beside the graph (a topic search links to no specific paper),
  which was the only way to surface them back when a chat citation couldn't
  hand a paper back. It can since v6.11.0, provider-stamped since v6.14.0, so
  the reader promotes one deliberately by clicking `[n]`.
- **Expanding an undrawn paper draws nothing either**, and this is why it's one
  rule rather than a quirk of one tool. An expansion hangs its edges off the
  paper it expanded; if that paper isn't drawn, those edges point at a node the
  frontend hasn't got. A link with a missing endpoint is not a stray line —
  d3-force raises on it and takes the whole graph down.
- **An edge promotes.** When an expansion of a *drawn* paper turns up a paper
  that's numbered but undrawn, the edge it was missing now exists, so it's
  drawn — keeping its original number and gaining the relation that brought it
  in, so it colours as that rather than staying search-pink.

**And what the graph is made of** *(v7.5.0)* — `expand_node` now takes a
`traversal.CitationHop`, not a `Relation`: references and citations, no
`similar`. Those purple papers were related by *embedding*, so they asserted a
relationship the literature never did — and because they arrived with edges,
the attach rule above didn't catch them. This needed its own rule, which is
simply that **a citation map is made of citations**. The capability went
nowhere: the paper scout hops the same data as a second way to *search*
(v7.4.0) and hands back ordinary papers, so "related work" still reaches the
answer — as `[n]` citations rather than as canvas furniture.

The narrowing is the whole enforcement. A similar hop isn't refused at runtime;
it can't be *asked for*, because the tool schema the model sees offers two
values. Widening that Literal back would restore the old behaviour and break
nothing — which is why a test reads the schema.

**Both relations are then gone outright, not merely unused.** The first cut of
each change kept the frontend's `search` pink and `similar` purple against old
saves — but there were none (the one saved session held `seed` and `latest`
only), so keeping them would have been carrying two dead concepts for a
hypothesis the data disproved. Deleted: both colours, the legend's "Found by
search" row and its `selectHasSearchHits` selector, both cluster-force sector
headings, the always-on filter entries, `EdgeType`'s `similar` member, and the
`rels=["search"]` stamp `find_papers` used to put on a paper it doesn't draw.

What replaced them is one rule instead of two exceptions: `primaryRel` is
**total**, returning `unknown` (grey) for any relation this build has no
meaning for, with `UNKNOWN_EDGE` as the edge twin. So a session saved before
the change still renders — visibly foreign, which is the honest treatment —
and so would any relation a future version retires. `Counts.similar` went too
— it was the last trace of the relation anywhere, and the only thing arguing
for it was that `Graph` is what the day-cached snapshot is validated back
through, so under `extra="forbid"` removing a field turns every stored
snapshot into a *validation error* rather than a miss. The fix for that is the
fix it always was: the graph cache key carries a **schema version** now
(`graph:v2:…`), so an incompatible entry is unreadable instead of poisonous
and ages out on the TTL. Bump it whenever `Graph` loses a field.

## The join: the web feeds the literature (v7.1.0)

Two scouts that each answer their own question leave the reader with a link
to an announcement *and*, separately, some papers — and nothing between them.
The paper behind the announcement is what they actually want, because it is
the only one of the two that can be seeded into a graph. So the researcher is
asked to run `find_papers` **again** on whatever specific thing the web named.

The measurement that shaped it is worth keeping, because it says the join
isn't a nicety the model does anyway. Grepping `data/curious-astronaut.log` across a
week of real runs, every paper search restated the user's question at topic
level (`quantum computing advances 2024`, `quantum physics breakthroughs
2023 2024 2025`) — not one carried a name the web had just supplied. Three
things in the code explained it: the prompt said "each source is one call",
nothing ordered the web before the papers, and the web tool's result told the
model what to do with the pages for the *prose* and nothing about the graph.

The fix is prompt-only, in four places, and deliberately so — a
reconciliation *worker* was the alternative, and the rule against speculative
agents is the one that killed the orchestrator. Each place earns its keep:

1. **`config.SYSTEM_PROMPT`** — states the join and the ordering rule (web
   first when the question is about what's new, so the paper search has names
   to work with rather than the topic words it started from).
2. **`tools._WEB_HANDOFF`**, appended to the web tool's *result* — the same
   instruction at the moment the decision is made, with the pages in front of
   the model, where a rule read a thousand tokens earlier competes with
   everything else in the prompt. Withheld when `searches_left` is 0: an
   instruction the model can't follow burns a step being refused.
3. **The web scout** is asked to *name things* — the system, chip or lab as
   the page spells it, and the paper's own title where a page gives one. It
   can't join what it never carried across. Since v9.60.0 it is also kept
   off papers' own pages (arXiv, OpenReview, publishers): any it still
   returns come back as **paper leads**, titles appended to the web tool's
   result by `tools._paper_leads` with the same `searches_left` gate as the
   hand-off, never as web links to cite.
4. **The paper scout** is told a need may name a thing rather than a topic,
   and that the paper is titled after the *result*, not the product
   ("Quantum error correction below the surface code threshold", not
   "Willow") — so the name is one attempt, and the claim is the next.

`find_papers` and `search_web` log their `need` at INFO for exactly this
reason: the trace shows the reader one query, while "did the web's names
reach the paper search?" is answered by the need, after the fact, on a run
nobody was watching. Two log lines in sequence are the measurement.

- **`config.py`** — `AGENT_ID`, `SKILLS` (all four — the only agent that
  loads `figures`), the strategy `SYSTEM_PROMPT`, and `BUDGETS`
  (defaults overridden by the agent entry's `extras`; unknown extras keys
  fail at import so the staging area can't silently accumulate).
- **`tools.py`** — `ResearcherDeps` (the run-state) and the six tools.
- **`main.py`** — the `Answer` model, the `Agent`, the sync event bridge.
- **`running.py`** — running and editing Skylab's open notebook (stage 5).
- **`handoff.py`** — taking a request to implement something into Skylab
  (2026-12-27; below).

## Continue in Skylab (the hand-off, 2026-12-27)

Asked to implement, code up or reproduce something anywhere but Skylab,
Nova offers to continue in a notebook instead of writing the code into the
chat. **`skylab_notebooks`** lists the notebooks already in the folder the
question's paper owns (its exploration's, or its library source's), never
making one; **`offer_skylab(task, notebook)`** emits a `SkylabOffer` (an
existing notebook, as listed, or a new name; at most once an answer), and
the frontend draws a **Continue in Skylab** button under the answer.
Patrick's three choices: Nova **offers** and the reader clicks; the chat
**moves** with the reader, docked beside the notebook; and Nova **starts at
once** there, `task` asked as the notebook opens.

Both tools ride `skylab_home` (a `SkylabHome`, the folder's owner), which
`assistant/context.skylab_home` lends only with a Jupyter server set, and
`assistant/main` only outside the Skylab view; a quick response has
neither. `SKYLAB_HANDOFF` tells the model when to use them, and to answer
briefly without the implementation, since it will write that in the
notebook; a question about how something works stays an ordinary answer.

## A chat's own model (v8.33.0)

`answer(model=...)` runs the researcher on the `provider:model` the reader
picked in that conversation's chat bar (Model, `teacher/ModelPicker`), via
`factory.model_for(AGENT_ID, model)`; None runs it on its configured model.
Every view reads it with `assistant.main._model`, which passes on
only a `provider:model` naming a known vendor and drops anything else to
None, so a malformed pick falls back to Settings rather than failing the
answer. Only the researcher's own model changes: the paper and web scouts
it sends out keep theirs, since the picker is about who answers.

## Quick response (v8.30.0)

`answer(quick=True)` is the chat's version of the lesson's quick response:
every chat bar offers ⚡ Quick response while an answer is still searching,
and the frontend stops that run and re-asks with `quick: true` on whichever
view it came from (`assistant.main._answer`; only a literal `true`
counts). Every tool is withheld through its `prepare` (`_unless_quick`,
folded into the library, web and paper gates), so the model sees none
rather than ones that refuse; `_unconsulted` returns nothing, so the
coverage guard and `_doomed` demand no source and the prose streams as
written; and `_prompt` ends with a QUICK RESPONSE note saying why, since the
system prompt describes every tool. What is already in front of the model
— the graph's numbered papers, the course, the conversation — still
grounds it, and the provenance line reports truthfully that nothing was
searched. This is the reader's explicit, per-message choice, made visibly
on a slow answer; it doesn't turn the researcher into a general assistant
by default.

## No paper tools without a numbered paper (2026-12-22)

`read_paper`, `expand_node` and `show_figure` take a paper's `[n]`, so
they're offered only while some paper is numbered (`_if_papers`, quick
folded in). A library source's Reader, course and Skylab folder number none,
and Nova there called `read_paper(1)`, which could only fail: the answer
showed "Tried paper #1" (Patrick). The gate is checked before every step,
so a paper `find_papers` numbers mid-answer brings the three back.

## No paper search over a graph (v8.28.0)

`answer(paper_search=False)` takes `find_papers` away (a `prepare` gate, like
the web's and the library's, so the tool is absent rather than refusing) and
zeroes `searches_left`. Every docked view passes it, from the assistant's
screen → tools table (`orchestrators/assistant/views.py`): the Citation
Graph, the Knowledge Graph, and since v8.38.0 the Reader. Over a graph
the graph *is* the reader's map of the literature: the assistant reads its
papers and grows it along citations (`expand_node` stays), and a paper the
graph doesn't reach is the reader's to find, from the General chat or by
naming it with `@`. Over a course the one numbered paper is the course's
own (since v9.80.0, `_COURSE_PAPER`; none before), so its prompt promises
no `[n]` past `[1]` and drops the tool. Only
the General chat (the `general` view) still searches papers. Zeroing the budget
rather than adding a second check is deliberate: the web hand-off and the
coverage guard already read `searches_left`, so neither asks for a search the
model has no tool to make. The system prompt describes `find_papers` for
every chat, so `_prompt` adds a line over the graph saying it's off and to
ignore that advice (the course's context says the same in its own words).
The bar's paper filters only ever bound this search, so only the general
view reads them.

## Several papers at once (v9.0.0)

`answer(across=True)` is a bridge question: one about several of the
exploration's papers together, comparing them, connecting them, or tracing
an idea across them (the assistant's `papers` view). `nodes` are those
papers as numbered peers, the first as `seed` only because the context
needs one to head it; `_prompt` says so, that none of them is the focus,
and that they aren't a citation graph. No graph is built for it (Patrick,
2026-10-27): the papers themselves are the context, which `read_node` and
`expand_node` still reach, and `paper_search` is off as over any view.

## Making a figure interactive (v10.11.0)

`make_interactive(concept, brief, figure=0, picture=1)` hands a figure to
the **visualizer** (`tutor/widgets.py`, its own model) to rebuild as an
interactive visual drawn under the answer. Patrick: Nova "should be able to
invoke the visualizer agent in a chat". The figure is a picture sent with
the question (`figure=0`: a box over the Reader's PDF, pictured, or the
figures a box over its text took; `deps.pictured`, which `answer`'s
`images` fill; a figure card's ✦ in any chat adds its picture there too,
credited by `picture_credits`) or one shown in this answer (`figure=n`, its `<<FIG n>>`:
`deps.figure_slots`, which `emit` fills from every `Figure`). Either way it
is **pinned** (`storage/figures.py`): an ar5iv figure, which keeps the
proxy's link when shown, is fetched under the proxy's allowlist and pinned
here. The tool emits a `Visual` event (an id, the concept, the brief, the
pinned link, the figure's label and paper); the frontend draws it as a
visual job, which sends the figure and the brief to the visualizer on
every call (`/api/knowledge/widget`'s `figure`, read only from the pinned
store).

- **Only when asked**: the tool's description and `skills/figures.md` say
  so; the Reader's ✦ on a boxed figure asks in words ("Make this figure
  from page 3 interactive …"), so there is no flag, and asking in any chat
  works the same.
- **The visualizer judges the figure, not Nova** (v10.15.0): it sees the
  picture, and a decline on the visual carries what it would draw instead,
  a button away; a decline in Nova's words would have none.
- **Offered only when the visualizer can draw**: `_if_visualizer` hides it
  on a quick answer, once `VISUALS` (two per answer) are spent, or when the
  visualizer has no model set up.
- Nova's part of the answer is a sentence or two on what the visual will
  let the reader explore; the visual explains its own controls.

## Design decisions worth knowing

- **Failures are tool-result text, never exceptions.** A spent budget, a
  bad index, a failed S2 call — each comes back as prose the model steers
  by ("answer now with what you've gathered"). The step budget works the
  same way: once `max_steps` tool calls are spent, every tool answers
  `STEPS_EXHAUSTED`, so the model lands the answer itself inside the same
  run. A `UsageLimits` request cap backstops pathological loops only.
- **The coverage guard demands only what's *reachable*.** `_must_have_looked`
  bounces a substantive answer that skipped an available source — but
  "available" has to mean *the model can still go get it*, not just *the
  operator left it switched on*. A run that spends its step budget before the
  sweep finishes would otherwise deadlock: the guard says "call search_web",
  the tool refuses (no steps), the model answers, the guard bounces it again,
  and the `UsageLimits` backstop ends the run with the reader getting nothing
  — strictly worse than the ungrounded answer being prevented, which
  provenance reports honestly anyway. So `_unconsulted` checks the step budget
  and each source's own remaining budget (v7.1.0; see
  [`docs/bugs/`](../../../../../docs/bugs/README.md)). `_doomed` shares that
  function rather than restating it, so what streams and what passes can't
  drift apart.
- **`sequential=True` on every tool.** PydanticAI runs a turn's tool calls
  concurrently by default; these tools mutate shared deps state — budgets,
  visited-sets, and above all the numbered list, whose indices must be
  assigned in call order. (Found as an order-dependent test flake; don't
  remove.)
- **The structured `Answer` kills the sentinel.** `cited` is a typed field,
  so the `<<CITED>>` marker, its hold-back streaming, and `discard` events
  all die. Any prose the model emits *before* its final result (tool-call
  narration) is silently ignored rather than streamed-then-disavowed. The
  one surviving string protocol is `<<FIG n>>` — positional in prose, which
  structured output can't express.
- **The sync bridge lives in `agents/streams.py`** (promoted when the
  lecturer needed it too): `run_stream_events` is async-only; `answer`
  stays a sync generator (Flask SSE), iterating `streams.drive(...)` and
  draining the deps queue between events. Answer prose is decoded from the output's
  JSON (`streams.OutputReader`: output-tool args or text) with `pydantic_core.from_json(..., allow_partial=
  "trailing-strings")` — tokens flow while the JSON string is still open.
- **Budgets live in `extras`** (max_steps, full/summary reads, hops +
  expand_limit, searches + search_limit, source_searches, figures,
  fulltext_max_chars) — the staging area, promoted to typed config once
  their shape settles. The old `AGENT_WALLCLOCK` was dropped, not ported:
  the step cap plus per-tool budgets already bound the run.
- **Full reads and figures fall back to the paper's open-access PDF**
  (`services/pdf`) when there's no ar5iv render — so journal papers (and
  arXiv papers ar5iv couldn't convert) get read in full and can show
  figures too. `_node_figures` is the single source for the figure list:
  the full read prints it and `show_figure` indexes into it, so numbering
  can't drift between the two; for PDF-mined papers the list includes
  tables and algorithm boxes, and image URLs point at
  `/api/pdf_figure/<token>/<n>` instead of the ar5iv proxy. **A shown PDF
  float is pinned** (v9.56.0, `_cited_link`, `storage/figures.py`): the
  answer keeps `/api/figures/<sha256>`, the picture as shown, since a
  re-mine can renumber the manifest. An ar5iv figure keeps its proxy link.
- **`show_source_figure` is the library twin of `show_figure`** —
  page-addressed as well as list-addressed: passages cite `[Sn, p.N]`,
  so the tool takes `(source, page, figure)` — `source` being the `[Sn]`
  number, resolved to a real id by `deps.source_id` — and picks from the figure
  manifest mined off the source's stored PDF (`services/sources/figures.py`);
  the attached image is pinned as cited (v9.56.0: `/api/figures/<sha256>`,
  so removing or re-adding the book can't break or swap it; the live
  `/api/sources/<id>/figure/<n>` only if pinning fails) and its
  `Figure` event carries `index=None` (no numbered paper) and, since
  v9.35.0, a `link` to the source's PDF at that page, which the chat's
  figure card opens in the library's viewer (a paper's figure links the
  paper's page). Because the caption carries the source, `skills/figures.md`
  tells the model not to link it again in the prose, only to say what the
  figure shows and why it's there (Patrick). It shares the
  `figures` budget and the library `prepare` gate below, and everything past
  the step charge lives in the shared `agents/library_figures.py` — the
  core was shared with the librarian's twin until that agent was retired in
  v6.7.0; the seam is kept, since it is the natural home for the resolve /
  dedupe / slot logic.
- **`search_sources` is registered via a `prepare` hook** only when the
  (scope-filtered) library is non-empty — no availability probe at all:
  retrieval degrades by itself, and an empty library never pays the torch
  load. The user's scope overrides the model's `source` pick, so the
  search can't stray outside chosen sources; an out-of-range `[Sn]` comes
  back as tool text, never a raise. (mypy note: the tool variable's
  explicit `Tool[ResearcherDeps]` annotation is load-bearing — with `prepare=`
  in play, mypy can't infer the ParamSpec on its own.)

## Who uses it, and how/why

- **`orchestrators/assistant`** (`POST /api/assistant` since v9.0.0; one
  route per view before) — every view's answer is `answer(...)`, per
  `skills/workflows/research.md`: the `citations` view with a graph open
  (seed + visible nodes + provider, and `paper_search=False` since v8.28.0),
  the `general` view without one, and
  since v8.25.0 the `knowledge` view for the Knowledge Graph's course
  assistant: graph-free, with `course` (the course laid out by the route)
  standing where a graph would in the prompt, and an instruction to answer a
  question about the course from it, searching when it reaches beyond.
  Since v9.80.0 the course's paper rides in `nodes` as the one numbered
  paper, `[1]` (`assistant/context.course_paper`), with no seed: before, the
  course had nothing numbered, so `read_paper` and `show_figure`, which take
  an `[n]`, couldn't reach the paper and Nova could show library figures but
  not the paper's own. `_COURSE_PAPER` tells it to read `[1]` for a question
  about the paper and show a figure rather than describe one; and
  since v8.38.0 the `reader` view for the Reader's assistant: graph-free
  likewise, with `reading` (the paper laid out by the route from its cached
  document) in the same place, framed as a reading companion that points to
  the paper's sections, equations and figures by number, and since v8.45.0
  quotes the paper's exact words in ⟦ and ⟧ (`READING_QUOTES`), which the
  Reader lights in the paper; a passage highlighted in the PDF view also
  comes pictured (`images`, sent as `BinaryContent` beside the prompt), since
  a PDF's text spells an equation as loose glyphs. Each
  wraps the stream in `streams.terminated` for the `Done`/`Error` contract
  and serializes it as SSE. There is no router in between — the `orchestrator`
  that used to own that dispatch was deleted in v7.0.0 (see
  [`../README.md`](../README.md)).

## Testing

`test_main.py` drives the real bridge end to end with scripted
`FunctionModel.stream_function` models (each test lists the tool calls per
model turn, args streamed as JSON chunks): token deltas from partial args
JSON, live trace/discovery ordering, edge directions, index assignment for
discovered papers, cited = reads + named, the library-gated tool list
(`info.function_tools`), scope override reaching retrieval, step-budget
steering, and the figure proxy/slot flow. Integration boundaries
(`traversal`, `retrieval`, `figures`, `store.list_sources`) are
monkeypatched at the tools/main module seams.

## Thread context

The caller supplies completed history for one thread. Optional `sibling_context`
is separately labelled quoted background, with an instruction to attribute
borrowed conclusions and not reuse its paper numbering as the active graph's
numbering. The route bounds the sibling index and explicitly attached histories.
Agents continue to receive context; they never store conversations.
