# Curious Astronaut — One-Pager

> **Status:** v10.43.2 · living document · MIT-licensed · on PyPI as
> `curious-astronaut` (`pip install curious-astronaut`, then `astronaut
> serve`). The core loop has shipped: the provider-selectable citation graph
> (Semantic Scholar or OpenAlex, with an optional offline S2 citations corpus
> for honest all-history landmarks), the Knowledge Graph's prerequisite
> course (by concepts, or by a document's own chapters and sections, each
> summarized whole with its own figures; concepts ranked from foundational
> to advanced; lessons can end with YouTube
> videos), the Reader (a paper's PDF with citations that resolve to real
> papers), **Frontier** (a paper's newest citers, and related new work
> that didn't cite it, as a sortable table with TL;DRs and a streamed
> briefing whose themes filter it, plus the open questions those papers
> name in their own limitations and future work, and dated news from the
> web about its field), and **Nova**, the one assistant behind every view (lectures,
> grounded Q&A, and an agentic researcher with graph- and library-reach, on
> any of four LLM vendors including keyless local Ollama). Around them: the
> local semantic library (managed in its Library modal, each source added
> to the explorations that read it, with its own home there, since v10.7.0), **Skylab** (notes and Python notebooks on your Jupyter server,
> which Nova can edit and run), **Skills** (the reader's own Markdown
> instructions for how Nova answers them), saved sessions & workspaces, a first-run
> setup that leaves a working app even with no AI model, and an in-app
> settings modal — with light/dark theming and per-request graph sizing
> (adaptive or user-tuned).
>
> This file holds the product vision and the working roadmap — the **Backlog**
> below is the open work. The full shipped history (every item's story +
> version tag) lives in [docs/history/](docs/history/README.md); the notable-bugs
> log in [docs/bugs/](docs/bugs/README.md); the per-version chronology in git tags.
> Keep all three current as phases ship.

---

## Vision

