# `agents/orchestrators/assistant`

One assistant for every view (v9.0.0). A question is asked *from*
somewhere — a chat with no view open, a paper's Citation Graph, its
Knowledge Graph course, its Reader — and this package turns "the message,
and where it was asked" into a workflow, the tools it may use, and the
context the model reads.

```
assistant/
  views.py    — the screen → tools table (CAPABILITIES), ViewKind, Workflow
  context.py  — what each view lends the prompt: the paper being read (its
                document or its PDF), a highlight pictured, figures boxed, a
                course laid out, the other chats, the history, what the
                reader already knows across every course; all bounded
  main.py     — route(message, kind); run(request) → the workflow's events
```

Served by `routes/agents.py`: `POST /api/assistant/route` (`route`) and
`POST /api/assistant` (`run`).

## The table

| View | Workflows | Paper search | What it lends the model |
| --- | --- | --- | --- |
| `general` | answer | yes, bounded by the bar's filters | nothing: the library and the literature through tools |
| `citations` | answer, lecture | no | the seed and the graph in scope (numbered, expandable) |
| `knowledge` | answer | no | the course: its concepts, what each needs, check-offs, lessons |
| `reader` | answer, guide | no | the paper being read, the section or page in view first; a PDF highlight pictured; boxed figures |
| `papers` | answer | no | several papers as numbered peers, the first heading the context (a bridge question: no one view shows them) |
| `skylab` | answer | no | the note or notebook as it stands on screen (cells numbered, outputs trimmed, the focused cell marked), and the paper whose folder it sits in (v9.21.0) |

Only the general chat searches the literature (v8.28.0): a view is its own
map, and finding papers is the general chat's job. The bar's paper filters
bound that search, so only the general view reads them.

## Each view's fields

What `run` reads off `request["view"]`; everything else (`question`,
`workflow`, `provider`, `source_ids`, `history`, `thread_context`, `quick`,
`model`) rides beside it.

- **`general`**: `year_from?`, `year_to?`, `fields?`.
- **`citations`**: `seed`, `nodes` (non-empty: the graph in scope, full
  node shapes; force-graph baggage is dropped, a missing core field is a
  400), and for a lecture `framing?` (`summary` | `history`; anything else
  is `summary`) and `bridge?` (a node: the bridge lecture).
- **`knowledge`**: `course`, as `context.course_context` reads it: each
  item's `id` (v9.71.0) numbers it `[Cn]` for `read_lesson`, which reads
  the items `context.course_items` parses from the same field; and since
  v9.80.0 `source?`, the paper itself (`{id, title, arxiv_id?, year?,
  abstract?, authors?, url?}`), which `context.course_paper` lends as the
  researcher's one numbered paper, `[1]`, so it can read it whole and show
  its figures. A course without one (or with one missing its id or title)
  lends no paper, and neither does a library source's own course
  (`source:<id>`, 2026-12-22), which no paper tool can read; Nova reaches
  that source through the library.
