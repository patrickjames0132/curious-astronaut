# Curious Astronaut

**Explore how research papers connect — and have an AI teacher narrate the
story of how a field got here.**

Drop in a paper and Curious Astronaut renders a **Connected-Papers-style interactive
graph** of how it links to the literature — the papers it cites (its
intellectual ancestors), the papers that cite it (its descendants), and its
nearest neighbors by meaning. Then wander: open any paper and **Explore in a
thread** to re-center the graph on it and keep exploring.

Each **exploration** holds its threads in two groups in the sidebar: **Chats**,
for searches and broad questions (start as many as you like with the ＋; each
is named after its first question), and **Papers**, a thread for each paper
you open (its ＋ opens a chat with `@` typed, ready to find one). A paper thread opens on its **card home**: the paper (title,
authors, TL;DR) and a card for each tool that works on it: the **Citation Graph**,
the **Knowledge Graph**, the **Reader** and **Criticisms**, each glowing its own colour, then a
neon-purple **Skylab** card that opens your notes at this paper's folder. The Citation Graph builds only when you open its card. Clicking a paper in the sidebar
reopens the tool you left it on; clicking it again, once it is open, brings you back to its cards.
The graph you left is kept in memory.

**Nova**, your AI research assistant (the little astronaut in the corner, since
v9.0.0), is one assistant beside every view: a chat's whole page when no paper
is open, docked beside a paper's cards, Citation Graph, Knowledge Graph or
Reader otherwise (on the right or along the bottom, or popped out as a window
over the view that grows out of the astronaut; ✕ tucks Nova back into the
astronaut, which you can drag anywhere). **Chats own the conversation; views
lend it context.** A paper keeps no chat of its own: Nova talks in the chat you
were last in, and a menu under the panel's title switches chats. The bin beside
that menu expands into **Delete this chat?** before deletion (the last chat,
once you've talked in it, starts over as an empty New chat); the message bar
stays free of a second trash button. Each question
is tagged with where you asked it, General or `<paper> › <tool>`, and the tag is
a link back there; once a chat spans places, its **Showing** menu filters it to
one. Ask about another paper in the exploration and Nova answers from that
paper's view while you stay put (ask to be taught and you go there); ask about
several at once, comparing or connecting them, and Nova reads them side by
side. The
**Knowledge Graph** is a short course on the ideas a paper rests on: the paper
at the centre, the concepts it needs around it. Double-click any concept to
break it down further, click one for a lesson written for this course (opening on a picture of the idea itself, with real images from
your library, papers and the web where they help, each credited, or ⚡ Quick response for the lesson
alone; highlight a passage to **Explain** it with Nova,
**Expand** it into a new concept, or **Chat** about it, attached to
Nova's bar for a question of your own; the lesson's ⋮ menu rewrites it, hides the
concept or deletes it for good, and a red count on a node shows what's hidden
beneath it, back with a double-click), and tick off
what you already know (shift-click or alt-drag to tick off several at once, or 🔍 find concepts
by name and select every match). There's a
3D mode too, and a **Pyramid** view that stacks the course in rows, foundations at the
bottom and the paper on top, fading whatever your check-offs let you skip; a node whose
lesson is being written wears a spinning ring, even with its panel closed. Both graphs keep their legend beside local search: legend entries wrap and
the search field shrinks as the browser narrows or panels open;
on narrow 3D graph panels, ⓘ beside search holds the navigation hints (click away or press Esc to close). Paper citations highlight the current graph; graph icons open or resume that paper's thread
directly (onto its graph if you're on one, onto its cards otherwise). Type **@** and pick another chat from the suggestions (a thread's Citation
Graph or Knowledge Graph conversation, e.g. `@thread[PPO › Knowledge Graph]`) to
bring it into the agent's context. Lectures remain part of their thread's history, including follow-up
questions after a reload. Existing saved sessions migrate lazily when opened.

The **Reader** is the paper itself, from arXiv's HTML render (ar5iv): its
equations typeset, figures that enlarge with their captions, tables,
algorithms and footnotes in place. Hover a citation to see the paper it
cites (title, authors, citations, TL;DR), and click it to keep the card
open: from there you can open that paper, read it, find it in the Citation
Graph (which then offers **Back to reading**), or go to its entry in the
references, marked until you click elsewhere. Once you've started the
paper's Knowledge Graph course, each section shows the concepts from it that
the section builds on, in the margin (or under the heading in a narrow
window), a ✓ on the ones you know; click one for why the paper needs it, the
start of its lesson and a check-off, or read the whole lesson in the
Knowledge Graph and come straight back to your place. Once you've gathered
the paper's **Criticisms**, a criticism the field raised about something the
paper says or does is noted beside that very passage, by its number: hover
the note to light the passage, click a criticism for its summary and a quote
from the paper that raised it, and **Read in Criticisms** opens the card at
it, with **Back to reading** to return. A figure or equation
number jumps to it. The
contents follow along as you read; drag their edge to resize them, or fold
them away to a thin line with the bump on that edge. A **Text / PDF** switch
shows the paper's PDF instead, remembered per paper, and papers with no HTML
render (arXiv couldn't convert them, or they aren't on arXiv but have an
open-access PDF) open straight in it. A paper off arXiv is read from the first
free copy that downloads, among its provider's link and every PDF location
OpenAlex lists for its DOI. The PDF zooms (− and + beside the
switch), its contents are its own bookmarks, else the section headings found
in its text, and the highlight
menu and Nova work on it too, reading the PDF page by page. Highlight any
passage, an equation or part of one included, and choose **Explain**,
**Simplify** or **Chat**: Nova answers from the paper itself, starting with the
section you're in, and searches your library and the web only when a question
reaches past it. An answer lights up
what it's about: the passage you highlighted (in the PDF, exactly where you
dragged, across columns and pages), and any of the paper's words it quotes,
underlined in red, one at a time when you click them. Clicking the answer
goes back to its passage, in either view, and switching views keeps it in
sight. In the PDF Nova also gets a picture of what you highlighted,
so it reads an equation as typeset. For what won't select as text, an
equation, a figure, a table, hold ⌥ (Alt) and drag a box over it and ask
about it the same way. In the PDF Nova sees a picture of the box; in
the text the box takes the whole equations and figures it touches, and
Nova gets their LaTeX and sees the figures themselves. A passage asked
about in one view lights in the other too, by its figure and equation
numbers, and when part of it has no place there a note says so, with the
other view a click away. The ⓘ beside the switch sums up the controls.