**Curious Astronaut** turns a research paper into something explorable and puts
an AI teacher beside it. Drop in a paper (say *Attention Is All You Need*) and it
renders a **Connected-Papers-style interactive graph** of how it links to the
literature — the papers it built on, the papers it spawned, and its nearest
neighbors by meaning. Then hit **"Teach me how we got here"** and Claude narrates
the *history and intuition* of the field — the problem each seminal paper solved,
why it mattered, how each idea made the next possible — **while the graph lights
up node-by-node in sync with the story.** And like any good teacher, it takes
questions: **interrupt and ask a follow-up**, and it answers grounded in the
papers on screen, highlighting the nodes it draws from. It's the storytelling
magic of NotebookLM (narrative and a teacher's voice), self-hosted and
model-driven, married to an interactive citation graph NotebookLM never had.

### Why it exists — and what that means for this list

**Curious Astronaut is not a business, and is not trying to become one** (Patrick,
2026-08-16). It is three things: a tool its author actually uses, a real
research vehicle (the citation-coverage and landmark-selection work in
[docs/citation-coverage.md](docs/citation-coverage.md) and
[docs/landmark-vocabulary.md](docs/landmark-vocabulary.md)), and an
open-source attempt to put research and self-teaching in reach of **anyone**
who wants to learn something.

That inverts the usual risk model, and the inversion is the reason this
section exists. A competitor with more reach shipping something similar is
the mission *succeeding*, not the project dying — so **"is this feature
unique?" is not a question worth asking here.** The threats that are real are
**cost, installability, and discoverability**: a person who cannot afford an
API key, cannot get past the setup script, or never finds the project is a
person the app failed. Weight the Backlog accordingly — see **Reach & access**,
deliberately placed first.

*(A competitive sweep on 2026-08-16 confirmed the landscape this assumes:
Connected Papers still ships no LLM layer at all; Litmaps acquired
ResearchRabbit in 2025 and both remain visualizers; Ai2's Asta shipped
agentic search with neither a citation-graph UI nor user-document grounding;
NotebookLM maps your uploaded sources, never the literature's citation
structure. The graph-as-retrieval-scope binding and the your-library +
live-graph mix were not found elsewhere. Nothing here depends on that staying
true.)*

*(Re-swept 2026-10-25, after the Reader's stages 4–7 shipped. Mostly
third-party sources; nobody has closed the gap. **SpatialRead** is unchanged
in shape: canvas of Explain/Simplify/Expand nodes, figure screenshots, BYOK
or Ollama, and experimental "Teaching Assistant / Critical Peer Reviewer /
Industry Translator" agents. It is free for Ollama, with a $99 lifetime
license (often $49) for cloud models. Its site claims no citation
resolution, no citation graph and no prerequisite model, so the Reader's
`[12]` → real paper and Knowledge Graph margin notes remain ours alone.
**NotebookLM** was rebranded **Gemini Notebook** on 2026-07-16 (per
Wikipedia) and added study features (interactive learning overviews,
quizzes, cinematic video overviews), but it is still grounded in uploaded
sources, not the literature's citation structure. **Asta** shows no
graph UI in any official note; a 2026-06 study (arXiv 2606.08301) found its
cited references unstable across runs. **Google Scholar Labs** (AI search,
2025-11) is still a limited experiment: summaries under ranked results,
five questions a session. **ResearchRabbit / Litmaps / Connected Papers** are
still visualizers (RR's help center says no LLMs in its recommendations;
paid tiers ~$10/mo). **MyLens's** own site now advertises an MCP inbound
route, which a rival disputes, so it is still unverified. No product
combining a citation graph, a prerequisite model and a tutor turned up; the
nearest is SciSpace Copilot, a reading tutor with no graph.)*

*(Re-swept 2026-12-15, at v9.58.0, after Nova, Skylab and keyless
first-run shipped. Mostly third-party sources again; still no product
combining a citation graph, a prerequisite model and a tutor. **Connected
Papers / Litmaps / ResearchRabbit**: nothing new found; still visualizers.
**Asta** launched Theorizer (2026-11-19, open-sourced) and AstaBrief, an 8B
open-weights model behind its Fast mode (2026-10); still no graph UI.
**NotebookLM / Gemini Notebook** reportedly moved to Gemini 3.5 and added
cloud code execution and autonomous source-finding (blogs only, no official
note found), so its sandbox now brushes against Skylab's, but it is still
grounded in uploads, not citation structure. **Elicit**'s Research Agent now
monitors for new evidence on a schedule. **Google Scholar Labs** and
**SpatialRead**: nothing found since the last sweep. The new pattern is
**reach through other people's assistants**: **Scite** added a
citation-graph tool to its MCP server (agents walk references back and
citers forward, edges tagged supporting / contrasting / mentioning),
**Undermind** advertises connections for external agents such as Claude and
ChatGPT, and **alphaXiv** shipped a Claude Skill for structured paper
overviews. That bears on discoverability, a threat this section names as
real, not on uniqueness.)*

We **leave the storage to the ecosystem** (Semantic Scholar / OpenAlex / arXiv)
and connect dynamically — no mandatory local corpus, just a thin cache of the AI
artifacts we generate. (One deliberate exception since v5.4.0: an **optional**
offline copy of S2's bulk citation data, for the all-history landmark rankings
the live API can't serve.)

---

## The layered feature stack

Presented in build order. `[core]` = part of the v1.0 experience; `[flag]` =
optional, behind a key.

1. **Citation graph** `[core]` — the structural map. Nodes = papers; edges =
   references / citations / similarity. Built on **Semantic Scholar** (the same
   data backbone Connected Papers uses). Color by year, size by citation count,
   edge weight by similarity. Click to expand a node's neighborhood.

2. **AI teacher — "how we got here"** `[core]` — Claude generates a chronological
   lecture over a paper's lineage: ordered beats, each tied to a node, explaining
   intuition and significance. The **graph is the synchronized visual** — nodes
   highlight as the narrative advances. Secondary modes: *explain this paper's
   intuition*, *bridge these two topics*.

3. **Ask the teacher — Q&A** `[core]` — interrupt the lecture and ask follow-ups
   ("why did attention replace RNNs?", "how does this node differ from that
   one?"). Claude answers **grounded in the papers currently on the graph** — the
   visible neighborhood is the retrieval scope, so no separate vector store is
   needed — and **highlights the nodes it cites**, keeping every answer anchored
   to the map. Conversational, so you can go back and forth; questions that reach
   past the neighborhood expand the graph or pull that paper from S2 on demand.

4. **Knowledge Graph — a short course on a paper's prerequisites** `[core]`
   — a second tool beside the Citation Graph, on the same seed paper. The paper
   sits at the centre of a graph you grow one item at a time into **the ideas
   you need to know to understand it**. Each concept can be broken down
   further — DQN → Q-learning → Bellman equations → … → eigenvectors, as deep
   as you care to go — and a concept two items need is one node. Check off
   what you already know and that part of the course is skipped. The
   unchecked nodes, ordered prerequisites-first, are **the course**, with a
   lesson at each stop that cites the paper's real references and, later,
   interactive visuals built on the fly. *(Replaced the plain concept mindmap, 2026-10-06 — a mindmap
   over your own sources is NotebookLM's feature; this one answers a
   different question: not "what does the paper say" but "what do I need
   first".)*

5. **Slides from the lecture** `[core]` — a deck generated **by the agent crew
   we already run**, from the lecture beats it already writes, embedding the
   **papers' own figures** we already mine out of the open-access PDFs. No
   third-party media API and no subscription: three things that exist,
   composed. *(Replaced the AutoContent API plan, 2026-08-16 — see below.)*

6. **Bridge two topics** `[core]` — the surviving half of the old concept
   mindmap: cross-linking two fields with no citation edge between them (e.g.
   astrophysics ↔ reinforcement learning). Pure reasoning, rendered in the
   same graph library.

**Retired 2026-08-16 — ~~audio lecture~~ (Podcastfy + Edge TTS / ElevenLabs)
and ~~polished media~~ (AutoContent API decks, infographics, video).**
NotebookLM now ships audio overviews you can interrupt with questions,
one-click decks and auto-infographics, all free. Building a worse version of a
free Google feature serves nobody, and it was never the interesting part of
Curious Astronaut. One factual blocker to know if anyone revives the audio half:
**Anthropic has no TTS** — the model writes the script (the lecturer already
does), but speech needs a separate vendor regardless, which is exactly what
the Podcastfy/Edge TTS line always was, so "just use our LLM provider" does
not work. What survives is the slides item above, which reuses the
figure-mining work instead of paying for generated graphics. Kept here rather
than deleted so the plan doesn't get re-proposed.
---

## Data & tech

- **Academic graph:** two interchangeable providers, chosen per graph in the
  header — [Semantic Scholar](https://api.semanticscholar.org/api-docs/)
  (arXiv-native ids, SPECTER2 embeddings, `tldr` summaries; ~1 req/sec on the
  free key) and [OpenAlex](https://docs.openalex.org/) (server-sorted `cites:`
  queries — true top-cited landmarks). See
  [docs/citation-coverage.md](docs/citation-coverage.md) for each one's honest
  limits.
- **Offline S2 citations corpus (optional):** the bulk Datasets releases
  (papers + 2.4B citation edges) ingested via DuckDB → Parquet — citations
  hash-partitioned, papers clustered by `corpusid`, citer queries two-phase
  (`integrations/semantic_scholar/corpus/`, `astronaut corpus` CLI; hundreds of GB,
  on its own drive outside the repo). Serves the all-history landmark rankings
  the live S2 endpoint can't; builds fall back to the live path automatically.
- **Seed discovery:** provider-native paper search (S2 relevance search /
  OpenAlex `search=`) with LLM query expansion, served cache-first from local
  snapshots.
- **Graph renderer:** [`react-force-graph-2d`](https://github.com/vasturiano/react-force-graph)
  (canvas force-directed with custom node painting; Force ↔ Timeline layouts).
  Sigma.js + graphology remains the fallback if we ever need very large graphs.
- **AI teacher:** a **PydanticAI agent crew** (librarian /
  lecturer / researcher behind a deterministic orchestrator), streaming
  end-to-end over SSE. Each agent picks its own vendor — Anthropic, OpenAI
  (or any OpenAI-compatible endpoint), Google, or local **Ollama** — so the
  teacher no longer requires a paid key (v7.13.0; see
  [docs/history/](docs/history/README.md)).
- **Local library (bring-your-own sources):** PDFs/URLs chunked and embedded
  **locally** (sentence-transformers + sqlite-vec, hybrid FTS5+vector
  retrieval via RRF) — copyrighted books never leave the machine.
- **Slides (roadmap):** generated by the existing agent crew from lecture beats
  + the figures already mined from open-access PDFs — no new vendor.
  *(Audio via Podcastfy/Edge TTS and the AutoContent API media tier were both
  retired 2026-08-16; see the feature stack.)*
- **Storage:** SQLite in `data/` for the day-TTL cache, saved sessions, and
  the library index — plus the optional Parquet corpus above. All gitignored.

---

## Backlog — not yet shipped

> Open work only, grouped by theme. When an item ships, its entry moves — full
> story, version tag and all — into its own file in
> [docs/history/](docs/history/README.md), filed by theme, so this list stays
> the honest to-do surface. New ideas arrive through the `todos.md` inbox and
> get filed here.
>
> **Theme order is priority order as of 2026-08-16.** *Reach & access* sits
> first on purpose: per "Why it exists" above, an item that lets more people
> in outranks an item that makes the tool cleverer for the one person who
> already has it running. The rest of the themes are unordered among
> themselves.

### Reach & access

> The mission-critical theme (see [Why it exists](#why-it-exists--and-what-that-means-for-this-list)).
> Everything here is about somebody who cannot currently use Curious Astronaut at all —
> because of cost, because of setup, or because they never found it. None of
> these are hard problems. They are just the ones that were never prioritized,
> because the backlog was implicitly sorted by what was interesting to build.

- [ ] **Make first-run possible for someone who is not a developer** — today
      the path to a running Curious Astronaut is: install mise, run a setup script that
      wants Python 3.14 / uv / Node / trivy, `uv sync --all-groups`, `npm
      install && npm run build`, hand-copy `config.example.json` to
      `config.json`, then find and paste API keys. Every one of those steps is
      reasonable for the person who wrote them and a wall for a student who
      just wants to learn something. **This is a reach problem wearing the
      costume of a polish problem.**

      **Scoped 2026-08-28 in [docs/first-run.md](docs/first-run.md) — read it
      before building.** The measurement there reframed the ticket: the install
      was 1.0 GB where the core app needs 83 MB of it, because every optional
      capability (library-source embeddings, PDF mining, the S2 corpus) was a
      mandatory dependency.

      **Step one shipped in v7.15.0** — those three capabilities are now
      `[project.optional-dependencies]`, so a core install is 83 MB (see
      [docs/history/](docs/history/README.md)). That was the pure-subtraction step
      every distribution shape needed first. **Step two shipped in v8.1.0** — the
      `FileNotFoundError: …/lib/python3.14/config.example.json` that a
      non-editable `pip install .` used to die on is fixed: `PROJECT_ROOT` now
      resolves two ways, repo root in a checkout and a `platformdirs` per-user
      dir once installed, and the built frontend ships inside the wheel. So
      **`pip install curious-astronaut` + `astronaut serve` already works** —
      what is left of this ticket is everything that isn't Python packaging.
      Note this also corrects one assumption below — a missing `config.json` is
      **already** created from the example, so neither a fresh checkout nor an
      install needs a config step.

      **Step three shipped in v9.45.0** — the guided first-run: a setup
      modal on first launch takes the data and AI keys (or an Ollama URL),
      every one optional, and an install with no AI model is now a working
      app (search, the Citation Graph, the Reader, Skylab) rather than one
      whose every feature fails (see [docs/history/](docs/history/README.md)).
      What is left is the no-Python path below. **A Docker image shipped in
      v9.84.0** (`Dockerfile`, [docs/docker.md](docs/docker.md)): it needs
      no Python, but it does need Docker and a clone until the image is
      published (see the ticket below).

      **The options, kept here in summary:** A **Docker image** is the
      obvious one (a single `docker run`, no toolchain at all) and its cost is
      the torch/CUDA question the README already documents plus image size. A
      **prebuilt release artifact** is cheaper but still assumes Python — and
      it is *done*: 8.3.0 is on PyPI (2026-09-27), so `pip install
      curious-astronaut` is a real one-liner for anyone who has Python. A
      **guided first-run** that writes `config.json` for you, rather than
      requiring a hand-edit, is small and helps regardless of which of the
      other two wins. Note the config step is the one that *must* be solved
      either way: `config.py` is `extra="forbid"`, so a hand-copied file that
      drifts fails startup with a stack trace — the worst possible first
      impression. (The provider work this was sequenced behind shipped in
      v7.13.0, so a one-command install no longer has to end at a paid API
      key — a guided first-run should offer the keyless Ollama path.)
      *(Filed 2026-08-16.)*

- [ ] **Read API keys from environment variables, so ECS can supply them**
      (Patrick, 2026-12-20; follow-up to the Docker image, v9.84.0) — keys
      live only in `config.json` today; nothing reads them from the
      environment. On ECS that means entering them in the setup modal once and
      keeping them in `config.json` on EFS, when the standard AWS shape is
      task secrets from Secrets Manager arriving as environment variables. To
      settle while building:
      - **Which variables.** The vendors' own names (`ANTHROPIC_API_KEY`,
        `OPENAI_API_KEY`, `S2_API_KEY`, …) are what people already set;
        `CLAUDE.md`'s caveats still name them, from before keys moved into
        `config.json`.
      - **Precedence and saving.** An environment key should win over the
        file, and a save from Settings must not write it into `config.json`
        (or the secret ends up on disk after all). Settings should show the
        key as set by the environment, read-only.
      - **Keyless and first-run logic** (`configured`, `agent_ready`, the
        setup modal) must count an environment key as configured, or a
        deployed copy greets its owner with the setup modal.
      - **Skylab's kernel must not inherit them.** Notebooks run as child
        processes of the app, so scrub these variables from the kernel's
        environment (today no `*KEY*` variable reaches it; keep that true).

- [ ] **Publish the Docker image, so people `docker pull` instead of
      building** (Patrick, 2026-12-20; follow-up to v9.84.0) — the image is
      built from a clone today (`docker build -t curious-astronaut .`). Push
      it from `release.yml` on each `v*` tag, alongside PyPI, most likely to
      the GitHub Container Registry (`ghcr.io/patrickjames0132/curious-astronaut`,
      free for a public repo, authenticated by the workflow's own
      `GITHUB_TOKEN`, so nothing secret is stored). To settle: **both CPU
      architectures** (`linux/amd64` and `linux/arm64`, via buildx, so it runs
      on Apple Silicon and Graviton alike); tags (`9.84.0` and `latest`);
      whether a failed image push should block the release or only report,
      given the PyPI upload can't be undone; and the README's Docker section
      switching from `docker build` to `docker pull`. Then `docs/docker.md`'s
      ECR steps can pull from there rather than build locally.

- [ ] **A mobile app: iOS first, then Android** (Patrick, 2026-12-30) —
      Curious Astronaut on a phone or tablet, from the App Store and later
      Google Play. Not scoped yet; what follows is suggested, not settled.

      **The question that decides everything else is where the backend
      runs.** The app is a Python server with a browser frontend, and a phone
      has no `astronaut serve`. Three shapes:
      - **A companion to your own copy**: the phone app connects to Curious
        Astronaut running on your computer or in your own cloud. The least
        new backend, but it needs a login, which the app doesn't have today,
        and it reaches only people who already have it running.
      - **A hosted backend**: the most reach, and the most work: accounts,
        per-user data, and the cost of strangers' tokens (see "Nowhere to try
        it" below). Tied to the paid hosted version being weighed.
      - **Everything on the phone**: nothing to host, but the Python backend
        and its compiled dependencies would have to run on iOS or be
        rewritten. Needs a spike before anyone believes it.

      **To settle after that:**
      - **Wrap the React frontend or write native screens.** A wrapper (such
        as Capacitor) reuses the frontend and covers Android with the same
        code. Check Apple's rule against apps that are only a wrapped website.
      - **Touch and small screens.** The layout assumes a wide window, and
        several gestures use modifier keys or hover. "Responsive layout + a
        collapsible icon side rail" (UI & rendering polish) comes first
        whichever shape wins, and helps the browser version too.
      - **What a phone version includes.** Reading, lessons and asking Nova
        suit a phone; Skylab and the largest graphs may not.
      - **Store costs and rules**: a paid Apple developer account, review,
        and the in-app purchase rules if there is ever a subscription.

- [ ] **A desktop app: macOS and Windows** (Patrick, 2026-12-30) — download
      it, open it, and it runs in its own window: no Python, terminal or
      Docker. This is the no-Python path still missing from "Make first-run
      possible for someone who is not a developer" above. Not scoped yet;
      what follows is suggested, not settled.

      **Much closer than mobile, because the pieces exist**: the wheel
      carries the built frontend, an installed copy keeps its state in a
      per-user folder (v8.1.0), and the first-run setup asks for keys
      (v9.45.0). What's new is a window, a bundled Python and an installer.

      **To settle:**
      - **The shell**: pywebview (Python, small, uses the system's web view),
        Tauri (small, adds Rust, runs the backend beside it) or Electron
        (large, but the same Chromium everywhere). The system web views are
        WebKit on macOS and Edge's on Windows, so try the graph canvas, 3D
        mode and the Reader in them before choosing.
      - **What's in the download.** Core was 93 MB installed against 1.0 GB
        with every extra ([docs/first-run.md](docs/first-run.md)), nearly all
        of it torch. Start without `sources` and decide how a reader adds it
        later, since a bundled app has no `pip`.
      - **PyMuPDF is AGPL.** It's an optional extra today; putting it inside
        an installer means distributing it ourselves. Settle that, and record
        it in [docs/licensing.md](docs/licensing.md), before bundling `pdf`.
      - **Signing**: Apple notarization and a Windows certificate, or the
        first launch is a security warning. Both cost money.
      - **Updates**: releases are frequent, so it needs to update itself or
        at least say a new version is out.
      - **Running the backend**: pick a free port, stop the server when the
        window closes, and handle a second launch.
      - **Releases**: `release.yml` would build on macOS and Windows runners
        for each `v*` tag and attach the installers to the GitHub Release.

- [ ] **Nowhere to try it, and nowhere that explains it** — Curious Astronaut is public on
      GitHub with a thorough README, and that reaches developers who already
      read READMEs. It reaches nobody else. There is **no demo, no screenshot,
      no recording, and no hosted instance** — so the only way to find out
      whether the graph-plus-teacher idea is any good is to install it, which
      is the thing the ticket above says is hard. An open-source project that
      nobody can evaluate serves the same number of learners as a private one.

      **The cheap end is disproportionately effective and should come first:**
      screenshots and a short screen recording in the README, showing a lecture
      playing while the graph lights up node-by-node. That is the single most
      convincing thing the app does and it is currently described only in prose.
      **A hosted instance is the expensive end** and carries a real problem
      worth stating before anyone tries: the teacher needs an API key, so a
      public demo means *paying for strangers' tokens*, with no rate-limit
      story and an obvious abuse surface. Options if it's ever wanted:
      bring-your-own-key in the browser, a graph-only demo with the teacher
      disabled (the explorer is already keyless and it demos well), or a
      recorded walkthrough that costs nothing to serve. The recording is
      probably the honest answer. *(Filed 2026-08-16.)*

      One more thing a hosted instance would unlock: a **remote MCP
      connector**, so Claude and ChatGPT users could call the graph,
      landmarks and Knowledge Graph from their own assistant, on their own
      subscription — the reach route Scite, Undermind and alphaXiv took
      (see the 2026-12-15 sweep under Vision). Not worth building on its
      own: ChatGPT and Claude's web/mobile apps take only remote
      connectors, and a local one reaches only people who already ran
      `pip install`, who can just run `astronaut serve`. *(Noted
      2026-12-16.)*

- [ ] **Say what the app is on the home page** — the landing surface is the
      astronaut picture, "What do you want to explore?" and the composer.
      That's inviting if you already know what Curious Astronaut does, and
      says nothing if you don't: a first-time visitor isn't told that it
      draws a citation and similarity graph from Semantic Scholar, or that
      the assistant can teach a field's history and answer from your own
      sources. The sibling of the ticket above, but **inside the app** and
      free to build. It's the first thing anyone who does get it installed
      will see. Keep it short (a line or two under the greeting, or a few
      "try this" prompts that show by example) so the empty landing stays
      calm, and make it disappear once a conversation starts, like the
      greeting does. Start from the `landing` branch of the empty-chat
      render in `frontend/src/teacher/Teacher.tsx` (`.landing-greeting`) and
      its styles in `teacher/teacher.css`; the theme-switch replay effect
      there animates `.landing-hero` and `.landing-greeting`, so a new
      element should join it. Mind the in-app help rule: the tour's first
      step may already say some of this. *(Patrick, filed 2026-10-06.)*

      **First attempt, reverted 2026-10-06:** a paragraph under the greeting,
      Asta-style (bold pitch, plain detail). Patrick: the page looked better
      without it, because the landing works by being quiet. So the
      description should live *off* the landing surface. Options on the
      table, in order of preference: (1) a welcome step at the start of the
      home tour, which auto-runs on first launch, the exact moment and
      audience; (2) a muted "What is this?" link under the bar that opens
      it in a popover (and could later hold example queries); (3) a
      one-line tagline under the rail wordmark (now helmet + Fredoka,
      v8.12.0 — a tagline would sit under it); (4) not the placeholder, which already teaches `@`. 1+2
      pair well. Copy from the attempt: **"A map of any research field,
      with a guide who knows its history."** Curious Astronaut draws the
      citation graph around a paper from Semantic Scholar or OpenAlex. Its
      assistant answers from those papers and from your own books and PDFs,
      citing each, or lectures on how the field got where it is.

### Teacher & agent reach

- [ ] **The reroute-to-lecture correction should keep the framing the reader
      asked for** — with the `/lecture` command gone (v7.23.0), the only ways
      to name a lecture's framing are the words in the message (the router's
      keyword rule on the fast path, the classifier's prompt otherwise). The
      one path that ignores them is the **"Lecture it instead"** correction on
      a turn the router sent to the researcher: `useConversation.ts`'s
      `reroute` hard-codes `'summary'`, so *"what's the story of these
      papers?"* misrouted to an answer comes back as a summary when corrected,
      and the reader has to re-ask with the word "history" in it. The fix is
      small: re-read the framing (and the scope, for the same reason) off the
      original question — either by calling `/api/route` again with a
      "target is settled" hint, or by exposing the router's `_HISTORY_WORDS`
      rule on the frontend. Not worth a model call on its own; fold it into
      whatever next touches the reroute. *(From Patrick, 2026-09-15, while
      handing off v7.23.0: "that's okay for now".)*

- [ ] **The guard is gated on a field the model writes** — a known weakness in
      `_must_have_looked`, kept here because the guard itself is core: it only
      fires on an `answered` turn, and `kind` is self-reported, so labelling a
      real question `conversational` would skip the library unchallenged.
      **Never observed** — it was the first suspect when a v6.7.0 answer
      skipped the search, but the log said `kind=answered` and the real cause
      was elsewhere (`docs/bugs/`). Narrowed pre-emptively in v6.7.1
      (`answered` is the prompt's default; any question on any subject
      qualifies). Watch with `grep 'answer kind=' data/curious-astronaut.log` — a
      `conversational` line on a turn that clearly asked something is the
      signal. If it ever does slip, the lever is a cheap pre-classifier
      deciding the kind before the researcher runs, so the answering model
      can't grant itself the exemption (`summarizer` is the pattern).
      Related gap, unbuilt: a user can say *"answer from your own knowledge,
      don't search"* and nothing expresses that — with a library in scope the
      guard would override an explicit instruction.
      *(Filed 2026-08-06; scope-trimmed 2026-08-08.)*
- [ ] **Investigate: no figures extractable from the Feynman Lectures Vol. 3** —
      the library figure miner comes up empty on *Quantum Mechanics* (Vol. 3),
      so the librarian can't show anything from it. Unknown yet whether this is
      the known caption-anchoring gap (first try the vision finder, v9.64.0,
      which doesn't need captions — a book whose figures
      are captioned in a form `CAPTION_RE` doesn't match, e.g. "Fig. 3–2" with
      an en-dash, or captions set as running text rather than their own block),
      a text-layer problem (the volume may be a scan, or have figures drawn as
      vector art the cluster machinery discards), or an ingest-side failure.
      **Start by looking, not fixing:** dump the mined manifest for the source
      and compare against the actual pages — if captions are present but
      unmatched it's a regex/anchor fix; if the page has no text layer it's the
      OCR question (deliberately dropped, 2026-07-16); if the drawings are
      filtered out it's the float-geometry constants. See
      [docs/pdf-mining.md](docs/pdf-mining.md) before touching
      `services/pdf` — the storage decisions there are settled.
      **Narrowed 2026-07-19 (browser round):** the v6.1.1 hyphen fix to
      `captions.split_label` did *not* help, and neither did re-uploading the
      volume — so it's neither a stale manifest nor (only) caption labelling.
      The chip now reports the honest failure ("Tried figure 1 on p.72 of
      the_feynman_lectures_vol_III_quantum_mechanics"), which means the miner
      is returning **no floats for that page at all** — the caption anchor
      never matched, or the page's drawings were filtered out before captions
      were considered. Next step is still to dump the manifest for the source
      and compare against the PDF; if the manifest is empty everywhere, the
      question is whether the volume has a text layer at all.
      *(From the `todos.md` inbox, 2026-07-19.)*
- [ ] **Images from HTML sources never reach the chat either** — the same
      user-visible symptom as the Feynman ticket above ("the assistant can't
      show me a picture from this source"), but a **different pipeline**, so
      don't assume one fix covers both: that one is PDF float-mining in
      `services/pdf`, this one is whatever the HTML ingest path does with
      `<img>`. Repro Patrick is using: the **Wikipedia "Black hole" article** —
      image-rich and public, so it makes a good fixture. **Questions to answer
      before designing anything:** does HTML ingest extract images at all, or
      only text? If it records them, where do they live — note
      [docs/pdf-mining.md](docs/pdf-mining.md) settles that images are
      *deliberately* never cached server-side for PDFs, and that reasoning may
      or may not carry to remote URLs we could simply hot-link. And can
      `show_source_figure` even address a non-PDF source, given it's
      page/manifest-shaped today? Start by ingesting the article and dumping
      what the source record actually holds — the same "look before fixing"
      discipline the Feynman ticket calls for. Also worth checking whether the
      honest-failure trace chip fires here, or whether it fails silently; the
      latter would be its own bug. *(From the `todos.md` inbox, 2026-08-09.)*
- [ ] **A precise "overlapping references/citations" skill for the researcher** —
      asking which references or citations the seed paper SHARES with an
      expanded paper kind-of works today, but the answer comes from the model
      eyeballing the graph and reads imprecise. Give it a real tool: a
      deterministic overlap computation (intersect the two papers' reference/
      citer sets server-side — the graph and the expansion data already hold
      both) exposed as a researcher skill, so the answer is exact set output
      rather than model recall. Probably wants the result grounded as
      highlightable node lists too. *(From the `todos.md` inbox, 2026-07-18.)*

- [ ] **Scope a thread to its own set of library sources** — today the
      source scope is one global set, and the scope filter will get unwieldy
      as the library grows. Let a thread pin a subset of sources, picked from
      the Library modal (a tab or section for it) or from the thread itself,
      so each thread's assistant only reaches the sources that matter to it.
      Decide what a new thread inherits (everything, or its exploration's
      choice). *(From the `todos.md` inbox, 2026-10-09.)*

- [ ] **The Citation Graph assistant should expand a paper the way the reader
      does** — Patrick's question: does the assistant open up references like
      the reader can when expanding a node? It has the tool (`expand_node`),
      but **the two paths have drifted apart**. The reader's Expand buttons
      (`POST /api/graph/expand`, v8.18.0) go through `growth.hop_hits`: every
      reference, citers picked by the tau rule over the paper's whole history,
      the reader's build shape, the corpus first on an arXiv id. The
      assistant's `expand_node` goes through `traversal.neighbors` capped at
      `expand_limit` (8), the newest citers. That was the reader's behaviour
      too until v8.18.0's polish, and the route's docstring says so. Make them
      share one path (Patrick: "it should use the same tools"), and decide
      whether the assistant still needs a smaller cap for its step budget.
      *(From the `todos.md` inbox, 2026-10-20.)*

- [ ] **The researcher always searches the library first, even when the
      library can't help** — Patrick noticed the agent reaches for the web and
      the library before S2 or OpenAlex every time, including a quantum
      computing conversation over a library holding only ML papers. The
      library half is by design: since v6.7.0 `_must_have_looked` makes
      `search_sources` run before any substantive answer (see "The guard is
      gated on a field the model writes" above). The ask is for the agent to
      see that the library is off-topic and move on, or skip it. Options: let
      the guard accept a cheap relevance check (the library's subjects against
      the question) in place of a full search, or have the first weak
      `search_sources` result release the guard. Measure first: how much of a
      turn the useless search costs. Related to "Scope a thread to its own set
      of library sources" above, which would make the library thread-local
      instead. *(From the `todos.md` inbox, 2026-10-20.)*

### Knowledge Graph

> Gathered 2026-12-17 so the Knowledge Graph's open work sits in one place
> while it's worked through ticket by ticket. Phase 5 under "Larger phases"
> keeps the parked long-term items (interactive visuals, verified
> resources).

- [ ] **What You Know: one knowledge base Nova answers from** — what the
      reader knows, gathered from every course into one list they can look
      through, and which shapes how Nova explains things (Patrick,
      2026-12-30). The "cross-paper memory" parked under Phase 5 since the
      Knowledge Graph began, now a ticket of its own.
      - **Why.** Check-offs live inside one course. Its own chat sees them
        (`course_context`), and the Reader's lecture takes that paper's
        checked-off concepts quickly (`guided_read`), but no other course
        does, and the researcher elsewhere (the Citation Graph, say) knows
        nothing of them unless a course is attached to the question. Check
        off Markov decision processes under Atari and Soft Actor-Critic
        still doesn't know.
      - **Filling it matters more than reading it.** On 2026-12-30 the main
        copy held 29 courses and **3 checked-off items**. Written lessons
        don't count as knowing: they can be written without being read.
      - **Settled with Patrick:**
        - **A "What You Know" page** to peruse the whole knowledge base, and
          to correct it: each item, where it came from, a way to remove it.
        - **Only what the reader states goes in from a chat** ("I know linear
          algebra well"). Nova never infers it from how they write or offers
          a guess: a wrong one would make later answers skip what they need.
        - **Flight Check contributes to it** once built: a passed quiz is
          the strongest evidence there is. See its ticket below.
      - **Proposed, to confirm when it's built:**
        - It decides **how** Nova explains, never what is true: skip the
          basics already known, build comparisons on them. It is never
          cited, never grounding, and an item missing from it is never read
          as something the reader doesn't know.
        - Only the items relevant to a question go with it, so a long list
          can't crowd the question out.
        - An off switch.
        - It needs no accounts: a local, single-user install can keep it
          beside the explorations. Auth only enters with a hosted deploy.
      - **Stages:** (1) the shared list, started from the check-offs already
        made in every course, the page, telling Nova directly, and the
        researcher using it; (2) lessons, lectures and new courses use it
        too, so a concept known from one course arrives known in the next;
        (3) **Flight Check feeds it**: a pass adds an item with the quiz as
        its source, a fail marks it shaky.
      - **Open questions:** when two courses name one idea differently
        ("MDPs", "Markov decision processes"), what makes them the same
        item; whether un-checking an item in one course takes it off the
        list; whether "shaky" is a state of its own on the page; and where
        the page lives.
- [ ] **Flight Check: quizzes and problems, a card of its own** — a way to
      practise and check what the reader has learned, not only self-reported
      check-offs. Shape settled with Patrick (2026-12-19):
      - **Its own card** on the paper's home, named **Flight Check**
        (astronauts check before they fly). It draws on both the course's
        lessons and the paper itself (its derivations, claims and figures),
        which no single tool has, and a quiz session needs room the lesson
        panel doesn't: a run of questions, graded answers with feedback, a
        score.
      - **Entry points in the Knowledge Graph**: "Check yourself" at the end
        of a lesson, and "Quiz me on these" on the selection bar, each
        opening Flight Check on those nodes.
      - **Results check nodes off automatically** (undoable): a passed quiz
        marks the node known, a failed one marks it shaky and points back to
        its lesson.
      - **Results must also reach What You Know** (Patrick, 2026-12-30; the
        ticket above): a pass or a fail counts across every course, not only
        the one quizzed. If Flight Check is built first, keep each result
        (concept, outcome, when) so the knowledge base can start from them.
      - **A book's own exercises** (Patrick, 2026-12-27, from the
        chapters-and-sections ticket under Phase 5): a library source's
        Exercises / Problems sections, found by the same table of contents,
        become questions in Flight Check, the book's own problems graded
        against its text, rather than nodes to learn in the Knowledge
        Graph.
      - **Stages**: (1) the card quizzing the course (multiple choice and
        short answers the model grades against the lesson) with both entry
        points and auto check-off; (2) worked problems with hints and
        step-by-step grading, from the lessons and the paper, perhaps
        computational ones opening in a Skylab notebook; (3) a probe at the
        start of a course to mark what the reader already knows (the Phase 5
        "later stage" **challenger agent**, absorbed here), and spaced
        review of missed questions.
      *(Patrick, 2026-12-17; shaped 2026-12-19.)*
- [ ] **Nova shows a lesson's own images** — *built, then parked
      2026-12-20 while Patrick thinks it over.* Nova reads the course's
      lessons (v9.71.0: the open one whole, others with `read_lesson`), but
      as text: `courseContext` strips their `<<FIG n>>` markers and the
      images never reach the server, so to show a picture a lesson already
      holds, Nova has to source it again (since v9.80.0 the paper is `[1]`,
      so a paper figure can be found with `show_figure`; a library or web
      one can't). Patrick's aim: save that sourcing, the tokens and the
      searches; Nova can still use the web, the library and the paper.

      **What's built** (gate-green, never tried in the browser): parked as
      commit `236a02d` at `refs/parked/lesson-images` (local to this Mac's
      repo, not pushed), on main `f3adb7c` (v9.80.0). Restore with
      `git switch -c feature/lesson-images refs/parked/lesson-images`, then
      merge main; delete the ref (`git update-ref -d refs/parked/lesson-images`)
      once it ships or is dropped.
      - The frontend sends each written lesson's pictures with its item
        (`images`, lead first: image, caption, credit, label, link, paper,
        provider); `context.course_items` keeps at most 8, only our own paths
        or https URLs (`LessonImage` on `CourseItem`).
      - `read_lesson` ends with the lesson's pictures, numbered
        (`lesson_image_list`); lessons the prompt carries whole (the open
        one, the picked ones) list theirs too.
      - A new tool, `show_lesson_figure(concept, figure)`, places one with
        its original credit and link, charges a step and the figure budget,
        and counts as drawing on the lesson (lights it, grounds the answer).
        Its chip reads "Showed Figure 6.1 of the lesson on Q-learning" and
        finds its figure by a new `FigureTrace.slot`.
      - Tests, READMEs and the tour's "Nova, beside the course" step are
        updated.

      **The open question** (Patrick): what if there's a good image online
      that Nova skips in favour of a lesson's image that doesn't actually
      reflect the question? A real risk, from the wording, not the tool: the
      built prompt makes the lesson's picture a *default* ("place it with
      show_lesson_figure rather than finding a picture again… search for
      one only when no lesson has it"), and a lesson's pictures were chosen
      for its concept, not for the question's angle on it. Nova judges every
      picture by its caption (a paper's from the full read, a library's from
      its passage, the web's from the result), so a lesson picture is no
      worse to judge; what it saves is real when it is the right one.

      **Where we left off, my recommendation: a shortcut for an exact match,
      not a default.**
      - Prompt: "If a lesson's picture shows exactly what the question asks
        about, show it rather than finding it again. If none fits the
        question as asked, look in the paper, the library or the web as you
        would anyway; a lesson's picture is not a substitute for a better
        one."
      - The tool's docstring (which the model reads too) says the same,
        replacing its "use this rather than find it again".
      - Drop "search for one only when no lesson has it".
      The worst case then is a search Nova could have skipped, as before
      this change, never the wrong picture. *(Patrick, 2026-12-19; parked
      2026-12-20.)*
- [ ] **Speech bubbles: Auto that suits the course** — the Graph view's
      speech bubbles shipped in v9.82.0 with Auto capped at seven in view,
      a stopgap (Patrick: the count "may need to depend not only on zoom,
      but total number of concepts in the graph view as well. And the chat
      bubbles need to be evenly spread around the graph"). Make Auto's count
      follow the course's size as well as the zoom, and spread the ones it
      shows evenly over the graph rather than letting importance bunch them
      (`placeBubbles`, `BUBBLE_LIMIT` in `knowledge/bubbles.ts`). A
      reader-set count was tried and taken out, so this stays automatic.
      *(Patrick, 2026-12-20.)*

- [ ] **New nodes sometimes bunch up beside their parent** (Patrick,
      2026-12-28, seen after a Concepts/Contents switch and after breaking
      down a leaf section): the concepts sat about 10–15 units from the
      paper, where `useGraphData` spawns them, instead of out on their ring
      (`hierarchyForce`), with the camera zoomed in on the pile, as if the
      layout stopped before they spread. Not reproduced: replayed offline
      with the real forces, and in his browser (switches both ways, a
      first-time switch through the model, a 20-second clock jump), they
      spread to about 60 every time. Next time: note the course, the view
      and the step before, and press Fit; if they stay piled, the engine
      froze (read the node positions from the fiber's `graphData`, as the
      2026-12-28 session did); if they spread, it was the camera.

### Citations & graph data

- [ ] **Data providers without a citation graph (arXiv, Unpaywall, …)** —
      Patrick is happy to add more data providers, but today a provider *is* a
      graph backend: S2 and OpenAlex both answer references and citations, and
      every graph tool (the build, `expand_node`, links between papers) assumes
      the active provider can. Sources like arXiv's API or Unpaywall know papers
      (metadata, full text, open-access copies) but not who cites whom, so
      plugging one in as a provider would leave the graph tools with nothing to
      traverse. Adding them means first **rethinking how the citation-graph tool
      responds** when its source has no edges: e.g. a provider declares its
      capabilities (graph or content-only), content-only sources enrich papers a
      graph provider found instead of building graphs themselves, and the graph
      tools say plainly when the chosen source can't answer a relation rather
      than returning an empty graph. Design first, then the first non-graph
      source. *(Context: Unpaywall was built and then removed during v9.1.0's
      multi-copy PDF resolution. OpenAlex's locations mostly repeat Unpaywall's
      data, and a non-graph source belongs in this ticket, not bolted on to
      the PDF resolver.)*
- [ ] **A real switch between the corpus and the live S2 API** — today the
      choice is **implicit, config-driven, and silently per-seed**. There is no
      flag: `corpus/source.py`'s `active_source()` (`:477-500`) hands back a
      `DuckDBCitationSource` only when `config.storage.s2_corpus` is set *and*
      the directory exists *and* `CURRENT` names a release *and* that release
      has papers Parquet — any gate failing returns `None` and
      `citation_relations` (`:573-578`) falls through to live. It then falls
      back **again, per build**, when the seed doesn't resolve to a corpus id,
      so two seeds in the same session can quietly come from different sources.
      `services/graph/build.py:178-194` picks corpus-first and stamps the
      outcome as `citation_source: "corpus" | "live"` on the `Graph`
      (`model.py:118`), which the UI surfaces **read-only** through
      `landmarkNote(provider, graph?.citation_source)`
      (`GraphExplorer.tsx:591`). So the app already *tells* you which source it
      used — it just gives you no way to *ask* for one.

      **Today's only control is a path, not a switch**: SettingsModal's
      "Citations corpus" text field (`:509-528`, hint "Empty = corpus off").
      Forcing a live comparison means blanking the field — and losing the path
      you'd have to retype to get back. That's the actual pain: A/B-ing corpus
      against live is a routine thing to want (the corpus can only ever be as
      fresh as its release, and the live endpoint has the newest citations),
      and it currently costs a settings round-trip in each direction.

      **The design question is scope**, and both precedents already exist. A
      **per-request** choice would mirror the S2/OpenAlex provider picker —
      a `?provider=`-style query param read in `routes/graph.py:67-77`, with
      `resolve_provider`'s degrade-to-default behaviour (`build.py:98-119`) as
      the model — and is the more useful shape for comparison, but it widens
      every graph/search/agent call site that already threads `provider`. A
      **config default** (`providers.s2.prefer_corpus`, say) is a much smaller
      change and enough if the goal is just "pin me to live for this session".
      Worth deciding *before* building, since the per-request version
      subsumes the other. Either way, keep the automatic fallback: a seed the
      corpus can't resolve must still build from live rather than fail.

      **The cache catch:** the graph cache is keyed by `(provider, seed)` and
      **not** by citation source, so a live build would be served the corpus
      snapshot (or vice versa). v6.3.0's `BuildShape.cache_suffix()` is the
      pattern — a suffix that's empty on the default path and distinguishing
      otherwise.

      **Sequencing (Patrick, 2026-08-09): after the S2-corpus
      landmark-citation research lands, not before.** A user-facing "use the
      corpus" switch is only worth exposing once the corpus path is
      known-good — shipping it while the corpus still returns a
      random-looking set of Field Landmarks just hands people a way to make
      their graph worse. Treat the research outcome as the gate.
      *(From the `todos.md` inbox, 2026-08-16; absorbed the UI theme's
      "Settings modal — the corpus vs. live-citations toggle" ticket, filed
      2026-07-16, on 2026-10-02 — same feature, filed twice.)*

- [ ] **Scope the agents to the surveys** — the scoping half of the surveys
      ticket, left open when its rendering half shipped in v8.35.0 (see
      `docs/history/`). Every paper now carries a provider-neutral
      `is_survey`, and the Surveys chip rings them orange, but the chip only
      *marks*: it never hides, so it can't narrow the default scope the way a
      view filter does. "Teach me this field from its surveys" therefore
      still has no one-gesture path. The clean route is a **message scope**: a
      `surveys` kind on the router's `LectureScope`, resolved in
      `scope/resolve.ts` as `papers.filter((node) => node.is_survey)`, so
      asking for "the surveys" scopes a lecture or question to them like "the
      references" does. *(Split from the surveys ticket, 2026-10-22.)*

- [ ] **Replace the STOP/SKIP citation rules with a citation-threshold predicate**
      — the standing goal (Patrick, 2026-07-20). Rip out the STOP rule, the SKIP
      rule, truncated-vs-full-history, and adaptive-vs-non-adaptive, and replace
      all of them with a single **per-citer predicate** — something shaped like
      `is_landmark(citer) = citer.cited_by >= threshold(citer, seed)` — that reads
      one citer and never the pool, so it is order-free and provider-independent
      by construction. That collapses five behaviors to one, pushes the filter
      into the query (OpenAlex `cited_by_count:>N`, a corpus `WHERE`), and turns
      truncation into a caveat instead of a code path. Latest Publications becomes
      the complement; the sliders return as display-only trimming; `PER_YEAR_CAP`
      demotes from semantics to a default slider position; "Field Landmarks"
      becomes "Landmarks".

      **Restarting from scratch under the `research` process** (`.claude/skills/research`).
      A first fully-specified formulation
      (`citer.cited_by >= max(FLOOR, T[age] · S(seed))`, fit for a 20–40 landmark
      band) reached Phase 1 on the `citation-threshold` branch and was retired —
      but its **key finding must carry forward so we don't rediscover it the hard
      way:** a pool-independent predicate can *center* the landmark count but
      cannot *pin* it per seed. The required per-seed multiplier scatters ~1.9–2.5×
      around anything seed size predicts, while a 20–40 band is only ~1.65× wide →
      ~35% max in-band, an exhaustively-proven ceiling for that model family
      (independently reproduced). The lesson: a **count guarantee belongs in the
      display layer** (the sliders), not the predicate — the predicate owns the
      Landmark/Latest *split*, the sliders own *volume*. The `citation-threshold`
      branch survives with its fitted S2 corpus sample (1,502 seeds) for
      reference; fitting still runs on the **Windows** box (offline corpus),
      artifact travels back via git.

      **The success criterion, inherited from the SKIP spike this superseded**
      (Patrick, 2026-07-17): on a **truncated** pool — a hyper-cited seed on a
      machine with no corpus — whatever rule ships should land **as close as
      possible to what full-history STOP would ship if the seed's whole
      citation history were reachable**. Full-history STOP is the ground truth,
      so this is an approximation contest, not a taste question — and it is
      *measurable* with machinery we already have: `live_pool_validation`
      simulates the exact truncated pool from the offline corpus, so each
      candidate can be scored against the full-history band (overlap on the
      reachable intersection, plus count agreement) across the 58-seed corpus.
      **The honest ceiling on any rule's score is how much of the true band is
      reachable at all**, and the study's median 1.8× budget gap says that
      ceiling is often low. Where no rule can score well, **provenance
      labelling is doing the real work** — a truncated pool's "landmarks" are
      only ever "most-cited of the newest 9k", and saying so in the UI may
      matter more than the selection rule. Scope note (Patrick, 2026-07-19):
      the truncated path's *Latest* side moves with the adaptive Latest too,
      even if that leaves its landmark set very small.
      *(Goal filed 2026-07-20; restarted 2026-07-23; absorbed the superseded
      "Spike: is the SKIP rule what we actually want?" ticket, filed
      2026-07-17 and removed 2026-08-29.)*
- [ ] **Investigate forward references — references S2/OpenAlex date *after*
      the seed's publication** — both providers sometimes list a reference (a
      paper the seed *cites*) with a publication date later than the seed's
      own, which should be impossible and currently just renders where the date
      says (right of the seed on the timeline — an ancestor drawn in the
      future). Likely upstream dating quirks — revised/journal versions dated
      over the preprint the seed actually cited, or plain misdates — but
      investigate per provider before deciding: how common, whose date is wrong
      (the seed's or the reference's), and whether the graph should clamp,
      flag, or trust. If it's genuinely upstream, the finding belongs in
      `docs/bugs/`'s Upstream half, justifying whatever guard ships. *(From
      the `todos.md` inbox, 2026-07-17.)*
- [ ] **Reevaluate how Latest Publications distribute across their bands — the
      spread should read more uniform, without a recency-bias pattern** — the
      per-year bands were built precisely so no single year dominates, but the
      on-screen result still shows a recency-leaning density Patrick wants
      flattened: each band ships its top `latest_per_year` by citations, and
      how *full* each year's band actually comes back varies enough that the
      frontier can still pile toward the newest years. Look at the shipped
      band-size distribution across real seeds first (all three implementations
      share the shape now — OpenAlex's per-year queries, the corpus's windowed
      query, the live complete-pool bands — so one fix should land in all
      three), then decide whether the answer is a per-band cap tweak, a
      different within-band ranking, or something like sampling toward
      uniformity. **The leading candidate for the within-band ranking is
      citation velocity** — balance citation count against recency, which are
      inversely related (newer papers haven't had time to accumulate
      citations), so neither extreme dominates. The stratified/per-year
      approach has been tried several times and the spread still isn't even;
      the shelved WIP's **`_velocity` helper — `citation_count / (age + 1)`**
      (see the mega-papers phase notes in `docs/history/`; the `stash@{0}`
      it lived in no longer exists, so that formula is all that survives) is
      the starting formula, and may need tuning so the balance point lands
      where the spread looks even. *(From the `todos.md` inbox, 2026-07-17;
      absorbed "Even Latest-Publications spread via citation velocity",
      Patrick's brainstorm of 2026-07-10, on 2026-10-02 — one problem, filed
      twice.)*
- [ ] **`corpus activate` only checks papers — it will happily activate a corpus
      with no citation edges** — the guard is
      `if not paths.parquet_dataset("papers").exists(): raise`. It never looks at
      citations, and `ingest_release` does papers first (rebuilding the arXiv index
      as it goes), so a release can have a *complete* seed index and ~0% of its
      edges. Then `corpus.citation_relations` resolves the seed, finds few or no
      edges, and returns `([], …)` — a valid tuple, **not** `None` — so `build.py`
      prefers the corpus and ships a graph whose Field Landmarks are a random
      sample of whichever shards happen to be done, labelled *"drawn from the
      offline citations corpus — the full citation history"*. Confirmed live on
      2026-07-15: with papers at 60/60 and citations at 2/390, DQN resolved and
      `citation_relations` returned **(60 landmarks, 0 latest)**. The empty case
      would at least announce itself; this one looks plausible and claims the
      strongest provenance we have. Two halves to fix: **(a)** `activate` should
      verify citations too (and the same hole is in `active_source()`, which only
      checks `parquet_dataset("papers").exists()`); **(b)** a resolved-but-edgeless
      seed should arguably fall back to live rather than ship an empty relation —
      needs a rule that can tell "no edges ingested" from "genuinely uncited".
      Related: the module docstring's "the app never queries a half-built corpus"
      only holds for a release that isn't active *yet* — re-ingesting an already-
      active one walks straight through it (documented in `corpus/README.md`;
      the workaround is to move `CURRENT` aside first). *(Found while re-ingesting
      the active release, 2026-07-15.)*
- [ ] **Latest Publications is thin on arXiv-only seeds — OpenAlex data
      gaps, not S2 offset paging** *(investigated 2026-07-10; the original
      suspicion is settled, the underlying problem is real and still open)* —
      **Verified: latest DOES come from OpenAlex** (every latest node in all
      four cached graphs carries an OpenAlex id; the logs show zero S2
      fallback engagements). But the instinct that something was off was
      right: **latest is badly truncated for arXiv-only seeds** — DQN's
      stops at 2025-08 (nothing from the last ~11 months), QMIX shipped just
      11 latest nodes. Two verified causes: (1) **OpenAlex splits papers
      into duplicate works** and `resolve_work` picks one — for QMIX we
      resolved the 352-citation twin while a same-DOI sibling holds 479, so
      `cites:` queries see half the paper; (2) **OpenAlex's citation linkage
      lags hard for preprint-only works** — even both QMIX works combined
      show ~34 citers since 2025 where S2 knows thousands (well-linked
      records like Attention/Hawking span cleanly to the build date).
      Remedies to build: union the `cites:` filter across all works sharing
      the seed's DOI/arXiv id (`cites:W1|W2`), and/or a per-relation S2
      supplement when the latest pool comes back suspiciously thin (the
      fallback is currently all-or-nothing on seed resolution). *(From the
      `todos.md` inbox, 2026-07-09; findings 2026-07-10.)*
- [ ] **SPIKE: SPECTER2 semantic retrieval as a landmark source (not just
      Similar)** — a spike to investigate, **not yet a build decision**. Patrick's
      idea: use S2's SPECTER2 recommendations to surface heavily-cited **landmark**
      papers, as a workaround for the citation-coverage limits documented in
      [`docs/citation-coverage.md`](docs/citation-coverage.md). *(Discussed
      2026-07-13; picking up next session — full reasoning below so we don't
      re-derive it.)*

  **Why it's more than "reuse Similar."** It dodges **both** of our measured
  citation failure modes at once:
  - **S2's 10k ceiling + no sort** — `/recommendations/forpaper` is a *different
    retrieval mechanism* (SPECTER2 nearest-neighbors, up to 500, returned
    directly), so it has no offset-paging problem: a heavy hitter buried past the
    `_MAX_OFFSET`≈10k newest-first window is reachable by embedding when it isn't
    by citation paging (`integrations/semantic_scholar/traversal.py`).
  - **OpenAlex's missing ML citation edges** — the *real* open problem in the
    coverage doc (§3–4): OA under-extracts arXiv-preprint→preprint citations, so
    its ML landmark set is a different, lower-quality set (3/15 top-citer overlap
    on QMIX/MADDPG). **SPECTER2 embeddings don't need the citation edge to
    exist**, and they're computed over exactly the preprint-native corpus S2 is
    strong on — so semantic retrieval sidesteps the extraction gap entirely.

  **Free-lunch mechanic.** Recommendations already return `citationCount` (same
  `NEIGHBOR_FIELDS` we rank references/citations by), so **re-ranking the 500
  neighbors by citation count is zero extra calls** — the exact over-fetch-then-
  rank pattern `_neighbors` already uses. One call, no deep paging, no 429
  backoff, no OA dependency. Cheap regardless of the rest.

  **Motivating observation (Patrick).** Citation-ranked landmarks for a mega-seed
  drag in off-field applications — e.g. *Attention Is All You Need* → a
  transformers-for-protein-structure paper (AlphaFold-ish), which is really an
  application of ML in biology, not core ML. Semantic neighbors would stay closer
  to the field.

  **Honest caveats — it changes the question, so probably a complementary
  relation, not a replacement:**
  - **Loses directionality.** A citation landmark is a *descendant* (built on the
    seed); a SPECTER neighbor can be an ancestor (reference), descendant (citer),
    **or a sibling** (contemporaneous, no edge). So "semantic landmark" = "papers
    *near* this one", not "giants that *built on* this one." Fine for a
    Connected-Papers-style map (CP is co-citation/coupling-based, not direct-edge),
    but it **breaks the lecturer's timeline** ("how we got here" / "what evolved
    since" both depend on seed↔node time direction). Fixable by splitting the
    semantic set on publication-year-vs-seed, but not free.
  - **On-topic isn't unambiguously better.** *"Attention enabled AlphaFold"* is
    one of the most important things that paper did — cross-field impact is a
    **feature** of the citation graph, not noise. Filtering it out gives a cleaner
    field map but drops real impact signal.
  - **500-cap + era bias.** We get the 500 *nearest* then re-rank; a topically
    further-out landmark falls outside the pool (good = the AlphaFold exclusion;
    bad = can also drop a legit landmark). And embedding similarity clusters
    same-subfield/same-era, so it may be *worse* at surfacing deep-history
    foundational ancestors than the recent frontier.

  **Two plausible shapes (if the spike pays off):** **(A)** a parallel "related
  landmarks" relation — 500 SPECTER neighbors re-ranked by citations, top-N, shown
  distinctly (optionally year-split onto the timeline); **(B)** a *supplement* that
  unions the semantic top-N into the OpenAlex landmark set (deduped) specifically
  on the arXiv-native ML seeds where §4 showed OA is weak. (Note: this is a
  deliberate spike *despite* the v5.0.0 removal of the Similar relation (`docs/history/`) — it
  reuses the recommendations API, which that ticket keeps wired for the
  researcher anyway.)

  **The experiment.** Same seeds
  (Attention, GPT-3, QMIX, DQN + a physics control like Hawking): pull SPECTER
  neighbors re-ranked by citations, then measure against (a) our shipped OA
  landmark set, (b) S2's true top-cited citers where pullable (the <9k-citer RL
  papers), and — **the key metric** — how many semantic neighbors are *verifiable
  citers OA missed* (resolve each id, check the edge). That last number is what
  distinguishes genuine landmark **recovery** from just a prettier Similar
  relation. Hits live S2 + OA, so keep it to a handful of seeds (shared IP).

### UI & rendering polish

- [ ] **A paper's status word leaves the rail when a full-screen chat opens**
      (Patrick, 2026-12-31) — the words from v10.31.0 (Building, Teaching,
      …) should stay while the work goes on, wherever the reader is.
      - **Likely cause, for Building** (from reading the code, not yet
        reproduced): a full-screen chat is a thread of its own, and
        `shell/activity.ts` counts a graph build only for the *active*
        thread, since the build is the workspace's one `loading` flag. The
        other tools' words come from `tools/busy`, which doesn't depend on
        the thread on screen; check whether they go too.
      - **Check the build itself as well.** Switching threads swaps the
        workspace, and `loadGraph.fulfilled` ignores a build whose request id
        isn't the current one, so a graph finished while the reader is in a
        chat may be dropped, not just unannounced. If so, the build needs to
        belong to its paper's thread, and the word follows from that.

- [ ] **Skylab says it plainly when the Jupyter server can't be reached**
      (Patrick, 2026-12-31) — with the container down, the reader gets
      `Couldn't reach the Jupyter server at <host>: <httpx's own error>` as
      a line in Skylab's header, over a tree that is stale or empty. No server
      *set* already has a proper page (`noServer`, a 409); a server that
      doesn't answer is a plain 502 and has none.
      - **Suggested:** the same kind of page for it: what happened in plain
        words, the address tried, how to start the server or container, Try
        again and Open Settings. A refused token is a different problem with a
        different fix, so it gets its own words.
      - **Mid-work is the harder half:** the server going away with a note or
        notebook open must not take unsaved writing off the screen, so there
        it should be a banner rather than the page.
      - The notebook's kernel errors (`kernel_providers/remote.py`) quote raw
        errors the same way and should follow.

- [ ] **From “Back to …”, a way straight to the cards** (Patrick,
      2026-12-31) — where a tool was opened from another, the “Back to
      reading” pill takes the ↑'s place (v8.44.0), so reaching the paper's
      cards takes two steps. Offer the ↑ too, without putting the two side by
      side again: Patrick turned that down in v8.44.0 because they looked like
      a pair. **The design needs care.**
      - **Patrick's idea:** hold Shift or Ctrl and the pill turns into the ↑.
      - **Shift is the safer key:** on a Mac, Ctrl-click is a right-click.
      - **Still open:** how it's found (the pill's tooltip can say it), and
        what touch has instead, with no key to hold.
      - The pill is drawn in two places, `ToolBack` and `ScrollNav`; both get
        it, and so does the tour's stop on it.

- [ ] **Asking from up in the chat's history doesn't scroll you down**
      (Patrick, 2026-12-31) — a question sent while reading older turns
      leaves the transcript where it is. In its place, a tiny bubble above the
      chat bar: three cascading dots while Nova answers, turning into a ↓
      once she's done.
      - **This reverses a decision** (Patrick, 2026-12-18): every new
        question glides to the bottom (`Teacher.tsx`'s `glideToBottom`,
        `followNextTurn`). A reader already at the bottom still follows along.
      - **To settle:** whether the dots can be clicked to go down mid-answer
        (suggested: yes); whether the ↓ also shows whenever the reader is
        scrolled up, with nothing new; and whether questions sent from
        elsewhere (Fix with Nova, Explain) and a reroute clicked on an older
        turn stay put too, or still glide.

- [ ] **An exploration's own home page** — from Patrick, 2026-12-29.
      Opening an exploration lands on whichever paper, chat or source it was
      left on (its seed paper, or its first source's home when it has no
      paper). It should open on a home of its own instead, the way a paper
      and a source each have one. Takes in **What a near-empty exploration
      shows** (Patrick, 2026-12-23, the follow-up to Sources in Explorations,
      v10.7.0): the home is also the answer for an exploration with nothing
      in it yet, or with only one of chats, papers and sources. On hold
      while Patrick thinks it over (2026-12-29). Claude's suggestions, none
      of them settled:
      - **What it holds:** the title, a box to ask Nova something, then
        Chats, Papers and Sources as three groups of cards, each with its ＋,
        and a status word on anything still working. An empty group shows
        one line on how to start.
      - **When it opens:** every time an exploration's name is clicked in the
        rail, the one on screen included. A chat, paper or source clicked
        under it still opens straight away.
      - **New Exploration keeps the landing chat**, so a question can be
        typed at once; the home takes over once the exploration holds
        something.

- [ ] **A confirmation before Delete, and before an overwrite, everywhere
      at once** — filed 2026-12-03 from Skylab's review. Every Delete in the app acts at once
      today: an exploration's, a thread's and a chat's in the rail (⋮ →
      🗑 Delete), and Skylab's notes and folders (v9.17.0). Skylab's can be
      undone, since it goes to the system Trash; the rail's can't, since a
      deleted exploration is gone from `sessions.db`. That mismatch is
      backwards.
      - **Two shapes were tried in Skylab's tree and dropped** (Patrick:
        both looked awkward): a sentence with Move to Trash / Cancel under the
        row, which was bulky, and the row itself turned red with Trash / ✕ in
        place of its ⋮.
      - **Design it once for the whole app**, rather than per surface:
        rail rows and Skylab rows share their look and menu already. One
        option worth weighing is **undo instead of asking**: delete at once,
        then a brief "Deleted · Undo" toast. It's less in the way than a
        question and covers the slip it exists for. The rail would need a
        soft delete (keep the row until the toast expires) to make that
        possible.
      - Whatever lands, every 🗑 Delete in the app gets it in the same
        change, and the help surfaces that mention deleting follow.
      - **The Library modal's Remove too** (Patrick, 2026-12-05). Since a
        library source owns its own space of chats (the "Read any PDF"
        ticket's stage 2), removing a source deletes those chats with it,
        so its warning should say so. It can also say that figures from it
        already shown in lessons and answers **stay cached** (pinned since v9.56.0;
        the Remove button's tooltip says so today).
      - **Removing a source that explorations hold** (Patrick, 2026-12-23, folded in from
        the Library groups ticket, shipped as "Sources in Explorations" in v10.7.0). Removing a
        source from the Library modal deletes it from every exploration that
        links it, so its warning names them.
      - **An overwrite prompt in the same design** (Patrick, at v9.18.0's
        review). Dragging a file or folder in Skylab onto a folder that already
        holds something by that name is refused today, with a line in the
        header ("Something called “Untitled.md” is already there."), and so is
        a rename onto a taken name. Instead, ask: **Replace** (the old one to
        the system Trash, then the move), **Keep both** (numbered, `Untitled
        2.md`, as new notes already are), or Cancel. The backend's `move` and
        `rename` would take a choice (they raise `AlreadyExists`, a 409,
        today). It belongs with the Delete confirmation because it is the same
        question in the same place: "are you sure you want to lose this?"

- [ ] **Keys for Skylab's file tree: Delete, Undo/Redo, Escape** — filed
      2026-12-15, after v9.54.0 gave the tree picks (⌘/⇧-click) and ⌘C/⌘V.
      **Comes after the confirmation ticket above**: a key that deletes
      without asking is the slip that ticket exists to catch, so this one
      reuses whatever it lands on rather than inventing its own.
      - **Delete trashes the pick.** ⌫ (and ⌦) with the tree focused send
        the picked rows to the system Trash, or the selected row when nothing
        is picked: the same path as right-click → 🗑 Delete, through the
        confirmation. It never fires while a rename input or the editor has
        focus (`onTreeKey` already skips `HTMLInputElement`s). Worth deciding
        whether a bare ⌫ is too easy to hit and ⌘⌫ (Finder's key) is the
        safer one, or both.
      - **Undo/Redo reverts file changes.** ⌘Z / ⌘⇧Z (Ctrl+Z / Ctrl+Y off
        Mac) with the tree focused step back and forth through the tree's
        own operations: new note/notebook/folder, rename, move (a whole
        dragged pick is one step), paste (all pasted copies are one step),
        and delete. Each step stores its inverse: a rename renames back, a
        move moves back to the old folder, a create or paste trashes what it
        made. Scoped to the tree, so ⌘Z in a note or a cell keeps undoing text.
        - **Undoing a delete is the hard part.** Since v10.25.0 Skylab's
          files live on the reader's Jupyter server, and a delete is the
          contents API's `DELETE`, which sends the file to the server's own
          trash where it keeps one; the API has no way to bring it back.
          Likely shape: Skylab renames deleted rows into its own hidden
          holding folder on the server (dot-named, so the tree, `copy` and
          `locate` already skip it; hidden files work because the server runs
          with `allow_hidden`), renames them back on Undo, and sends the real
          `DELETE` when the step falls off the stack or the app closes. The
          store gains a `restore`; ownership markers (`.skylab.json`) travel
          with the rows, so a restored notebook keeps its paper.
        - **If the confirmation ticket picks "undo instead of asking"** (its
          Deleted · Undo toast), this stack is what backs the toast, so the two
          share one implementation.
        - The stack lives in the session, not on disk; changes made outside
          the app (Finder, git) aren't on it, and an Undo whose target has since
          moved or vanished says so in the header line instead of guessing.
      - **Escape clears the highlight from anywhere in Skylab.** It works today
        only while focus is inside the tree (`onTreeKey`); clicking into the
        editor or the header leaves the band showing with no key to clear it.
        Lift it so Escape clears the pick unless something nearer wants it: a
        rename input, an open menu or the Files modal close first, one Escape
        each, like the rail's Esc clear-all.
      - **Help surfaces follow** in the same change: the tour's "Your files"
        stop, the right-click menu's labels (show the shortcuts, ⌫ and ⌘Z,
        beside Delete and an Undo entry), and `frontend/src/skylab/README.md`.

- [ ] **Draw the Curious Astronaut full-figure mascot properly** — the
      **helmet mark is done and usable** (favicon, app tile, dock) and nothing
      is blocked on this. What is *not* done is the whole-body character: three
      passes produced a figure Patrick called "terrible," and the honest read
      is that it needs an illustrator's eye rather than another round of
      hand-tuned SVG path math. **What went wrong, so the next attempt doesn't
      repeat it:**
      - **Limbs as uniform stroked capsules read as sticks.** Adding ball
        "mittens" at the ends helped but didn't fix it; real cuteness wants
        limbs that *taper*, which strokes can't do — they need to be filled
        paths.
      - **The raised waving arm fuses into the helmet.** With a chibi head
        (radius 15.5 of a 64 box) the dome reaches x≈47.5, so a stubby arm
        physically cannot clear it. The current workaround is a navy knockout
        clipped to the helmet circle, which *works* but is a patch over a
        posing problem. Consider: both arms low, or a smaller head, or the
        figure turned three-quarter.
      - **Same-fill shapes on a dark ground merge silently.** Every ivory
        element touching another ivory element becomes one blob. Any future
        pose needs collision-checking, or a consistent outline treatment.

      **Target:** the pudgy Reddit-avatar build — rounder body, no neck,
      tapered limbs, genuine negative space between parts. Reference and
      current state: <https://claude.ai/artifact/KxjPaM4yNcBNKLEK2fut8p>.
      Palette is settled and should not change (ivory `#F7F5F0`, glass
      `#12314A`/`#6FB6CE`, gold `#E8B44A`, ground `#0B1524`). *(Filed
      2026-09-23.)*

- [ ] **Cache indicators in search results: split "cached graph" from "cached
      search", and stop the badge outliving its cache** — the suspicion was
      right on both counts. The badge exists — it reads **"⚡ opens
      instantly"** (`search/useDirectSearch.ts:65`), not "instantly loads" —
      and it means exactly one thing: **a cached graph snapshot**, never a
      cached search. It's driven by `paper.has_graph` from the SSE `cached`
      frame (`useDirectSearch.ts:165`, `routes/search.py:233-238`), which
      `services/search/discovery.py:217-219` computes by scanning only
      `graph:v2:<provider>:` keys. Cached *searches* live under a separate
      `search:<provider>:…` prefix (`agents/traversal.py:166`) and feed **no
      indicator at all** — so the second half of the ask is new plumbing, not
      a relabel.

      **On expiry, the answer is "yes, but only at compute time."**
      `discovery.py:171` does gate the badge on `(now - created) <=
      config.graph.cache_ttl` (86400s), deliberately still letting expired
      snapshots supply *titles* — so the flag is honest when it's calculated.
      Three gaps make it dishonest afterwards:

      - **It's frozen into markdown and saved.** `instant` is computed once
        from the `cached` frame, re-applied at `useDirectSearch.ts:186`, and
        baked as plain text into the transcript answer, which is persisted
        with the session (`store/workspace.ts:269`). **Reopen a saved session
        days later and long-expired entries still promise "opens instantly."**
        Nothing re-evaluates it. This is the bug worth fixing first —
        **confirmed in the browser by Patrick, 2026-08-16**, so it's a real
        repro, not an inference from the code.
      - **Build shape is ignored.** `fresh_seeds` keys on the snapshot's
        `seed.id`/`arxiv_id` regardless of the key's `shape.cache_suffix()`
        (`discovery.py:168-175` vs `services/graph/build.py:374`), while the
        browser sends its own shape on every build (`api/graph.ts:149,188`).
        A snapshot cached under a *different* shape sets `has_graph=True` and
        the actual open is a cache miss — a false badge on a perfectly fresh
        cache.
      - **False negatives.** Scout-found papers never get the badge even when
        their graph is cached, and the whole pre-pass is skipped when a field
        filter is active (`routes/search.py:232`).

      **The data model doesn't distinguish the two kinds**, which is why this
      is more than a label: `storage/cache.py:32-38` is one table of
      `key, value, created_at` with no kind or expiry column — the only
      separator is the key prefix, a convention the storage README itself
      (`:76-82`) flags as fragile after the `v2:` incident. Settings blurs them
      too, describing "graph snapshots, search results and paper details" as
      one thing (`SettingsModal.tsx:379`) with a single all-or-nothing
      `drop_cache` (`routes/settings.py:294`). Worth noting one genuine
      oddity to decide on while here: paper TL;DRs are cached with
      `max_age=None` — **they never expire** (`routes/graph.py:392`).

      **Test gap:** `has_graph` is asserted only for the fresh case
      (`test/curious_astronaut/services/test_search.py:46,156`); nothing ages a snapshot
      past `cache_ttl` and asserts the badge goes away, though the aging helper
      already exists (`test/curious_astronaut/storage/test_cache.py:21-23`).
      *(From the `todos.md` inbox, 2026-08-16.)*

- [ ] **An error in the chat can't be dismissed** — when a turn fails the
      message stays on screen with no way to clear it, so a single failed
      search or lecture leaves a red block sitting above every later turn.
      `workspace.error` is the shared surface (`store/workspace.ts` — "the
      shared search/graph overlay surface"), written by the graph and search
      paths and never cleared except by the next successful load, so the fix
      is an explicit `errorCleared` action behind a dismiss control rather
      than new plumbing.

      **Scope note:** this used to be one half of *"Graph build should
      survive S2 being down"*, which was closed 2026-12-05 (see
      [docs/history/](docs/history/README.md)): the graph's error overlay has had a
      Dismiss ✕ since 2026-08-14, and a failed build leaves the graph on
      screen. *(From the `todos.md` inbox, 2026-08-28.)*

- [ ] **Order streaming search results best-match-first, as they arrive** —
      results already stream: `useDirectSearch.ts` pushes each paper onto
      `found` and re-renders the turn on every hit, so the reader watches the
      list grow. But the order is **the scout's arrival order**, so the best
      match can appear fourth and stay fourth until the run ends. Patrick's
      ask is to re-sort on each arrival against the user's query, so the most
      relevant paper is on top from the first render instead of after the last
      one.

      **The open question is what "best match" means here, and it isn't
      obvious.** The scout issues several queries through its own tools and
      reports what it found; there is no per-hit relevance score to sort on
      today. Candidates: reuse the provider's own result ranking (S2 returns
      relevance-ordered hits per query, but merging *several* queries' lists
      loses that), a cheap lexical score against the raw query in the
      frontend, or have the scout emit a score per hit. The frontend option is
      the only one that costs nothing and is honest about being approximate —
      worth prototyping first, since the goal is *perceived* responsiveness,
      not a better final answer. **Whatever is chosen must be stable**: a list
      that reshuffles under the reader's cursor while they are trying to click
      row two is worse than one that appends. *(From the `todos.md` inbox,
      2026-08-28.)*

- [ ] **Show a relevance score on each search result**, as Ai2's
      [Asta](https://wiki.ubc.ca/Ai2_Asta) does: a visible per-hit score so
      the reader can see *how well* each paper matches, not only where it
      sits in the list. This is the same missing piece as the ticket above
      (no per-hit score exists today), so design the two together: whichever
      score is chosen to sort by is the one to display. That raises the bar,
      though: a cheap lexical score is fine for ordering but misleading as a
      displayed number, so showing it argues for a score the scout (or an
      embedding similarity) actually justifies, and maybe a short reason
      beside it as Asta gives. *(From the `todos.md` inbox, 2026-10-16.)*

- [ ] **Teach the visual vocabulary — what every colour and glyph means** —
      the app encodes a lot in colour and shape and explains almost none of it.
      The graph legend lists node colours by name (References, Field Landmarks,
      Latest Publications…) with no word on what the relation *is*; the two
      citation glyphs (one node lit = spotlight a paper already on the canvas,
      three nodes wired = build that paper's own graph) are explained only in a
      tooltip you have to hover to find; edge colour, edge thickness
      (influential citations), node size (citation count), the dashed ring
      (teacher-discovered) and the cyan selection ring are explained nowhere at
      all. **Two more surfaces joined the list since** *(Patrick,
      2026-08-16)*: the v7.8.0 **left rail** — its glyphs (✎ new graph, ＋
      save, 📚 library, ⚙, ☀/☾, ?) and the fact that the list under them is
      your saved graphs — and the **ask's own controls** (▽ Filters and the
      📚 source scope — a labelled chip row under the bar with no graph, bare
      icons on the Chat row with one, since v7.11.0; the 🔍 Find papers
      toggle that used to sit beside them became `@` in v7.18.0),
      which today only the tour explains, and the tour is a one-time read.
      The docked half is the sharper case: there they are icons and nothing
      else.

      **The ask:** one place that lays out the vocabulary. Candidates worth
      pricing against each other — a tour step (fits the existing help
      surface, but the tour is a one-time read and this is reference
      material); an expandable "what am I looking at" panel off the legend
      (discoverable exactly when the question occurs); or a help/? overlay.
      Reference material argues against the tour.

      **Do this after "A filter chip for teacher-discovered nodes"** (below),
      which adds a control this page would have to describe — documenting a
      vocabulary that's about to change is work done twice. It's also the
      reason to keep resisting new
      colours — the fewer arbitrary hues, the shorter this page is.
      *(Patrick's ask, 2026-08-15.)*

      *Node size is now in the Citation Graph tour* (v9.46.0, Patrick,
      2026-12-14): its first stop and "Reading the graph" both say a bigger
      circle is a more-cited paper. The rest of this item stands.

- [ ] **Balance the chat bar's clear and stop glyphs** — the send icon
      shipped as a heavier upward chevron in v8.48.1. Review the bin
      (`.ask-clear svg`, 19px) and stop square (`.stop-glyph`, 9px) alongside
      it, so the controls feel balanced inside their 34px circles and the
      send/stop swap stays steady. The remaining half of the icon-sizing
      item from the `todos.md` inbox, 2026-08-14.

- [ ] **Animate the arrival of the graph** — the sibling of the chat-motion
      work that shipped in v6.15.0 (see [docs/history/](docs/history/README.md)),
      and the bigger of the two. Today the landing→graph
      transition is a cut: the chat is the page, then the graph simply *is*
      there and the chat is a side panel. The ask is a **zoom-in fade into the
      graph while the composer glides out of the way to the side** — one
      continuous move that says the conversation became the map, rather than
      two surfaces swapping places.

      **Parked 2026-10-06.** A first cut lives on the local branch
      `feature/motion-graph-arrival` (one WIP commit, not pushed): the camera
      eases in from 0.55× to the fit over 900ms, the composer glides to its
      dock by FLIP over 700ms, and a temporary `?arrival=overlap` switch
      compares "hide until the layout settles, then zoom" against "zoom while
      it settles". Patrick wasn't sold on the look, so it's on hold — revisit
      the feel before choosing a mode.

      **What makes it feasible.** The Teacher element deliberately stays at a
      single position in the tree across the switch (v6.13.0) — only its class
      changes, `.teacher.landing` → docked — precisely so entering graph mode
      doesn't remount it. So the composer's journey is a style change on one
      persistent element, which is the one case CSS can actually animate. The
      catch is *what* changes: `width: 100%` + `flex: 1` + `padding` →
      `width: 340px` + `flex-shrink: 0` + a left border, plus an inner
      `width: min(720px, 100%)` reading column that has to narrow at the same
      time. Some of that transitions cleanly and some doesn't (flex shorthand
      changes don't), so the first task is finding the subset that does — or
      committing to a FLIP-style transform, which animates smoothly regardless
      but needs the before/after boxes measured.

      **The graph half.** `GraphExplorer` already has the hook: a one-shot
      `zoomToFit(400, 60)` latch fired from `onEngineStop` once the force sim
      settles (`fitDone`). A zoom-in entrance is that same camera move started
      from further out, plus an opacity ramp on the canvas — so the sequencing
      question is whether the fade waits for the sim to settle (clean, but the
      first layout tick is the slowest) or overlaps it (livelier, but the user
      watches nodes shuffle into place). Worth trying both; the honest answer
      may be that a settling graph is *worth* watching.

      **Constraints inherited from the ticket above:** one motion language for
      both, a `prefers-reduced-motion` path for everything added, and no
      re-animation on a *re-seed* — a graph already on screen being replaced is
      a different, quieter event than the first one arriving, and the
      transcript survives it on purpose. *(Patrick's ask, 2026-08-14.)*

- [ ] **A filter chip for teacher-discovered nodes** — discovered papers
      (dashed ring, drawn when the researcher's `expand_node` attaches them)
      have no filter control and are **always shown**; `GraphControls`
      renders chips only for `REL_TYPES`. Give them a toggle alongside the
      relation chips so a busy post-Q&A graph can collapse back to the built
      neighborhood. *(The search-node half of this ticket went away in v7.3.0,
      which stopped drawing edge-less `search` nodes at all — the legacy pink
      only renders in old saves now. Its sibling "Rework the `search` node
      treatment" was retired 2026-10-02 for the same reason.)* *(From the
      `todos.md` inbox, 2026-07-14; absorbs the former "search nodes as a
      filter chip" ticket, 2026-07-07.)*
- [ ] **Grow the map from a search hit, instead of only leaving it** — split
      out of a since-deleted ticket on making a lone `@paper` re-seed visible
      — moot once v8.29.0 made opening an explicit Open button *(Patrick's
      idea, 2026-08-15; its own ticket 2026-08-16)*. Today a paper found by direct search can only **re-seed**:
      you leave the graph you were reading to go look at another one. But the
      provider knows whether an edge exists between that hit and the papers
      already on screen, and *"does this cite, or get cited by, anything I'm
      looking at?"* is one `traversal` call per candidate. Answered yes, the
      hit can join the current map **with its real citation edge** — turning
      search from a way out into a way to reach distant work.
      **The constraint it must respect:** the graph only draws edges somebody
      actually wrote (v7.5.0), so this adds a paper *and its real edge*, never
      a "related to" line — a hit with no edge to anything on screen still
      has nothing to attach to, and re-seeding stays its only offer.

- [ ] **Responsive layout + a collapsible icon side rail (mobile-friendly)** —
      the frontend assumes a wide desktop window; resizing squeezes the
      header until controls collide, and mobile is unusable. Patrick's
      sketch: much of the header (Library / Assistant / Sessions / data
      source…) collapses into a **hidden side panel behind a hamburger
      (☰)**, in the style of **Azure DevOps' left rail — icons visible in
      the collapsed strip**, one per function, expanding to labels.
      **Before building: ask Patrick for examples/images of the look he
      wants.** Substantial: touches the header, panel overlays, and the
      canvas-resize plumbing; probably lands in stages (desktop-narrow
      first, true mobile after). *(From the `todos.md` inbox, 2026-07-18.)*

      **Half of this shipped as v7.8.0** — the rail exists, collapses to a
      56px icon strip, and swallowed the header outright, which was the
      sketch's whole left-hand side. (v7.11.0 added the Azure DevOps gesture
      the sketch was drawn from: drag the handle past the floor to fold it,
      drag the folded edge to bring it back.) What's left is the *responsive*
      half:
      the layout still assumes a wide desktop window, and nothing reflows or
      re-clamps as the window narrows. Re-price the remainder against
      the rail as built rather than against the original sketch.

- [ ] **Let a source be renamed after upload, so chat references are readable**
      — an uploaded source carries whatever name it arrived with, and in a chat
      citation that's often unreadable: a hashed PDF filename, or a URL slug for
      a web page. Give the library an **alias** — an editable display name set
      after upload — and render *that* wherever the source is named to the user
      (the `[Sn]` marker's resolved title, the trace chips, the library list).
      Matters more since v8.51.0 made a library citation a link that opens
      its PDF at the page (see [docs/history/](docs/history/README.md)): a
      control whose text is a hash is a poor control.
      **Design notes:** the alias is presentation-only — retrieval, embeddings,
      and the stored source id must not key on it, or renaming would invalidate
      the index. Keep the original name visible somewhere (tooltip, or beneath
      the alias in the library list) so a source stays identifiable. Worth
      deciding whether an alias also reaches the *agent* — the researcher sees
      source titles when it decides what to search, so a clearer name may help
      it too, but that makes the alias semantically load-bearing rather than
      cosmetic. Default to presentation-only unless there's a reason.
      *(From the `todos.md` inbox, 2026-08-09.)*

- [ ] **Light-mode relation colors — darker & higher-contrast** — the v6.2.0
      light/dark toggle deliberately left the *relation* palette unthemed (gold
      seed, blue references, green landmarks, pink search were chosen to read on
      either background, so only the neutrals flip). In light mode those read a
      touch washed out against the off-white; give the reference-type colors
      **darker, more contrasting** variants for light while keeping the soft
      off-white and grey neutrals. This revisits the "relation palette is not
      themed" call from that ticket — so it's a light-only override of the shared
      relation colors, not a full re-theme. *(From the `todos.md` inbox,
      2026-07-20.)*

- [ ] **Default the theme to the browser's `prefers-color-scheme`** — v6.2.0
      deliberately did *not* read `prefers-color-scheme` (dark-first app; a light
      OS setting shouldn't silently hand a first-timer the alternative), seeding
      the opening theme from `ui.default_theme` instead. This flips that: for a
      browser with no saved choice, honor the OS preference by default. Decide
      how it composes with `ui.default_theme` — does the config default become
      the fallback when the OS expresses no preference, or does the OS win
      outright? — and keep the explicit ☀/☾ toggle authoritative once the user
      picks. Touches `ui/theme.ts`'s `readStored` / `applyConfiguredDefault`
      rule. *(From the `todos.md` inbox, 2026-07-20.)*

- [ ] **A startup discovery feed — hottest & latest papers** — the app opens to
      a bare chat bar; give it a landing **feed of papers to click into**, with
      a **tab switch** between *Hottest* (trending / recently most-cited) and
      *Latest* (newest) across all fields. Clicking a paper seeds its graph, the
      same as a search hit. **The hard part is the data, not the tabs:** neither
      S2 nor OpenAlex exposes a plain "trending" endpoint, so *Hottest across all
      fields* needs a defined signal (e.g. recent papers ranked by
      citation-velocity, or a curated set) and *Latest* a cross-field recency
      query — decide the source and its caching before building the UI. *(From
      the `todos.md` inbox, 2026-07-20.)*

- [ ] **A new loading screen for the Citation Graph** — today a build is a
      spinner card with a progress bar over an empty canvas. Shape not yet
      decided. *(From the `todos.md` inbox, 2026-10-09.)*

- [ ] **Expanded papers get their own colour and tag** — the papers a
      **+ References** / **+ Citations** hop pulls onto the graph are coloured
      and badged exactly like the seed's own references (blue) and citations
      (green), so once a graph has grown you can't tell the seed's
      neighbourhood from what an expansion brought in. Give a *reference of an
      expanded paper* and a *citation of an expanded paper* colours and tags
      of their own, distinct from the seed's and from each other. Papers the
      expansion shares with the seed keep their seed colour. *(From Patrick's
      notes, 2026-11-06.)*
      **Parked, 2026-11-07.** Patrick's clarification: what's unclear is what
      the *expanded paper* is to the seed, since its pink hides whether it was
      a reference or a citation. A first cut coloured the expanded paper by
      that relation (violet for an expanded reference, teal for an expanded
      citation, pink for a paper an earlier hop brought in, with matching panel
      tags and legend entries). On a real graph (Atari, a few hops deep) it was
      *more* confusing, so it was backed out unshipped. Rethink before another
      cut: three more fill colours on top of the relations didn't help, and the
      answer may lie elsewhere (the edge, a label, the panel only).

- [ ] **Opening a paper from a fresh exploration or search starts a new
      chat** — since "One chat, every view", a paper keeps no conversation
      of its own and Nova talks in whichever chat you were last in. That's
      confusing in one case: opening a paper *fresh*, from a new exploration
      or a search, drops you into an old chat that is about something else.
      There, start a new chat (deletable like any other, so a reader who
      wanted the old one loses nothing). A small fix for a confusing moment,
      not a redesign: opening a paper from within an exploration's ongoing
      talk keeps today's behaviour, and the shared-chat model stays. Update
      the home tour's "One chat, every view" stop and the Nova stops if
      their wording no longer holds. *(Patrick, 2026-12-01.)*

### Enhancements & tech debt

- [ ] **Apply Default Models picks from a list Patrick writes** (Patrick,
      2026-12-31) — the button picks odd models. **Waiting on Patrick's
      list:** which model for which agent, per vendor.
      - **Why it's odd today:** nothing is chosen by hand. `_tiers`
        (`routes/settings.py`) guesses one *advanced* and one *light* model
        per vendor from the names in its listing (the first "sonnet", the
        first "mini", the first "flash"), and every agent gets one of the two.
      - **The agent split is wrong in places too.** It's written twice and
        the copies differ: Settings gives the briefer and ranker the advanced
        model, first-run setup (`SetupModal.tsx`) the light one. Both give the
        visualizer the light one, though `config.example.json` has it on
        Sonnet.
      - **Shape:** one table in the backend, vendor → agent → model, that
        Settings, setup and the button's tooltip all read.
      - **To settle:** what happens when a listed model isn't in the vendor's
        listing (retired, or not on that key), and Ollama, where the models are
        whatever the reader has pulled, so a fixed list may not fit.

- [ ] **Agents apart from features** (Patrick, 2026-12-29: "a tutor need
      not be a KG lesson only agent, just like the briefing agent isn't just
      for Frontier or Lookout alone"). An agent is a job any feature may use.
      Settled and in force since v10.38.0: an agent never uses another's
      settings, and a knob is named for the job (`agents/README.md`). Left:
      - **Shared types out of the tutor's package**: the summarizer's
        `section.py` imports `LessonEvent`, `LessonSources`,
        `LessonSummary`, `SectionRead` and `images` from `tutor`. Move what
        both speak to a neutral module.
      - **The tutor's knobs are named for lessons** (`lesson_words`, "Images
        per lesson"), and its blurb says it "Builds the Knowledge Graph".
      - **Then each other agent**: its name, blurb, README and knobs should
        say what it does, not which view shows it. Renaming a knob breaks a
        saved `config.json` (a clean switch is fine; say the manual step).
- [ ] **`/api/settings` stops returning whole keys** — from Patrick,
      2026-12-28, after v10.32.2 closed the API to other websites. The
      answer still holds every provider's key and the Jupyter token in
      plain text, so a script running inside the app's own page (an XSS
      bug) could read them there. Return only whether each is set, with
      its last four characters. **The catch:** the modal edits the whole
      file and `PUT` replaces it, so a save must keep the keys that weren't
      retyped, and clearing one must stay possible. `SecretInput`'s reveal
      would then show only a key being typed. An XSS check of what the app
      renders from papers, the web and Nova belongs with it.

- [ ] **CodeQL on the repo** — from Patrick, 2026-12-28, weighing additions
      to the release gate (SonarQube was considered and passed over: much
      of it is code-quality checks that ruff, mypy and oxlint already
      make). It follows data through the code to find injection, unsafe
      paths and the like, for Python, TypeScript and the workflows; free on
      a public repo. GitHub's default setup is a repo setting, no workflow
      file. It runs after a push, so it reports rather than gates.

- [ ] **Dependabot alerts** — from Patrick, 2026-12-28. Off today, so a new
      vulnerability in a dependency is noticed only when Trivy next runs in
      the gate. Alerts come as they're published; a repo setting. To settle:
      whether to turn on its automatic fix pull requests too, or keep bumps
      by hand.

- [ ] **Ruff's security rules (`S`) in the gate** — from Patrick,
      2026-12-28. Seconds, and local, unlike CodeQL. 59 findings in `src/`
      to go through first: 33 SQL strings (`S608`), 21 URL opens (`S310`),
      2 asserts, 2 subprocess calls, 1 XML parse (`S314`). Fix the real
      ones and give the rest a `noqa` saying why, rather than turning a
      rule off.

- [ ] **GitHub Actions pinned to commits** — from Patrick, 2026-12-28. The
      workflows use movable tags (`actions/checkout@v7`,
      `pypa/gh-action-pypi-publish@release/v1`), so an action taken over
      upstream would run in the release and could publish to PyPI as us.
      Pin each to its full commit SHA, the version in a comment beside it.
      Pins go stale by themselves: Dependabot's version updates for
      `github-actions` can bump them.

- [ ] **Tags follow a non-arXiv paper across providers: pass DOIs through**
      — from Patrick, 2026-12-24, at v10.12.0's review ("the non-arXiv
      papers bother me"). Since v10.12.0 a paper's tag remembers the keys
      the paper is known by (`store/chats`' `paperKeys`: its `provider:id`,
      `arxiv:<id>`, `doi:<doi>`), so a paper deleted and opened again, or
      opened from another provider, picks its tags back up, and `openPaper`
      opens the existing thread rather than a twin. Across providers that
      works only through an arXiv id or an OpenAlex id that is itself a DOI:
      a Semantic Scholar node carries no DOI to the frontend, so a
      non-arXiv paper opened once from Semantic Scholar and once from
      OpenAlex stays two papers to a tag. **The fix:** normalize a `doi`
      onto every node and paper detail (Semantic Scholar's `externalIds.DOI`,
      OpenAlex's `doi`), lowercased without its `https://doi.org/` prefix,
      and have `paperKeys` read it. Content hashes were weighed and left
      out: most papers have no PDF to hash, and the providers' abstracts
      differ. Tags written before v10.12.0 carry no keys and stay as they
      are.

- [ ] **A source's embedding model, chosen in its Re-chunk dialog** — from
      Patrick, 2026-12-22, at v10.0.0's review; split out so the rail could
      ship. The Re-chunk dialog gets the embedding model dropdown Settings
      has (the same `EmbeddingModelPicker`: suggested models, Hugging Face,
      or a typed id, each with its query prefix), and re-chunking embeds
      that one source with the model picked, without touching the Settings
      default. Patrick's decision: **a one-time override**. The dropdown
      always opens on the Settings model; nothing remembers the pick, and
      the choice applies only to that run. (Assumed, to confirm when
      built: a later library re-embed, after Settings' model changes,
      re-embeds that source with the default like the rest.)
      - **The library has one model today**, and that's what changes: one
        vector table (`chunks_vec`, as wide as the model's vectors), one
        record of the model in `library_meta`, one model loaded
        (`services/sources/embeddings.py`'s singleton) and one staleness
        check. A source on another model needs its model recorded on the
        source (with its query prefix), a vector table per model (widths
        differ), and models loaded side by side, keyed by id.
      - **Search runs each source with its own model**: the query embedded
        once per model in use among the sources searched, each model's
        vector ranking one more input to the RRF fusion `retrieval.search`
        already does (ranks, not raw scores, so models with different
        similarity scales fuse fairly).
      - **The form follows the model**: a size in tokens is that model's
        word-pieces, so the limit (`max_tokens`) and token counting come from
        the picked model, not the default.
      - **Staleness is per source**: the Settings notice counts the
        passages not embedded with the default; the source's tooltip names
        its model when it isn't the default.
      - Memory: each distinct model in use stays loaded (MiniLM ~90 MB, the
        larger ones far more), worth saying in the dropdown's hint.
      - **Parked 2026-12-22** (Patrick: "also a large ticket"), after a
        first look at the code. Size: about half of Sources in Explorations (v10.7.0), mostly
        backend (`embeddings.py`'s singleton becomes a registry by model id;
        `store.py`'s one `chunks_vec`/`library_meta`/`is_stale` become per
        model and per source; `retrieval._vector_search` runs once per model
        in scope, fused by `_rrf_fuse`; Re-chunk needs an endpoint for the
        picked model's `max_tokens`, which loads, maybe downloads, it).
        **Decide before building:** (1) the staleness bullet above conflicts
        with the override: counting override sources as stale would nag to
        re-embed and the re-embed would wipe them; the likelier rule is
        "stale = embedded with the default and the default changed since",
        overrides never stale; (2) whether a library re-embed keeps an
        override's model or resets it (the assumption above); (3) whether a
        smaller first cut (only same-width models, one table) is worth it.

- [ ] **Rename Teacher and Assistant to Nova in the code** — Patrick,
      2026-10-30. The UI has said **Nova** since v9.0.0, but the code still
      splits one assistant across two frontend packages named for its past:
      `frontend/src/teacher/` (the panel, `Teacher.tsx`, the composer and
      its pickers, `useConversation`, `transcript/`, `teacher.css`) and
      `frontend/src/assistant/` (the stream engine, `askAt`, tags, the
      launcher, the dock's chat picker). To Patrick they're the same thing,
      and a reader of the code has to learn the history to know where
      anything lives. v9.0.0 kept "assistant" in the code on purpose
      (`assistant/README.md`); this reverses that. The shape to start from:
      - **One package, `frontend/src/nova/`**, its sub-packages kept
        (`nova/transcript/`), `Teacher.tsx` → `Nova.tsx`, and the files
        grouped by what they are (panel, composer, asking, tags) rather
        than by which package they came from. `test/` mirrors it.
      - **CSS too**: `teacher.css` and its `.teacher-*` classes (about 80
        uses there, a dozen more in components), so the stylesheet and the
        markup say the same name.
      - **Docs in the same change** (CLAUDE.md, "Every package has a
        README"): merge the two READMEs into `nova/README.md`, and fix every
        README that names either package: `frontend/src/README.md`'s map,
        `frontend/test/README.md`, cross-references in `reader/`,
        `knowledge/`, `store/`.
      - **Leave alone unless decided**: the `/api/assistant` routes and the
        backend's `assistant` orchestrator (an API contract, and the backend
        has no "teacher" package, only the word in prose), and anything
        persisted, such as saved session fields or `localStorage` keys, so
        no existing save or setting breaks.
      - **Mechanical, so in one sweep**: about 40 files import from the two
        packages. `git mv` keeps history; the gate (tsc, oxlint, vitest)
        catches a missed import.
      - **The UI copy is done** (v9.11.1, 2026-11-17): a sweep of every
        user-facing string (tooltips, hints, tour, the cards, the server's
        on-screen errors) put "Nova" where "teacher", "assistant" or the
        Knowledge Graph's "tutor" had survived v9.0.0. Settings → Agents →
        Tutor keeps "the tutor", the name of one of Nova's agents. What's left
        here is the code and its comments and READMEs ("the teacher's scope"
        and the like).

- [ ] **Publish only from a commit whose CI is green** — filed 2026-10-24
      after v8.36.1 through v8.38.0 published while CI on `main` was red
      (a HIGH CVE in `filelock`, fixed in v8.38.1; the story is in
      [docs/bugs/](docs/bugs/README.md)). Today `release.yml` runs on the `v*`
      tag alone and never looks at `ci.yml`, so a red gate doesn't stop a
      PyPI upload, and a PyPI version can't be replaced, only yanked.
      Options, roughly in order of preference:
      - **Run the gate inside the release**: make `ci.yml` callable
        (`workflow_call`) and give `release.yml`'s build job `needs:` on it.
        The release then re-runs the whole gate on the tagged commit,
        including a fresh Trivy scan (about 6 minutes, Windows being the
        slow leg), and can't publish past a failure.
      - **Check the tagged commit's CI result** in a first job (`gh api`
        on its check runs) and fail unless `ci.yml` passed. Cheaper, but CI
        may still be running when the tag lands, so it needs a wait loop.
      - **Trigger the release from CI** (`workflow_run` on `ci.yml`
        completing). Least preferred: it changes which workflow publishes,
        and trusted publishing names the workflow file.
      Constraint for any of them (CLAUDE.md, "Quality gate"): PyPI's
      trusted-publisher config names `release.yml` and the `testpypi` /
      `pypi` environments, so keep that filename and those environments;
      the environments' deployment rules live outside the repo. Rehearse
      through the TestPyPI `workflow_dispatch` before a real tag.

- [ ] **Deleting a running thread or exploration resurrects it; a search in
      General once spawned a whole new exploration** — filed 2026-09-17 from
      Patrick's browser round on v7.26.0, deliberately *not* investigated
      yet: it was late. Two symptoms, probably one family of cause.
      (1) Delete a thread or an exploration **while its stream is still
      running** and "some funky behaviour starts": the deleted thread or
      exploration comes back. The likely shape: the stream keeps writing
      into the transcript keyed by the dead id (`streamStarted`/`turnStarted`
      target `byKey[key]` — see `store/transcript.ts` and `useConversation`'s
      captured `activeKeyRef`), and the autosave / `threadActivated` /
      browser-close outbox (`store/threadPersistence.ts`) then re-saves a
      record whose owner was removed, or `explorationRemoved` (which only
      deletes local ownership "so a pending save cannot resurrect a
      deletion", per its own docstring) isn't enough when the save is
      *already* in flight. (2) A **direct search sent from General** landed
      in a **brand-new exploration** with the search as its thread, instead
      of in the General thread of the one on screen — not reproduced yet;
      look at how `useDirectSearch` (no explicit key: `turnStarted(query)`
      resolves to `activeKey`) interacts with a thread switch or a fresh
      `newExploration()` at the moment of send. First step is a reliable
      repro of each with the Redux devtools open, then decide whether the
      fix is "a stream aborts when its owner is deleted" or "a save is
      refused for an owner that no longer exists" — both, probably. Check
      the v7.22.0 threads entry in `docs/history/` and the v7.16.0 autosave
      entry for the invariants those were supposed to hold.
- [ ] **`astronaut corpus verify` mistakes a tidied-up release for a destroyed
      one** — deleting a release's `raw/` shards once its ingest succeeds is
      **supported and documented** (`corpus/paths.py`'s module docstring: "A
      release's `raw/` shards remain deletable the moment its ingest
      succeeds"), and Patrick did exactly that to the 2026-08-05 release on the
      Mac — 47 GB of Parquet left, `raw/` gone, `download.json` still listing
      all 455 shards `done`. Run `astronaut corpus verify` against that release now
      and `_inspect_shard` hits `not target.exists()` for every shard and
      reports **455 × "missing"**. With `--repair` it would then cheerfully
      **re-download all ~408 GB** — a spectacular answer to "please check my
      corpus is OK", on a release that is perfectly fine. (Reproduced offline
      against the real release, feeding `download.json`'s shard names in as the
      listing: 395/395 citations shards came back `missing`, no network needed
      — `_inspect_shard` short-circuits before it probes a size.)

      **The fix is a precondition, not a per-shard change:** `verify_release`
      should notice that the dataset's raw directory is absent or empty and
      return a distinct "raw shards deleted — nothing to verify, the ingested
      Parquet is what matters here" outcome, rather than a per-shard verdict.
      Worth deciding at the same time whether `--repair` should refuse (or
      demand confirmation) when the miss count is *everything*, since that
      shape is far more likely to be a tidied release than a corrupted one.
      Note `astronaut corpus download`'s behaviour on the same state is
      **correct and should not change** — shards gone means re-fetch, which is
      what "a re-ingest just means a re-download" promises.

      Shipped in v7.12.0 and found the same night; no data at risk, but the
      command is a footgun until this lands. *(Found 2026-08-16.)*

- [ ] **Exercise the corpus downloader's unproven recovery paths on Windows** —
      v7.12.0's guard is covered by 16 offline tests against a fake `urlopen`,
      but three paths have **never run against real S3**, and all three only
      fire on the rare/awkward cases the tests had to simulate: (1) the **416
      disambiguation** (`_settle_range_past_eof` — is a `.part` at/past EOF a
      complete shard to promote, or over-long garbage to discard?), (2) the
      **mid-verify URL refresh** (a 400-shard verify outliving the signatures
      it started with), and (3) **`verify --deep`** at full scale, which
      decompresses ~400 GB. The Mac can't test any of it — its raw shards are
      deleted (see the ticket above) — so this rides on the **Windows machine**,
      which still has its shards, or on the next monthly release pull.

      Cheap and worth doing in the same pass: run `verify` (fast, size-only)
      against a corpus whose shards are intact and confirm it reports a clean
      bill, since tonight's evidence that the shards *are* intact came from a
      hand-rolled `gzip -t` sweep rather than from the command itself. See
      `docs/bugs/`'s "A dropped connection looks exactly like a finished
      download" for why each path exists. *(Found 2026-08-16.)*

- [ ] **Rename `integrations/` to `providers/`** — `src/curious_astronaut/integrations/`
      holds one subpackage per external data source (`semantic_scholar/`,
      `openalex/`, `arxiv/`), and "integrations" is the vaguer word for what
      they are: the app already says **provider** everywhere else — the
      `Provider` type, `resolve_provider`, `config.providers`, the header's
      "Data source" dropdown, the per-provider cache keys. One name for one
      concept. **Blast radius is wide but shallow:** the package is imported
      from routes, services, and every agent (`from ...integrations import
      openalex`), so it's a mechanical sweep plus the READMEs that name it
      (`src/README.md`'s map, `services/graph/README.md`, `agents/README.md`).
      Two things to check while doing it: `providers` is already a *config
      section* name, so make sure the docs distinguish the package from
      `config.providers`; and `arxiv/` is not a graph provider at all (it's an
      id parser and a category vocabulary), so decide whether it belongs under
      the new name or somewhere else before the rename cements it. *(From the
      `todos.md` inbox, 2026-08-15.)*

- [ ] **The researcher is slow next to plain Claude or ChatGPT — find out
      why, then decide what to trade** — Patrick's read is that it's the web
      search; the evidence says it's the *shape of the run*, and the ticket
      should start from that rather than from the hunch. *(From the `todos.md`
      inbox, 2026-08-15.)*

      **What one real turn looks like** (`data/curious-astronaut.log`, 2026-08-15
      21:23–21:24, "what's new in quantum computing?"): ~31s wall clock for
      `searches=1 passages=6 paper_searches=3 web_searches=1 web_pages=8`.
      That is **three scout runs**, and a scout is not one call — the logged
      `find_papers` line shows a single run issuing four lookups (two
      searches, two `more_like` hops). So the turn is a Sonnet researcher
      taking a step, waiting on a Haiku sub-agent that is itself taking
      several steps, each waiting on a provider — **serial all the way down**,
      by construction: the scout's tools are `sequential=True` because they
      mutate shared deps, and the researcher's are too.

      **Why the comparison isn't quite fair, and where it still stings.**
      Claude answers from weights with one round-trip; this reads real
      sources and tells you which. That difference is the product, not a
      regression. But a reader doesn't experience "grounded" — they
      experience 31 seconds, and three of those scout runs may have been one
      question's worth of need.

      **Levers, roughly in order of value-per-risk.** (a) **Run independent
      tools concurrently** — `search_web` and `find_papers` for *different*
      needs don't touch each other's state; the sequential flag is about deps,
      and the parts that genuinely share deps are inside one scout, not
      across two. (b) **Show more, sooner** — the direct-search work proved
      the reader will happily watch a search that is visibly working
      (v7.6.0); the researcher already streams trace chips but sits silent
      through the long middle. (c) **Cap the fan-out** — three paper searches
      for one question may be the prompt's "one call is the floor, not the
      ration" landing too hard. (d) **Model tier per worker** — already Haiku;
      little left. **Measure before touching (a)**: instrument per-step
      timings so the split between model time, provider time and waiting is a
      number, not a guess. A prior latency complaint on this same path turned
      out to be six S2 429s from running keyless — worth ruling out first,
      every time.

- [ ] **Re-evaluate where the frontend lives and what its folder is called** —
      **it stays in this repo for now** (Patrick, 2026-08-09); this is about
      *placement and naming*, not extraction. `frontend/` is a generic name
      inherited from `npm create vite`, and it sits at the repo root as a peer
      of `src/` — which reads oddly now that the backend is a proper src-layout
      package (`src/curious_astronaut/`) and the frontend is the larger of the two trees.
      Options worth weighing: rename in place (`web/`, `ui/`, `app/`, or
      something brand-specific); move it under a shared parent so the two halves
      are visibly siblings (`packages/`, `apps/`); or leave it and just write
      down *why*, which is a legitimate outcome. **What makes this
      non-trivial** is the blast radius of a rename — `frontend/` is named in
      `.pre-commit-config.yaml`'s two hook patterns, `noxfile.py`'s `vitest`
      session, both `bin/setup` scripts, `.github/workflows/ci.yml`,
      `.gitignore` (`frontend/dist/`), the Flask static-serving path, and a
      good deal of prose across `README.md`, `CLAUDE.md`, and the READMEs
      themselves. Do it as one mechanical sweep with the gate green on both
      sides, or not at all — a half-renamed tree is worse than either end
      state. Note the packaging work (v8.1.0) got there
      first: `frontend/dist` is now named in `hatch_build.py` and in
      `pyproject.toml`'s `artifacts`/sdist `include` lists as well, so a rename
      has two more call sites than it did. *(From the `todos.md` inbox,
      2026-08-09.)*
- [ ] **Scrub the STOP/SKIP docs & memories once citation-thresholding supersedes
      them** — a deliberately-deferred cleanup, **gated on** the "Replace the
      STOP/SKIP citation rules with a citation-threshold predicate" ticket
      (Citations & graph data) actually landing. While STOP/SKIP still ship, their
      docs stay accurate and must remain. The moment the predicate replaces them,
      a large body of material goes dead at once and should be revised in one
      pass: `docs/landmark-vocabulary.md` (STOP/SKIP/tau/anchor — most of it),
      `docs/predict-vs-compute.md` (its whole regime table is about the rules
      being replaced), the STOP/SKIP/tau rows in `docs/constants.md`, the relevant
      `docs/configuration.md` prose, and the STOP/SKIP-era memories. `history/`
      and `bugs/` stay **verbatim** as always. (The 2026-07-22/23 research-reset
      scrub already retired the *model/pipeline* material; this ticket is the
      *rules* half, which couldn't go until the rules do.) *(Filed 2026-07-23.)*
- [ ] **Audit every constant in `src/` for config-knob-worthiness — then decide
      which knobs belong in the UI instead** — a systematic pass over the
      module-level constants (`NBUCKETS`, `_RANK_POOL`, `_MAX_OFFSET`,
      `PER_YEAR_CAP`, `_LATEST_WINDOW_MONTHS`, `UNBOUNDED_LANDMARK_CAP`, the
      retrieval/chunking numbers, agent extras defaults, …) asking of each:
      should this be a `config.json` knob? The audit needs the lesson the
      v6.0.0 count-caps purge taught as its filter — knobs nobody turns are
      *deletion* candidates, so "could be configurable" is not the bar;
      "someone would actually turn it, and turning it is safe" is.
      Fitted constants (`PER_YEAR_CAP`, `tau`/`max_span`) and API-reality
      constants (`_MAX_OFFSET` is what S2 serves, `NBUCKETS` is baked into the
      ingested corpus layout) probably stay code. **Part two, a separate pass
      once the knobs settle:** decide which config knobs graduate out of the
      file entirely and live **with the user** in the settings modal (shipped
      v6.1.0 — this pass feeds it a candidate list). End state worth aiming at: config
      holds operator concerns (paths, keys, ports), the modal holds user
      preferences, and code holds fitted or structural constants. *(From the
      `todos.md` inbox, 2026-07-17.)*
- [ ] **Gate research notebooks — nothing executes them, so they rot silently**
      — a committed notebook output is a *claim*, and nothing checks it. Under the
      old (now-deleted) `research/` layout, two of three notebooks had been
      un-executable since the src-layout migration and nobody noticed, because no
      nox session runs a notebook; `precommit` lints notebook *identifiers*, which
      makes them feel covered while their correctness is checked by no one (see
      `docs/bugs/` → "Two of the three research notebooks had been un-executable
      for weeks"). **Carry this forward into the rebuilt research** (the
      `research-reset` restart): whatever notebook lives beside a fitted artifact
      needs a `notebooks` nox session running `jupyter nbconvert --execute` over
      it. **The design question that stops it being a one-liner:** the gate must
      never hit a live API or need the corpus machine, so it needs a rule for
      what's includable (offline, committed inputs only) and a per-notebook opt-out
      rather than globbing everything — and the pipelines' **collectors** (which
      call live APIs) stay uncovered for the same reason. Fold this into the
      research-rule decision before rebuilding the pipeline plumbing. *(Found while
      renaming the budget vocabulary, 2026-07-16; re-scoped for the restart
      2026-07-22.)*
- [ ] **Swap the hand-rolled `urllib` clients for `httpx`** — S2, arXiv
      (`client`/`fulltext`/`figures`), and OpenAlex all hand-roll stdlib
      `urllib` (manual `Request`/`urlencode`/`HTTPError` plumbing); only HF uses
      a library, and that's the `huggingface_hub` *SDK*, not a generic HTTP lib.
      The original "no third-party HTTP dep, tiny deploy" rationale (baked into
      the S2 client docstring) is now **moot**: `httpx` (0.28.1) is already in
      the tree transitively via anthropic/pydantic-ai, so adopting it for our
      clients adds **zero new install** — and it's more readable
      (`client.get(url, params=…).json()`, `raise_for_status()`,
      `resp.status_code`), gives connection pooling, and makes the three REST
      clients consistent with each other and with the httpx the app already
      runs on. **Keep** our own throttle-lock + backoff + error-taxonomy
      wrappers (the load-bearing logic a library doesn't replace — so the win is
      readability/consistency, not less retry code). **Don't** adopt provider
      SDKs (`pyalex`, `semanticscholar`): they'd hide the throttle/cache/paging
      control we deliberately own. Before building, pin to the real `httpx` and
      check what's pulling the odd `httpx2` (2.5.0) in the lockfile. *(From a
      session design question, 2026-07-09; staged behind the OpenAlex hybrid
      ship.)*
- [ ] **The search cache is keyed on the literal query, so near-identical
      searches never reuse each other** — `agents/traversal.py:163` builds
      `search:{provider}:{query.strip().lower()}:{years}:{limit}:{fields}`, so
      the key is the raw string the user typed. "dqn" and "deep q-network"
      are different keys, and a result cached under one is invisible to the
      other even though the scout would expand both to the same searches.
      Patrick's report is exactly this shape: a paper he had already found
      didn't come back from cache on a differently-worded search for it.

      **Confirm the diagnosis before building** — it is also possible the
      entry simply expired (`config.graph.cache_ttl`, a day) or that the
      scout's expanded queries differ run to run, which would make the raw-key
      question moot. Log the key on hit/miss for a few real searches first.

      **If it is the key, the fix is a question of what to key on**, and none
      of the options are free: the scout's *expanded* queries (accurate, but
      only known after a model call — so the cache can't be checked before
      spending the thing it exists to avoid), a normalized/stemmed form of the
      raw query (cheap, catches "dqn"/"DQN " but not "deep q-network"), or an
      embedding-nearest lookup (catches paraphrase, but a nearest-neighbour
      cache can serve confidently wrong results and needs a distance
      threshold nobody has fitted). *(From the `todos.md` inbox,
      2026-08-28.)*

- [ ] **Replace every string `Literal` type with an `Enum`** — the backend leans
      on string `Literal[...]` unions in ~8 modules (relation types, event kinds,
      lecture modes, config choices — `agents/events.py`, `services/graph/model.py`,
      `agents/traversal.py`, `researcher/tools.py`, and others; ~30 occurrences).
      Convert **all** of them to proper `Enum`s — likely `StrEnum` so the JSON/wire
      values stay exactly the strings they are today — for one named source of
      truth, exhaustiveness, and refactor safety instead of the same literals
      retyped across modules. A whole-codebase sweep, not a targeted one; keep the
      wire format identical so snapshots, saved sessions, and the SSE protocol are
      unaffected. *(From the `todos.md` inbox, 2026-07-13.)*
- [ ] **A deploy strategy** — *(this ticket had three stages; **two have
      shipped** — CI in v6.10.0 and the build-and-publish pipeline in v8.2.0.
      See [docs/history/](docs/history/README.md). What follows is the remainder.)*
      Cutting a release is still hand-driven up to the tag (bump
      `pyproject.toml` → `uv lock` → merge → tag → push; see `CLAUDE.md`), but
      the tag now does the rest by itself. What was never started is deploy —
      there is no deploy story at all. Originally to
      define: a **repeatable build** (backend wheel + bundled frontend), how a
      **release** is cut and published, and **where/how the service is
      deployed**. **The first two shipped in v8.2.0**: `release.yml` now builds
      the frontend, builds and verifies the sdist + wheel, and publishes to
      TestPyPI then PyPI by trusted publishing, so a `v*` tag is the whole
      release. Packaging (distribution name, frontend bundling, installed-layout
      paths) shipped in v8.1.0 before it. **So all that remains of this ticket
      is deploy** — and it is the genuinely open one: no target has been chosen,
      and the service needs an LLM vendor (a key, or a local model beside it)
      and a writable `data/`, so it isn't a static host. **The first target
      shipped in v9.84.0**: a Docker image of the app, for local runs and
      ECR/ECS ([docs/docker.md](docs/docker.md)); keys from the environment
      and a published image are filed under Reach & access. *(From the `todos.md`
      inbox, 2026-07-20; narrowed 2026-08-09 when CI shipped, and again
      2026-09-27 when publishing did — leaving only deploy.)*

- [ ] **Reorganize the frontend's graph and knowledge packages** —
      `frontend/src/graph/` is really the *Citation Graph* (once the Paper Graph),
      named before the Knowledge Graph (`frontend/src/knowledge/`) existed, so
      the folders no longer say which graph is which. Rename and restructure
      them so the two graphs read as siblings, with shared pieces visibly
      shared, and bring the READMEs (`frontend/src/README.md`'s map
      included), tests (`frontend/test/` mirrors `src/`) and imports along in
      one sweep. *(From the `todos.md` inbox, 2026-10-20.)*
- [ ] **Measure the chunking strategies against retrieval quality** — the
      engineering half of "design chunking strategies" shipped in v9.34.0 (see
      `docs/history/`): four strategies, characters or tokens, a library
      default and per-source re-chunking. What's left is the research half the
      ticket started with: **judge them against retrieval quality on real
      library queries**, not by eye, and pick the default from that. Only
      measured so far: 900-character passages overflow MiniLM's 254 tokens
      11–13% of the time on the two RL textbooks, 0% in tokens — which argues
      for a token default (~200), left unchanged so an upgrade doesn't recut
      the next upload unasked. The best choice likely varies by document, so
      the output may be guidance in the UI as much as one default. A research
      problem (`research` branch). *(Split from the 2026-11-29 ticket at
      v9.34.0.)*
- [ ] **An embedding model per document?** — *a thought, not a plan
      (Patrick, 2026-12-09).* Since v9.37.0 the library holds one model's
      vectors and a model change means re-embedding it all. Per-document
      models would keep a vector table per model, embed each query once per
      model in use, search each table with its own query vector, and fuse the
      lists by rank — which hybrid search's RRF already does, and must, since
      scores from different models aren't comparable. The cost: every search
      loads and runs every model in use (memory and latency), and each upload
      asks which model. Worth it only for a genuinely mixed library where
      different models suit different documents; measure before building.
- [ ] **Remove the developer's name from the source code** — code
      comments across the backend and frontend credit design calls inline,
      as "(Patrick, 2026-11-30: …)" or "(v9.15.0, Patrick)": about 1,250
      mentions in roughly 500 files under `src/`, `test/`, `frontend/src/`
      and `frontend/test/` (2026-12-01 count, `git grep -c Patrick`). Reword
      them so the reasoning stays and the name goes ("a stop deep in the
      paper shouldn't leave you there", not "Patrick: …"). **Source code
      only:** `CLAUDE.md`, `OnePager.md`, `docs/` and the READMEs keep theirs.
      **Leave the file headers alone:** the copyright line and `Authors:`
      field ("Charles Patrick James <…>") are the MIT notice that
      `docs/licensing.md` requires, not an informal credit. Once swept, stop
      writing new ones: add a line to `CLAUDE.md`'s code conventions (credit
      goes in commits and `docs/history/`, not comments), and consider a
      grep-based pre-commit hook so it can't creep back.
      *(Patrick, 2026-12-01.)*

### Authorship & credit

> Filed 2026-12-25, after Patrick asked how worried to be about someone
> presenting Curious Astronaut as their own. The short answer: not very. MIT
> already requires anyone who copies the code to keep the copyright notice,
> and stripping it is infringement that a DMCA notice can take down. The
> years of git history, tags, PyPI timestamps and Sigstore attestations are
> strong evidence of authorship. What MIT does **not** require is credit in
> a fork's UI, README or marketing, and no license protects the *ideas*. The
> items below close those gaps cheaply. They are deliberately not about the
> license, which [docs/licensing.md](docs/licensing.md) settles. Shipped so
> far: `CITATION.cff` (GitHub's "Cite this repository" button), a "Name"
> section in the README saying the MIT License covers the code, not the
> name, and (v10.22.0) a Zenodo DOI for every release, concept DOI
> `10.5281/zenodo.25640055`.
> On 2026-12-26, untagged: the repo was submitted to **Software Heritage**
> ("Save code now", request 2812459; they re-crawl it from then on), and
> **[docs/authorship.md](docs/authorship.md)** became the plagiarism runbook:
> which cases are actionable, the evidence to gather first, a polite first
> request, DMCA notices, the name, and a light watch folded into the
> competitive sweeps. *Not legal advice; the two registrations are worth a short consult
> with an IP attorney if money ever rides on them.*

- [ ] **Register "Curious Astronaut" as a trademark (USPTO)** — the code is
      free to take, but the name isn't, and the name is what someone passing
      off a fork would trade on. Common-law rights already exist from use,
      and the README's "Name" section asserts them. Registration (about $350
      per class) makes them enforceable nationwide and allows ®. Start with
      a clearance search on the USPTO's trademark search. Class 9
      (downloadable software) on actual use: free open-source distribution
      under a name counts as use in commerce. Add Class 42 (hosted software)
      on an intent-to-use basis **only if** the paid hosted UI being weighed
      goes ahead; that's the scenario where a hosted copy under a confusable
      name would actually hurt. Until registration, ™ is the right mark.
- [ ] **Write up the research as a dated preprint** — the citation-coverage
      and landmark-selection work ([docs/citation-coverage.md](docs/citation-coverage.md),
      [docs/landmark-vocabulary.md](docs/landmark-vocabulary.md)) as an
      arXiv preprint (cs.DL; a first-time submitter needs an endorsement)
      or at least a blog post. This is the only item that establishes
      authorship of the **ideas**, which neither copyright nor the license
      covers, and it doubles as a discoverability item for *Reach &
      access*. Do the writing on the `research` branch.
- [ ] **Register the copyright with the US Copyright Office** — *moved below
      the trademark and the preprint on 2026-12-25: with AI-assisted code the
      copyright is the thinnest of these protections, while the name, the DOI
      and the dated ideas don't depend on who typed the code.* about $45–65
      online (eCO; the "Single Application" fits: one work, one author).
      You hold the copyright without registering. What registration adds is
      the right to sue in the US, and it unlocks statutory damages and
      legal fees only if it comes **before** an infringement starts (or
      within three months of first publication). That makes it cheap
      insurance, not urgent. Later versions are derivative works, so one
      registration of a current release covers the work to date;
      re-register a major version now and then. **Two things to settle
      before filing:** (a) **AI-assisted code.** The Office registers only
      human authorship and requires the application to disclose and exclude
      AI-generated material that is more than trivial. Much of this repo
      was written with Claude (the `Co-Authored-By` trailers say so). The
      human contribution (the design, the selection and arrangement, the
      edits) can still be claimed, but the claim has to be described
      honestly, and it makes the copyright on the literal code thinner than
      it looks. That is a real reason to lean on the DOI, the trademark and
      the write-up below more than on the copyright. (b) **Ownership.**
      Check the work employment agreement for an IP-assignment clause that
      reaches side projects; the claimant has to be the owner.
- [ ] **Credit in the app itself** — a line in Settings (or an About
      panel) naming the author, linking the repo and the license. MIT
      doesn't make a fork keep it, but a removed credit is conspicuous, and
      it tells users where the original lives. Small; mind the in-app-help
      rule if it adds a control.
### Larger phases

- [ ] **Phase 5 — Knowledge network: a short course on a paper's
      prerequisites** — workshopped with Patrick 2026-10-06; replaces the old
      "Concept mindmap" phase (its *bridge* half survives as its own phase
      below). The goal, in Patrick's words: the user should **feel like they
      are taking a short course on the paper's dependencies and
      prerequisites**. Ships as two tickets, each its own minor version, in
      this order:

      **5a — Thread card home ✓, shipped in v8.13.0** — paper threads open
      on a card home (Citation Graph + Knowledge Graph cards, as since
      renamed), and the graph builds only when its card is opened. The full
      story is in [docs/history/](docs/history/README.md).

      **5b — Knowledge Graph ✓, shipped in v8.14.0** — a graph of the
      *ideas* the paper rests on: the paper in gold, concepts in violet, one
      "needs" arrow, double-click to break down, a lesson per node in a
      side panel, check-offs, a course order and a 3D mode. It went through
      three shapes in review (tree → graph with paper nodes → concepts only);
      the full story is in [docs/history/](docs/history/README.md).

      **Follow-ups from 5b:**
      - **The tutor's suggested syntheses, as the Knowledge Graph
        Assistant's tool.** The assistant shipped in v8.25.0 (the researcher
        generalized, `knowledge/assistant/`); its synthesis half was deferred
        (Patrick, 2026-10-17). **They live in the assistant, not behind a
        button** (settled 2026-10-14). The v8.23.0 syntheses are made by the
        reader (◆ Synthesize); the AI half, planned as "after a breakdown" or
        a "Suggest syntheses" button, was folded in here instead. An
        assistant you can ask "what brings these together?" or "what am I
        missing between MDPs and DQN?" needs a tool that makes a synthesis
        anyway, so a separate button would be a second path to the same
        thing. A conversation can also take the reader's intent ("group the
        RL foundations") and explain its grouping, which a button can't.
        The tool must keep the reader's rules (`synthesizable`, `redundancy`,
        `synthesisTarget`, two or more members, never the paper), and a proposal
        should arrive as a suggestion to keep or dismiss (a faint ◆, its
        reason in the panel) rather than a finished node. Raising one
        unprompted, say after a breakdown, is a question for the agent's
        design, not a new UI. The researcher runs graph-free here, so the
        tool needs the course's ids, which `course_context` only shows as
        text today.

      - **The paper's own lesson reads the full text ✓, shipped in
        v10.27.0**, grounded in the paper's title under it, which opens the
        Reader at the top with Back to Knowledge Graph. The story:
        `docs/history/nova-and-lectures/v10.27.0-the-papers-lesson-reads-the-paper.md`.

      - **Break it Down by Contents ✓, shipped in v10.30.0**: a course's
        paper breaks down by its own chapters and sections, chosen per
        course in the controls (Concepts | Contents). The story:
        `docs/history/nova-and-lectures/v10.30.0-break-it-down-by-contents.md`.

      **Later stages, deliberately out of v1:**
      - **Cross-paper memory of what you know**: now its own ticket, "What
        You Know", under "Knowledge Graph" above (2026-12-30).
      - **Interactive visuals built on the fly ✓, done 2026-12-24** (v9.97.0 … v10.15.0; Mafs as a house part still open) — Brilliant.org-style
        explainers. **Start with generated interactive widgets** (JS/SVG with
        sliders — "drag this vector and watch *Av*") in a sandboxed iframe:
        no server render, nothing to install, and actually interactive.
        **Manim was considered and set aside** (2026-10-06): it pulls LaTeX,
        ffmpeg and cairo into an app whose core install is 83 MB, renders
        take seconds to minutes, generated scenes fail often, and it makes
        video, not interaction. If ever revived, only as an optional extra
        like `sources`/`pdf`.

        **The long-term vision** (Patrick, 2026-10-16, as v1 started on
        `feature/visuals`): interactive visuals *and worked examples*, like
        Brilliant.org, and **as many per lesson as the tutor needs** to get
        an idea across, not one fixed slot. Three sources, in order:
        1. **Generated widgets** (v1, above): plain JS/SVG/canvas, no
           libraries, no network, made on demand ("▶ Show me"), shown inline
           in the lesson with an ⤢ to a large overlay.
        2. **Images and GIFs found by web search**: an existing animation
           often beats a generated one (the classic gradient-descent GIF),
           and a static diagram is fine too. These fall under the "Verified
           resources" rule below: never a URL taken straight from the model,
           only one a real search returned and the server checked. They
           render *outside* the sandbox, as plain images with their source
           credited, so the widget sandbox stays network-free. **No image
           search API or key is needed** (Patrick, 2026-10-16): the web
           scout already finds pages through the vendor's own search; the
           server then fetches each page itself, scrapes its images with
           their alt text, captions and nearby prose (what tells the agent
           what each shows), drops icons and logos, downloads and verifies
           the rest, and hands them to a vision model to choose and read.
           Limits: images loaded by script can be missed (read `data-src`
           and `srcset` too), the source page is always credited and
           linked, and a vendor without web search skips this source.
        3. **Bring the library's static figures to life**: take a figure
           from a reader's own uploads (a textbook diagram) or a paper's
           mined figures, and rebuild it as an interactive or animated
           widget, the original shown beside it for comparison. The figure
           pipelines already exist (`services/pdf` floats, library
           sources); the new part is a vision-capable call that reads the
           figure and writes the widget.
        v1 stores a lesson's visuals as a **list of typed entries** (`kind:
        'widget'` for now) so the second and third sources, and several
        visuals per lesson, slot in without reshaping saved courses.

        **Parked, 2026-10-16: generated-only widgets aren't good enough.**
        v1 (source 1 alone) was built on `feature/visuals` (local, never
        merged) and reviewed in three browser rounds: cluttered and
        confusing at first, then clean but lackluster, and through all of
        it the model's own layouts read as awkward "AI slop", the opposite
        of the goal. Patrick parked it rather than ship a visual he isn't
        sure of. **The proposed direction flips the order:** the tutor
        first looks for a real figure (the paper's mined figures, the
        reader's library, then the web) and builds the interactive version
        *from* it, so a human-designed figure sets the layout and the model
        only adds the interaction. The figure is also shown as it is,
        credited, so the reader always gets something good, with "Make it
        interactive" building the widget from it; a generated widget is the
        fallback when nothing matches. Work continues on
        `feature/visuals`, unmerged. The branch's sandbox, streaming,
        progress, theming and repair plumbing carry over unchanged; what
        changes is where an idea comes from. D3 (inlined, network still
        shut) remains a separate, smaller lever on rendering polish.

        **Built, then parked again, 2026-10-16** (`feature/visuals` at
        `5e77a24`, local, unmerged). The figure-grounded version shipped to
        the branch whole: ▶ Show me searches the reader's library (figures
        near the passages that match), the web (the scout's pages, their
        images read through a new guarded fetch, public addresses only,
        behind opaque handles) and the paper, and a vision call picks one or
        none. The figure shows as it is, credited and linked to its source;
        ✦ Make it interactive rebuilds it from its pixels; the search
        narrates its steps in one fading status line; and the tutor's own
        drawing is opt-in (✎ Have the tutor draw one). Patrick's verdict:
        better grounded, but **the visuals still need work, even with the
        web and library sources**, so it stays parked rather than ship.
        Next time, start by pinning down what still falls short (the picks,
        the interactive rebuilds, or both) before adding sources; the
        branch's READMEs (`frontend/src/knowledge/README.md`,
        `agents/orchestrators/tutor/README.md`, `integrations/web/README.md`)
        record every review round. D3 is still untried.

        **Claude Motion as a lead, filed 2026-11-05** (Patrick: "I think I
        found the solution for the knowledge graph visuals"). Anthropic's
        animated-explainer feature (beta since 2026-10-08) has Claude write
        code that moves text, shapes, charts and images, with no video model,
        and exports MP4. Per third-party write-ups (Anthropic's own pages not
        yet read), it lives **only in claude.ai**, with no API found, and only
        on Team/Enterprise plans. That rules out calling it from the tutor,
        which runs on the reader's own key in a self-hosted install. It
        also makes video, not interaction, which is the same objection that
        set Manim aside. It may still help in two ways:
        1. **As a quality benchmark.** The figure-grounded work was parked
           because generated layouts read as slop. If Motion's explainers
           look good, copy the approach: Claude writing against a small
           animation toolkit rather than laying out raw SVG. In our sandbox
           that could be D3 or a similar library, inlined so the sandbox stays
           network-free, while keeping the interaction Motion lacks.
        2. **As curated content.** Hand-made Motion explainers for common
           concepts (gradient descent, attention), exported as MP4, could sit
           beside the web and library figures as a source known to be good.

        **Suggested first step:** give one or two concepts to both Motion
        and `feature/visuals`'s widget generator, compare the results side by
        side, and name what makes the better one better before building
        anything.

        **Restarted 2026-12-21: a template, drawn by Mafs. Step 1 shipped in
        v9.97.0.** Patrick named what made the old widgets slop: inconsistent,
        with controls nobody explained and nothing saying what was shown or
        how it worked. The model was designing each widget from a blank
        page. Now a widget is a fixed template (`frontend/src/visuals/`,
        written out in its README): a title, an intro, a key, controls that
        each say what they change, a readout in words, and "Try this"
        experiments. A gate refuses any widget that leaves one out, and the
        kit owns the look. A first cut in hand-rolled SVG with the browser's
        sliders still read as slop, so the kit draws with
        **[Mafs](https://mafs.dev)** (MIT): picture first, things dragged
        on the plot, steps animated. Two hand-written widgets (gradient
        descent, a matrix warping the grid) at `#visuals` set the bar.
        - **Step 2 shipped in v9.107.0: Nova writes them, free-form.** The
          tutor's first widgets in the template showed its limit: it puts
          every concept on an x–y plot, so an MDP came out on axes labelled
          "arbitrary units". Now a visual is a React component drawing its
          own SVG (D3, motion) inside the **house kit**, which owns the
          structure, a five-class type scale and a closed palette; a
          sandboxed frame compiles it, checks all of that, presses its
          Try this buttons, and sends failures back for one repair. Two
          hand-written examples (an MDP, a convolution) are the prompt's
          worked examples. Asked for at `#visuals` (Ask Nova, Regenerate).
          The story: `docs/history/nova-and-lectures/v9.107.0-nova-writes-interactive-visuals.md`.
        - **Refine shipped in v9.108.0**, with the house look sharpened: a
          box at the foot of a visual asks Nova for a change; versions
          stack (‹ 2 / 3 ›), the one on screen is kept as the cached
          visual, and a failed change leaves the visual as it was. It all
          sits in one card with Nova's bar on top. The kit took one type
          scale for the card, vivid role colours, glow, and a sandbox check
          for TeX that lost its backslashes. Whole rewrites (a minute
          each); targeted edits, as Skylab's edits-as-tools, if that proves
          slow. The story:
          `docs/history/nova-and-lectures/v9.108.0-refine-interactive-visuals.md`.
        - **Step 3 shipped in v10.1.0: visuals in the Knowledge Graph.** A
          finished lesson's ✦ Show me draws the concept inline, grounded in
          the lesson, kept on the node, with ⤢ full screen. Visuals draw in
          the background, several at once (the graph rings the node, the
          home card spins); the button that asked stops a Regenerate or
          Refine; the visualizer has its own model; a failure always says
          why. The story:
          `docs/history/nova-and-lectures/v10.1.0-visuals-in-the-knowledge-graph.md`.
        - **A conversation with the visualizer shipped in v10.9.0**: Refine
          became a multi-turn chat at the foot of the visual, where Nova
          changes it (with a version chip) or answers in words, its status
          waiting in the thread, the conversation kept on the node. The
          story:
          `docs/history/nova-and-lectures/v10.9.0-a-conversation-with-the-visualizer.md`.
        - **Figures made interactive shipped in v10.11.0**, reshaped by
          Patrick beyond the Knowledge Graph: Nova itself hands the
          visualizer a real figure (`make_interactive`), from ✦ on a box
          over a figure in the Reader or ✦ in the corner of any figure card
          (answers, lectures, lessons), or asked in words in any chat; the
          visual draws under Nova's answer, credited, with the
          conversation. The story:
          `docs/history/nova-and-lectures/v10.11.0-figures-made-interactive.md`.
          Followed in v10.15.0 by ✦ on the Reader's own figures, the PDF
          view's included, and declines that suggest what to draw instead,
          with ✦ Try the suggestion:
          `docs/history/nova-and-lectures/v10.15.0-reader-figures-and-suggestions.md`.
        - **Done** (Patrick, 2026-12-24, after v10.15.0: "I think we can
          call what we have done for the KG done"). More than one visual
          per lesson, visuals on the pyramid cards and paging at a visual's
          foot were dropped, not deferred. One item stays open:
          - [ ] **Mafs back as a house part** (kept, Patrick, 2026-12-24):
            for a concept that really is a function's graph, the free-form
            visual uses Mafs's plotted functions, points and vectors
            instead of hand-drawing them. Step 1's template (v9.97.0) drew
            with Mafs; v9.107.0's free-form kit left it out.

      **The landscape, swept 2026-10-06** (so it isn't re-searched; and per
      "Why it exists" above, overlap is not a reason to stop):
      [SpatialRead](https://www.producthunt.com/p/spatialread/spatialread)
      builds a branching tree of expand/simplify explanations over one
      paper's text — LLM prose, no papers as nodes, no model of the reader.
      [MyLens](https://mylens.ai/ai-tree) generates expandable AI trees on any
      topic and striking illustrated, "built live" diagrams (Patrick flagged
      an electric-grid / solar power-flow example), and per Patrick appears
      to offer **MCP on its free tier** — unverified, worth a look someday,
      either as a visual source to call or as a model for exposing our own
      tools. [Manimator](https://arxiv.org/abs/2507.14306) (ICML 2025) and
      Generative Manim already turn papers/prompts into Manim video.
      [Asta](https://wiki.ubc.ca/Ai2_Asta) is search, summaries and data
      analysis. Nobody found combines **paper-grounded prerequisite nodes**,
      **a reader-shaped tree**, and **a citation graph beside it**. Patrick's
      framing: the end state may read as *MyLens + SpatialRead*, grounded in
      the literature. *(As shipped in v8.14.0 the nodes are concepts and the
      paper grounding sits in the lessons' citations, but the combination
      still holds.)*
- [ ] **The Reader's links run both ways** *(re-filed from the Reader card,
      2026-12-05)* — the Reader links its text out to the graphs: a citation
      to its node in the Citation Graph, a term to its Knowledge Graph
      concept. The reverse is "show me where the paper uses this": from a
      Knowledge Graph concept, jump to the passages that rely on it; from a
      Citation Graph node, jump to the sentences that cite it. The structured
      parse the Reader already has (`integrations/arxiv/document.py`) serves
      both directions. Nothing of the reverse direction is built yet.
- [ ] **A shareable Reader snapshot, and arXiv's licences** *(re-filed from
      the Reader card, 2026-12-05)* — an open question for the brainstorm's
      **shareable snapshot** idea. Showing arXiv text in a local app is like
      viewing it in a browser, but putting it in an exported snapshot is
      redistribution, and arXiv's licences vary by paper. Settle what a
      snapshot may carry before building one.
- [ ] **One assistant: polish** — two animations left over from v9.0.0's
      "One assistant" (its full record is in `docs/history/`):
      - **Animate the view behind a dock flip, per view** (Patrick,
        2026-10-26). Flipping the dock between right and bottom morphs the
        panel (a FLIP), but the view behind it snaps to its new size, and
        each view is a different thing to resize: the graph canvases
        re-fit, the Reader reflows its text and PDF and moves its margin
        notes, the cards and Criticisms are scrolling pages. Resizing
        every frame would re-lay them out dozens of times per flip; each
        view probably needs its own move (hold the old size and fade or
        slide to the new, or ease the canvas's fit).
      - **Animate full screen into a tool** (Patrick, 2026-10-27). Leaving
        a full-screen chat for a paper's view (a tag, an answer's link, a
        placed lecture, a paper opened) swaps the page for the tool and
        docks the chat in one step. The chat could shrink into its dock
        while the tool comes in, the same per-view question as the item
        above: each tool arrives differently (a graph builds, the Reader
        loads its paper, the cards are a page).

- [ ] **Criticisms: v2 and polish** — follow-ups to the card shipped in
      v8.52.0 as Peer Reviews and renamed in v8.53.0 (its full record is in
      `docs/history/`).
      - **OpenReview (v2).** Test whether a logged-in OpenReview account
        passes the `ChallengeRequiredError` (one login + one forum request);
        if it does, add reviews and rebuttals on top, as planned in the
        shipped entry, **in this same card** (Patrick, 2026-10-27:
        conference reviews are criticisms too). Never identify an anonymous
        reviewer.
      - **The thin tail.** Attention's card ends in single-paper themes that
        criticise a whole model family ("accuracy on MATH remains low") or
        aren't critiques of the paper at all (BLEU reporting). Options weighed
        at ship: hide one-paper themes (would also drop DDPM's genuine
        fixed-variance theme) or a stricter judge prompt. Patrick's call.
      - **Extraction artifacts** in quotes: "(cid:15)" for ε, ligatures
        ("ﬁ"). The ligatures are a cheap normalisation; the cid codes aren't.
- [ ] **Phase 6 — Slides from the lecture** — a deck built by the existing
      agent crew from lecture beats + already-mined paper figures.
      *(Renumbered from the retired audio phase, 2026-08-16. Patrick,
      2026-10-06: keep it in mind for future development.)*
- [ ] **Skylab (the Lab) — one global notebook and notes space, a folder
      per exploration** — named **Skylab** at stage 1 (a beaker in neon
      purple); stage 1 shipped in v9.17.0, stages 2–6 open. Workshopped with
      Patrick 2026-11-03 → 2026-11-07, filed from `docs/brainstorm.md` (it
      grows the brainstorm's "Lab — can I try it?" card, a Pyodide toy of a
      paper's mechanism, into a place to write code *and* take notes). A big,
      multi-release ticket; each stage below ships on its own.

      **Where it landed, and the two roads not taken.** A JupyterLab session
      in an iframe was rejected (Patrick: too heavy, and an iframe "just
      wouldn't feel right"), and so was a Pyodide-only notebook, as too
      limited (no torch, no real environment). The shape settled on: **use
      Jupyter's engine and drop its UI.** A Jupyter *kernel* is a process that
      runs code and streams results back over a documented JSON protocol;
      JupyterLab is only one UI for it. We run the kernel half headless and
      build **our own notebook in React, with the Curious Astronaut look**, the
      way VS Code, Deepnote and Hex do. **The browser only ever talks to our
      Flask app** (settled by stage 2's spike, 2026-12-03, replacing the
      first plan's `jupyter_server` + websocket): Flask drives each kernel
      through `jupyter_client`, a cell runs on a POST, and its output streams
      back over SSE, the pattern Nova's answers already use. No second
      server, port, token, CORS or websocket, and 10 MB / 9 packages against
      `jupyter_server`'s 30 MB / 58.

      **Settled decisions:**
      - **The Lab is global, not per exploration** (Patrick, 2026-11-07,
        revising the first filing's "belongs to the exploration"). Compute
        and files are separate layers. There is **one** compute instance (the
        app itself, later one container), which runs every open notebook as
        its own kernel, and **one environment**, so a package is
        installed once for every notebook. One container per exploration
        would multiply startup time, memory, installs and cloud bills, and
        notes cross explorations anyway (a page on Bellman equations serves
        several). The model is VS Code's: one app, many folders.
      - **Files are organised by exploration, then paper.** One workspace
        root, configurable and somewhere visible rather than buried in
        `data/`. Each exploration gets a folder inside it, and each paper a
        subfolder inside its exploration's folder (Patrick's addition), for
        the paper's notes and, later, Nova's toy notebooks for it. The reader
        can also make their own folders anywhere, at the top level included.
        A paper's folder appears when its Skylab card is first opened
        (Patrick, 2026-12-02, loosening "on first write"), never for every
        paper opened, so the tree doesn't fill with empty folders. A hidden
        marker finds the folder again after a rename in Finder; renaming an
        exploration in the app leaves its folder's name alone.
      - **Files are the app's; kernels are only compute.** Plain files
        (`.ipynb` notebooks, `.md` notes) that outlive the app and open in
        Jupyter or VS Code too. This rule keeps the Docker and cloud stages
        from changing where your notes live.
      - **Two ways in** (Patrick, 2026-11-07):
        - **A global rail item**, in the rail's bottom group with the other
          app-wide things (Library, Settings, the data-source picker), not a
          row under each exploration. It opens on the whole file tree.
        - **A Lab card on the paper's card home**, beside Citation Graph,
          Knowledge Graph, Reader and Criticisms. It opens the same global Lab
          at that paper's folder (exploration → paper), creating the folder on
          first write. The card is a doorway into the one instance, never a
          separate Lab of its own.
      - **Kernel providers sit behind a neutral seam**, like the S2 provider,
        so one notebook UI drives a kernel wherever it runs:

        | Provider | Install cost | Who pays for compute |
        |---|---|---|
        | Pyodide, in the browser | nothing | the reader's laptop |
        | Local process (`lab` extra) | the extra | the reader |
        | Local Docker | Docker | the reader |
        | The reader's own AWS | an AWS account | the reader's cloud bill |
        | Hosted by us (future) | nothing | us |

        This is also the website story: Pyodide is a free tier that costs us
        nothing, and bringing your own cloud avoids the hosting trap named
        under Reach & access (paying for strangers' tokens — here, their
        compute).
      - **Markdown with LaTeX math comes nearly free**, because the frontend
        already renders it (`react-markdown` + KaTeX, `src/notation/`).

      **Stages:**
      1. ✓ **Shipped in v9.17.0**: the workspace and Markdown notes. The
         rail's beaker and the paper's Skylab card, the file tree with
         exploration and paper folders, a CodeMirror 6 editor beside the
         KaTeX preview, autosave with an on-disk conflict check, and delete
         to the system Trash. Polished in v9.17.1 (closing a note) and
         v9.18.0 (drag-and-drop to move, with the whole tree searched for a
         moved folder). The full record is in `docs/history/`.
      2. ✓ **Shipped in v9.19.0**: our notebook plus a local kernel (the
         full record is in `docs/history/`). The spike (2026-12-03,
         throwaway, in the scratchpad) proved the route: a kernel in its own
         environment started in 1.06s through `jupyter_client` with the app's
         own private kernel spec (never the user's global Jupyter config);
         print, plots (`image/png`), errors, interrupt (1.02s) and restart
         (0.52s) all worked; a cell printing once a second reached the
         browser over Flask SSE as it ran; and `kill -9` of the app took the
         kernel with it (ipykernel watches its parent), so a crash leaves no
         orphan. Decided with Patrick the same day:
         - **`jupyter_client` + SSE**, not `jupyter_server` (above).
           `jupyter-client` and `uv` go in a new **`lab` optional extra**
           (+38 MB measured: uv's binary is most of it),
           imported only through `curious_astronaut.optional.require`.
         - **The notebook environment** is built by the app on first use,
           with uv, in its data folder, never the app's venv, so a
           `pip install` in a cell can't break the app: ipykernel, numpy,
           matplotlib and pandas, about 160 MB as built (a minute's download the first
           time, seconds after). **Made with pip in it** (`uv venv --seed`),
           so `%pip install` works from a cell; a bare uv venv has none.
         - **One kernel per open notebook**, the Jupyter norm: each keeps its
           own variables, and stops when the notebook closes.
         - **v1 scope:** open and save `.ipynb`; code and Markdown cells; run
           a cell (Shift+Enter) and Run all; interrupt and restart; outputs as
           text, images, errors with coloured tracebacks, and HTML. HTML
           outputs render in a **sandboxed frame** that can't reach the app:
           an `.ipynb` someone sends you can carry a script. ipywidgets and
           PDF export stay out.
      **Reordered 2026-12-03** (Patrick, while testing stage 2): keep Skylab
      light and leave heavy-duty work to an IDE, **except where it serves the
      reader testing a paper's idea**, where something will go wrong on the
      first try. That moves Nova's notebook work up, ahead of the compute
      providers, and makes Nova the first debugger.

      3. ✓ **Shipped in v9.20.0** (full record in `docs/history/`; "Open
         in…" grew at review to list only installed IDEs, found per platform,
         plus the reader's own from Settings). **IDE intelligence, all
         borrowed.** Red squiggles as you type: **ruff**
         (syntax errors and likely bugs) through CodeMirror's lint add-on.
         Autocomplete and hover docs from **the kernel itself**
         (`complete_request`, `inspect_request`, as JupyterLab does), so they
         know the live variables (`df.` lists the real columns). **"Open in
         VS Code / PyCharm"** on a notebook, with the notebooks' Python path
         shown, so heavy debugging happens in a real IDE on the same file
         with the same packages. (Patrick noticed the missing squiggles first.)
      **Dropped 2026-12-27: a "Notebook Python" setting** (filed 2026-12-03).
      It would have pointed notebooks at an existing virtual environment
      instead of Skylab's own. Since v10.25.0 notebooks run only on the
      reader's Jupyter server, so the server's environment is the notebook's
      environment, and choosing it happens there.
      4. ✓ **Shipped in v9.23.0**: **Nova in Skylab** (full record in
         `docs/history/`). Nova docks beside the open note or notebook,
         reads it as it stands with the paper its folder belongs to, and
         **"Fix with Nova"** sits under every error. It grew well past the
         plan in testing: changes as **proposals**, inline red and green with
         Accept and Reject (Windsurf's shape, no auto-apply setting);
         Markdown explanation cells beside the code; places in the paper as
         links into its Reader, with Back to Skylab; and chats that follow a
         moved file or point to another exploration's.
      5. **Nova implements a paper: Nova runs what it writes.** *Planned
         2026-12-04, after stage 4 shipped (v9.23.0); pick up here.*
         **What stage 4 already gives it:** Nova reads the notebook and its
         paper, writes code with Markdown cells citing the paper (as links
         into the Reader), places each cell (`python cell=N`, `new
         after=N`), and every change is a **proposal** the reader accepts
         inline. **What's left is running:** Nova executes cells in the
         notebook's own kernel, reads the output or traceback, fixes and
         runs again, so "implement this paper" ends with a notebook that
         runs, not one the reader debugs. Also in scope: lecture notes and
         Reader highlights exported as Markdown.
         - **Three run modes, the reader's choice** (Patrick: "just like you
           with auto-mode, permission, etc."), a default in Settings › Skylab
           and a quick switch in Nova's panel (like Claude Code's mode
           toggle), shown in the notebook's header:
           - **Accept edits** (named *Accept edits* until Patrick
             renamed it, 2026-12-09, to match the notebook header's "Nova:
             Accept edits" pill): Nova proposes; the reader runs. Today's
             behaviour.
           - **Run with limits**: Nova runs and fixes on its own, only in
             that notebook's kernel, asking first before any `%pip install`
             or `!` shell line, network download, or write outside the paper's
             folder, and stopping after a fixed number of attempts per cell.
           - **Autonomous**: Nova runs whatever it writes. The help text says
             plainly that this runs model-written code with the reader's
             permissions, and points to stage 7's Docker sandbox.
         - **Decide first** (open questions for Patrick):
           1. **Proposals vs running.** Stage 4 settled that a change is
              always accepted, never auto-applied; an unattended
              fix-and-retry loop can't wait for an Accept on every attempt.
              Options: (a) in the two running modes, Nova's edits apply as it
              goes, each with Undo, and the session's changes are reviewed
              together at the end (one "Accept all / Revert all"); (b) Nova
              runs a proposal *before* it's accepted, showing its output
              under the diff, so Accept means "keep what you just saw work";
              (c) running modes only run, and edits stay proposals. (b) keeps
              stage 4's promise best; (a) is what an agent loop needs.
              **Settled 2026-12-09 (Patrick): the run mode picks the review
              shape, with no second setting.** Both would answer "how much do
              I trust Nova right now", so a separate setting would only add
              confusing mixes (Autonomous with Accept on every edit).
              - *Accept edits*: proposals, as today ((c) is just this).
              - *Run with limits*: **(b)**. Nova runs its proposal before
                the reader sees it and retries until it works or gives up,
                showing only the final version, with its output under the
                diff and a note such as "3rd try". Accept keeps code that was
                seen to work.
              - *Autonomous*: **(a)**. Edits land as Nova works, each with
                Undo, and the session ends with one Keep all / Revert all.
              - **The catch with (b):** a rejected proposal has still run,
                so the kernel holds its variables and imports while the
                notebook doesn't hold its code (Jupyter's usual hidden-state
                problem). Kernel state can't be undone, so say so: after a
                Reject of code that ran, show a quiet "The kernel still holds
                what this ran · Restart" line.
           2. **The default mode.** **Settled 2026-12-09 (Patrick): Accept
              edits**, today's behaviour, until the reader opts in.
           3. **Budgets**: attempts per cell, steps per request, wall clock,
              tokens (like the researcher's `BUDGETS`), and what Nova says
              when one runs out. **Settled 2026-12-09 (Patrick): a budget
              control in Nova's panel, per request**, beside the mode switch,
              so a big job can be given more room. It starts from defaults in
              code (proposed: 3 attempts per cell, 20 cell runs per request,
              10 minutes of wall clock). When one runs out Nova stops and says
              which, what it last saw, and what it would try next.
           4. **What "limits" can promise without Docker.** Before stage 7,
              catching `%pip`, `!`, `subprocess`, sockets or writes is a
              static check of the code, a heuristic. **Settled 2026-12-09
              (Patrick): hold Run with limits until Docker.** Stage 5 ships
              *Accept edits* and *Autonomous* only, Autonomous with a
              plain warning that it runs model-written code with the reader's
              permissions. *Run with limits*, and with it decision 1's (b)
              review shape, arrives with stage 7's sandbox, where the limits
              can be enforced rather than guessed.
         - **How it fits what's built:**
           - Backend: the researcher gains notebook tools for Skylab's view
             (`run_cell`, `read_outputs`, `propose_cell`), running through
             `services/skylab/kernels.py`'s kernel for that notebook (the one
             the editor opened), so outputs land in the notebook the reader
             sees. The answer streams proposals and runs as events, as it
             streams traces now.
           - Frontend: proposals (`skylab/proposals.ts`) gain a "ran" state
             with its outputs; the notebook shows a cell Nova is running
             (the run gutter's `*`); **Stop** interrupts the kernel and ends
             the loop.
           - Tests: a fake kernel for the loop; real-kernel tests outside
             the sandbox (they need local ports).
         - ✓ **The spike shipped in v9.36.0** (full record in
           `docs/history/`): Nova's `run_cell` runs a cell in the open
           notebook's kernel, its output streaming into the notebook as it
           prints, with a "▶ Ran cell 7" chip that opens the notebook there.
           It sits behind a browser flag (`localStorage['skylab.runMode'] =
           'autonomous'`) until the mode switch exists.
         - ✓ **(1) Edits as tools shipped in v9.38.0**: in Autonomous,
           `write_cell` / `insert_cell` change the open notebook as Nova
           goes (on its Undo), shown as "✎ Edited cell 3 · updated" chips
           with no code in the chat, and Nova runs what it wrote.
         - ✓ **(3) The mode switch and budgets shipped in v9.42.0**
           (Patrick took it before (2), since the flag was what he couldn't
           find): ▷ in Nova's bar or Shift+Tab, Accept edits (renamed from
           Ask before running) or Autonomous, with cell runs / tries per
           cell / minutes per answer and a header pill. No Settings ›
           Skylab default: the switch remembers.
         - ✓ **(2) Runs outlive the view shipped in v9.43.0**: each
           notebook's cells, kernel, queue and saving live in a session for
           the page's life (kernels until the tab closes), so a run, the
           reader's or Nova's, survives leaving Skylab, with "Running…" on
           the paper's card, the rail's Skylab item and the file tree.
         - ✓ **(4) Keep all / Revert all shipped in v9.44.0**: an
           Autonomous answer's changed cells (rewritten, added or run) wait
           under one bar in the notebook and the chat, marked purple; Revert
           all restores them as one Undo step and says the kernel still holds
           what ran. Stage 5's planned steps are done.
         - ✓ **Cells by id shipped in v9.52.1**: Nova's edits, runs and
           chips find cells by their nbformat id, so cells the reader adds
           or deletes meanwhile don't move where they land.
      6. **A Pyodide kernel provider**: the no-install path (JupyterLite
         already runs Pyodide behind the Jupyter protocol). Limits: no torch,
         no GPU, packages limited to Pyodide's builds.
      7. **Remote kernels, by URL** (Patrick, 2026-12-20; replaces "Local
         Docker"). The reader gives Skylab a **Jupyter server URL and token**,
         and notebooks run there. Local Docker or AWS makes no difference to
         the app: it is all in the connection details. This is how the field
         does it: VS Code's "Existing Jupyter Server", Colab's "Connect to a
         local runtime" (Google ships a Docker image, you paste the URL from
         its logs) and JupyterLab's own `--gateway-url`. It is also **the
         real sandbox for Nova's Autonomous mode**: the kernel's container
         never gets the Anthropic key, `config.json` or `data/`, which is
         what OpenAI's and Anthropic's agent-sandbox guides both recommend
         (keep the app's keys outside the environment where model-written
         code runs). **When it lands, remove the warning in Nova's run mode
         switch** ("Nova's code runs on this computer with your
         permissions…", `skylab/RunModePicker`; Patrick, 2026-12-09), or say
         there what the sandbox does and doesn't reach. *Run with limits*
         (stage 5's held mode) can arrive with it.
         - **Speak the kernel gateway API**, not just "a Jupyter server".
           Plain Jupyter servers and Jupyter **Enterprise Gateway** share it,
           so one client covers both: a simple setup is one container and its
           URL; a heavier one points at an Enterprise Gateway that starts
           **each kernel in its own container** (on Docker or Kubernetes),
           the per-kernel isolation we built and parked, maintained by
           someone else.
         - **The kernel-provider seam: shipped in v9.91.1** (step 1, a pure
           refactor; see `docs/history/`). `KernelPool` drives a connection
           a provider hands it (`services/skylab/kernel_providers/`).
         - **The remote provider: shipped in v10.18.0** (step 2; see
           `docs/history/`). Settings → Skylab → Jupyter server (address and
           an optional token), the `kernel` Dockerfile target, the mounted
           Skylab folder as the server's root, the header's "On host:port",
           and the RunModePicker warning naming the server rather than
           dropped.
         - **Skylab on the server alone: shipped in v10.25.0** (step 3; see
           `docs/history/`). Not a sync after all: Skylab's files live on the
           Jupyter server, over its contents API, behind a storage seam
           (`services/skylab/stores/`), and Patrick's design decision
           (2026-12-26) made it the only way: "Skylab should only work over
           HTTP; no file handling on the machine/server." The local kernels,
           Skylab's own Python, "Open in…" and `storage.skylab_dir` went; with
           no server, Skylab shows a connect prompt. **Stage 7 is done** but
           for the later hardening below. The multi-language ticket reuses
           the kernel seam, and a hosted home for the files would be a new
           store.
         - **Transport.** Accept `https`/`wss` or a tunnel (SSH, SSM); warn
           on plain `http` to anything but localhost. The token is remote
           code execution on that machine, so store it like an API key.
         - **We ship the kernel image** (Jupyter server, ipykernel, the
           scientific stack), as a target of the app's Dockerfile (shipped
           in v9.84.0), so the local recipe is one `docker run`.
         - **Not a Docker daemon URL.** Pointing the app at a Docker API
           (`DOCKER_HOST=tcp://…`) was considered and rejected: whoever can
           reach that API has root on the machine (Docker 26 refuses
           unauthenticated TCP outright; OWASP says never expose it), and
           ECS/Fargate expose no Docker API at all.
         - **Later hardening, not blockers:** restrict the kernel's outbound
           network (the sandbox guides recommend an egress allowlist, which
           fights `%pip install`, so it wants a design), and a stronger
           runtime than a plain container (gVisor, a microVM), since Nova
           reads papers, which are untrusted input.
         - **What happened to the first attempt.** A version where the
           server drove the `docker` CLI, one container per kernel, was
           built and gate-green, then parked 2026-12-19 and dropped
           2026-12-20 in favour of this. Its lessons, should any of it come
           back: Docker Desktop's CLI lives in `~/.docker/bin` (not on PATH)
           and needs `docker-credential-desktop` beside it; ipykernel binds
           to the connection file's ip and ignores `--ip`.
      8. **Running the kernel image on the reader's own AWS**: since stage 7
         makes the app indifferent to where the kernel runs, this is a
         recipe, not app code, and it **starts with a research ticket**:
         ECS Fargate vs EC2 (Fargate has no GPUs), signing in via the reader's
         AWS SSO profile and never storing keys, a tunnel such as SSM rather
         than a kernel open to the internet, automatic idle shutdown (a
         forgotten GPU instance is a real bill), and where the files live (S3
         or EFS). Only after stage 7 has proven the UI locally.

      **Ticket: a visual debugger, built only if notebook use calls for it.**
      Breakpoints in the gutter, step over/into/out, a variables panel and a
      call stack, like PyCharm's Jupyter debugger. The hard part is borrowed:
      ipykernel speaks the Debug Adapter Protocol through debugpy (the
      `debug_request` messages JupyterLab's visual debugger uses), so the work
      is the UI. Stages 3–5 come first. Meanwhile, heavy debugging happens in
      an IDE attached to the same Jupyter server (VS Code and PyCharm both
      connect to a remote server by URL and token; Skylab's own "Open in…"
      went in v10.25.0, with its local files), and "Fix with Nova" covers the
      common case of a first attempt at a paper's idea not working.

      **Weighed and set aside (2026-12-03): swapping our notebook UI for a
      library.** marimo (Apache-2.0: reactive cells, sliders, `.py` files,
      WebAssembly) is its own server and React app, so it means the rejected
      iframe or a new tab, and `.py` rather than `.ipynb`. Datalayer's
      `jupyter-react` needs `jupyter_server` and JupyterLab's Lumino. nteract
      is largely unmaintained. Forking one ("deconstructing" it) means
      maintaining a fork of a fast-moving codebase for good, against ~1,500
      lines of our own UI over a borrowed engine. If marimo's sliders are
      wanted later, the way in is **alongside**: list its `.py` notebooks in
      the tree and open them in marimo, rather than replace ours.

      **Ticket: Execution Mode beyond notebooks** (Patrick, 2026-12-14).
      The run-mode switch (Accept edits / Autonomous, stage 5) only appears
      for a notebook today. Extend it to Markdown notes and other files, so
      Nova can edit them directly in Autonomous, not only propose changes for
      you to accept. Its popover is already titled "Execution Mode" rather
      than "Nova in notebooks" (v9.49.0), ready for that. To settle: what
      Autonomous means where nothing runs (a note has no cells to execute,
      so the budget's "cell runs" and "tries per cell" don't apply), and
      whether Keep all / Revert all carries over as is.

      **Ticket: other languages, starting with R, Julia and Rust**
      (Patrick, 2026-12-18; staged 2026-12-27). Skylab is Python-only today:
      the kernel image carries only `ipykernel`, the remote provider's
      `POST /api/kernels` names no kernel so the server starts its default
      (`python3`), `services/skylab/workspace.py` stamps every new notebook
      with a Python kernelspec, ruff lints as Python, and Nova's prompts and
      fence parsing (`novaEdits.ts`'s `PYTHON`) assume Python. Each language
      has a Jupyter kernel already (**IRkernel** for R, **IJulia** for Julia,
      **evcxr_jupyter** for Rust), so the engine stays borrowed; since
      v10.25.0 the kernels are the server's, so the app's work goes through
      the kernel-provider seam (`services/skylab/kernel_providers/`).

      **Decided 2026-12-27 (Patrick):**
      - **No Install button.** Installing from the app means running
        commands on the server (a terminal or a live kernel), and the
        kernel image keeps no volume for it, so recreating the container
        would silently undo the install. **A language is installed by
        building the kernel image with it**; the app only says what's
        missing and how to get it.
      - **The kernel image stays a target of the one Dockerfile** (`docker
        build --target kernel …`). Split it out into `Dockerfile.kernel`
        only if the languages make the file hard to follow.

      **Stages, each its own version:**
      1. **The languages in the kernel image** (no app code). A build arg on
         the `kernel` stage, e.g. `--build-arg LANGUAGES="r julia rust"`,
         default Python only, since Julia and Rust each add hundreds of MB.
         R: `r-base` + `IRkernel::installspec()`; Julia: the official
         tarball (or juliaup) + `IJulia`; Rust: rustup + `cargo install
         evcxr_jupyter && evcxr_jupyter --install`. Each kernel registers
         with the server, so `/api/kernelspecs` lists it. `docs/docker.md`
         gives the recipe; a test keeps the arg honest (as
         `test_packaging.py` keeps `allow_hidden`). The image stays under
         the `astronaut` user, so kernel specs install where that user's
         server finds them. Check: build with each language and see it in
         `/api/kernelspecs`. Alternative worth naming in the docs:
         `quay.io/jupyter/datascience-notebook` already ships Python, R and
         Julia, if run with `--ContentsManager.allow_hidden=True`.
      2. **A kernel per notebook, from its metadata.** The remote provider
         sends the notebook's `metadata.kernelspec.name` in
         `POST /api/kernels`; the New notebook menu offers the languages
         the server's `/api/kernelspecs` lists and stamps the chosen
         kernelspec + `language_info` (replacing the hard-coded `python3`).
         **A kernel the server lacks** gets a warning that names the server
         and the language, with the `docker build --build-arg LANGUAGES=…`
         line that adds it; the notebook still opens and reads, it just
         can't run. The header shows the notebook's language. After this
         stage the languages run end to end, editor and Nova aside.
      3. **The editor per language.** CodeMirror modes for R, Julia and
         Rust, chosen from the notebook's `language_info`; completion and
         hover already come from the kernel; ruff runs only on Python
         notebooks, lint is off for the rest (a per-language linter is a
         later ticket if it's missed).
      4. **Nova per language.** Its run/edit tools are language-neutral over
         the kernel protocol; the prompts aren't. Tell Nova the notebook's
         language, accept that language's fences as code cells (not only
         `PYTHON`), scope the `%pip` rule to Python (R's
         `install.packages`, Julia's `Pkg.add`, evcxr's `:dep` instead),
         and make Fix with Nova read each kernel's tracebacks.

      **Open:**
      - What deleting an exploration does to its folder. Today, nothing: the
        folder stays. Never silently delete the reader's files.
      - A confirmation before Delete, app-wide: its own ticket under UI &
        rendering polish.
      - Interactive ipywidgets are genuinely hard, so they stay out at first.
      - PDF export (nbconvert's LaTeX route needs pandoc and a TeX
        distribution, which is gigabytes) is out of v1. Tectonic, a single
        small TeX engine, is the likely route later.
- [ ] **Read any PDF or web page, not only arXiv: attach a PDF to a paper,
      and open library sources** *(planned 2026-12-04, replanned 2026-12-05;
      ships as tickets, each its own minor version, in this order)*. Two of Patrick's
      ideas that turned out to be one feature: (1) **a paywalled paper has
      nothing to read**: the Reader shows "Not on arXiv… nothing to read
      here yet" even when Patrick has the PDF on disk; (2) **a library
      source can't be read in the app**: a `[Sn, p.N]` citation opens its
      PDF in a new browser tab (v8.51.0), and the Library modal lists
      sources with no way to open one. v8.51.0 chose the new tab on
      purpose: *"teaching it to open a library book is its own piece of
      work."* This is that piece of work. In practice the library holds
      **blog posts and single papers**, often added because the Reader
      couldn't get past a paywall, so those are what to design for.

      **The idea: a library source can be attached to a paper.** Uploading
      a PDF for a paper goes through the library's own ingest (stored,
      chunked, embedded) and links the new source to that paper's id. One
      upload gives the paper's Reader its PDF *and* gives Nova the text,
      citable as `[Sn, p.N]`, with no second upload.
      *(Stage 1b, v9.30.0, undid the embedding: an attachment is just a PDF.)*

      **Stage 1 ✓, shipped in v9.27.0**: attach a PDF to a paper. Upload
      PDF in the Reader's empty states and 📎 in the PDF view; the PDF is a
      library source linked to the paper and read first; the wrong file is
      caught by its title before upload. Two things settled there that
      stages 2 and 3 inherit: an attachment is matched by the Reader's ref
      alone (no provider, so an S2 thread's attachment doesn't reach the
      same paper opened from OpenAlex), and attaching needs the `sources`
      extra. The full story is in [docs/history/](docs/history/README.md).

      **Stage 1b ✓, shipped in v9.30.0**: an attached PDF isn't a library
      source. It's kept for good in `data/pdf/attached`, keyed by the
      paper's ref, and embedded only when the user picks **Add to library**
      from 📎's line (beside Replace and Remove). The three PDF folders now
      sit under `data/pdf/` (`downloads`, `library`, `attached`). The full
      story is in [docs/history/](docs/history/README.md).

      **Stage 2 ✓, shipped in v9.31.0**: the library's viewer, and a space
      per source. Open on a PDF source (including one linked to a paper)
      opens a full-window viewer with Nova docked beside it, and each
      source has its own space: an exploration the rail doesn't show,
      holding its chats, deleted with the source. A `[Sn, p.N]` citation
      opens the viewer at the page, lighting the passages it cites since
      v9.61.0. The full story is in [docs/history/](docs/history/README.md).

      **Stage 2b ✓, shipped in v9.32.0**: `@` reaches every space's
      chats, both ways. Other spaces' chats follow this one's in the picker,
      grouped under each exploration's or source's name and labelled
      `Space › Chat`; Nova reads a mentioned chat's turns from memory or
      its last save, and its chip opens the chat where it lives. The full
      story is in [docs/history/](docs/history/README.md).

      **Stage 2c ✓, shipped in v9.63.0**: Nova beside the viewer reaches
      every exploration's chats. The viewer stands in front of any
      exploration, as Skylab does, and the dock's exploration menu heads
      the rail's list with the book's own space, 📚, the book staying open
      whichever is picked. The full story is in
      [docs/history/](docs/history/README.md). **Since v9.65.0** that menu has
      two sections, 📚 Library (every source's space) over 🔭 Explorations,
      offered everywhere, a book picked there opening in the viewer.

      **Stage 3: URL sources (blog posts). 📌 Pinned 2026-12-07**
      (Patrick: "I think web pages can just stay embedded for now"). They
      stay searchable and citable as they are; pick this up only if
      reading one in the app turns out to matter. Only their extracted text is
      stored today (`kind = 'url'`, no file). Keep the page's HTML at
      ingest from now on, and give it a simple reading view with the same
      highlight and ask. Sources added before that fall back to plain text
      rebuilt from their stored chunks.

      **Deliberately later:** big books. A 600-page textbook stresses the
      PDF view's up-front page sizing, the outline and passage search;
      measure it on a real book before designing for it. Also see the
      "rename a source (alias)" ticket under UI & rendering polish: once a
      source has a reader, its title bar is one more place a hashed
      filename shows.

- [ ] **Frontier — what's new and what's still open, a card of its own**
      *(Shaped with Patrick, 2026-12-19; grew out of the "Nova keeps watch"
      brainstorm and absorbs the old `docs/brainstorm.md` Frontier idea.)*
      **Build this before Nova keeps watch** (closed 2026-12-27, see
      [docs/history](docs/history/nova-and-lectures/v10.26.0-lookout-notices-and-chime.md)): the watch is mostly
      Frontier run on a schedule, so this card is its engine — find what's
      new near a paper, rank it, summarize it — and its own UI, in the
      spirit of the project's `arxiv-digest` beginnings but scoped to a
      paper rather than an arXiv category.
      - **Its own card** on the paper's home, beside Citation Graph and
        Knowledge Graph, with its own UI design. **Two tabs:**
        *What's new* (recent work near the paper) and *What's still open*
        (open problems the field names); a third, *In the news*, came
        with stage 5.
      - **Data from the reader's selected provider** — S2 or OpenAlex
        (`providers.default_provider`), behind the neutral seams. The latest
        citers come from that provider; see
        [docs/citation-coverage.md](docs/citation-coverage.md) first.
      - **Stages**, each its own minor version:
        1. ~~**The latest citers.**~~ **Shipped v9.90.0** as a sortable,
           searchable table with summaries a page at a time; see
           [docs/history](docs/history/saved-sessions/v9.90.0-frontier-card-stage-1-what-s-new.md).
           OpenAlex's arXiv lag shipped as is, with a caveat. The two
           Latest Publications tickets it was to fold in stay open below.
        2. ~~**New directions.**~~ **Shipped v9.92.0** as **related
           papers**: S2's recommendations for the window's newest citers
           (not the seed), kept when in the window and not citing it,
           marked with a hot-pink dot beside the citers' green; see
           [docs/history](docs/history/saved-sessions/v9.92.0-frontier-card-stage-2-related-papers.md).
           Re-scoped with Patrick (2026-12-21): S2's similarity is the
           judgment, so no derived "unlike the rest" signal and no research
           problem. **Still open:** the OpenAlex twin (its
           `related_works`, run on the citers the same way).
        3. ~~**The period summarized, and its themes.**~~ **Shipped
           v9.95.0** as the **briefing**: a panel over the table, written
           on the reader's word by the `briefer` agent (up to 80 papers,
           citers and related), streamed, every `[n]` a real row, with
           themes as chips that filter the table; see
           [docs/history](docs/history/saved-sessions/v9.95.0-frontier-card-stage-3-briefing.md).
        4. ~~**What's still open.**~~ **Shipped v9.101.0** as a **second
           tab**: up to 30 of the window's arXiv papers (citers and
           related) read section by section, their limitations and future
           work grouped by the `questioner` agent into open questions,
           each with who raises it and their own words, opening in full and
           paged as the Criticisms card's are; see
           [docs/history](docs/history/saved-sessions/v9.101.0-frontier-card-stage-4-whats-still-open.md).
           **Still open:** non-arXiv papers (no sections to read). (Feeding
           it Criticisms' "remains open" sentences and unaddressed
           criticisms was dropped, 2026-12-25, Patrick.)
        5. ~~**News from the web scout.**~~ **Shipped v10.3.0** as a
           **third tab**, In the news: the web scout searches the paper's
           field inside the window (named by its newest papers' titles),
           the paper, and the briefing's themes, and keeps only dated
           items inside the window, on its own `news_searches` budget; see
           [docs/history](docs/history/saved-sessions/v10.3.0-frontier-card-stage-5-in-the-news.md).
      - **Open:** whether Frontier also runs across a whole exploration
        (several seeds), which the watch below will want; caching and
        rate limits for keyless S2 users.

- [ ] **Related Works: a card of its own, glowing white** *(From Patrick,
      2026-12-21; not yet shaped.)* A new card on the paper's home for the
      seed paper's similar papers, from the selected provider (S2
      recommendations, OpenAlex related works). Distinct from Frontier
      stage 2, which runs the same search on the recent *citers*. Shape
      it with Patrick before building. **Its colour (Patrick, 2026-12-21,
      replacing the hot pink first filed):** a glowing hot white in dark
      mode, and in light mode a slightly greyer hue that still glows (pure
      white would vanish on a light page). Not hot pink, which stays the
      Frontier table's related-paper dots and is too close to the graph's
      pink for search and earlier-hop nodes.

- ~~Phase 6 — Audio lecture (Podcastfy / Edge TTS / ElevenLabs)~~ and
  ~~Phase 7 — Polished media (AutoContent API)~~ — **retired 2026-08-16**,
  reasoning in the feature stack above. Don't re-file these from `todos.md`.

Each phase is independently shippable and gets its own version bump
(test-in-browser → bump `pyproject.toml` + `uv.lock` → annotated tag → push).

---

## Open questions & costs

- **Semantic Scholar rate limits** — real even with a key (~1 req/sec): the
  client throttles + backs off, graph snapshots cache for a day, and the
  offline citations corpus removes the deep-paging dependency entirely.
- **Citation coverage per provider** — which backend serves which seed
  honestly is measured and documented in
  [docs/citation-coverage.md](docs/citation-coverage.md) (OpenAlex
  under-extracts preprint→preprint edges; live S2 is recency-truncated; the
  corpus is S2's fix). Read it before touching citation-source logic.
- **The teacher's API cost** — since v7.13.0 there is a free path (local
  Ollama, Google's free tier), but the strongest models are still paid, and
  a small local model is the first thing to break on the researcher's
  tool-calling. Unmeasured: what a typical session actually costs on a paid
  vendor, which would at least let the README tell someone what they're
  signing up for. *(Replaced the AutoContent ~€24/mo and ElevenLabs cost
  lines, retired 2026-08-16 with those phases.)*
- **Paper figures for slides** (later phase) — largely **answered by the
  v5.28.0 figure miner**, which already pulls real figures out of open-access
  PDFs with captions; the open part is only which of ar5iv HTML vs. the arXiv
  source tarball is a better source for arXiv-native papers, and how to
  attribute them on a slide.