- **Any view** (v10.11.0): `figure?`, `{image, label?, title?}`, a figure
  card the reader pressed ✦ on. `context.attached_figure` reads its picture
  where it lives (`figure_png`: a pinned figure, a library PDF's, or an
  ar5iv one under the proxy's allowlist; any other address sends nothing),
  adds it last to the question's pictures, tells the model so, and lends
  its label and paper as `picture_credits` for the visual.
- **Any view** (2026-12-30): `known`, Memory (renamed from "What You Know"
  2026-12-31) — a bounded list of
  what the reader already knows, gathered across every course and
  anything they've told Nova in chat (`context.known_context()`), passed
  to `researcher.answer` as a fixed kwarg the same way `sibling_context`
  is, regardless of `kind`. It shapes *how* the model explains, never
  *what* it treats as true: the prompt forbids citing it, off while
  `config.known.enabled` is false. Since stage 2 (2026-12-31)
  `routes/knowledge.py` reads the same `known_context()` for the tutor's
  lessons (`tutor.lesson`, `tutor.synthesis_lesson`) and keys their cache by
  it, and hands it to `tutor.expand`, which judges which new concepts an
  item covers, so the frontend checks them off on arrival — see
  `agents/orchestrators/tutor/README.md` and `knowledge/README.md`.
- **`reader`**: `paper` (arXiv id or provider id; a library source's
  `source:<id>`, which since 2026-12-22 is lent as the page in view and its
  passages on the question, never whole: a paper's ten pages are cheap, a
  book's are not, Patrick), `section?` (a section id, or `page:<n>` in the
  PDF view), `title?`, `places?` (a PDF highlight),
  `figures?` (boxed figures' image sources), and for a guided read
  `known?` / `learning?` (the course's concepts checked off, and not).
- **`skylab`** (v9.21.0): `file` (workspace-relative), `content` (the
  text as the editor holds it, a notebook's `.ipynb` JSON), `focus?` (the
  0-based cell in focus), since v9.36.0 `kernel?` and `run_mode?`, and
  since v9.42.0 `budget?` (`runs`, `attempts`, `minutes`: `skylab_budget`
  clamps each and defaults what's missing)
  (`ask` | `autonomous`): with `autonomous` and a kernel that's still
  running, `context.skylab_kernel` hands the researcher the kernel and the
  notebook's cells (`NotebookCell`s: kind and source), and Nova may run
  and, since v9.38.0, edit them (`researcher/running.py`). Each
  Skylab question logs `skylab ask: run_mode=… kernel_sent=… may_run=…`. A
  notebook is **parsed whole and trimmed after**: cutting its raw JSON first
  (as stage 4 did, at 160,000 characters) left it invalid, and a notebook with
  one saved animation read as empty. `context.skylab_context` lays it out (a cell's
  stream output and result clipped, an error's last 20 traceback lines whole
  with ANSI stripped, a plot named not sent, at most 40,000 characters), then
  appends the paper whose folder it sits in (`services/skylab`'s `paper_of`,
  read with the Reader's `reading_context`). The researcher frames it as
  Skylab's assistant: the paper is its source, already read, and searching
  the web or library is the exception; code comes as whole cells in fences
  labelled with where they go (```python cell=3, ```python new), and a
  note's text likewise (```markdown append, ```markdown note), which
  Skylab proposes in the file, inline, to accept or reject; the notebook's
  explanations come as Markdown cells. The paper rides in
  the prompt, not through a tool, so `_answer` opens the stream with a
  `ReadTrace` naming it: without one the answer showed only its searches,
  and read as if Nova never opened the paper (v9.21.0's first browser test).
- **`papers`**: `papers` (two or more full node shapes, validated like the
  Citation Graph's `nodes`; the first is the seed). The researcher answers
  with `across`: it compares them, reads and expands them, and searches
  nothing.

## Why it is shaped like this

- **Keyed by view, not by intent.** v7.0.0 deleted an orchestrator every
  route funnelled through, because it dispatched on an intent its callers
  already knew. This one dispatches on the view, which decides things no
  caller should restate. The orchestrators README tells the longer version.
- **Routing stays a separate call.** `route` decides; the client then
  streams with the workflow named. On the Citation Graph the client has work
  to do in between (a lecture's scope is resolved against the graph on
  screen, `frontend/src/scope/`), and a reader correcting a route names the
  workflow without a classify. A view with one workflow is never routed:
  asking a model to choose between one option is paying for a known result.
- **Everything that can refuse runs before the stream.** `run` builds the
  view's context and validates it, then returns the workflow's generator
  unstarted, so the route can still answer HTTP 400 (`RequestError`). The
  workflows are generators, so nothing reaches a model until the stream is
  read.
- **Every route is one its view offers.** `route` maps each router's answer
  onto the view's own workflows, and `run` refuses a workflow the table
  doesn't list, so a lecture can't be asked for in the Reader even by hand.
- **The context blocks moved unchanged.** `context.py` is the Reader's,
  the course's and the sibling chats' prompt-building from the old routes,
  renamed public; the words the model reads are byte-for-byte what they were.

## What it is the groundwork for

The OnePager's "One assistant" item, stage 1: one brain behind the panels
that exist today, with nothing visible changed. In later stages one
assistant docked beside whatever view is open calls this with the view on
screen, and each turn is tagged with where it was asked.

## How it's verified

`test/curious_astronaut/agents/orchestrators/assistant/`: `test_main.py`
pins the table (every view answers; only `general` searches papers) and that
every route is a workflow its view offers, even when a router answers its
loudest; `test_context.py` the history, sibling, course and known-items
bounds (the last also pins the off-switch). The HTTP
face — status codes, what reaches the researcher and lecturer per view, the
Reader's document and PDF fallbacks — is `test/curious_astronaut/routes/test_agents.py`.