**Give Lecture On Paper**, under the authors in the text view (a red note in
the PDF's margin by the title), walks you through the whole paper in eight
to fourteen steps, in its own order. Each step lights the passage it teaches,
in red: the words it quotes, or a whole figure, table, equation or section.
The Reader follows each step as it arrives, and **Back** / **Next** under the
lecture step through it again. Asking in the chat ("walk me through this
paper", "give me a lecture") does the same; anything else is answered. The
steps go quickly over what you've ticked off in the paper's Knowledge Graph
course and slow down on what you're still learning. Scrolled down, the button
over the paper becomes **Back to top**.

**Criticisms** is what the field objected to in the paper: the weaknesses
later papers found, numbered, each quoted word for word from the paper that
raised it, with how many papers raise it, and listed in a contents panel on
the left like the Reader's. Not conference reviews:
they come from the sentences in which later papers cite this one, read from
its most-cited citers when the offline corpus is set up (`astronaut corpus
contexts` builds what it needs), otherwise from its most recent ones, and the
card says which. Open any citing paper as its own thread, or show it in the
Citation Graph: often the paper that names a weakness is the one that fixed it.
From the graph, **Back to Criticisms** returns you to the same place in them.

**Skylab** is where your notes live: the glowing beaker in the sidebar, beside
Library and Settings. Notes are plain **Markdown files in a folder on your
machine**, `~/Documents/Skylab` by default (Settings → General changes it), so
you can open them in Finder or any editor, back them up with your documents,
and keep them after the app is gone. Each exploration gets a folder, and each
paper a folder inside it, made the first time you click that paper's Skylab
card. A folder you rename in Finder is still found. The editor sits beside a
live preview with math typeset as you write (`$x^2$`, `$$…$$`), and notes save
on their own a moment after you stop typing. If a note changes in another
editor while it's open, Skylab asks which version to keep instead of
overwriting it. Deleting sends a note or folder to your system Trash. Skylab
is the first stage of the Lab: notebooks that run code come next.

An enlarged figure covers the middle of the app, never the sidebar or a
docked assistant, so an assistant explaining a figure stays readable beside it.

Long author lists on the paper’s card home, detail panel and Knowledge Graph
panel collapse to an ellipsis, with **Show all authors ▾** and **Show fewer ▴**
controls. The year stays visible, and expanding preserves the complete author
list.

The graph-choice cards keep equal heights when stacked vertically, sized to
the longest description at the current width. The graph-choice cards glow in their blue or gold accent, lift slightly, and
grow on hover or keyboard focus; their icons and rounded squares grow together
a little further. On arrival the paper heading fades up, followed by the cards
in a quick cascade. The General/new-exploration landing also uses a shorter
fade-and-rise entrance. Reduced-motion settings show content immediately and
keep the hover highlight without movement.

The light/dark toggle crossfades the page and animates its icon, respecting
reduced-motion preferences. The helmet has a blue outline in light mode only;
the browser favicon follows the browser’s reported color scheme independently.

It connects to the academic-graph ecosystem **dynamically** — there's no local
corpus of papers to store. The only things kept on disk are a small cache of
the graphs you've looked at, your saved sessions, and the library of sources
you upload (embedded locally; nothing leaves your machine).

**Why it exists.** Curious Astronaut is free software (MIT), built to put research and
self-teaching within reach of anyone who wants to learn something — not to
become a product. It runs on your own machine, and the sources you upload
never leave it. If something with more reach ever does this better, good;
until then this exists, and you can have it.

> **The teacher runs on whichever model you point it at, including free ones.**
> The graph explorer is keyless and free. For the AI teacher, pick a vendor:
> **[Ollama](https://ollama.com)** runs a model on your own machine — no key,
> no signup, no cost, nothing leaving the computer — or **Google AI Studio**
> issues a free-tier key, or use paid **Anthropic** / **OpenAI** if you have
> one. Any OpenAI-compatible server (Groq, OpenRouter, LM Studio) works
> through the OpenAI entry too. It is a **per-agent** choice, so a sensible
> setup runs the lecturer locally and leaves the one agent that needs web
> search on a cloud vendor. See [docs/configuration.md](docs/configuration.md).

```
┌──────────┐  find seed   ┌─────────┐   whole graph      ┌──────────────────┐
│  search  │ ───────────▶ │ backend │ ─── seed/refs/ ──▶ │  Semantic Scholar│
│  (S2+LLM)│  (title/id)  │ (Flask) │     citations      │       — or —      │
└──────────┘              └────┬────┘  (one provider)    │     OpenAlex     │
                               │ /api/graph (thin cache)  └──────────────────┘
                               ▼
                     ┌───────────────────────┐
                     │  React + force graph  │  ← the interactive map you explore
                     └───────────────────────┘
```

**Stack:** Python/Flask + uv · [PydanticAI](https://ai.pydantic.dev) agents on
Claude · React + TypeScript (strict) + Vite + Redux Toolkit ·
[`react-force-graph-2d`](https://github.com/vasturiano/react-force-graph) ·
[OpenAlex](https://openalex.org) (citations) +
[Semantic Scholar Academic Graph API](https://api.semanticscholar.org/api-docs/) ·
[ar5iv](https://ar5iv.org) + pymupdf-mined open-access PDFs for figures/full text ·
[Hugging Face Papers](https://huggingface.co/papers) for code & artifacts ·
sentence-transformers + sqlite-vec for the local library. Runs locally.

---

## Setup

The toolchain (python, uv, nodejs, trivy, gh) is pinned in `.tool-versions` —
[mise](https://mise.jdx.dev) installs it all with `mise install` (mise reads
the asdf-format file and works on Windows and macOS alike). With mise in
place, `bin/setup.bat` (Windows) or `bin/setup.sh` (macOS/Linux) does the full
bootstrap: pinned tools, a full `uv sync` (dev tooling, the notebook
`research` group, and every optional extra), and the frontend install + build.
Without mise, `uv` and `Node.js` installed any other way work fine too.

> **Three capabilities are optional extras**, because they are most of the
> install and a reader who only wants the graph and the teacher needs none of
> them — core is **93 MB** against **1.0 GB** with everything (measured on macOS
> 2026-09-27, fresh installs from PyPI; running the app adds ~30 MB of bytecode
> caches on top):
>
> | Extra | Gives you | Cost |
> | --- | --- | --- |
> | *(core)* | the graph explorer and the AI teacher | 93 MB |
> | `pdf` | figures, tables and algorithm boxes mined from PDFs; the Reader's PDF contents and assistant | +54 MB |
> | `corpus` | the offline Semantic Scholar citations corpus | +44 MB |
> | `sources` | search over your own uploaded books and PDFs | +778 MB |
>
> `bin/setup` installs all of them. To pick: `uv sync --extra pdf`, or
> `pip install 'curious-astronaut[pdf,corpus]'`. Nothing breaks without one — the feature
> says it isn't installed and names the command. See
> [docs/first-run.md](docs/first-run.md).

> **Windows pulls a CUDA build of torch** (~1.8GB, from PyTorch's `cu130`
> index) with the `sources` extra, so the local embedder can use a GPU if you
> have one — PyPI's Windows wheel is CPU-only, and that's the whole difference
> between ~80 and ~1500 chunks/s at ingest. It falls back to CPU on a machine
> without a GPU, and macOS/Linux resolve torch from PyPI as usual. See
> [`sources.embedding.device`](docs/configuration.md).

### 1. Configure

```bash
cp config.example.json config.json
```

All configuration lives in `config.json` (gitignored — it holds your keys; no
environment variables, ever). Every field must be *present* and is validated at
startup by Pydantic, so a malformed value fails fast with a clear message — but
the API-key values may be left blank. For the **full value-by-value reference**
(every tunable, its default, and *why* it's there), see
**[docs/configuration.md](docs/configuration.md)**.

The two **data-source keys are completely optional** — Curious Astronaut explores the graph
fully without them, just on tighter public rate limits. The **Anthropic key is
the one that unlocks the AI teacher** (lectures, research Q&A, library chat); the
graph explorer runs fine without it, but Nova needs it.

- **`providers.s2.api_key`** — **optional.** A free
  [Semantic Scholar API key](https://www.semanticscholar.org/product/api) is
  recommended (the keyless pool is tight), but keyless works.
- **`providers.openalex.api_key`** — **optional.** OpenAlex (the citation
  source) runs keyless on its `mailto` polite pool ($0.10/day of metered search
  — plenty for browsing); a free key at
  [openalex.org/settings/api](https://openalex.org/settings/api) lifts it to
  $1/day. Set `providers.openalex.mailto` to your email either way.
- **`llm.providers`** — **one block per LLM vendor; fill in at least one to
  power the agents.** Four are wired, and two of them cost nothing:
  - **`ollama.base_url`** — **free and local.** Point it at a running
    [Ollama](https://ollama.com) server (normally `http://localhost:11434/v1`,
    keep the `/v1`). No key, no signup, no quota, and the conversation never
    leaves your machine. The one trade: a local model can't search the web, so
    that scout goes quiet rather than inventing sources.
  - **`google.api_key`** — **free tier.** A key from
    [Google AI Studio](https://aistudio.google.com/apikey), quota-limited.
    The free quota covers the **flash** models; the pro ones answer
    `429 RESOURCE_EXHAUSTED`, so pick a `gemini-*-flash*` for each agent.
    A key on a *paid* project with its credits spent fails the same way even
    on flash — if everything 429s, check billing rather than the model name.
  - **`anthropic.api_key`** — paid. A
    [Claude API key](https://console.anthropic.com/settings/keys).
  - **`openai.api_key`** / **`openai.base_url`** — paid at OpenAI, but the
    `base_url` points the same vendor block at **any OpenAI-compatible
    server** (Groq, OpenRouter, Together, LM Studio), several with free tiers.

  Which vendor each agent uses is set per agent in `llm.agents`
  (`"model": "ollama:qwen3:8b"`), so mixing them is normal — and each vendor
  in Settings ▸ Agents ▸ Model Providers has a **"Use for all agents"** button
  that puts the lecturer and researcher on its advanced model and the
  summarizer and scouts on its light one, in one click.

  Settings ▸ Agents ▸ Agent Settings has a tab for each agent, with its
  description, model and tuning controls together. Search reaches across all
  tabs. The lecturer's lecture length uses a minimum/maximum beat slider;
  the Tutor's lesson length is a word-count number field, while its images
  per lesson keep a minimum/maximum slider. The pane's title and tour/close
  controls stay above the scrolling fields.

### 2. Build the frontend & run

**Single-server** (serves the built frontend + API together):

```bash
cd frontend && npm install && npm run build && cd ..
uv run astronaut serve                      # http://127.0.0.1:5000
uv run astronaut serve --port 5050          # ...or another port (--host to expose it)
uv run astronaut --version                  # the installed version
```

**Development** (two terminals, hot-reloading frontend):

```bash
uv run astronaut serve                      # Terminal 1 — API
cd frontend && npm run dev                    # Terminal 2 — http://localhost:5173
```

The Vite dev server proxies `/api/*` to Flask.

---

## Using it

The ⓘ above each chat bar keeps its context and `@` help available, aligned
just before the bar's rounded right end.

1. **Find a paper** — everything starts in the **chat bar**; there is no
   separate search box. Ask a research question and the assistant goes
   looking, or **type `@`** to name a paper: suggestions appear as you type,
   and picking one attaches that exact paper to your message. What happens
   next depends on what you said — the same rule a pasted id has always
   followed, that naming one paper and nothing else is a statement of intent:

   | What you send | What it does |
   | --- | --- |
   | `@` + a paper you picked | lands on that paper's graph |
   | `@` + words nothing matched | searches properly and lists what it found |
   | a question with `@…` in it | answers *from* that paper, leaving your graph alone |
   | an **arXiv id / URL** | goes straight to the graph, no model involved |

   The suggestions arrive in two passes: your **cached papers appear as you
   type** (a local scan — free, offline, no wait), then a real search fills the
   list out when you pause, re-ranked so the paper whose title most nearly *is*
   what you typed leads. While that second pass runs, the panel says which
   phase it is on — *"Searching Semantic Scholar"*, *"Working out which paper
   'dqn' is"* — rather than a bare spinner. So a paper you have never opened
   is still nameable, and one you have seen shows up instantly. (There was a
   **🔍 Find papers** toggle for this until
   v7.18.0. It made the same words mean different things depending on a
   button's state, and it couldn't express "answer from *this* paper" at all.)
   A search streams: cached papers appear immediately (⚡ **opens instantly**
   marks the ones whose whole neighborhood is cached, so a click costs no API
   call), then the scout's finds arrive lookup by lookup with a trace chip
   each. The **Paper filters** popover (on your chats) holds a publication-year window (1800 → now)
   and **fields of study** — hard limits, not hints, and they bind the
   assistant's own paper searches too (though never an `@` lookup: you named
   that paper, so a filter has no business hiding it). Citation links on the graph are never
   filtered.
2. **Read the map** — 🟡 seed · 🔵 references · 🟢 citations.
   (💗 found-by-search too, on a session saved before v7.3.0 — free-text hits
   used to be drawn as edgeless pink dots; now the assistant numbers what it
   finds and you promote a paper onto the graph by clicking its citation.)
   **Every paper that cites the seed is one `citations` relation** — from the
   historic giants to work published this month — and **which of them matters is
   yours to decide** with the year and citation-count sliders, not ours to
   decide with a threshold. (They were two relations, *Field Landmarks* and
   *Latest Publications*, until v7.17.0.)

   Behind that one relation are still **two queries**, because they have to be:
   the most-cited citers come back ranked by citation count (under **OpenAlex**,
   the true all-time top-cited from a sorted `cites:` query; under **Semantic
   Scholar**, the whole citation history when the offline corpus serves it or the
   seed's citer list is fully reachable live — the graph's own note names which
   source is behind them; see
   [docs/citation-coverage.md](docs/citation-coverage.md) for how the two sources
   compare), with **how many to show measured per-seed from the real citer pool**
   (an old classic maps out large, a young hot paper stays tight — the STOP rule
   in `services/graph/budget.py`). A second query runs **per recent year**, and
   it is the only reason recent work appears at all: citation counts measure
   attention *and* elapsed time together, so a paper from this year never
   survives a citation ranking. Its start year is **sized per-seed from fitted
   constants** so an old classic's coverage reaches back to meet its dense
   cluster instead of leaving a gap (see `services/graph/bands.py`). (Every term
   here — *landmark*, *band*, *tail edge*, the sizing rules — is defined once,
   with a worked example, in
   [docs/landmark-vocabulary.md](docs/landmark-vocabulary.md).) Node size =
   citations; thick links = influential citations; turn on the **Surveys**
   chip and surveys and reviews (the field's own overviews) are ringed
   orange, flagged from Semantic Scholar's `Review` type for every provider
   and source. Click a node for
   details (TL;DR, abstract/PDF links, arXiv & Semantic Scholar category
   tags, figures — mined straight from the open-access PDF for journal
   papers, tables and algorithms included — code & artifacts);
   double-click it, or **Explore in a thread** from its panel, to re-seed on it — journal papers included. **Expand any
   paper on the same graph** from its panel: **+ References** brings in every
   paper it cites, **+ Citations** its citers picked the way the seed's are
   (the tau rule over its whole history), and the paper turns pink and moves
   out with them into a cluster of its own (a stream of its own in Timeline),
   with the papers it shares with the seed between. Reclick a hop's green ✓
   to take it back off. LaTeX math (`$…$`) renders throughout — titles,
   abstracts, lecture beats, answers, and figure captions — via KaTeX.
3. **Declutter** — a new graph opens onto the *graph*: the controls sit folded
   to a slim bar (click its header to open them) and no paper is selected until
   you click one. Inside: Force ↔ Timeline layouts (x = publication date), relation
   on/off **filter chips**, a dual-knob **year slider** and a dual-knob
   **citation-count slider** (a log-scale min…max window over the papers on
   screen — a display filter, no re-query), drag-to-pin, focus-on-hover, and
   a **click** centres a paper, opens its detail panel and holds its links
   in focus until you click it again, close the panel, or press Esc (a first
   Esc clears any selection or highlight, the next lets go; point
   at one of the lit papers to see its own links in turn), **Show interconnected links** (Force) to link up
   the papers on screen by their citations to each other, the way Connected
   Papers does, with papers linked only to the seed gathered per relation, and a
   **Refresh** that busts this seed's day-cached snapshot to re-fetch fresh from
   Semantic Scholar. **Hand-pick a scope** with the node selector:
   **alt-drag** a marquee to add papers to the teacher's scope (additive —
   several sweeps build one cluster), **shift-click** to add/remove one, and
   **alt-click** empty (or **Clear**) to reset. Picked papers ring cyan and the
   rest dim (unless a paper's panel is open, whose held focus then owns the dimming);
   drag any ringed paper and the whole selection moves with it, pinned where
   you drop it. The teacher then grounds only in your selection — even papers a
   filter later hides, which stay drawn with a dotted ring. Click the
   **Curious Astronaut** brand anytime to go home. By default the app **sizes each graph
   for you** (how many landmark citers to ship, where the Latest bands start —
   per seed); turn **"Size graphs automatically" off** in Settings ▸ Graph to
   have it ship everything it can and size the bands yourself, and each filter
   chip gains a **count slider** to trim how many of that relation you see.
4. **Learn** (Nova's panel):
   - **Lecture** — a narrated tour of the papers **you have on screen**,
     oldest first, over the graph as you built it (lectures never expand it —
     only the research agent does). Ask for it in the chat bar: *"lecture me
     on these"*. (There was a Lecture button in the panel until v7.21.0, and a
     `/lecture` command until v7.23.0.)
     **What it covers is your choice, not a menu's:**
     filter to the references and you get the story of how the field arrived
     here; keep only recent work and you get the current frontier; alt-drag a
     cluster and it narrates those; scope it to a single paper and it teaches
     that paper in chapters, reading its full text for the real math — **any**
     paper, not just the seed, so learning about something you found no longer
     means re-seeding the graph on it first. Four mode buttons did that carving
     for you until v7.17.0 — and in doing so *overrode* whatever you had
     filtered or selected.
     **What a turn is about follows one rule, for lectures and questions
     alike:** what your message asks for, else your hand-picked selection,
     else what your filters show. So the **filter chips** (the seed included
     — it has its own chip), the **year range**, the **citation window** and
     the per-chip count sliders set the *default* — narrow the view and
     "lecture me on these" or "which of these used dropout?" covers what's
     left. A selection outranks them (a picked paper a slider later hides
     stays in scope and stays drawn, dotted). And **the message outranks
     both** — *"lecture me on the references"*, *"what do the citations say
     about entropy?"*, *"on the seed"*, *"on the Bekenstein paper and Hawking
     1975"*, *"what does Hawking 1975 argue?"*, *"lecture me on the whole
     graph"* (the lot, past every filter), plus a period on top of any of
     those — *"the references from the 2010s"*, *"the last five years"* (a
     period also bounds what the researcher goes looking for that turn).
     Those papers become the selection — ringed, drawn even if a chip or
     slider hides them, narrated or answered over — and stay selected
     afterwards, exactly as if you'd marqueed them (Esc clears). Each reply
     says what it was scoped to (*"Scoped to the references, 2010–2019 · 12
     papers"*). A bare period (*"the papers between 2016 and 2017"*) narrows
     what you were already looking at rather than reaching past the year
     slider. A message that asks for papers the graph doesn't have says so
     instead of quietly answering over everything. When a lecture finishes
     the whole of it stays lit (click its bubble any time to light it again,
     Esc to clear).
     **One choice the scope can't make for you, so your words make it:**
     say *history* — *"the story of"*, *"how we got here"* — and the papers
     are told as a chronological arc; otherwise they are grouped into their
     key themes. Summary is the default because a chronological arc is a
     strong claim to make about an arbitrary selection.
     The lecture is nudged to span the whole publication history it is given —
     both ends, not just the oldest, most-cited papers. Length is tunable
     (`min_beats`/`max_beats` in the lecturer's config `extras`, default 7–12).
     **The lecture arrives as a reply in the conversation**, beats and all,
     behind its own caret — open when it lands, folding itself when the next
     lecture arrives, so a conversation with four lectures in it stays
     readable. Beats light up their papers and carry the papers' **real
     figures** inline — click to enlarge. Click a beat and **Back** / **Next**
     appear under it, to step through the lecture one beat at a time; Esc
     clears the lit beat.
     So the docked panel is one thing: the conversation, with the **Model**
     picker (pick which model answers in this chat; Settings keeps the default)
     and the 📚 Library filters icon inside its bar. Every answer carries a
     **response timer** at its top right: a running clock while it's on its
     way, then a dimmed clock and duration, in whole seconds. ⚡ Quick response
     preserves the original start time, so the duration includes the full wait.
     Its muted label and colored bolt appear immediately beside the clock, with
     “Answered from the model’s own knowledge.” in the tooltip. General and
     Citation Graph quick answers retain “Answered as a question” and the
     completed answer’s “Lecture on it instead” action. Every chat bar
     underlines typos with the browser’s own spellcheck, never rewriting what
     you typed, and a ✎ on **any question you typed** edits it and sends it
     again, even mid-answer: as in ChatGPT, everything after the edited
     question goes and the chat picks up from there. A quoted passage or a
     button’s message (a lecture, Explain) isn’t editable. Over a graph the assistant works from the graph and
     grows it along citations rather than searching for papers, so the paper
     filters stay on your chats. It was a stack of two folding
     sections from v7.10.0, a **Lecture** section above a **Chat** one, which
     was itself a fix for an older shape where the two took turns and asking a
     question tucked away the lecture you were reading.
     **You don't have to say "lecture".** *"Summarize these papers for me"*,
     *"what's the story here?"* — the lecturer answers just the same (the
     last of those arrives framed as history, because that is what it asked
     for). The composer works out which assistant you meant: phrasings that
     name a lecture outright and point at nothing in particular are matched
     outright, and anything less obvious — including *which* papers — is
     settled by a quick classifier: *"summarize this"* is a question about
     the paper you have open, *"summarize these papers"* is a lecture, and
     no pattern tells those apart. Every turn it guessed on says which
     assistant answered and offers the other in a click, so a wrong guess
     costs one line rather than a re-typed question.
   - **Ask** — the upward chevron in each chat bar sends your question. The research agent answers grounded in what it actually
     reads, streaming its tool steps live (read / expand / search the
     literature / search the web / search your sources / show a figure). It
     consults **every source it has** before it commits to an answer — it
     can't know which one holds it until it looks, and an answer written from
     memory over the textbook you uploaded is the failure that matters. The
     sources also feed each other: the web names things (a chip, a model, a
     lab result) and the literature indexes them, so a web finding sends the
     agent back after **the paper behind the announcement** — the one thing of
     the two you can seed a whole graph on. Answers render in full **Markdown + math**,
     and their inline `[n]` citations are **clickable** — click one to spotlight
     that paper on the graph, click it again to clear. (Lecture beats cite the
     same way.) A tiny glyph on each chip says which click you're about to
     make: **one node lit** spotlights a paper already on the canvas, **three
     nodes wired together** builds that paper's own graph. Answers also cite their whole grounding set — click the bubble
     to re-light them all. A claim drawn from **your own uploaded sources** is
     attributed with its real title and page, resolved server-side rather than
     written out by the model; when it's a PDF you uploaded, clicking the
     citation opens it at that page in a new tab, and when it's a web page you
     added by URL, it opens that page.
     Underneath each answer, a line says what actually grounded it — which of
     your sources, which papers, how much of the web — computed from what the
     agent did, not from what it claims. When nothing grounded it, it says that too: Curious Astronaut grounds
     answers in real material, and is honest when it can't. A lecture gets the
     same line, saying how many papers it narrated.
     **And a turn tells you which graph it came from, once that stops being
     obvious.** The conversation survives a graph load — seed something new and
     your questions come with you — so a transcript can hold turns about
     several different graphs at once. Those older turns quietly go inert:
     their citations grey out, because the papers they point at are no longer
     loaded. So any turn answered over a graph other than the one you are
     looking at says *"From the “…” graph"* at the top, which is the difference
     between a dead link and an answer that explains itself.
   - **No paper open? Then Nova *is* the page.** Curious Astronaut opens on a
     centred chat bar — no graph and no uploaded library required — and the
     same agent answers seedless, searching your library through its tools
     rather than being handed passages, so a greeting stays a greeting and a
     real question gets looked up first. Its citations are the way *in*:
     clicking one **maps that paper** — builds its graph, with nothing selected
     on it — and the conversation comes with you rather than being cleared, so a
     survey answer is a doorway into the graph instead of a list of links out
     to someone else's site. When a paper opens the chat docks beside it (and
     the astronaut at the top-right of the canvas brings it back) without
     dropping the conversation or your place in it.
5. **Your sources** (📚) — drop in PDFs (parallel, with live embedding
   progress) or paste URLs; scope any conversation to a subset of them.
6. **Explorations** — every sitting saves itself, so there is no Save button:
   ask a question and it appears in the rail, named after what you asked, kept
   up to date as you work. The latest conversation sits at the top: asking a
   question slides its exploration up there, while just opening one leaves it
   in place. Leave an answer running and start another
   exploration — it keeps going in the background and is waiting when you come
   back. With the sidebar collapsed, the **Explorations** bubble opens the
   expandable list of explorations, chats and papers in a compact modal. Select
   a thread to resume it; Escape or a click outside closes the list.
7. **Lost?** Hit **Help** (the **?** at the foot of the side rail) for a guided coach-mark tour — it auto-runs
   once on first launch (the search surface) and once more on your first graph
   (the graph tools), spotlighting one control at a time; the bubble's title
   doubles as a jump select that skips straight to whichever tip you came
   back for.

---

## The codebase

The rewrite's first principle: **every package documents itself**. Start at
any folder's `README.md` — e.g. `src/curious_astronaut/agents/` (the two tiers —
orchestrators that own an outcome, workers that own one source each — plus
the event protocol and the streaming bridge), `services/sources/` (hybrid retrieval:
FTS5 + vectors + RRF), `frontend/src/README.md` (the render-tree map), or
`frontend/src/store/` (what earns a Redux slice and what stays local).

Quality gates: `uv run nox` runs the whole repo's — pre-commit hooks (file
hygiene; ruff incl. Google-style docstring rules; a repo-local
no-single-letter-identifiers AST check, notebooks included; pydoclint for
Args/Returns completeness; the frontend's prettier + oxlint incl. JSDoc
completeness and `id-length`, the frontend half of that same naming rule),
strict mypy, pytest (`test/`, 669 offline tests), and Vitest
(`frontend/test/`, offline too) — plus `cd frontend && npm run build`
(strict tsc + Vite) for the type/build check.

All of that also runs in CI (`.github/workflows/ci.yml`) on every push to
`main`, across `ubuntu-latest` and `windows-latest`. CI installs the pinned
toolchain from `.tool-versions` with mise, so it runs the *same* python / uv /
node / trivy the developer machines do — and because Trivy is genuinely on
PATH there, the security scan actually runs rather than skipping. It reuses
`bin/setup.sh` rather than restating it, with `CA_SKIP_TORCH=1`, which
drops the `sources` extra: nothing in the gate needs torch, and skipping it
avoids dragging the 37 Linux CUDA packages into every run (1.0 GB → 304 MB).
The `pdf` and `corpus` extras *are* installed there — those tests build real
PDFs and query real Parquet. A second workflow (`release.yml`) fires on
`v*` tags: it fails if the tag and `pyproject.toml`'s version disagree, then
builds the frontend, builds the sdist and wheel, verifies the artifacts carry
the bundled SPA and no local state, and publishes to TestPyPI and then PyPI via
trusted publishing (no stored token). The release runbook — including how to
rehearse without publishing — is [docs/releasing.md](docs/releasing.md).

For the project's direction and past, two living docs sit beside the code:
**[OnePager.md](OnePager.md)** (the vision, the full feature stack, and the
open backlog) and **[docs/history.md](docs/history.md)** (the complete shipped
record, version by version).

Lecture replies align their scope and routing labels with the response timer
in one header row; long labels wrap without crowding the clock or narrowing
the lecture beats.

The chat model picker keeps its model list within a compact 180px scrolling
area (smaller when the window needs it), with its heading and Settings default
option always above the list.
