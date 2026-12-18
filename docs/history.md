# Curious Astronaut — shipped history

> The complete record of what has shipped, split out of
> [OnePager.md](../OnePager.md) on 2026-07-16 so the one-pager stays a working
> document. Grouped by theme; each item keeps its full story and version tag —
> **the tags carry the true chronology, the grouping does not.** When a Backlog
> item in the OnePager ships, its entry moves here (into the matching theme
> section) as part of the ship's doc step. Notable bugs live in
> [bugs.md](bugs.md).

## Roadmap — shipped

### Reach & access

- [x] **The Library steps aside without its extra, and says why it's
      unavailable** *(v9.48.0, Patrick, 2026-12-14)* — v9.45.0 greyed out
      Nova on a keyless install; a core install (no `sources` extra) still
      offered a Library that could neither add nor search anything.
      - **The rail's 📚 is greyed out without `sources`**, its tooltip naming
        the add-on and the command (`needsExtra`). The readiness probe now
        says which extras are installed (`extras`, from
        `optional.available`, a `find_spec` that never loads torch), read by
        `useExtraReady`; unknown reads as installed, as for a model.
        `aria-disabled` + `.is-locked`, not `disabled`, so the tooltip shows.
      - **Skylab was left alone** (Patrick, on reflection: "I didn't think
        this through"). Its notes need no extra, and a notebook without
        `lab` already says inline that code can't run.
      - **The Library's warning names its cause.** It used to ask "Is the
        embedding model able to load?" whatever was wrong. `/api/sources`
        now sends `unavailable` (`store.unavailable_reason`, cheapest check
        first so a lean install never tries the model): `extra` (the
        install command), `disabled` (where the Settings switch is), `model`
        (which model, and the log) or `vec` (sqlite-vec, and the log).
      - **Two stale claims corrected on the way.** The Settings hint and the
        tour said that with semantic search off "uploads are still stored";
        the backend refuses them (`ingest.py`), so both now say nothing new
        can be added. And `MissingExtra`'s install hint still read
        `pip install 'atlas[…]'`, two names ago: it says
        `curious-astronaut[…]` now, pinned by a test.

- [x] **A first-run setup, and an app that works without an AI model**
      *(v9.45.0; Patrick, 2026-12-13)* — step three of the first-run ticket
      (the "guided first-run" it called small and useful either way),
      prompted by installing Curious Astronaut on a family member's
      workstation: no keys, and nothing to say where they go.
      - **The setup modal** (`frontend/src/setup/`) opens once, on a fresh
        install's first launch, before the home tour. Three pages that
        slide: **Data Providers** (the Semantic Scholar key; OpenAlex's
        email and key as one section, with signup and key-page links),
        warning that keyless means rate limits and OpenAlex's daily cap;
        **Nova** (Anthropic, OpenAI, Google or Ollama, each linking to
        where its key is made), warning that without it the app runs with
        reduced functionality; and a closing page saying what was set up
        and, for anything skipped, where in Settings to add it later.
        Skip and Esc land on that page too, so the message is always seen.
        Saving a vendor moves Nova's crew onto its default models, the
        same split as Apply Default Models, but only the agents on a
        vendor that isn't working. Installs that already took the home tour
        don't see it.
      - **Keyless is a working app, not a broken one.** A new
        `GET /api/settings/readiness` (built on `factory.agent_ready`, the
        no-network half of `build_model`'s checks) says which agents could
        run; the frontend's `useFeatureReady` hides what needs one. Without
        a model: search, the Citation Graph, the Reader and Skylab work;
        the Knowledge Graph and Criticisms cards are greyed out (a
        see-through grey, faded contents) with a tooltip saying where to
        add a key; Nova's astronaut, the Reader's lecture button and
        highlight menu, and the graph's TL;DR are hidden; and the tours drop
        their Nova stops for keyless twins. Closing Settings re-checks, so
        adding a key turns it all on without a reload.
      - **Search no longer needs an agent.** The landing bar ran the scout
        agent for every query, so a keyless install couldn't find a paper.
        With no model it now runs a plain keyword search of the chosen
        provider (`routes/search._keyless_frames`), with a line saying how
        Nova would search instead. `naming.paper_by_name` skips its
        summarizer call the same way.
      - **The template ships no AI key.** It shipped `"sk-ant-..."`, which
        counted as configured, so every fresh install believed Nova was set
        up (see [bugs.md](bugs.md)).
      - **Settings' config-file Browse asks first.** Picking a file with
        📁 Browse used to switch to it at once; now the path waits in the
        box with the Save / Discard bar up, like any other edit (Enter in
        the box is Save). Save writes any other edits to the current file
        before switching. Found while pointing the app at a keyless config
        to test this release.
      - **Tests pin the vendors.** `conftest._isolate` sets one fixed
        vendor shape and the template's crew on every machine, since CI's
        keyless template no longer made the scripted agents buildable by
        accident, and a developer's own keys mustn't steer tests either.

- [x] **The heavy capabilities became optional extras — a 1.0 GB install is
      now 83 MB** *(v7.15.0)* — the first step of the first-run sequence scoped
      in [first-run.md](first-run.md), and the only one that is pure
      subtraction. Three capabilities moved to
      `[project.optional-dependencies]`: **`sources`**
      (sentence-transformers + torch, searching your own uploads),
      **`pdf`** (PyMuPDF, mining figures), **`corpus`** (DuckDB, the offline S2
      citations corpus). A reader who wants the graph and the teacher — which
      is the whole product for most people — installs none of them.

      | Install | Size |
      | --- | --- |
      | Core | **83 MB** |
      | + `pdf` | 137 MB |
      | + `corpus` | 181 MB |
      | + `sources` | ~1.0 GB |

      Also deleted: **`scikit-learn`, `joblib` and `numpy`**, declared in
      `pyproject.toml` and imported nowhere in the repo — leftovers from the
      `ml_pipelines/`+`research/` plumbing removed 2026-07-22.

      **A latent startup crash surfaced on the way.** `corpus/source.py`
      imported `duckdb` at *module* scope and
      `integrations/semantic_scholar/__init__.py` imports `corpus`, so the
      moment DuckDB became optional an install without it could not have served
      a graph at all — the same shape as the v7.14.0 keyless crash, one release
      later, in a different package. That is why the split shipped with an
      **enforced invariant** rather than a convention:
      `test_no_module_imports_an_optional_package_at_module_scope` parses every
      module in `src/curious_astronaut` and fails on any module-scope import of an optional
      package (`TYPE_CHECKING` blocks exempt, since
      `from __future__ import annotations` makes them free). Verified to fail on
      the pre-split code.

      **`optional.py` is the seam**, and it has two halves for two situations.
      `require(module, extra)` raises `MissingExtra` naming the capability in
      the reader's terms and the exact install command — because
      `No module named 'fitz'` tells someone who just installed Curious Astronaut nothing.
      `available(extra)` is the *ask before doing* half, for code that would
      rather degrade quietly: the embedder calls it and logs one line about
      falling back to lexical search instead of dumping a traceback for what is
      a supported way to install. That is the web scout's `supports_web_search`
      pattern (v7.13.0) applied to packaging.

      **CI got the same win**: `CA_SKIP_TORCH=1` now drops the `sources`
      extra rather than deselecting one package, taking the Linux environment
      from 1.0 GB to 304 MB. `pdf` and `corpus` stay installed there — those
      tests build real PDFs and query real Parquet.

      **Verified by installing it, not by reasoning about it:** a core-only venv
      boots, answers `/api/health`, registers the graph routes, and reports each
      absent capability by name. The same experiment against a non-editable
      `pip install .` failed on config discovery
      (`FileNotFoundError: .../lib/python3.14/config.example.json`) — the
      `PROJECT_ROOT` problem first-run.md predicted, and the next step's first
      task. **Not verified:** what the *browser* shows when a core-only install
      is asked to mine a PDF; the Python side says the right thing, the UI path
      is untested. *(2026-08-28.)*

- [x] **The agent model dropdowns list what each vendor actually offers**
      *(v7.14.0)* — the model names for Google and OpenAI were a hand-written
      list in `routes/settings.py` (`KNOWN_MODELS`, shipped v7.13.0), and it
      rotted in three weeks: Google retired the 2.5 line for new users, so
      picking the only Gemini models Curious Astronaut offered answered `404 ... no longer
      available to new users`. A hardcoded list of a thing the vendor controls
      rots by construction, and behind a `<select>` it is not a stale hint but
      a wall — every option dead and no way past it.

      **Every vendor is now fetched live** from its own listing API, joining
      Anthropic (`client.models.list()`) and Ollama (`/api/tags`), which
      already were. The OpenAI fetch honours `base_url`, so it lists an
      OpenAI-*compatible* server too rather than assuming OpenAI proper.
      `KNOWN_MODELS` survives only as the offline fallback for when a listing
      can't be reached, and now prefers non-versioned aliases
      (`gemini-flash-latest`) that cannot go stale even if nobody touches it
      again.

      **A raw listing is not a menu.** It answers with everything the key can
      reach — Whisper, Sora, `nano-banana-pro-preview`, embeddings, robotics,
      music, TTS — none of which can run an agent, and 77 entries where six
      are relevant is a worse dropdown than none. Filtering is an **allowlist
      of families** per vendor (`gpt-`/`o1`/`o3`/`o4`, `gemini-`/`gemma-`,
      `claude-`) plus a modality strip for the `-tts`/`-image`/`-audio`
      variants that live *inside* an allowed family. A blocklist was tried
      first and leaked immediately; the allowlist hides an unheard-of family
      rather than offering it, which is the safe direction — a missing
      suggestion costs keystrokes, a suggestion that can't run an agent costs
      a failed lecture. Results are ordered by family, because
      reverse-alphabetical alone sorted OpenAI's `o1`/`o3` above every `gpt-`.

      **A listing is fresher, never validated** — Google's `models.list` still
      returns `gemini-2.5-flash` to a key that 404s calling it. Nothing
      downstream may treat a listed model as one that works; that is written
      into the code so a later cleanup doesn't assume otherwise.
      *(Found 2026-08-27 by Patrick, browser-testing the keyless fix above.
      Full story of the wrong turn in [bugs.md](bugs.md).)*

- [x] **The app starts with no LLM configured at all — and a settings change
      no longer needs a restart** *(v7.14.0)* — the keyless graph explorer was
      unreachable on the machines it was written for. Every agent built its
      model at *import* (`agent = Agent(factory.build_model(AGENT_ID), ...)`
      at module level in all five agent packages), so importing the app
      constructed a provider for whatever vendor each agent named; with that
      vendor's block blank, construction raised and `create_app` never
      returned. README.md and `docs/configuration.md` both promised the
      explorer ran free and keyless — a promise that held for everyone except
      the person who couldn't pay, which is the exact failure the *Reach &
      access* theme exists to prevent.

      **A second bug turned out to be the same line.** `config.reload_config`
      folds fresh values into the *existing* config object precisely so
      "every consumer holds the module-level `config` and reads its fields
      late" — the codebase's own convention. The agents were the sole
      exception, so they held a model built from boot-time config forever:
      changing an agent's vendor or model in the settings modal saved
      correctly, round-tripped correctly, and changed nothing until restart.
      The modal's "no restart" promise was true for every setting except the
      ones v7.13.0 had just built it to change. The web scout had it twice
      over — its `capabilities=[WebSearch(...)]` was decided at import too,
      so a vendor switch could leave it silent on a searching vendor or
      searching on one that couldn't.

      **The fix is `factory.model_for(agent_id)`:** build on first use, cache
      against a **fingerprint of the config that produced it** (the agent's
      `provider:model` string plus the named vendor's whole block, so an
      edited key invalidates as surely as a switched vendor does), and pass
      the model to the *run* rather than to the `Agent` —
      `agent.run(..., model=...)`. Three candidate shapes were priced first
      (a lazy `Model` proxy, a cached per-package accessor, per-run passing);
      per-run won because PydanticAI accepts a model-less `Agent` and takes
      `model=` on every run method, so it needed **no proxy over the `Model`
      ABC** and therefore no surface to drift on upgrade. `streams.drive`
      already forwarded `**kwargs`, so the streaming path changed by exactly
      one argument, and the web scout's `capabilities` moved to the same call.
      Caching matters because constructing a model builds an HTTP client:
      per-run construction would churn connections, never caching would leak
      them. A thread race only builds the same model twice, so no lock.

      **The guard is the test that was impossible to write before**:
      `test_app_starts_with_no_llm_vendor_configured_at_all` blanks every
      vendor block, reloads all five agent modules (the failure was
      import-time, and they are long since imported by the time the suite
      runs), and asserts `/api/health` still answers — verified to fail on the
      pre-fix code, which is the only reason to trust it. Full story in
      [bugs.md](bugs.md). *(Found 2026-08-21 while wiring multi-provider
      support; pre-existing, not introduced by it. Fixed 2026-08-26.)*

- [x] **Four LLM vendors, chosen per agent (v7.13.0)** — the AI teacher ran on
      Claude only, so unlocking it required a paid Anthropic key: a credit card,
      plus per-token cost for every lecture and question. The graph explorer was
      free and keyless; the teaching — the point of the project — was not. Under
      the purpose stated in [OnePager.md](../OnePager.md)'s *Why it exists*, that
      was the single largest barrier between a learner and the product, which is
      why this led the backlog rather than sitting in tech debt where it was
      first filed.

      **What shipped.** `agents/factory.py`'s `build_model` became the whole
      vendor seam: a match on the entry's `"<vendor>:<model>"` prefix
      constructing the matching PydanticAI pair — `anthropic`, `openai`,
      `google`, `ollama`. Adding a vendor is now one case arm plus a config
      block, with no agent package touched. `config.llm.providers` gained a
      block per vendor (present-but-blank means *not configured*, the same rule
      the data-provider keys follow), and `LLMProvidersConfig.configured_vendors()`
      reports what is actually usable.

      **The free path was the point, not the vendor count.** Adding OpenAI beside
      Anthropic swaps one credit card for another; **Ollama** (local, no key, no
      signup, nothing leaving the machine) and **Google**'s free tier are what
      change who can use Curious Astronaut. OpenAI's `base_url` was included for the same
      reason — the one adapter also drives Groq, OpenRouter, Together and LM
      Studio, several with free tiers.

      **Vendors are per agent, not global**, which turned out to matter more than
      expected: the web scout's search runs *provider-side*, and a local model has
      none. Rather than let a search-less model invent sources — the failure mode
      that actually occurs — `factory.supports_web_search` gates the capability at
      construction, and `scout()` returns empty **without calling the model** when
      it is absent. So "run everything locally" honestly costs web grounding, and
      leaving that one agent on a cloud vendor is a supported mix.

      **Settings.** The Agents section became two nav sub-pages (*Model Providers*,
      *Agent Settings*) under a landing page, with foldable group headings, a cost
      badge per vendor, and each agent's model split into a Vendor select and a
      Model select — the single `"vendor:model"` dropdown had hidden the vendor
      inside a string. `GET /api/settings/models` now returns per-vendor listings
      plus `known`, which lists **every** vendor whether configured or not: the two
      free paths are precisely what a newcomer has not set up, so offering only
      what already works would hide the options most worth finding. The scouts got
      settings rows for the first time. Four UI shapes were tried and rejected in
      browser testing (tabs, cards, an aligned table, cards again) before landing
      here.

      **Known limit at ship time:** the wiring is covered by tests, but no
      non-Anthropic vendor had executed a lecture end to end when this merged.
      *(Filed 2026-07-20 as tech debt; promoted 2026-08-16; shipped 2026-08-25.)*

### Foundation & the v2 rewrite

- [x] **Phase 0 — One-pager** (this file)
- [x] **Phase 1 — Backend pivot to Semantic Scholar** *(v1.0.0)* —
      `semantic_scholar.py` client (batch hydration to dodge the single-GET
      throttle, 429 backoff, optional `S2_API_KEY`), `graph.py` neighborhood
      builder, thin `cache.py` (graph snapshots), new `/api/graph` & `/api/paper`
      routes. Seed accepts an arXiv id **or** a raw S2 paperId. *(The deeper
      teardown of the legacy digest backend was completed later — see
      **Phase 2.3 — Legacy teardown** below.)*

- [x] **v2.0.0 — the readability rewrite** *(2026-07-06)* — the whole app
      rebuilt file-by-file in a walkthrough (explain → refactor → test → sync),
      with a README in every package. Backend: `config.json` + Pydantic config
      (no env vars), strict mypy, typed `Graph` models, the teacher reborn as a
      **PydanticAI agent crew** (query_analyst / librarian / lecturer /
      researcher behind a deterministic orchestrator; typed event stream;
      everything streams for real — required Anthropic's eager tool-input
      streaming). Search moved **arXiv → all of Semantic Scholar** with LLM
      query expansion + title resolution and whole-result caching; the `arxiv`
      package and the claude-CLI backend retired. Frontend: strict TS, Redux
      Toolkit (3 slices: workspace/transcript/highlight), the 743-line
      Teacher.tsx and 577-line App.tsx decomposed along the hybrid structure
      rule, ingest progress bars, a Home button, and the **"Curious Astronaut"** rebrand
      (in-app copy; repo name unchanged).
- [x] **`atlas` package rename** *(v2.0.1)* — the backend catches up to the
      in-app rebrand above: `src/arxiv_digest/` → `src/curious_astronaut/`,
      `test/arxiv_digest/` → `test/curious_astronaut/`, every import updated, and the
      console script `arxiv-atlas` → `atlas` (`uv run astronaut serve`).
      `pyproject.toml` has no remaining `arxiv` references. GitHub repo name
      unchanged (`arxiv-digest`) — a separate, un-requested action.


### Graph explorer & timeline

- [x] **Graph build should survive S2 being down without trapping the user**
      *(2026-08-14, unversioned; confirmed 2026-12-05)* —
      if Semantic Scholar is unavailable mid-build, the error message should be
      **dismissible** and the graph currently on screen restored (it must not stay
      greyed out). Frontend error handling around `fetchGraph`/`GraphExplorer`.
      *(From the `todos.md` inbox, 2026-07-08.)*

      **Closed 2026-12-05 in a Backlog audit; Patrick confirmed it works.**
      It shipped without the ticket being closed: the landing-page rework
      (commit c36f287, "The landing page is a chat bar", 2026-08-14) gave
      the graph's error overlay a Dismiss ✕ (`App.tsx`, `errorSet(null)`),
      and a failed build (`loadGraph.rejected`, `store/workspace.ts`) leaves
      `state.graph` alone, so the graph already on screen stays and is
      never greyed out.

- [x] **Default to Force, not Timeline** *(v9.11.2)* — reverses v2.4.1's
      "Default to Timeline". The Citation Graph now opens in Force on a fresh
      page load, after going Home, in a new chat or thread, and for a saved
      session from before the `layout` field. A session that saved a layout,
      Force or Timeline, still restores it. The fallback had been the literal
      `'timeline'`, written out in ten places across `workspace.ts`,
      `explorations.ts` and `threadPersistence.ts`. All ten now read one
      constant, `DEFAULT_LAYOUT`, in a new leaf module `store/layout.ts` (a
      separate file because those three import one another). The next change
      of mind is a one-line edit. `test/store/workspace.test.ts` pins the
      initial layout and the reset on Home.
- [x] **Surveys as a first-class node kind** *(v8.35.0)* — a review/survey paper is a
      different animal from a primary result: it's the field's own overlook of
      a period, and right now it's an anonymous dot like everything else.
      Identify them, give them their **own node colour and filter chip**, and
      let the user **scope the researcher and lecturer to them** — "teach me
      this field from its surveys" is a genuinely different (and often better)
      first pass than the citation lineage.

      **The data is there and we simply don't ask for it**, which makes the
      first step small: S2 exposes `publicationTypes` (carrying `Review`) and
      OpenAlex a `type` field (`review`) — neither appears in
      `semantic_scholar/nodes.py`'s `NEIGHBOR_FIELDS` nor
      `openalex/nodes.py`'s `NEIGHBOR_SELECT`, so it's a field addition on both
      before anything else can be built. Worth checking coverage on a real
      graph first: if the flag is sparse or noisy, a title/abstract heuristic
      ("a survey of", "a review of", ": a survey") may have to back it up, and
      that changes the ticket's shape.

      **Then two halves.** *Rendering* — surveys aren't a graph *relation*
      (a paper is a survey regardless of how it reached the canvas), so this is
      an **overlay** on the existing relation colouring rather than a new
      relation, and the chip is a filter over a property, not over `rels`.
      That's a real difference from the sibling "filter chip for
      teacher-discovered and search nodes" ticket, which does filter `rels`.
      *Scoping* — the agents already accept a hand-picked node set
      (`selectedNodeIds` → `selectGroundingNodes`), so "only the surveys" could
      ride that existing seam rather than needing its own plumbing.
      *(From the `todos.md` inbox, 2026-08-14.)*
      **Shipped** (the rendering half; scoping stays open in the OnePager as
      "Scope the agents to the surveys"). **Coverage was checked first**, on
      the most-cited papers citing "Attention Is All You Need": S2's
      `publicationTypes` → `Review` marked **50/50** titled surveys plus ones
      whose titles don't say so (the XAI survey); OpenAlex's `type` marked
      **4/50**, calling the rest `article`. So no title heuristic: S2's label
      decides, behind a **provider-neutral** `Node.is_survey` resolved in one
      place, `services/graph/surveys.py`, so dropping S2 one day (Patrick is
      weighing a paid hosted UI, and S2's license limits what a website may
      build on its data) is a change to that module alone. `publicationTypes`
      rides S2's neighbor and detail fields; OpenAlex's `review` counts as a
      yes and anything else as unknown; every unknown paper (corpus-built
      citers, since the corpus doesn't ingest the field, and OpenAlex papers,
      whose `DOI:`/`ARXIV:` ids S2 resolves) goes out in **one best-effort S2
      batch call** per build, per Expand, per researcher hop. On the real
      graph: 329 papers, 40 surveys, none left unknown. `SNAPSHOT_VERSION` →
      v5 so cached graphs rebuild with the flag. **The UI took three cuts in
      Patrick's browser:** an orange *fill* with a "Surveys only" chip that
      narrowed the graph to them → an orange *ring* (the fill stays the
      relation's, so reference vs. citation still reads) with a chip that hid
      them → the final **Surveys chip, beside Citations, off by default, that
      turns the 2px orange ring on and off** and never hides a paper. The
      legend names the ring only while one is drawn, the detail panel adds an
      orange "survey" badge, and the tour's Relation filters step mentions
      the chip. The ring crowded the faint **"Added by expanding" halo**, so
      the halo and its legend entry were retired: an expansion's papers
      already sit with the pink paper they came from. Approved by Patrick,
      2026-10-22.

- [x] **Phase 2 — Graph explorer frontend** *(v1.0.0)* — force-directed canvas
      (`react-force-graph-2d`), seed via arXiv search, nodes colored by relation
      / sized by citations / edges typed & directed, detail panel with `tldr`.
      **Declutter controls:** relation filters (refs/citations/similar) with
      counts, a dual-handle **year range** slider, **drag-to-pin** (+ release
      all), **focus-on-hover** dimming, and a papers-shown readout. **Visual
      traversal:** double-click (or "Explore from here") re-seeds the graph on
      any node — journal papers included.
- [x] **Phase 2.2 — Timeline layout** *(v1.3.0, month granularity v1.3.1)* — a
      **Force ↔ Timeline** toggle. Timeline pins each node's x to its **publication
      date** (year + month fraction from S2 `publicationDate`, so papers sit
      *between* the yearly gridlines; the detail panel shows the full date) while
      the sim resolves y; a `d3-force-3d` **collision force** (radius-sized) spreads
      papers out within a year column, and once settled **y is frozen** so a drag
      can't re-scramble the layout. A faint **year axis** is drawn behind the
      graph (labels thinned when zoomed out); narrowing the year slider **zooms
      into that span**. So the chronological lecture sweeps left→right as nodes
      light up. Force was the default at launch (**Timeline became the
      default in v2.4.1**); switching layout releases all pins. (A
      relation-band variant remains a possible later sub-toggle.)
- [x] **Fix: dateless papers in Timeline landed at the far edge** *(v2.3.1)* —
      a paper with no publication year (S2 sometimes just doesn't have one)
      was placed one slot before the earliest real year on the graph — a
      strong, usually-wrong assumption that "unknown date" means "oldest."
      `nodeTimelineX` (`useTimeline.ts`) now defaults a dateless node to the
      **seed's own exact x** — same year *and* month fraction, pixel-aligned
      with the seed's column, not just parked somewhere in its year — falling
      back to the earliest year only if the seed itself has none. (There's no
      day-level precision anywhere in this layout, only year+month, so
      "exact" tops out at whatever precision the seed has — same ceiling
      every other node on the graph is already subject to.)
- [x] **Default to Timeline, not Force** *(v2.4.1)* — a fresh page load, going
      Home, and restoring an old saved session that predates the `layout`
      field all used to fall back to Force; all three now default to
      Timeline instead (`store/workspace.ts`'s `initialState`,
      `workspaceCleared`, and `restoreSession`'s missing-field fallback).
      Sessions that explicitly saved a layout — Force or Timeline — are
      unaffected; this only changes what happens when there's no stored
      preference at all.
- [x] **Loading spinners for graph render + search** *(v2.2.0)* — neither the
      "Building graph…" overlay nor the "Searching Semantic Scholar…" hit-list
      note had any animated feedback, so a slow S2 fetch could read as hung.
      Added a shared `.spin` primitive (centralized in `curious_astronaut.css` — it existed
      once already, duplicated in the library upload flow; de-duped it there
      too) and wired it into both spots. *(From the `todos.md` inbox,
      2026-07-06.)*
      **Fixed in v2.2.1:** the "Building graph…" overlay was invisible whenever
      a graph was already on screen (re-seeding, or searching over an existing
      graph) — only worked on the very first load. Root cause:
      `react-force-graph-2d` sets its canvas wrapper's `position: relative`
      inline with no `z-index`, tying it with `.overlay`'s implicit
      `z-index: auto`; CSS then falls back to DOM order, and the canvas
      renders *after* `.overlay` in `GraphExplorer.tsx`, so it painted over it
      once a graph existed to render at all. Gave `.overlay` an explicit
      `z-index: 20`, comfortably above every other floating panel
      (`.controls` at 4, `.hit-list` at 5). Also, bare overlay text read poorly
      against a busy graph still on screen, so a `.canvas-scrim` now dims the
      whole canvas (graph + its controls/legend) and the overlay itself gets a
      contrasting card background — for both the loading and the graph-load
      error state (verified against a real 502 from the running server).
- [x] **Optional per-seed cache clear** *(v2.5.0)* — a **Refresh** button in the
      graph controls (beside Release / Fit) busts the cached graph snapshot
      (`data/digest.db`'s `cache` table) for the current seed on demand, rather
      than only living with the 1-day TTL — useful when S2's data for a paper
      visibly changes mid-session. Reuses the backend's existing `refresh=1`
      path (bypass read → rebuild from S2 → upsert the snapshot), which was
      wired end-to-end but never triggered from the UI. Frontend-only: the
      workspace slice now records the **exact seed reference** the graph was
      loaded with (`seedRef`) so Refresh replays the same string and busts the
      *right* cache key — a double-click re-seed keys by S2 paperId, a search by
      arXiv id — rather than a stale duplicate. *(From the `todos.md` inbox,
      2026-07-07.)*

- [x] **Expand any paper on the Paper Graph, not just the seed** *(v8.18.0)*
      — the detail panel grows two buttons, **+ References** and
      **+ Citations**, that pull a non-seed paper's neighbourhood onto the
      **same graph**, with no new thread and no agent run, so two papers'
      neighbourhoods can be compared side by side without spending tokens.
      v7.5.0's rule holds: only real edges. *(From the `todos.md` inbox,
      2026-10-09; built 2026-10-10, then a long browser polish with Patrick,
      2026-10-10/13.)*

      **What a hop brings.** `POST /api/graph/expand` sizes it like the
      seed's own neighbourhood (`services/graph/growth.py`'s `hop_hits`):
      **every reference**, and **the citers the tau rule picks** over the
      paper's whole history, through the build's own citation step (now the
      shared `build.s2_citations` / `build.openalex_citations`, corpus first)
      and the reader's build shape, so one setting sizes every build. The
      first cut took the researcher's `expand_limit` (8), its citers the
      newest page of S2's live endpoint; Patrick found that too thin and too
      recent. Papers already on the graph aren't re-added, only linked.

      **The layout.** In Force an expanded paper and what it brought form a
      group of their own out past the seed's formation, laid out like the
      seed's (references west, citers east), with the papers it shares with
      the seed (**bridges**) between the two; one plan (`layoutPlan`) gives
      every node a home, and the link distances are measured between homes
      so the links never fight the clusters. In Timeline the group gets a
      parallel stream above the seed's; an expansion or an undo thaws the
      settle-freeze so it can re-settle, and no link pulls across streams.
      The expanded paper is filled **pink** (`EXPANDED_COLOR`, legend
      "Expanded"). Every move **glides**: a speed cap of 4% of the distance
      left a tick, never under 12 (a flat cap stranded a Timeline → Force
      switch). The camera refits once a reader's expansion settles, and the
      engine cools over 300 ticks, d3's full run, not 120.

      **The buttons.** A spinner while a hop runs, then a green ✓ that fades
      in. The ✓ is read off the saved discovery lists, so it survives a
      reload, and **reclicking it undoes the hop**: its papers leave the
      graph unless something else still links them (`graph/expansions.ts`,
      the store's `expansionUndone`, the sim's in-place `onPrune`).

      **Reading a neighbourhood.** **⌘-click** (Ctrl-click off a Mac) holds a
      paper's links in focus while the pointer goes off to click through
      them; ⌘-click again or Esc lets go. While a focus is held it owns the
      dimming, and a selection shows as its cyan rings alone. **Dragging a
      selected paper moves the whole (visible) selection**, pinned where it
      lands, with everything else held still for the drag. (Double-click
      held the focus for one round; it went back to re-seeding.)

      **One id per S2 paper.** The offline corpus knows papers only as
      `CorpusId:<n>`, while the live API answered in hex paperIds, so an S2
      graph's citers and everything else wore different ids and expansions
      drew duplicates. Live S2 nodes now take their corpus id too (see
      [bugs.md](bugs.md)).

      The companion ticket, **links between non-seed papers**, was built
      alongside and split out on 2026-10-13 for its own ship; it is parked on
      the local branch `feature/paper-links` and stays in the Backlog.

- [x] **Show the citation edges between non-seed papers** *(v8.19.0)* —
      **Show interconnected links** in the graph controls links up the papers
      on screen by the citations among them, not just their edges to the
      seed, and lets those links shape the Force layout, the way Connected
      Papers does. *(From the `todos.md` inbox, 2026-10-09; first built with
      v8.18.0, split out on 2026-10-13 to polish on its own, shipped the same
      day after three browser rounds with Patrick.)*

      **The data.** `POST /api/graph/links` (`growth.links_between`) reads
      each paper's reference list, S2 in batches of 500 by corpus id
      (`reference_ids`), OpenAlex by work id (`reference_keys`), each cached
      on its own for a day, so a graph that grows re-asks only for its new
      papers; a request is capped at 2,000 papers. `usePaperLinks` asks again
      whenever the graph grows and drops pairs already drawn as edges.

      **The layout (Force only).** The seed holds the centre, the sectors
      give way, and the links do the clustering. The spacing is measured,
      not eyeballed (Atari's 290 papers and 281 links, simulated offline):
      the gap between linked papers tracks the collision margin, so the first
      cut's margin of 4 packed them 8 units apart against 44 for the rest; a
      margin of 20, links resting 80 past both radii and a charge of -60
      open it to 40 against 54 while linked papers still cluster. Papers
      linked only to the seed used to ring the whole graph; they now gather
      one cluster per relation (citers east, references west), with a weaker
      charge and a firmer pull (a ±30° wedge, measured). In Timeline the
      links aren't offered: x is the date there, so nothing can be pulled
      together without breaking the time series.

      **The button.** A switch flipped at once while nothing seemed to happen
      and then everything appeared. It's now a button like the Expand ones:
      "Show interconnected links", a spinner alone while the links load and
      until the graph has settled around them (on show, hide, and the refresh
      after an expansion), then "Hide interconnected links" with the count
      below, and a retry after a failure. Its marks (+, −, and the Expand
      buttons' ✓/✕) became one family of drawn icons (`ui/MarkIcon`), centred
      in the space left of the label (`.btn-marked`), after measuring the
      text glyphs' mismatch in the browser.

      Also fixed on the way: the year slider's fill ran off the controls
      panel when a saved year window outlived the papers that set it.

- [x] **Click to focus, and a camera that keeps up with a layout switch**
      *(v8.21.0)* — from the 2026-10-13 inbox ("switching between timeline
      to force is a little slow, as the graph takes about 3 seconds to
      recenter on the seed"), which Patrick widened on 2026-10-14 to retire
      the ⌘-click focus, then refined over three browser rounds.

      **The camera follows a layout switch** (`hooks/useCameraChase`). The
      one-shot fit waited for the sim's full 300-tick cool-down, so the
      camera sat still for about three seconds while the papers moved. The
      cool-down stays (expansion groups freeze mid-flight without it); the
      camera now re-fits every 250 ms from the first frame, each fit animated
      over the same 250 ms so the moves join into one glide, until the
      engine stops (or 2.5 s), and the settle's fit makes the last
      correction.

      **A click holds the focus.** The held focus is the paper open in the
      detail panel: a click opens it, **centres it** (a pan, no zoom change,
      as the Knowledge Graph does) and keeps it and everything linked to it
      lit; a **second click on it closes the panel** and lets go, as do ✕ and
      Esc. **Hovering one of its lit papers** shows that paper's
      neighbourhood until the pointer leaves it, so the reader can look a
      step further out without letting go; hovering a dimmed paper changes
      nothing (`model.focusOf`). **An active find now outranks the held
      focus**, since a panel is open most of the time. The alt-drag scope
      selection keeps to the lit neighbourhood, as before.

      **The double-click re-seed is gone.** With a second click closing the
      panel, the two fought over one gesture and the double-click got hard
      to land; re-seeding is the panel's "Explore in a thread". The hint
      line, the tour, and the READMEs teach the new gestures.

- [x] **Edges that say who cites whom, and a cleaner focus** *(v8.22.0)* —
      from Patrick's browser review of v8.21.0 (2026-10-14): with
      interconnected links on, nearly every edge drew green, and a focused
      citer's edge to an older paper drew green where he read that paper as
      the citer's reference.

      **Arrowheads you can see.** They had always been configured, and
      always hidden: the canvas draws its own discs and never told the
      engine their size, so every arrow ended 1 unit from the target's
      centre, under a disc 3–18 units across. `nodeVal` (radius²) now lands
      each head on the disc's edge; heads are 4.5 units on a seed edge and 3
      on a link between papers, in `ARROW_COLOR` (0.8 against the line's
      0.30). Every edge runs citing → cited, so the head marks the cited
      paper.

      **Colours from the focus's point of view.** An edge touching the paper
      in focus draws blue where that paper cites the other end and green
      where the other end cites it (`model.edgeTypeFrom`); the paper is
      `model.focusAnchor`, chosen with the dimming's own priority (the open
      paper, a lit paper hovered inside its focus, the hovered paper, else
      the seed, whose edges read exactly as before). The legend's References
      and Citations tooltips say so. Patrick weighed and turned down a
      neutral colour for links between papers.

      **Only the focused paper's edges stay lit** (`model.edgeLit`): every
      other line and arrowhead dims, where an edge used to stay lit while
      either end was. Under a find or the teacher's highlights the old rule
      holds. **Dimmed papers keep a trace of their colour**
      (`theme.dimColor`, 22%) instead of a flat grey, so citers and
      references still read behind a focus.

      **Polish.** A group drag's bystanders now stay held until the layout
      settles after the drop (`usePinning.releaseHeld`, on engine stop):
      released on the drop, with the sim still hot, the links towed them,
      dimmed ones and all, after the group. **Esc goes in two steps**: the
      first clears a selection, highlight or find, the next closes the
      focused paper; the controls' Clear no longer closes the panel.

### Search & seeding

- [x] **The quick search opens a paper; Chat about attaches it** *(v9.29.0;
      Patrick, 2026-12-04)* — in the General chat's `@` quick search (the
      `@words` as the whole message, the case with a "Search for…" row), a
      click on a paper row, or Enter on it, now opens the paper's thread. The
      row's button, **Open** since v8.29.0, became **Chat about**, which
      attaches the paper as a chip, as context for the question typed next;
      Shift+Enter (or Tab) does the same from the keyboard. This swaps
      v8.29.0's arrangement, where every pick attached and opening had a button
      of its own. A chip still always means context, and a chip sent alone
      still sends nothing. The swap is limited to the quick search. Inside a
      sentence (`compare @dqn with…`), a paper is part of the question being
      written: a pick attaches, the row gets no button, and opening would have
      thrown the sentence away. The docked bars and chat rows still only
      attach. `MentionSuggestions` opens on a row click whenever it is handed
      `onOpen`, which `Teacher.tsx` passes only in the quick search, and the
      composer's Enter checks the same condition. The footer hint, the
      composer's tooltip and the tour's "Type @" step teach the new keys.

- [x] **One `@` list for papers and threads, Enter that does what the lit row
      says, and the scout given the dropdown's nickname resolve** *(v7.26.0)* —
      Patrick's first round on the `@` mention after v7.25.0 (2026-09-17),
      which surfaced as two complaints and grew into six fixes.

      **Enter loaded a graph when he wanted a search.** The dropdown
      pre-highlighted its top row and Enter accepted the highlight, so Enter
      on an untouched list spliced in whichever paper the cache ranked first,
      and Enter again on the bare `@Title` that left behind seeded the graph.
      Now **nothing is selected until the reader selects it** (`highlighted`
      is `-1`, `choice` null, until an arrow or a hover); Enter with no row
      chosen falls through to send, so a bare `@phrase` goes to the scout's
      full search as it did before the dropdown existed. Then the second
      complaint, once that shipped: arrow, Enter, Enter was a press too many.
      Settled as **Enter does the thing, Tab completes**: Enter on a chosen
      paper that is the whole message (`ActiveMention.whole`) picks *and*
      sends in one press; Tab only completes the text; a paper inside a
      sentence, or a thread, completes and waits for the question. Because
      Enter's two jobs are told apart only by whether a row is lit, the
      dropdown's footer says what Enter does *right now* (`hintFor`: five
      states) — and is pinned outside the scrolling list, after Patrick
      noticed it vanished the moment eight rows landed.

      **Threads didn't appear at all.** The tour said "type @thread", which
      reads as "@ plus the thread's name"; that went to the paper lookup,
      because threads lived behind a separate picker keyed on the literal
      word. Offered three shapes (one list / hybrid with a `@thread` filter /
      keep the keyword), Patrick picked **one list**: the exploration's other
      discussions are a section above the paper results, matched by title
      substring with no request at all, from the first character — `@` alone
      lists them, which is how a reader learns they exist. Picking one still
      inserts `@thread[Title]`, the syntax the send path already read;
      `readMessage` now keeps a bare one away from the scout. The keyword
      picker, its regex, state and CSS are gone.

      **A completed mention kept the lookup running.** A mention has no
      closing delimiter, so after a pick the `@` at the start of the message
      still owned everything typed after it — "Searching Semantic Scholar"
      for every keystroke of the question. Pre-existing for papers, noticed
      with `@thread[General] what are some of the other…`. `activeMention`
      now takes the draft's completed texts, and a closed `@thread[…]` ends
      itself. See `docs/bugs.md`.

      **`dqn` led with the wrong paper.** The scout — a text-searching Haiku
      agent — has the blind spot the dropdown fixed in v7.19.0: nothing
      textual reaches *Playing Atari…* from the acronym, so it led with a 2020
      paper *titled* "Deep Q-Networks" and called it canonical. `api_search`
      now runs the same day-cached `paper_by_name` **alongside** the scout
      (its own small thread pool; no added wall-clock) and prepends the
      confirmed paper under the dropdown's exact-title gate. A hit leaves one
      trace chip in the dropdown's words; a miss leaves nothing.

      **A search was invisible to the model.** `useDirectSearch` never marked
      its turn complete, so no scout result ever became history — not for the
      next question in General, not through `@thread[General]`, not in the
      summary. One `turnCompleted`. See `docs/bugs.md`. *(Browser-tested and
      approved by Patrick, 2026-09-17.)*

- [x] **Stream the `@` lookup's real steps as a live line in the dropdown** *(v7.19.0)* —
      while the full pass worked, the panel said only *"Searching…"*. The ask
      (from the developer, 2026-09-09, with the ChatGPT "Searching
      www.bls.gov" line as the reference) was to name what is actually
      happening, the way that line does.

      **The framing needed correcting first, or the labels would have lied.**
      The scout is *not* what runs here — it runs after you send a bare
      unresolved `@phrase`, and that path already streams trace chips into the
      transcript. The dropdown's real steps are three: scanning the reader's
      cached snapshots, the day-cached provider search, and — only when no
      candidate's title equals what was typed — the nickname resolve, which is
      a model call plus a `match_title` verification. The third is the slowest
      and the only one worth watching, and it was exactly the one the frontend
      could not see, because it happened inside the full request.

      **So the full pass now streams**, in the shape `/api/search` next door
      already had: `GET /api/mentions` returns SSE with a `step` frame per
      phase and a `result` frame at the end (`routes/search.py::_mention_stream`),
      while `source=local` stays a plain JSON GET — it is instant, and
      debouncing or framing it would only make the free half feel slower.
      `useMentionSuggestions` reads the stream through the existing `readSSE`
      and holds the latest label in one `step` state; `api/mentions.ts` splits
      into `fetchCachedMentions` (JSON) and `streamMentions` (SSE with
      `onStep`/`onResult`). The frontend could have faked the first two labels
      from which request was in flight, but not the third, so a half-measure
      would have omitted the interesting one.

      Two details the labels turn on. The phase names are **prose the server
      writes**, not provider ids leaking out — `_PROVIDER_NAMES` maps `s2` to
      "Semantic Scholar" so the line reads like a sentence, and the two
      happening to agree elsewhere is a coincidence, not a contract. And the
      nickname step is announced **before** the call, not after: a step frame
      that arrives on completion reports what has already finished, which is
      the one thing a progress line must not do.

      **A live line, not accumulating collapsibles**, despite the ask's
      wording: the reference screenshot is itself one self-replacing line, the
      panel is small and opens upward, and a lookup that finishes in under two
      seconds turns a step history into noise. Each label supersedes the last
      in a `.mention-step` row with `aria-live="polite"`, so a screen reader
      hears the phases without the list being re-announced. Collapsible step
      *history* belongs to the scout run after send, where it already exists as
      trace chips. *(From the developer, 2026-09-09.)*

- [x] **`@` a paper in the chat bar, instead of arming a search mode** *(v7.18.0)* — the
      direct-search toggle (`search/SearchControls.tsx:186`, "Find papers")
      was a *mode* you set before typing: armed, the next message goes to the
      paper scout; unarmed, it goes to the researcher. The ask is to replace
      the mode with in-line syntax — `@<arxiv id | title | search words>`
      anywhere in a message — so finding a paper is something you *say*
      rather than something you switch to.

      **Half of this already exists and is the proof the idea works.**
      `Teacher.tsx:300` runs `ID_RE` on every message and seeds the graph
      directly on a pasted arXiv id/URL — no toggle, no model, and
      deliberately ahead of the toggle check. `@` generalizes that from "the
      whole message is an id" to "a span inside a message is a paper".

      **The real design question is what `@` returns, because the two halves
      of the ask want different things.** `@2103.00020` resolves to exactly
      one paper (seed it, or attach it as context). `@attention is all you
      need` or `@sparse autoencoders` resolves to *candidates*, which is the
      scout's streamed list — and a list is a turn in the transcript, not a
      token in a sentence. Decide up front whether `@` is (a) a **composer
      autocomplete** that resolves to a chip *before* send, so the message
      arrives with a real paper id attached and the researcher gets grounding
      it can trust, or (b) **post-send routing** that turns the message into a
      direct search. (a) is the better product and the larger build (a
      typeahead against the scout's `match_title`, debounced, with the
      rate-limit budget that implies); (b) is nearly free but is the current
      toggle wearing a sigil.

      **What must not be lost with the toggle:** the *Filters* control
      (year/field) sits deliberately **outside** it, because the filters bind
      the researcher's own paper searches too, not just direct search — see
      `search/README.md`. Removing the toggle must leave the filter popover
      where it is, and the popover's copy ("Applies to direct search AND to
      the assistant's own paper searches", `SearchControls.tsx:204`) needs
      rewording once "direct search" is no longer a thing you arm. The tour's
      `data-tour="direct-search"` step goes with it. *(From the developer,
      2026-09-08.)*

      **Shipped as the composer autocomplete, not the cheap post-send
      routing** — the ticket's open question, decided once `local_search`
      turned out to make a typeahead genuinely affordable. `@` opens
      suggestions as you type; picking one attaches a real paper id to the
      message before it is sent. The new `frontend/src/mentions/` package
      holds the grammar (`parse.ts`), the typeahead engine and the dropdown;
      `GET /api/mentions` is the lookup behind it.

      **Three destinations, and still none of them decided by a model.**
      `readMessage` is a substring check and a `startsWith`: a bare resolved
      mention seeds the graph (the rule a pasted arXiv id has always
      followed), a bare *unresolved* one goes to the paper scout (the
      dropdown's fallback, and exactly what the retired toggle did), and a
      mention inside a question grounds the answer — the case the toggle could
      never express at all. A mentioned paper joins that message's numbered
      nodes and is deliberately **never merged onto the canvas**: asking about
      a paper is not asking to explore it.

      **Two lookups on two clocks, which took two goes to get right.** It
      shipped as one blocking call serving both sources, and that was wrong in
      a way worth recording: the cache-first *ordering* was real but the
      cache-first *timing* was not, because the response still waited on the
      provider. Split, the cache-only pass now runs on every keystroke with no
      debounce (free, offline, milliseconds) while the provider pass waits for
      a pause, aborts its predecessor, and re-ranks the whole list by how well
      each title answers what was typed.

      **The nickname problem, and the one model call it justifies.** `@dqn`
      returned a page of DQN-*titled* papers without *Playing Atari with Deep
      Reinforcement Learning* anywhere in it. Measured before building
      anything: S2 free-text cannot reach that paper for that query even at
      limit 30, `match_title('dqn')` returns nothing, and no field of the
      cached node — title, authors, abstract, tldr, venue — contains the
      string, because the 2013 paper predates the name. The mapping is world
      knowledge, so `summarizer.title_for_paper_name` proposes the real title
      and the provider **verifies it exists** before it is shown (a model
      asked for a title will produce one whether or not it knows the paper).
      It reuses the summarizer's agent id rather than adding a sixth entry to
      Agent Settings — the precedent the conversation titler set — never runs
      on the free pass, is skipped when a title already equals the query, and
      is day-cached per name *including misses*.

      **Two of my own mistakes are pinned by tests rather than quietly
      fixed:** the first gate on that model call asked "does any title
      *contain* the query?", which would have suppressed the resolve in
      exactly the `@dqn` case that prompted it — text matching finding
      something is not the same as finding the thing; and the re-rank
      initially tracked the keyboard selection by index, which moves the row
      under a reader mid-arrow, so it tracks the paper's id instead.

      **What the toggle's removal did not take with it:** the ▽ Filters
      control, which always bound the researcher's own paper searches and so
      was never direct search's. It binds everything except an `@` lookup —
      you named that paper, so a filter has no business hiding it, which is
      the reading `match_title` already took.

- [x] **One bar: the search box folds into the chat bar, and direct search
      becomes the paper scout** *(v7.6.0)* — the app had **two text inputs**
      asking the same question. Header search went straight from a title to a
      graph; the chat bar asked the assistant and got papers back. Both mean
      "find me papers about this", and having them in two boxes made you pick
      the box before you knew which one you wanted. *(Patrick's question,
      2026-08-14, sharpened over a long design argument that changed the
      answer — see below.)*

      **The shape.** The chat bar is now the app's only text input, with three
      destinations decided **before any model runs**: a pasted arXiv id/URL
      goes straight to the graph (`ID_RE`, no LLM at all, checked first
      because you pasted the paper); the 🔍 **Find papers** toggle sends the
      **paper scout, alone** — no researcher above it, one Haiku call; and
      anything else goes to the researcher as always. Results land in the
      transcript as an ordinary assistant turn, so `AnswerMarkdown` renders
      the `[n]` markers against `paperRefs`, a click reseeds the graph, and a
      saved session keeps it — with no bespoke rendering anywhere.

      **What it retired.** `services/search.live_search` (query-analyst
      expansion → verified titles → one lexical search), `/api/local_search`,
      the whole **`query_analyst` agent**, `Search.tsx`, `HitList.tsx`, and
      `useSeedSearch`. That was a second implementation of "search papers"
      sitting beside the scout — the same duplication the v7.0.0 worker split
      exists to prevent (*"two paths to one source is the bug, not the
      feature"*), one level up. Both halves of the analyst outlived it in
      better form: the scout **reformulates** across attempts rather than
      expanding once (it can see what came back), and its new **`match_title`**
      tool resolves a recalled title directly — chosen when the scout
      recognizes a name, instead of every query paying for a recall attempt.

      **The argument that changed the design.** The first proposal was to keep
      direct search deterministic in code and merge only the UI, on four
      objections: the analyst's title recall, an unenforceable field filter,
      the cache-first path, and the pasted-id fast path. Patrick answered each
      with the same move — *put it in `RunContext[Deps]`, not the prompt* —
      and was right. The crux ("filters and non-determinism don't mix") was
      **wrong**: determinism comes from *where the value lives*, not from
      whether a model is in the loop. A filter read out of deps inside the
      tool is exactly as binding as a query param, the same way `provider` and
      `known_ids` already bind the scout. The sharpening that came out of it:
      **don't make them tools, make them code inside the tool** — a tool is
      the model's to skip, a line inside `search()` is not. Only the pasted-id
      regex stayed client-side, and not because the agent couldn't: it is one
      `if` that cannot be wrong, versus a model retyping `2304.01234v2`.

      **Binding filters, everywhere the bar means them.** `year_from` /
      `year_to` / `fields` ride in `ScoutDeps`; the model never sees them and
      has no argument that overrides them, though it may narrow *inside* the
      window (the code takes the narrower of the two bounds). They bind the
      **researcher's** paper searches too — Patrick's addition, and three
      lines once the plumbing existed — because they belong to the bar rather
      than to one of its modes. Deliberately scoped to *discovery*: they never
      touch `expand_node`, since filtering a reference list by year wouldn't
      narrow a search, it would hide real citations and leave the graph lying
      about what cites what. Paths that **cannot** honor a field filter (the
      snapshot cache, `match_title`) switch **off** while one is set rather
      than quietly ignoring it — a filter with a hole in it is worse than no
      filter, because the UI promises it.

      **Streaming, in three passes.** Browser testing drove the whole
      progressive-rendering design, and each pass fixed something real. (1)
      The result landed in one dispatch and the panel sat frozen for the
      several seconds a scout run takes — so `/api/search` became SSE and the
      path was rebuilt to drive the **same reducers a streamed answer walks**
      (`turnStarted` → `traceAdded` → `answerSet` → `paperRefsSet`), adding
      only `answerSet`, because this path's later text *supersedes* its
      earlier text rather than continuing it. (2) Every trace chip read
      *"nothing new"* — including the one that found everything — because
      `ChatMessage` renders that whenever `found` is absent, and the frames
      carried no count; each lookup is now announced twice, pending on issue
      and counted when it lands (the transcript's existing pending-twin
      replacement fills the chip in rather than doubling it). (3) The papers
      still arrived all at once, because the scout finds them a **batch per
      lookup** and the route sat on them until the end — they now ride out
      with each finished chip, so the list grows as the search works. Timing
      probe against the real server: `cached` at 0.01s, chips and papers
      1s apart, `result` at 3.12s.

      **Cache-first, rebuilt on the stream.** The old instant tier needed a
      second endpoint racing the first; on a stream it is just an earlier
      frame. The route emits `cached` before draining the scout, so papers
      already on disk are clickable in milliseconds, marked **⚡ opens
      instantly** where the paper's *own* graph is cached (a precise claim: no
      provider call at all). The scout reads the same cache from inside its
      `search` tool, which is what keeps a rate-limited provider answering.

      **Also shipped alongside:** a **Drop cache** action in the settings
      modal (two-step confirm — a native dialog blocks the page, and the
      warning worth showing is specific: everything here refetches, and *saved
      sessions and the library are untouched*), and the fix for a bug it
      surfaced — `local_search` had been **silently blind since v7.5.0**,
      scanning a key prefix the snapshot cache had versioned out from under
      it. See [docs/bugs.md](bugs.md); the guard is
      `services.graph.snapshot_prefix`, one format with one writer and one
      reader.

- [x] **Phase 2.4 — Cache-first seed search** *(v1.6.0)* — seed-search results
      served from the **local snapshot cache instantly**, before (and independent
      of) the live arXiv search: `/api/local_search` scans cached graph snapshots
      by title/authors, ranks phrase matches → explored seeds → citation count,
      and flags papers whose own neighborhood is freshly cached (an **instant**
      badge — those explore without touching the rate-limited API). Live arXiv
      results append below when they land; if arXiv is unreachable, the cached
      papers still work. Born of a real rate-limited evening.

- [x] **Publication date in search results + seed-search filters** *(v1.16.0)* —
      arXiv hits now show their **publication date** (from the paper's own
      submission day), and the search surface gained an optional **filter
      popover**: a dual-handle **year-range slider** (folds to no-bound at 1991 /
      the current year, so a full-width slider is the no-op state) plus an **arXiv
      category picker** fed by a new `/api/taxonomy` endpoint (server-validated
      codes, any-of match). Filters AND onto arXiv's query (`submittedDate` + `cat`
      clauses) and the local cache's year window alike; an explicit id/URL lookup
      ignores them. This is where the dormant `taxonomy.py` finally earns its keep.
      *(From the `todos.md` inbox, 2026-07-03.)*
- [x] **Filter popover stays open after Explore** *(v1.18.1)* — the seed-search
      filter popover didn't close when a search fired; `Search`'s form `onSubmit`
      now collapses it (`setOpen(false)`) before running the search.

### Detail panel & paper enrichment

- [x] **Papers read from arXiv's own HTML first, ar5iv as the fallback**
      *(v8.39.0)* — the Reader's stage-3 groundwork. Every feature that reads
      a paper's LaTeX (the Reader, the detail panel's figures, the full text
      the researcher and lectures read) went through ar5iv alone, which on
      2026-10-24 timed out at 30–150s on four fetches. A check of
      `arxiv.org/html/<id>` (Patrick's go-ahead) found it serves old papers
      as well as new (Attention 2017, SAC 2018, Llama 2, GRPO) in about
      0.05s, with the same LaTeXML markup our parsers read unchanged. Now
      `client.fetch_render` asks arXiv first and ar5iv only when arXiv has no
      render, errors, times out or serves a failed conversion's stub; a
      render carries its page URL so each source's image paths resolve
      (`absolute_url(src, page)`); the figure proxy admits `arxiv.org/html/…`
      beside ar5iv (`is_render_url`, was `is_ar5iv_url`); the Reader credits
      whichever rendered the text; and cache keys were bumped so ar5iv-only
      misses don't stand for a month. The full text also stopped treating a
      failed conversion's stub as an empty paper (`client.has_body`), the gap
      noted in v8.37.0's bugs entry. Live: the Reader's document 0.09s, the
      detail panel's figures 0.07s, GRPO's full text 0.08s, Adam correctly
      unavailable from both.

- [x] **TL;DR before the abstract in the detail panel** *(v8.4.0)* — the
      summary section's tabs now read **TL;DR | Abstract**, and the section
      opens on the TL;DR **when one already exists**. The tab order was
      trivial; the default view was the decision. A paper without a TL;DR
      (every OpenAlex paper, plus S2's gaps) gets one from a model call on
      the *first click* of its ✦ tab — the only surface allowed to bill — so
      opening on it would have spent a call on every selection. Such a paper
      still opens on its abstract. The view is now the reader's pick *or
      null*, and null derives from the node, so a TL;DR that arrives with
      hydration takes over the section it was missing from, while a tab the
      reader chose sticks. The tour's stop became *"TL;DR & abstract"* to
      teach the new order. *(From the `todos.md` inbox, 2026-10-02;
      browser-tested and approved by Patrick, 2026-10-03.)*

- [x] **General non-arXiv full text — and figures** *(v5.27.0)* — papers
      without an ar5iv render (journal papers, failed LaTeX conversions) now
      get **full text and figures mined from their open-access PDF**. The
      ticket's original scope was "S2's `openAccessPdf` + the existing pymupdf
      pipeline as a fallback reader for `read_paper` (text only; figures stay
      ar5iv-quality-or-nothing)" — it shipped considerably wider on Patrick's
      call: **both providers** resolve the OA URL (S2 `openAccessPdf` — added
      to `DETAIL_FIELDS`; OpenAlex location `pdf_url`s, which in practice know
      OA copies S2's records miss — both surfaced as the node shape's new
      `oa_pdf` field), and a caption-anchored extractor
      (**`services/pdf`**, new package) mines **figures, tables, AND algorithm
      boxes** from the PDF for the detail panel's figure strip, the
      researcher's `show_figure`, and a real **PDF ↗ link for journal papers**
      in the panel actions. Extraction is caption-first (spiked on JMLR-LDA /
      Attention / PPO: 33 of 35 real floats with correct captions): `Figure N:`
      regions grow from image rects + vector-drawing clusters with
      subfigure/film-strip chaining, `Table N:` via `find_tables` → same-width
      booktabs **rule spans** → widened drawing skeletons, `Algorithm N`
      between its bounding rules (which doubles as the in-prose-mention
      filter; the `[:.]` in the caption regex kills "Figure 2 provides…"
      false positives). Mined floats are served as on-demand page-region
      renders (`/api/pdf_figure/<token>/<n>`, opaque server-minted tokens — no
      open proxy) with nothing pixel-cached server-side; the PDF itself is the
      cache (`data/oa_pdfs/`, LRU-capped) with text + figure manifest memoized
      in SQLite — design rationale written up in **`docs/pdf-mining.md`**.
      Known limitation: floats made purely of text (no image/drawing/rule
      anywhere, e.g. blei03a's Figure 6) have no geometric anchor and are
      skipped. New `config.pdf` section (size cap, timeout, cache size, float
      cap, render dpi); verified live end-to-end on the PLOS "Why Most
      Published Research Findings Are False" PDF via OpenAlex resolution.
- [x] **Phase 2.1 — Sidebar enrichment** *(v1.2.0)* — under the detail panel's
      TL;DR, the paper's **own figures with their captions** (`figures.py`
      extracts them from **ar5iv** HTML, cached 30 days; images streamed through
      a same-origin `/api/figure_proxy` locked to the ar5iv host — no hotlink
      reliance, no open proxy; tables skipped; graceful fallback where ar5iv has
      no render), plus a **direct PDF link** beside the arXiv-abstract link.
      Shipped alongside a UI polish: the year filter is now a single
      **dual-thumb range slider** (two overlaid inputs on one track + fill)
      instead of two stacked sliders.
- [x] **Detail-panel arXiv category tags** *(v2.3.0)* — the panel now shows an
      arXiv paper's own category tags (`cs.LG` → "Machine Learning") as
      read-only pills between the meta line and the TL;DR. S2 doesn't carry
      per-paper categories, so a new `integrations.arxiv.categories` module
      hits arXiv's own export API (a different host from ar5iv) for the raw
      codes and labels them via a new `vocab.name_for` lookup, served by
      `GET /api/paper/<ref>/categories` (same degrade-to-`available:false`
      contract as figures/code) and fetched lazily in `useSelection` alongside
      them. *Fixed same day:* six pairs in the taxonomy are different codes
      that happen to share one display name (`cs.LG`/`stat.ML`, both
      "Machine Learning"; also the `cs.IT`/`math.IT`, `cs.NA`/`math.NA`,
      `cs.SY`/`eess.SY`, `math.MP`/`math-ph`, `math.ST`/`stat.TH` pairs) — a
      paper cross-listed in both of a pair showed the identical label twice
      (caught on Kingma & Welling's VAE paper, tagged both `stat.ML` and
      `cs.LG`); `get_categories` now dedupes by display name, keeping arXiv's
      first-listed code of the pair. *(From the `todos.md` inbox,
      2026-07-07.)*
- [x] **Papers-with-code / implementation links** *(v1.23.0)* — the detail panel
      now shows a **"Code & artifacts"** section from **Hugging Face Papers**
      (Papers with Code's successor): the community-linked **GitHub repo** (with
      stars) plus the top linked **models / datasets / Spaces** and their full
      counts, linking out to the paper's HF page. One call to
      `huggingface.co/api/papers/{arxiv_id}` (`integrations/huggingface.py`),
      day-cached in SQLite (misses too), served by `GET /api/paper/<id>/code`,
      which degrades to `available: false` on any HF failure — never 500s the
      panel. Lazily fetched per paper alongside figures; the actions row was
      restyled to fit (compact Abstract/PDF/Pin chips, full-width Explore).
      *Not done (needs one HF call per node, no batch endpoint): flagging graph
      nodes that have code.*
- [x] **Zoom on detail-panel figures** *(v2.4.0)* — the sidebar's paper figures
      (Phase 2.1) are now click-to-enlarge, reusing the same **lightbox** the
      answer figures got in v1.20.0. Since it's now a genuine two-consumer
      component, `Lightbox.tsx` was promoted out of `teacher/figures/` to a
      new root-level `figures/` folder per the hybrid structure rule (each
      caller — `Teacher.tsx`, `graph/GraphExplorer.tsx` — still owns its own
      open/close state and instance). Caught a latent bug in the move: the
      caption line unconditionally rendered `Figure {figure.figure}`, fine
      for the teacher's always-numbered agent-cited figures but a bare
      "Figure " for the detail panel's un-numbered ones — now the label only
      shows when a number actually exists. *(From the `todos.md` inbox,
      2026-07-04.)*
- [x] **S2 categories as detail-panel tags** *(v2.6.0)* — alongside the v2.3.0
      arXiv category pills, the detail panel now surfaces Semantic Scholar's own
      field-of-study classification (`s2FieldsOfStudy`, falling back to the
      coarser `fieldsOfStudy`) as tags. Rendered as **two provider-labeled
      sections** (styled like "Code & artifacts") — an **arXiv tags** section
      and a **Semantic Scholar tags** section (accent-tinted) — so it's clear
      who tagged what; a non-arXiv paper shows the S2 section alone. No new
      endpoint: S2 already returns these on the paper object, so the fields ride
      along with the existing detail hydration (`DETAIL_FIELDS`) — light on
      graph neighbors, filled in on click like the abstract/TL;DR. The normalized
      node gained a `fields_of_study` list (deduped, order-preserving), defaulted
      on the `Node` model so snapshots cached before it still validate.
      *(From the `todos.md` inbox, 2026-07-07.)*
- [x] **Proper subscripts & math notation** *(v3.2.0)* — paper text surfaces
      (titles, abstracts, TL;DRs, lecture beats, answers, search hits, figure
      captions) now render **delimited LaTeX** (`$…$`, `$$…$$`, `\(…\)`,
      `\[…\]`) with **KaTeX**, via a shared `frontend/src/notation/` package:
      `<MathText>` for the DOM surfaces, `latexToUnicode` for graph node labels
      (canvas — KaTeX can't reach it, so β₂ is a best-effort Unicode
      approximation). Scoped to *delimited* math only — bare "CO2"/"H2O" is left
      alone (auto-subscripting digits misfires on "GPT4", "COVID19"). Shipping
      it surfaced a backend bug: ar5iv figure captions arrived as tripled MathML
      soup (`subscriptitalic-ϵ…`); the fix emits each `<math>`'s clean `alttext`
      LaTeX instead — see [Bugs](bugs.md). Deferred to a later ticket:
      user-uploaded source titles and researcher trace chips.
      *(From the `todos.md` inbox, 2026-07-08; shipped 2026-07-08.)*

### AI teacher & lectures

- [x] **Where the tutor's lessons come from: your library first**
      *(v9.76.0, Patrick, 2026-12-18)* — the decision before the build, and
      the build. The question: should the tutor draw on the web, S2/OA
      papers and the reader's library when it writes a lesson, or always
      write from its own knowledge? Patrick chose **the library when it has
      the subject, the model's own knowledge otherwise**: no web or paper
      search for the prose. Images are unchanged (library, papers,
      Wikipedia and the web, lead image first since v8.32.0). Absorbs the
      Phase 5 follow-up "Let the tutor draw on the reader's library".
      - **Before writing a lesson the server searches the library** for the
        concept and hands the tutor the nearest passages, numbered `[P1]`…
        The tutor builds on the ones about the subject (their framing,
        notation, examples), fills gaps from its own knowledge, ignores the
        rest, and lists the ones it used in `used`. No citation markers in
        the prose.
      - **No relevance cutoff.** The search's fused scores are ranks, and it
        always returns its nearest passages even when nothing is about the
        concept, so a threshold would be a guess. The tutor judges, as
        Nova's `cited` does.
      - **A provenance line under the lesson** (Patrick's choice over inline
        markers): "grounded in N of your sources ✦", like Nova's answers,
        folds open to the passages used, grouped by source in page order,
        each opening in the Library at its page. A lesson that used none has
        no line. The line is cached with the lesson and replayed with it.
      - **Cached lessons survive.** The library's passages join the lesson's
        cache key only when there are any, so a reader without a library
        keeps every lesson already written. ⋮ → Rewrite this lesson writes
        one against the library.
      - Not yet: **syntheses don't search the library**; they're written
        from their concepts' own lessons.
      - Verified by the tutor's tests (the prompt block, `used` filtered and
        grouped, a search that never raises), the route's relay-and-replay
        test, and `KnowledgeNetwork.test.tsx` (the line appears, opens a
        passage, and goes when the lesson is cleared).
      *(Patrick, 2026-12-17; library half from the `todos.md` inbox,
      2026-10-09; shipped 2026-12-18.)*

- [x] **Nova reads the course: its lessons, its nodes, and the gold they
      light** *(v9.71.0, Patrick, 2026-12-17)* — the Knowledge Graph's first
      two Backlog tickets, built together: "What Nova knows of the
      Knowledge Graph" and "Light up the nodes Nova is talking about".
      **What Nova saw before:** the course as a title-only outline with no
      ids, the open lesson whole and the first 1,200 characters of every
      other. An answer lit nothing on the graph.
      - **The outline is numbered** (`[C1]`, `[C2]`…, marked "lesson
        written"), and a new tool, **`read_lesson(concept=N)`**, reads one
        whole. The prompt tells Nova to reuse the lessons before writing its
        own explanation, and to list the items it drew on in `concepts`
        (never `[Cn]` in prose). The first read of a lesson costs a step;
        rereading is free. The tool is offered only beside a course, and not
        to a quick answer. The other lessons' openings left the prompt.
      - **A chip per lesson read**: "🎓 Read the lesson on *title*", whose
        link opens the lesson; one not written yet says so.
      - **Lessons ground the answer** (Patrick: "Lessons needs to show up in
        the grounding"). The line says "grounded in 2 course lessons",
        joined with sources, papers and pages, and folds open to a "Course
        lessons" list whose rows open each lesson. The open lesson is in the
        prompt whole, so it counts when the answer lists it.
      - **What an answer drew on lights in gold**, as on the Citation Graph:
        a glow and a ring, drawn together with the open item, until Esc;
        clicking the answer lights them again. The colours moved into
        `graph/theme.ts` (`ANSWER_GLOW`, `ANSWER_RING`) so the two graphs
        share them. The course's glow is 3 wide, not the Citation Graph's 5:
        its nodes are smaller and shown closer, so 5 read as a bigger halo
        (Patrick). Blue rings stay the reader's selection.
      - **The selection is Nova's scope** (Patrick: let the reader pick the
        nodes Nova must ground in). While concepts are picked, a question
        sends them `chosen`. The server marks them in the outline and
        carries their lessons whole, under a 60k ceiling of their own, with
        the instruction to answer from them. They count as read up front: a
        chip each, grounding, gold. The bar says "Asking about your 2
        selected concepts, from their lessons". The selection stays
        `KnowledgeNetwork`'s state, mirrored to `knowledge/courseSelection.ts`.
      - **A course answer clicked from another view goes there**, as graph
        and Reader answers already did (`elsewhere`): its course opens with
        its concepts lit, and its lessons open from its step or grounding.
      - The paper's own figures stay out of reach in course answers (no
        numbered paper), filed as its own ticket.

- [x] **Web search finds pages about papers, not the papers themselves**
      *(v9.60.0, Patrick, 2026-12-16)*. An answer's WEB list had been
      showing arXiv abstracts and OpenReview pages that were already in its
      PAPERS list. Patrick: the web is for blogs, wiki pages and articles,
      since S2/OpenAlex already cover papers.
      - **The scout's prompt** now says papers aren't its job. It looks for
        pages *about* the work, and when a page points at a paper it names
        the paper's exact title instead of linking its page.
      - **A filter catches what it returns anyway** (`_split_papers`). A
        page on a paper host (arXiv, OpenReview, proceedings, publishers'
        article pages, PubMed, S2, doi.org, Hugging Face papers…, matched
        with parent domains) leaves the web sources. nature.com and
        science.org stay off the list because they also run journalism.
      - **The paper isn't lost.** Its title reaches the researcher as a
        lead ("Papers the search turned up"), to look up with `find_papers`
        and cite by `[n]`. That offer is made only while a paper search is
        left, the same gate as the web hand-off.
      - **Why a filter and not `blocked_domains`:** Google, the default
        scout's vendor, has no domain filter, so one post-search path covers
        every vendor.

- [x] **Write lessons as items arrive: the Knowledge Graph's first
      setting** *(v9.50.0, Patrick, 2026-12-14: "finally!")* — a switch that
      has the tutor write the lessons of fresh items without a click, so a
      lesson is ready by the time the reader opens it.
      - **Where:** Settings → Graphs → Knowledge Graph, a page greyed out as
        "no settings yet" until now (its `disabled` reason now read through
        `pageDisabled`, kept for the next empty page). Off by default, since
        every lesson is a model call, and kept in this browser like the
        Citation Graph's automatic sizing (`knowledge/autoTutor.ts`): it only
        decides *when* the frontend asks for a lesson.
      - **What it writes** (`nextToWrite`): items with no lesson, never
        opened, not checked off as known, in `courseOrder` so prerequisites
        come first, and a few at a time. **Lessons at once** is the reader's
        number (Patrick, at review: "a setting to play with"), 1 to 12, **2
        by default**: a cautious guess rather than a measured value, since
        each lesson also searches papers (a keyless S2 throttles hard) and
        the web for images, and a local model on one GPU gains nothing from
        more. Greyed while the switch is off.
      - **How it runs:** in `KnowledgeNetwork`, through the same `write` as
        a click, so the graph marks the item busy and the card home spins.
        Not while the tour holds the stage, nor without a tutor model. A
        lesson that fails isn't asked for again on its own (`tried`, cleared
        when the switch is turned on again), so a lasting failure can't loop.
      - **A written lesson turns its node violet** (Patrick, at review).
        Violet used to mean opened or broken down, so a lesson written in the
        background left its node grey, reading as never written; now a
        written lesson counts as explored (`nodeLook`), and the legend and
        tour say so.
      - **Help:** a Settings tour stop ("Lessons, ready when you are"), a
        line in the Knowledge Graph tour's first stop, and the legend's "New"
        tooltip. `test/knowledge/autoTutor.test.ts`, the Settings modal's
        Graphs test, and `nodeLook`'s.

- [x] **A count opens to the sources behind it** *(v9.33.0; Patrick,
      2026-12-07)* — Nova's step chips (`6 new`, `5 pages`, `3 passages`) and
      the answer's `grounded in 4 papers + 4 web pages ✦` were numbers the
      reader had to take on trust. The backend had the items when it emitted
      each count but sent only `len(...)`. Now the search, expand,
      source-search and web-search traces carry `papers` / `sources` / `pages`
      (`FoundPaper`, `FoundSource`, `FoundPage` in `agents/events.py`), and
      `Provenance` carries the cited papers and sources plus every web page
      found. Each count becomes a toggle that folds its list open in place
      (`teacher/transcript/FoundList.tsx`), indented under the chip behind a
      hairline in its accent. Patrick picked an inline fold over a popover: it
      matches the trace's own caret and stays open while you work down it.
      He asked mid-build for the toggle and every item to **underline on
      hover**, because the bubble around them lights up on hover too and the
      underline says which one a click hits. An item opens what its marker
      would: a paper is spotlit on a turn asked over a graph and seeded as a
      thread (with the chip's provider) on one asked without; a library
      source opens in the viewer at its first page; a web page opens in a new
      tab. Passages group by source with their pages. The grounding line's
      web list is every page found, since web pages are counted, not cited.
      Saves from before carry only counts, which stay plain text. The tour's
      "The conversation" step mentions the lists.
- [x] **← / → step through a lecture's beats** *(v9.28.0; Patrick,
      2026-12-04)* — the lit beat's **‹ Back / Next ›** (v8.50.0 in the
      Reader's guided read, v9.12.0 in the Citation Graph's chat) now have
      keys. The first draft listened on `window`, guarded by visibility.
      Patrick asked mid-build for the keys to work only while the lecture is
      clicked and focused, so that no future arrow-key feature has to compete
      with a lecture lit earlier. So `BeatList`'s `<ol>` is focusable
      (`tabIndex={-1}`) whenever it has an `onStep`, and the keys are its own
      `onKeyDown`. A click on a beat focuses the list; a click anywhere else
      takes focus, and the arrows with it. Back and Next sit inside the list,
      so pressing either keeps the keys live. A modified press (⌘← is
      history-back, ⌥← moves a caret) stays the browser's, the ends don't wrap,
      and the focused list draws no ring because the lit beat already marks
      the place. Tooltips on Back and Next name their keys, and the tour's
      "As the lecture plays" step mentions them.
- [x] **Nova knows today's date, and reports this year's news** *(v9.16.0;
      Patrick, 2026-12-01)* — asked *"What Millennium Prize Problems have been
      solved? What has AI recently done with Navier–Stokes and the Riemann
      Hypothesis?"*, Nova answered "unable to find", although OpenAI's
      September Navier–Stokes announcement and Alpöge's November Lean proof
      of RH were both on the open web. It took four fixes, each one revealed
      by the last (both bugs are written up in `docs/bugs.md`):
      **every agent is told the date** (`prompts.today`, read per run;
      without it a 2026 page looked like the future and got argued with);
      **an announced claim is reported, linked, with its status** ("machine-
      checked in Lean, not yet refereed"), never left out for being
      unaccepted, contested or only a blog post; **the researcher sends one
      topic per web search**, with `web_searches` 2 → 3; and **the web
      scout's output is `NativeOutput`**, because under tool output the model
      sometimes wrote broken JSON, and PydanticAI's repair prompt then led it
      to deny having a search tool and cite `example.com`. Along the way:
      placeholder and repeated URLs are dropped before the researcher sees
      them; an empty first scout answer is sent back once to actually search;
      `search_web` logs the scout's summary and URLs, which is what found the
      JSON bug; and a Semantic Scholar 429 while `read_paper` hydrates an
      abstract no longer kills the whole answer. It degrades to "Abstract:
      (unavailable)", and the chip shows a red **📖 Tried** instead of a read
      that never happened. The final answer linked both announcements with
      their status, separated them from Anthropic's August zeta-zeros bound,
      and gave Clay's position (one solved, both claims awaiting acceptance).
      Patrick: "it worked (yay!)".
- [x] **Nova pops out as a floating window, beside the astronaut** *(v9.15.0;
      Patrick, 2026-11-30)* — Nova could dock on the right or along the
      bottom, nothing else. A second header button now pops the chat out as a
      window over the view, out of the layout so the view keeps its whole
      width; the same button docks it again, to the edge it left (the edge and
      the float are remembered apart, `ca.assistantDock` /
      `ca.assistantFloat`). Docked ↔ floating is the edge flip's FLIP morph.
      **It grows out of the astronaut and shrinks back into him**
      (`float-in` / `float-out`, with his centre and width written into CSS
      variables before the first frame). Opening, he has already gone, so he
      notes his box as he leaves (`assistant/launcherBox.ts`, from a layout
      effect's cleanup); closing, he is back in the same commit and measured
      where he stands, with offsets rather than his own box, which his pop-in
      scale would skew. **It opens in his place** (`teacher/floatSpot.ts`):
      pinned at his corner nearest the view's own, so it always unfolds toward
      the middle, then kept 12px inside. **It drags by its title row**, and
      **closed after a drag he lands where it was left** (`launcherInWindow`,
      the placement run backward, handed to him through `sendLauncherTo`), so
      the next open puts it back there. **Closed from a dock, he goes home** to
      his corner. Found in testing: the window's `overflow: hidden` clipped the
      model picker, so it isn't clipped (nothing inside paints into its
      rounded corners); and the open-beside-him placement ran on *every*
      reopen, writing a floating spot onto a docked panel, which below 900px
      (where the dock covers the view, absolutely positioned) pulled it into
      the middle. It runs only while floating now, with a test that
      reproduced it.
- [x] **Back / Next through a Citation Graph lecture** *(v9.12.0; Patrick,
      2026-11-29)* — a lecture told in the Citation Graph's chat could only be
      read by clicking its beats one at a time, while the Reader's guided read
      had stepped through its beats with **‹ Back · n of N · Next ›** since
      v8.50.0. The controls already lived in `BeatList`, shown whenever a turn
      is handed `onStep`; the graph's turns just never were. `Teacher.tsx` now
      hands them one, backed by `useConversation`'s new `onChatBeatStep`, which
      differs from a click in two ways: a step always lands lit (a second click
      on the lit beat toggles it off), and a beat with no papers, the synthesis
      that closes most lectures, stays the marked beat although nothing glows.
      That second rule needed the store: the panel un-marks its beat whenever
      the global highlight empties, so a step onto the synthesis would have
      un-marked the beat it landed on, Back / Next with it. It dispatches
      `paperlessBeatMarked` instead (`store/highlight`'s new `markedUnlit`),
      and the graph's Esc counts that as lit, so the first press clears the
      beat rather than skipping on to closing the focused paper (Patrick asked
      for that in testing). Any later `highlightSet` ends it. A lecture shown
      outside its own view still only clicks. *(From the `todos.md` inbox,
      2026-11-29.)*
- [x] **Nova never shrinks in the full-screen chat; he goes instead**
      *(v9.15.1; Patrick, 2026-11-30)* — as the margin narrowed, Nova used
      to shrink from 80px down to 36px, then lean into the column, so he was
      always there. Patrick wanted him whole or not at all. He is now a fixed
      80px at the same 24px past the column, and an `@container` query hides
      him once the gutter can't hold the gap, Nova and 8px of air: a landing
      content box under 896px. Container queries can't read custom
      properties, so that number is written out and has to follow `--nova`,
      `--nova-gap` and the 720px column by hand. This knowingly brings back
      v9.7.0's first cut, which hid him and so never showed him on a laptop
      window with the rail open. Patrick chose that over a squeezed Nova.

- [x] **Nova by name in every user-facing string** *(v9.11.1, 2026-11-17)*
      — v9.0.0 named the assistant Nova, but the UI still said "teacher",
      "assistant" or "tutor" in places: the Find bar's tooltip and add-all
      button, the Citation Graph card, a Settings hint, three tour steps, the
      Knowledge Graph's tooltips, and the server's on-screen errors (the
      chat's, the Reader's no-text message, the Knowledge Graph's). All say
      Nova now. Settings keeps "tutor" as the name of an *agent*, which is
      what it is there; renaming the code itself (`teacher/`, `assistant/` →
      `nova/`) stays its own ticket.

- [x] **Nova stands by the chat, not out in the margin** *(v9.8.1;
      Patrick, 2026-10-31)* — Nova was centred in the gutter right of the
      full-screen column, so on an ultrawide monitor he stood far off from
      everything. He now stands a set 24px (`--nova-gap`) past the column's
      right edge, however wide the window gets, and once the gutter can't
      hold the gap and Nova both, he stops 6px short of the window's right
      edge and leans into the column, so a narrow window never cuts him off.
      Also bumps `pyasn1` 0.6.4 → 0.6.5 in `uv.lock` (transitive, via
      google-auth): four new HIGH CVEs had turned the security gate red.

- [x] **A sent question is seen at once, and the bar's ring turns while
      Nova works** *(v9.6.0; Patrick, 2026-10-30)* — a question's turns
      appear only once it is routed (where it is about, then lecture or
      answer on the Citation Graph, or guide or answer in the Reader), a
      server round trip each, so the chat sat unchanged for a second after
      Enter, and the Reader's routing didn't even mark the bar busy. Now, in
      a chat with history, the question and an answer with the "Thinking"
      dots stand in from Enter (`awaiting` in `Teacher`), giving way as the
      real turns arrive and clearing when the ask settles, so a failure or a
      lecture taken to another view leaves nothing behind. In an empty
      full-screen chat there's no stand-in: it flashed mid-screen and then
      jumped as the first turns moved the bar down, so the bar stays
      centred, its button's dots saying the question was heard, until the
      router is done. The bar refuses a second send meanwhile. And from
      Enter until the answer is done, the bar's light-blue ring holds and
      three faint white streaks sweep round it (`.teacher-ask.is-working`, a
      conic gradient masked to the ring, turned through an `@property`
      angle; reduced motion keeps the ring, drops the streaks). Filed
      alongside: renaming the code's Teacher and Assistant packages to Nova
      (OnePager, "Enhancements & tech debt").

- [x] **Edit any question; every question tagged, its tooltips in words**
      *(v9.5.0; Patrick, 2026-10-30)* — a round of chat polish from testing.
      **Any question you typed is editable**, not only the latest, as in
      ChatGPT: Resend cuts the chat there (`transcript.turnsDroppedFrom`),
      dropping it and every exchange after it, and asks the edited words
      from that point, where it was asked (`askAt` for a question asked
      beside another view or across papers). Lecture folds on the dropped
      turns are forgotten. **Every question wears its tag** from the first,
      `General` included; tags used to wait for a chat to cross views, then
      appeared on every question at once. **Tooltips say it in words**
      (`store/chats`' `placePhrase`): a tag says where it was asked and
      where a click goes ("Asked about the Citation Graph of …. Click to go
      there."), and "Ask from … instead" says what Nova took the question as
      and what a click asks instead. Full screen, a General tag no longer
      pretends to go anywhere. "Ask from … instead" stays on one line in a
      narrow dock, the paper's title giving way to "…", and is named whole
      for screen readers. Two bugs found and fixed along the way (see
      docs/bugs.md): a finished answer's steps flashed open while the next
      question was placed, and placed questions lost their typed stamp, so
      their ✎ never showed.

- [x] **A question about several papers reads as General** *(v9.4.1;
      Patrick, 2026-10-30)* — a bridge question (v9.0.0, stage 4c: "how does
      DQN compare with Soft Actor-Critic?") wore a tag of the papers' titles,
      each a link, and had its own "Across papers" entry in the Showing
      filter. Now its tag says **General** and the filter files it there,
      since no one view holds it; a chat of General and bridge questions
      alone shows no tags, as an all-General chat doesn't. The papers live in
      its answer instead: its `[n]`s are now the gold paper refs a search's
      are, each opening its paper's thread. They had been resolved as graph
      refs and drawn as the blue spotlight chip, which promises a glow on a
      canvas a bridge answer doesn't have; saved answers turn gold too.
      Testing found one consequence: typed in General, the bubble offered
      "Ask from General instead" under a General tag, so the offer now hides
      whenever where it was typed and where it shows read as one place. The
      question keeps its `across` tag underneath, which is what asks it again
      across the same papers; `store/chats`'s `shownPlace` is the one rule.
      The DQN-vs-SAC example is worked through, place by place, in
      `frontend/src/assistant/README.md` ("One question, three places").

- [x] **The last chat deletes too, starting over as a New chat**
      *(v9.3.0; Patrick, 2026-10-30)* — an exploration keeps one chat, so its
      last chat offered no Delete at all. Now its rail ⋮ and the dock's 🗑
      offer it once the chat holds a conversation, and deleting it puts a
      fresh, empty **New chat** in its place for the summarizer to name from
      its first exchange. It's a new thread rather than the old one emptied,
      because the titler tries each thread id once. An empty last chat shows
      no Delete, since it's already new; with several chats, any of them,
      empty or not, deletes as before (`store/chats`'s `chatDeletable`, shared
      by the rail and the dock). Old explorations' first chats, still titled
      **General** from before v8.31.0, are now named the same way, after
      their next answered exchange. Naming them on opening would rewrite a
      save nobody touched, which a test guards. The **General** question tag
      (asked with no view open) stays: it says where a question was asked,
      not what the chat is called (Patrick). Testing found a lost-question
      bug in the dock, fixed here (see docs/bugs.md).

- [x] **Chat deletion: one expanding confirmation** *(v9.0.1)* — the
      dock's bin expands right into **Delete this chat?**, replacing its icon
      with compact text, the Reader's theme-aware red outline and hover tint.
      A second click deletes; Escape, a click elsewhere, four seconds or a
      chat switch retracts the button. Reduced motion skips the animation.
      Removed the composer's separate clear-chat bin to leave more typing
      space; chat deletion stays beside the dock's chat name and in the
      full-screen chat's rail menu. (Patrick, 2026-10-28.)

- [x] **One assistant: chats own the conversation, views lend it context** *(v9.0.0)* —
      Patrick's idea (2026-10-24), redesigned from the ground up with Claude
      (2026-10-26). Today a paper thread is a *view* (cards, Citation Graph,
      Knowledge Graph, Reader, Reviews) **and** three conversations (the
      Citation Graph's chat, `courseChat`, `readerChat`), while a Chat is a
      conversation with no view. So conversations live in four places, each
      tool docks its own assistant ("almost too many" side columns), and
      `@thread[…]` gets used everywhere to stitch them together.

      **The settled design:**
      - **An exploration is a set of papers plus several chats.** The
        sidebar keeps its Chats and Papers groups (v8.31.0), but they now
        mean *conversations* and *views*. **Papers own no chats**: they
        keep their view state (graph, course, reading place, reviews) and
        nothing else.
      - **One assistant with two shapes.** **Full screen** when a chat is
        clicked with no view open: this is the landing page, which is
        simply the home of an exploration with no papers yet (the first
        message creates the exploration, as today). **Docked** beside a
        view, closable to a small floating icon in the bottom-right corner
        (draggable, after ChatGPT's desktop companion). No tool keeps its
        own column.
      - **The dock switches its own chat** (Patrick, at 2a's browser test,
        2026-10-26, replacing "the sidebar is the only switcher" and the
        Expand button): the chat's name under the dock's title is a menu
        listing the exploration's chats and ＋ New chat, so a conversation
        changes without leaving the view. The sidebar still opens a chat
        full screen. Shipped in 2a.
      - **Opening a view keeps the chat you were last in.** Opening a paper
        never swaps your conversation.
      - **A chat crosses papers on purpose.** Every turn carries a **tag**,
        `General` or `<paper> › <tool>` (breadcrumbs like the settings
        sub-pages); a bridge question may carry several papers. `General`
        is a place too: the exploration's home. A tag is a link to its
        view, opened where the turn was asked with its highlights replayed,
        and it can be corrected on the question's bubble, as "Answered as a
        lecture · Ask as a question instead" corrects the router today.
        Filtering a chat by tag gives back a per-tool conversation when one
        is wanted. This is most of **Bridge two topics** (below): a chat
        whose turns span two fields already is the bridge.
      - **The router picks the tag**, in this order: what the question names
        (`@` a paper is a fact, not a guess), what's on screen, the chat's
        recent tags, then `General` (a search, a question about the
        exploration). It already picks researcher or lecturer; scope is the
        second decision it makes.
      - **What's on screen decides the tools.** No view: paper search, paper
        filters, 📚 sources. Citation Graph: expand, light nodes, lecture
        over the graph. Knowledge Graph: lessons, placing a concept.
        Reader: lighting passages, lecturing on the paper, guided reading.
        One context-aware endpoint replaces `/api/ask`, `/api/ask_course`,
        `/api/ask_reader`, `/api/lecture` and the two `route` calls.
      - **Context stays scoped.** Turns tagged with the current scope go to
        the model in full; the rest of the chat goes as summaries unless the
        question pulls them in.
      - **The agent never moves the view unasked.** An answer about a view
        that isn't open is tagged with it, and the tag is the way there;
        only "show me…" navigates.
      - **Other chats are referenced with `@`, exactly as today.**
        `siblingContext` (`teacher/history.ts`) already sends every other
        chat's rolling summary as background and an `@`-mentioned chat's
        full history. Later, if a whole chat proves too broad: `@` a tag's
        slice of one.
      - **Every highlight menu answers in the docked chat**: a lesson's
        Explain / Expand / Chat and the Reader's Explain / Simplify / Chat,
        opening the dock if closed.

      **Stages, each shippable alone:**
      1. **One brain.** The context-aware endpoint and the screen → tools
         table. Today's UIs call it; nothing visible changes.
      2. **Chats own the conversation**, split in two (Patrick, 2026-10-26):
         - **2a, built.** Paper threads stop holding chats; every view's
           dock talks in the chat you were last in, switched from a menu
           under its title; each question is tagged with where it was
           asked, from the screen (General or `<paper> › <tool>`), shown
           once a chat crosses views and clickable back there. Tags go on
           questions only: an answer sits under its question. This
           reverses "assistants encapsulated per tool" (Patrick,
           2026-10-09) on purpose.
         - **2b, with stage 4.** The router decides the tag (General vs. the
           screen vs. a named paper, moved from stage 1), tags can be
           corrected, and an answer can use an off-screen view's context: a
           tag naming a paper not on screen needs its context, and an
           unloaded Citation Graph has no nodes to send.
         **No migration, and a major version** (Patrick, 2026-10-26): saves
         from 8.x aren't read, so this stage ships as **v9.0.0**. Nobody
         else has installed it yet (only Patrick's two machines), so
         clearing `data/` is the upgrade path.
      3. **One body.** One assistant component for full screen, docked and
         the floating icon, replacing the landing composer, `teacher/Teacher`
         docked, and `assistant/DockedAssistant`; every highlight menu feeds
         it. (Expand and the sidebar switching the dock went: 2a's chat
         menu does that job.) **Built** (Patrick, 2026-10-26): `Teacher` is
         the one panel; the course and the Reader lend it their words and
         asking (`assistant/views`). It docks **right or along the bottom**
         (a button by its ✕; dragging it to an edge was tried and dropped,
         as the drag selected the page's text), pushes the view aside, and
         covers it below 900px (✕ or Esc back). Closed, one 🎓 sits in the
         top-right corner (draggable for one round, dropped: it stays
         put). The groundwork existed: since v8.38.0
         the Knowledge Graph's and Reader's assistants are one component on
         one stream engine (`frontend/src/assistant/`).
      4. **Reaching across.** Answers acting on views not on screen become
         links; tags with several papers; filtering a chat by tag.

      **Shipped as v9.0.0** (2026-10-28), every stage on one branch,
      `feature/assistant-brain`, held until all four were built and
      Patrick had tested the whole (his call, 2026-10-26). What landed:
      - **Stage 1, one brain.** `agents/orchestrators/assistant/`: one
        endpoint, `POST /api/assistant`, keyed by the view a question is
        asked from (`general`, `citations`, `knowledge`, `reader`, and since
        4c `papers`), with the screen → tools table in `views.py` and each
        view's prompt context in `context.py`. It replaced `/api/ask`,
        `/api/ask_course`, `/api/ask_reader`, `/api/lecture` and the two
        route calls.
      - **Stage 2a, chats own the conversation.** Paper threads hold no
        chats; every view talks in the dock's chat (`store/chats`,
        `ExplorationRecord.chatId`), switched from a menu under the panel's
        title (`DockChatPicker`), and each question is tagged with where it
        was asked (`TurnTag`). 8.x saves' paper chats are dropped on load:
        no migration, hence the major version.
      - **Stage 3, one panel.** `teacher/Teacher` is the one panel, full
        screen on a chat and docked beside every view of a paper, right or
        along the bottom (a FLIP morph between them); the course and the
        Reader lend it their words and asking (`assistant/views`).
      - **Stage 4a, links and a filter.** An answer asked beside another
        view links there: its `[n]`s, quotes and beats go to that view and
        light it, keeping the turn in view. Once a chat crosses places, a
        "Showing: All ▾" menu filters it to one, grouped by paper.
      - **Stage 4b, the router places a question** (`router/place.py`,
        `POST /api/assistant/route/place`): here, General, or another paper
        and its tool, asked only when the exploration holds a paper it
        could mean. Placed elsewhere it is answered there without moving
        the reader (`assistant/askAt`, a Citation Graph parked or built
        quietly), and its bubble offers "Ask from … instead"; a lecture or
        a guided read goes there instead, to be taught
        (`assistant/pendingAsk`).
      - **Stage 4c, several papers at once.** A bridge question is placed
        as `papers` and answered over the papers themselves, numbered as
        peers the researcher reads and expands, no graph built
        (`researcher.answer(across=True)`). Its tag names each paper, each
        title a link to its cards; the filter gathers them as "Across
        papers".
      - **The astronaut, and its name: Nova.** The closed panel's 🎓 became
        Patrick's astronaut, cut frame by frame from his generated video
        (background removed with a tracked crop and `birefnet`, tether
        trimmed): 96px, still until hovered, floating while it is
        (retimed to move at once and loop in 3.3s), an ink outline on the
        light page, and draggable again, its spot remembered with a ↺ back
        to the corner. The landing's two cuts hold his new painting. He is
        **Nova** everywhere the UI named "the assistant" ("Nova — your AI
        research assistant", "Ask Nova…", "Meet Nova" on the cards' tour,
        "Hi, I'm Nova!" on the landing), and the agents answer to it (the
        shared teaching voice; the place router reads "Nova" as never a
        paper).
      - **Left open:** the two animations below, filed as their own item.

- [x] **Lesson images should show the concept itself, first** *(v8.32.0)* — the tutor's
      image search (v8.24.0) does a decent job, but what it finds tends to
      illustrate *auxiliary* ideas the lesson touches on, placed after their
      paragraphs. As well as those, it should look for an image that depicts
      the lesson's own concept (the canonical diagram of an actor–critic
      loop, say) and open the lesson with it. Likely a change to the tutor's
      image brief in `routes/knowledge.py` / the tutor's prompt, plus a
      "lead image" slot the panel places before the first paragraph.
      *(From the `todos.md` inbox, 2026-10-18.)*
      **Shipped**, and it grew a floor and two sliders:
      - **A lead image first.** The tutor's first search is for the
        subject itself, its best-known diagram (`find_images(lead=True)`);
        a candidate that shows the subject is placed with
        `show_image(lead=True)` and the panel puts it above the first
        paragraph wherever its marker landed (`splitLead`). None fits, and
        the lesson opens on prose: never a side idea's picture as the lead.
        A lesson that tries to finish without the lead search is sent back
        once to make it (`SEARCH_FIRST`), within the same search budget.
      - **One image wasn't enough** (Patrick, at the browser test: "usually
        I either get one or the other"). The log showed every lesson in an
        evening placing exactly one and stopping: with one required, the
        model treated the floor as the goal. So the floor is a knob,
        `min_images` (default 2, never above `images`): the prompt asks for
        "at least N and at most M", and a lesson holding fewer is sent back
        while it has searches left or candidates unplaced. 0 hands the
        choice back to the tutor. The log marks lead searches and
        placements, and how many images a lesson held when sent back.
      - **Sliders in settings** (Patrick): Images per lesson is one track
        with two thumbs (fewest and most, 0–6), so the fewest can't stand
        above the most (dragging the most below it pulls it down); Lesson
        length is a single slider (100–1500 words, steps of 50). Each reads
        its value out, and a ↺ while overridden restores the default.
      - Cache keys carry `"lead"` and `min_images`, so lessons cached before
        can't be served as new ones; a lesson already in a course gets a
        lead image through ⋮ → Rewrite this lesson.

- [x] **More than one General chat per exploration** *(v8.31.0)* — today an
      exploration has a single General chat, so a reader who used it for a
      search and wants to keep those results up has to clear it to talk about
      something else. Let them spin off another General thread inside the
      same exploration, alongside the first, each with its own transcript
      (and its own entry in the `@` list and the sibling index,
      `teacher/history.ts`). Settle how they're named and ordered in the rail
      before building. *(From the `todos.md` inbox, 2026-10-18.)*
      **Shipped**, and it grew into a regrouped rail (Patrick, at the first
      browser round: "should we add some hierarchy now to threads?"):
      - **Chats and Papers.** An exploration's threads sit in two groups:
        **Chats** (threads with no paper; as many as you like) and **Papers**
        (one per paper opened; the header shows once there is one), each with
        a caret that folds it and a ＋. A thread's group is what it *is*,
        never what's typed in it.
      - **Chats ＋** starts a chat; **Papers ＋** opens one with `@` typed,
        ready to search (`teacher/composerDraft`), Patrick's worry being that
        the `@` route to a new paper was unintuitive. Delete the `@` and it's
        an ordinary chat, which it was all along. Both reuse an empty chat
        rather than piling up `New chat`s.
      - **Every chat is named from its first exchange**, the first one
        included (older explorations keep `General`): `New chat` until its
        first answer or search has settled, then `titleForConversation`,
        falling back to the question; a reader's rename always wins. Titles
        stay unique (`uniqueTitle`), since `@` references chats by title. A
        chat's ⋮ adds ↻ Re-summarize, from every question it holds.
      - Any chat renames, and deletes while another remains.
      - **"General chat" left the UI**: the tour, the docked assistant's tip
        and its prompts, the note over the bar (now the chat's own name) and
        the README say "chats" / "Chats in the sidebar".

- [x] **Quick response on every chat bar, not just the tutor's lessons** *(v8.30.0)* —
      a lesson's ⚡ Quick response (v8.24.0) skips the image search and
      answers from the tutor's own knowledge. Offer the same on the General
      chat, the Citation Graph assistant and the Knowledge Graph Assistant:
      answer without the researcher's tool calls (library, paper and web
      search) when the reader just wants the model's take now. Decide whether
      it's a toggle on the bar or a per-message action while an answer is
      working, as the lesson's is. *(From the `todos.md` inbox, 2026-10-18.)*
      **Shipped** as a per-message action, the lesson's shape (Patrick's
      settings preference: automatic defaults over up-front choices): while
      an answer is still searching, **⚡ Quick response** sits beside
      "Working" on its trace header, in the General chat, the Citation Graph
      assistant and the Knowledge Graph Assistant. A click stops the run,
      drops the working exchange and re-asks the same question (same named
      papers, scope and filters, kept in `useConversation`'s `lastAsk`) with
      `quick: true`. On the server every `ask` route reads it
      (`_opt_quick`, literal `true` only) and `researcher.answer(quick=True)`
      withholds every tool through its `prepare` (`_unless_quick`), so the
      coverage guard demands nothing and a QUICK RESPONSE note closes the
      prompt; the graph's papers, the course and the conversation still
      ground it, and the provenance line says nothing was searched. The link
      went shared, `ui/QuickResponse`, so the lesson's and the chat's are one.

- [x] **Let the Citation Graph assistant's `@` name papers on its own graph** *(v8.29.0)*
      — since v8.28.0 the docked `@` offers chats only, because paper lookups
      (and the quick search) were the General chat's job. But naming a paper
      that is *already on the graph* ("what does @PPO say about clipping?")
      isn't a search, it's pointing. Offer the graph's own papers as `@` rows
      there, matched locally against the loaded nodes with no provider call,
      so a question can ground in one specific paper on screen. Settle the
      rows' order against sibling chats, and whether a whole-message paper
      mention selects or focuses it on the graph. *(Patrick, 2026-10-19.)*
      **Shipped** as asked, and it grew into a redesign of `@` everywhere:
      - **Graph papers, docked.** The docked hook matches the graph's nodes
        plus the agent's finds locally (`graphPaperMatches`: title or
        authors, title-prefix first, then by citations, at most eight, from
        three characters), listed below the chats. A named paper goes to the
        front of the numbered list as the graph's own node, so the answer
        cites it as `[1]`; a bare `@Title` docked is a question about it,
        never a new thread.
      - **Picks are chips** in all three bars (Patrick: "it's hard to tell
        where the @ ends and the user's prompt begins"). A pick attaches as
        a 📄/💬 chip over the bar (`mentions/attachments.ts`,
        `AttachedChips.tsx`), sent as a leading `Attached: @Title ·
        @thread[Chat]` line so every reader of mentions works unchanged, and
        read back into chips on the sent message. Backspace in an empty bar
        drops the last one. **Chips alone send nothing** (Patrick chose
        this over "a lone chip opens" or "asks a default question"): Send
        waits for the question, and the placeholder asks for it.
      - **Enter depends only on keys pressed.** Patrick found the bug behind
        a week of "Enter on `@dqn` sometimes doesn't search": press Enter
        before the lookup lands and it searched; a beat later *Playing
        Atari* had landed (or sat under a resting mouse, which selected it)
        and the same Enter opened it. Now the General chat's whole-message
        `@words` opens the list on a pinned **🔍 Search for “…”** row,
        selected by default and there from the first character, so results
        arriving can't change what Enter does; a paper or chat is chosen
        only by arrowing (hover shades, never selects); with no search row
        (in a sentence, docked) nothing is selected and Enter sends.
      - **Opening is its own control**: each General-chat paper row ends in
        an **Open** button, or Shift+Enter on the row, rather than a chip
        doubling as "open" when nothing was typed after it.
      - Arrowing scrolls the capped list to keep the selection in view.

- [x] **The docked assistants don't search papers** *(v8.28.0)* — the
      `todos.md` question (2026-10-18) "should the Citation Graph assistant
      still search papers itself?", decided with Patrick on 2026-10-19: no,
      and the Knowledge Graph's neither ("I'm not a fan of paper searches
      while in the citation graph/knowledge graph"). `researcher.answer`
      takes `paper_search`; off, `find_papers` is gated away (a `prepare`, so
      the tool is absent rather than refusing) and `searches_left` is zeroed,
      which the web hand-off and the coverage guard already read, so neither
      asks for a search the model can't make. A prompt line says the tool is
      off, since the system prompt describes it for every chat. `/api/ask`
      and `/api/ask_course` pass it; `/api/ask` stops reading the bar's
      filters. The Citation Graph assistant still reads and expands its
      graph and searches the library and the web. **The quick search went
      too**: docked, `@` offers chats only (`withPapers = false`, as the
      Knowledge Graph's always had), so a bare `@words` is just text — an
      in-between version that kept the words in the bar with a note pointing
      at the General chat was the wrong reading ("all I wanted was to remove
      searching papers from the docked panels"). Paper lookups and search
      are the General chat's alone. Follow-up filed: let that `@` name
      papers already on the graph, which is pointing, not searching.

- [x] **The scope is for the turn: rings while the agent works, nothing
      after — and a paperless beat keeps its colour** *(v7.28.0)* — the last
      two of Patrick's 2026-09-17 round.

      **The closing beat looked disabled.** `BeatList` dimmed any beat with
      no `node_ids` under a `.stale` class written for a beat whose papers
      had *left the graph* — a check that no longer existed, so the only
      beat it ever hit was the synthesis that closes most lectures, the one
      paragraph tying the rest together. Now `.paperless`: full colour, no
      pointer, no hover, no click, because it has nothing to light.

      **"I can't remember why we leave the scoping."** The record: Codex's
      review (2026-09-15) proposed releasing the message scope at the turn's
      end *back to the prior manual selection*, and Patrick overruled it —
      *"it should change permanently and not revert back to the user's
      manual scope"* (v7.24.0). What he asked for now is a third thing, and
      consistent with that objection: *"It should only scope at the
      beginning … to show the user what nodes are in scope for this request.
      By the end of the agent's response, the scoping (blue rings) should go
      away and reset to nothing."* Clearing is not reverting. So both stream
      endings (`ask`, `lectureInChat`) dispatch `nodeSelectionCleared` on the
      on-screen thread once the answer lands, after the highlight — the
      rings show what the turn was about while it runs, then go; the cited
      or narrated papers stay lit. On failure too: a retry re-resolves the
      stamped request, so nothing depends on the rings surviving. The
      consequence flagged and accepted: a hand-picked selection is consumed
      by the turn it grounds. `scope/README.md` carries both decisions.
      *(Browser-tested and approved by Patrick, 2026-09-17.)*

- [x] **"Lecture on it instead" on a router-chosen answer** *(v7.27.0)* —
      the transcript had rendered the offer in both directions since the
      router shipped, and `reroute` handled both — but only `lectureInChat`
      stamped its turn as routed; `ask` never did, so an answer the model
      chose over a lecture showed no line and no offer. Patrick, 2026-09-17,
      after v7.26.0: *"I would also like to answer as a lecture if the
      router chooses an answer instead."* Then, on reflection: *"just add
      the missing piece of stamping its turn in the ask(); that should be
      sufficient. We don't need to get cute beyond that."* So `ask` takes the
      same `routed` flag as its mirror, set only from the router's path —
      which draws the line he'd raised ("not all kinds of questions should
      be able to transform to lectures") where the code already draws it:
      the router only runs with a graph on screen, so graph-free library
      questions, retries and corrections carry no offer. A finer line (the
      router flagging whether a lecture was *plausible*) was considered and
      declined as not worth the extra field. One more from the browser
      round: the corrected turn opened **below the fold** — the transcript's
      follow-scroll only chases the bottom while the reader is already
      there, and a reroute is clicked on an older turn, from further up. A
      send from the bar had the same gap. Starting a turn now re-arms the
      follow (`followNextTurn`), so the new turn's first frame scrolls into
      view; scrolling up mid-answer is still respected. *(Browser-tested and
      approved by Patrick, 2026-09-17.)*

- [x] **Scope contract, part (b): the whole graph by name, and a period that
      binds discovery** *(v7.25.0)* — the two pieces of Codex's v7.24.0 review
      deliberately left for a second step. **`graph`** is a sixth scope kind
      the router reads off "the whole graph", "everything on the map", "all
      the papers in this graph" (live: all three → `graph`; "lecture me on
      everything" stays the deictic `screen`, via the fast path): everything
      the workspace holds, past every filter, selected like any message
      scope. It is the condition the review set for keeping *visible* as the
      default — the lot is one sentence away, not a filter-reset away. And
      **`filtersForTurn`** folds a message's period into the researcher's
      discovery filters — the same `year_from`/`year_to` wire fields the ▽
      filters use, the stricter side of each — so "what did the citations
      from the last three years find?" no longer grounds in the right papers
      and then pulls in a 2015 discovery. Discovery only, like the ▽ filters
      themselves: `expand_node` walks citations somebody actually wrote, and
      the v6-era reasoning in `ResearcherDeps` (filtering a reference list by
      year hides real edges) stands. *(Filed 2026-09-15 while shipping
      v7.24.0; shipped 2026-09-15.)*

- [x] **One scope rule for both agents: message → selection → visible**
      *(v7.24.0)* — Patrick, the day after v7.23.0 shipped: *"now that we
      have changed the scoping to whatever the user asks about in their
      context or whatever is manually scoped by the user, the filters in the
      graph controls should no longer affect the scope"* — and, on reflection,
      *"maybe the filters is what the agent ultimately defaults on if the
      first 2 options fail. However, this needs to be coded in the agent's
      workflow — right? I don't believe we have a priority list like this
      anywhere? … I was worried that these different scoping features could
      overlap in destructive and unintended ways."* They did. The order
      existed, but only as the emergent behaviour of three pieces of code
      (`useConversation.send`'s message scope, the workspace's `scopedNodes`
      — selection ∩ visible, else visible — and the view filter feeding it),
      and reading them together found two destructive overlaps and a gap: a
      message scope *replaced* a hand-picked selection and released it to
      nothing; the filters silently beat the selection (a selected paper a
      later slider change hid dropped out of scope with no signal); and only
      lectures got message scoping — the router's `scope` was ignored on a
      question. *(From Patrick, 2026-09-15; design reviewed by Codex the same
      day; shipped 2026-09-15.)*

      **The rule is one function now.** `frontend/src/scope/resolve.ts`,
      `resolveScope`: what the **message** asked for, else the reader's
      **hand-picked selection**, else what is **visible** — with "visible"
      defined as *passes the view filters*, independent of the viewport and
      of what else the canvas draws. `selectScope` replaces
      `selectGroundingNodes`/`selectLectureNodes`; the researcher and the
      lecturer get the same snapshot. Codex's review kept **visible as the
      default** ("filters give users a way to establish context; defaulting
      to the whole graph would weaken that control" — "the whole graph" is to
      be an explicit scope, planned with the researcher's tool constraints)
      and tightened four parts, three of which shipped as stated:

      - **Absent ≠ empty.** An explicit ask that matches nothing is the
        empty-scope signal — `{source: 'message', nodes: []}` — and fails the
        turn in words for either agent (*"None of the papers you named are
        on this graph…"*, *"This graph has no references from 1990–1999."*),
        never falling through to the selection or the visible papers, and
        leaving the selection as it was.
      - **Eligibility is not rendering.** `GraphExplorer` now publishes the
        *filter-passing* set as `visibleNodeIds` and separately draws every
        scoped paper the filters would hide (`ghosts`, with a dotted outer
        ring and a legend entry, *"In scope, hidden by your filters"*). This
        also caught a v7.23.0 bug: the drawn set was being published, so a
        revealed paper leaked into the default scope of the next question.
        The stored `revealedNodeIds` is gone — a scoped-but-hidden paper is
        drawn *because* it is selected, derived rather than stored.
      - **Resolve once per turn.** `send` resolves, stamps `ChatMsg.scope`
        (source, request, count — shown as *"Scoped to the references,
        2010–2019 · 12 papers"* / *"Scoped to your 5 selected papers"*,
        nothing for the visible default), and hands the same `ResolvedScope`
        to `ask` or `lectureInChat`, which never read the store for it again.
        A correction or retry re-resolves the *stamped request* against the
        graph as it stands then.

      **The fourth was Patrick's to overrule, and he did.** The review
      proposed message scope as an override layer released at the turn's
      end, exposing the prior selection. Built that way, tested, and
      reversed on the browser pass: *"if the scope changes for a user's
      request, it should change permanently and not revert back to the user's
      manual scope. To me, the turn should just end with the scope of the
      turn."* So a message scope **becomes the selection** (`send` dispatches
      `nodeSelectionSet`) and stays, exactly as if the reader had marqueed
      it — which also deleted the override state, its two actions, its ring
      selector and its thread-activation cleanup: the selection *is* the
      scope, whoever set it, and Esc clears it either way. (This supersedes
      v7.23.0's "one-shot" release, which Patrick had asked for a day
      earlier; the earlier ask was about not leaving a *stale* scope behind,
      and a scope that is the selection is not stale.)

      **Selection beats filters.** A picked paper a slider later hides stays
      in scope and stays drawn, dotted. The controls readout lost its
      denominator (`N papers selected`, not `N / shown`) because the shown
      count could now be smaller than the selection. **Discoveries are
      papers**: in scope on the same terms as any other (eligible, selected
      or named); the researcher's "keep every discovery regardless" special
      case went. **Questions scope too**: the router prompt reads scope and
      period for an `answer` exactly as for a lecture — live probe: *"what
      do the references say about entropy?"* → references, *"who wrote the
      seed paper?"* → seed, *"what does Hawking 1975 argue?"* → named,
      *"which of these used dropout?"* → screen — with `screen` as the
      tie-break, keeping the context the reader already set up.

      **One reversal from v7.23.0 in the resolver:** a *bare* period ("the
      papers between 2016 and 2017") narrows the reader's existing context
      (selection, else visible) instead of reaching past the year slider —
      per the review's "an ambiguous ask preserves the existing context"; a
      year outside the slider gets *"…widen the year filter, or say which
      papers."* A period *with* a kind ("the references from the 2010s")
      still reads off the whole graph. Filed for (b): the researcher's
      search/expand honouring the turn's year window, and the explicit
      `graph` scope.

- [x] **Beat cards stay lifted inside an active lecture bubble**
      *(v7.23.1, 2026-09-15)* — a follow-up to v7.23.0, which ends every
      lecture with the whole lecture lit. Lit, the bubble's lecture wash over
      `--bg` lands at about `--chip`'s luminance, and the resting beat cards
      sank into it. The cards inside an active bubble now mix in a little
      lecture hue and firm their border; the selected beat keeps a stronger
      mix so it stays the brightest (`teacher/teacher.css`). Not the same
      fault as the earlier invisible beat card in [bugs.md](bugs.md), which
      was the bubble at rest.

- [x] **A lecture request says which papers — and `/lecture` is gone**
      *(v7.23.0)* — Patrick's ask, 2026-09-15: *"I think we can probably
      remove the /lecture command. It's not really needed if the orchestration
      router can already infer how to answer the user's question on its own. I
      also would like the lecture agent to be able to infer from the user's
      context which nodes it should focus on … if the user mentions a specific
      set of nodes such as 'references' or 'citations' or 'this paper: <paper
      name>' or 'these papers: <paper1>, <paper2>, …'. If, for whatever
      reason, those nodes are currently filtered out on screen, the agent
      could somehow make them pop on screen by force. Perhaps the scoping
      should only be implicit if the user doesn't add context to their
      request?"* — and, mid-test, *"can you summarize the papers between
      2016-2017?"*.

      **The command went first, and it went because of the second half.**
      `/lecture history` was the deterministic path: destination and framing
      named outright, no classify, nothing to correct. But a two-value command
      has no way to spell *"on the references"* — and once the router reads
      scope off the words, it reads target and framing too, so the command
      was a second, narrower spelling of the same thing. `frontend/src/commands/`
      (parse, menu engine, menu, CSS, tests) is deleted; the composer, its
      placeholder (*"Ask about these papers, or for a lecture…"*), the
      empty-chat hint, the tour's lecture step and the README teach asking in
      words. What survives of the deterministic path is the router's own
      no-model fast path — and it got **narrower**, not wider: `OBVIOUS_LECTURE`
      still claims "lecture me on these", but a new `DEICTIC_TAIL` whitelist
      lets it keep a match only when the tail points at the screen ("these",
      "the selected papers", "how we got here"). "Lecture me on the
      references" now goes to the model, because the scope is the half a
      regex cannot read — and a keyword pattern that gets "the references"
      right and "the papers that reference the seed" wrong is the guessing
      fast path the v7.20.0 design ruled out. The negative tests grew by one
      block: every lecture request that says which papers is pinned as *not*
      claimed.

      **The router returns three things now, plus a period.** `MessageRoute`
      gained `scope` — `screen` (the message didn't say: the reader's own
      on-screen scope, every lecture before this and still the common case),
      `references`, `citations`, `seed`, or `named` (the message pointed at
      specific papers) — and `year_from`/`year_to`, a window that *combines*
      with any scope ("the references from the 2010s") rather than being a
      sixth kind; the message goes out with today's date appended so "the
      last five years" has something to count back from. `named` is a
      promise, not an answer: the classifier reads the message alone, and a
      **second, separate call** — `resolve_papers` behind `POST
      /api/route/papers` — is shown the graph's papers as `[n] title (first
      author, year)` and returns indices. Separate so the paper list crosses
      the wire and is billed only for the one message in many that names a
      paper, never on the every-message classify; thin (`RoutePaper`: id,
      title, year, authors — no abstract) because a title, an author and a
      year are what a reader names a paper *by*. Both calls keep the v7.20.0
      failure contract — never raise, never None; an empty `ids` is both
      "nothing matched" and every failure, since the client handles the first
      anyway. Live probe on `claude-haiku-4-5`: every phrasing routed right
      ("this paper: Particle creation by black holes" → named; "lecture me on
      transformers" → screen, a topic is not a paper); the resolver found "the
      Bekenstein paper", "Hawking 1975" and "Hawking's papers", and declined
      "transformers" after one prompt tightening. The framing rule was
      tightened in the same pass — `history` **only** when asked for the
      story — after "the papers that cite this one" drifted to history for no
      reason. Cost: ~0.9–1.1s per classify, up from ~780ms; the longer prompt.

      **The frontend decides what a scope means *on this graph*, because
      only it knows what is on screen.** `teacher/lectureScope.ts`: "the
      references" are the reference-tagged nodes — the tag the paper is
      *coloured* by and the set its chip toggles, so the word means the same
      said as clicked (a satellite's references count, per the v7.17.0 rule
      that what the reader put on screen is narrated); "the seed" is the solo
      lecture by name; a period filters off the **whole** graph, not the
      visible part — a year the sliders exclude is exactly the case the
      message should reach past, like a hidden relation — narrowed within a
      hand-picked selection when there is one, and never admitting an undated
      paper (placing one in a period is a claim we cannot make). Then the
      scope goes on the canvas *before* the lecture starts: `lectureScopeApplied`
      makes it the hand-picked selection and **reveals** the hidden ones — a
      new `revealedNodeIds` the view filter exempts from chips, sliders and
      caps, with a revealed paper's edges surviving their chip being off (or it
      would float unattached). The chips deliberately stay as the reader set
      them: the message overrode the view for these papers, it did not edit
      their controls. And `send` hands the same nodes to `lectureInChat`
      explicitly rather than reading the store back, because the canvas
      republishes its visible set on its *next* render and the lecture starts
      before that — reading `selectLectureNodes` would narrate the scope the
      message had just replaced. A scope that matches nothing on the graph
      **fails the turn in words** (*"None of the papers you named are on this
      graph — @-mention one to open it…"*, *"This graph has no references from
      1990–1999 to lecture on."*) rather than lecturing on everything: the
      reader asked for a paper, and silence about not finding it would be the
      app deciding it knew better — the override this app keeps having to
      remove.

      **The scope is one-shot** — Patrick, on the first browser pass: *"I led
      you astray here: while I want the user's initial request to force scope,
      once the lecture finishes, it should only be highlighting the nodes. The
      scope should be reset."* So the selection holds while the lecture streams
      (papers ringed, the rest dimmed, "Scoped to N papers" in the panel) and
      `lectureScopeReleased` lets it go when the stream ends — unless the
      reader re-picked meanwhile, in which case their pick stands. What stays is
      the highlight: **every** lecture, scoped or not, now ends with all of its
      beats' papers lit and its bubble active, where before only the last beat
      stayed lit, which read as the lecture pointing at its ending rather than
      at what it covered. The revealed papers stay on screen too (a released
      reveal would hide the very papers the highlight is lighting) until the
      next Esc — so the reveal outlives the selection it came with, and the
      store README says why.

      **And the lecture bubble is a control.** A lecture turn has no `cited`
      list — its papers live on its beats — so it was the one assistant turn
      whose bubble did nothing when clicked. It now lights every beat's papers
      at once, deduped (a beat still lights its own), which is also the state
      a lecture ends in. Patrick, same pass: *"I should be able to click on the
      lecture background box and re-highlight all the nodes on screen related
      to the full lecture."*

      Filed alongside, not shipped: the "Lecture it instead" correction still
      hard-codes `summary` — see the Backlog. *(From Patrick, 2026-09-15;
      shipped 2026-09-15.)*

- [x] **Lecture turns never reach the researcher as history** *(v7.22.0)* — v7.21.0
      dropped the `lectures` wire field on the grounds that a lecture is a chat
      turn now and *"reaches the agent as ordinary history like any other
      turn"* (`useConversation.ts:444-450`, `routes/agents.py:330-334`). It
      doesn't. Three things line up to make the comment false:

      - `/api/lecture` calls `_relay(...)` with **no `store`**
        (`routes/agents.py:268`), so a lecture is never written to
        `_QA_SESSIONS`.
      - An ordinary `ask()` sends **`history: undefined`**
        (`useConversation.ts:701,718`); only `retryAnswer` sends the client
        transcript, and `_resumed_history` uses it *only when the server has
        nothing* (`routes/agents.py:300`).
      - Even the client path would drop lectures: `chatBeatAdded` pushes onto
        `msg.beats` and leaves `text` empty (`store/transcript.ts:507`), and
        the history builder filters on `turn.text.trim()`
        (`useConversation.ts:777`).

      So a reader who asks for a lecture and then *"why did they abandon
      that approach?"* gets an answer from a researcher that never saw the
      lecture — the exact regression the old `lectures` field existed to
      prevent. A second smell in the same place: `_QA_SESSIONS` vs
      `_SOURCES_SESSIONS` (`routes/agents.py:54-55`) split history **by
      endpoint**, so a graph-free turn and a graph turn under the same session
      id can't see each other either.

      **Fix — make the client own history.** The transcript is already the
      persisted truth (it survives a reload; the in-memory server dicts
      don't), and `_resumed_history` already validates and caps a client copy.
      So: always send `history`, built by one `toHistoryTurn(msg)` that joins
      beat prose for lecture turns, skips `unfinished` turns and strips
      `<<FIG n>>` markers the way `_relay` does today; then delete both server
      dicts and the "server copy wins" branch. The module docstring's *locked
      decision* — agents receive history, they never store it — is honoured
      better by this than by route-level dicts. Test it with a lecture turn
      followed by a question and assert the lecture prose is in what
      `researcher.answer` receives. Patch-sized, and a prerequisite for the
      *Threads* ticket (Larger phases), where history = the thread's chat.
      *(Found in the 2026-09-14 design pass; Codex flagged it, verified
      against the code the same day.)*


- [x] **One chat interface: the Lecture UI is gone and a lecture is a command**
      *(v7.21.0)* — the philosophy was Patrick's: everything the assistant does
      should be reachable from the one bar you type into. *"Should we remove the
      lecture buttons and integrate everything into one chat?… Or if there was
      a better design, we could go with that instead."* v7.20.0 got the
      lecturer *into* the chat; this took the parallel interface back out.
      *(From Patrick, 2026-09-13.)*

      **What the reader sees.** Type `/` and a menu opens on `/lecture`, with
      `summary` and `history` as its second word. The lecture arrives as a reply
      in the conversation, behind its own caret — open when it lands, folding
      itself when the next one arrives. The panel is one thing now: the
      conversation, with the 📚 source scope beneath the bar and ▽ filters back
      inside it.

      **`/` rather than `!`, and with a typeahead rather than bare syntax.**
      Patrick proposed `!lecture summary`; `/` won because the composer already
      owns `@` and every other app puts a command menu behind `/` (Claude Code,
      Slack, Discord, Notion), so the two read as siblings where `!` would be a
      third convention in one text box. The menu is not decoration: a command
      syntax nobody is shown is a hidden feature, and with the Lecture section's
      explanatory paragraph deleted, the menu's one-line hints are where a
      reader now learns lectures exist at all. Built on `mentions/`'s shape
      (parse the token at the caret, rank, hold a keyboard selection, insert on
      Enter) minus the network half — the list is static, so no debounce, no
      abort, no out-of-order results, and the selection is tracked by index
      rather than by id.

      **The prefix is safe because a command is anchored to the start of the
      message.** An `@`-mention is a reference *inside* a sentence; a command is
      what the message *is*. That one rule is why `2/3`, `9/13`, `p/q` and
      `https://arxiv.org/abs/1706.03762` cannot open the menu, and the negative
      tests pinning it are the valuable half of `commands/parse.test.ts`.
      `readCommand` is strict for the same reason: the name must match exactly
      and what follows must be empty or one of the command's own values, so
      `/lecture on transformers` is *not* a command and falls through to the
      v7.20.0 router, which reads it as words and sends it to the lecturer
      anyway. Degrading beats the alternatives — silently dropping words the
      reader typed, or inventing a topic argument the lecturer cannot honour
      (it narrates the scoped graph, and a topic is not a scope).

      **But the prize was the state machine, not the button.** A lecture used
      to be a *slot*: `conversation.lecture` plus `lectureShown`, written by a
      three-way show/hide/generate toggle (`toggleLecture`), cleared by its own
      section-level `clearLecture`, streamed on its own `lectureCtrl` so it ran
      in parallel with the chat, and fed to the researcher through a 🎓 picker
      that asked whether it counted as context — which in turn needed a
      `lectures` field on `POST /api/ask`, a `_lectures_context` prompt block
      with its own char budget in the researcher, and `agents/models.py`
      (`PlayedLecture`/`PlayedBeat`), a module that existed for nothing else.
      **Every piece of that existed because a lecture came from a button and so
      had nowhere in the conversation to live.** It has somewhere now
      (`ChatMsg.beats`), and all of it is deleted: one controller, one clear,
      one code path, and a lecture reaching the researcher as ordinary history.
      Net **~900 lines removed**.

      That also dissolved a filed ticket — "a lecture that grounded an answer
      should say so in the provenance line", whose stated difficulty was that
      every other count on that line is an *observed* tool call while lecture
      context was *pushed* into the prompt and so uncountable. The awkwardness
      was an artifact of the push, not of lectures.

      **Two behaviours were deliberately reversed.** A graph load used to
      **drop** the exploration's lecture, on the reasoning that a lecture
      belongs to the graph whose nodes its beats point at; a lecture is a turn
      now, and deleting half a transcript on a graph load would be the
      conversation rewriting itself, so it stays. And the **panel's folding
      sections went too** (Patrick, mid-branch): deleting the Lecture half left
      a lone "CHAT" caret folding away the only thing in a panel already titled
      "AI Teacher & Discovery", with a ✕ beside it doing that job more honestly.
      With no row above them the ask-binding controls have one home each rather
      than one per panel shape — and ▽ filters went back *inside* the pill
      (Patrick's call), which v7.11.0 had emptied of four controls: two of those
      four are gone since, so there was room for the one that binds the question
      most directly.

      **A turn now says which graph it came from, and that is a control.** Since
      v7.10.0 a graph load keeps the conversation, so one transcript can hold
      turns about several graphs. Everything already handled that *negatively* —
      a stale `[n]` greys out, a bubble stops being clickable, and beat cards
      joined them here (see [docs/bugs.md](bugs.md)) — but every one of those
      signals says *this points nowhere any more* and never *this was about the
      AlphaZero graph*. So `turnGraphSet` stamps each turn with its seed, its
      paper count and its provider, and a turn from a graph other than the one
      on screen renders *"From the “…” graph"* — wearing the same three-node
      glyph a seeding citation chip wears, and re-opening that graph when
      clicked. **Conditional on purpose:** when the graph matches, the reader is
      looking at it and the line would be noise; what earns it is the
      discrimination. The provider is stored because a node id means nothing
      outside its own backend's id space, so the click had to carry one.
      Lectures also gained the grounding line they never had — *"narrated 14
      papers"* — because `provenance` counts tool calls and a lecture makes
      none.

      **Restore folds three eras of save into the transcript**
      (`restoredLectureTurn`): a v7.17.0-era single `lecture`, a v6-era
      per-mode `lectures` cache (picking the mode that was on screen), and an
      ancient flat `beats` array. Folding rather than ignoring is the point —
      the destination slot is gone, so a restore that did nothing would
      silently discard the reader's lecture. The turn carries no invented
      question: a button lecture was never asked for in words, and a fabricated
      `/lecture summary` would claim a framing the save does not record.

      **Also deleted, because the UI that read them went:**
      `selectSatelliteCount` (which fed the intro paragraph's "that includes
      the 3 papers you expanded" — its reasoning is kept in
      `store/README.md`, since it applies again the moment anything wants to
      say what a lecture leaves out) and ~180 lines of section/lecture CSS.
      Help surfaces moved with all of it: the tour's lecture stop and 🎓-scope
      stop are gone, the ask bar carries two stops instead (what the researcher
      does, and how `/lecture` reaches the lecturer), and the placeholder now
      names at most one prefix — a verb plus two prefixes read as a legend
      rather than an invitation.

- [x] **The chat bar decides what a message is** *(v7.20.0)* — the ask was for
      the composer to reach both assistants: *"should we remove the lecture
      buttons and integrate everything into one chat? The lecture agent can
      still exist of course, but perhaps we just invoke it in the main chat by
      leveraging the orchestration agent that reads the user's prompt and
      figures out if it's a lecture request or general question. A prompt like
      'Summarize xyz' or 'Lecture me about...' would invoke the lecture agent
      and render the beats in the chat."* *(From Patrick, 2026-09-08; scope
      narrowed by what shipped in v7.17.0, which deleted the four-button mode
      grid the ticket was written to remove and left strictly the routing —
      plus one thing it created: the composer has to infer **framing**, summary
      vs history, where the button row has the reader state it.)*

      **This is the router coming back, and it is a different component than
      the one v7.0.0 deleted.** That router was an `Intent` enum round-trip
      between a route and the function next to it, dispatching two known
      intents to two agents, and it died because it "never grew the model half
      it was designed around" (see `agents/orchestrators/README.md`, *"The
      router that isn't here"*). This is that model half, finally wanted — so
      it rebuilt as **an agent that classifies**, with one caller and a typed
      decision, not as a funnel every route passes through.

      **Two stages, and the cheap one runs first.** `OBVIOUS_LECTURE` is a
      deliberately narrow regex over phrasings that *name* a lecture outright
      ("lecture me on…", "give me a lecture on…", "lecture:") — free, instant,
      and the same short-circuit `ID_RE` already does for a pasted id. It is
      narrow on purpose: the negative tests are the valuable half, pinning the
      phrasings it must **not** claim (`summarize this`, `walk me through
      attention`, `teach me about transformers`, `what did the lecture say
      about ResNet?`). Everything else goes to the model, which earns the call
      on exactly the distinction no pattern gets right: *"summarize this"* is a
      question about the open paper, *"summarize these papers for me"* is a
      lecture, and *"what's the story here?"* is a lecture framed as **history**.

      **And the classify is skipped whenever a lecture is impossible** — no
      graph, or nothing visible to lecture about. Not an optimization: there is
      no second destination to choose, so paying for the choice would spend the
      reader's latency on a foregone conclusion.

      **The measured cost, which was worse than estimated.** The proposal said
      "a few hundred milliseconds"; fourteen real phrasings on
      `claude-haiku-4-5` measured **580–1040ms, median ~780ms**. A few percent
      of a researcher turn, but paid on every question the fast path doesn't
      catch. Three things make it affordable, and all three are load-bearing:
      the skip above, `Stop` reaching the in-flight classify through its own
      `routeCtrl` (a message stopped while still being routed has no turn yet,
      so aborting the stream is not enough), and the correction below.

      **The route is visible and correctable, per the ticket's own condition.**
      Every routed turn carries a quiet line — *"Answered as a lecture"* —
      and an offer of the other assistant: *"Answer it instead"*. Taking it
      re-asks the same question there and **appends**, rather than replacing:
      the reader may want both, and a transcript that rewrites itself is worse
      than one that grows. The corrected turn carries no offer back, which
      would be an invitation to ping-pong between two answers already on
      screen. A lecture from the **button** carries no line at all — there was
      no guess to undo.

      **Where a chat lecture renders was the one real design fork.** The cheap
      answer was to route into the panel's existing single lecture slot, which
      would have made routing a remote control for a visible button. Instead
      beats land **on the turn** (`ChatMsg.beats`, with `routedTo`), so several
      typed lectures coexist in one conversation, each keeps its own beats and
      its own clickable grounding, and the button's lecture is untouched by one
      streaming beside it. `chatBeatAdded`/`turnRouted` take a conversation key
      like every other transcript action, so a stream writes into the
      exploration that started it.

      **Two smaller decisions worth keeping.** `POST /api/route` is plain
      JSON, not SSE — it is a *decision*, and two round trips (route, then the
      existing stream) beat a combined endpoint that would need a second
      implementation of both workflows' event relays. And the router has **no
      Agent Settings row**: it imports the summarizer's `AGENT_ID`, the fourth
      micro-agent to run on the crew's cheapest model, so nothing had to change
      in `config.json` or its template — and nothing to sync between machines.
      Its `MessageRoute` also deliberately has no `confident` field, unlike
      `PaperName`: there is no throw-it-away branch, because answering *is* the
      fallback. The prompt states the asymmetry outright — a question misrouted
      to the lecturer costs a minute of irrelevant narration, a lecture
      misrouted to the researcher costs one short answer — and `route()` never
      raises and never returns None.

      Help surfaces moved with it (per CLAUDE.md): the tour's lecture step now
      says you can just ask, its ask step teaches the one-click correction, and
      the placeholder reads *"Ask about these papers, or for a lecture… or @ a
      paper"*.

**v7.22.0 follow-up:** the v7.10.0 policy of keeping a single conversation
across graph loads is deliberately reversed by graph-owned threads. Continuity
now lives in the parent exploration; switching graphs resumes its own transcript.

- [x] **The assistant panel becomes folding sections** *(v7.10.0)* — the
      ticket was narrow: *"the lecture-mode buttons sit permanently expanded
      above the chat, taking prime vertical space next to the thing the reader
      actually types into. Fold them into a collapsible section with a little
      caret to expand. Two things to get right: the **default state**
      (collapsed is the point, but a first-time reader must still discover
      lectures exist — the tour teaches them, so check `tour/steps.ts` still
      lands on a visible target), and the **animation**, which should reuse the
      chat surface's existing motion vocabulary (`--ease-rise`/`--ease-fade`,
      and honouring `prefers-reduced-motion`) rather than inventing a third
      easing."* *(From the `todos.md` inbox, 2026-08-15.)*

      **It grew into the panel's structure**, on Patrick's direction mid-branch:
      if the lectures are a section, so is the conversation. The docked panel
      is now a stack of two — **Lectures** (the four buttons, the intro, and
      whichever lecture is shown) and **Chat** (the conversation, its caret row
      carrying the 🎓/📚 scopes) — under a title row holding only the title and
      the ✕. Lectures starts folded, Chat starts open; both are initial values
      only, so a reader's choice survives the session.

      **What the split bought, beyond the space.** The two used to share one
      scroll and take turns: playing a lecture hid the chat, and `ask`
      dispatched `lectureHidden` so a question hid the lecture. That dispatch
      is gone — you can keep a lecture open and ask about it, which was
      impossible before. Clear split with it: one contextual button could no
      longer say which of the two it would wipe, so `clearLecture` sits on the
      Lectures row and `clearChat` is the bin in the composer.

      **Details worth keeping.** The tour stages both sections open
      (`stagedOpen`, the contract `GraphControls` already had) and its walk
      re-sequenced to the panel's new order — lectures, then the two scopes,
      then the ask bar. Each header reports its own work with the app's shared
      `.spin` rather than `HopDots`: the hopping dots are a *voice* ("an agent
      is composing"), a header is a status line — the same distinction the
      trace chips draw. And the headers are **pinned** (`position: sticky`),
      because a long conversation buried its own header: folding the chat away
      or reaching its scopes meant scrolling back to the top first. That fix
      came with a gotcha worth remembering — **a sticky child sticks below its
      scroll container's padding**, so `.teacher-scroll`'s 12px top padding
      left a band where turns scrolled past in the open, right under the panel
      title. The scroller gave up its top padding and the header carries it
      instead, which also made the panel's spacing uniform: 12px from any rule
      to the header below it, 12px from a header to its content, all from one
      symmetric padding.

- [x] **The source picker moves onto the section it scopes** *(v7.10.0)* — the
      ticket asked for the panel header: *"the ask bar carries three controls
      before you reach the text you're typing: the 📚 **source scope** picker,
      the 🔍 **Find papers** toggle and the **Filters** popover. Docked beside a
      graph the panel is narrow, and three of them plus the textarea and send
      is more than the width holds. **The ask:** in graph mode, put 📚 up in the
      panel header next to the 🎓 lecture-scope picker; in graph-free mode leave
      it exactly where it is."* *(From the `todos.md` inbox, 2026-08-16.)*

      **It shipped one row lower than asked, and that's the interesting part.**
      The header version was built first, and Patrick killed it on sight:
      *"having the scope live in a section along with lectures doesn't tell the
      user what the scope is grounding: the q&a agent or the lecturer (it's the
      q&a agent obviously)."* A picker in the panel header — or in a peer
      "Grounding" section, the other candidate — claims to scope **everything**.
      Both scopes bind the *researcher*, so both now ride the **Chat** section's
      caret row, icon-only, where the row itself makes the claim. With no graph
      there are no sections, so the same one `sourcePicker` element falls back
      into the ask bar (rendered in one of two places, never both) — where the
      original reasoning still holds: the landing composer is wide and central,
      and the scope qualifies the question you are about to ask.

- [x] **The panel's title says both halves of the job** *(v7.10.0)* — the
      ticket: *"Rename 'AI teacher' above the graph chat to 'Discover' — a
      one-word change, but the word is doing work: 'AI teacher' names the
      implementation (there's an agent, it teaches), while 'Discover' names
      what the reader came to do. Worth a grep rather than a single edit — the
      phrase appears in the panel header, and possibly in the tour text and
      control tooltips, all of which have to move together per the in-app-help
      rule."* *(From the `todos.md` inbox, 2026-08-15.)*

      **"Discover" shipped, then didn't.** It was in the branch for a day
      before Patrick landed on **"AI Teacher & Discovery"** — the panel does
      both, and naming only the discovery half lost the teaching one. The grep
      the ticket called for still happened: "AI teacher" is gone from every
      user-facing surface, and in *prose* (three tour cards, the controls
      panel's alt-drag hint and its tooltip) the thing is called **"the
      assistant"**, which is what the rest of the copy already called it.

- [x] **A lecture covers the seed's own neighbourhood, not the whole expanded
      graph** *(v7.7.0)* — expand the graph a few hops, then play a lecture,
      and it narrated the pulled-in papers as though the seed had cited them.
      *(Patrick's report, 2026-08-15.)*

      **The mechanism.** `_story_nodes` scoped each mode by **relation tag** —
      HISTORY kept nodes carrying `reference`, EVOLUTION `citation`, FRONTIER
      `latest` — and a paper `expand_node` pulled in carries the tag for the
      relation it has to *the paper it was expanded from*. A tag records what
      a relation **is**, never what it is **to**, so a reference-of-a-reference
      was indistinguishable from a reference of the seed. Latent since
      expansion shipped; it only bites once a reader uses both features
      together, which is why it took this long to surface.

      **The fix: scope by edges**, which can express what tags structurally
      cannot. `/api/lecture` now takes the graph's edges and `_seed_neighbors`
      keeps only papers joined **directly to the seed** by an edge of that
      mode's relation. Three deliberate choices: it is **direction-agnostic**
      (a `reference` edge runs seed → cited, `citation`/`latest` run citer →
      seed, but the question is adjacency, not direction — so a later relation
      can't be mis-scoped by pointing the other way); only edges **touching
      the seed** count (two references citing each other says nothing about
      either's place in a story); and an empty edge list **falls back to tag
      scoping**, because over-including beats a lecture with no papers in it.

      The ticket had framed this as a shape question — edges along, or nodes
      carrying their origin. Edges won on the grounds that they were already
      authoritative and already on the client: no model change, no persistence
      question, no second source of truth. The frontend's `_origin` (the
      layout hint `clusterForce` derives for orbiting satellites) was noted as
      a hint about the natural shape and deliberately **not** reused.

      **And the reader is told.** The lecture panel's intro now names how many
      expanded papers sit outside the seed's neighbourhood and says no lecture
      covers them, closing with the action that does ("Re-seed on one to hear
      its story") — the ticket's second question, answered the honest way. The
      count re-derives the **same predicate the backend scopes by**
      (`selectSatelliteCount`) rather than reusing `_origin`, because two
      independent notions of "satellite" is how a UI note drifts out of sync
      with the behaviour it describes.

      One trap worth knowing, pinned by a route test: react-force-graph
      **replaces a link's `source`/`target` strings with the node objects
      themselves**, in place — so `{"source": {...node...}}` is the normal
      shape off a live canvas. Parsing only strings would have yielded zero
      edges, fallen back to tag scoping, and restored the bug with every test
      still green. See [docs/bugs.md](bugs.md).

- [x] **Give the paper scout a semantic channel — "more like this one"**
      *(v7.4.0)* — the scout searched one way: lexical, over titles and
      abstracts. Its own prompt is where the weakness was already written down
      — "a paper matches only words that literally appear in its title or
      abstract, so an acronym or nickname finds nothing when the papers spell
      it out" — and reformulating the words was a workaround for not having the
      other channel. Now it has two that fail differently: `search` matches
      words, `more_like` matches meaning by hopping off a paper it has already
      found (SPECTER2 recommendations under S2, `related_works` under
      OpenAlex). The plumbing already existed — `traversal.neighbors(id,
      "similar", …)`, the researcher's own similar hop — so this is a second
      *consumer* of it rather than new reach.

      **It is not a peer of `search`, and the prompt has to teach that.** It
      takes a paper id, not a query, so it can't start a run: with nothing
      found there is nothing to be *like*. The shape it teaches is search →
      find one paper that is clearly the right kind of thing → ask for more
      like it, worth its cost exactly when the vocabulary is the problem (a
      field that renames itself, an idea with three names, a request phrased in
      the reader's words rather than the literature's). Both channels spend the
      same `searches` budget.

      **Whatever it finds is a plain `[n]` paper — no new chip, colour, glyph
      or node kind.** A chip's appearance says what the *click* does, not which
      API answered; both seed a graph, so a second visual axis would teach a
      distinction that never pays off at click time, and the reader doesn't
      need to know how the agent got there. Settled, don't re-litigate.

      The one design call worth remembering: `more_like` needs a **handle** on
      a paper, and ids are the obvious answer and the wrong one — a model
      handed ids starts inventing them. So the scout numbers its own results
      and takes that number. Those numbers are scout-local and never leave:
      they index `deps.found` (only what this run turned up), `ScoutResult`
      still hands back raw node dicts, and the prompt forbids naming one in the
      summary — because the researcher renumbers on its own terms and a number
      from one side would name a different paper on the other. The reader-facing
      trace borrows each provider's own word for the relation (`similar to:` /
      `related to:`), since SPECTER2 neighbours and concept overlap are not the
      same claim and the chip shouldn't say they are.

      Side effect worth noting: the workers had **no test package at all** —
      the researcher stubs them, so nothing exercised the scout's own logic.
      `test/curious_astronaut/agents/workers/search/papers/test_main.py` now mirrors it.
      *(Patrick's ask, 2026-08-15; shipped 2026-08-15.)*

- [x] **Retire the `search` node type — a discovered paper should attach to
      the graph, not float beside it** *(v7.3.0)* — free-text search results
      entered the graph as pink `search` nodes with **no edges**: a topic
      search links its hits to no specific paper, so they sat disconnected.
      That was the only way to surface them back when the chat couldn't hand a
      paper back; it hasn't been since v6.11.0 (a chat citation seeds its own
      graph) and v6.14.0 (it carries its provider). So `find_papers` now
      numbers its hits without drawing them — they stay readable, expandable
      and citable — and the reader promotes one deliberately by clicking `[n]`.

      **The rule came out broader than the ticket, because the narrow version
      shipped a crash.** The agent can `expand_node` a paper that
      `find_papers` found; that expansion hangs its edges off a paper the
      frontend hasn't got, and a link with a missing endpoint is not a stray
      line — d3-force raises while resolving link endpoints and takes the whole
      graph down. So the invariant is:

      > **The graph grows only where a new paper attaches to a paper already
      > on it.**

      One rule applied twice, rather than a special case per tool. Expanding an
      undrawn paper numbers its neighbours and draws nothing.
      `ResearcherDeps.on_canvas` tracks what the reader can actually see (the
      numbered list and the canvas are no longer the same thing), and
      `tools._canvas_growth` is the only place a `Discovery` is emitted.

      Read in the other direction the rule gives something back: when an
      expansion of a *drawn* paper turns up a paper that is numbered but
      undrawn, the edge it was missing now exists — so it's **promoted**,
      keeping its original number and gaining the relation that brought it in,
      so it colours as that rather than staying search-pink. A found paper can
      still reach the graph; it just has to earn it.

      **Nothing was deleted**, which is what keeps old saves working. The
      `search` relation, its pink and `primaryRel` all stay — the theme comment
      now says outright that it's legacy-but-load-bearing, so a later cleanup
      doesn't sweep it. The legend row and the filter behaviour were already
      gated on search nodes being *present*, so they vanish by themselves for
      new sessions and still render for old ones. The frontend merge also
      gained an endpoint check of its own: the server upholds the invariant,
      but a whole-graph crash is too severe a failure to leave resting on a
      server-side rule. *(From the `todos.md` inbox, 2026-08-15; shipped
      2026-08-15.)*

- [x] **Connect the web result to the paper — the scouts don't talk to each
      other** *(v7.1.0)* — the workers ticket shipped two scouts that each
      answered their own question and handed findings back separately. What
      was missing was the join: ask about Google's Willow chip and you got a
      web link to the announcement *and*, separately, some papers — but
      nothing connected the announcement to the paper behind it, and that
      paper is exactly what the reader wants to seed a graph on. The whole
      product claim is that a link becomes a map.

      **The measurement decided it.** The ticket offered two shapes —
      prompt-only, or a reconciliation worker running after both scouts — and
      said to try prompting first and measure, because the rule against
      speculative agents is the one that killed the orchestrator. Grepping
      `data/curious-astronaut.log` across a week of real runs settled whether prompting
      was already half-working: it wasn't working at all. Every paper search
      restated the user's question at topic level (`quantum computing advances
      2024`, `quantum physics breakthroughs 2023 2024 2025`), never once
      carrying a name the web had just supplied. Three causes, all in the
      code: the system prompt said *"each source is one call"*, nothing
      ordered the web before the papers, and the web tool's result told the
      model what to do with its pages **for the prose** and nothing about the
      graph.

      **Shipped prompt-only, in four places.** The researcher's system prompt
      states the join and the ordering rule (web first when the question is
      about what's new, so the paper search has names rather than topic
      words). `tools._WEB_HANDOFF` repeats it in the web tool's *result*,
      where the pages are in front of the model and the decision is actually
      made — withheld when no search is left, since an instruction the model
      can't follow just burns a step being refused. The web scout must now
      **name things** (the chip, the lab, the paper's own title where a page
      gives one, quoted verbatim, never invented) — it can't join what it
      never carried across. And the paper scout expects a need that names a
      *thing* rather than a topic, knowing the paper is titled after the
      result, not the product ("Quantum error correction below the surface
      code threshold", not "Willow") — so the name is one attempt and the
      claim is the next. `find_papers`/`search_web` log their `need` at INFO,
      which is the measuring instrument: two lines in sequence say whether the
      names crossed over, after the fact, on a run nobody watched.

      Measured after: one web search produced three name-carrying paper
      searches (`Google Willow quantum chip below-threshold error correction
      2024`, `Microsoft topological qubit majorana fermion quantum processor
      2025`, `IBM Quantinuum error rate reduction logical qubits 2024`),
      against zero in every run before. The reconciliation worker stays
      unbuilt and the door stays open — it's a different job from searching,
      so it would earn its own group beside `search/` rather than joining it.

      Testing turned up a **deadlock in the coverage guard** that predated
      this work: `_must_have_looked` read "available source" from config, so a
      run that spent its step budget before reaching the web was bounced for
      skipping a source, told to call a tool that could only refuse, and
      looped until the `UsageLimits` backstop ended it with the reader getting
      **nothing**. Fixed by making `_unconsulted` demand only what's still
      reachable — see [Bugs](bugs.md). `max_steps` went 12 → 16 alongside, for
      the separate reason that v7.0.0 and v7.1.0 gave the agent more to do per
      turn than 12 was chosen for. Two doc sweeps rode along: the two-tier
      split was documented as `v6.16.0` in 11 files (a tag that never existed
      — it shipped as v7.0.0 after the major-bump call), and `search_papers`
      still named the tool in eight places, one of them user-visible in
      Settings. *(From the `todos.md` inbox, 2026-08-15; shipped 2026-08-15.)*

- [x] **Ground the chat in the web too — workers and orchestrators**
      *(v7.0.0)* — the graph-free chat could only find *papers*, so "what's new
      in quantum computing" answered from Semantic Scholar's citation-weighted
      ranking, which structurally favours old, well-cited work — the opposite
      of what was asked — and couldn't see the announcement or release note
      where the news actually broke.

      **This is not the ambition cut in v6.8.0, and the distinction is the
      whole ticket.** What was killed there was *recall* — a soft prompt rule
      preferring the model's own knowledge over paper search, with nothing
      structural behind it. Web search is not recall: it is a **third grounded
      source**, as real, citable and retrievable as a paper or a page of the
      reader's own book. It *extends* the grounding boundary ("Curious Astronaut grounds;
      the line tells you in what") rather than abandoning it. Keep that
      reasoning in mind before "restoring" v6.8.0's decision over this one.

      **The architecture: flat, two tiers, no deeper.** `agents/orchestrators/`
      own an outcome and delegate; `agents/workers/search/` each own one source
      and answer a bounded question about it. The membership rule lives in
      `workers/search/README.md` so it isn't re-litigated: **a capability earns
      worker status when it needs judgment or context isolation — otherwise it
      stays a plain function.** Depth was rejected on two independent grounds:
      Anthropic's Managed Agents enforces single-level delegation, and current
      Opus guidance is to delegate *less*, since every hop re-establishes
      context and blurs the original question.

      **Two workers earned it.** The **paper scout** replaced the one-shot
      `search_papers` rather than joining it (two paths to one source is the
      bug): its judgment is reformulation and recency bounding — search, look
      at what came back, ask again with different words or a year floor. The
      **web scout** meets both criteria unambiguously, and runs on Anthropic's
      provider-side `WebSearchTool`, where `max_uses` is enforced by the
      provider rather than by us.

      **Workers return structured findings — never prose, never indices.** The
      paper scout hands back raw provider nodes and `find_papers` numbers them,
      because `[n]` must mean the same paper to the prose, the citation
      resolver, the provenance count and the frontend chip that builds a graph
      from it — an invariant that holds exactly as long as one agent owns the
      list. Web pages are cited as inline markdown links, not `[n]`, and are
      therefore *counted* in provenance rather than counted off the finished
      prose.

      **Coverage, not routing.** `_must_have_looked` now spans every available
      source instead of only the library, still gated on `answered` — a
      mandatory sweep on every turn is the v6.7.0 bug where saying "hi"
      searched the student's books, three times over. A source counts as
      consulted when it is *already in front of the model*, so a question about
      the open graph isn't bounced for failing to re-search the literature it
      was built from. A zero web budget unregisters the tool **and** drops it
      from the guard — one availability fact, two readers.

      **The router went with it.** `orchestrator.run` and the `Intent` enum
      were deleted: it dispatched two known intents to two agents and never
      grew the model half it was designed around, so the enum was a string
      round-trip between a route and the function beside it. Routes call the
      agent they mean. The two things it genuinely carried landed where they
      belong — the Done/Error termination contract became `streams.terminated`
      (shared plumbing: a workflow owns its events, not how a transport learns
      it finished), and lecture mode scoping moved into the lecturer, which now
      scopes its own input. One visible consequence: a lecture's numbered list
      is chronological, so `[1]` is the oldest paper.

      **Major, for one reason.** The package moves and the router's deletion
      are invisible — the HTTP surface is unchanged and saved sessions still
      restore. What breaks is `config.json`: the two new `llm.agents` entries
      and `researcher.extras.web_searches` are required, and their absence is a
      `LookupError` at startup, not a soft drift. A release that won't boot on
      the previous release's config is breaking in the way that matters.

- [x] **The graph-free chat follows the provider dropdown — and its citations
      carry the backend that minted them** *(v6.14.0)* — two symptoms, one root
      cause, both confirmed in `data/curious-astronaut.log`. `streamAskSources` had no
      `provider` field and `api_ask_sources` never read one, so the landing
      chat always ran on the *default* backend no matter what the header's
      "Data source" dropdown said. Symptom 1: switch to OpenAlex, ask a
      question, and the log fills with `semantic_scholar.client` requests.
      Symptom 2: the v6.11.0 seeding click then fails — the answer's
      `PaperRef.node_id`s are 40-hex S2 paperIds while the click builds with
      the *workspace's* provider, so the request is
      `?seed=<S2 id>&provider=openalex` and `openalex.resolve_seed_work` has
      nothing to resolve. Threading the provider through, via the same
      `resolve_provider` every other provider-keyed route uses, fixes both.

      **The second half is the interesting one.** Threading it through fixes
      the common case but not the *class* of bug: a `node_id` means nothing
      outside the provider that issued it, and nothing bound the two. Switch
      the dropdown after an answer, or restore a session saved under the other
      backend, and live chips still point at ids the current provider can't
      resolve. So `PaperRef` now carries its own `provider`, stamped by
      `prompts.paper_refs` from the run that produced it, and the click builds
      under *that* — taking the workspace's dropdown with it, because the
      alternative is a header naming one backend while the graph and every
      expand off it run on another.

      Choosing that over the other option on the table — greying the chip when
      the providers disagree, the treatment stale graph refs already get — was
      the one judgement call, approved on test. A dead chip on an answer you
      can still read is a worse outcome than a click that works; what the grey
      would have bought is *no surprise*, and that's bought more cheaply by
      naming the consequence before the click. A chip from the other backend
      reads "Map this paper's citations, **switching to Semantic Scholar** —
      {title}" on hover. Refs saved before v6.14.0 carry no provider and fall
      back to the selected one, which is exactly the old behaviour.

- [x] **A chat citation maps the paper — and brings the conversation with
      it** *(v6.11.0)* — in graph-free mode the agent's `[n]` markers rendered
      as external links to Semantic Scholar: the app's whole reason to exist
      was one click away, and that click went somewhere else. Now the marker
      builds that paper's graph and opens its detail panel.

      Most of the wiring already existed — `PaperRef` has carried `node_id`
      since v6.7.0, `GET /api/graph` already accepted a raw provider node id
      as a seed, and selecting the seed already opened the panel. **The real
      work was transcript continuity.** `loadGraph.fulfilled` bumps `epoch`,
      the transcript slice reset itself on that action, and `<Teacher
      key={epoch}>` remounted — so the obvious implementation would have
      *destroyed the answer being read* in order to inspect a paper named
      inside it. A `fromChat` flag on the thunk now carries the one intent
      through both slices: the transcript survives, and
      `workspace.revealSeedDetail` tells GraphExplorer to open the new seed's
      panel once, then clears itself so ✕-ing the panel doesn't spring it back
      open. A cold search from the header still starts a fresh conversation,
      which is right — the exception is precisely the case where the jump
      *continues* one thought.

      **The prose problem, and the design that fixed it.** First cut rendered
      each cited paper's full title inline. It derailed the sentence — badly
      when two papers backed one claim, worse when a title arrived in caps —
      so the chip went back to the bare `[n]` the prose was written around,
      with the title on hover. That was safe to do only because *this ticket
      removed the reason the title was there*: the v6.7.0 note in `events.py`
      argued a graph-free `[n]` would otherwise be "dead text with no way to
      learn what paper it was", and the marker is not dead any more.

      That left a subtler problem Patrick caught: after the jump, one
      transcript holds **both** kinds of chip — one that spotlights a paper on
      the canvas, one that rebuilds the workspace — and a reader shouldn't
      discover which by clicking. So the two are a matched pair in one visual
      language, differing exactly where the behaviour does: **three nodes
      wired together** (teal) builds a graph, **one node lit** (accent blue)
      spotlights one already on it. Marked in *shape* as well as colour on
      purpose — colour alone says that they differ without saying what, and
      says nothing at all to a colour-blind reader. Drawn as inline SVG rather
      than typed: nothing in unicode reads as a citation graph, and the near
      misses (`⁂`, `⌗`) render inconsistently across fonts. Lecture beats
      route through the same component, so they pick up the spotlight glyph
      too.

      **Two consequences of transcript survival, caught in testing and fixed
      in the same release** — both of them invariants this ticket broke rather
      than pre-existing bugs. **The panel remounted.** The shell keys `Teacher`
      on `workspace.epoch`, so a load rebuilt the transcript's scroll container
      at the top, throwing the reader back to the start of the answer they had
      just clicked out of — the store kept the conversation and the DOM threw
      it away. A chat-seeded load now skips the epoch bump entirely, which is
      the honest reading of the flag: same session, same panel. That moved the
      stream-abort guarantee off the unmount it used to ride on, so
      `useConversation` aborts on the seed changing under a live panel instead
      — otherwise a lecture streaming in the background would keep pushing
      discoveries into the new graph. **And citations could go stale.** An
      answer written against graph A survives onto graph B, where its `[n]`
      markers resolve to node ids that are no longer loaded: live-looking chips
      that silently highlight nothing. They now render greyed and inert,
      checked per-chip against `selectWorkspaceNodeIds` and coming back to life
      by themselves if that paper turns up on a later graph. Deliberately the
      *loaded* node set rather than the *visible* one — keying on the
      year/citation filters would have chips flickering as a slider is dragged.

      **And one behaviour change the release made safe, rather than broke.**
      Testing turned up that a cold search from the header still wiped the
      chat — long-standing, deliberate ("a fresh graph starts a fresh
      conversation"), and now wrong for the same reason the chat-seeded jump
      was: *"even if my chat starts with quantum computing and then switches
      to DQN, perhaps it should be up to the user to clear their chat"*
      (Patrick). It should. The slice's two halves have different owners — the
      **chat is the user's**, so clearing it is theirs to do (the Clear button,
      or Home), while **lectures belong to the graph**, since a lecture
      narrates the neighborhood you built and its beats point at that graph's
      nodes. A graph load now keeps the chat and drops the lectures. That was
      only safe to change *because* stale citations already degrade — before
      this release a surviving transcript meant a screenful of dead pointers,
      which is exactly why the reset was wholesale. `fromChat` got simpler in
      the process: it no longer gates the transcript at all, and only opens the
      seed's detail panel. The bubble-level click went the same way as the
      chip-level one — an answer whose whole grounding set has left the graph
      stops being clickable, with partial overlap still counting, because
      lighting the papers that *are* here is useful.

      **Dropped deliberately:** the paper's own landing page is no longer
      linked from the answer. It's one click further, in the detail panel the
      seed opens — the graph is the point, and a second affordance per
      citation was the clutter the compact chip existed to remove.
      *(From the 2026-08-10 design conversation; shipped 2026-08-13.)*

- [x] **Curious Astronaut grounds — the general-assistant ambition is cut** *(v6.8.0)* —
      two days after the librarian retirement shipped, a scope correction that
      is mostly deletion. v6.7.0 had tried to give the graph-free chat a
      general-purpose character: a prompt rule preferring the model's own
      knowledge over `search_papers`, machinery to detect when recall was
      used, and a plan to measure whether it ever was. Patrick killed it after
      testing (2026-08-08): *"this feels like we are trying to do too much."*
      He was right, and had said so earlier — *"I don't really see the agent
      ever using its own recall if it can just search S2"* — which is exactly
      what the logs showed.

      **Why it couldn't work.** The rule was a soft prompt preference against
      an always-available tool, with nothing structural behind it, unlike the
      library guard it sat beside. And the instrument meant to measure it was
      measuring the wrong thing: `Provenance.searches` counted *library*
      searches only, so a turn that ran off to Semantic Scholar and a turn
      written purely from the model's weights both reported zero. The plan to
      "watch the grounding line for recall answers" could never have worked as
      built.

      **Why it shouldn't work.** Claude Desktop already does general knowledge,
      web search and RAG, and always will do them better — that is what it is
      for. Curious Astronaut's value is the citation graph and the student's own material;
      competing on general chat is unwinnable and off-mission. The distinction
      that survives: recall as *scaffolding inside a grounded answer* (what a
      Bellman equation is, on the way to answering something a paper does
      cover) is on-mission, needed no machinery, and was never at risk. Recall
      as a *general fallback for arbitrary questions* was the thing being
      built, and it was the wrong thing.

      **What went.** The graph-free "prefer your own knowledge" prompt rule;
      the `ANSWER_LENGTH` heuristic that guessed whether a conversational turn
      was really an answer; and two Backlog tickets chasing the behavior. What
      stayed: the look-before-you-answer guard (the actual product value — it
      is what killed "hi searches my books"), and provenance, now **fixed to
      count paper searches separately** so the line distinguishes "searched the
      literature and cited none of it" from "nothing was searched at all". The
      resulting product story is simpler and more honest than what it replaced:
      *Curious Astronaut grounds; the line tells you in what; if nothing grounded it, it
      says so and you take the question elsewhere.*

- [x] **The conversational loophole, narrowed** *(v6.7.1)* — a follow-up to
      the librarian retirement, plus the bug that hid behind it.
      `_must_have_looked` only fires on an `answered` turn, and `kind` is
      self-reported by the model the guard constrains — so the enforcement was
      only as strong as that one field's honesty, in a ticket that had
      *explicitly rejected* self-reported provenance for exactly that reason.
      Narrowed rather than closed (whether a turn is a real question is
      irreducibly a judgment): `answered` became the prompt's default with
      `conversational` enumerated exhaustively, and `kind` now rides on the
      `Provenance` event and the log so the classification is greppable.
      Shipped alongside the bug that prompted the investigation and turned out
      to be unrelated — a recall answer rendering no grounding line at all when
      no library was in scope (`docs/bugs.md`).

- [x] **The librarian is retired: one researcher, retrieval as a tool, honest
      provenance** *(v6.7.0)* — a consolidation of three tickets that turned
      out to be one design question ("the librarian searches even when I say
      hi", "may the researcher answer from its own knowledge", and "graph-less
      research mode").

      **The problem.** `librarian.answer()` called `sources.search()` as its
      first statement, before the model was engaged at all. Saying "hi" ran a
      hybrid FTS5 + vector search over the student's books, which either
      returned arbitrary nearest neighbours (the model then answered a greeting
      out of whatever surfaced) or returned nothing and met the greeting with a
      canned "I couldn't find anything in your library about that". No prompt
      could fix it — the model never got a say. Quieter but worse in ordinary
      use: the retrieval query *was* the raw user question, so a follow-up like
      "what about the second one?" went to the index verbatim.

      **The shape.** The librarian was already a strict subset of the
      researcher — same retrieval, same figure tool, same event bridge, same
      structured-output pattern; the only real difference was *when* retrieval
      fired. Making retrieval a tool left nothing behind, so the package, its
      config entry, its workflow playbook, its settings knobs, `Intent.LIBRARIAN`
      and `RetrievalTrace` all went. `/api/ask_sources` now runs the researcher
      with no seed and no nodes — that absence *is* graph-free mode, and the
      graph-less research ticket fell out of it for free. The two chats keep
      separate history stores, as before.

      **Grounding-by-construction had to be replaced, not dropped.** When
      retrieval ran before the model, the model *could not* answer without the
      passages; as a tool it can skip them and answer from memory, which a
      student would reasonably mistake for their own book talking. Prompting
      harder was the approach already known to fail here (the agent skips
      `show_figure` when asked outright), so the guard is structural: `Answer`
      gained `kind: conversational | answered`, and an output validator
      (`_must_have_looked`) raises `ModelRetry` when an `answered` turn never
      reached retrieval despite having a library. It asks whether the library
      was **consulted**, not whether it helped — an empty search satisfies it,
      or an empty library would make every answer unreachable.

      **Recall is allowed, and the ordering was the interesting part.** The
      obvious rule — "fall back to your own knowledge only when sources can't
      answer" — fails on the case that matters most: if a book is *outdated*
      it still answers, so retrieval succeeds, fallback never fires, and the
      stale answer ships with no signal. Strict fallback can only trigger when
      a source is silent, never when it's wrong. So the enforcement is on
      **looking**, not on ordering the prose: always search first, answer from
      sources where they speak, add recall where they don't, and flag
      disagreement explicitly when the field has moved on.

      **Provenance is derived, not declared.** A third `parametric` enum case
      was considered and rejected — real teaching answers are mixed (the book
      supplies the objective, recall supplies the background it assumes), so a
      turn-level provenance label misreports the common case in both
      directions. `kind` stays enforcement-only. What the UI shows instead is
      computed from what the server *watched happen*: searches run, passages
      returned, sources and papers the finished prose cites (`Provenance`).
      A model has no reliable access to which of its sentences came from a
      passage and which from its weights, so asking it would produce a
      confident label with nothing behind it. The wording lives in the
      frontend (`transcript/provenance.ts`), which distinguishes "nothing in
      your library matched — answered from background knowledge" from plain
      recall; those are very different things to tell a student.

      **Two bugs came out of it, both in `docs/bugs.md`:** a rejected answer
      streaming to the screen before the validator could reject it (output
      validators run *after* the output tool call completes, but prose streams
      out of that same call), and paper citations going dead in graph-free mode
      — the same "resolution lives on only one side of the wire" pattern
      v6.6.0 had just fixed for library sources, caught by Patrick in browser
      testing. Fixed by a `PaperRefs` event carrying title + URL, so `[n]`
      renders as a linked paper title when there's no graph to point at.

      Shipped with the graph-free preference for recall over `search_papers`
      as a **soft** prompt rule rather than a hard hook, deliberately — the new
      provenance line makes "does it ever actually use recall?" measurable, so
      that question went to the Backlog to be answered from real use instead of
      guessed at.

- [x] **A failed figure chip drops the source and mislabels the figure**
      *(v6.1.1)* — a failed `show_source_figure` rendered as a bare "Tried
      **Figure 1**", naming neither the source it reached into nor the figure
      it actually asked for. The renderer was innocent
      (`teacher/transcript/ChatMessage.tsx` already drew "of <title>" when
      given one); the emitters weren't. Failure traces in
      `agents/library_figures.py` now look the source title up from
      `source_id` (degrading to an unnamed chip if that lookup itself fails,
      so it can never mask the original error) and carry an **attempted**
      label — `figure 2 on p.42` — instead of falling back to
      `Figure {figure}`, which asserted a number the source may not use
      (`figure` is a *page-local ordinal*, not the book's own numbering).
      **Writing the test found a second bug:** `captions.split_label` matched
      only dotted numbering, so chapter-hyphenated forms truncated —
      "Figure 3-2. Two-slit interference." became label `Figure 3` with the
      caption left starting at a stray `-2.`, i.e. the chip named a different
      figure than the one on screen. The regex now takes hyphen/en-dash/
      em-dash numbering, but only when digits follow immediately, so a spaced
      "Figure 3 - A single slit" keeps its dash. Guarded by a new
      `test/curious_astronaut/agents/test_library_figures.py` (every emit path's chip
      contract) plus caption cases; story in `docs/bugs.md`. *(From the
      `todos.md` inbox, 2026-07-19; browser-tested. The separate "no figures
      extractable from the Feynman Lectures" investigation stays open — this
      fix made its failure legible, not solved.)*

- [x] **Phase 3a — AI teacher + Q&A (grounded)** *(v1.1.0)* — `teacher.py` with
      the dual Claude backend (Anthropic API **or** the `claude` CLI subscription)
      **streamed** so narration reveals beat-by-beat. `/api/lecture` (SSE) emits
      ordered lecture **beats**, each bound to graph nodes that **light up in
      sync**; modes: *history* ("how we got here") and *intuition* (bridge mode
      exists in the backend, no UI button yet). `/api/ask` (SSE) answers
      conversational, **session-scoped** questions grounded in the on-screen
      graph, streaming tokens then highlighting the **cited nodes**. Frontend:
      the `Teacher.tsx` panel + a `highlightIds` glow/dim path reusing the
      focus-on-hover machinery. *Grounded in the visible neighborhood only — no
      full-text reading or graph-jumping yet (that's 3b/3c).*
- [x] **Phase 3b — Agentic Q&A: full-text reading** *(v1.5.0)* — the Q&A agent
      now runs a **tool-use loop** (`read_paper` tool, via ar5iv full text or
      abstract+TL;DR summary) before answering. Hard guardrails: 4 full-text reads,
      12 summary reads, 12 agent steps, 90 s wall-clock. Each read emits a live
      **trace event** (`📖 Read <title> · full text`) in the chat before the answer
      streams. `fulltext.py` extracts readable body text from ar5iv HTML (math,
      scripts, and figures stripped; 30-day cache). Requires the Anthropic API;
      falls back gracefully to the Phase 3a grounded answer with the CLI backend.
- [x] **Phase 3c — Agentic reach beyond the graph** — the Q&A agent escapes the
      visible neighborhood, in two steps:
  - [x] **3c.1 — Graph traversal (`expand_node`)** *(v1.7.0)* — the agent fetches
    papers **not yet on the graph** (one hop of references / citations / similar
    from a paper already in context) and auto-merges them as new nodes (distinct
    dashed **"discovered" ring**, anchored near their source so they don't fly in
    from the origin), with a **hop budget** (5) and **visited-set** to kill
    reference cycles; each hop emits a live **trace event** (`🔗 Expanded
    references of <title> · N new`) and discoveries feed back into the grounding
    context for follow-up questions. Q&A answers are now **clickable sections**
    like lecture beats — click to re-light the papers an answer was grounded in,
    click again to clear. *(Shipped 2026-07-03; browser-tested. OpenAlex keyless
    fallback still an open question — see below.)*
  - [x] **3c.2 — Topic search (`search_papers`)** *(v1.8.0)* — traversal alone is
    lineage- and embedding-biased, not recency-biased: a 2026 paper citing a 2017
    seed has had no time to accumulate citations of its own, so questions like
    *"what's the latest transformer architecture in 2026?"* can't be reached by
    hops from an old seed. The agent now has a `search_papers(query, year_from?,
    year_to?)` tool hitting S2's paper-search endpoint directly (**ungrounded** —
    no source node) with a **year filter** so "latest" queries bias recent. Hits
    merge in under a distinct **`search` relation** (its own pink color +
    "Found by search" legend, *not* `similar`) with its **own budget** (3 searches,
    separate from the hop budget) and its own visited-set; results **float,
    anchored near the seed** (no edge — the link is topical, not verified) and feed
    back into the grounding context. Live **trace event** (`🔎 Searched "query"
    (2024–now) · N new`). Also this cut: Q&A answers now emit the same `<<CITED>>`
    sentinel as the grounded path, so a **follow-up answered from context** (no
    re-read) still highlights the papers it drew on. *(Shipped 2026-07-03;
    browser-tested.)*
  - **CLI/MCP path + lecture enrichment** remain unscoped stretch ideas beyond
    3c.2. **OpenAlex** keyless traversal fallback was later
    resolved by the v5.0.0 provider split — not built; a manual `S2_API_KEY` is the
    reliable path for `expand_node` / `search_papers` under rate limits.
- [x] **Phase 3e — "How we got here" time travel** *(v1.14.0)* — the history
      lecture no longer starts mid-stream: before narrating, `history_backfill`
      walks **backward through references** to a field's older roots. It launches
      from the **oldest papers already on the graph** (expanding the seed just
      re-finds its visible refs), each hop adding the most-cited new ancestors and
      carrying the oldest into the next hop, bounded by a hop budget
      (`LECTURE_HISTORY_HOPS`) and a **year floor** (`LECTURE_HISTORY_LOOKBACK`
      years before the seed). Discovered ancestors merge into the live graph
      (dashed rings; far-left in Timeline) and join the node set the lecture
      narrates over; the panel shows the hops live (`⏳ Traced back to <year>`).
      Deterministic, so it runs on both teacher backends, reusing the Phase 3c
      `_s2_neighbors` machinery. Shipped with an **S2 request throttle** (~1 req/s,
      `S2_MIN_INTERVAL`) so the backward burst — and graph build / agent expansion
      — don't 429. *(Browser-tested — reaches genuinely older foundational work; a
      specific origin paper can still be missed since additions rank by citations
      over a narrow frontier — future tweak: prefer `influential` edges.)*
      **Retired in v3.0.0** — lectures no longer expand the graph (see
      "Lectures never expand the graph" under Enhancements); the history
      lecture now narrates the visible ancestors, ending at the seed.

- [x] **Phase 3f — "What's Evolved Since" lecture mode** *(v2.7.0)* — a **third
      lecture button** alongside "How We Got Here" (history) and "This Paper's
      Intuition" (intuition), completing the **past → present → future**
      triptych. It's the exact **mirror of the history backfill**: the shared
      walk was refactored into one `_walk(direction=…)`, and evolution runs it
      *forward* — launching from the **newest visible descendants** (launching
      from the seed itself just re-finds its already-shown citations and
      stalls), hopping **citations** (each hop reaches strictly newer work),
      keeping the most-cited new papers, and marching toward the present with no
      year ceiling (nothing can be cited by the future). The orchestrator runs
      `forward_backfill` before narrating (same enrich-then-lecture path as
      history); discoveries merge as descendants (dashed rings, far-**right** in
      Timeline). `BackfillTrace` gained `direction`/`newest` (a forward hop
      reports the newest year reached), rendered as **"⏩ Traced forward to
      \<year\>"**; a new EVOLUTION mode-intent tells the lecturer to start at the
      seed and move forward to the current frontier. Kept deterministic and
      LLM-free like the history walk — the roadmap's optional `search_papers`
      frontier-grab was deferred. *(From the `todos.md` inbox, 2026-07-07.)*
      **Walk retired in v3.0.0** — lectures no longer expand the graph; the
      mode (button, intent, seed-onward scoping) lives on, narrating the
      descendants the even-by-year citation spread puts on screen (see
      "Lectures never expand the graph" under Enhancements).

- [x] **Lectures never expand the graph — backfill walks removed** *(v3.0.0)* —
      a doctrine change: a lecture narrates the graph **as the user built
      it**; only the researcher (explicit Q&A) may pull new papers onto the
      canvas. The deterministic history/evolution backfill walks (Phase
      3e/3f) were removed end-to-end — `orchestrator/backfill.py` + tests
      deleted, the lecture intent is pure delegation, `BackfillTrace` left
      the event vocabulary, the `graph.backfill` config knobs are gone, and
      the panel's "⏳/⏩ Traced…" chips + the saved-session `hist_trace`
      field were retired (old saves still restore; the field is ignored).
      The **directional modes are also scoped to their side of the seed**
      (`_story_nodes`): "How we got here" receives only the seed + papers
      published in or before its year — the story ends AT the seed — while
      "What's evolved since" receives the seed onward; intuition/bridge see
      everything (undated papers sit out of the clamped modes; an undated
      seed disables the clamp). **Scoping reworked in v4.8.0** — modes are now
      pinned to a graph *relation* (references / landmark citers / latest), not
      a year clamp (see "Lectures tightened" above).
- [x] **Lectures tightened: per-relation scoping, a PDF-reading intuition, and
      full-span guardrails** *(v4.8.0)* — each lecture is now pinned to one graph
      relation instead of a slice of the timeline (`_story_nodes`): "How we got
      here" narrates the seed's **references**, "Summarize the landmark papers
      since" (renamed from "What's evolved since") the **landmark citers**, "The
      current frontier" the **Latest Publications**, and "This paper's intuition"
      the **seed alone** — so the four stories no longer overlap and
      loosely-`similar` work never leaks into a directional lecture. **Intuition
      now reads the PDF:** the ar5iv reader preserves equations as LaTeX
      (`keep_math` lifts the MathML `alttext`, KaTeX-rendered), and the intuition
      lecture pulls the seed's full text to teach it in detailed chapters with
      real math. **Full-span guardrails** stop a lecture clustering on the
      oldest, most-cited papers: the numbered list is sorted oldest-first and
      banded by era (`node_lines_by_era`), a concrete YEAR₁–YEAR₂ span line plus
      the `_SPAN_NUDGE` tell the model to reach both ends, and beat counts
      widened 5–9 → 7–12. The current frontier stays a **thematic** survey
      (grouped into current threads) but oriented forward in time. `frontier_
      window_months` no longer filters nodes (the `latest` relation already is
      the recent frontier) — it only frames the FRONTIER narration now. Closes
      "Lectures should span the whole publication history." *(Patrick's asks,
      browser-tested 2026-07-10.)*
- [x] **Lecturer knobs: configurable frontier window + beat-count bounds**
      *(v4.2.0)* — the lecturer gained an `extras` staging area in its
      `config.llm.agents` entry (the researcher's budget pattern — unknown
      keys fail at import). **`frontier_window_months`** (default 60) widens
      "The current frontier"'s recency window from the hardcoded 12 months
      to **~5 years**: since the v4.0.0 OpenAlex hybrid, the light-green
      Latest Publications nodes span the newest years plus the
      `latest_band_years` per-year bands below them, so a 12-month lecture
      narrated almost none of what the graph actually shows as "latest."
      The FRONTIER mode-intent phrases the same window into the prompt
      (`_window_phrase`) so the narration and the `_story_nodes` filter
      can't drift, and the year-only fallback for OpenAlex's coarse dates
      now errs toward inclusion (the cutoff's year, not a hardcoded
      `today - 1`). **`min_beats` / `max_beats`** (default 5–9) make the
      lecture's bubble count tunable — phrased into the system prompt
      ("exactly N" when both ends pin to the same value); a prompt bound,
      not a hard output cap. *(Patrick's asks, browser-tested 2026-07-09.)*
- [x] **Refocus "This paper's intuition" on the seed itself** *(v3.0.0)* — the
      intuition lecture no longer reads like a second "How we got here": its
      mode-intent now walks the paper's own components (the problem, the core
      idea, how the method actually works, what the results showed, why it
      works), naming surrounding papers only in passing for contrast. It's
      also **grounded in the seed itself, deterministically** (the lecturer
      stays tool-free): the seed's own **ar5iv figures** are fetched before
      the run and listed by caption — the model attaches the most
      illuminating one to the beat it belongs to (a `figure` number resolved
      to a proxied image on the beat; hallucinated numbers just mean no
      figure) and the panel renders it inline under the beat (click to
      enlarge) — and, when a **local library** exists, hybrid retrieval on
      the seed's title supplies passages the lecture may draw on, attributed
      inline. **History and evolution are illustrated too:** their figure
      pool draws from the seed plus the story's landmark papers (the 4
      most-cited arXiv papers on the mode's side of the seed, 3 figures
      each, source-paper attributed on the card); bridge stays figure-free.
      *(From the `todos.md` inbox, 2026-07-07.)*
- [x] **Figures in agent answers** *(v1.20.0)* — the agentic Q&A can now pull a
      paper's own figures into its answer. A **full `read_paper` lists that paper's
      figures** (numbered captions) and a **`show_figure(index, figure)`** tool
      attaches one — resolved through the existing `figures.py` (ar5iv) extraction +
      the same-origin `/api/figure_proxy`, streamed as a `figure` SSE event and
      rendered (image + caption) in the answer bubble with a **click-to-enlarge
      lightbox** (backdrop / ✕ / Esc to close). Budgeted at `AGENT_MAX_FIGURES`
      (3/answer); agentic path only. A `🖼 Showed Figure N of …` trace chip marks it.
- [x] **Embed answer figures inline (not appended)** *(v1.22.0)* — each
      `show_figure` attachment now gets a 1-based **slot**, and the tool result
      instructs the agent to place a **`<<FIG n>>` marker** in its prose exactly
      where the figure belongs. The marker streams through verbatim (no SSE
      protocol change); the answer bubble **splits its text on markers and
      interleaves the figure cards** (a partial marker at the streaming tail is
      held out of the render so it never flashes). Degrades gracefully: an
      unplaced figure falls back to the old end-of-bubble strip, a marker with no
      matching figure vanishes without gluing paragraphs, and pre-v1.22 saved
      sessions render as before (new saves restore inline placement free, since
      markers live in the persisted text). Two fixes from browser testing:
      markers are **stripped from the server-side conversation history** (a model
      that saw `<<FIG 1>>` in its earlier answers skipped placing the fresh one,
      so figures degraded to end-anchoring as the chat went on), and the system
      prompt now hard-forbids the model **drawing figures itself** (ASCII art /
      box characters) — `show_figure` is the only path to visuals. *(Known limit:
      tool-call compliance is still somewhat inconsistent; see the agent-
      reliability item below.)*
- [X] **Agent reliability: stronger model or sub-agent decomposition** — even
      with the hardened prompt, the agent sometimes skips `show_figure` (or
      tools generally) and answers from context. Two levers to explore: point
      `AGENT_MODEL` at a stronger model than the default (`TEACHER_MODEL`,
      Sonnet 4.6) just for the tool loop; or **break the loop into sub-agents**
      (e.g. a researcher that reads/expands and a writer that composes) so each
      keeps a **small, focused context** instead of one long conversation
      carrying every tool result. *(Patrick's observation while testing inline
      figures, 2026-07-04.)*
- [x] **"Powered by Claude"** *(v1.11.0)* — subtle top-bar credit (Anthropic
      sunburst mark + "Powered by Claude", linking to anthropic.com/claude);
      names the model the AI teacher actually runs on, not the build tool.
      **Removed in v5.3.1** (see "UI & rendering polish").

- [x] **Feed already-played lectures into the researcher's context** *(v4.12.0)* —
      the Q&A researcher now **draws on lectures already played this session**
      instead of re-deriving the same ground (cheaper — fewer tool calls/tokens —
      and consistent with what the lecture said). The frontend packs the
      transcript cache's lectures (trimmed to each beat's heading + text, titled
      via the shared `LECTURE_TITLES`) into `streamAsk`'s new `lectures` field;
      the route parses them defensively into typed `PlayedLecture` models
      (`agents/models.py`), threads them through `orchestrator.run` →
      `researcher.answer`, and `_prompt` folds them in under a "build on these,
      don't repeat them" header, **budgeted** by `_LECTURES_MAX_CHARS` (6000) so a
      full set of four can't blow the prompt. A **🎓 scope picker** — the sources'
      `ScopePicker`, generalized to serve both scopes via a `labels` config —
      filters which played lectures are fed (tracked by exclusion, so a
      newly-played lecture is included by default), with a one-line note above the
      ask bar showing how many are in play. *(From the `todos.md` inbox,
      2026-07-11; browser-tested.)*
- [x] **Keep "frontier" out of the "landmark papers since" lecture** *(v5.28.1)* —
      the evolution lecture ("The landmark papers since", narrating the landmark
      citers) sometimes ended on a beat whose **title contained the word
      "frontier"**, which is usually wrong for this mode and reads as a spillover
      from the separate **"The current frontier"** lecture (the `latest` relation)
      where that vocabulary belongs. The node pools were never the leak — landmark
      citers and Latest Publications are disjoint by id, and `_story_nodes` scopes
      each mode by `rels` tag — the **EVOLUTION mode-intent itself** told the
      model to end "at the current state of the art", inviting exactly the
      where-is-the-field-heading close that belongs to the frontier lecture. Now
      it ends "at the newest landmark on your list", with an explicit fence: the
      CURRENT FRONTIER is a separate lecture — no surveying what's active right
      now, no forecasting where the field is heading. *(From the `todos.md`
      inbox, 2026-07-11; browser-tested.)*

### Bring-your-own sources

- [x] **Cancel a PDF upload while it embeds** *(v9.66.0, 2026-12-16)* — a
      book added by mistake meant minutes of embedding before it could be
      removed. Each arriving Library row now has a **✕** (tooltip "Cancel…").
      - **Per upload, by the client's id**: every file (and a pasted URL) is
        sent with an `ingest_id`; `POST /api/sources/ingest/<id>/cancel`
        flips that ingest's own flag (`track_ingest`/`cancel_ingest` in
        `services/sources/ingest.py`), so cancelling one of several arriving
        files leaves the rest. The id is registered while the request is
        handled, before the stream starts, so an early cancel can't miss it.
      - **Leaves nothing behind**: the check runs before every embedding batch
        and once more just before the single write, so a cancelled ingest
        writes no source, passage, vector or kept PDF, and no whole-book
        figure scan (v9.64.0) starts. Reading the PDF itself isn't interrupted.
      - **Honest when too late**: a cancel after the write began lets the
        ingest finish; the stream's `done`, not the cancel call, is what the
        UI trusts, and the row stays saying it was added.
      - **UI polish from review**: the word "Cancel" crowded the row, so it's a
        ✕ at the status text's size; rows that stay (failures, too-late
        cancels) close with the same ✕, so a failure now reads "failed". A
        file still waiting its turn (three upload at once) never goes up.
      - The tour's Library stop no longer says books never leave the machine
        (untrue since v9.64.0's vision figure finder).
      *(The developer, 2026-12-16.)*
- [x] **The dock's menu lists your library over your explorations, 🔭
      marking them** *(v9.65.0, Patrick, 2026-12-16)*: v9.63.0 pinned the
      book on screen over the rail's explorations, beside the viewer only.
      Patrick wanted the two kinds apart, every library source in a section
      of its own on top, explorations below, ＋ New exploration only for
      the latter (a source's space comes with the source), and the menu
      scrollable once it grows; he asked for guidance on clutter. Picked
      with him: section headers carry the marks, the rows stay plain; one
      scroll for both sections, its headers sticky and the ✕ and ＋ New
      fixed outside it; every source listed (not just those with chats), and
      the section offered everywhere, not only beside the viewer: picking a
      source opens it in the viewer with Nova in its own chats (`App`'s
      `openBook`).
      - **Library › Open goes into the source's space.** Since v9.63.0 it
        had left Nova where it was, often an untitled exploration;
        `requestSourceSpaceOpen` now asks for the space too. Citations and
        passage links still leave Nova in the chat they were clicked from.
      - **🔭 for explorations**, to say the menu's explorations are the
        rail's: an emoji to pair with 📚 (a line icon beside it read as
        another set), and a telescope over 🧭/🪐/🗺️ for curiosity and the
        brand. It replaced the folded rail's speech bubble and heads the
        rail's, the explorations window's and the menu's Explorations.
        Laid out as a rail item (glyph column, glyph size) so it lines up
        under ✎; the folded rail's 🔭 sits 7px lower than its neighbours'
        rhythm so it doesn't hop as the rail folds. Evening out the gaps
        instead (moving the heading up, or widening the top group) looked
        cramped or strange, so the offset stayed.

- [x] **Find library figures with a vision model** *(v9.64.0, 2026-12-16)* —
      reframed 2026-12-15 from "Revisit OCR for library embeddings": what was
      wanted was better figure screenshots, not text out of scans. The
      caption-anchored miner (`services/pdf/floats.py`) only finds what it can
      anchor and grows each box from nearby drawings, so in Sutton & Barto it
      swallowed grey example panels and paragraphs of body text, mined "Figure
      2.2 compares…" body text as a figure, and never saw the uncaptioned
      backup diagrams. Now a page is rendered and shown to a new one-shot
      agent, **`figure_finder`** (`agents/orchestrators/figure_finder`), which
      boxes every figure, diagram, chart, table, algorithm and code listing,
      captioned or not; `services/pdf/ink.py` converts its pixel boxes to PDF
      points, drops nested boxes and **shrinks each box to the ink inside it**.
      - **Spike (2026-12-15, $0.60 total):** Haiku 5.5, Sonnet 5.5 and Opus 5.5
        found the same elements on 15 pages of two books, at about $0.001,
        $0.013 and $0.026 a page — Haiku is the default. Snapping a box to
        `cluster_drawings` (the ticket's guessed hybrid) was rejected: it lost
        text labels and grabbed background panels. Shrink-to-ink won.
      - **All tunable, on a new Settings › Library › Figures page**
        (`config.sources.figures`): finder (vision / layout rules), when to
        scan (`lazy` page by page — the default — or the whole book after
        upload, with progress on the Library row), pages scanned around a
        requested one (0–5, default 2), and the figure finder's model.
      - **Layout stays as the fallback**: chosen in Settings, when no model
        can run (the v9.45.0 keyless pattern), or for a page whose scan failed
        (retried next time).
      - **Scanned pages are kept for good** (`page_figures` in the library
        database, first scan wins), and figures are now addressed by page and
        position: `/api/sources/<id>/page/<p>/figure/<k>`. The old manifest
        address still serves layout figures for older links.
      - **Privacy changed:** the Library's "nothing leaves the machine" holds
        for search and embedding, but the vision finder shows the model the
        pages it scans; the Settings blurb and docs say so.
      - **Absorbed** the "Render page region" fallback ticket (uncaptioned
        inline diagrams, filed 2026-07-19): the vision finder boxes them
        directly. The Feynman Vol. 3 investigation stays open, untried.
      *(From the `todos.md` inbox, 2026-11-29; reframed 2026-12-15.)*
- [x] **Nova beside the library's viewer reaches every exploration's
      chats** *(v9.63.0, Patrick, 2026-12-16)*: stage 2c of the library
      plan. Patrick: *"I was wrong by not allowing Nova in the Viewer to
      have access to all the Exploration chats."* From v9.31.0 the viewer
      *was* the source's space on screen (`App` showed it while the active
      exploration was a space), so Nova beside a book could talk only in the
      book's own chats, and the dock dropped its exploration breadcrumb.
      - **The viewer is the shell's own state now**, as Skylab is, standing
        in front of any exploration (`viewInFront`, so the dock follows its
        own chat over a full-screen one).
      - **Opening a source leaves Nova where it is** (Patrick's pick, over
        always starting in the book's space).
      - **The dock's breadcrumb is back beside the viewer, with one more
        row**: the book's own space pinned first, as 📚 and its title
        (`DockExplorationPicker`'s `pinned`), a hairline, then the rail's
        explorations and ＋ New exploration. Moving between them keeps the
        viewer up (`App`'s `dockMove`); the space still never joins the rail.
      - **Anything else that moves the exploration or thread closes the
        viewer**, as it closes Skylab: the rail, or a paper an answer opens.
        A link to a place already behind it closes it explicitly
        (`requestViewerClose`): a question's tag (found at Patrick's browser
        test, *"it doesn't exit the viewer"*), and a figure's or a place's
        paper.
      - **✕ or Esc lands where Nova is** (Patrick's pick): the exploration
        it was moved to, or from the book's own space, back where that was
        entered from (`closeSpace`).
      - A question asked from the viewer into an exploration's chat carries
        the book's tag there, so the chat says which book it was asked
        beside. The viewer's tip and two tour cards teach the new menu.

- [x] **The grounding line's sources list their cited pages and light
      their passages** *(v9.62.0, Patrick, 2026-12-16)*
      - Until now "grounded in … 1 source" folded open to the source's title
        alone, opening at its first page: provenance didn't record which
        pages the answer cited. The backend now reads them off the finished
        prose's `[Sn, p.N]` markers (`prompts.cited_pages`, into the cited
        `FoundSource.pages`).
      - The frontend gives each cited page a row carrying the passages the
        turn's searches found there (`withCitedPassages` over
        `passagesBySource`), lit in red in the viewer as the chip's rows
        are. A cited page none of them sat on is a row of its page alone,
        opening there unlit.
      - A passage two searches both returned is listed (and lit) once.
      - A source cited without a page, and saves from before, list the
        title alone.

- [x] **A source search's passages, listed one by one and lit in red in
      the viewer** *(v9.61.0, Patrick, 2026-12-16)*
      - **The chip lists each passage** under its source's title: the page,
        then the passage's opening words on one line (more in the tooltip).
        Until now "6 passages" folded open to one link, the title with its
        pages, which opened the book at the first of them. The title's line
        keeps its count and drops the pages the rows now give.
      - **A passage opens the viewer with it lit**, in the Reader's red
        (`--reader-ink`), gliding on to it. Its words travel with the open
        (`requestSourceOpen(id, page, passages)`) and `App` lights them as
        quotes (`passagesLit`), which the viewer finds in the PDF through
        `/pdf-find`, as it finds an answer's quotes. Esc lets them go.
      - **An answer's `[Sn, p.N]` lights what it cites too** (Patrick): the
        passages the turn's source searches found on that page of that
        source (`passagesBySource`). A page none of them sat on just opens.
      - **The backend sends the passages** (`FoundSource.hits`, each a
        `FoundPassage` page and text, in page order). Saves from before
        carry none and list the title alone.
      - **Measured before building:** 60 of 60 sampled chunks of each of
        the two library textbooks (Sutton & Barto, Boyd & Vandenberghe)
        were found in their PDFs, every one on its own page, since chunks
        are the PDF's own words.
      - The grounding line's cited sources followed in v9.62.0 (below).

- [x] **No "No sources yet." under sources on their way in** *(v9.57.4,
      Patrick, 2026-12-15)* — an empty library said "No sources yet." right
      under the rows of PDFs it was embedding. It's hidden while anything is
      arriving (`arriving` in `Sources.tsx`): a file reading or embedding, one
      added but not yet in the reloaded list (hiding on `uploading` alone
      flashed it in that gap), or a web page being ingested. Failed files
      don't count, so a library whose uploads all failed still says it's
      empty. `test/library/Sources.test.tsx`.

- [x] **Pin the figures a lesson or answer cites, so they outlive their
      source** *(v9.56.0, shipped 2026-12-15)* — filed 2026-12-14 (Patrick), from the Knowledge Graph's
      Reader cards. A figure link is the figure's *place in a list*:
      `/api/sources/<id>/figure/<n>` (and `/api/pdf_figure/<token>/<n>` for a
      paper's PDF). Removing a book from the Library, or removing and adding
      it again (a new random id: `ingest.py`'s `uuid4`), breaks every saved
      lesson's and answer's figure from it. On 2026-12-14 both library
      sources cited in Patrick's sessions were dead. A source that is never
      removed isn't safe either: its figure manifest is re-mined every 30
      days, and better heuristics can renumber it, which would show the
      **wrong** figure without any error.
      - **The fix: snapshot what's cited.** When a lesson or answer places a
        figure, render it once and store it content-addressed
        (`data/figures/<sha256>.png`, so one figure cited twice is stored
        once), and serve the link from there. One to three images per
        lesson, not a book's worth.
      - **A carve-out from `docs/pdf-mining.md`, which settles that pixels
        are never stored server-side.** Its argument is against *eager*
        caching (every mined figure, used or not, frozen at today's dpi), and
        it still holds; this stores only what was cited, as it was cited.
        Write the carve-out into the doc in the same change.
      - **Costs to settle while building:** a cleanup sweep for figures
        nothing references any more; the Library's Remove warning (in the
        delete-confirmation ticket under UI & rendering polish) saying that
        cited figures stay; pinned figures keep the dpi they were rendered at.
      - **Considered and set aside:** *stable addresses* (a figure by page
        and caption label, not position), which can't bring back a deleted
        source and fail on uncaptioned figures; and *content-hashed source
        ids*, which only help a byte-identical re-add and could make a
        renumbered figure *look* fine.
      - **Old links can't be pinned after the fact.** v9.47.0's `FigCard`
        fallback (a caption, and a line saying the source is gone) stays
        for those.
      - **As shipped (v9.56.0):** `storage/figures.py` keeps the PNG of
        every library or paper-PDF figure a lesson (`show_image`) or answer
        (`show_figure`, `show_source_figure`) places, in
        `data/figures/<sha256>.png`, served from `/api/figures/<sha256>`
        (cacheable forever). ar5iv and web images keep their links; a
        figure that can't be pinned keeps its live one. The sweep
        (`sweep_unreferenced`) runs once per server start on a background
        thread, keeping anything a saved exploration or a cached lesson
        links and anything younger than a day. The carve-out is
        `docs/pdf-mining.md`'s "Pinned figures". The Library's Remove
        button now says cited figures "stay cached" (Patrick's wording);
        the delete-confirmation ticket carries the same line.

- [x] **Mention a chat in another space, both ways** *(v9.32.0;
      Patrick, 2026-12-07)*: stage 2b of the "Read any PDF or web page,
      not only arXiv" plan. Until now `@thread[…]` reached only the open
      exploration's own chats, so a library source's space (v9.31.0) was
      an island: its chats couldn't be mentioned from an exploration, nor
      an exploration's from a book.

      **The picker reaches every space** (Patrick: "grouped, filtered").
      This space's chats come first, under "Chats on this source" in a
      library space or "Discussions in this exploration" elsewhere. Then
      each other space's chats, under its name, a source's marked 📚,
      only chats talked in, the most recently used spaces first, capped at
      12. What's typed after `@` filters by chat or space name. The list
      comes from a new `GET /api/sessions/chats` (`storage.sessions.all_chats`)
      and is fetched afresh each time `@` opens, so a chat saved moments
      ago elsewhere shows up.

      **A chat from elsewhere names its space**: `@thread[Deep RL ›
      Policies]`, so it can't be confused with a same-named chat here.
      On send, `teacher/history.ts`'s `mentionContext` resolves it
      (`mentions/spaceChats.ts`): its turns from the store when that
      exploration is loaded this sitting, else from its last save
      (`GET /api/sessions/<id>/chats/<chat>`), clipped and lent to Nova as
      a mentioned thread, as same-space mentions already were. A known
      edge, accepted: a chat here titled `X › Y` could collide with
      space `X`'s chat `Y`.

      **The chip goes there** (Patrick: "go there"). Clicking a borrowed
      chat's chip on a sent question opens an exploration's chat full
      screen, or a library chat in its source's viewer with the chat
      docked (`CHAT_OPEN_EVENT`, handled in `App.tsx`).

- [x] **The library's viewer, and a space per source** *(v9.31.0;
      Patrick, 2026-12-04/06)*: stage 2 of the OnePager's "Read any PDF or
      web page, not only arXiv" plan. Until now the Library modal listed
      sources with no way to read one, and a `[Sn, p.N]` citation opened
      the raw PDF in a new tab (v8.51.0, on purpose: *"teaching it to open
      a library book is its own piece of work"*).

      **Open opens a viewer.** A PDF source opens full-window in the
      shell's body, as Skylab does, with Nova docked beside it: `PdfView`,
      zoom, the contents, a highlight's Explain, Simplify and Chat, read
      through the Reader's routes as `source:<id>`. A source linked to a
      paper (v9.27.0's attachments) opens here too, not in the paper's
      Reader. Left out, because they key on a paper: citation cards, the
      Knowledge Graph, criticism notes and Give Lecture On Paper. The
      bottom bar gained a page box beside the zoom, `12 / 340`: it follows
      the page in view, and a typed page jumps there at once, no scroll.

      **Each source has its own space** (Patrick: *"each library source
      has its own unique exploration space (which is not shown in the
      exploration rail)"*). The library is global, so a book's chats
      shouldn't land in whichever exploration happens to be open. A space
      is an `ExplorationRecord` marked `library: {sourceId}`, saved with a
      `source_id` column that keeps it off the rail's list
      (`storage/sessions.py`, `GET /api/sessions/library/<id>`). Opening
      the viewer makes the space the active exploration, so Nova's dock,
      its chat picker, ＋, `@` mentions and autosave all work unchanged;
      closing returns to the exploration you came from. Removing a source
      deletes its space, after settling any pending save so a late one
      can't bring it back. Inside a space the dock always shows its own
      chat (`chatOnScreen`), which fixed switching chats there, and
      questions carry no tags: there is only ever one place to have asked
      them (Patrick: *"what purpose do tags serve in library chats?
      Nothing lol"*).

      **A citation opens the viewer at its page** (Patrick, 2026-12-05):
      clicking `[Sn, p.N]` opens the source's space at that page, straight
      there while the PDF opens and with a smooth scroll if it's already
      open. A modifier-click still opens the raw PDF.

      **A chat's ⋮ in every dock.** A space has no rail to rename a chat
      from, so the dock's line gained the rail's row menu after the chat's
      name: ✎ Rename in place, ↻ Re-summarize (`workspace`'s
      `resummarizeChat`, now shared with the rail) and 🗑 Delete, which
      replaces the lone 🗑 and its own "Delete this chat?" confirmation
      (Patrick: *"just like in the exploration rail"*).

- [x] **An attached PDF isn't a library source; the PDF folders sorted**
      *(v9.30.0; Patrick, 2026-12-05)*: stage 1b of the OnePager's "Read
      any PDF or web page, not only arXiv" plan, added when the plan was
      redrawn mid-stage-2. Patrick: *"uploading a pdf to fill in a missing
      paper shouldn't necessarily be automatically embedded into the
      sources. We cache pdfs from s2/open alex - no?"* Right: the PDFs the
      Reader downloads aren't embedded, Nova reads them through the PDF
      routes, and an attachment needs no more than they do.

      **Kept for good, outside the download cache.** `services/pdf/attached.py`
      keeps the upload as `<id>.pdf` with a JSON note per paper, named by a
      hash of its ref (a DOI's slashes can't be a filename). Not in the
      download cache, which is pruned least-recently-used: fine for a file
      that can be fetched again, not for an upload. `paper_pdf_url` hands it
      out first as `attached:<id>`, which `fetch_pdf` serves from disk, so
      every PDF route follows as before. A new upload gets a new id, so
      every cache keyed by a PDF's URL keys it afresh. Attaching now needs
      only the `pdf` extra, not torch.

      **Add to library is a choice, from 📎.** On a paper with your PDF, 📎
      opens a line, "Reading your PDF, “*file*”", with **Add to library**
      (embedded with live progress; a plain source titled with the paper's
      title, named after the upload, not linked to the paper), **Replace**,
      **Remove** (back to the paper's own PDF; a library copy stays) and
      Close. New routes: `/api/attachments` (GET, POST, DELETE) and
      `/api/attachments/library` (SSE). Gone: `/api/sources/attached` and
      the library upload's `paper_ref` fields.

      **v9.27.0's attachments still read.** They are library sources linked
      to the paper: `paper_pdf_url` falls back to them, they show as in the
      library already, Remove only unlinks them (`detach_paper`), and a new
      attachment unlinks the old one so removing it later doesn't bring the
      old copy back.

      **The PDF folders, named for what they hold** (Patrick asked what told
      `attached_pdfs`, `pdf_cache` and `source_pdfs` apart). Now
      `data/pdf/downloads` (from arXiv and the providers, pruned),
      `data/pdf/library` (library sources' originals, kept until removed)
      and `data/pdf/attached` (your copies of papers, kept until removed),
      all from one helper, `storage/pdfs.py`, which moves each old folder
      into place on first use. The storage README holds the table.

- [x] **Attach your own PDF to a paper, for its Reader** *(v9.27.0;
      Patrick, 2026-12-04)* — stage 1 of the OnePager's "Read any PDF or web
      page, not only arXiv" plan. A paywalled paper had nothing to read: the
      Reader said "Not on arXiv… nothing to read here yet" while the PDF sat
      on Patrick's disk. Now **Upload PDF** sits in every "nothing to read"
      state (beside Open Abstract ↗ on one row), and **📎** in the PDF view's
      controls replaces the PDF shown, a better scan or the publisher's copy.
      The empty state is now titled **Paper Unavailable**, and its message
      points at the abstract page for the PDF when that link is there.

      **It's a library source, attached.** The upload goes through the
      library's own ingest with `paper_ref` / `paper_title`, stored on the
      `sources` row (added to an older library by `ALTER TABLE`). One upload
      gives the Reader its PDF *and* Nova the text, citable as `[Sn, p.N]`;
      the Library lists it "for “*title*”", and removing it detaches it. A
      paper holds one: attaching another unlinks the older, which stays in
      the library.

      **One change on the server, every route follows.** `paper_pdf_url`
      asks for an attachment first and hands it out as `source:<id>`, which
      `fetch_pdf` serves from the library's copy. The file, its contents,
      passages, labels, the notes' placement and Nova's reading all resolve
      through it, and every cache keyed by a PDF's URL keys an attachment by
      its source id. The Reader asks `/api/sources/attached` before opening
      the PDF view (so it never opens the paper's own PDF and then reopens
      yours) and puts the id in the PDF's URL, so a replaced PDF isn't
      served from the browser's day-long cache.

      **The wrong file is caught by title, not size** (Patrick asked whether
      a memory limit should stop a book going in as a paper). Measured on
      the PDF cache: papers run a median of 20 pages and 86 at p90, but one
      real arXiv proof runs 698, and a figure-heavy six-page paper can
      outweigh a textbook, so no size or page limit separates them. Instead
      the browser reads the chosen file's first three pages with pdf.js and
      looks for the paper's title, squashed to letters and digits so line
      breaks, hyphenation and ligatures don't hide it. Not found: *"This
      doesn't look like the paper: its title isn't near the start. It begins
      '…' (412 pages)"*, with **Attach anyway** or **Cancel**. A warning,
      never a block. The quoted opening drops the glyphs a text layer
      spells as junk (a logo came through as "⎵ ⎵").

- [x] **A web-page source's citation opens the page** *(v9.8.2; Patrick,
      2026-11-01)* — a citation of a source added by URL ("(Diffusion Models,
      Explained Simply | Towards Data Science)") was grey text you couldn't
      click. Citations linked only to a stored PDF, and a web page has none,
      though the library had its address all along (`origin`). Now
      `prompts.source_refs` looks the source up (`_source_url`) and, for a URL
      source, adds its `url`. Only an http(s) address is kept, because it
      becomes the link's `href`. `AnswerMarkdown` opens it in a new tab.
      Answers saved before this stay unlinked: each turn kept its refs as they
      were when written. The first build broke every such answer with
      `extra_forbidden`: the streamed `events.SourceRef` forbids unknown
      fields and hadn't been told about `url`. A test now wraps every ref
      `source_refs` builds in that event, the way the orchestrators do.

- [x] **Library citations open their source at the page** *(v8.51.0)* —
      a `[Sn, p.N]` citation in any chat answer (General, the Citation Graph,
      Knowledge Graph and Reader assistants, and lectures) now opens the
      source's stored PDF at that page in a new tab, the same
      `/api/sources/<id>/pdf#page=N` route a lesson image's credit has used
      since v8.24.0. It closes two Backlog items at once, kept verbatim
      below: the older Part 2 of the v6.6.0 citation ticket, and the
      `todos.md` one that rediscovered it.

      **The one fact the frontend lacked.** The `SourceRefs` map carried only
      `{source_id, title}`, which can't tell a book from a web page. Each ref
      now carries `pdf`, set server-side in `prompts.source_refs` from
      `sources_store.pdf_path(id).exists()`, the same check the `/pdf` route
      makes, so a link is only drawn where the route will serve a file. Every
      chat streams its refs through that one function (the researcher behind
      all four chats, and the lecturer), so there was nothing per-chat to do.

      **Decisions worth keeping.** (1) **A new tab, not the Reader** (Patrick,
      2026-10-25): the Reader's PDF view (v8.40.0) removed the "no page
      viewer" blocker, but it is built around papers, and teaching it to open
      a library book is its own piece of work; the browser's viewer at
      `#page=N` was already proven by the lesson images. (2) **A source with
      no PDF stays quiet grey text**, not link blue. The older ticket asked
      for blue on URL sources too, but blue that does nothing on click reads
      as broken, the thing the `.source-ref` comment existed to avoid; the
      linked form takes `.cite-ref`'s accent and hover instead. A URL
      source's citation could open the web page itself, a possible follow-up.
      (3) **Old saves stay plain**: a ref saved before the flag has no `pdf`,
      and the frontend links only on `pdf: true`.

      *The two Backlog items it closes:*

      - [x] **Click a library citation to open the source at that page** — Part 2 of
            the citation ticket whose Part 1 shipped in **v6.6.0** (see
            [docs/history.md](docs/history.md)). Citations now *resolve*: the model
            writes `[S1, p.243]`, the server hands the frontend a real source id, and
            the reader sees *"(Reinforcement Learning: An Introduction, p.460)"*. What's
            missing is the click — it renders as quiet grey text, not a control.
            **The blocker is that there is no page viewer, which the original ticket
            wrongly assumed existed:** the only source-image route is
            `/api/sources/<id>/figure/<n>`, which serves one *mined manifest entry*,
            and nothing in the frontend displays an arbitrary page. Two halves:
            **(a) backend, small** — `pdf/floats.py`'s `render_float` already
            rasterizes a clipped page region via PyMuPDF, so a whole-page render is
            the same call without the clip; add `/api/sources/<id>/page/<n>`.
            **(b) frontend, a new surface** — decide how a page is shown (a lightbox
            like `FigCard`'s? a docked reader?), which is the real design work here.
            Then make `.source-ref` a button. Note the page-render path has no
            caption-anchoring dependency, so unlike figure mining it works on any
            PDF-backed source — but URL sources have no stored PDF and must degrade
            to nothing clickable — but should still get the link-blue treatment, so
            a library citation reads like a paper citation either way. **Supersedes**
            the frontend prose-highlight bandaid, built and then removed 2026-07-24 —
            that highlight could never be clickable without the structured reference
            v6.6.0 added. (Also absorbed, 2026-10-02, the UI theme's highlight-only
            "Highlight inline library-source references like paper links" ticket of
            2026-07-19, which predated both.)
            *(From #2 of the 2026-07-24 front-end quick-wins pass.)*

      - [x] **Make library source references clickable in every chat** — in a chat
            answer a `[Sn, p.N]` citation renders as plain text, "(title, p.N)"
            (`teacher/transcript/AnswerMarkdown.tsx`, a `.source-ref` span), with
            nothing to click; Patrick believes the Knowledge Graph's lesson images
            already link to their library source. Make the chat references open
            the source at that page too, in all three chats, and check the lesson
            images to reuse whatever they do. *(From the `todos.md` inbox,
            2026-10-22.)*

- [x] **Structured library citations — the model cites an index, the reader
      sees a title** *(v6.6.0)* — Part 1 of the "make inline library-source
      citations first-class" ticket (Part 2, clickable-to-page, stayed in the
      Backlog — see below). Before this, a claim drawn from an uploaded book
      was attributed in plain prose (`"(Deep Learning, p.243)"`) that rendered
      as dead text and **could not be resolved back to the source**: the prose
      carried only a title the model had freely reworded — abbreviated,
      prettified, or the raw upload slug. The concrete case that settles it:
      a source stored as `the_feynman_lectures_vol_III_quantum_mechanics` gets
      written mid-sentence as "The Feynman Lectures on Physics, Vol. III",
      which no exact-match lookup will ever find.

      The fix mirrors the protocol papers have used all along: **the model is
      shown a numbered list and writes an index, never an id.**
      `prompts.source_lines` numbers the library (`[S1] "Title"`),
      `format_passages` tags each retrieved passage with the marker to copy
      verbatim (`[S1, p.243]`, or `[S1]` for a page-less web source), and
      `source_refs` resolves those markers back to real ids server-side. An
      index is the only token a model reproduces exactly; a title is not.
      The reader never sees the wire format — the frontend renders `[S1,
      p.243]` as *"(Reinforcement Learning: An Introduction, p.460)"*.

      Three decisions worth keeping. **(1) The map streams *before* the
      prose**, unlike `Cited`: it is keyed by index alone and carries no page
      (the page is already in the marker), so it is complete as soon as
      retrieval settles — otherwise every marker would render raw until the
      answer finished, then pop. **(2) Papers and sources resolve on opposite
      sides of the wire** — the frontend already holds the numbered paper list
      so it resolves `[n]` itself, but only the backend knows which of the
      user's sources a given turn retrieved, so `[Sn]` arrives pre-resolved as
      a `SourceRefs` event. **(3) The source tools moved onto indices too** —
      `show_source_figure(source=1, page=243)` and `search_sources(query,
      source=1)` — because the model no longer sees ids at all, which is the
      whole point; an out-of-range `[Sn]` comes back as tool text, never a
      raise.

      Also killed the **fake citation example** that had leaked into every
      system prompt: `"(Deep Learning, p.243)"` named a source no library
      contains, and appeared in four places at once — `librarian/config.py`
      (as `[Title, p.N]`, brackets), `skills/citation-discipline.md` (as
      `(Title, p.243)`, parens — the two prompts disagreed on the format),
      `agents/README.md`, and the tour's "Chat with your books" step. One
      format now, no invented source.

      Scope grew once mid-branch, correctly: the **lecturer** also loads
      `citation-discipline`, so changing the skill alone would have had
      intuition-mode beats emitting markers nothing rendered. It came along —
      beats already render through the same `AnswerMarkdown`, so it was
      wiring a per-lecture source map (`lectureSources`, one per lecture
      rather than per beat) through the store. Saved sessions predating the
      change restore fine; their markers, if any, degrade to raw text, the
      same way an unresolvable `[n]` always has.

- [x] **Figures from uploaded PDFs in answers** *(v5.28.0)* — the library
      analogue of `show_figure`, shipped for BOTH answering agents. Uploaded
      PDFs now **keep their original file** beside the indexed text
      (`data/source_pdfs/<id>.pdf`, removed with the source; older uploads and
      URL sources degrade to "no figures"), and the caption-anchored extractor
      built for open-access papers mines them into a per-source **figure
      manifest** (`services/sources/figures.py`, month-cached, no pixels
      stored; images render on demand at `/api/sources/<id>/figure/<n>`). The
      **researcher** and — added mid-branch on Patrick's call — the
      **librarian** both carry a `show_source_figure(source_id, page, figure)`
      tool over one shared core (`agents/library_figures.py`):
      page-addressed to match how passages are cited (`[Title, p.N]`), with
      the prompt carrying an id → title map of the retrieved sources. Giving
      the tool-less librarian a tool forced two structural borrowings from the
      researcher: the `streams.drive` event bridge (so `Figure`/`FigureTrace`
      events flow live between text deltas) and a structured `Reply` output —
      plain-text streaming leaked tool-turn narration into the answer, caught
      by a scripted test (`streams.partial_text` is now the shared prose
      streamer). Browser-testing surfaced two notable extraction bugs (both in
      `docs/bugs.md`): the **backup-diagrams incident** (a miss message
      listing pages without captions invited attaching an unrelated figure and
      hallucinating its content — fixed by caption-carrying candidate lists,
      nearest-page-first, plus caption echo on every attach) and the
      **Sarsa(λ) incident** (a captioned textbook figure unminable for three
      stacked reasons: paper-sized caps, a dust filter that ate
      diagram-piece swarms, and contact-only chaining that couldn't walk
      sparse diagonal pieces — fixed by per-corpus `config.pdf`
      `research_papers`/`library_documents` caps, thresholding the region
      instead of the inputs, and axis-aware `_chain_near`; verified on the
      real 548-page book: 119 floats in ~6s, Figure 12.9 mined and rendered).
      Figure cards/chips/lightbox now display the float's own designation
      parsed off its caption (`agents/captions.py` → the events' `label`
      field; "Figure 12.4 · source — caption"), falling back to slot order
      when a caption has none. The mining geometry is documented in depth in
      `services/pdf/README.md` § "The geometry, precisely".

- [x] **Phase 3d — Bring your own sources** — pull the user's own material into
      the teacher's reach so Q&A can draw on it alongside the papers it fetches —
      "how does this paper relate to chapter 3 of my textbook?" Books are far too
      big to stuff into context, so this is **local RAG**: chunk → embed → search.
  - [x] **3d.1 — Ingest + local semantic library** *(v1.9.0)* — uploaded **PDFs**
    (per-page text via `pymupdf`, so retrieval cites an exact page) and **web
    pages** (paste a URL; readable text via the shared `fulltext.html_to_text`)
    are split into overlapping page-aware chunks, embedded **locally** (revived
    `embeddings.py`, all-MiniLM-L6-v2, 384-dim — no API/key, so copyrighted books
    never leave the machine) and stored in a dedicated **sqlite-vec** index
    (`sources.py`, `data/sources.db`, cosine KNN). A **global persistent library**
    (survives across graphs) with CLI ingest/search/list/forget (`run.py`).
    Degrades gracefully via `available()` if the model / sqlite-vec can't load.
    *(Shipped 2026-07-03; verified on real books via CLI.)*
  - [x] **3d.2 — Agent tools + UI** *(v1.10.0)* — the agentic loop gets a
    `search_sources(query, source_id?)` tool (own budget
    `AGENT_MAX_SOURCE_SEARCHES=5`, `📚 Searched your sources` trace line), offered
    **only when a library exists** (an empty library never loads the embedding
    model). The agent sees the library listed in its context (so it can scope to
    one source) and **cites passages inline by page** — "(Deep Learning, p.243)".
    A **📚 Sources drawer** (top bar) uploads PDFs / pastes URLs and manages the
    library (`GET/POST /api/sources`, `DELETE /api/sources/<id>`; 256 MB uploads).
    Sources aren't graph nodes, so they cite rather than highlight the graph.
    *(Shipped 2026-07-03; browser-tested — the teacher pulls from uploaded books
    in Q&A with page citations.)*
  - **3d.3 — polish** *(scoped)* — remaining source-library polish:
    - [x] **per-source scoping in the UI** *(v1.13.0)* — the offline library chat
      gets an "All sources / one source" picker (shown at 2+ sources) that scopes
      retrieval; `source_id` flows question → `/api/ask_sources` →
      `answer_from_sources` → `sources.search`.
    - [x] **optional stronger embed model** *(v1.13.0)* — swap in `bge-small`
      (also 384-dim, so `ARXIV_EMBED_DIM` is unchanged) via `ARXIV_EMBED_MODEL`,
      with a query-only instruction prefix (`ARXIV_EMBED_QUERY_PREFIX`, empty by
      default) for asymmetric retrieval; re-ingest sources to apply.
    - [x] hybrid **FTS5 + vector (RRF)** for exact-term / proper-noun lookups
      *(v1.21.0)* — `sources.search` now fuses a **semantic** ranking (sqlite-vec
      cosine KNN) and a **lexical** one (FTS5 BM25) via **Reciprocal Rank Fusion**,
      so an exact term / proper noun / hyperparameter the embedder blurs together
      (e.g. "β2", a dataset or author name) still surfaces. An external-content
      `chunks_fts` index is kept in sync by insert/delete **triggers** (so
      ingest/delete needed no changes; cascade-deletes purge it too) and
      **back-fills existing libraries** on first connect — no re-ingest. Degrades
      cleanly: no FTS5 → pure vector (prior behavior), no embed model →
      lexical-only, neither → empty. Config `ARXIV_SOURCE_HYBRID` (default on) /
      `ARXIV_SOURCE_RRF_K` (60). Verified: on an exact-term query hybrid lifts the
      right passage from a razor-thin vector-only lead to a decisive win.
    - figure/image handling — **OCR for scanned PDFs** — still open; moved to
      the Backlog in [OnePager.md](../OnePager.md).
- [x] **Offline chat mode** *(v1.12.0)* — a graph-free RAG chat straight over the
      local library. `teacher.answer_from_sources` retrieves the top passages
      (`SOURCES_CHAT_K`) and answers grounded only in them, citing inline by page —
      retrieve-then-answer (no tool loop), so it runs on both teacher backends.
      New route `POST /api/ask_sources` (SSE, own session store) + a `LibraryChat`
      modal reachable from a top-bar "💬 Ask library" button and an empty-state CTA
      (both shown only when a library exists).
- [x] **Parallel multi-file source upload + multi-select scope** *(v1.19.0)* —
      the Sources drawer now takes **many PDFs at once** (a `multiple` picker
      **and** drag-and-drop) and ingests them **in parallel** (a 3-wide pool over
      the threaded server), with **per-file progress** rows (`embedding… → ✓ added`
      / `✕ failed` with the message). Alongside it, the assistant's source-scope
      control went from a single-select dropdown to a **checkbox popover** — a
      checked box = that source is on (defaults to all), so scoping is now a true
      **subset**, not one-at-a-time. Backend: `sources.search` `source_id` →
      `source_ids` (an `IN (…)` filter), threaded through `answer_from_sources` /
      `answer_agentic` / the `search_sources` tool and both ask routes.
      *(From the `todos.md` inbox, 2026-07-03.)*
- [x] **Unified assistant panel** *(v1.18.0 — supersedes the old "toggle to
      library-agent view" idea)* — collapsed the two overlapping chat surfaces
      (the docked `Teacher` panel and the `LibraryChat` modal) into **one
      header-toggled docked panel** whose capability levels up with context:
      **no graph, has library** → a graph-free chat over the uploaded library
      (`streamAskSources` → the backend-agnostic `answer_from_sources` path);
      **graph open** → the lecture + agentic Q&A (`read_paper` / `expand_node` /
      `search_papers` **and** `search_sources`). A **🎓 Assistant** header toggle
      opens/collapses it (active-state styled); it auto-opens on graph load. Docked
      (not a scrim-drawer) so answers still light up graph nodes; **collapsed =
      hidden but mounted**, so toggling preserves the in-progress conversation. The
      v1.17.0 source-scope selector works in both modes. `LibraryChat.tsx` +
      `library-chat.css` deleted; **backend untouched** (both endpoints already
      existed — the panel just routes by graph presence).
      *(From the `todos.md` inbox, 2026-07-03; shaped + shipped 2026-07-03.)*
- [x] **Source selection for the AI Teacher** *(v1.17.0)* — the Teacher panel
      gained the same source-scope control the library assistant has: an **All
      sources / one source** dropdown (shown when the library has >1 source) that
      **pins the agent's `search_sources` to the chosen source** — only that source
      appears in the agent's "Your library" context and every source search is
      forced to it (a scope matching nothing disables source search rather than
      silently widening). Threaded `source_id` through `/api/ask` →
      `answer_agentic`; the graph-only paths (lecture, non-agentic Q&A) ignore it.
      *(From the `todos.md` inbox, 2026-07-03.)*
      **Next:** fold this into a **single unified assistant panel** (see the
      library-view toggle item) — one header-toggled drawer that defaults to the
      library with no graph open and levels up to graph + S2 tools once one is.
- [x] **Deselect-all in the assistant source scope** *(v1.20.1)* — the source-scope
      popover only had **Select all**; added a **Deselect all** (shown whenever any
      source is checked) so you can clear and then pick a few, rather than unchecking
      many by hand.
- [x] **Empty source scope means "search nothing"** *(v1.20.2)* — corrects
      v1.20.1: an empty checkbox set used to fall back to "search the whole
      library" (both extremes behaved the same). Now the three states are
      distinct — all checked = whole library, a subset = just those, **none
      checked = search no sources**. Threaded a `None` (no scope → all) vs `[]`
      (explicit empty → nothing) distinction through `sources.search`, both ask
      routes, `answer_agentic`, and the `search_sources` tool.
- [x] **A lone source hid its own filter — so the agent couldn't be told to
      leave it alone** *(v7.2.0)* — completes the pair above, three years
      later. v1.20.2 made "none checked" mean *search nothing*; this makes it
      reachable. `Teacher.tsx` gated the source picker at
      `libraryItems.length > 1`, on the reading that a lone source leaves no
      choice to make — but "use it / don't" is a choice, and it's exactly the
      one a reader with a single uploaded book wants: without the picker there
      was no way to ask a question *without* their textbook in play.

      **The fix was one token** (`> 1` → `> 0`). Everything behind it already
      worked end to end: unticking sets `scopeArg = []`, the route preserves
      the empty list against `None`, `answer()` filters the library to nothing,
      `search_sources` is never registered, and the coverage guard stops
      counting a library the reader just excluded. The lecture picker beside it
      had always rendered at `> 0`, so the two had quietly disagreed since the
      Phase 6 split.

      **`ScopePicker` had never been rendered at one item**, though, and needed
      to read sensibly at that size: a single item now drops the All/None bulk
      actions (they sat directly above one checkbox doing the identical thing)
      and labels itself "1 source" rather than claiming "All sources" — which
      matters more than it sounds, because in the ask bar the trigger is its
      icon alone and that label survives only in the tooltip. The tour step
      taught the old rule ("shown once you have two or more sources") and moved
      in the same change.

      Two tests filled gaps the ticket exposed rather than gaps it created:
      `[]` and `None` are opposite instructions that both look falsy, and
      nothing pinned the empty list surviving the wire, nor the far end where
      an empty scope must *remove* the tool rather than merely return nothing.
      *(From the `todos.md` inbox, 2026-08-15; shipped 2026-08-15.)*
- [x] **Windows PDF upload fix** *(v1.10.1)* — source ingest used a
      `NamedTemporaryFile` whose exclusive lock on Windows made the reopen fail
      with `[Errno 13] Permission denied`; switched to `mkstemp` + manual cleanup.
- [x] **GPU embedding on Windows without shared memory** *(v5.8.0)* — the local
      embedder ran on CPU; on a Windows box with a discrete GPU (dedicated VRAM,
      no shared/unified memory) CUDA should make ingest much faster. It did:
      **~19×**, 80 → 1497 chunks/s on an RTX 3070 Ti (2000×900-char chunks,
      25.1s → 1.34s); a real 40-page PDF ingests in 0.33s.

      The ticket assumed the fix was device-detection code. It wasn't — that was
      the **wheel**. sentence-transformers *already* auto-selects CUDA; PyPI's
      Windows torch is simply a CPU-only build, so there was no CUDA runtime to
      find. `pyproject.toml` now declares torch directly (uv sources only apply
      to direct deps) and routes it to PyTorch's `cu130` index behind a
      `sys_platform == 'win32'` marker, keeping the 1.8GB wheel off macOS/Linux,
      where this repo is also worked on. `explicit = true` stops that index
      shadowing anything but torch. Detection code alone would have shipped a
      no-op that *looked* like a feature.

      What the code adds is control and visibility, not detection:
      `config.sources.embedding.device` (default `auto`) resolves to `None` and
      lets sentence-transformers choose — it already handles cuda/mps/xpu and
      stays right as torch grows backends, so a hand-rolled
      `torch.cuda.is_available()` ladder would be strictly worse. An explicit
      device overrides; one that won't load falls back to CPU with a logged
      warning (slow beats unavailable), verified against the real library with a
      bogus `cuda:7`. The load logs the device it landed on. Also folded in the
      sentence-transformers 5.x `get_sentence_embedding_dimension` →
      `get_embedding_dimension` rename (the old name emitted a `FutureWarning`
      and will eventually go), raising the nominal `>=3.0` floor to the `>=5.6`
      we actually lock. *(Shipped 2026-07-16; browser-tested on a real PDF
      upload. From the `todos.md` inbox, 2026-07-07.)*

- [x] **Chunking strategies for library embeddings** *(v9.34.0)* — library
      sources were cut into fixed-size, overlapping character windows per page
      (`extract.py`'s `chunk_text`), blind to sentences, paragraphs and
      sections: the end of an exercise glued to the start of the next section,
      a pseudocode box split across two passages. Started as a research
      ticket; Patrick redirected it (2026-12-09) — *"I was just thinking we can
      give the user the option to play around with different chunking
      strategies in settings"*, since the best one probably changes document
      to document — so it shipped as a feature, and the measuring went back to
      the Backlog.

      **Four strategies, one algorithm** (`services/sources/chunking.py`):
      *Fixed size*, *Sentences*, *Paragraphs* and *Sections*. Each breaks the
      text into pieces at its grain and packs them greedily up to the size; a
      piece too big alone is broken one grain finer (block → sentences → words
      → a hard cut), so nothing overflows and nothing is lost, and overlap
      carries whole trailing pieces, never part of one. *Sections* also never
      lets a passage cross a heading from the PDF's outline, so passages may
      span pages (citing the one they start on). A PDF without an outline, and
      every web page, falls back to *Paragraphs*.

      **Headings come from the outline, matched fuzzily** (`extract.py`'s
      `_heading_blocks`). Two traps on Patrick's real books: a running header
      repeating the section title on every page, and outline points that are
      bottom-up in some PDFs, top-down in others — and some outlines point a
      page early. Best letters-and-digits match, ties broken by nearness to the
      point read either way up, then the next page: 186/191 headings found in
      one textbook, 194/194 in the other.

      **Characters or tokens.** Tokens are the embedder's own word-pieces
      (`embeddings.count_tokens`), and exist because characters only
      approximate the model's input limit: measured on those two books,
      900-character passages overflowed MiniLM's 254 tokens **11–13% of the
      time** — their tails embedded into nothing — against 0% in tokens. The
      UI caps a token size at the model's real budget (`max_tokens`, reported
      by `GET /api/sources`) and lowers the size when the unit switches; the
      backend clamps too, for a hand-edited config. A size is a whole number
      above 0 (Patrick, at review). The default stayed `fixed` / 900
      characters, so an upgrade doesn't recut the next upload unasked.

      **A library default plus per-source re-chunking** (Patrick's pick):
      Settings › Library › Chunking sets the default for new uploads (the key
      `chunking.chars` became `size`; an old file's `chars` still loads, and
      the settings GET upgrades the block). Each Library row names how its
      source was cut ("Sections · 200 tokens" — the *applied* spec, so a
      fallback reads true) and *Re-chunk* opens a form under it.
      Re-chunking **replaces in place** (Patrick's pick over keeping several
      chunkings side by side): text re-extracted from the stored PDF or by
      fetching the URL again, chunked and embedded first, then one transaction
      swaps the passages, so the source keeps its id and its citations.

      Review also turned up a number-field bug older than the ticket: Settings
      clamped what a field *showed* on every keystroke, so emptying `254` to
      retype it snapped back to `2`. `ui/NumberInput` now shows what's typed
      while focused and reports the clamped value, for every Settings knob and
      the re-chunk form. *(From the `todos.md` inbox, 2026-11-29; shipped
      2026-12-09, browser-tested by Patrick. The retrieval-quality half
      continues as "Measure the chunking strategies against retrieval quality"
      in the OnePager.)*

- [x] **Read the vector size from the model, not a setting** *(v9.37.0)* —
      `sources.embedding.dim` (Settings › Library › Embedding › Vector size)
      existed only because `store.connect()` made `chunks_vec` as `float[dim]`
      before the model had loaded (lazily — it's the 1 GB torch import), so the
      width had to come from config; the model's real size was compared at load
      and a mismatch merely logged. The setting couldn't do its job: an existing
      table kept its width (`CREATE … IF NOT EXISTS`), and a new model makes
      every stored vector meaningless anyway. Patrick asked why it was needed at
      v9.34.0's review; it wasn't.

      **The library records its model.** The first ingest makes the vector table
      from the vectors in hand, and `library_meta` records the model and size
      that filled it (`store.prepare_vectors`). A library from before the record
      is adopted as the configured model's, at its table's width — Patrick's
      4,695 passages read back as MiniLM, 384, unchanged.

      **A changed model makes the library stale** (`store.is_stale`): passages
      there, and the configured model (or the loaded model's vector size) isn't
      the one that made them. Search then goes by keywords alone — rather than
      matching noise, or failing on a width mismatch — and uploads, links and
      re-chunks are refused (checked before any extraction or embedding), since
      two models' vectors in one table make search meaningless. An emptied
      library takes the new model on its next upload.

      **Re-embed** (`ingest.reembed_library`, `POST /api/sources/reembed`): the
      Library names both models and offers *Re-embed N passages*, with progress.
      It re-embeds the **stored passages** rather than re-chunking each source —
      every source qualifies, a PDF whose file was never kept included, and it
      costs embedding alone — then remakes the table at the new width and fills
      it in one transaction. An old config's `dim` is dropped on load and from
      the settings draft, and Settings lost its Vector size row. *(From
      Patrick's question at v9.34.0's review, 2026-12-09; shipped 2026-12-09,
      browser-tested by Patrick.)*

- [x] **Pick the embedding model from a list** *(v9.39.0)* — Settings ›
      Library › Embedding › Model was a free-text field wanting an exact
      sentence-transformers id. Patrick asked for a dropdown of Hugging Face
      models instead, and chose **a curated list plus a hub search** over
      either alone. It went through three shapes at review: a button opening a
      panel in place (it "sort of just pops up"), the same unfolding smoothly
      (still not right, and it pushed the rows below down), then the shape he
      named — **the full-screen chat's quick search**, with the local cache's
      place taken by the suggestions. So: type into the field, and a list pops
      *over* the rows below (they don't move), Suggested then Hugging Face, a
      spinner and status line while the search runs, ↑↓/Enter/Esc and a footer
      saying what Enter does — built from the quick search's own panel and row
      styles, so the two can't drift.

      **The curated few** (`services/sources/catalog.py`) are models known to
      load with plain `SentenceTransformer(id)` and to need nothing but a
      *query* prefix, and a pick sets it (bge's instruction, or none); the e5
      family, which also prefixes passages, is left out. **The hub search** was
      checked against the live API first, and its obvious filter turned out to
      filter nothing (`library=` returned a time-series and a speech model), so
      it uses `filter=sentence-transformers`, keeps only embedders (not the
      library's rerankers) and drops remote-code and GGUF models, neither of
      which would load. Each row names its **download size** unless the model
      is **already downloaded** (Patrick): sizes from the parameter counts the
      hub reports per number type (MiniLM: 90.9 MB, matching its file), and
      downloaded-ness from the local Hugging Face cache. Any typed id still
      works, offline included.

      Also asked for at review, and shipped with it: a **Cancel** for the
      Library's re-embed (v9.37.0). Nothing is written until every vector is
      made, so a cancel leaves the library exactly as it was. Patrick floated
      a model *per document* too — filed in the OnePager as a thought, with
      its costs. *(From Patrick's review of v9.37.0, 2026-12-09; shipped
      2026-12-09.)*

### Citation graph — landmark/latest & mega-papers

- [x] **Refresh the corpus incrementally instead of re-downloading it**
      *(v8.36.0)* — a
      monthly S2 release is re-pulled and re-ingested whole: ~400 GB of
      shards, then the full ingest (citations bucketed into 1024 partitions,
      papers compacted with a global `ORDER BY corpusid` sort) — hours of
      disk on NVMe and, per the corpus README's own measurements, ~10.6h of
      ingest alone on a spinning disk. Almost none of that is new: month over
      month the citation graph *appends*. **The investigation first:** the
      Datasets API is believed to expose a diff between two releases
      (update/delete file lists per dataset) — confirm that against the live
      API before anything else, since `datasets.py` today only calls
      `/release/latest` and `/release/{id}/dataset/{name}`, and the whole
      ticket rests on it. *(From the `todos.md` inbox, 2026-08-16 — Patrick's
      "is that possible? worth investigating".)*

      **If diffs exist, the ingest layout decides how hard this is, and the
      two halves differ sharply.** *Citations* are hash-partitioned on
      `citedcorpusid`, so an update file's edges scatter across all 1024
      buckets — appending is cheap in principle (write new files into each
      `bucket=<N>/`) but must preserve the within-bucket sort that makes row
      groups prune, so it's an append-then-merge per touched bucket, not a
      plain copy. *Papers* are the harder half: they are **globally sorted**
      by `corpusid` for exactly the pruning reason the README measures, and
      updated rows land anywhere in the 0–290M id range, so a naive append
      destroys the clustering that made hydration ~30x faster. That points at
      a re-compaction of the affected clustered files (which the existing
      `_compacting/` + `MANIFEST.json` staging already knows how to commit
      safely), plus a rebuild of the arXiv index.
      **Two constraints not to lose:** deletes are real (S2 merges and
      retracts records), so "append-only" is the wrong mental model; and
      releases are currently *isolated* subtrees with `CURRENT` naming an
      ingested one — an in-place incremental update mutates the release the
      app is serving, which is precisely the half-built-state hole the README
      warns about. Decide whether an incremental release copies-then-updates
      (cheap on a filesystem with reflinks, expensive otherwise) or whether
      `CURRENT` has to move aside for the duration.

      **Shipped (v8.36.0): `astronaut corpus refresh`** (`corpus/refresh.py`)
      builds the latest release from the active one plus S2's weekly diffs,
      ~5 GB a week against ~439 GB for a full release. **The investigation
      held:** `/diffs/{start}/to/{end}/{dataset}` returns a chain of weekly
      steps, each with `update_files` (whole upserted rows) and `delete_files`
      (keys only: `corpusid` for papers, `citationid` for citations). Measured
      on 2026-10-13: releases are weekly, not monthly (201 exist), and a week
      is ~11.0M paper updates + 21,749 deletes and ~18.6M citation updates +
      ~4.0M deletes. **The one blocker was ours:** the old ingest dropped
      `citationid`, so citation deletes had no key to match, and the
      2026-08-05 corpus can't be refreshed. Patrick chose one full re-pull
      (2026-10-06) under the new schema, then exact refreshes from there.
      **The two constraints, resolved:** deletes are applied exactly (within a
      step a delete outranks an update; across steps the latest wins), and the
      half-built-state hole is avoided by **copy-then-update into a new
      release directory**: the base is never edited, the app keeps serving it,
      and `CURRENT` moves only when the new release is whole. Papers are
      rebuilt with an anti-join plus the surviving updates in one global
      `ORDER BY corpusid` (clustering kept), then the arXiv index is rebuilt;
      citations stage their events once, find replaced and deleted rows with
      one semi-join scan of the base, and rewrite each of the 1024 buckets
      sorted by `citedcorpusid` (~0.1 s a bucket). Every stage and every
      bucket is checkpointed in `refresh.json`, so an interrupted refresh
      resumes. No re-ingest is needed and raw shards are never read, so a
      release's `raw/` can be deleted after its ingest and the chain refreshes
      forever. **Along the way:** the ingest now keeps `citationid` and
      `publicationtypes`, so a corpus-built citer knows whether it's a survey
      (`is_survey` from the `Review` type, None on a release without the
      column); the corpus commands gained tqdm progress bars (the whole job,
      plus the file streaming now) whose log handler keeps warnings on lines
      of their own; and the downloader resumes a shard that stays under
      3 MB/s for 30 s on a freshly signed link (up to 20 times per shard).
      That last one rests on a theory a later run didn't support (the speed
      came back after a wait, not after a restart), so treat it as
      provisional.
- [x] **Collapse Field Landmarks and Latest Publications into one `citation`
      relation — and, with it, four lecture modes into one lecture over what the
      reader has scoped** *(v7.17.0)* — the graph shipped two kinds of citer as two
      separate things: `citation` (all-time most-cited citers) and `latest`
      (the recent-years frontier), with their own colours
      (`graph/theme.ts:59`), their own legend rows
      (`controls/Legend.tsx:39-43`), their own cluster angles (landmarks
      up-right, latest down-right — `graph/clusterForce.ts:50`), their own
      filter chips, and their own lecture modes (`evolution` / `frontier`).
      The argument for merging: with citation counts, date filters, and an
      agent grounded in whatever is selected on screen, **the reader can tell
      "old and important" from "new" themselves** — we don't need to impose a
      threshold and call it a taxonomy.

      **The strongest evidence for the ask is that the app already half-does
      it.** `theme.ts:87-90`'s `BADGE_LABEL` maps `latest` → `"citation"` so
      the detail panel shows one badge, with the comment *"Latest Publications
      ARE citing papers"*. And old saves are safe: `theme.ts:99`'s
      `UNKNOWN_EDGE` exists precisely so *"a retired edge type can't draw an
      invisible line on an old save"*, so cached snapshots
      (`graph:v2:<provider>:`) and saved sessions carrying `latest` edges
      degrade to a visible neutral edge rather than breaking.

      **The trap: the label and the fetch are not the same decision, and only
      the label is cheap.** They are two different *acquisition* strategies,
      not two views of one result set. Landmarks are the seed's citers ranked
      by citation count; the latest band is a separate query **per year**
      (`services/graph/build.py:184-217`, `bands.py`, `budget.py`), sized by
      `tau`/`max_span` constants **fitted on a labelled 64-seed corpus** — and
      the whole reason that machinery exists is that a recent paper has not
      accumulated citations yet, so it **never survives a citation ranking**.
      Merge the fetch and the graph silently becomes old-biased: the frontier
      disappears, and no date filter can bring back a node that was never
      fetched. `bands.py`'s own docstring is about closing exactly that
      landmark→latest gap.

      **So the ticket is: keep two fetch strategies, ship one relation.**
      Concretely — `Edge.type` (`services/graph/model.py:77`) drops to
      `reference | citation`, `Counts.latest` folds into `Counts.citations`,
      one colour and one legend row, one cluster angle. What has to be
      *decided*, not assumed:
      - **Does the node keep a trace of which query found it?** A
        non-rendering provenance field costs nothing and keeps the corpus/live
        note and any future debugging honest; rendering it is what we're
        removing.
      - **What happens to the `evolution` and `frontier` lectures?**
        `lecturer/main.py:367`'s `_MODE_RELATION` scopes them by edge type, so
        with one relation they narrate the same node set. Either merge them
        into one "what came after" lecture (four buttons become three — which
        interacts with the router ticket in *Teacher & agent reach*), or
        re-scope `frontier` by **date** instead of relation, which is the
        reader-decides principle applied consistently.
      - **The date filter has to be good enough to replace the split**, since
        it inherits the job. Check it can actually express "the last two
        years" cheaply on a graph where year coverage is uneven (OpenAlex
        per-work years are unreliable — `bands.py` was designed around that).

      **Docs that stop being true:** `docs/landmark-vocabulary.md` is the
      single definition of this vocabulary and is linked from the code, the
      READMEs and the research notebooks; `docs/predict-vs-compute.md` holds
      the why. Neither should be deleted — the *fetch* rules they describe
      survive this change — but both need a note that the distinction is no
      longer user-facing. *(From the developer, 2026-09-08.)*

      **Shipped, and it grew a second half.** Collapsing the relation was the
      small part: `Edge.type` dropped to `reference | citation`,
      `Counts.latest` folded in, and one colour / legend row / chip / cluster
      sector (citations moved from -PI/3 to due east) replaced two.
      `SNAPSHOT_VERSION` went v2 -> v3 because `Counts` lost a field, and a
      restore folds a pre-v7.17.0 save's `latest` tags via
      `foldRetiredNodeRels` — not cosmetic: the chips are keyed by relation, so
      an unfolded `latest` node belongs to no chip and would come back
      invisible. **Both fetch queries survive untouched**, `tau`/`max_span`
      included; only the seam went. `docs/landmark-vocabulary.md` and
      `docs/predict-vs-compute.md` carry a note that their terms now name two
      *queries*, not two things a reader sees.

      **The lecture half was the developer's call, made while the ticket was
      open** (the entry's own open question — "what happens to the `evolution`
      and `frontier` lectures?" — with the answer "retire the modes
      entirely"). `LectureMode` is gone, and `_story_nodes` no longer rebuilds
      a node set from the edge list: it narrates the scope the frontend sends
      and adds nothing to it. The four buttons had been *overriding* the
      reader's own filters and selection — select five papers, press a button,
      watch it narrate something else — which is the v7.7.0 scoping bug's own
      lesson (the app deciding it knew better than what the reader did) one
      level up. Three intents remain, chosen structurally: a `target` means the
      bridge lecture, a scope of **one paper — any paper, not just the seed**
      means a solo deep read of it, and anything else takes the reader's
      `framing`.

      **`framing` (summary | history) is the one input the scope cannot
      express**, and the line is worth holding: *which papers* is always the
      scope's answer, *how to tell them* is always the reader's. Summary is the
      default, because a chronological arc is a strong claim to make about an
      arbitrary selection — and forcing one produced beats about the *timeline*
      ("notice the gap after [1], the graph jumps to 2023-2026") rather than
      about any paper. The era-banded list and span line are now history-only,
      and a `SYSTEM_PROMPT` rule bans narrating the list itself.

      **Three things browser testing turned up**, each its own fix: a beat lit
      3 papers while naming 16 (`node_ids` was the model's 1-4 picks, the prose
      cited far more via `graph_refs` — now unioned and deduped; see
      `docs/bugs.md`); a large marquee drew a label per node at every zoom,
      painting a white block over the graph (`LABEL_ALL_MAX` caps the
      always-label exemption at 12); and the seed had no chip, making it the
      one paper a reader could not scope out — so `CHIP_TYPES` was split from
      `REL_TYPES` and the seed got one. The lecture's scope also became
      *strictly* visible (`selectLectureNodes`), diverging from the
      researcher's grounding on one question: grounding keeps a discovered
      paper a filter hides, a lecture must not narrate a paper the reader
      cannot see.

- [x] **A truncated shard passed as a finished download — the corpus pull now
      measures completeness, and `astronaut corpus verify` audits what's already on
      disk** *(v7.12.0)* — an ingest of the 2026-08-05 release died 36 minutes
      in, at citations shard 355/395, on a DuckDB "malformed JSON … unexpected
      end of data" that pointed at the wrong layer entirely. The shard was
      truncated on disk — 577 MB of a 1.07 GB object — and had been renamed to
      its final `.gz` and checkpointed `done` anyway.

      **Why the downloader couldn't tell.** CPython's
      `http.client.HTTPResponse.read(amt)` does *not* raise `IncompleteRead`
      when the socket dies mid-body; it returns `b""` and closes, by a
      deliberate stdlib compatibility choice. A dropped connection is
      therefore indistinguishable from a clean EOF, so streaming "until read
      returns empty" and then renaming is not a completeness test at all — and
      the resulting `download.json` entry was self-consistent and wrong, which
      is why re-running `download` skipped the bad shard instead of fixing it.

      `_download_shard` now measures the body against `Content-Length` before
      the `.part` → `.gz` rename, raising `_ShortRead` and leaving the partial
      file for one of five `Range` retries to resume. The checkpoint stores the
      advertised size, so a mismatched shard is re-fetched rather than trusted;
      a 416 is resolved by probing the object's true size instead of guessed
      at. `astronaut corpus verify [--deep] [--repair]` is the audit for corpora
      pulled before the guard existed — size against the Datasets API, then
      optionally a full decompress, then optional repair.

      **The result that justified the sweep**: a `gzip -t` pass over all 455
      shards (408 GB) found exactly one casualty. The failure's quiet variant —
      a cut landing on a line boundary — would have ingested cleanly, earned
      its `_done` marker, and silently dropped every edge after the cut.
      Repairing the real shard cost only the missing 497 MB, since a truncation
      cuts the tail and the surviving bytes are a valid prefix. The downloader
      had no test file at all before this; `test_download.py` (15 tests) now
      covers the guard, resume, expiry refresh, and verification — pull the
      four-line check and three of them fail. Full story in `docs/bugs.md`.

- [x] **Retire `similar` from the graph too — a citation map should be made of
      citations** *(v7.5.0)* — the purple papers `expand_node` pulled in were
      related by *embedding*, not by an edge anyone wrote, so they asserted a
      relationship the literature never did. They also arrived with edges,
      which is why v7.3.0's attach rule didn't catch them: this needed its own
      rule, and the rule is the sentence in the title.

      **The change is one type.** `expand_node` takes a `traversal.CitationHop`
      (`"references" | "citations"`) instead of a `Relation`, and that
      narrowing *is* the enforcement — a similar hop isn't refused at runtime,
      it can't be **asked for**, because the tool schema the model sees offers
      two values. The dead `else` branch that built `type="similar"` edges went
      with it. The capability didn't move out of reach: the paper scout hops
      the same data as a second way to *search* (v7.4.0), handing back ordinary
      papers, so related work still reaches the answer — as `[n]` citations
      rather than as canvas furniture. That's why the scout's semantic channel
      had to land first. Widening the Literal back would silently restore the
      old behaviour and break nothing else, so a test reads the *schema*.

      **Then both retired relations were deleted outright**, on Patrick's call.
      The first cut kept `search`'s pink and `similar`'s purple against saved
      sessions from before — but checking the data rather than assuming showed
      there were none (the one saved session held `seed` and `latest` only), so
      that was two dead concepts carried for a hypothesis the data disproved.
      Gone: both colours, `EdgeType`/`Edge.type`'s `similar` member, `REL_TAG`'s
      entry, both cluster-force sector headings, the legend's "Found by search"
      row and its `selectHasSearchHits` selector, the always-on filter entries,
      the canvas arrow exception, the `rels=["search"]` stamp `find_papers` put
      on a paper it doesn't draw, and `Counts.similar`.

      One rule replaced the two exceptions: **`primaryRel` is total**, drawing
      any relation this build has no meaning for as grey `unknown`, with
      `UNKNOWN_EDGE` as the edge twin — so retiring a relation can never
      produce an undefined fill, now or next time. `Counts.similar` was the
      one field with an argument for keeping it: `Graph` is what the day-cached
      snapshot is validated back through, so under `extra="forbid"` dropping a
      field turns every stored snapshot into a *validation error* rather than a
      miss. The real fix was the one the repo already used elsewhere
      (`expand:v4:`) — the graph cache key carries a **schema version** now
      (`graph:v2:…`), so an incompatible entry is unreadable instead of
      poisonous and ages out on the TTL. Bump it whenever `Graph` loses a
      field. Falling out of the same sweep: an edge-less node is now simply
      *shown* rather than gated on a filter chip it has no relation for.
      *(Patrick's ask, 2026-08-15; shipped 2026-08-15.)*

- [x] **Corpus ingest degrades ~3x across a release — the partitioned write
      re-examines what's already on disk** *(v5.13.1 — patch; the ticket's
      hypothesis **refuted**, the real cause found and fixed)* — v5.6.0 fixed
      the *file explosion*, but per-shard cost still climbed across the
      2026-07-07 ingest: 26.5 s/shard for the first ten, 76.0 for the last
      (2.9x), ~5.7h actual against the ~2.2h a single-shard benchmark
      predicted. The suspected mechanism — `OVERWRITE_OR_IGNORE` +
      `FILENAME_PATTERN '<stem>_{i}'` re-scanning the ~400k accumulated files
      to resolve `{i}`, with DuckDB's newer `APPEND` mode as the fix — was
      **benchmarked and refuted**: writing into the *real* end-of-release
      399,360-file tree costs the same as into an empty directory, in both
      modes. What the marker-mtime forensics + five benchmarks actually found:
      (1) the "step" in the curve sits exactly at the export-batch boundary
      because batch-2 shards carry **39% more edge rows** (83.1 vs 59.7 MB
      Parquet out) — data mix, not degradation; (2) the remaining climb is the
      partitioned write slowing down **per process** — reproduced 3.04x in 8
      minutes with output *deleted* every iteration, surviving a DuckDB
      reconnect, indifferent to tree state, thermal (perf counters flat) and
      Defender (0 CPU), sparing single-file COPYs of the identical
      sorted+zstd payload, and resetting to cold speed with every fresh
      process — allocator/heap wear from the 1024 per-partition writers.
      **Shipped:** the citations shard loop routes through a single-worker
      `ProcessPoolExecutor` recycled every `_SHARDS_PER_WORKER = 16` shards
      (markers still written by the parent, after the rows are on disk); runs
      with no more pending shards than one quota stay in-process, keeping
      tests and resume-tails spawn-free. A/B through the real `ingest_release`:
      in-process climbs 2.42 → 4.70 s over 20 synthetic shards, recycled saws
      back to 2.48 s at shard 17 — sub-linear scaling restored, worth roughly
      5.7h → ~3h on a full release. Full story in **Bugs** (with the "benchmark
      against a populated tree" lesson upgraded: the tree was never the
      variable — the *process age* was). Suite 510 → 511. *(Filed 2026-07-15
      while ingesting the first full release; shipped 2026-07-17.)*
- [x] **Every landmark budget is computed now — the model retires from serving,
      and a fully-reachable live pool gets the corpus shape** *(v5.13.0)* — born
      from Patrick re-deriving the budget design in conversation (2026-07-17)
      and landing on the destabilizing question: *"do we really need the budget
      model at all?"* The answer was no — but not for his proposed reason, and
      the correct reason was better. Pulling OpenAlex's whole pool would cost
      ~150 requests (~30k citers for DQN — correcting both his "13k", which is
      S2's count, and the docstrings' "130k", a typo). What kills the model is
      that **the STOP rule is prefix-local**: it never reads past the first year
      to overflow, and OpenAlex serves the ranking sorted, so everything the
      rule will ever read sits in the first 200-row page — the same single
      request the *predicted* path already made. `predict-vs-compute.md`'s
      "predict" regime rested on an unexamined premise ("computing needs the
      whole pool"), and checking what the rule actually *reads* emptied it.
      **What shipped:**
      **(1) OpenAlex computes** (`openalex._budgeted_landmarks`): probe one
      ranked page, run `budget.computed_cite_limit` over its years, trim to the
      count; a seed whose top-200 never overflows pays one ceiling-sized refetch
      and re-measures. Deletes the model's ~21-citer per-seed error and — a
      bonus — restores the `PER_YEAR_CAP` invariant on this path, which a
      size-only prediction never could enforce (a blockbuster year could exceed
      12; a STOP prefix cannot).
      **(2) A complete live S2 pool ships the corpus shape** — Patrick's other
      catch: the live path treated *every* pool as a recency sliver, but a seed
      whose citer list ends before the ~9k offset ceiling (most seeds) is a
      *whole history*, and the sliver arguments evaporate. `_fetch_reachable_pool`
      now reports completeness (S2's own `next` flag — a page can run short
      mid-list when S2 fails to resolve papers, so page length can't be the
      signal; a full raw page is belt-and-suspenders continuation), and a
      complete pool gets STOP-prefix landmarks + tau-banded per-year Latest
      (`_complete_pool_relations`, mirroring the corpus source
      decision-for-decision). STOP alone would have recreated the 18-month hole
      against the rolling window — the tau bands are what close it. Truncated
      pools keep SKIP + the window; the offset-ceiling wall is now a per-seed
      caveat, not a path-wide one.
      **(3) The model is retired from serving, not deleted**:
      `budget.adaptive_cite_limit` and `build._adaptive_cite_limit` are gone;
      `predicted_budget`/`load_model` and the artifact remain as the
      `latest_gap` collector's dependency and the label's derivation record (a
      follow-up ticket weighs folding them into `ml_pipelines`). The STOP rule's
      "only ever a training label" story — already stale since v5.11.0 —
      is rewritten everywhere: it is the serving rule for every whole-history
      pool, and the label second. `predict-vs-compute.md` gains an epilogue
      ending: *predict only what you can't observe — and check "can't observe"
      against what the rule reads, not the size of the pool it's defined over.*
      Also filed: the SKIP-rule spike (is per-year banding what a truncated
      sliver should even ship, or is honest provenance labelling the real fix?).
      Suite 499 → 510; browser-verified on OpenAlex, a parked-corpus live build
      (QMIX showing per-year bands), and a corpus sanity build.
- [x] **Cold corpus builds take ~47s — the `papers` dataset is unsorted, so
      nothing prunes** *(v5.12.0; diagnosed 2026-07-17, the original prime suspect
      **refuted** — see below)* — a cache-miss graph on the s2 provider takes ~47s
      against the live path's ~15s. **It is not the citations bucket.** Measured on
      DQN (bucket 372, 390 files, 29 MB):

      ```
      scan the bucket (390 files), filter, group by      0.07s   -> 31,902 rows
      open all 390 parquet footers                       0.01s
      the same query + JOIN papers                       2.03s   -> 96% of the cost
      ```

      Hash-partitioning + `ORDER BY citedcorpusid` are doing exactly their job; the
      390 files are free. **Compacting buckets would buy nothing** — the old ticket
      spent its whole argument on a suspect that costs 0.07s. (The small-files point
      may still matter for the *ingest* scaling ticket, and for Athena. Just
      not for this.)

      **The real cause is projection width against an unsorted `papers`.** Parquet
      is columnar, so every column projected is more bytes off the disk, and the
      same join at four widths:

      ```
      1 column   (corpusid)                              0.73s
      3 columns  (+ year, citationcount)                 1.09s
      8 narrow   (everything but authors)               20.64s
      9 columns  (what the app selects, incl. authors)  39.24s
      ```

      `authors` alone — a JSON blob per paper — costs **+18.6s**. And the app reads
      all nine columns for **31,878** citers to ship **63**.

      **But fetching fewer rows doesn't help, and that's the finding.** Hydrating
      those 9 columns for just the 63 winners still took **33.28s** — the same as
      for all 31,878. Why: **every one of `papers`' 1,946 row groups spans 100% of
      the corpusid range** (728 … 289,920,059 out of 0 … 289,923,617). The rows
      landed in arrival order, so every zone map says "maybe" and **nothing prunes**.
      Any corpusid lookup is a full scan of 24.8 GB, whether it wants 63 rows or 31k.

      **The ingest asymmetry that caused it** (`corpus/ingest.py`): the citations
      COPY ends `ORDER BY citedcorpusid` and partitions by bucket. The papers COPY
      does **neither** — no ordering, no partitioning. One missing `ORDER BY` is the
      whole 20–40s.

      **The fix is two changes that only work together** — each is useless alone,
      which is why the obvious single fixes were measured and rejected:

      **(a) Cluster `papers` by `corpusid`** — **and it must be *global*, not
      per-shard.** Adding `ORDER BY corpusid` to the existing per-shard papers COPY
      would NOT work: every shard holds ids spanning the whole 0–290M range, so
      sorting inside one still leaves each of its row groups covering ~1/32 of the
      range, and scattered ids hit them all. It needs either a post-ingest
      compaction pass over the whole dataset (`COPY (SELECT * FROM
      read_parquet(papers/*) ORDER BY corpusid) TO …`, so each output row group owns
      a contiguous slice) or `PARTITION_BY (corpusid % NBUCKETS)` + sort within,
      mirroring what citations already does. **Tested on a 4-file, 1.8 GB subset**
      (written as one globally-sorted output): row groups' average id-range width
      collapsed from
      **289,918,845 (the whole range) to 2,027,421**, and a 63-id lookup went
      1.65s → 0.65s. The subset *understates* it — 63 ids hit ~44% of that
      subset's 143 row groups, but only ~3% of the full dataset's 1,946, so the
      full-scale win should be ~30x. Keeps the Parquet/Athena endgame — Athena
      prunes on the same stats. **Alone it is not enough:** the *ranking* query
      genuinely needs all ~31k citers, so it touches every row group regardless.

      **(b) Two-phase fetch** — rank on `(corpusid, year, citationcount)` (the
      budget rule only reads years), trim to the budget, then hydrate the wide
      columns for the ~63 winners. **Alone it does nothing:** measured, hydrating 63
      ids took **33.28s**, the same as all 31,878, because on an unsorted layout
      DuckDB must scan to find them. It only pays off once (a) makes small lookups
      cheap.

      **Together:** rank narrow (~1.1s) + hydrate 63 from a clustered `papers`
      (~1s) ≈ **2s against today's 39s**.

      **(c) If (a) disappoints**, the honest fallback is that **Parquet has no index
      and point lookups want one**: a DuckDB *native* table with an index on
      `corpusid` would make this milliseconds — but it abandons the Athena-over-S3
      story, so it's an architectural fork, not a tune-up. *(Patrick noticed
      fetching citations is slow, 2026-07-16; re-diagnosed and the fix tested
      2026-07-17, after he asked the obvious question — "I thought DuckDB was
      supposed to be fast? Do we need to index the db or something?" — which was
      closer to right than the ticket's own prime suspect.)*

      **Shipped (v5.12.0), both halves, (c) not needed.** (a) became a
      **compaction pass at the end of every papers ingest** — the global variant,
      as tested: shard files land as before (the incremental resume unit), then
      one `ORDER BY corpusid` sort rewrites them as `clustered_*` files. The swap
      is crash-safe (staged in `_compacting/`, committed by a `MANIFEST.json`,
      resumed *before* the shard loop so an interrupted swap can never
      double-ingest) and `_done/` markers keep reruns idempotent. The
      subset-extrapolated "≈3 minutes" was optimistic — the full 24.8 GB exceeds
      DuckDB's memory cap, spills (`_spill/`), and ran **~10–15 minutes** on the
      real release; a DuckDB progress bar now shows during the sort (added after
      Patrick sat through the gap with no feedback). `astronaut corpus compact`
      migrates a pre-v5.12.0 corpus in place off the parquet root alone. (b) is
      the query shape in `source.py`: both citer queries rank narrow
      (`corpusid, year, isinfluential`), the landmark budget rule now travels
      *into* `landmark_citers` and trims **between the phases** — it still
      measures the full ranked pool, the v5.11.0 invariant — and only the winners
      are hydrated wide. Browser-verified on the real corpus: cold s2 builds
      dropped from ~47s to roughly the live path's ~15s. 8 new tests (clustered
      layout + global sort, no re-sort on rerun, legacy migration,
      interrupted-swap resume) take the suite to 499.
- [x] **The corpus path stops predicting and starts measuring — and gets a real
      frontier** *(v5.11.0)* — the corpus served real all-history citers but used
      neither trained model properly: `cite_budget` was *predicting* a number the
      local pool could just be asked for, and `bands.earliest_band_year` was never
      wired in at all, so Latest Publications was the **flat rolling 12-month
      window** inherited from the live fallback. The one provider with every edge
      and every date had the least honest frontier.
      **Both halves are now measured, not argued** (`live_pool_validation`'s
      verdict — see the entry below):
      **Landmarks compute.** The model's premise *did* hold here (R² **0.644** on
      corpus pools against its own cross-validated **0.680** — a −0.037 transfer
      gap; nothing was wrong with the model). It came off anyway, because the reason
      to predict was cost and **the cost wasn't there**: timed on DQN, warm,
      `landmark_citers(limit=63)` took **22.08s** and `limit=None` — all **28,732**
      citers — took **22.28s**. The `LIMIT` saved **0.9%**; the scan, dedupe and
      200M-row papers join dominate either way, so the query had already paid for
      the pool and was discarding it. `budget.computed_cite_limit` now runs the STOP
      rule over the real years: DQN **63** where the model said 60, Hawking **176**
      where it said 160 — the model's own answer, minus ~21 mean absolute error.
      The trained model now serves **OpenAlex alone**, the one path whose pool would
      have to cross a network to be counted — exactly where
      [predict-vs-compute.md](predict-vs-compute.md) predicted it would end up.
      **Latest bands.** `bands.band_start_rule` is wired in, and the flat window is
      gone. On the real corpus: Hawking's bands start **2020** (7 bands, reaching
      back to meet a cluster dense to 2024), DQN's start **2023** (a tight 4-year
      frontier where the fixed span would have said 2020). One windowed DuckDB query
      (`ROW_NUMBER() OVER (PARTITION BY year …)`) does what OpenAlex needs one HTTP
      call per year for.
      **The subtle part, and Patrick's catch.** The first cut gave the corpus the
      *live* path's banded selector — 12 landmarks per year — on the reasoning that
      "compute, don't predict" implied "SKIP, not STOP". Two different claims: the
      0.9% measurement settles where the *number* comes from, not which *rule*
      applies, and the rule turns on the **pool's shape**. Patrick pushed back that
      he preferred the model's band, and was right twice over: banding forces
      `PER_YEAR_CAP` nodes out of *every* year (the best of a thin 1970 over the
      13th-best of a blockbuster year), and — by the verdict's own finding — it
      flattens the year distribution the tau rule reads, which would have **broken
      the Latest bands on this very path**. A prefix of a *whole-history* ranking is
      what a Field Landmark is; the live path bands only because its pool is a
      recency sliver with no all-time ranking to prefix. Same cap, same invariant,
      different pools, different rules.
      **What it cost to switch:** the s2 provider's landmark/latest split no longer
      means the same thing live vs corpus — a deliberately abandoned symmetry. The
      corpus and OpenAlex (both whole-history) now agree, and the live path is the
      odd one out because it structurally cannot join them.
- [x] **Live-path landmarks & Latest: the age-origin study — validated, and
      unneeded** *(v5.10.0's study; verdict 2026-07-17, no code change)* — Patrick's
      design to bring both trained models back to the live S2 fallback: (1) keep
      paging the reachable list, (2) run `cite_budget` with its **age origin at the
      oldest citer in the pool** rather than the seed (the truncated pool doesn't
      span the seed→now gap the seed-origin feature describes — DQN reads as a dense
      7-year history, not a 13-year classic), (3) let the model set the *total* only,
      with per-year banding still choosing *which* papers, (4) place the Latest band
      start with the `latest_gap` tau rule instead of a flat 12-month window. The
      ticket demanded it be **validated offline before wiring**, and stated its own
      null hypothesis up front: the live path already holds the pool, so the rule is
      computable, so the model may prove redundant. `ml_pipelines/live_pool_validation`
      simulated the exact reachable pool (newest 9,000 citers) for 58 seeds — 18 of
      them truncated — and ran both age origins against the rule computed exactly.
      **The verdict, in `research/live_pool_validation/analyze.ipynb`:**
      **Step 2 was right about the disease and wrong about the cure.** The seed
      origin *is* broken on truncated pools — **R² −0.707**, worse than predicting
      the mean — and moving the origin to the oldest reachable citer really does
      repair it, to **+0.446**. The diagnosis was correct. But the repaired model
      still misses by **41%** (MAE 25.5 against a label averaging 62.7) on a number
      the serve path can compute *exactly, for free, from memory*. So the null
      hypothesis held — not by the route it predicted (the model tracking the label
      so closely as to be redundant) but by a blunter one: predicting a computable
      quantity inherits error and saves nothing
      ([predict-vs-compute.md](predict-vs-compute.md), *a fortiori*). The sharpest
      form: **the age-origin repair fixes a distortion that only exists on truncated
      pools, and the only path with truncated pools is the one path that needs no
      model.** Correct, and nowhere to live.
      **Step 4 turned out unbuildable** — a finding the ticket's "eyeball the
      transfer rather than trusting it" caution earned. **56 of 58 seeds collapsed
      to a single-year Latest band**, and structurally so, twice over. First, step 3
      destroys what step 4 needs: `tail_edge` thresholds at `tau × the peak year's
      count`, but `select_up_to_cap_per_year` caps *every* year at 12 — so the peak
      **is** the cap, the threshold collapses to `0.25 × 12 = 3`, and any full year
      clears it instantly. Hawking's pool spans 1998–2026 and its selection is
      **exactly 348 = 29 × 12**; of the 23 seeds whose selection is exactly
      `12 × span`, **23 of 23** got a one-year band. Fed the app's own `tail_edge`, a
      flat 12/year shape returns 2026 where a top-N shape (what tau was *fit* on)
      returns 2020. Second and deeper: **a truncated pool has no recent tail to
      find** — it *is* the recent end, by definition. Steps 1 and 3 were already
      v5.5.0's shipped behavior, so the whole ticket resolved to **change nothing**.
      **Two things it left behind.** The tau rule *does* belong somewhere — the
      corpus path, which has real full-history distributions and still serves a flat
      12-month window (folded into the corpus-models ticket). And a finding neither
      ticket asked for: "exact" is a claim about arithmetic, not about the pool. The
      live path's computable label is exact about a sliver — VMD **12 against a
      full-history 166** (13.8×), median **1.8×** across the truncated seeds, and
      *Attention Is All You Need*'s newest 9,000 citers all sit in **one year**. The
      live path's real fix was never a better estimator; it's the offline corpus.

A reframe of the mega-paper citation story, decided with Patrick after we shelved
the stratified-sampling + velocity WIP. **Drop stratified offset windows
entirely.** One newest-≤1000 citation fetch does double duty, splitting citations
into two relations with distinct meaning, colour, filter, and (later) slider:

- **Landmark citations** (keep green `#4ade80`) — the most-cited papers citing the
  seed, "the giants that built on this." Reachable citation list ranked by citation
  count for normal papers; **mining-first** for mega papers (mine reachable citers'
  reference lists → verify → rank by citations, pruned to ≤ last year). No
  stratified windows → a mega build is ~3 S2 requests (1 fetch + 2 mining batches).
- **Latest citations** (NEW, light green `#86efac`) — citers from the **rolling
  last 12 months** (via `pub_date`), from the same fetch. "The frontier, right now."

- [x] **Single-source provider selector — the hybrid retired** *(v5.0.0 — major)* —
      a graph is now built from **one** academic-data backend, chosen per graph in
      the header's **"Data source"** dropdown (`Semantic Scholar` / `OpenAlex`),
      instead of the v4.x hybrid (S2 seed/refs/similar + OpenAlex citations merged
      with `max` counts and cross-source id dedup). Each provider stands alone:
      **S2** does seed/references/citations via S2 (its live citation API is
      newest-first + ~10k-offset capped, so Field Landmarks are the top-cited among
      the *recent* citer tip — a known interim bias, surfaced as a note in the graph
      controls and lifted later by the offline citations corpus); **OpenAlex** does
      the whole graph via server-sorted `cites:`/`cited_by:` queries (true top-cited
      landmarks, no ceiling — but a famous *published* seed resolves to its
      lower-cited arXiv-preprint record). Wins: **one citation-count scale** (node
      sizes finally comparable across relations), and the whole cross-source glue
      (`_upgrade_node` count-max, OA→S2 fallback, `_citation_relations`) deleted.
      OpenAlex grew the two pieces it was missing to stand alone — `references()`
      (a `cited_by:` filter) and `resolve_seed_work()` (arXiv id / `DOI:`/`ARXIV:`/
      `W…`). **Provider is part of the cache key** (`graph:<provider>:<seed>`, so an
      S2 and an OpenAlex graph for one paper never collide) and the **local cache
      search is provider-scoped** (a cached paper's "instant" badge is truthful only
      for the selected backend). `config.graph.default_provider` (`"s2"`) seeds the
      dropdown; the choice persists across Home and into a saved session. **Rolls up
      "Drop the Similar relation from the graph"** (below): the purple `similar`
      relation is off the built graph (chip + legend + build removed), the S2
      recommendations client kept only for the researcher's `expand_node`.
      *(Patrick's design; browser-tested 2026-07-13. Phase 1 of the provider work:
      the seed SEARCH and detail panel still hydrate via S2 for both providers —
      since shipped as v5.1.0, below.)*
- [x] **Adaptive latest-band boundary — a trained model sizes the Latest span
      per seed** *(v4.6.0)* — Field Landmarks are a seed's all-time most-cited
      citers (any year); *Latest Publications* fills recent years evenly, one
      `cited_by_count` query per year, from the band start **up to the current
      year** (this ship also **retired the separate newest-date window** — latest
      is now uniform per-year bands the whole way, so every recent year gets its
      own fair slice). The band's lower edge was a **fixed** `latest_band_years`
      offset (5 → start 2020). For an *old* seed whose landmark cluster tails off
      years before that, the timeline showed a dead stretch between the last
      landmark and the first band. Now the band start is chosen **per seed** from
      the recent edge of the landmark distribution: `citation_relations` hands the
      shipped landmarks' years to `bands.earliest_band_year`, which places the
      start at the **density tail edge** — the most recent year still holding ≥
      `tau` of the peak year's landmark count — floored by a `max_span` cost cap.
      No only-widen clamp, so a young seed whose cluster edge is recent gets a
      *tight* frontier too (Hawking → start 2020 / 7 bands; QMIX → 2024 / 3 bands).
      **Derived from data, not hand-tuned:** a new `ml_pipelines/latest_gap/`
      pipeline reuses the `cite_budget` seed sample, pulls each seed's
      shipped-landmark year distribution, and fits `tau` on **misdate-robustness**
      (**tau=0.25, max_span=7**; only ~1/64 seeds' boundary movable by a two-citer
      misdate), serialized to `ml_pipelines/models/latest_gap.joblib`; the app
      loads it in `services/graph/bands.py` and degrades to the fixed span when it
      can't. The rule is injected as a callable so `integrations/openalex` stays
      below `services`. Findings: **seed features can't predict the boundary** —
      a regression on age + log-citations (as `cite_budget` uses) scored a
      *negative* CV R²; and a **quantile is the wrong detector** — it's mass-based,
      so a large old bulk drags it years before the cluster's visible edge
      (Hawking's 0.85 quantile is 2013, but the cluster stays dense to ~2020). The
      density tail edge tracks where the count actually falls off.
      `research/latest_gap/analyze.ipynb` is the write-up. Config:
      `graph.adaptive_latest_band` (on by default). *(Backend heuristic; anchors
      eyeballed by Patrick, 2026-07-10.)*
- [x] **Adaptive landmark budget — a trained model sizes `cite_limit` per seed**
      *(v4.5.0)* — the flat landmark budget showed the same node count for every
      seed; now the ship count is **predicted from the seed's age + citation
      count**, so an old classic (Hawking) keeps a large, map-like set (~160)
      while a young, hot paper (DQN ~60, Attention ~30) gets a tight one — its
      top citers are same-era pile-on rather than a legible map. **Derived from
      data, not hand-tuned:** a new `ml_pipelines/cite_budget/` pipeline pulls
      ~60 OpenAlex seeds stratified by year × citations and labels each with its
      "density budget" n* — the longest citation-ranked citer **prefix** (first N
      from the top) before any single publication year floods past `K=12`, i.e.
      where temporal clutter sets in — then fits a scikit-learn
      `LinearRegression` (5-fold CV R²≈0.68), serialized to
      `ml_pipelines/models/cite_budget.joblib`. The app **loads the model** and
      calls `.predict()` per build (`services/graph/budget.py`), clamped to
      `[floor, cite_limit]`, sharing `compute_features` with training so there's
      no train/serve skew; a missing/broken artifact degrades to the flat
      `cite_limit`. `research/cite_budget/analyze.ipynb` is the exploratory
      write-up. Config: `graph.adaptive_cite_limit` (on by default; `cite_limit`
      is the ceiling). Finding: **age carries the signal** (r≈0.84); the "more
      citations → tighter budget" intuition didn't survive controlling for age
      (the citation term came out mildly *positive*). *(Backend heuristic;
      anchors eyeballed by Patrick, 2026-07-10.)*
- [x] **OpenAlex hybrid citation source** *(v4.0.0 — major; supersedes the
      S2 mining/stratified-sampling approach for citations)* — the culmination of
      the OpenAlex spike (below, now retired). **OpenAlex owns the citation
      relations; S2 keeps the seed resolve, references, *Similar*, and TL;DRs**,
      matched by DOI / arXiv id. A new `integrations/openalex/` package (client →
      nodes → traversal) mirrors `semantic_scholar/`; `services/graph/build.py`
      calls it via `_citation_relations`, **falling back to S2** when OpenAlex
      can't resolve the seed (so the graph is never worse). The whole S2
      landmark-**mining + verification** apparatus (`_mined_landmarks`,
      `_cites_seed`, `citation_mining` config) is **deleted** — OpenAlex's sorted
      `cites:` queries make it dead code. Highlights, each validated live and the
      graph now builds **far faster** (no deep-paging + 429 backoffs):
      - **Field Landmarks** = the all-time most-cited citers
        (`cites:<id>&sort=cited_by_count:desc`) — the historic giants, returned
        directly, no mining, edge guaranteed by the filter. Fixes the landmark
        recency bias at the root (Hawking's 1974 early band — Page '76,
        Gibbons–Hawking '77, Unruh '81 — surfaces immediately).
      - **Latest Publications** = recent citers: a newest-window query plus
        **per-year bands** (`latest_band_years`×`latest_per_year`) for even
        coverage, excluding anything that's already a landmark. The split
        self-adjusts per seed and leaves no gap between the relations.
      - **Split by publication YEAR, not exact date** — OpenAlex dating is coarse
        (year-only works default to `<year>-01-01`), so a rolling *date* window
        silently drops recent citers (DQN: 1 vs 30). See Bugs.
      - **Cross-source node identity** — OpenAlex citer nodes carry
        S2-resolvable ids (`DOI:` / `ARXIV:` / bare `W…`), so the existing paper
        routes hydrate their TL;DRs (via S2) and re-seed them unchanged.
      - **Metered pricing handled** — free API key $1/day, keyless $0.10/day,
        id/DOI lookups free; a per-seed build is a handful of filter calls.
        `OPENALEX_API_KEY` optional (`config.providers.openalex`). *(Browser-tested on
        hawking radiation / attention / dqn, 2026-07-09.)*
- [x] **Latest Publications slider reveals oldest-first** *(v4.1.0)* — the
      reveal slider used to surface the newest citers first and work *backward*
      into the banded years; inverted so rank 0 is the **oldest** banded-year
      paper and the slider walks forward through time toward the present
      (reads naturally left→right in Timeline). Selection is untouched — a
      `latest_limit` still keeps the **newest** N; only the shipped order of
      the survivors flips (pinned by a dedicated test). Backend-only (the
      slider is a pure `rank < value` reveal): the flip lives in the OpenAlex
      traversal **and** the S2 fallback, so both citation sources agree.
      *(Patrick's browser observation, 2026-07-09.)*
- [x] **Even citation spread across the years** *(v3.0.0 — supersedes "Recency
      preference for citations")* — instead of a user-facing older/newer knob,
      the seed's citations are now **always** selected **evenly across
      publication years**: the pool is bucketed by year (most-cited first
      within each) and round-robined, so sparse early years surface and no
      busy year monopolizes the count. For mega-cited seeds (beyond the
      1000-paper page), the pool is built by **stratified offset sampling**
      across S2's newest-first citation list (5 windows from the newest to the
      deepest reachable under S2's ~9k offset ceiling; windows S2 rejects
      degrade gracefully), so the spread covers the seed's whole descendant
      era instead of just the recent tip. No toggle shipped — even-by-year is
      simply how graphs build now (references keep the most-cited ranking; a
      reference list is naturally year-spread already). This is what gives
      "What's evolved since" a real timeline to narrate. **Known limit:** on
      truly mega-cited papers (≳10-20k citations, e.g. "Attention Is All You
      Need") the ~10k offset ceiling traps every stratum in the newest few
      months — see "Mega-paper citation coverage" below (since
      shipped as v3.1.0).
- [x] **Rank citations/references by citation count, not S2's default order**
      *(v2.1.1)* — a heavily-cited old seed (e.g. Hawking's "Black hole
      explosions?", 5,143 citations) was showing an almost entirely 2026,
      near-zero-citation "citations" neighborhood. Root cause: S2's
      `/paper/{id}/citations` and `/references` endpoints take no `sort` param
      and default to a genuinely chronological, newest-first order (confirmed
      by sampling `offset` across the full range) — so a small `cite_limit`
      filled up entirely with this year's obscure citing papers before a
      single famous one was ever seen. Fixed in `_neighbors()` (shared by
      `references()`/`citations()`): over-fetch up to S2's hard per-call cap
      (1000 — 1001+ returns HTTP 400) and rank the pool by `citation_count`
      locally before trimming to the configured limit. Verified against the
      Hawking paper: citing papers went from 0–1 citations each to 40–268.
      *Known limit (discussed and accepted):* a single call still only
      reaches ~1000 of the newest citations, so an extremely well-cited old
      paper's neighborhood still skews toward the last few years rather than
      spanning its full multi-decade citation history — truly reaching decades
      back would need a few extra stratified-`offset` calls per seed/expand,
      trading latency/API load for it. Shipping the single-call fix for now;
      revisit if the recency skew is still too tight in practice.
- [x] **Ship A — backend split + `latest` relation** *(v3.3.0)*. New `latest`
      edge type through `model.py`/`build.py`/counts; `citation_relations()`
      splits one newest-page fetch into mining-first landmark selection + a
      12-month `latest` partition (dropped the `_STRATA`/`_STRATUM_LIMIT`/
      `_MAX_OFFSET` sampling). Frontend: light-green colour + an on/off **filter
      chip** for latest (no slider — deferred to Ship C). **Mining hardened
      while testing:** budgets made operator-tunable (`graph.citation_mining.
      sources`/`.candidates`), candidate ranking switched from raw citations to
      **co-citation frequency** (so off-topic giants don't burn verification
      slots), and verification **chunked + best-effort per chunk** (survives a
      429, and `candidates` may exceed the 500-id batch cap). Flow documented in
      `integrations/semantic_scholar/README.md`. *Known ceiling: hyper-cited
      seeds (DQN ~16 landmarks) are capped by S2 truncating nested `references`
      arrays + the "invisible unless a source cites it" limit — see README.*
- [x] **Ship D — page deeper to complete the latest window + fill the landmark
      middle band** *(v3.4.0)*. `_fetch_citers(deep=True)` pages the citer list
      (offsets 0, 1000, 2000…), stopping at the first page with no in-window
      citer, the list end, or the `_MAX_OFFSET` (~10k) ceiling. `latest` now
      covers the *whole* rolling window; the citers just past the boundary fill
      the landmark middle band. **The stop-at-the-window half was retired in
      v5.5.0** — "the boundary page fills the middle band" held only while mining
      still supplied the real landmarks, and once v4.0.0 retired mining it left
      `landmark` living off one page of overshoot. See the v5.5.0 entry below and
      the Bugs entry "Field Landmarks were never landmarks". **Verified on DQN: ~3k citers paged, landmark
      relation went 16 → the full `cite_limit` (60) of real 2016–2024 citers,
      evenly spread.** For hyper-cited seeds (AIAYN) the past-ceiling tail still
      comes from mining — complementary. Graph expansion (`citations()`) stays
      one page. Paired **429 hardening**: `client.request` default `tries` 4 → 6
      (backoff to 16s) so a mega build's ~10 pages ride out sustained 429s;
      `min_interval` is the further lever. *(From the `todos.md` inbox, 2026-07-08.)*
- [x] **Ship B — "The current frontier" lecture** *(v3.5.0)*. New
      `LectureMode.FRONTIER` ("The current frontier"); `_story_nodes` scopes it to
      seed + any-relation nodes from the last ~12 months (absolute recency, not
      relative to the seed) — so it **folds in recent `similar` nodes too**,
      alongside the `latest` citers. `MODE_INTENTS` intent (survey the newest work
      as current threads, distinct from EVOLUTION's full arc), figure pool wired,
      frontend mode button + `LectureMode` type. Completeness guard added
      (`set(MODE_INTENTS) == set(LectureMode)`). **Window configurable since
      v4.2.0** (`frontier_window_months` lecturer extra, default ~5 years —
      see "Lecturer knobs" under AI teacher & lectures). **Rescoped in v4.8.0**
      to the `latest` relation only (no longer folds in `similar` nodes, and
      the window stopped filtering nodes — see "Lectures tightened" above).
- [x] **Ship C — live per-relation count sliders** *(v3.6.0)*. Each `Edge`
      carries a `rank` (its index in the relation's order — references/citations by
      influence, latest by recency, similar by S2); the backend ships the whole
      ranked set per relation (the `*_limit` config values became **ship counts =
      each slider's max**, and are now **nullable** — `null` ships *everything* the
      paper has, so the slider maxes to the full count) and the frontend slider is
      a **pure client-side reveal** of `rank < value`, defaulting to 25, no
      re-query. UI: a clean aligned grid (dot+label toggle · slider · `N/max`) —
      references/**Field Landmarks**/**Latest Publications**/**Similar** (chip
      relabel folded in). The **agent-grounding fix** rode along (it had to —
      sliders hide nodes, so grounding is now visible ∪ discoveries, via
      `visibleNodeIds`). Salvaged the slider UI + `rank`/grounding mechanics from
      `stash@{0}`; dropped its `pool_limit` cap per the new design. *(Slider from
      the `todos.md` inbox, 2026-07-06; fetch-everything + relabel + nullable limits
      2026-07-08.)*

  **→ Phase complete (A → D → B → C shipped, v3.3.0–v3.6.0).** The mega-paper
  citation story is now: deep-paged landmark/latest split, co-citation mining for
  the past-ceiling tail, a current-frontier lecture, and live per-relation
  sliders over the whole ranked pool.

  - **Shelved WIP — `stash@{0}`** ("WIP v3.3.0-candidate: velocity reveal-order +
    configurable citation_pool …"), sitting on top of the earlier
    sliders/grounding/clutter stash — **superseded by the plan above** but kept
    for cherry-picking. Reusable bits: the **agent-grounding fix** (`GraphExplorer`
    publishes `visibleNodesSet`; `selectGroundingNodes` → visible ∪ discoveries —
    was browser-verified), the **clutter retune** (Timeline day-of-year spread via
    `withinYearFraction`), the **pool_limit/rank slider mechanism** (for Ship C),
    and a **`_velocity` helper** (`citation_count / (age + 1)`). Patrick chose to
    keep the grounding fix + clutter retune out of Ship A for now — revisit.
- [x] **Mega-paper citation coverage — beat the ~10k offset ceiling**
      *(v3.1.0)* — the
      v3.0.0 even-by-year citation spread has a known blind spot on truly
      mega-cited papers. S2's `/citations` endpoint returns citing papers
      **newest-first**, offers **no server-side sort**, and **rejects any
      request past `offset + limit` ≈ 10k** (hence `_MAX_OFFSET = 9000` in
      `_stratified_pool`). The stratified fetch can therefore only sample
      inside the newest ~9.2k citations — for **"Attention Is All You Need"
      (~150k citations, tens of thousands per year)** that's the top ~6% of
      the list, i.e. the last few months, so every stratum lands in 2026 and
      the even-by-year selection has exactly one year-bucket to spread over.
      Even a landmark 2019 citer (BERT-class famous) sits ~100k entries deep
      — S2 will simply never return it through this endpoint. (DQN at ~15k
      citations is only partly affected: offset 9000 reaches ~60% of its
      list, back to the mid-2010s, but its oldest citers are past the
      ceiling too.) **Decided design — the heuristic as a pool-builder, not
      a replacement.** The final even-by-year selection stays (pure
      most-popular would re-clump in the hot years, losing the frontier);
      the heuristic only enriches the *pool* it selects from. Three-tier
      dispatch in `citations()`: **≤1000** citations → single page (the
      complete list, exact); **1k–ceiling** → stratified offset windows
      (unchanged); **past the ceiling** → stratified windows for the
      reachable slice PLUS **landmark mining**: harvest the reference lists
      of the pool's most-cited recent citers (surveys are goldmines — they
      cite every landmark), rank candidates by their own citation count, and
      **verify each candidate actually cites the seed** before keeping it —
      a candidate merely co-appearing in reference lists is NOT proof, and
      the graph must never invent a citation edge (verification via one
      batched `references.paperId` lookup). Verified landmarks join the pool
      (influential flag unknowable → False) and even-by-year does the rest:
      BERT-class 2018-2020 landmarks AND the 2026 frontier, honestly edged.
      Mining is best-effort — either batch failing just degrades to the
      reachable pool, never fails the build. (A first cut also carried a
      `deep_citations` retry mode and adaptive client pacing, built against
      one congested S2 night; the congestion turned out to be transient, so
      both were dropped as overkill — the ship is mining + stratified
      windows + even-by-year, nothing more.)
      Alternatives kept on file: year-filtered citation queries *if* S2 ever
      adds them (trivial then), or the S2 Datasets bulk dump (full
      enumeration, but against the "no local corpus" philosophy). *(From a
      live v3.0.0 session on 1706.03762, 2026-07-07; design settled same
      day.)*
- [x] **The s2 live fallback's Field Landmarks made honest** *(v5.5.0 — minor)*.
      The s2 provider's live citer path (used whenever the offline corpus can't
      resolve a seed) was shipping a landmark relation that wasn't one: on DQN,
      2024–2025 LLM-agent surveys led by a 394-cite *Trust in AI*. Four compounding
      causes, each fixed (full stories in **Bugs**):
      - **The pager stopped at the `latest` window**, not the ceiling — so the
        landmark ranking got a 1999-citer pool covering two years while the
        reachable list runs back to **2019** with 7999. It now pages the whole
        list; `latest` is unchanged, cold builds cost more (QMIX 4 pages / ~8s,
        DQN 9 / ~15s). `_MAX_OFFSET` 9000 → **8000** (S2 400s a page whose window
        reaches ~10k; verified live), so the reachable pool is ~9k, not 10k.
      - **The cite-budget model was serving a pool it wasn't trained on** — its
        label came from OpenAlex's whole-history rankings, so it read DQN's age and
        sized for landmarks spanning decades that a ceiling-truncated pool doesn't
        have (63 predicted, 29 admitted). The live path now **selects from the pool
        it already holds** (`budget.density_selection`) instead of predicting; the
        model still serves the ranked paths (OpenAlex, corpus), where it's valid.
      - **A count can't express the answer.** The density rule is a *prefix* — one
        dense year ends the walk — so 2020 filling at rank 29 stranded 2024–2025
        entirely, leaving an 18-month hole before the Latest frontier. The
        selection **bands the ranking per year** (≤`DENSITY_CAP` each, skip the
        full ones): 84 landmarks across 2019–2025, same "no year over the cap"
        guarantee, no hole. It's the local equivalent of OpenAlex's per-year query
        bands — S2's `/citations` has no year filter, so it happens over the
        ranking. `density_budget` stays as the model's training label (a regression
        label has to be a scalar) and moved into `services/graph/budget.py` beside
        the features, with `ml_pipelines/cite_budget` importing both back.
      - **Date-poor papers got a guaranteed quota.** Undated citers are dropped
        rather than bucketed, `_is_latest`/`_latest_order` fall back to `year` when
        S2 gives no date (a post-cutoff year is frontier, not history), and
        Timeline filters undated papers out of the view. Killed both vertical
        lines. Result on DQN: 84 landmarks, 2019–2025, led by CQL, Decision
        Transformer, Dota 2. *Still ceiling-bound:* 2013–2018 (AlphaGo, A3C,
        Rainbow) is unreachable live at any page count — the corpus's job.

- [x] **Phase 2 — provider choice extended to search + detail** *(v5.1.0)* —
      v5.0.0's selector governed the *graph build only*; now picking **OpenAlex**
      is coherent end-to-end. **Seed search** has an OpenAlex path
      (`openalex.search_papers` — `search=` relevance over title/abstract/fulltext,
      year window as `from/to_publication_date`), with **provider-aware copy**
      (the hit list reads "Searching **OpenAlex**…" / "From **OpenAlex**"), and the
      local cache search already scoped per provider (v5.0.0). **Detail hydration**
      comes from the graph's provider (`openalex.get_paper` — abstract from the
      inverted index, **topic tags** from `topics`, no TL;DR so the panel shows the
      abstract; the panel's field-tag heading is provider-aware); OpenAlex nodes
      hydrate **by their node id** (the reliable `DOI:`/`W…` form — a bare arXiv id
      can miss a published paper's canonical OA record). **Field filter** is now a
      real, per-provider control: a new **OpenAlex field taxonomy** (`openalex.vocab`,
      the 26 top-level fields) served by `/api/taxonomy/openalex` in a unified
      `{id, name}` shape (S2's picker adopts it too), the picker refetches per
      provider, and OA search filters by `topics.field.id`. **The `arxiv` taxonomy
      provider was retired** (dead — it fed the long-gone arXiv-category search
      filter; `arxiv.vocab.groups()`/`valid_codes()` deleted, `name_for` kept for
      the detail-panel tags). *Deferred (its own ticket below): making the
      researcher's `expand_node`/`search_papers` tools provider-aware — still
      S2-only.* *(Patrick's asks incl. the OA field taxonomy + arxiv-taxonomy
      removal; browser-tested 2026-07-13.)*
- [x] **Provider-aware researcher tools** *(v5.2.0)* — the Q&A researcher's
      `expand_node` (references/citations/similar hops), `search_papers`, and its
      lazy detail hydration now follow the **selected graph provider** instead of
      always hitting S2 — so an OpenAlex graph stays OpenAlex end to end (no more
      S2-paperId nodes pulled onto an OpenAlex graph). `agents/traversal.py`'s
      `neighbors`/`search` branch per provider (OpenAlex resolves the node id →
      work, then `cited_by:`/`cites:`; the **similar** hop uses OpenAlex
      **`related_works`** — its concept/citation-overlap neighbors, weaker than
      S2's SPECTER2 but the closest analogue, chosen over a graceful degrade).
      Provider is in the traversal cache keys and threads
      `route → orchestrator.run → researcher.answer → ResearcherDeps.provider →
      the tools`; the frontend sends `provider` on `/api/ask`. *(Patrick's ask;
      browser-tested 2026-07-13.)*
- [x] **Phase 3 — S2 citations corpus (the real Field-Landmarks fix for S2)**
      *(v5.4.0)* — option **(b)** from `docs/citation-coverage.md`, shipped as a
      corpus-**optional** pipeline in `integrations/semantic_scholar/corpus/`. The
      bulk **`citations`** (2.4B edges, ~255GB) + **`papers`** (200M, ~45GB)
      Datasets releases are downloaded (resumable, checkpointed, signed-URL-expiry
      aware) and ingested via **DuckDB → Parquet**: papers projected + arXiv-indexed,
      citations **hash-partitioned on `citedcorpusid`** so a single seed's citer
      lookup reads ~1/1024 of the edge list. The app queries its own copy through a
      small **`CitationSource`** seam (`landmark_citers`/`latest_citers`) — a
      **`DuckDBCitationSource`** now, the **Athena-over-S3** impl (the AWS Airflow
      endgame) later behind the same two methods. `build.py::_traverse_s2` prefers
      the corpus (landmarks **citation-sorted across all history** — the ranking the
      live ~10k-offset endpoint can't give) and falls back to the recency-biased
      live path when the corpus is absent or can't resolve the seed. Operator
      workflow via the **`astronaut corpus`** CLI (`status`/`download`/`ingest`/`activate`);
      corpus root is `config.storage.s2_corpus_dir` (gitignored, outside the repo).
      Which path served a build is on `Graph.citation_source` and surfaced in the UI
      (the Field-Landmarks note reads "offline citations corpus" vs the live caveat),
      plus a DEBUG build log. *(Patrick's plan, filed 2026-07-13; shipped 2026-07-15.)*
- [x] **Corpus ingest made viable — the partition-limit fix + a split parquet root**
      *(v5.6.0 — minor)*. Ingesting the first full release surfaced two things. The
      **bug**: DuckDB's `partitioned_write_max_open_files` defaults to **100** while
      we partition into **1024** buckets, so it cycled partitions open/closed and —
      Parquet being unappendable once closed — started a *new file* each time. One
      shard → ~21k files at **3.5 KB** (nearly all footer), ~8M projected for the
      release; file *creation*, not throughput, was the bottleneck (2.8 min/shard,
      ~18h projected; listing the output dir timed out). `_connect()` now raises the
      limit past `NBUCKETS` and stops pinning `threads=8`/`memory_limit=8GB` *below*
      DuckDB's own machine-sized defaults (16 / 25 GiB), which its docstring already
      claimed it wanted. Measured: **1024 files/shard, one per bucket, at 61 KB.**
      The **design point**: `raw/` is ~400 GB read exactly once, sequentially (fine
      on a spinning disk), while the Parquet is the queried working set and takes
      the ~400k partitioned writes — 20.6s/shard on NVMe vs 98.2s on an SMR HDD. New
      optional **`config.storage.s2_corpus_parquet_dir`** puts the halves on
      different drives (null = today's layout, and the right answer once one fast
      drive holds everything); `paths.release_paths()` wires both roots so a
      hand-built `ReleasePaths` can't silently ignore the split, and `corpus status`
      prints both. Full stories in **Bugs**; the residual O(n²) scaling and the
      `activate`-only-checks-papers hole are filed in the OnePager Backlog. *(Found while ingesting
      the 2026-07-07 release, 2026-07-15.)*
- [x] **Corpus citers deduped — S2 ships every edge twice** *(v5.6.1 — patch)*.
      The `2026-07-07` citations release is **two overlapping export batches** (240
      shards `…_00151_3g69z_…` + 150 `…_00016_bxc9g_…`, exactly as S2's API lists
      them): 5.1B rows for ~2.7B distinct edges. So `landmark_citers(limit=63)`
      counted **rows, not papers**, and DQN's 63-landmark budget bought ~32 — the
      right papers, half the graph. `source._citers` now groups by `citingcorpusid`
      before the join and the limit, `bool_or`-ing `isinfluential` (the batches
      disagree). Can't be done at ingest: a duplicate pair spans two shards, so a
      per-shard `DISTINCT` never sees both copies. The synthetic fixture now ships an
      overlapping second batch the way S2 does, so the plain landmark assertions fail
      if the dedupe is removed. Full story in **Bugs → Upstream**. *(Found right after
      the first full corpus went live, 2026-07-16.)*
- [x] **The corpus's two roots, named for what they hold** *(v5.7.0 — minor;
      **breaking config change**)*. v5.6.0's split bolted a second path onto a flat
      key: `s2_corpus_dir` + `s2_corpus_parquet_dir`. The first name stopped being
      true the moment the second existed — it reads "the corpus root" but meant
      "wherever the shards live, plus the pointer", with the Parquet a bolt-on.
      Now they're peers under one group, each named for its contents:
      ```json
      "storage": { "s2": { "raw": "E:\\s2corpus", "parquet": "D:\\s2corpus" } }
      ```
      matching how `providers.s2` / `llm.providers` already group. **`CURRENT` moved
      to the parquet root** — it names an *ingested* release, so it belongs beside
      the data it points at, and the payoff is real: the parquet root is now the
      app's **only serving dependency**, so shards can be deleted (or their drive
      pulled) and graph builds carry on. Previously serving needed both drives just
      to read a one-line pointer. `download.json` likewise sits with the shards it
      tracks. `paths` gains `raw_root()`/`parquet_root()`; `ReleasePaths` takes both
      and **raises** on an unconfigured half rather than defaulting to the other —
      silently defaulting is how Parquet once got written to a drive nobody asked
      for. `corpus status` prints both roots and a per-release `shards=` column, so
      "downloaded but not ingested" and "ingested, shards deleted" are both legible.
      **Breaking:** an old `config.json` fails validation loudly (`extra="forbid"`)
      rather than silently losing the corpus — the right trade. *(Patrick's call on
      the shape, 2026-07-16.)*
- [x] **Duplicate nodes for the same paper (cross-source identity)**
      *(v4.5.1)* — Patrick's browser observation: seeding on DQN showed two
      instances of "Continuous control with deep RL". Investigation found it
      was actually **three** (an OpenAlex `ARXIV:` citer + an OpenAlex
      `DOI:` citer from a duplicate work + an S2-paperId similar hit), and
      24/11/43/30 duplicate-title groups across the four cached graphs. Fix:
      **node identity resolves through the arXiv id** in
      `build.py::add_neighbor` — the one id both sources agree on — with
      `add_neighbor` returning the canonical id for edges, later sightings
      upgrading fields they know better (`_upgrade_node`: max
      `citation_count`, since S2's counts are far more complete; fill-if-None
      for summary/date fields), `add_edge` skipping self-loops + duplicate
      `(source, target, type)` triples, ranks staying compact, and `counts`
      becoming post-dedupe edge counts. The seed registers its own arXiv id,
      so a citer that IS the seed under another id merges instead of
      self-looping. Known residual (deliberate): a journal-DOI record vs.
      its preprint twin where neither carries the arXiv id can't merge —
      title matching was rejected as too risky (same-title distinct papers
      exist, e.g. Living Reviews editions). Two pinned tests. *(From the
      `todos.md` inbox, 2026-07-10.)*
- [x] **Verify slider reveal order is most-cited-first** *(2026-07-10 —
      verified correct, no fix needed)* — audited all four cached graph
      snapshots (DQN, Attention, QMIX, Hawking; up to 500 edges/relation):
      **references and Field Landmarks reveal perfectly most-cited-first**
      (zero rank inversions everywhere), **Latest Publications is perfectly
      date-ascending** (the v4.1.0 oldest-first reveal, zero inversions),
      and **Similar reveals by S2 similarity** — not citations — which is
      that relation's intended semantics (most-similar first); Patrick
      accepted this as correct. *(From the `todos.md` inbox, 2026-07-09.)*
- [x] **Prune ghost similar papers (no citations AND no publication history)**
      *(v4.10.2)* — S2 recommendations that carry **zero citations AND no
      year/date** are unverifiable noise, so they're dropped from the *similar*
      relation at build time (`build._is_ghost_similar`, in the recommendation
      loop) — before the node and before the `similar` count, so the slider's
      pool stays honest. Both conditions are required (any citations, or any
      year/`pub_date`, keeps the paper); the prune is scoped to `similar` only,
      never to a verified reference/citation/latest link. Pinned by a
      boundary-case unit test on the helper plus a build-level test that a ghost
      is dropped while a cited-but-dateless and a dated-but-uncited
      recommendation stay. *(From the `todos.md` inbox, 2026-07-10.)*

### Saved sessions & workspaces

- [x] **Skylab stage 5: cells by id**
      *(v9.52.1; Patrick, 2026-12-15)* — the gap stage 5 left open: Nova's
      edits, runs and chips named cells by number, so a cell the reader
      added or deleted while Nova worked moved where its work landed.
      - **Every cell Nova sees carries its nbformat id**
        (`NotebookCell.id`, from `context.skylab_kernel`); one Nova adds
        gets a fresh id from the server, which the notebook gives the new
        cell (unless taken) so Nova's later runs of it find it.
      - **`CellRun`, `CellEdit` and both chips carry `cell_id`**, an insert
        also `after_id` (the cell it follows, "" for first). The notebook
        (`showNovaRun`, `applyNovaEdit`, `revealCell`) finds cells by id and
        falls back to the number only when there's none: a notebook that
        sent no ids, or a chip saved before this.
      - The model still numbers cells in its own copy; the numbers are only
        its view.
      - **Caught at handoff:** an insert after a cell with no id sent
        `after_id = ""`, which reads as "first"; it now sends none, so the
        number decides.

- [x] **Skylab stage 5, step 4: Keep all / Revert all**
      *(v9.44.0; Patrick, 2026-12-11)* — the review shape decision 1(a)
      settled for Autonomous (2026-12-09): edits land as Nova works, each on
      Undo, and the answer ends with one review.
      - **What's reviewed:** every cell an Autonomous answer rewrote, added
        or ran. The notebook's session keeps each one as it was before the
        answer first touched it (`autonomousCells`); an accepted proposal
        isn't reviewed again, since accepting it was the review.
      - **When it shows:** once the answer ends, "Nova changed N cells ·
        Keep all · Revert all", over the notebook's cells and under Nova's
        chat (`skylab/NovaReview`), with a purple edge on each changed cell.
        Answers asked before deciding join the same review.
      - **Revert all** restores the cells, code and outputs, and removes the
        ones Nova added, as one Undo step. The kernel can't be put back, so
        when Nova had run cells a note says the kernel still holds what they
        ran, with Restart: the catch the OnePager named.
      - Held in memory with the session, so a page reload drops it.

- [x] **Skylab stage 5, step 2: runs outlive the view**
      *(v9.43.0; Patrick, 2026-12-10)* — the pinned ask (2026-12-07), a
      "Running" spinner on Skylab's card, needed runs that survive leaving
      the notebook, and so did Nova's.
      - **A session per notebook** (`skylab/notebook/session.ts`): its cells,
        kernel, run queue and saving moved out of `NotebookEditor`, which is
        now a view of it. Closing Skylab or opening another file no longer
        stops a run or drops its outputs; reopening shows what streamed
        meanwhile, and re-reads the disk only when nothing in memory is
        newer. Saving became the `Autosaver` class so it needs no component.
      - **Kernels stay until the tab closes** (Patrick's pick, as in
        Jupyter), so a model trained while the reader was elsewhere is still
        there. The Trash and Restart still end one.
      - **Nova's runs and Autonomous edits land in the session**, on screen
        or not, and an Autonomous answer holds the notebook "running" for its
        whole length (Patrick: nothing spun while Nova worked between cells).
      - **"Running…" in three places:** the paper's Skylab card; the rail's
        Skylab item, as a pill like the card's (spinner in the beaker's place
        when folded), naming the notebooks in its tooltip; and the file tree,
        a purple spinner left of a running notebook's icon and after a folded
        folder's name. Patrick asked for the latter two at review: a run
        started from the rail can land the reader on another paper's page,
        and the card alone doesn't say which notebook.
      - **Found along the way:** an empty notebook refused every Nova insert
        (`insert_cell` took no `after=0`), so Nova described the code in prose
        and its blocks came up as Accept/Reject in Autonomous; and Nova's
        "Talk in" picker was locked while Skylab stood over a chat shown full
        screen (see `docs/bugs.md`).

- [x] **Skylab stage 5, step 3: the run mode switch and budgets**
      *(v9.42.0; Patrick, 2026-12-09)* — taken before step 2 because the
      browser flag was what Patrick couldn't find.
      - **The switch:** ▷ in Nova's bar beside Model and 📚 while a notebook
        is open, or **Shift+Tab** in the question box (Patrick's idea, as in
        Claude Code). Two modes: **Accept edits** (the default; called *Ask
        before running* until Patrick renamed it) and **Autonomous**. The
        line over the bar names the mode; the notebook's header wears a pill,
        grey "Nova: Accept edits" or amber "Nova: Autonomous" (Patrick: a
        pill for both, the quiet one not alarming).
      - **The budget, per request** (Autonomous only): cell runs (20), tries
        per cell (3) and minutes per answer (10). When one runs out Nova
        stops and says which, what it last saw and what it would try next.
        The minutes replace the spike's 120 s per cell; edits scale with the
        runs. The fields kept snapping back to their first digit while
        typed (bound to the clamped value); they now keep a draft, take
        digits only (no 0, no minus) and keep their steppers.
      - **A warning** in Autonomous that Nova's code runs with the reader's
        permissions; the OnePager's stage 7 says to remove it when the
        Docker sandbox lands (Patrick).
      - Kept in this browser; no Settings › Skylab default, since the
        switch remembers. The spike's flag is read once and dropped.

- [x] **Skylab stage 5, step 1: Nova edits the notebook as it goes**
      *(v9.38.0; Patrick, 2026-12-09)* — in the Autonomous run mode, Nova
      changes the notebook itself instead of proposing fenced blocks. Asked
      how its edits should show in the chat, Patrick picked **chips, no
      code**: the code lives only in the notebook.
      - **Two tools** (`researcher/running.py`): `write_cell` replaces a
        cell's source and `insert_cell` adds a code or Markdown cell after
        another, up to 30 edits an answer. They edit the researcher's own
        copy of the notebook (`NotebookCell`s), so `run_cell` runs what Nova
        just wrote: write, run, read the traceback, fix, run again.
      - **Each edit lands at once** (`CellEdit` → `applyNovaEdit`), on the
        notebook's Undo, with a step chip: "✎ Edited cell 3 of dqn.ipynb ·
        updated" or "✎ Added cell 4 … · new", the blue word opening the cell.
        The run chip's outcomes became "success" and "error" (Patrick, over
        "ran" and "raised an error").
      - **The Skylab prompt splits by mode**: Ask keeps the proposal
        instructions word for word; Autonomous says to use the tools, write
        an explanation cell before each code cell, and retry a failing cell
        a few times before saying what's wrong.
      - **Known gap:** cells are referred to by number, so cells the reader
        adds or deletes during an answer make Nova's numbers drift; the fix
        (refer by id) is the same one the chips need.

- [x] **Skylab stage 5's spike: Nova runs a notebook's cells**
      *(v9.36.0; Patrick, 2026-12-07 to 2026-12-09)* — the first build step
      of stage 5 ("Nova implements a paper: Nova runs what it writes"), after
      its four decisions were settled with Patrick (recorded in the
      OnePager's stage 5 entry: the run mode picks the review shape; Ask
      before running is the default; budgets are a control per request; Run
      with limits waits for stage 7's Docker sandbox).
      - **`run_cell`** (`researcher/running.py`) runs a code cell in the
        kernel the notebook's editor started, so it sees the reader's
        variables, and Nova reads back the output trimmed as the prompt trims
        a notebook. Offered only in the `autonomous` run mode with a kernel
        still running; until the mode switch exists, the mode is a browser
        flag (`localStorage['skylab.runMode'] = 'autonomous'`).
      - **Live output.** The model's stream is silent while a tool runs, so
        events a tool queued used to wait for it to finish. `streams.drive`
        gained a heartbeat (`TICK`), and the researcher drains on it; a test
        fails if the heartbeat goes. The notebook shows Nova's run as it shows
        the reader's own (`showRun`, shared): the `[*]`, outputs streaming in.
      - **A "▶ Ran cell 7 of dqn.ipynb" chip** in the answer's steps, running
        then ran or raised; its blue outcome opens the notebook scrolled to
        that cell, lit a moment (Patrick: only the blue text, as on the other
        chips).
      - **Two bugs the browser test found, both older than the spike** (see
        `docs/bugs.md`): a notebook with a big saved output read as empty to
        Nova (since v9.21.0), and the general chat's look-before-you-answer
        guard forced library and web searches on every Skylab answer.

- [x] **Skylab: Undo and Redo, the whole notebook's** *(v9.25.0; Patrick,
      2026-12-04)* — Patrick asked for Undo/Redo buttons and shortcuts in
      Skylab's editor. Each cell had CodeMirror's own Cmd-Z, but only for its
      text: a deleted cell, a move or a Clear outputs couldn't come back.
      Asked whether Undo should be the notebook's or just the focused text's,
      he picked **the whole notebook's**: one history (`notebook/history.ts`)
      behind the header's Undo and Redo, Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z (or
      Ctrl+Y) in a cell, and the same keys on the page while the notebook is
      on screen. It takes back typing (a burst joins one step), adding,
      deleting, moving, a type change, Clear outputs, and Nova's accepted
      change. Cells keep no history of their own any more, or two would fight
      over Cmd-Z; text put back flows into a cell's editor as the smallest
      change. **Running isn't a step**: a cell's outputs go back with a step
      only while they're still the ones it left, so undoing typing after a
      run keeps the new output. Notes got the buttons too, over CodeMirror's
      own history. **Icons:** the ↶ ↷ text glyphs read as hooks (Patrick), so
      they're circular line arrows, and Restart's ↻, now too close to Redo,
      became PyCharm's restart, an open arc with an outlined stop square in its
      gap (from Patrick's reference). **Alongside, a blank video:** the DQN
      notebook's lander animation was Matplotlib's `to_jshtml()`, a JavaScript
      player, and Skylab's HTML outputs run with scripts off. Offered an
      isolated script frame, Patrick kept scripts off: the notebook now makes
      a GIF with Pillow, which Skylab already plays, and an embedded
      `IPython.display.Video` plays in a `<video>` of the app's own (in the
      sandboxed frame it was measured before it loaded, a sliver).

- [x] **Skylab, stage 4: Nova in Skylab** *(v9.23.0; Patrick, 2026-12-03 to
      12-04)* — Nova docks beside the open note or notebook and reads it,
      with the paper its folder belongs to. Planned as a dock plus "Fix with
      Nova"; a long round of testing grew it into Nova's working shape in a
      notebook. His three picks up front: the exploration's own chats, the
      change shown before it's made, and notes as well as notebooks.
      - **Nova beside Skylab.** Skylab now sits in the shell's body, so
        Nova docks beside it like any view; its astronaut floats bottom-right
        while closed. Questions are tagged **`file › Skylab`** (a click
        reopens the file) and never placed elsewhere by the router. Nova
        reads the file as it stands, unsaved edits included: a notebook cell
        by cell, outputs trimmed, errors whole, plots named, the cell in
        focus marked.
      - **The paper first.** A file in a paper's folder brings the paper (the
        Reader's structured text, by arXiv id, which the paper card now
        records); the answer opens with a **📖 Read** step, and searching the
        web or library is the exception. Nova first ran both searches on
        every question, even an install error.
      - **Changes are proposals, as Windsurf does them.** Nova labels each
        block with where it goes (`python cell=3`, `python new after=7`,
        `markdown new`, a note's `markdown append` / `markdown note`); each
        is proposed **the moment its fence closes**, inline: a changed cell's
        red and green in place of its editor, a new cell layered like one
        (the header across, the code past the gutter, the + and − in the
        margin). **Accept** / **Reject** there and under the answer (with
        **Show**), Accept all / Reject all over the file and under the chat,
        **Undo** after. A first take had a preview dialog and an Ask first /
        Automatic setting; Patrick dropped the setting, since a change should
        always be accepted. Running cells stays stage 5's.
      - **A notebook that explains itself.** Nova puts a Markdown cell before
        each code cell (what it does, the section and equation, the names'
        mapping to the paper's symbols), places new cells by the notebook's
        flow (the end, by default), and isn't held to the chat's brevity for
        code: under it, asked to implement SAC, it stopped mid-cell.
      - **Places in the paper are links.** "Section 4.2", "Eq. (5)",
        "Figure 3", "Algorithm 1" (and Nova's own links to the paper online)
        open the paper's Reader there, in Nova's answers and in the
        notebook's own Markdown; other links open in a new tab. The paper's
        thread is resumed in the folder's own exploration, or opened new;
        Skylab's header, rail item and card say **Opening … in the Reader**
        meanwhile; the Reader shows **Back to Skylab** where the link landed,
        which puts back what was under Skylab.
      - **Files that move.** A notebook made beside a paper carries it in its
        own metadata, so it keeps its paper wherever it goes; renaming or
        moving a file in Skylab carries the chats asked beside it, in every
        exploration. A file's chats in another exploration are pointed to
        under Nova's header, the file itself says which exploration it was
        created in, and following either opens Nova on the file's chat. The rare cases are written down in
        `frontend/src/skylab/README.md`.
      - **Polish along the way:** the open file's path as one breadcrumb in
        Skylab's header with a copy button; Settings gets a **Skylab**
        section, the folder's default written out, and "Open notebooks with"
        as a list editor in which found IDEs are removable defaults
        (`skylab.hidden_apps`); dismissable banners; a purple File Explorer
        folder (with ») on the folded file panel; notebook outputs play **GIF** and
        WebP (Patrick's trained CartPole agent).

- [x] **Skylab: a header and a file tree that fit any width** *(v9.20.1;
      Patrick, 2026-12-03)* — polish after v9.20.0.
      - **The notebook header collapses to icons.** Every action has one: ▶ ■ ↻,
        the broom, an arrow out of a box for "Open in…", and **`</>`** and
        **M↓** (the Markdown mark, Patrick's reference) to add a code or
        Markdown cell. A first cut put a "+" before those two, which Patrick
        called redundant. Below 860px of notebook width the labels drop and
        the tooltips stay. It's a container query on the notebook, so a
        docked panel narrowing it counts too.
      - **The file tree resizes and folds.** Drag its right edge, as with the
        app's other side panels (`useResizablePanel`, left-docked, 200–560px,
        width remembered). **«** at its foot, anchored right, folds it to a
        34px strip whose **»** opens it again, and a long drag does the same.
        Folding is **animated**: one panel whose width eases with the docked
        panels' timing, while its contents keep the open width in an inner
        layer, so they're clipped away and fade rather than reflowing.
      - **The new-item buttons never wrap.** They're **+ and an icon** with
        their word, and the words drop below 330px of panel. Patrick saw "+"
        stacked over "Note", and then "+ Folder" clipped at a first cutoff
        of 300px. As a backstop, the buttons may also shrink, their words
        trimming to "…".
      - **"Open in…" on Windows:** a custom command with a quoted part
        (`"C:\Program Files\…\edit.exe" {file}`) kept its quotes in
        Windows' split and never started. CI's Windows runner caught it after
        v9.20.0 shipped (`split_command`). The same runs fixed tests that
        assumed macOS (path separators; Reveal opens the folder on Linux)
        and a notebook test that read the editor before it had rendered on a
        slow runner.

- [x] **Skylab, stage 3: IDE intelligence in the notebook** *(v9.20.0;
      Patrick, 2026-12-03)* — the first gap Patrick found while testing
      stage 2 was that broken code wasn't underlined. Every piece is
      borrowed:
      - **Red squiggles: ruff**, over the whole notebook as an `.ipynb`, half
        a second after typing stops. It reads the notebook cell by cell as
        Python will run it, so a name from an earlier cell isn't "undefined"
        and `%pip` isn't a syntax error. It always runs `--isolated` with its
        rules spelled out: the first probe picked up this repo's own config
        and flagged import sorting. ruff numbers cells across all of them,
        Markdown included. Syntax errors and undefined names are red, the rest
        amber, and unused imports are off. ruff joined the `lab` extra
        (9 MB).
      - **Autocomplete and hover docs: the live kernel** (`complete_request`,
        `inspect_request`), so suggestions know the real variables. The
        kernel's reader thread now routes shell replies to whoever asked
        rather than dropping them all, and polls every 0.1s. A kernel busy
        running a cell answers nothing within 3s rather than freezing the
        editor.
      - **Open in…** lists **only the IDEs installed here** (Patrick, at
        review: a `vscode://` link on a machine without VS Code did nothing).
        VS Code, Cursor and PyCharm are found by app bundle on macOS
        (Spotlight alone missed both of Patrick's), and on Windows and Linux
        by PATH, then where their installers put them. PyCharm's Windows
        installer leaves the PATH alone, so Program Files and
        `%LOCALAPPDATA%\Programs` are searched, newest version first. Then
        come the reader's own apps (`skylab.open_with`, Settings → General →
        Open notebooks with, `Name: command` with `{file}`). The browser sends
        an app id only; commands come from config and run without a shell.
        Also in the menu: **Show in Finder / Explorer**, named for the machine
        the files are on, and **Copy Python path** for an IDE's interpreter.
      - **Polish at review:** every header button is one height (symbols and
        emoji had made some taller), and the broom is redrawn from Patrick's
        reference: upright on the 24-unit icon grid, turned 45°, and checked
        as a rendered image this time. It replaces v9.19.0's 🧹 stand-in.

      **Verified by** real ruff (`test_lint.py`), completion and docs against
      a real kernel, IDE detection with simulated macOS, Windows and Linux
      installs (`test_apps.py`), and the notebook's own tests (squiggles in the
      right cell, completion asking with the cell's code and cursor, the menu
      offering only what's found). Windows detection still wants a check on
      a real Windows machine.

- [x] **Skylab, stage 2: notebooks that run Python** *(v9.19.0; workshopped
      and tested with Patrick 2026-12-03)* — code and Markdown cells in an
      `.ipynb` beside the reader's notes, run by a real Jupyter kernel, in our
      own UI. **+ Notebook** in the tree, a folder's page and its ⋮.

      **The route, settled by a spike.** The filed plan was a headless
      `jupyter_server` the browser talks to over a websocket. The spike
      proved a simpler route instead: **the app drives each kernel through
      `jupyter_client` and the browser only talks to Flask**. A cell runs on a
      POST, and its output streams back over SSE as it happens. That means no
      second server, port, token, CORS or websocket: 10 MB against
      `jupyter_server`'s 30 MB, and the new **`lab` extra** (jupyter-client +
      uv) is 38 MB in all. A kernel started in 1.06s, interrupt and restart
      worked, and `kill -9` of the app took the kernel with it.

      **Patrick's four decisions.**
      1. That route.
      2. The notebooks' own Python, built by uv on first use in the data folder
         (ipykernel, numpy, matplotlib, pandas, about 160 MB) and never the
         app's venv, made with pip in it so `%pip install` works. Opening a
         notebook builds it automatically, saying so.
      3. One kernel per open notebook, stopped on close, on page close and at
         exit.
      4. The v1 scope, with HTML outputs in a sandboxed frame where scripts
         can't run, because an `.ipynb` someone sends you can carry one.

      **Running.** Shift+Enter (run and move on) and Cmd/Ctrl+Enter, Run all
      (stops at the first error), Interrupt (empties the queue), Restart, and
      clearing one cell's or every cell's output (🧹, at review). Outputs
      stream in `.ipynb` form: printed text, values, plots, HTML tables and
      ANSI-coloured tracebacks. They're saved with the notebook. The file
      round-trips the way Jupyter writes it, keeping whatever it doesn't use.
      A kernel found gone is replaced once, and the notebook says the old
      variables went with it.

      **Two bugs the real-kernel tests caught.** A restart called
      `jupyter_client`'s `wait_for_ready` while the iopub reader thread was
      also reading the socket, and ZeroMQ sockets aren't thread-safe, so the
      first run hung. Restart now stops the reader first. And a cell sent the
      instant a restart began vanished into the dying kernel. A gate now holds
      cells until the restart completes, a race a reader clicking Restart then
      Shift+Enter would have hit too.

      **Also:** the note editor's autosave and conflict handling moved into a
      shared `useAutosave`, so notebooks get the same never-over-an-edit-made-
      elsewhere saves. The cell tools are line icons (a trash can), apart from
      the 🧹 emoji, kept after a hand-drawn broom read oddly. The type picker
      fits the option it shows.

      **Settled while testing, filed in the OnePager:** keep Skylab light and
      leave heavy debugging to an IDE ("Open in VS Code / PyCharm"), with
      ruff squiggles and kernel autocomplete next. Then Nova docked in Skylab
      with "Fix with Nova", then Nova implementing a paper as a notebook,
      with three reader-chosen run modes. A visual debugger is a ticket.
      Swapping our UI for marimo or another library was weighed and set
      aside.

      **Verified by** real-kernel tests (`test_kernels.py`, launched from the
      app's own Python via the dev group's `ipykernel`; they need local
      ports, so they hang inside a sandbox that blocks them), the stubbed
      environment build, the routes' SSE over the real app, and
      `frontend/test/skylab/notebook/`. A live run built the real environment
      (8s with uv's cache), then ran a plot, a pandas table and `%pip`.

- [x] **Skylab: drag to move, and a folder found wherever it goes**
      *(v9.18.0; Patrick, 2026-12-03)* — the item stage 1 left open. Drag a
      note or folder onto a folder to move it there, or onto the tree's empty
      space for the top level. The folder a drop would land in glows purple,
      a drop on a file lands in that file's folder, and holding over a closed
      folder for 600ms springs it open. Nothing lights for a no-op or a folder
      into itself. As with a rename, the open note follows its file, and a
      save still waiting goes first (`POST /api/skylab/move`,
      `workspace.move`).

      **Moved folders are still found** (Patrick's pick over "a moved folder
      is yours now"): `locate` searches the whole tree for the ownership
      marker, breadth-first, never through a symlink, the shallowest copy
      winning if a folder was duplicated in Finder. Because the same paper
      can have a folder in several explorations, a paper's marker now names
      its exploration too; a v9.17.x marker without it is recognised where
      v9.17.x put it and upgraded there.

      A drop onto a taken name is refused with a line in the header for now.
      An overwrite prompt (Replace / Keep both) joined the app-wide Delete
      confirmation ticket under UI & rendering polish.

- [x] **Skylab: a way out of the editor, and a shorter button** *(v9.17.1;
      Patrick, 2026-12-03)* — two polish items from using stage 1. Once a
      note was open there was no way back to a folder's "+ New Note" page:
      clicking a folder only folded it. Now **clicking a folder closes the
      open note**, and **clicking the open note again closes it**, selecting
      its folder; its tooltip says "Close …" while it's open, and a save
      still waiting goes on the way out. The page's button said "+ New note
      in" and the folder's name, which for a paper's folder ran the width of
      the page; it says **+ New Note**, with the folder in its tooltip.

- [x] **Skylab, stage 1: notes as files on disk, a folder per exploration
      and paper** *(v9.17.0; workshopped with Patrick 2026-11-03 →
      2026-12-03)* — the first stage of the Lab (the OnePager's Skylab
      entry holds stages 2–6). One global place for the reader's notes, as
      plain Markdown files in a folder on their own machine:
      `~/Documents/Skylab` by default, `storage.skylab_dir` (Settings →
      General) to move it. Each exploration gets a folder and each paper a
      subfolder inside it.

      **The shape, settled before any code.** It is global, not per
      exploration: files and compute are separate layers, and later stages
      run every notebook in one compute instance. So Skylab sits in the
      rail's bottom group beside Library and Settings, as **a glowing
      neon-purple beaker** (`--skylab-ink`), named **Skylab**, Patrick's pick
      over Lab and Logbook. A **fifth card on the paper's card home** is a
      doorway, not a tool: it opens the same Skylab at the paper's folder,
      made the first time it's clicked (`POST /api/skylab/locate`).
      Skylab is a full-page view over the workspace, which stays mounted
      and hidden underneath (`.shell-body[hidden]`), so closing it lands
      where the reader was.

      **Files the reader owns.** `services/skylab/workspace.py` keeps every
      browser-named path inside the root: no `..`, absolute paths, hidden
      files, or symlinks out. A hidden `.skylab.json` marker, not the
      folder's name, ties a folder to its exploration or paper, so a rename
      in Finder doesn't lose it, and renaming an exploration in the app
      leaves its folder's name alone (Patrick). Saves are atomic. Delete
      goes to the **system Trash** via the new core dependency `send2trash`.

      **The editor.** CodeMirror 6, chosen over a textarea because stage 2's
      code cells need it, beside the chat's own Markdown + KaTeX preview.
      Notes autosave 700ms after typing stops. **A save never clobbers an
      edit made elsewhere**: it names the version it read, and if the file
      changed on disk a banner offers Keep this version or Load the one on
      disk. The first browser test raised that banner on every keystroke:
      the version, a 19-digit nanosecond time, crossed the wire as a JSON
      number and the browser rounded it past 2^53. It is now a string
      (`docs/bugs.md`).

      **At review** (Patrick): a Trash confirmation was tried twice, as a
      sentence with two buttons and then as the row itself, and dropped as
      awkward. The menu says **🗑 Delete** and acts at once, like the rail's
      own Delete, and a confirmation for every Delete in the app is filed
      under UI & rendering polish. Skylab's resting glow went to **every
      card on the card home**, each in its own accent, with the working
      ring kept over it.

      **Verified by** `test/curious_astronaut/services/skylab/` and
      `routes/test_skylab.py` (a real temporary root; the Trash stubbed),
      and `frontend/test/skylab/` (real CodeMirror in jsdom, with realistic
      19-digit versions), plus the card home's and the rail's tests.

- [x] **Opening an exploration leaves it in place; a question slides it to
      the top** *(v9.8.0; Patrick, 2026-10-31)* — clicking an exploration in
      the rail pulled it to the top of the list. The list sorts by
      `updated_at`, and every autosave moved it. Opening an exploration
      autosaves its view: the open thread, the Reader's page, the tool beside
      a paper. So just looking counted as working on it. Now `save_session`
      compares the stored conversation with the new one (`_conversation_of`:
      each thread's turns, in either blob shape). It keeps the old
      `updated_at` when they match, the same rule `rename_session` already
      followed. The blob is still written. A new chat with nothing said in it
      doesn't count. When the order does change, the row slides to its new
      place instead of jumping (`shell/useSlide.ts`, FLIP over `offsetTop`),
      its thread list with it, and the rows it passes move down. Reduced
      motion skips the slide (Patrick: "It should slide its way to the top").

- [x] **The Reader's PDF: the DOI and open landing pages tried too**
      *(v9.26.0; Patrick, 2026-12-04)* — two papers free on the web showed no
      PDF in the Reader: EDBT 2026's "Benchmarking Multi-Tenant Architectures
      in PostgreSQL" and CIDR 2005's "Automatic Performance Diagnosis and
      Tuning in Oracle". The downloader fetched both URLs fine; no source gave
      them. Semantic Scholar has no `openAccessPdf` for either; OpenAlex calls
      the EDBT paper open access but lists no `pdf_url`, while its DOI
      redirects straight to the PDF. So after the providers' PDF links the
      resolver now tries the landing pages of OpenAlex's open-access locations
      (`nodes.landing_urls`, through the renamed `pdf_candidates_for_doi`),
      then `https://doi.org/<doi>`. A paywalled publisher's DOI answers with a
      login page, and `fetch_pdf` now gives up at its first bytes (no `%PDF`)
      instead of downloading the page. The miss cache moved to
      `oa_pdf_miss:v2:` so earlier misses were retried at once. Patrick also
      asked whether switching provider retries an open Reader: no, the Reader
      asks the exploration's own provider, and an S2 graph already asks
      OpenAlex. **Not reached:** the CIDR paper has no DOI and OpenAlex's one
      link (wisc.edu) is a 403; dblp.org, which lists cidrdb.org's copy, turns
      automated clients away. A web search or a pasted link would cover it;
      Patrick chose the DOI fallback alone. See `docs/bugs.md` (Upstream).

- [x] **The Reader's PDF: every open copy tried, and no stale failures**
      *(v9.1.0; Patrick, 2026-10-30)* — "Benchmarking Table Extraction:
      Multimodal LLMs vs Traditional OCR" said *Not on arXiv* though its PDF
      is free on the ACL Anthology. Two fixes. **The Reader** kept a PDF's
      failure to open across papers, so after one paper with no PDF the next
      paper's PDF was never asked for (see docs/bugs.md); the PDF view now
      starts afresh with each paper. **The resolver** used to have one link
      per non-arXiv paper, the provider's `oa_pdf`, so a publisher link that
      answered with a login page left a paper unreadable while a repository
      held a free copy. `services/pdf/resolve.py` now lists **candidates**:
      the provider's link, then every PDF location OpenAlex lists for the
      paper's DOI (`openalex.pdf_urls_for_doi`, a free id lookup, whichever
      provider built the graph). It tries each until one downloads as a real
      PDF (`fetch_pdf`'s `%PDF` check rejects the login pages). A working link
      is cached a month; "no copy downloaded" is cached a day, and only when
      every source answered. Every node now carries its `doi` (S2's
      `externalIds.DOI`, OpenAlex's `doi`), and hydration primes the resolver
      with it. The empty state names the sources it asked. Unpaywall was built
      as a third source and removed before shipping: OpenAlex's locations
      largely repeat its data, and a source with no citation graph belongs in
      the Backlog's "Data providers without a citation graph" ticket, not
      bolted onto the PDF resolver (Patrick).

- [x] **Peer Reviews card — what did the field object to?** *(v8.52.0; ex
      "Criticism")* — a fourth card on
      the thread's card home, beside Citation Graph, Knowledge Graph and Reader:
      the paper's known weaknesses, each quoted from the later paper that
      raised it. Workshopped 2026-10-22 as a "Reviews" card built on
      OpenReview; prototyped and filed from `docs/brainstorm.md` 2026-10-24,
      when two findings flipped it to lead with the literature and keep
      OpenReview as an add-on.

      **Settled with Patrick 2026-10-25:** the name is **Peer Reviews** (the
      field reviewing the paper; v2's OpenReview reviews join under the same
      name, so the card's help text says where v1's critiques come from).
      v1 is as proposed below. The card **always shows**, with an honest
      empty state. The "review it yourself first" exercise is **not in v1**.
      The rest of this entry was written before those decisions.

      **Why not OpenReview first.** Public reviews exist mostly for recent
      ML: ICLR and TMLR publish them for every submission, NeurIPS for
      accepted papers only, ICML and ACL mostly not. Attention (NeurIPS 2017)
      and DQN predate it, and most journal papers have nothing. And as of
      2026-10-24 **guest reads are blocked**: title search (`notes/search`)
      still answers without login, but fetching a forum's reviews, or even
      one note by id, returns `403 ChallengeRequiredError` on both
      `api.openreview.net` and `api2.openreview.net`, presumably hardening
      after the November 2025 reviewer-identity leak. Whether a logged-in
      account gets past the challenge is **untested**; if it does, every user
      needs their own OpenReview login, the first required account for a core
      feature. Search hits can also be DBLP-imported records rather than the
      real review forum, so matching needs care. *(Sources:
      [NeurIPS 2021 policy](https://blog.neurips.cc/2021/04/09/neurips-2021-changes-to-the-review-process/),
      still in the
      [2025 reviewer guidelines](https://neurips.cc/Conferences/2025/ReviewerGuidelines);
      ~17 public accepted reviews per rejected one at NeurIPS 2024,
      [arXiv 2511.23439](https://arxiv.org/pdf/2511.23439); scores not
      comparable across areas, [arXiv 2607.27209](https://arxiv.org/pdf/2607.27209);
      ICLR's score reset, [response](https://blog.iclr.cc/?p=1063) and
      [retrospective](https://blog.iclr.cc/2026/03/31/a-retrospective-on-the);
      [OpenReview's incident analysis](https://openreview.net/forum/user%7Cinitial_analysis_of_openreview_api_security_incident).)*

      **The source: S2 citation contexts.** S2 returns the sentence in which
      a citing paper cites this one (`contexts`, plus `intents` labels that
      have no "disagrees" value and are often null). Nothing in `src/` reads
      them today. Measured 2026-10-24:
      - **Coverage is good for ML papers:** 54–84% of citers carry a
        sentence (Attention 54%, ResNet 62%, Adam 71%, BERT 72%, DDPM 73%,
        DQN 84%; first 1,000 citers each), against 29% across the whole
        corpus. Open access doesn't explain the gaps: closed-access citers
        had sentences *more* often. Cause unknown.
      - **Critique is rare:** about 4% of sentences, after a model judges
        them. Most citations are background ("we use Adam [23]").
      - **Which citers matters more than how many.** S2's citations
        endpoint returns **newest first** and can't sort; 99% of the 2–4k
        citers it would page through were from 2026, mostly uncited, and the
        card they produced was this month's passing mentions. Taking the
        **top 200 citers by their own citation count** instead (via the
        corpus) produced the field's real responses: Attention's quadratic
        cost quoted from *Linformer*, *FlashAttention-2* and *Code Llama*;
        better positional encodings from *Swin V2*, *BLOOM* and *BERT4Rec*;
        data hunger from *ViViT*. DDPM's slow sampling from *Latent
        Diffusion* and *Improved DDPM*; uncompetitive likelihoods; poor
        few-step sampling from *Diffusion Models Beat GANs*; the fixed
        variance from *Point-E*; 64-bit precision from *Variational
        Diffusion Models*.
      - **The critic is usually the fixer.** Linformer, FlashAttention,
        Improved DDPM and Latent Diffusion each name the weakness *and are
        its fix*. So the workshop's hardest part, "what happened next" (did
        later work fix, confirm or dismiss each concern?), mostly falls out
        of the quote's own source, which is already a Citation Graph node.

      **Proposed pipeline** (the prototype's, ~20–30s per paper): rank the
      citers by citation count → take the top ~200 with a sentence → a cheap
      model (`summarizer`) judges each sentence "critique of *this* paper or
      not" → a strong model (`researcher`) groups critiques into ≤8 themes,
      citing sentence ids → **code verifies every id** against the real
      sentences and drops any that don't match (none needed dropping in the
      prototype). A live-API run with a keyword pre-filter works as a
      fallback for papers outside the corpus, with the recency caveat shown.
      Known prompt weakness: critiques of a whole family ("autoregressive
      models are slow (Vaswani et al.; …)") slip through as critiques of the
      paper, and Attention's tail had single-paper themes that were barely
      critiques (an implementation note from *Sparse Transformers*).

      **The corpus needs the sentences.** Ranking citers needs the corpus
      (`_citers` already orders by citation count), but ingest keeps only 4
      of the raw citations dataset's 6 columns (`corpus/ingest.py:87`) and
      drops `contexts` and `intents`. The weekly diffs carry all 6, so the
      v8.36.0 refresh could keep a contexts table current. Sizes: all
      contexts are roughly 250 GB of text, an estimated 60–90 GB as Parquet
      (unmeasured), next to today's 34 GB citations table. Since the card
      only reads highly cited citers, a **contexts table restricted to
      edges whose citer has ≥ N citations** should be a small fraction of
      that; measuring it is the first build step. Until then **keep
      `releases/2026-10-06/raw/citations` (371 GB)**: it's the only local
      copy of the sentences. (Grepping it for two papers took 41 minutes,
      the argument for ingesting sentences rather than scanning on demand.
      Write one output per shard: 12 parallel `grep`s into one file spliced
      19% of lines.)

      **v1 (proposed):** the restricted contexts table at ingest and
      refresh; the pipeline above; the card showing themes, each with its
      best-cited quotes linking to the citing paper's node; an honest empty
      state for papers with too few cited citers (new papers: they have
      reviews but no literature yet).

      **v2:** OpenReview reviews and rebuttals on top, *if* a login gets past
      the challenge: the workshop's header (venue, decision, forum link),
      grouped reviewer concerns with quotes, the authors' answers. Scores
      low-key: they aren't comparable across areas, and ICLR 2026's public
      scores were reset to pre-rebuttal values after the leak. Journals that
      publish reviews (eLife, F1000, PeerJ, Nature's transparent peer
      review) after that. **Never** try to identify an anonymous reviewer;
      read only public notes, slowly, and cache them, since the 2025 incident
      was caused by scraping the API.

      **Open:**
      - Test whether a logged-in OpenReview account passes the challenge
        (one login + one forum request), to decide whether v2 exists.

      **Shipped (v8.52.0).** v1 as settled above, with N = 50 measured
      2026-10-25 (four random raw shards plus the real corpus: ~42 GB as
      shipped, ~23 GB deduplicated; every landmark measured keeps 100% of its
      top-200 citers, papers cited 500–2,000 times 85%). The corpus keeps the
      citing sentences in a `contexts` table beside `citations`
      (`corpus/contexts.py`): ingest builds it, a refresh carries it through
      the diffs, and `astronaut corpus contexts` backfilled the Mac's release
      in 55 minutes (24 GB). A `reviewer` orchestrator judges with the
      summarizer's model, groups with the researcher's, and code verifies
      every quoted id; `services/reviews` prefers the corpus's most-cited
      citers and falls back to S2's newest ~1,000, saying which. On the real
      corpus a card takes 22–25s (Attention: 690 sentences, 24 critiques; DDPM:
      975, 35, led by slow sampling from 10 papers) and the query ~1s.
      Patrick's review added: **Back to Peer Reviews** in the graph's ↑'s
      place, the card keeping its place; "Show in Citation Graph" adding a
      citer the graph's cut left out (6 of Attention's 13 quoted papers were
      in it) instead of greying out; **Back to top** shared with the Reader
      (`tools/ScrollNav`); a "Gather again" pill. Two bugs found on the way
      are in `docs/bugs.md` (the citation slider's floor, a live card cached
      for a month). Known for later: Attention's single-paper tail themes are
      often family critiques or noise; PDF-extraction artifacts ("(cid:15)",
      ligatures) reach quotes; OpenReview (v2) still waits on the login test.

- [x] **Criticism notes in the Reader** *(v8.54.0; Patrick, 2026-10-27)* —
      the Criticisms card's criticisms beside the passages they are about,
      in the Knowledge Graph notes' shape, in sage, labelled **Criticisms**
      (Patrick's review renamed it from "Criticised for"). Settled with
      Patrick: a note points at **the passage itself**, not the section's
      heading; notes show **only once a card has been gathered** (the Reader
      never starts the half-minute gather); a click opens **a card, then the
      criticism**.
      - **Pinned by the reviewer** (`POST /api/reviews/notes`,
        `services/reviews.notes`, `reviewer.place`): the researcher's model
        reads the paper's sections and the card's numbered criticisms and
        quotes the passage a criticism is about, and only one about something
        the paper says or does ("a wrong pin is worse than none"). Code keeps
        a pin only where its quote is that section's own words; at most two
        a criticism; cached with the card. On Attention's card: 3 of 8
        criticisms pinned to 4 passages in 3.2.3 and 3.5 (quadratic cost,
        positional encodings, no convolution), the MATH, BLEU and vision
        ones rightly left out, in ~12s.
      - **Tied to the passage**: the note finds its quote in its section and
        registers it (`noteAnchors`, `useMarginNotes`), so it sits level with
        the passage's first line, stacked with the Knowledge Graph notes, its
        curve from the gap beside the column. Hover lights the passage in
        sage. In the PDF view the server finds the quotes in the PDF's words
        (`/pdf-find`), so the text's pins serve both views.
      - **The card** (`CriticismCard`): number, headline, papers, summary,
        the top quote, and **Read in Criticisms**, which opens the card at
        that criticism (`criticisms/focus.ts`) with **Back to reading** in
        its ↑'s place — `ScrollNav` now draws the way back too, through a
        shared `tools/ReturnPill`.
      - The section reading both placers share moved to
        `services/reader/sections.py`.

- [x] **Criticisms: the card renamed, numbered, with the Reader's contents**
      *(v8.53.0; filed from `todos.md` 2026-10-27)* — three follow-ups to
      the Peer Reviews card above, shipped together.
      - **Renamed Criticisms** (Patrick, 2026-10-27), undoing the
        2026-10-25 call that named it Peer Reviews partly so OpenReview's
        reviews could share the name. Settled with Patrick: they will join
        **this** card at v2 (conference reviews are criticisms too). The
        rename reaches everything that says it — the card, its label, the
        tour, tooltips, **Back to Criticisms**, the frontend's files
        (`criticisms/Criticisms.tsx`), the backend's docstrings, log lines
        and CLI help, the READMEs — and stops at what would break saved
        state: the tool id `'reviews'`, `/api/reviews`, `services/reviews`
        and the `reviewer` agent, the month-long card cache and the tour's
        seen-flag keep the first name.
      - **Numbered**: each criticism's number in sage before its headline,
        so one can be named by it.
      - **A table of contents just like the Reader's** — literally: the
        Reader's contents rail moved out of `Reader.tsx` into a shared
        `contents/` package (`ContentsRail`, `useContentsRail`,
        `usePinnedEntry`, `contents.css`), which both now use, the host
        lending its accent (`--contents-ink`), entries and active entry. The
        card lists its criticisms by number, lights the one being read,
        jumps on a click, folds, drags and slides as the Reader's does, and
        remembers its state apart from the Reader's
        (`ca.criticismsContentsOpen` / `Width`). Drawn only when there are
        criticisms. The tour gained a Contents step.

- [x] **The Knowledge Graph pyramid, and a ring while a lesson is written**
      *(v8.42.0)* — a third view beside 2D and 3D (course controls → View →
      **Pyramid**) that stacks the course in rows: foundations at the bottom,
      the paper on top, syntheses between what they combine and what they
      build toward. Settled with Patrick at the start (2026-10-23): **a view
      of its own**, not a mode of the force view (rows stay put instead of
      drifting); **the whole course drawn, with the gap standing out**; and
      **rows by height above the foundations**, not by distance from the
      paper as the force view's rings count. The full design is in
      `frontend/src/knowledge/README.md` ("The pyramid"); the layout is pure
      functions in `knowledge/pyramid.ts`.

      - **What the reader knows changes how it's drawn, never where.** Known
        items are green as everywhere; what the course skips because
        something known needs it (`skippedItems`: out of `courseOrder`, not
        known) fades with the lines into it, so what still sits between the
        green and the paper stands out. The legend adds **Skipped**.
        Checking an item off never moves a node (a test pins it).
      - **Rows ordered so lines don't cross**: a few barycentre sweeps, the
        standard layered-graph step. The view is the 2D canvas keyed apart
        (`pyramid` prop), so clicks, focus, find, selection and the alt-drag
        box all carry over; `usePyramidForce` pulls each node to its spot.
      - **Browser round, Patrick's changes:** (1) a leaf needed only high up
        sat on the bottom row, its line running straight through the item
        between: a second pass now **raises every item to just under the
        lowest item that needs it**, and a line that must still span several
        rows **curves** (`pyramidCurve`). (2) **Dragging stays on**, as in the
        other views, in case a row is wrong; Release sends a node back. (3) A
        top-centre summary pill ("You know 4 · 7 to learn before the paper ·
        12 skipped") first collided with the shell's ↑, was moved under it,
        and then **came out**: the green and the fading already say it.
      - **A node whose lesson is being written wears the breakdown's
        spinning blue ring** (Patrick, same round, in every view). A lesson
        always kept streaming after the panel closed (`useLessons` never
        aborts one), but nothing on the graph showed it. One ring for both,
        since the panel says which is happening; a "How it fits in" rewrite
        rings too. It reads `writing`, not the drafts, so a lesson still
        streaming from before the tool was left keeps its ring.
      - **Left open:** whether the Connections card grows a tree to explore
        in place (Patrick's 2026-10-15 sketch) — not built here.

      **The ticket as it was filed** (a Phase 5 follow-up from 5b): a layered view with
        foundations at the bottom and the paper on top, each node placed by
        the depth of its prerequisite chain, shared nodes at their natural
        level. Patrick's picture from the synthesis workshop (2026-10-13):
        the paper's new idea on top, foundational knowledge at the bottom,
        and the syntheses (v8.23.0) between them, "putting the knowledge
        together". Kept separate from syntheses on purpose (Patrick: a
        later ticket). v8.23.0 went part of the way inside the force view:
        `hierarchyForce` draws concepts to rings by depth around the paper
        and each synthesis beside its parent (`frontend/src/knowledge/README.md`).
        Open: a third view beside force and 3D, or a mode of the force view;
        and whether the Connections card should grow a tree to explore in
        place (Patrick sketched one, 2026-10-15, and left it to this view).
        **Reframed 2026-10-20** (from the `todos.md` inbox): the ticket is
        about **assessing what the reader knows**. Take the nodes and concepts
        the reader has marked as known (the check-offs), and build the
        tree/pyramid from them, so the layout shows what the reader already
        has and what still sits between them and the paper. The layout above
        is how that assessment gets drawn, not the goal in itself.

- [x] **Reader card — how do I read it?** *(v8.37.0–v8.50.0; closed
      2026-12-05)* — a third card on the thread's
      card home, beside Citation Graph and Knowledge Graph, for reading the
      paper itself. Workshopped 2026-10-21 (filed from `docs/brainstorm.md`
      2026-10-23, decisions settled with Patrick the same day). It replaces
      two older items: the 2026-10-16 "paper-reader card" (a SpatialRead-style
      PDF viewer with "editing tools") and the vague "Show the paper inline on
      the card home" (2026-10-09).

      **The prior art is SpatialRead, and it changes what v1 leads with.**
      [SpatialRead](https://www.producthunt.com/products/spatialread) is a
      desktop paper reader: a PDF viewer where you highlight text and run
      Explain, Simplify or Expand on it, with your own API key or local
      Ollama, and screenshot analysis of figures. Its graph is built from
      *your own reading*. It's closed source and reportedly paid ($49–$99
      depending on the listing), and reportedly ships a "critical peer
      reviewer" agent, i.e. *generated* critique. So highlight-and-explain
      alone would be a free SpatialRead with less polish: still worth
      something by the reach rule, but v1 should **lead with what only
      Curious Astronaut can do**, connecting the text to structure the app
      already has:
      - `[23]` resolves to the **actual cited paper**, a real node in the
        Citation Graph, via S2.
      - Terms and per-section notes come from the paper's **Knowledge
        Graph** prerequisites, including what the reader has ticked off.
      - A guided read reuses the **lecturer**, the current paragraph
        highlighted the way Citation Graph nodes light up today.

      **The main technical fact: the full text we have today is flat.**
      `integrations/arxiv/fulltext.py` reduces ar5iv's HTML to plain text
      blocks: math survives as LaTeX, but `<cite>` and `<figure>` are dropped
      and section structure isn't kept. That's right for its job (model
      context), but a Reader needs sections, figures in place, and citation
      markers still tied to their bibliography entries. So the Reader's core
      is a **new structured parse beside the flat one**, not a reuse of it.
      `services/pdf/text.py` is flatter still.

      ```
      ┌ Reader: Attention Is All You Need ─────────────────────────┐
      │ Contents     │ 3.2 Scaled Dot-Product Attention            │ Teacher        │
      │ 1 Intro      │ We call our particular attention "Scaled    │ ▸ Before this  │
      │ 2 Background │ Dot-Product Attention" [Figure 2]…          │   section: you │
      │ 3 Model    ◂ │                                             │   need softmax │
      │   3.1        │   Attention(Q,K,V) = softmax(QKᵀ/√dₖ)V  [?] │   ✓ known      │
      │   3.2 ◂      │                                             │                │
      │ 4 Why self-  │ …additive attention [2] ← hover: Bahdanau   │ Ask about the  │
      │   attention  │   2014 · open in Citation Graph             │ selection…     │
      └──────────────┴─────────────────────────────────────────────┴────────────────┘
      ```

      **Settled decisions (Patrick, 2026-10-23):**
      1. **Text source: ar5iv first, PDF viewer as v2 fallback.** Structured
         ar5iv HTML gives real math, figures and citation links, but only
         for arXiv papers. A pdf.js viewer covers every open-access paper but
         can't practically link citations or terms. The fallback viewer is
         also what blocks "Click a library citation to open the source at
         that page", so building it unblocks that item too. (That item
         shipped in v8.51.0 without it, as a link opening the PDF in a new
         tab, the way a lesson image's credit does.) Constraints from
         [docs/pdf-mining.md](docs/pdf-mining.md): whole PDFs already sit on
         disk under `services/pdf`, PyMuPDF is the optional `pdf` extra (the
         card must degrade without it), and only open-access papers have a
         PDF at all.
      2. **Citation resolution:** ar5iv ties each marker to a bibliography
         entry; match that entry to S2's reference list by arXiv id or DOI
         first, title as fallback. Markers stay unlinked in the PDF fallback;
         proper PDF reference parsing needs something like GROBID (a heavy
         Java service), wrong for an easy install.
      3. **Reading at your own pace before a guided read.** A margin teacher
         that responds when you act ships first; the guided read (reusing
         the lecturer's beat format) comes later.

      **Reordered after the first browser round (Patrick, 2026-10-23).**
      Reading the text showed the AI tools and the PDF fallback matter more
      than first planned, so they move ahead of the citation hover card:
      1. ✓ **Shipped in v8.37.0**: structured ar5iv parse, the Reader card,
         reading view and table of contents, figures in the lightbox. The
         full story is in [docs/history.md](docs/history.md).
      2. ✓ **Shipped in v8.38.0**: the highlight menu in the Reader
         (Explain · Simplify · Chat) and the Reader Assistant beside it. No
         Expand (Patrick, 2026-10-24): in the Knowledge Graph it adds a
         concept, and the Reader has nothing to add one to until a
         SpatialRead-style canvas of ideas spun off the paper exists. The
         full story is in [docs/history.md](docs/history.md).
      3. ✓ **Shipped in v8.40.0**: the PDF view, with a Text / PDF switch,
         a table of contents (the PDF's bookmarks, else headings found in
         its text), and the highlight menu and Reader Assistant working on
         it. The full story is in [docs/history.md](docs/history.md). It
         also unblocked "Click a library citation to open the source at that
         page", which shipped in v8.51.0 as a new-tab link to the stored PDF
         rather than a page in this view.
      4. ✓ **Shipped in v8.43.0**: the citation cards. Hover a citation to
         preview the paper it cites, click to pin; Open, Read, Show in
         Citation Graph and Reference ↓. The full story is in
         [docs/history.md](docs/history.md).
      5. ✓ **Shipped in v8.44.0**: the Knowledge Graph notes, in the text
         and the PDF, with a concept card, a way back from the lesson to
         the paper, and the PDF's zoom. The full story is in
         [docs/history.md](docs/history.md).
      6. ✓ **Shipped in v8.45.0**: an answer lights up its passage, in the
         text and the PDF; in the PDF by where the highlight was, read and
         pictured by the server. The full story is in
         [docs/history.md](docs/history.md).
      7. ✓ **Shipped in v8.46.0**: ⌥-drag a box over the PDF to ask about
         an equation, a figure or a table, pictured for the model. The full
         story is in [docs/history.md](docs/history.md).
      8. ✓ **Shipped in v8.48.0**: the same ⌥-drag box in the text view,
         taking whole elements (an equation's LaTeX, a figure's image),
         and passages that cross views by the labels both share, with a
         note when part of one can't. The full story is in
         [docs/history.md](docs/history.md).
      9. ✓ **Shipped in v8.50.0**: the guided read, as **Give Lecture On
         Paper**: a lecture on the whole paper, each beat lighting its
         passage, also reachable by asking in the chat. The full story is
         in [docs/history.md](docs/history.md).

      Every planned stage has shipped. ~~A margin teacher you can ask about the
      selection~~ is crossed off (Patrick, 2026-10-25): both halves of its
      sketch shipped under other names, "before this section you need…" as
      the Knowledge Graph notes (v8.44.0) and "ask about the selection" as
      the highlight menu and the Reader Assistant (v8.38.0), with boxes and
      lit passages since (v8.45.0–v8.49.0). Still unbuilt, and not planned: a
      teacher that speaks unprompted, glossing the hard passages in the
      margin as you read.

      **Closed 2026-12-05 in a Backlog audit:** all nine stages shipped,
      each with its own entry below. Its two leftovers, links that run from
      the graphs back into the text and the shareable-snapshot licensing
      question, were re-filed in the OnePager as tickets of their own.

- [x] **The Reader card, stage 9: a lecture on the paper** *(v8.50.0)* —
      the guided read the Reader's plan always ended with, as **Give
      Lecture On Paper**: a red outlined button under the authors in the
      text view, and in the PDF a margin note by the title, shaped like a
      Knowledge Graph note in red. Always the **whole paper** (Patrick: a
      lecture on one section was dropped; the button is the paper's), in 8
      to 14 beats in the paper's own order.

      **A beat points at a passage, not papers.** The lecturer's sibling,
      `lecturer.guided_read`, shares its model and its streaming
      (`streamed_beats`, extracted from `lecture()`: a beat is sent the
      moment the next begins). Each beat carries the paper's exact words
      (`quote`) and, only when a figure, table or equation is the beat's
      subject, its label; a beat about a whole section names it, riding as
      a `§` label so both views light it whole. In the PDF a section runs
      from its heading to the next heading at its level in reading order,
      leaving out floats and page furniture (running headers, page numbers;
      `_section_places`). One place lights per beat: its labels if any, else
      its quote. The Reader **follows each beat as it arrives** while the
      reader is still on the latest one; **Back / Next** under the lecture
      step through it after, the active beat scrolling into view.

      **Both ways in** (Patrick): the button, or asking. `router/reading.py`
      sends a Reader message to the lecture or the answer, plain asks
      ("walk me through this paper") without a model, the rest on the
      summarizer's model, every failure answering (`POST /api/route_reader`,
      `POST /api/guide_reader`). The bubble says "Answered as a lecture". The
      student's Knowledge Graph check-offs go with it: known concepts are
      taken quickly, ones still being learned slowly.

      Also: the Reader's own button over the paper, the ↑ to the cards at the
      top and **Back to top** below (words alone; the icon only when narrow),
      replacing the contents panel's Back to top; citation cards in a dim
      blue outline, stronger when pinned or focused, as concept cards are in
      gold; and the Reader's box tests no longer flake under load
      ([docs/bugs.md](bugs.md)).

- [x] **The Reader card: polish after stage 8** *(v8.49.0)* — four things
      Patrick found reading:

      - **Scrolls that land.** Every scroll the Reader makes itself
        (contents, Reference ↓, figure and equation numbers, lit passages,
        PDF places) "often stops short". Measured on Attention: a jump to the
        Conclusion landed 1,000px short. Lazy figures showed as their bare
        20px mat until scrolled near, then grew; a smooth scroll had fixed
        its destination before they did. Figures now hold their declared
        size before they load (`reservedSize`), and every Reader scroll goes
        through `glide`, which measures its target again once it settles and
        goes the rest of the way, letting go if the reader scrolls
        ([docs/bugs.md](bugs.md)). After: 24px from the top, as aimed.
      - **The capsule's gap.** The folded zoom left an empty gap between
        the Text/PDF switch and the ⓘ in the text view; its edge is now a
        dim line, the same color open or folded.
      - **The reference stays marked.** Reference ↓ marks the entry it lands
        on in red until the reader presses anywhere or hits Esc, not for
        1.6s (`markLanded`).
      - **Back to reading from the Citation Graph.** A citation card's
        **Show in Citation Graph** leaves the way back, as a lesson opened
        from a concept card does (`ThreadRecord.returnTo`).

- [x] **The Reader card, stage 8: the box in the text, and passages that cross views** *(v8.48.0)* —
      the same ⌥-drag box as the PDF's (`useBoxDraw`, shared), over the
      text view. **Not a picture**: the text has nothing to recover, its
      equations already LaTeX, and screenshotting HTML is unreliable under
      KaTeX. The box **takes the whole elements it touches** and snaps to
      them (`textBox.ts`), each in its best form: an equation as its LaTeX,
      a table as its cells, **a figure as its actual image** with its
      caption. Figures were the gap, since an image can't be selected: the
      server fetches each through the figure proxy's allowlist and sends it
      as a PNG, SVG plots rendered by pymupdf (`services/reader/figures.py`;
      up to eight, as SAC's results figure is six panels). Tried live: the
      model read values off SAC's training curves.

      **Across the views, by label** (Patrick: "can one box map to the
      other view?"). Positions mean nothing across them; the labels both
      share do: "Figure 1", "Table 2", "Algorithm 1", "(6)". A question keeps
      them (`ChatMsg.labels`); the PDF finds a float by its mined region and
      an equation by its number's line in its own column
      (`label_places`, `labels_in`), the text an element by its tag. **What
      can't map is said**: a note over the controls, "Part of this passage
      isn't in the PDF · Show in text" (or the other way), for an
      unnumbered equation, a label one view lacks, or words found nowhere.
      Older questions read their labels off their own words. Tried live on
      SAC: equation (6) boxed in the text lit in the PDF, and an older
      question about equation (2) did too.

      Also: the AI's highlights are in **the Reader's red**, not gold, which
      the Knowledge Graph's notes use beside the text (Patrick); a ⓘ line
      for the text view's box; and arriving in the PDF lands once the
      pages' scale settles ([docs/bugs.md](bugs.md)).

- [x] **The Reader card, stage 7: a box over the PDF** *(v8.46.0)* —
      hold ⌥ (Alt) and drag over a PDF page to draw a box around what a text
      selection can't grab, an equation, a figure or a table, and ask about
      it from the same Explain · Simplify · Chat menu. A box is a place
      (v8.45.0), so it goes the way a highlight does: the server reads the
      words inside it (`passage_at`) for the question to quote ("the boxed
      area, pictured" when there are none, a figure), the model gets **a
      picture of it** (`render_places`), and the answer lights it.

      **⌥-drag only, no button** (Patrick): text selection stays the plain
      drag with no mode. Holding ⌥ turns the pointer over the pages into a
      crosshair, and **a ⓘ at the end of the Text/PDF capsule** sums up the
      controls (`ui/InfoTip`, as the 3D course explains its navigation),
      saying what fits the view; the tour, the assistant's tip and the PDF
      button's tooltip teach it too. A drag under 8px is a click; Esc, a
      click elsewhere or a menu choice lets the box go; its menu follows the
      page as it scrolls.

      Checked live by dispatching ⌥ mouse events over SAC's equation (1):
      box and "Boxed area" menu, no stray selection, Chat attaching the
      equation's glyphs. Along the way: margin notes no longer sit over
      their heading after the window narrows ([docs/bugs.md](bugs.md)).

      **Next**: the same ⌥-drag in the text view, snapping to whole
      elements, a figure sent as its image (OnePager).

- [x] **The Reader card, stage 6: an answer lights up its passage** *(v8.45.0)* —
      a Reader Assistant answer lights what it's about in the paper, as the
      Citation Graph's teacher glows the papers an answer cites. Patrick's
      picks (2026-10-24/25): **the answer stands for the passage it was asked
      about**, exactly as highlighted; the paper's words it quotes are
      underlined in gold in the answer, each lit on its own when clicked; an
      answer finishing lights in place, a click goes there, Esc or a new
      highlight puts it out, and so does clearing the chat; switching between
      the text and the PDF goes to what's lit.

      **Quotes**: the assistant wraps the paper's exact words in ⟦ ⟧
      (`READING_QUOTES`), rendered by `remarkQuote` as gold-underlined
      buttons. An answer to a typed question lights its quotes.

      **The text view** finds a passage by letters and digits (so spacing,
      case and punctuation don't matter), by its first and last five words
      when the middle slips, and a formula by the LaTeX KaTeX keeps beside
      it. It's lit as **boxes a line at a time** drawn behind the text
      (`boxesOf`): the CSS Custom Highlight API, the first build, painted
      each of KaTeX's spans on its own, and an equation lit as a patchwork.

      **The PDF view works in places, not text** (Patrick, 2026-10-25: "very
      noisy"). pdf.js's text layer is in the order the PDF was written, not
      read, so matching words in it lit stray bars. Now a highlight is sent
      as **where the drag began and ended**; the server takes every word
      between them in reading order from pymupdf (`services/pdf/passages.py`,
      `/pdf-passage`), across columns and pages, and returns them with their
      lines' rectangles. Those words are what the question quotes, the
      rectangles (`ChatMsg.places`) are what its answer lights as boxes, and
      the model gets **a picture of each column** of the passage with the
      question, so it reads an equation as typeset. Quotes, and passages
      asked in the text view, are found by the server in the PDF's words
      (`/pdf-find`), a part-formula by its glyphs. Debugged in the browser:
      the drag's own selection jumped because our copy of pdf.js's text-layer
      CSS lacked its `endOfContent` guard ([docs/bugs.md](bugs.md)).

      **Next**: drawing a box over an equation or figure to ask about it, on
      the same places (OnePager).

- [x] **The Reader card, stage 5: the Knowledge Graph notes** *(v8.44.0)* —
      once a paper's Knowledge Graph course exists, each section the course
      matters in gets a note: **Builds on** and its concepts, a green ✓ on the
      ones checked off, outlined in the Knowledge Graph's gold. Patrick's
      picks (2026-10-24): section notes in the margin, placed by one model
      call, a card in the Reader, and nothing at all without a course.

      **Placed by the tutor** (`POST /api/knowledge/place`, `tutor.place`):
      it reads the paper's sections to the contents' depth and names the
      sections each concept matters in, named or not; cached by the paper
      and the concepts, so only a change to the course asks again. Two fixes
      found by trying it on Attention: text under paragraph headings
      ("Encoder:") belongs to its subsection, or layer normalization was
      invisible; and the prompt asks for every concept at least once and
      rules out experiments that only vary a thing. After both, softmax and
      dot products landed in 3.2.1, layer normalization and residual
      connections in 3.1, label smoothing in 5.4.

      **The concept card**: why the course needs it, the opening of its
      lesson, **Mark as known** (the course's own check-off, animated), and
      **Read lesson in Knowledge Graph**. There the ↑ is replaced by **Back
      to reading**, and the Reader reopens where you left off, in either
      view, across reloads too (`ThreadRecord.returnTo`, `readerPlace`).

      **In the PDF too**: a paper with a text reuses its placement, each
      section matched to the PDF heading for it (by number, else title); a
      paper with only a PDF is placed in the PDF's own contents. Notes sit
      beside the page at the heading's height.

      **Shaped over six browser rounds** (Patrick): margin notes are stacked
      so none overlaps, show three concepts and "+N more", and ellipsize
      long names; each is tied to its heading by a curve, barely there
      until hovered, when it glows gold, routed in the text view along the
      heading's line and down the gap beside the column so it never crosses
      the text; one chip lights at a time; a note's order holds through
      check-offs (the teaching order prunes what a known item needs, which
      moved chips around). The PDF view gained **zoom**, − / % / + in one
      capsule with the Text/PDF switch, growing out of it on the way to the
      PDF; whatever changes the scale, the page you're reading stays put.

- [x] **The Reader card, stage 4: the citation cards** *(v8.43.0)* — a
      `[2]` in the Reader's text now opens a card on the paper it cites:
      title, authors · year · venue, citations and TL;DR. Hover previews it
      (after 250ms, so moving across the text doesn't flash cards), a click
      pins it (Patrick), and a pinned card stays through other hovers until
      its ×, Esc or a click elsewhere. Four ways on, all Patrick's picks:
      **Open** the paper as its own thread, **Read** it in its own Reader,
      **Show in Citation Graph** (this thread's graph selects and centres
      it, via `workspace.focusRequest`; greyed out when the built graph
      hasn't got it), and **Reference ↓**, the old click.

      **Matching** (`services/reader/citations.py`, `GET
      /api/paper/<id>/cited`): each bibliography entry against the thread
      provider's own reference list, by an arXiv id written in the entry,
      then the reference's whole title found in it, then (between what's
      left) a run of five or more shared words, for titles S2 files behind
      their proceedings ("Proceedings of the Twenty-Third AAAI Conference …
      Maximum Entropy Inverse Reinforcement Learning"). 39 of Attention's 40
      entries match (the miss isn't in S2's list at all) and all 36 of
      SAC's. On S2 the matches are hydrated in one batch, so a card opens
      complete; cached a day. Text view only: a PDF's citations are drawn
      text.

      Alongside: the last "Paper Graph"s in the docs and code comments
      became "Citation Graph" (its name since v8.16.0), and the Reader's
      stage 6 was filed: an assistant answer lighting up the passage it's
      about (Patrick).

- [x] **The Reader card, stage 3: the PDF view** *(v8.40.0)* — the paper's
      PDF in the Reader, drawn by pdf.js from the copy `services/pdf` already
      caches, served from our origin (`GET /api/paper/<ref>/pdf`). A **Text /
      PDF switch** sits under the paper, remembered per thread
      (`ThreadRecord.readerView`). A paper with no HTML render (Adam,
      1412.6980, which neither arXiv nor ar5iv could convert; open-access
      papers not on arXiv) opens in the PDF, with Text greyed out and a
      tooltip saying why (Patrick). Switching slides the arriving view in
      from its button's side, and the switch's thumb slides with it. Pages
      are sized up front, drawn near the view and never torn down, so a
      selection can't vanish under a redraw.

      **The AI tools work on it.** pdf.js's text layer keeps text
      selectable, so the highlight menu (Explain · Simplify · Chat) works
      as in the text view, quoting "page 3". The Reader Assistant reads the
      PDF's text page by page, the page in view first (`_pdf_context`; it
      needs the `pdf` extra and says so without it).

      **A table of contents for every PDF.** The PDF's own bookmarks when it
      has them (Attention has 22), else the section headings found in its
      text (`services/pdf/headings.py`), since many arXiv PDFs have none
      (Adam, SAC). A heading is a short, larger-or-bolder line that is
      numbered or a standard name (Abstract, References); the heuristic
      joins a number set apart from its title, spaces small caps, takes a
      wrapped heading's second line, and shows ALL CAPS in sentence case.
      It matched Attention's bookmarks exactly. Each entry knows how far down
      its page the heading sits, because papers often start two sections on
      one page: knowing only the page, a click on the SHARSA paper's "The
      curse of horizon in policy learning" landed on, and lit, "Horizon
      reduction makes RL scale better" below it (Patrick). A clicked entry
      now stays lit until you scroll by hand, in both views.

      **The contents' fold got smooth** (Patrick, both views): it slides by
      transform now, and the PDF pages resize once the width settles,
      keeping your place (`docs/bugs.md`).

- [x] **The Reader card, stage 2: the highlight menu and the Reader
      Assistant** *(v8.38.0)* — select text in the Reader for **Explain ·
      Simplify · Chat**. Explain and Simplify ask a new **Reader Assistant**
      about the passage ("Explain this passage from section 3.2, Attention:
      …"); Chat attaches it to the assistant's bar for a question of your
      own. No Expand: in the Knowledge Graph it adds a concept, and the
      Reader has no graph to add to (Patrick). The assistant docks on the
      right (the corner kept free for it), keeps its own chat
      (`<thread>:reader`, saved as `ThreadRecord.readerChat`), and answers
      through the graph-free researcher over the paper itself: the client
      sends only the arXiv id and the section in view, and
      `POST /api/ask_reader` lays the paper out from the cached document
      (the section in view whole, then the rest under 60,000 characters;
      most papers fit whole). It searches the library and the web, never
      the literature (Patrick's choice: paper + library + web).

      **Generalized rather than copied.** The Knowledge Graph's assistant
      became a shared panel and stream engine (`frontend/src/assistant/`),
      and both assistants are that one component with their own words and
      context; the course's messages are byte-for-byte unchanged. The
      highlight menu and its hook moved to `frontend/src/selection/`, the
      menu now taking each tool's actions. The side-chat tools are listed
      once in `store/chats` (`SIDE_CHAT_FIELDS`) and looped over by saving,
      seeding, summaries, the `@` list, the rail's working dot and deletion.

      **Math in a highlight**, shaped by four browser rounds (2026-10-24): a
      formula selected whole reads as its LaTeX, part of one as the glyphs
      plus the whole formula (`∇ϕ log πϕ (part of $…$)`); display mode is
      read from KaTeX's own MathML; a question bubble scrolls wide math
      inside itself. A highlighted equation used to lose its highlight the
      moment the menu appeared, which turned out to be React rewriting every
      KaTeX span on re-render; `notation/MathText`'s span is memoized now
      (`docs/bugs.md`). An enlarged figure also covers only the middle of the
      app now, never a docked assistant or the rail, in every tool
      (`figures/figureLayer`, `docs/bugs.md`).

      Filed alongside, to do another day: **one assistant across the tools,
      floating over the app** (Patrick's idea, with suggestions, in the
      OnePager's Larger phases). **Next in the Reader:** the PDF fallback
      viewer with the same AI tools.

- [x] **The Reader card, stage 1: the paper itself** *(v8.37.0)* — the third
      card on a paper's home, beside the Citation Graph and the Knowledge
      Graph. Workshopped 2026-10-21 in `docs/brainstorm.md`, filed and built
      2026-10-23. The Reader shows the paper from its ar5iv render: a contents
      panel that follows the reading, then the text with KaTeX equations
      (numbered), figures on a white mat that open in the shared lightbox,
      tables, algorithms with their line numbers and nesting, footnotes that
      open in place, and the references. A citation shows its entry on hover
      and jumps to it on click, and a figure or equation number jumps to its
      target. The backend (`integrations/arxiv/document.py`, `GET
      /api/paper/<ref>/document`) is a **second parse of ar5iv beside the
      flat full-text one**: it keeps sections, figures and every citation
      marker tied to its `bib.bibN` entry, which the later stages build on,
      and sends a JSON tree the frontend renders itself, so no third-party
      HTML is ever injected. When there's nothing to read the card says why:
      not on arXiv, no ar5iv render (with a link to the PDF), or ar5iv
      unreachable (with Try again).

      **Four browser rounds shaped it** (Patrick, 2026-10-23):
      - LaTeX that didn't typeset (`\resizebox` wrappers left in LaTeXML's
        `alttext`, `\nicefrac`) and algorithms that lost their indentation;
        both fixed in the parse, and the cache key carries a parse version so
        a fix reaches already-cached papers. See `docs/bugs.md`.
      - Figures enlarge in the same lightbox the assistants use.
      - The contents panel: first a `|←` button, which scrolled away with the
        list; then **drag to resize, drag well past the floor to fold it to a
        thin coral line, and only the line's bump reopens it**, so it never
        competes with the explorer rail's drag. Open, the same line runs down
        the panel's right edge with a `‹` bump that folds it with the docked
        panels' slide. It stays at every window width.
      - The way back to the cards: a ← was tried for the Reader alone, then
        for all three tools top-left; Patrick kept the centred ↑ for all
        three (`frontend/src/tools/README.md`).

      Also in this release: `/api/figure_proxy` responses are sandboxed
      (`docs/bugs.md`). **Next, in the OnePager's new order:** the selection
      menu (Explain · Simplify · Expand), then the PDF fallback viewer with
      the same AI tools, then citation hover cards, then Knowledge Graph notes
      in the margin.

- [x] **Switching the data source keeps the thread you're in** *(v8.28.1)*
      — from the `todos.md` inbox (2026-10-18): changing provider landed the
      reader in a new thread. A thread is keyed by provider + seed, so the
      switch found no thread for the new key and opened a twin, leaving the
      chats and course behind. Now `switchProvider` rebases the active paper
      thread (`explorations.threadRebased`): same id, title, chats and course;
      new identity, `data.provider`, `graph_ref`, card details, and the
      course's root paper id (lessons resolve the PDF by it). Patrick's shape
      for when the graph moves: "the citation graph can update when clicked
      on or if the user is already in view" — a graph on screen rebuilds at
      once (`loadGraph`'s `rebase`), while on the cards or the course one
      paper lookup moves the thread (`rebasePaper`) and the graph rebuilds
      when opened. And "if I switch back to the original provider, no need to
      reload the graph": the workspace remembers the provider the graph was
      built under (`graphProvider`), and `openTool` rebuilds only when that
      still differs. A rebuild clears the old provider's discoveries and
      selection; old answers' `[n]` chips grey out where their papers aren't
      on the new graph. On General the switch only steers the next search.

- [x] **Chat about a highlighted passage** *(v8.27.0)* — Patrick,
      2026-10-18: a third option on a lesson's selection pill, "just like
      Claude Code, where I can paste a text reference and then talk about
      whatever." The pill reads **Explain | Expand | Chat**: a word rather
      than the chat-bubble icon of the reference he showed, so the pill reads
      at a glance, and last so the first two kept their places. Chat opens
      the Knowledge Graph Assistant with the passage **attached to its bar**
      as a quote card (accent stripe, three lines at most, its lesson under
      it, a ✕; Backspace in an empty bar lets it go), and the bar takes
      focus. Nothing is asked until the reader types; the message carries
      the passage and its lesson first and the question after
      (`quotedMessage`), so the transcript reads on its own later. The quote
      lives in `App` beside the assistant's open state, for the thread it
      came from. Covered by a test that renders the lesson and the assistant
      side by side: attached without asking, focused, let go by Backspace,
      and sent with the question.

- [x] **The lesson panel, redesigned: Known and a ⋮ menu in the header, a
      one-row footer, Hide vs Delete permanently, and hidden counts on the
      graph** *(v8.26.0)* — Patrick, 2026-10-18, from a screenshot of the
      panel: its footer was two rows of four equal pills (Known, Delete,
      Break it down again, Next lesson) that took about 180px from the
      lesson and gave Delete the weight of Known.

      **The header** holds three captionless tools: **Known** (a faded 🤔
      that lights into a 💡; it said again what the kicker says while it sat
      in the footer, and its tooltip now states the state: "Unknown or
      unfamiliar concept; lesson will not be skipped"), a **⋮ menu**, and ✕.
      The menu's three groups (Patrick's grouping): Rewrite this lesson;
      **Hide this node** and **Unhide *n* children**; then, in red and asking
      first, **Break it down again…** and **Delete permanently…**, each led by
      a line icon of one size in a fixed column. The ↻ that sat beside the ✕
      (rewrite the lesson) and the footer's ↻ (redo the breakdown) did very
      different things behind the same mark; they're named entries now.

      **The footer** is one row: what an Expand just did on the left, cut to
      a line with an ellipsis (the whole sentence its tooltip), then a first
      "+ Break it down" and **Next lesson ›**. **Connections** folds to one
      quiet line of counts. A lesson image's white ground dims a little on
      the dark theme.

      **Hide vs Delete permanently.** "Delete" was always undoable (the item
      waits in the archive and a breakdown of what needed it brings it
      back), but unhiding is all-or-nothing, so a junk concept returned with
      every restore. Hide is that old delete, renamed; **Delete permanently**
      (`withForgotten`) also forgets the item: it leaves every remembered
      breakdown, on the course and in the archive, and its archived copy
      goes. The rule for confirmations: **ask only before what can't be
      undone** (Delete permanently, and Break it down again, now on every
      item rather than the paper alone, since it takes a branch with it).
      The selection bar and the Delete key hide. An item with hidden
      children wears a **red count** on its node, like a notification's (on
      the sphere's crown in 3D), and a double-click brings them back;
      Unhide and Break it down again are separate entries now, so a redo is
      no longer out of reach while something is hidden.

      Polish found in review: the status line's caret moved after its words
      (it sat against the spinner), the Explain/Expand pill is kept inside
      the window (at the edge it squeezed into a column of letters), and the
      item an Expand is working on wears the breakdown's dashed ring.
      Covered by model tests (`withForgotten`, `hiddenCounts`) and panel
      tests (hide without a prompt, delete for good behind one, a concept's
      Break it down again asking first, the Expand ring).

- [x] **A Knowledge Graph Assistant, Explain and Expand on a highlighted
      passage, and `@` references to a chat** *(v8.25.0)* — three Backlog
      items shipped together (Patrick, 2026-10-17), because the second needs
      the first and the first forced the third.

      **The Knowledge Graph Assistant.** *(From the `todos.md` inbox: "bring
      a new, separate AI assistant, similar to the research agent in the
      Citation Graph, into the Knowledge Graph.")* The course docks its own
      chat (`knowledge/assistant/`), with a 🎓 to reopen it. Patrick chose
      **the researcher, generalized** over a new agent: `POST
      /api/ask_course` runs the graph-free researcher with the course where a
      graph would be (`routes/agents.py`, `_course_context`): every item in
      teaching order with its kind, check-off, needs and why, and every
      lesson written so far, the open one whole and the others' openings,
      under a ceiling. So it keeps library, paper and web search, the
      citation chips and the trace, and shares Teacher's transcript. Its
      prompt answers a question about the course from the course and
      searches only when the question reaches past it. **The tutor's
      suggested syntheses were deferred** (Patrick) and stay open in the
      OnePager.

      **Explain and Expand.** *(From the `todos.md` inbox, 2026-10-16.)*
      Highlighting a passage in a finished lesson raises a dark pill, after
      SpatialRead's, with two choices split by a pipe. **Explain** asks the
      assistant about the passage and adds nothing to the graph. **Expand**
      names the passage's concept (`tutor.name_phrase`, `POST
      /api/knowledge/phrase`) and adds it as a prerequisite of the lesson's
      item through the breakdown's own dedup (`withPrerequisite`), so a term
      two lessons use stays one node; the panel says whether it was added,
      linked to one already there, or refused as the item itself or a loop.
      The frontend's first reader of a text selection
      (`useLessonSelection`).

      **References name a chat, not a thread.** A paper thread now has two
      assistants, so `@thread` borrowing (built when a thread *was* its
      graph conversation) addresses a **chat**, a thread and a tool
      (`store/chats.ts`): `@thread[PPO › Knowledge Graph]`. Patrick's pick,
      over whole-thread references. The Citation Graph chat keeps the
      thread's id as its key and a bare `@thread[PPO]` still means it, so
      nothing saved needed migrating; the Knowledge Graph chat is
      `<threadId>:knowledge`, saved as `ThreadRecord.courseChat` with its own
      rolling summary. The sibling index carries one entry per chat, and a
      mentioned course chat brings its course's outline.

      **From the browser review** (2026-10-17). The panels are renamed
      **Citation Graph Assistant** ("AI Teacher & Discovery") and
      **Knowledge Graph Assistant**; the 📚 source picker, missing from the
      course's at first, is shared (`teacher/SourcePicker`,
      `useSourceScope`). The notes over the bar, which wrapped into a block
      of grey text in a narrow panel, keep to one line each with an
      ellipsis, and an ⓘ (`ui/InfoTip`, now also the 3D course's help) holds
      them in full when one is cut, measured rather than guessed from the
      width (`teacher/ComposerNotes`); it always holds the `@` tip too, and
      the placeholders name `@` again. The pill got its pipes and a darker
      grey that reads in both themes.

- [x] **Lessons come with real images, credited and described** *(v8.24.0)*
      — from the `todos.md` inbox (2026-10-17): the tutor places images in a
      lesson where they help, the way the citation-graph assistant shows
      figures in its answers. Not interactive: a fresh start beside the
      parked `feature/visuals` branch, keeping only its guarded web fetch and
      image scraper (`integrations/web`). Built and reworked over one long
      browser review the same day:

      **Where it landed.** The lesson's prose is still the tutor's own
      knowledge, uncited. While writing, the tutor holds two tools:
      `find_images(what)`, which searches the reader's library, papers
      (S2/OpenAlex on the subject, their ar5iv figures ranked by caption) and
      the web (Wikipedia read directly, then the web scout's pages) at once,
      and shows it each candidate **with its pixels** (shrunk to 768px); and
      `show_image(n)`, which places one with a `<<FIG n>>` marker after the
      paragraph it shows. Each image keeps its own caption, the tutor
      describing only one that has none, and its credit links to the page,
      the paper, or the reader's own book at the figure's page (a new
      `/api/sources/<id>/pdf`). Web images come through
      `/api/web_image/<handle>`, never hot-linked and never stored. The
      lesson streams once the images are placed, behind one status line that
      rises in step by step, cuts long searches short with an ellipsis and
      unfolds into every step so far; ⚡ **Quick response** beside it stops
      the search and writes the lesson from the tutor's knowledge alone, and
      a ↻ beside the panel's ✕ rewrites a finished lesson. Two knobs, like
      the researcher's: "Images per lesson" (3) and "Image searches per
      lesson" (4).

      **What it took to get there**, so none of it is re-tried. (1) *Write
      first, then pick*: the lesson streamed, then one search on the
      subject's name and a second model fit images into prose that never
      knew them; almost no lesson got one (a dry run ranked Sutton & Barto's
      backup diagrams sixth of seven). (2) *All at once*: Patrick found
      images popping in under a lesson he was reading worse than a wait,
      then wanted the text streamed again; both hold now. (3) *Tools while
      writing*, the tutor asking for the picture each paragraph needs, fixed
      the ranking, but left optional it searched in one lesson of four, so a
      lesson is now sent back (an output validator, at most three times)
      until it has searched and placed an image, unless nothing found shows
      the idea. (4) Required images then placed SAC's Hopper results plot in
      a concept lesson: the course paper's own figures are now offered only
      in its own lesson. (5) The web gave little because every Wikipedia
      figure was being dropped as page furniture (see
      [bugs.md](bugs.md)), Medium refuses server fetches (403, not worked
      around), and the scraper took thumbnails over a `srcset`'s largest
      size. (6) Left to choose where to look, the tutor searched one or two
      sources and the cap squeezed papers out; every search now covers all
      three, each source sure of its share, interleaved so none outranks
      another (Patrick: the tutor judges). Google's image API was ruled out:
      closed to new customers, shut down 2027-01-01.

      **Also in this release.** `FigCard`, its splitter and their styles
      moved to the shared `figures/` folder (a third consumer); the
      Knowledge Graph's edges became a neutral slate (fainter when dimmed,
      brighter when a hovered neighbour lights them, blue on the open item's
      own; always the brighter slate in 3D, which has no hover), and nodes
      paint over their own lines instead of letting a dimmed one show them
      running into its middle.

- [x] **The lesson panel stops scrolling sideways** *(v8.23.1)* — from
      Patrick's browser check (2026-10-16): a wide display equation (a KL
      divergence worked out term by term) let the whole lesson, footer and
      all, scroll right. The scroller's `overflow-y: auto` makes its x-axis
      `auto` too, and the docked chat had already been fixed for exactly this
      (`.teacher-scroll`) while the lesson panel never was. Same fix:
      `overflow-wrap: anywhere` on `.knowledge-panel-scroll`, and
      `.katex-display` scrolls inside its own box like `.md pre` and
      `.md table`.

- [x] **Syntheses, and a Knowledge Graph you can prune, redo and read
      better** *(v8.23.0)* — the course's missing middle layer, workshopped
      with Patrick on 2026-10-13 (the design is below, as it was parked), and
      a long browser review (2026-10-14/15) that polished most of the
      Knowledge Graph around it.

      **Syntheses.** Select two or more concepts (or syntheses) and
      "◆ Synthesize": the tutor names what they become together toward the
      deepest item needing all of them (`synthesisTarget`), and the new
      node opens with its lesson (`POST /api/knowledge/synthesis`, then
      `/synthesis/lesson`; both cached on the members sorted). The design's
      open questions settled as: the reader makes them for now, and the
      tutor's suggestions moved to the Knowledge Graph assistant ticket;
      they can appear at any time; the pyramid layout stays its own ticket.
      A synthesis is a teal diamond with dashed lines, never a "needs" edge,
      can hold other syntheses (a group already holding or building on
      another is refused, `redundancy`), checks off like a concept, and,
      since the last round, **is a lesson in the plan**: `courseOrder`
      teaches it after what it combines and just before what it builds
      toward. The code uses the reader's word, "synthesis", throughout.

      **Focus as on the Paper Graph.** A click opens an item and holds its
      links lit, the rest fading to a trace of their own colour; hovering a
      lit neighbour shows its links; a slower second click on the open item
      closes it (a quick one is still the double-click); a background click
      no longer closes the panel; Esc goes in two steps. A Connections row
      lights its node alone with the open item.

      **A tree-shaped layout.** `hierarchyForce` draws each concept to a
      ring by its depth from the paper, and each synthesis to a spot beside
      its parent on its members' side, nearer the more abstract it is; its
      line to the parent is a short, full-strength spring (the spot alone
      lost to the charge). A synthesis once blanked the graph to the paper:
      see [bugs.md](bugs.md).

      **Delete, bring back, redo.** Any item but the paper deletes (the
      panel, the selection bar, or the Delete key), taking what only it
      needed and the syntheses it leaves short (`withoutItems`). An item
      remembers its breakdown, so "+ Break it down", with a count badge of
      what returns, restores deleted prerequisites with no call, and a
      deleted concept waits in an archive to come back as it was (lesson,
      check-off, breakdown). "↻ Break it down again" asks the tutor for a
      fresh breakdown past the cache and is a clean slate for the branch:
      everything below goes (what the rest still needs stays), the new
      concepts start grey with their lessons rewritten when opened, and
      check-offs survive; on the paper it asks first. No TTL on breakdowns
      (Patrick's call). A first round also told the tutor to change the
      concepts on a redo; Patrick turned that down for reproducibility.

      **The lesson panel.** "How it fits in": every lesson ends with a
      marked section on how it serves each item that needs it, shown in its
      own card, and rewritten alone (`POST /api/knowledge/fit`) when what
      needs it changes. The top card is **Connections**: one-line rows,
      **Builds toward** and **Combines**, a dot in each node's colour. The
      footer's Known switch became a button (🤔 Unknown, a 💡 that lights up
      once Known), the buttons wrap to a 2×2 grid in a narrow panel, and
      the panel scrolls inside itself so its resize handle reaches the
      bottom (the Paper Graph's detail panel has the same bug, filed).

      **The design, as it was parked (2026-10-13):**

        *(Workshopped with Patrick 2026-10-13; open design, three questions
        below still undecided.)* Patrick's picture is a pyramid: the paper's
        new idea on top, **foundational knowledge** at the bottom, and between
        them a layer that is **putting the knowledge together**, with an AI
        summary that draws the intuition from several concepts into the
        paper's larger theme. His example, *Attention Is All You Need*:
        Transformers ← Supervised Learning + Deep Learning ← Calculus,
        Statistics, Probability. Today the graph has concepts and one "needs"
        edge, and nothing says how ideas *combine*.

        **Overlap is not a problem for the model.** Patrick's worry was that
        concepts overlap like a Venn diagram, or form cycles (Calculus
        underneath both Supervised Learning and Deep Learning). That is a
        **shared prerequisite**, not a cycle: the graph already holds it as
        one node with two incoming edges, and real loops are already dropped.
        A pyramid of stacked boxes breaks down here because a box sits under
        exactly one parent, so Calculus has to be drawn twice. A graph doesn't.
        So the data model is sound. What's missing is the middle layer.

        **Proposal: synthesis nodes**, a second node kind. A synthesis groups 2+
        concepts, and its lesson explains how they come together toward the
        paper. If concepts are Venn circles, a synthesis is where they overlap,
        and a concept can belong to several. It needs its members, and
        whatever is above it needs the synthesis, so the no-loops rule and the
        post-order course walk apply as they are: the walk already puts a
        synthesis after its members and before the paper. It gets its own shape
        (a diamond or small hub) and a legend entry. **A synthesis is not pruned
        when its members are checked off**: "you know calculus and probability;
        here's where they meet in this paper" is still worth teaching. Patrick
        spoke of combining *learned* nodes, so checking off the members
        may be what *unlocks* the synthesis.

        **Separable and cheaper: a pyramid layout**, a layered view with
        foundations at the bottom and the paper on top, each node placed by
        the depth of its prerequisite chain. That is the pyramid drawn from
        the graph we already have, with shared nodes at their natural level.
        It needs no syntheses.

        **Open questions (Patrick to decide):**
        1. **Who creates syntheses?** Suggested: both. Either the reader
           selects 2+ nodes (shift-click or alt-drag, which exist today) and
           chooses "Synthesize", and the AI names the group, writes the
           summary and attaches it under the lowest item that needs all of
           them (usually the paper); or the AI proposes them after a breakdown
           or from a whole-graph "Restructure" pass, for the reader to accept
           or dismiss.
        2. **When can a synthesis appear?** Either only once its members are
           learned (a reward for progress), or at any time (part of the
           planned course).
        3. **Is the pyramid layout worth having on its own** as a third view
           beside force and 3D, or does it only matter once syntheses exist?

        *(From the `todos.md` inbox, 2026-10-13.)*

- [x] **Knowledge Graph: a find bar for concepts** *(v8.20.0)* — from the
      2026-10-13 inbox ("add lexical search bar in the bottom right hand
      corner of the Knowledge Graph"). The Paper Graph's own find control
      (`graph/controls/FindBar`) now serves both graphs, in the same
      bottom-right corner: its wording and tour anchor became props
      (`FindCopy`, `tour`) whose defaults are the Paper Graph's, so that one
      is unchanged.

      **Names only.** `findItems` (`knowledge/model.ts`) is a plain,
      case-insensitive substring match over concept names; lesson text would
      match nearly any word. While a query is live, the items that don't
      match dim (the Paper Graph's `DIM_NODE`; edges `DIM_EDGE` unless they
      touch a match) and only the matches are named, at any zoom. In 3D the
      other spheres dim and their labels hide.

      **Find → select → check off.** "select", or Enter, adds every match to
      the check-off selection and clears the find, so the selection's blue
      rings and its "✓ I know these" bar take over — the Knowledge Graph's
      counterpart to the Paper Graph's find → select → ask. The query is
      component state like the selection, never saved, and empties when the
      course changes. The tour gained a "Find a concept" step.

- [x] **Knowledge Graph polish: no citations, multi-select check-offs, and
      the Citation Graph's look** *(v8.17.0)* — three Backlog items from the
      2026-10-09 inbox plus a long browser round with Patrick (2026-10-09/10),
      who wanted the course to feel right before it shipped.

      **Lessons don't cite papers.** The tutor no longer sees the reference
      list for a lesson, and its prompt asks for no `[n]` markers and no
      reference list (a paper may be named where an idea is commonly known by
      it). The reference list still informs the paper's own breakdown. The
      lesson cache key moved to `v3`, so no cached lesson with markers comes
      back. Saved courses keep their old lessons: `lessonText` hides just the
      markers their `refs` resolved, so a prose range like `[0, 1]` survives.

      **Check off several at once**, with the Citation Graph's gestures:
      shift-click toggles a node, an alt-drag box adds the nodes inside it.
      The box is now `ui/useBoxSelect`, shared with the Citation Graph's
      `useMarquee`. A bar offers "✓ I know these" (or "Not known" when all
      are known); Clear and Esc drop the selection.

      **The look, as reviewed:**
      - Nodes: **green** once known; a concept is **grey** until explored (its
        lesson opened, or broken down) and violet after. No ✓, no greying
        out, and the dashed "more to break down" ring is gone (nearly always
        true).
      - Outlines follow the Citation Graph, on the node's own edge: black on
        every node, the canvas's hard ink on the open one, blue on picked
        ones, moving blue dashes while a breakdown runs. 3D draws them as a
        camera-facing ring on the sphere's silhouette.
      - Legend: Paper · Concept · Depends on · Known · New.
      - Labels follow the Citation Graph's zoom rule with a lower threshold
        (0.6): everything named zoomed in; zoomed out only the paper, the open,
        picked and hovered nodes. 3D names everything. The Nearby / All toggle
        is gone.
      - The controls: View (2D / 3D) and **Release · Fit · Clear**. A drag now
        pins a node; Release unpins. The progress line and its Next lesson
        button are gone (the panel's footer keeps Next lesson).
      - The lesson panel: a "where it fits" card (each item that needs this
        one, its name over its reason, replacing "*X* needs it: …"); no
        "Needs" chip list; the kicker in its node's colour ("Paper" gold,
        "Concept" violet), becoming a green "Known concept" with an animated
        "Known" that makes room and rises in; the footer holds the "I know
        this" switch (the settings switch, now `ui/Switch`, labelled "Known"),
        "+ Break it down" and "Next lesson ›".
      - A click on a node centres it: a pan in 2D; in 3D the camera slides
        without turning, keeping the reader's angle and distance.

      **Fixed along the way:** 3D could come up blank after a 2D/3D switch,
      and 3D was very laggy. Both are in [bugs.md](bugs.md).

      The tickets as filed:

      - **Knowledge Graph: select several nodes to check them off at once** —
        drag a box and shift-click to select, as the Paper Graph does
        (alt-drag / shift-click), then one "I know these". *(From the `todos.md` inbox, 2026-10-09.)*
      - **Knowledge Graph: in 3D, draw the ✓ inside the node** — a 3D check
        mark or a check texture on the sphere, rather than the flat 2D
        badge. *(From the `todos.md` inbox, 2026-10-09.)*
      - **Remove the paper citations from lessons, for now** (Patrick,
        2026-10-09, settling the "citations feel a bit weird" follow-up from
        the ship). A lesson stops citing `[n]` references. What replaces them
        later is a **suggestions section** (blogs, YouTube videos, papers,
        code), which is the "Verified resources" stage below, so it inherits
        that stage's rule: no URL taken straight from the model. Decide
        whether the reference list still informs the paper's breakdown (it
        does useful grounding there). *(From the `todos.md` inbox, 2026-10-09.)*

- [x] **The assistant lives on the Paper Graph alone** *(v8.15.0)* — a
      paper thread's assistant now docks beside the **Paper Graph only**; the
      card home and the Knowledge Graph have no 🎓 and no panel. This closes
      the "Rethink the chat surfaces and threads" ticket that Patrick raised at
      the v8.14.0 ship. A first design pass proposed renaming "thread" to
      "paper", giving each paper one tool-aware assistant, and adding "Ask
      about this" on lessons. On a second look Patrick decided the setup was
      fine as it stood, with one exception (2026-10-09): *"these assistants
      should be encapsulated per tool."* The only loose end is `@thread`
      borrowing. It assumes a thread is its graph conversation, which stopped
      being true when a thread became several tools. That question is parked
      in the OnePager as "Cross-tool thread references".

      **How it works.** `App.tsx` docks the assistant only when the open tool
      is `'graph'`. Elsewhere in a paper thread `Teacher` stays mounted but
      collapsed, so an answer still streaming keeps writing into the thread,
      and the remembered open/closed state comes back with the graph. General
      is untouched. Shipping this also removed the old 5b follow-up "the
      assistant on the cards and the Knowledge Graph still answers seedless":
      no assistant is docked there any more.

      **Help surfaces.** The cards tour loses its assistant stop. The graph
      tour gains one for the 🎓 (shown while the assistant is tucked away),
      since that is now the only place the button appears. The teacher,
      tools, knowledge, tour and `src/` READMEs are revised, and
      `test/App.test.tsx` covers where the assistant docks.

      The ticket as filed:

      **Rethink the chat surfaces and threads: is "threads" the right
      design?** — raised by Patrick at the v8.14.0 ship (2026-10-09):
      *"we need to think about how to reorganize all these different chat
      interfaces. It's kind of messy along with the threads."* **A design
      question first, not a ticket to build.** Workshop it before touching
      code. What exists today, which the workshop should start from:
      - **Explorations → threads** (v7.22.0): each exploration has a
        permanent General thread plus one thread per paper, and a thread owns
        one transcript and one graph.
      - **A paper thread has a card home and tools** (v8.13.0/v8.14.0): the
        Paper Graph and the Knowledge Graph. The assistant docks beside
        whichever is open, closed by default since v8.14.0.
      - **Several conversational surfaces now overlap**: the General landing
        chat, the docked assistant (Q&A, lectures, `@thread[…]` borrowing),
        and the Knowledge Graph's lesson panel, which is a one-way chat with
        the tutor. Lectures also live inside the transcript.
      Questions to settle: is a thread per paper the right unit, now that a
      paper has a home of its own? Should General and the paper threads stay
      siblings in the rail? Should lessons and the assistant converge? Where
      should a new chat start? Read `docs/history.md`'s v7.22.0 threads entry
      first: it records why the "one thread, one graph" rule exists, and that
      the softer alternatives recreated the same problem one level down.

- [x] **Knowledge Graph — Phase 5b** *(v8.14.0)* — the second card on a
      paper's home: **a short course on the ideas a paper rests on, drawn as a
      graph**. The paper sits in gold at the centre; double-clicking any node
      breaks it down into the **concepts** it needs (violet), and a concept
      two items need is one node with two "needs" arrows into it. Clicking a
      node opens a side panel with why the course needs it, what it needs in
      turn, and a **lesson** written by a new **tutor** agent. The lesson
      streams the first time and is kept after that, citing the paper's real
      references as `[n]` links that open that paper's thread. "I know this"
      check-offs prune the course, **Next lesson** walks it
      prerequisites-first with the paper last, and a **3D mode** flies
      through it "just for kicks" (Patrick). Built 2026-10-08/09.

      **It took three shapes, each set by Patrick's browser review:**
      1. **A syllabus tree**, as the ticket was filed: an indented outline with
         a lesson pane, paper and concept children, and a "covered above" stub
         for a repeat. Patrick: *"I was hoping for a bit more of a visual and
         interactive knowledge graph network instead of a tree … there would
         be no hierarchy … all edges would simply point to that node."*
      2. **A force graph with paper and concept nodes** (react-force-graph-2d,
         as the Paper Graph uses), with the lesson in a side panel and 3D
         added on request. It was cluttered: a course bar overlapping the way
         back, labels everywhere, and a long title pill.
      3. **Concepts only, cleaned up.** Asked whether the graph needs paper
         nodes at all, Patrick and Claude agreed it doesn't. A paper bundles
         several ideas and sits at a different level from "Bellman
         equations", and the model knows foundational concepts well; where it
         goes wrong is inventing *papers*. So the paper's real reference list
         now **informs the paper's own breakdown** and is the **only thing a
         lesson may cite, by number**. Citations resolve server-side to the
         real paper, in range only, so an unknown paper can't appear. Patrick
         chose the simplest type set: the paper, concept, one "needs" edge.

      **How it works.** The `tutor` agent (`agents/orchestrators/tutor`) has
      two jobs on one agent id. `expand` is one structured call returning
      `{name, why}` concepts, with cycles and repeats dropped and capped at
      the `children` knob. `lesson` streams `Token`s and then `PaperRefs`.
      `routes/knowledge.py` fetches up to 40 references through the day-cached
      traversal and caches expansions and lessons **permanently**, keyed on
      the path and the knobs, so re-opening a course costs nothing. The
      frontend (`src/knowledge/`) keeps the course on the thread
      (`ThreadRecord.knowledge`, versioned): node id = normalised name, edges
      carry the tutor's `why`, a loop-closing edge is dropped, the context for
      a node is its shortest route from the paper, and teaching order is a
      post-order walk where a known node prunes what it needs. Lessons are
      never aborted by moving on and are tracked app-wide, so a remount
      doesn't start one twice. 3D is `React.lazy`, so three.js (347 KB gzip)
      only downloads when the switch is flipped.

      **Settings and upgrades.** Agent Settings gains a **Tutor** group
      (model, "Prerequisites per step", "Lesson length"); the tutor sits on
      the lecturer's tier for "Apply Default Models". Because an installed
      `config.json` is copied from the template once and never updated,
      `load_settings` now **adds any agent the template defines but the file
      lacks**, in memory, on the model the user already chose for that tier.
      Without this, the feature would fail on every existing PyPI install.

      **Shipped alongside, from the same review:**
      - The cards are renamed **Paper Graph** and **Knowledge Graph**, and the
        Paper Graph card no longer claims "nearest neighbours" (similarity
        edges went in v7.5.0).
      - The way back to the cards is an **↑ button**, not a title pill, and a
        paper's cards and tools **scroll** past each other (the cards from
        above, a tool from below) within a thread. `.shell-body` now clips on
        both axes.
      - The Knowledge Graph's controls fold into the **same sliders button as
        the Paper Graph's** (`ui/SlidersGlyph`). It has a **legend**, labels
        default to the neighbourhood in focus, and known nodes wear a
        **green ✓**.
      - **The docked assistant is closed by default and remembered**, and no
        longer reopens on every thread switch: it was clutter beside a canvas
        until asked for (Patrick).
      - A KNOWLEDGE_TOUR phase, and revised cards and graph tour stops.

      **Left open:** the assistant still answers seedless beside the cards and
      the Knowledge Graph, and the lessons' citations "feel a bit weird"
      (Patrick, at ship). Both are filed under Phase 5's follow-ups. Patrick
      also raised rethinking the chat surfaces and threads as a whole (UI &
      rendering polish).

      The ticket as filed:

      **5b — Knowledge network v1.** The seed paper is the root of a tree.
      Expanding a node is **one LLM call returning typed children** — *paper*
      or *concept* — fetched lazily, a level at a time; paper children are
      **resolved against the seed's real references** on the provider (DQN's
      references already hold much of its chain: Q-learning, TD learning,
      experience replay), concepts fill the gaps between. Opening a node
      gives a teacher-written lesson in a detail panel. **"What you know" is
      UI check-offs**: checking a node prunes its branch. The unchecked
      nodes, ordered prerequisites-first, are **the course** — a "next
      lesson" walk through them. Check-offs persist **per thread**, in the
      saved thread record. Two design problems to solve inside the ticket:
      prerequisites are a **DAG, not a tree** (eigenvectors sit under PCA
      *and* policy iteration — render a tree but give a concept one
      identity, so a repeat shows "covered above" and a check-off prunes it
      everywhere; canonicalizing names is the real work), and **where
      decomposition stops** (an LLM will happily recurse to set theory — the
      check-offs are the floor).

- [x] **Thread card home — Phase 5a** *(v8.13.0)* — a graph thread becomes a
      **paper thread** that opens on a **card home** styled after Google AI
      Studio's agent gallery: the paper at the top (title, authors, year,
      TL;DR), then a card per tool. There are two cards for now: **Graph**
      (the existing explorer) and **Knowledge network** (disabled, "Coming
      soon", until Phase 5b). Workshopped with Patrick 2026-10-06 and built
      2026-10-08. His framing: the knowledge network should feel like *a short
      course on the paper's dependencies and prerequisites*, and these cards
      are where it will live.

      **Decided (2026-10-06/08):**
      - Opening a paper from General or the chat lands on its cards. **The
        graph builds only when its card is opened**, so a reader who only
        wants the course never spends S2 requests on a graph. Opening a
        paper *from the graph* (double-clicking a node, or a citation's graph
        icon while on a graph) lands straight on the new paper's graph.
        Wandering the map stays on the map.
      - **Revisiting a thread reopens the tool last used.** A ‹ pill with the
        paper's title at the top-centre of a tool goes back to the cards. It
        renders even when a build failed, so the reader always has an exit.
      - **One assistant transcript per thread**, docked beside the cards and
        kept when a tool opens. **General has no cards**: it has no seed.
      - The card header shows the paper itself (Patrick's pick over a bare
        heading), because the lookup that creates the thread supplies it at
        no extra cost.

      **How it works.** Until now only a graph build could resolve a seed's
      id, so a thread could not exist without its graph. `openPaper` resolves
      the id with one `/api/paper` lookup instead and creates the thread on
      its cards. `openTool('graph')` builds the graph in place. If the
      lookup's id and the build's id ever disagree, `loadGraph` falls back to
      the thread the seed reference already belongs to rather than creating a
      second thread for the same paper. `seedPaper` routes "open this paper" by
      where the reader is. `ThreadRecord.tool` and `ThreadRecord.paper` save
      with the thread. A thread saved before this release reads as `'graph'`
      and reopens on its graph, as it always did. Switching the data source on
      the cards opens the same paper's cards under the other provider, without
      building anything.

      **Help surfaces.** There is a new **CARDS_TOUR** phase (three stops:
      the page, the cards, the assistant that follows the thread). The graph
      tour has a stop for the ‹ pill, and the home tour's wording no longer
      promises that a pasted id "jumps to the map". A new `tools/` package has
      its README, and the store, teacher, detail, tour and render-tree READMEs
      are revised.

      **Known limit, carried into 5b:** on the cards the assistant answers
      seedless, as General does, because there is no graph to ground in yet.

      **Found in Patrick's browser round:** General could stick on "Opening
      paper…" forever. See [docs/bugs.md](bugs.md).

      The ticket as filed:

      **5a — Thread card home (the shell redesign).** A graph thread becomes
      a *paper* thread that opens onto a card home styled after Google AI
      Studio's agent gallery (a grid of icon + title + one-line description
      cards). Two cards for now: **Graph** (today's explorer, unchanged) and
      **Knowledge network** (5b; a placeholder until it lands). Decided:
      - *Explore* on a search result creates the thread and lands on the
        cards, not straight on the graph. The graph then loads **only when
        its card is opened**, so a reader who only wants the course never
        spends S2 requests on a graph.
      - **Revisiting a thread reopens the tool last used**, with a way back
        to the cards from the thread header.
      - **One assistant transcript per thread, shared by both tools** — the
        thread owns the transcript (v7.22.0); the teacher grounds in
        whichever tool is open.
      - **General gets no cards** — it has no seed; it stays the search and
        chat space.
      Lands alone because it reworks thread creation, navigation and saving
      — the same ground as the open "deleting a running thread resurrects
      it" bug under Enhancements & tech debt; read that first.

- [x] **Threads — one thread, one graph** *(v7.22.0)* — the conversation model gets a
      second level: an **exploration** holds **threads**, and a thread owns
      exactly one graph (or none). This replaces the cross-graph band-aids
      that v7.21.0 was still stacking up — the greyed `[n]` chips, the
      bubble-that-stops-being-a-control, the provenance line that reloads a
      graph *under* the conversation — with a structure where the problem
      can't arise. *(Design pass with Codex and Claude, 2026-09-14; Patrick's
      call. The summary below is what was settled and what wasn't.)*

      **The problem.** Since v7.10.0 a graph load keeps the transcript, so one
      conversation can hold turns grounded in several graphs. Every fix since
      has been a *negative* signal — this chip points nowhere, this bubble
      re-lights nothing — plus a click on the provenance line to swap the
      graph back under an unrelated conversation. Patrick: *"this feels a bit
      clunky."* It is: the interface treats the graph currently on screen as
      the authority on whether an old answer is usable, when the answer's
      validity never changed. And the softer fixes (a thread that *can* hold
      several graphs, a graph open that *doesn't* create a thread) all
      recreate the same problem one level down — Patrick spotted that, and it
      is what makes the rule below hard rather than advisory.

      **Decided.**

      - **Exploration → General + graph threads.** Every exploration opens
        with a graphless **General** thread (its name stays *General*):
        paper searches and "what's new in quantum computing" live there.
        *Explore* on a result spawns a graph thread. Graph threads are titled
        by the seed's short title; exploration titles describe the goal and
        keep today's first-request titling. Both renamable; no automatic
        re-title prompts.
      - **A thread owns its transcript and its graph state.** Opening another
        graph switches to the thread that owns it, or creates one. Filtering,
        selecting and expanding stay inside the thread — the graph only ever
        *grows*, so every paper a turn cites is on that thread's graph by
        construction. **Paper citations highlight the current graph**;
        graph icons open or resume the paper's graph thread directly. No
        intermediate paper-details modal. *(Patrick's browser-review correction,
        2026-09-15: preserve the two existing citation actions and glyphs.)*

      - **This reverses v7.10.0's keep-the-transcript decision**, on purpose.
        Keeping the conversation across graph loads was right when there was
        one conversation; the continuity it protected now lives in the
        exploration. Record the reversal in `docs/history.md` next to the
        original when this ships.
      - **The band-aids are deleted, not polished.** `onGraphIds`
        (`useConversation.ts:176`, fed by `selectWorkspaceNodeIds` — note it
        checks *loaded* nodes, not filter visibility, so filters never greyed
        anything), the `cite-ref` inert state, the whole-bubble control check
        (`Teacher.tsx:641`), `BeatList`'s on-graph set, and the clickable
        provenance line all go. The *"Make the provenance line a control"*
        ticket (UI & rendering polish) is superseded — see the note on it.
      - **The unit already exists.** Today's `SessionData`
        (`frontend/src/api/sessions.ts:176` — one `seed`, one `graph_ref`,
        one `nodes`/`edges`, one `chat`) *is* the thread record, near-verbatim.
        The exploration is a new thin record: title, summary, ordered thread
        ids. The transcript slice already keys conversations
        (`store/transcript.ts` — a stream writes into the conversation that
        started it whether or not it is on screen); that keying moves from
        exploration to thread and the background-stream story carries over.
      - **History is client-owned** — see the *"Lecture turns never reach
        the researcher as history"* ticket (Teacher & agent reach). Do that
        first; under threads, history = the thread's chat, full stop, and the
        two server-side dicts have no place left to stand.
      - **Cross-thread context is deliberate and bounded.** Two mechanisms:
        (1) a **sibling index** in every thread's prompt — each other thread's
        title plus a one-paragraph summary, regenerated when the thread's
        `chat.length` has moved past a stored `summarizedThrough` at the
        same "conversation has settled" moment the autosave already detects
        (no timers); (2) **`@thread` mentions** in the composer, reusing
        `mentions/` the way papers are mentioned, inlining that thread's
        summary plus its last `history_turns` turns — the budget already in
        `config.json`, reused rather than a new knob. A `read_thread` agent
        tool is the later step if summaries prove too thin.
      - **The composer names its subject** — *"Asking about PPO · 18 papers"*
        — so the next message's thread is never ambiguous; a message always
        goes to the active thread.

      **Migration — old saves stay recoverable.** A pre-threads save becomes
      one exploration. Its turns split into threads keyed by the assistant
      turn's `ChatMsg.graph` stamp (`sessions.ts:98`, present since v7.21.0):
      `seedId` + `provider ?? save.provider` (the stamp's `provider` is
      optional on the first turns that carried it). A user turn travels with
      the assistant turn that follows it, so pairs stay intact. Unstamped turns
      (pre-v7.21.0) stay in the thread the save's own `seed` names — those
      saves were overwhelmingly one graph — and get no stamp invented.
      Migrate lazily on load and write back on the next save, the pattern the
      legacy-save fields already follow, so opening an old exploration never
      rewrites it by itself.

      **Open.**

      - **Thread navigation layout.** A rail beside the transcript? Tabs above
        the composer? The exploration list in `shell/SideBar.tsx` already
        reads like a chat history; threads either nest under it or live in
        the assistant panel. This is the real design work left.
      - **What "settled" means for the summary refresh** when a thread has a
        stream running in the background — probably the same signal the
        autosave waits on, but check that a lecture's beats count.
      - **`@thread` mention rendering** in the sent message and in history —
        the mentioned thread's turns need a visible source label in the prompt
        (*"from the DQN thread:"*) so the model, and the reader looking at the
        trace, can tell borrowed context from the thread's own.

      **Shipped decisions.** Threads nest under exploration carets and reuse
      the existing row typography, Rename/Delete menu and inline rename.
      General is permanent. Summaries refresh after completed transcript changes
      with no active stream; sibling context is labelled separately and bounded.
      Paper citations retain highlighting, while graph icons open/resume a thread
      directly. Autosaves serialize all threads and preserve background work;
      a browser-close outbox recovers interrupted writes. Patrick approved the
      browser-tested result on 2026-09-15.



- [x] **Every exploration saves itself, and several can run at once**
      *(v7.16.0)* — the Save button is gone. Saving was a manual ＋ in the rail,
      and forgetting it lost the sitting on tab close; explorations now save
      themselves, arrive in the rail named after what you asked, and keep
      working when you switch away from them.

      **The vocabulary moved with the behaviour**: *graph* → **exploration**,
      starting with ✎ New Exploration. An exploration is a sitting at the app —
      the conversation, the lectures, and a note of which graph was open.

      **An exploration stores the conversation, not the graph** (Patrick's
      call, 2026-08-29, made against the recommendation and worth recording as
      his). The blob carries a `graph_ref` and the reopen rebuilds — instantly
      while the 1-day snapshot cache is warm, from the provider when it is not.
      The cost is real and was accepted knowingly: a cold reopen spends
      rate-limited calls, and the rebuilt graph can differ from the one you
      left as citation data moves. **The agent's discoveries are the one
      exception and *are* stored** — no cache holds them and no rebuild
      reproduces them, because they are a product of the conversation rather
      than of the seed.

      **A graphless conversation is now a first-class exploration.** Since the
      landing chat became the front door a reader could hold a long
      conversation before any graph existed, and `POST /api/sessions` 400'd on
      an empty `nodes` list — so closing the tab threw it away. That was the
      data loss the whole ticket existed to end, and the route's validation was
      the thing enforcing it.

      **Conversations run in parallel.** `transcript` held exactly one, which
      is *why* switching exploration had to abort whatever was streaming: a
      running answer had nowhere to write but whatever was now on screen. It is
      keyed by exploration now, every action takes an optional key as its
      second argument (`meta.key`; omitted, it means the active one — so the
      ~30 dispatches about what the reader is looking at stayed unkeyed and
      unchanged, and only the streaming paths had to think about it). Ask
      something slow, go read another exploration, come back to a finished
      answer; the rail marks the ones still working. Discoveries are the piece
      that cannot simply follow — the workspace holds only the active graph, so
      an off-screen find waits in its own conversation rather than landing on
      the map being read.

      **Naming, once.** The first save asks the summarizer for a title from the
      conversation — a second entry point on that agent's id rather than a
      sixth agent in Settings. Once, because it costs a call *and* because the
      reader may have renamed the row; it is its own route rather than a step
      inside the save, since model latency has no business on a path that fires
      every two seconds. A null title is a 200, not an error: the fallback is
      the reader's own first message, and a save must never fail over a nicety.

      **Answers that never arrive now say so**, on the turn rather than in
      panel state — the commonest failure is a run the reader *left*, and a
      message in component state is gone by the time they look. **Try again**
      re-runs the question, dropping the failed exchange and sending the
      conversation with it (used only when the server's in-memory history is
      empty, which after a reload it always is). The **tool trace collapses
      itself** when a run finishes, with a caret, and a reader's own click wins
      from then on.

      Two smaller defects surfaced with it and are fixed here: a chip could
      keep spinning under a header that had already gone back to `2 steps`
      (a run dying mid-step leaves `pending` set, which only the *finished*
      trace clears — now settled in the store the moment a run ends, not just
      at save time), and the turn reported the generic "stopped before it
      finished" where the backend had said something specific, because the
      real message arrives on the SSE `error` frame rather than as an
      exception.

      **Verified in the browser, and that is where five of the bugs came
      from** — all four in `bugs.md`, including one that destroyed a finished
      answer during testing. Their common shape is worth carrying forward: a
      save is a **whole-blob overwrite**, so every staleness bug on this path is
      a data-loss bug. The invariants that came out of it — an id and its
      content move together; a save never writes less than it last wrote;
      nothing on an unload path awaits what it need not — are recorded in
      `shell/README.md` beside the code that has to keep them.
      *(Filed 2026-08-25; built and browser-tested 2026-08-29 → 2026-09-01.)*

- [x] **Phase 4 — Saved sessions & workspaces** *(v1.15.0)* — persistence,
      deliberately dropped at the v1.0 pivot, reintroduced as opt-in. A **🗂
      Sessions drawer** saves the current workspace — the full graph as it stands
      (every node/edge, **including the papers the agent discovered / expanded /
      searched in**, with their flags), the layout mode, and the teacher
      transcript (chat + lecture beats + history trace) — into a dedicated
      persistent store (`sessions.py`, `data/sessions.db`; own lifecycle, never
      TTL-evicted). Reopening rebuilds the graph **directly from the save — no
      Semantic Scholar rebuild**, so a restore costs zero rate-limited calls and
      the exact discovered papers come back; the teacher remounts with the saved
      conversation (restored answers/beats still re-light their nodes on click).
      **Save-as-new** or **Update** an existing session in place (overwrite by id),
      plus delete. Shipped with the bundled lighter control: **clear chat on
      demand** — a **Clear** button in the teacher header, and re-seeding via
      "Explore from here" now auto-starts a fresh conversation (the panel remounts
      per graph). New routes `GET/POST /api/sessions`, `GET/DELETE
      /api/sessions/<id>`. *(Known limit: the server-side Q&A memory is ephemeral,
      so a follow-up after reopening starts without the earlier turns as context —
      it still answers against the fully restored graph. Deliberately left as-is.)*

### UI & rendering polish

- [x] **Chats an exploration can do without, a bar that follows your
      question, and a legend that eases** *(v9.77.0, 2026-12-18)* — five
      small tickets from Patrick, filed straight from a `todos.md` round.
      - **Chats can be empty, just like papers.** Reversing v8.31.0's "an
        exploration always keeps one chat": a chat full screen used only to
        find a paper (nothing but `@` searches and their results, or
        nothing; `store/chats`'s `searchOnly`) goes once `seedPaper` has the
        paper on screen, so the landing chat and the rail's Papers ＋ stop
        leaving a `New chat` behind every paper. The last chat can also be
        deleted by hand beside a paper. With none, the rail keeps its Chats
        header and ＋ over an empty section, the dock's picker reads
        `No chat ▾` over an empty list with ＋ New chat, and the panel offers
        **Start chatting**; the bar stays usable, a question sent starting a
        chat and asking there. An exploration still keeps one thread: one
        that is nothing but its chat starts it over, as before (v9.3.0).
      - **Auto-scroll on a new question**: from halfway up the history, a
        question from the bar, or from a Nova button in another view (Fix
        with Nova, Explain), now glides the transcript to the bottom and
        follows from there; the latter noticed by the chat's question count.
      - **The legends ease when squeezed** (`ui/useSmoothWrap`, a FLIP of
        the entries and the row's height on a `ResizeObserver`), rather than
        jumping onto a second line. Its first cut made the footer legend
        `position: relative`, which honoured the base `.legend`'s corner
        offsets and lifted it 14px off the find button's line; caught in
        the browser test, undone with `inset: auto`.
      - **The model picker's rows carry their full name** as a tooltip, the
        whole row rather than only the cut-short text, Settings default
        included.
      - **Wording**: the dock's chat menu is headed **Chats** (was "Talk
        in"), the model picker **Select Model** (was "Answer with").

- [x] **The rail's working marks, open as well as folded** *(v9.75.0,
      2026-12-18)* — the bubbling beaker, the rising letters and the
      telescope's gold sparkles (v9.69.0) only played on the folded rail;
      Patrick asked to keep them when it's expanded. Skylab's beaker now
      bubbles beside its "Running…" pill, the 📚's letters rise beside the
      "Embedding…" / "Answering…" pill, and the 🔭 on the open rail's
      Explorations heading (and the explorations dialog's) sparkles while an
      answer is still coming, beside the rows' own dots.

- [x] **Figure links from the enlarged figure, lectures, and papers with no
      thread here** *(v9.74.0, 2026-12-18)* — three gaps in where a figure
      Nova showed could take you.
      - **The enlarged figure**: its label and credit are the card's own
        `FigureLink`, so they lead where the card does, and `onFollow` closes
        the lightbox as they go. A figure with no link (the detail panel's)
        keeps them plain.
      - **Lecture figures**: `BeatFigure` gained `label` (split off the
        caption with `captions.split_label`), `link` (the arXiv page) and
        `paper` (the node id), from `_figure_source` in the lecturer's figure
        pool. A lecture's card now heads with "Figure 2" and leads to the
        paper's Reader like an answer's.
      - **A paper with no thread here opens one** (reversing v9.41.0's
        "never a new thread just for a figure"): `openFigurePaper` runs
        `openPaper` in the exploration on screen — never a new exploration —
        then goes to the figure in its Reader, lit. Answer figures carry the
        `provider` their paper id belongs to, so it opens correctly after a
        provider switch; if the paper can't be had, the arXiv page opens
        instead. An unclickable link with an explaining tooltip was tried and
        taken back the same day.
      - **⌘/Ctrl/Shift-click stays in the app too**: a new tab would hold
        only the PDF or arXiv page, less than the viewer or Reader the click
        opens. A plain web figure still opens in a tab.

- [x] **Glowing buttons, the Interconnect chip, and the detail panel's
      corner tools** *(v9.73.0, 2026-12-18)* — the last of the 2026-12-17
      style tickets: the citation graph's "interconnected links" button and
      the detail panel's buttons.
      - **One glow, no blue fills:** the Abstract / PDF chips' glow became
        the shared `.glow-btn` (`app.css`): a quiet outline at rest, a blue
        glowing edge under the pointer.
      - **The Interconnect chip:** the full-width "Show interconnected
        links" button and the status line under it became one row, a pill
        like the relation chips (a three-node glyph and "Interconnect") with
        the count beside it. While it works it says which way, "Linking
        up..." or "Restoring...", its dots pulsing (`WorkingDots`); the full
        sentence stays its name and tooltip.
      - **The detail panel's corner** (`DetailTools`, Patrick: "oof"): a pin
        icon (solid and accent while pinned, its tooltip saying what pinning
        does), a ⋮ menu and the close. The menu lists "Add its references",
        "Add its citers" and "Explore in a new thread", each with its own
        icon, and every icon animates when clicked (the pin drops in, the
        references slide in from the left, the citers out to the right, the
        explore arrow launches). The menu stays open through an expand, so
        its spinner and ✓ show where the click was; the ⋮ breathes while a
        hop runs with it shut; Escape closes it without clearing the
        selection.
      - **The summary first:** TL;DR / Abstract and the Abstract ↗ / PDF ↗
        links now come before the tags, and the tour walks them in that
        order.
      - **"Show fewer" eases shut:** closing swapped to the preview first,
        so only blank space eased and the text snapped back; then, keeping
        the whole list up, the line was released a frame before the preview
        came in and flashed at full height. It now holds the end height
        (`fill: 'forwards'`) until the preview is in, in the detail panel and
        on the card home alike.

- [x] **Switch an answer or ask it elsewhere at any time, and lectures that
      stream on Gemini** *(v9.72.0, 2026-12-17)* — "Answered as a… · …
      instead" and "Ask from … instead" waited for the answer to finish before
      they appeared (Patrick: clickable as soon as possible, interrupting and
      restarting).
      - **Offered at once:** both show the moment the route or the place is
        known, as the turn starts. Mid-answer the line reads "Answering as a
        question", and its tooltip "Stop, and …". Another question's answer
        in flight still holds an older turn's offers back, since the two
        would abort each other.
      - **Taken mid-answer, it restarts:** the run stops and its exchange
        goes (`reroute` drops it as ⚡ Quick response does; `askInstead` as an
        edited question does), then it's asked again the other way or where
        it was typed. Taken on a finished answer, the new one is appended, as
        before.
      - **Switch at any point:** the corrected turn is stamped too, so it
        offers the way back ("Answering as a question · Answer as a lecture
        instead") and the reader can flip as often as they like. Until now a
        correction carried no stamp, to avoid ping-pong, which turned out to
        be what Patrick wanted.
      - **Reworded:** "Answer it instead" became "Answer as a question
        instead" (Patrick: it should say what kind of answer), and "Lecture
        on it instead" became "Answer as a lecture instead" to pair with it.
      - **Lectures stream on Gemini** (found while testing this): Gemini
        sends a function call whole, so through the output tool every beat
        landed at once. On Gemini the lecturer now asks for native
        structured output and parses its streamed text
        (`_writes_beats_as_text`); see docs/bugs.md (Upstream). The guided
        read streams with it.
      - **Help in the same change:** the tour's tags step, the teacher
        README, and the comments in `turnRouted` and the route line.

- [x] **Nova thinking, on the launcher** *(v9.70.0, 2026-12-17)* — closing
      the chat mid-answer left nothing saying Nova was still at it: the
      floating astronaut sat smiling as if idle (Patrick).
      - **The painting:** while an answer is still coming anywhere (an
        exploration's chat or a source's: `App`'s `novaThinking`), the
        launcher is Patrick's thinking Nova (`public/nova-thinking.webp`, the
        ⁰₀° face), cut as the margin paintings are (paper flood-filled to
        transparent, the edge pulled in) and scaled to the still's own box, so
        rest and thinking swap without a jump.
      - **The star across his forehead:** Patrick painted five frames, rest
        plus the star on each of the constellation's four points, and asked
        whether they'd need interpolating. They didn't: the rest frame is the
        picture, the points were measured by differencing each frame against
        it, and the star is drawn over it — a round-capped near-zero dash on
        that path, `pathLength`-normalised, so it glides at a constant speed,
        fading in at the first point and out past the last.
      - **Hovered, he turns and bobs as at rest:** first just a 23° turn to
        stand him up, then the whole choreography. With one painting rather
        than a sheet, the launcher's own frame loop moves the picture:
        `launcherFrames.ts`'s `THINKING_POSES` gives each of the sheet's 76
        frames a turn about (99, 100) and a shift, measured by finding the
        constellation in every frame and comparing its ends with frame 0's.
        The turned painting sits on the standing frame almost exactly, and
        every hover rule (the rest between bobs, finishing the drop when let
        go, unwinding a half-made turn) holds for free. A turn can't swing
        his body round to face us as the painted frames do; at 96px it reads.
      - **Reduced motion:** still, the star lit mid-constellation.
      - **Help in the same change:** the "Meet Nova" tour step and the
        assistant README. The full-size frames stay out of the repo, as the
        other source paintings do.

- [x] **The rail's working marks: a bubbling beaker, a sparkling telescope,
      the Library's rising letters** *(v9.69.0, 2026-12-17)* — the folded
      rail said "still working" with a plain spinner in the beaker's place,
      and said nothing at all for an exploration still answering or a
      library embedding (Patrick: no spinners there; marks that light up,
      like the chat bar's sweeping ring).
      - **Skylab:** folded, while a notebook runs or a place link opens the
        Reader, the beaker *bubbles* (`SkylabIcon`'s `bubbling`): three
        near-white bubbles rise from the bottom, drift in to clear the neck
        and fade out of the mouth, while the beaker's glow breathes on the
        same 1.8s beat. The bubbles alone were barely noticeable at 16px;
        the glow and the brighter, larger bubbles are what made it read.
      - **Explorations:** folded, while any exploration's answer is still
        coming (the rows' three dots, which folding hides), three gold
        sparkles in the helmet's `--seed-ref` twinkle about the 🔭
        (`shell/TelescopeSparkles.tsx`), fading in, flaring and fading out a
        third of a cycle apart, each nudged by eye to sit close to the emoji.
      - **Library:** a pill like Skylab's "Running…", "Embedding…" while a
        source embeds (upload, URL, re-chunk or re-embed: `Sources` holds
        `LIBRARY_EMBEDDING_BUSY` in the busy registry, so it shows with the
        modal closed) or "Answering…" while Nova answers in a source's own
        chats; folded, a, ∑, π and ƒ rise out of the 📚 and fade
        (`shell/LibraryLetters.tsx`), in a new warm parchment
        `--library-ink`.
      - **Tried and dropped along the way:** a glowing dot running round each
        icon's outline at constant speed (a near-zero dash on a
        `pathLength`-normalised track). Kept for neither: the beaker's dot
        gave way to the bubbles, and the telescope was a hand-drawn stand-in
        for 🔭, since an emoji is the font's drawing, with no outline of
        ours to trace. Orbiting the real emoji came next, then the sparkles.
      - **Fixed in passing:** a library space's running answer counted as an
        exploration's, setting the 🔭 sparkling for an answer no rail row
        showed (spaces are never listed). `useExplorations` now splits it out
        as `libraryAnswering`, for the Library item.
      - **Reduced motion:** each holds still, lit — the bubbles in the
        liquid, the sparkles and letters in place, the beaker at full glow.
      - **Help in the same change:** the tour's Library step, the shell,
        Skylab and library READMEs.

- [x] **Remove the Knowledge Graph's 3D view** *(v9.68.0, 2026-12-17)* —
      it served no purpose (Patrick). Added "just for kicks" in v8.14.0, it
      had become a third view nobody used, with its own workarounds.
      - **Gone:** `KnowledgeGraph3D.tsx`, the 3D button in the course
        controls, its navigation hint and ⓘ, the "Loading 3D…" fallback,
        their CSS, and the `react-force-graph-3d` / `three-spritetext`
        packages (`d3-force-3d` stays: the Citation Graph's timeline uses it).
      - **3D-only code in `look.ts` went too:** the z handling in the
        hierarchy force and new-node placement (`hasZ`), the brighter edge
        slate (`edgeColor`'s `bright`), and the optional zoom in `labelled`.
      - **The saved preference keeps its key** (`ca.knowledge3d`), so no
        setting breaks; a stored `'1'` (3D) now opens 2D, pinned by a test.
      - **Help in the same change:** the controls' tooltip and gesture hint,
        the tour's course-controls step, and six READMEs
        (`knowledge/README.md` records what went and where the code is in
        git).
      - Filed and shipped the same day, the first of the Knowledge Graph
        backlog gathered on 2026-12-17.

- [x] **Light a figure's box when its reference is clicked** *(v9.67.0,
      2026-12-17)* — clicking a figure Nova showed opened its source at the
      right page, but nothing marked which thing there was the figure.
      - **Library figures**: v9.64.0 gave every one an exact box, so the
        credit link now carries it after the page
        (`/api/sources/<id>/pdf#page=<p>&box=x0,y0,x1,y1`, PDF points,
        `services/sources/figures.figure_link`), for Nova's answers and lesson
        images alike. `libraryPlace` reads it, `requestSourceOpen` sends it,
        and `App` lights it through `passagesLit` as a place — the red a box
        drawn with ⌥-drag gets once asked about. The box rides in the link,
        so saved answers still open at their page (unlit), and a browser's
        own PDF viewer ignores it.
      - **Paper figures too**: opening one in the paper's Reader (only when
        this exploration has its thread, v9.41.0) now also lights it by its
        label ("Fig. 12.4" → "Figure 12.4", `figureLabel`), in the text and
        PDF views alike; no label, or none found, lights nothing.
      *(The developer, 2026-12-16.)*
- [x] **The chat bar's Model picker spins while it lists the models**
      *(v9.60.1, Patrick, 2026-12-16)*
      - Listing takes a second (`GET /api/settings/models` asks each
        configured vendor live, uncached, on every open, so a key added in
        Settings shows without a reload), and the popover said nothing
        but a plain "Loading models…" on the first open and nothing at all
        on later ones, which refetch behind the old list.
      - Now the shared `.spin` sits beside "Loading models…" where the list
        will go on the first open, and beside the "Answer with" header while
        a later open refetches. Sized to the 11px text (10px, a 1.5px
        border, like the tool cards' status pill): the default 12px stood
        taller than the capitals and read as off centre.
      - Considered and passed on (Patrick): caching the listing server-side,
        keyed by each vendor's credentials, and asking the vendors in
        parallel, which would make a reopen near-instant.

- [x] **Every question in Nova's chat is editable; an edit can be asked from
      the current page** *(v9.59.0, Patrick, 2026-12-15)*
      - **The ✎ on every question**, not only what was typed: a lecture's
        request, Explain, Simplify, a quoted passage, Fix with Nova. The
        old rule (only `ChatMsg.typed` turns) assumed a button's words were
        Nova's boilerplate; Patrick chose creative freedom and one
        consistent chat. An edit goes the bar's way, stamped `typed`, so the
        router decides again (a lecture request edited into a question is
        answered as one). `typed` stays as a record, no longer a gate.
      - **A quoted passage keeps its places** (what its answer lights in the
        paper) while the quoted words are unchanged, and drops them once the
        quote is edited (`questionPassage` on old and new text).
      - **The tag stays** on an edit: asked again where it was first asked.
        Edited elsewhere, the box offers **Chat from current page** (a
        compact `ui/Switch`, off each time; Patrick's label and tooltip):
        on, the edit is asked beside the view on screen and takes its tag,
        without a quoted passage's places. Skylab and Library questions stay
        editable only beside their own file or source.
      - **A narrow chat** gives the row way in steps instead of wrapping (a
        container query on `.chat-edit`): the switch's words take an
        ellipsis, then Cancel and Resend become ✕ and the send arrow, then
        the switch stands alone on its tooltip.
      - **A tour card for every shape of the chat**, "Tags, and editing a
        question" (`TAGS_BODY`): full screen in the home tour, docked or
        popped out in every tool's panel stops. Patrick: without it the tag
        rules would be invisible.

- [x] **Simplify in the Knowledge Graph lesson's highlight menu**
      *(v9.58.0, Patrick, 2026-12-15)* — the lesson's pill reads **Explain ·
      Simplify · Expand · Chat**, giving lessons the plain-words question the
      Reader, Nova's answers and Skylab already had. Simplify sits beside
      Explain (both ask Nova), Chat stays last. It asks the course assistant
      "Simplify, in plain words, this passage from the lesson on *X*", worded
      as the Reader's (`lessonMessage` in `knowledge/assistant/askCourse.ts`
      picks the verb, replacing `explainMessage`), and like Explain leaves
      the graph untouched. The tour's lesson stop mentions it.

- [x] **Darker chip edges in light mode, and the Library's upload status
      anchored right** *(v9.57.3, Patrick, 2026-12-15)*
      - **The chips** (Model, Library, Paper filters, Execution Mode) take
        the Abstract/PDF buttons' light-mode edge: a `--muted` border at
        45% and `--composer-shadow`, under `:where(:root[data-theme='light'])`
        so hover, `.on` and the docked bar's borderless circles still win.
        Renaming their titles and tooltips was considered and dropped
        (Patrick: the current ones are fine).
      - **The upload rows' status** ("embedding N%" and its spinner) sat
        mid-row at a different place on each: the progress bar still said
        `grid-column: 1 / -1` from a grid the flex row no longer was, so it
        sat at zero width as a third item and `space-between` centred the
        status. The bar now takes its own line (`flex-basis: 100%`), the
        status anchors right, and the bar shows again.

- [x] **The setup's AI page says what's optional plainly** *(v9.57.1,
      Patrick, 2026-12-15)* — "This is optional. Without it, the app runs
      with reduced functionality…" became "Without an AI provider, the app
      runs with reduced functionality…": the sentence names what's missing
      instead of pointing back at "it".

- [x] **The first-run setup's pictures: a database in the data providers'
      corner, and each AI provider's mark in its box** *(v9.57.0, Patrick,
      2026-12-15)* — page one now carries the rail's data-source cylinder in
      the header's top-right corner, as page two carries Nova.
      - **The cylinder** is the rail's own drawing, moved to
        `ui/DatabaseGlyph.tsx` so the two share it, and drawn in the rail's
        colour (`--text`). Patrick, at review: a bit smaller than Nova's 52px
        box (it's a 44px box, about 29 by 34 drawn, beside Nova's figure at
        about 41 by 50), and centred where Nova is: 4px above and below to
        keep Nova's 52px height, no side margin, so both sit about 22px from
        the right edge.
      - **The provider marks** (Anthropic, OpenAI, Gemini for Google,
        Ollama) sit in each box's top-right corner at 18px
        (`setup/VendorMark.tsx`): Simple Icons' shapes (v16.41.0, CC0 icon
        data; the marks stay their owners' trademarks, used to name each
        provider), inline in `currentColor` so one copy serves both themes.

- [x] **Skylab's highlight menu: Explain · Simplify · Chat**
      *(v9.55.0, Patrick, 2026-12-15)*
      - Highlight anything in the open note or notebook (a note's source or
        preview, a cell's code or rendered Markdown, an output) and the
        shared `selection/` pill offers the Reader's three actions. Explain
        and Simplify ask Nova about the file at once through `askSkylab`, so
        the question is tagged with the file; Chat attaches the passage to
        Nova's bar (App's `quote`, keyed `'skylab'`). Hidden while Nova isn't
        set up: App passes `onAssistant` only then.
      - **Code is read from CodeMirror**, not the page (`skylab/highlight.ts`):
        a CodeMirror line is a `<div>`, so the browser's reading of a range
        runs lines together; the editor's selection keeps lines and
        indentation.
      - **The question names where**: "cell 3 of “q.ipynb”", "the output of
        cell 3 of …" (`Cell`'s new `data-cell-number`), or the note's name.
      - The tour's note stop and Nova's tip in Skylab mention it.

- [x] **Skylab's tree picks several files: copy, paste, delete, drag**
      *(v9.54.0, Patrick, 2026-12-15)*
      - **⌘-click** (or ⌘⇧, Ctrl elsewhere) adds or drops a row; **⇧-click**
        picks the run on screen from the last row clicked (`visibleRows`).
        Neither opens or folds anything; a plain click, Escape, or a
        rename or move drops the pick. Files Skylab can't open (`.pt`,
        logs) are `aria-disabled` now rather than `disabled`, so they can
        be picked.
      - **One band per run**, as VS Code's explorer draws it: picked rows
        next to each other join (`joins-above`/`joins-below`), rounded only
        at the run's ends, with no focus ring cutting it.
      - **Right-click → Copy, Paste, Delete** at the pointer, for the pick
        the row is in, else the row; **⋮ stays the row's own** (Rename,
        Delete). **⌘C / ⌘V** in the tree too. A row inside a picked folder
        goes with it, never twice. Copy is Skylab's own clipboard, kept
        until the next Copy.
      - **Dragging a picked row moves the whole pick.**
      - **Backend: `workspace.copy` + `POST /api/skylab/copy`** — a file or
        folder into a folder, numbered when the name is taken (`notes
        2.md`). Hidden files stay behind, so a copied paper folder never
        becomes a second home for its paper (`locate` finds folders by
        marker); copied notebooks are stamped with the paper they had.
      - Tour's "Your files" stop and both Skylab READMEs updated; covered
        in `test_workspace.py`, `test_skylab.py`, `Skylab.test.tsx`,
        `paths.test.ts`.

- [x] **Skylab's tree loses its new-item row; the run mode's ▷ fits its bar**
      *(v9.53.0, Patrick, 2026-12-15)*
      - **No + Note / + Notebook / + Folder row** above the file tree:
        things are made from a folder's **+** menu (v9.52.0) and the empty
        page's + New Note / + New Notebook. The row's container query (its
        words dropped when the panel was narrow) and the panel's
        `container-type` went with it, as did its tour stop; the "Your
        files" stop now says what a note and a notebook are. Known gap: a
        folder at the very top of Skylab can no longer be made in the app.
      - **The run mode's ▷** in Nova's question box sat on the text
        baseline, reading low, and filled only 10 by 13 of its 24 box,
        reading small beside the model's network glyph. It's `display:
        block` now, like that glyph (`.run-glyph`), and a larger triangle,
        a touch right of centre where a triangle looks centred.

- [x] **Skylab's row menus: + makes things, and both float**
      *(v9.52.0, Patrick, 2026-12-15)* — two polish items on the file tree.
      - **A folder's + is the "new" menu**: *New note*, *New notebook*,
        *New folder*, each with the tree's own glyph. It used to make a note
        at once, while "New folder inside" and "New notebook inside" sat in
        ⋮, which now keeps only *Rename* and *Delete*.
      - **The menus float above the Files modal and the panel** instead of
        being clipped inside them (the modal and the tree both scroll). As
        with the explorations' row menus, they're `position: fixed`, placed
        under the button they opened from (above it when there's no room
        below), and a scroll that moves the row, or a resize, closes them.
      - Tour's "Your files" stop and `skylab/README.md` updated; pinned in
        `test/skylab/Skylab.test.tsx`.

- [x] **Skylab's folded file tree opens in a modal**
      *(v9.51.0, Patrick, 2026-12-15)* — folded, the strip's purple *File
      Explorer* folder unfolded the panel, doing what » at its foot already
      did. It now opens the tree in a modal beside the strip, as the folded
      app rail's speech bubble opens the explorations: the same native
      `<dialog>` and frame (`.explorations-dialog`), placed by the folder's
      own position and titled **Files**.
      - **One tree, moved, not copied.** While the modal is open the tree
        renders there instead of in the folded panel, so the rename that
        greets a new note happens in the tree on screen.
      - **It scrolls sideways.** Files nest deeper than explorations, so in
        the modal names keep their full length (no ellipsis), every row is as
        wide as the widest, and the tree scrolls both ways under a header
        that stays put.
      - **Opening a note or notebook closes it**; a folder only unfolds.
        Escape closes it, except mid-rename, where it abandons the rename
        (the rename input now `preventDefault`s its Escape).
      - The tour's "Your files" stop and `skylab/README.md` say so; pinned in
        `test/skylab/Skylab.test.tsx` (jsdom's `<dialog>` lacks
        `showModal`/`close`, so the test supplies them).

- [x] **Skylab's tour, reorganized, and a file tree that opens for it**
      *(v9.49.0, Patrick, 2026-12-14)* — the tour was thin, out of order, and
      its stops inside the file tree pointed at nothing when the tree was
      folded.
      - **The tree opens for its stops.** Its two stops stage
        `'skylab-tree'`; App hands the tour's stage to Skylab (`tourStage`),
        which shows a folded tree while it's set (`treeShown`) without
        touching the remembered choice, so the tree folds again once the
        walk moves on. Pinned in `test/skylab/Skylab.test.tsx`.
      - **The new order follows the work** (Patrick's reorder at review):
        what Skylab is and its two ways in; where the files are; the tree;
        + Note / + Notebook / + Folder, spotlit as one row since the stop
        names all three; writing Markdown; running a notebook (split off
        the + Notebook stop, which carried it all); Nova beside the
        notebook, Chat with Nova and the docked panel's shared stops, as
        every other tool tour has; and last **Execution Modes**, a new stop
        on the run-mode switch itself.
      - **Fixed on the way:** "Where the files are" sent readers to
        Settings → General (it's Settings → Skylab); the run-mode button read
        "Ask" while its menu and tooltip said "Accept edits", so it says
        "Accept edits" now; and its popover is titled **Execution Mode**,
        not "Nova in notebooks", ready for the Backlog's "Execution Mode
        beyond notebooks".

- [x] **"The diagram above…" shows its diagram in the Reader's concept
      cards, and a figure that won't load keeps its caption** *(v9.47.0,
      Patrick, 2026-12-14)* — a Knowledge Graph note's card in the Reader
      showed its lesson's first paragraph, and that paragraph often said
      "the diagram above" about nothing.
      - **Why.** Every lesson with a lead image opens on it (all eight saved
        lessons that mention a diagram, figure or image "above"), and the
        Knowledge Graph's panel draws it first, but the card stripped the
        `<<FIG n>>` marks out and showed text alone. Now `lessonOpening`
        returns the opening with the images the lesson shows above it: the
        lead image first (`splitLead`), then any whose marker comes before
        the paragraph (`splitAnswer`). They're drawn with `FigCard`, kept 160px
        tall, and open in the Reader's lightbox.
        `test/reader/ConceptCard.test.ts`.
      - **Then the image itself was broken**, in the panel too: both library
        sources Patrick's lessons cited were dead. *Reinforcement Learning:
        An Introduction* had been removed and added again on 2026-12-09, and
        a source gets a new random id each time, so
        `/api/sources/<old id>/figure/<n>` 404s; the browser drew its
        broken-image icon and the alt text, the tutor's description. Two
        fixes shipped:
        - **`FigCard` keeps the caption when the image won't load**, under a
          line saying why (`missingReason`: a library figure's source is no
          longer in the Library; anything else just couldn't load). Every
          place figures show gets it: the cards, the lesson panel, chat.
        - **A one-off repair of Patrick's `sessions.db`**: 17 references to
          the book's old id in 2 sessions moved to its new one, after all six
          figures cited were checked against the re-added book's manifest
          (same figure, same page). The other dead source isn't in the
          Library any more, so it keeps the fallback.
      - **Filed, not built:** "Pin the figures a lesson or answer cites"
        (Backlog, Enhancements & tech debt). A snapshot of each cited
        figure, a carve-out from `docs/pdf-mining.md`'s rule that pixels are
        never stored. Weighed against stable figure addresses and
        content-hashed source ids, both set aside there.

- [x] **Reader highlights that stay lit, gold known-concept chips, firmer
      light-mode paper links, node size in the tour, and no jump to the
      Citation Graph** *(v9.46.0, Patrick, 2026-12-14)* — the easy half of
      nine notes filed that morning, shipped as one polish batch.
      - **A margin note stays lit while its card is open.** Hovering a
        Criticisms note lit its passage in sage and its curve, and a
        Knowledge Graph note's curve to its heading glowed gold, but moving
        the pointer onto the card the chip opened, or tabbing into a pinned
        one, put them out. Now a note is lit while it's hovered or focused
        *or* one of its chips' cards is open, previewed or pinned (`.lit` on
        the note). Criticism notes ask `Reader` for their passage by slot
        (`lightCriticism`) and the newest request shows, so one card closing
        can't put out a passage another note just lit, and a pinned card's
        passage comes back once a note hovered over it lets go. The tour's
        Criticisms stop says so.
      - **Known concepts keep their gold outline** (Patrick's add-on at
        review): a green-edged chip read as the Criticisms notes' sage, so
        only the ✓ is green now. And the ✓ was clipped: it grows in from
        zero width inside `overflow: hidden`, and its open width, 0.8em, was
        narrower than the bold glyph. It is 1em now, centred.
      - **Abstract ↗ / PDF ↗ chips have an edge in light mode.** Light's
        `--border` sat a hair off the white card. The shared `PaperLinks`
        chips (card home and detail panel) take a muted-ink edge and the
        composer's 1px shadow there, under `:where()` so the blue hover glow
        still wins on specificity.
      - **Node size is in the Citation Graph tour**: its first stop ("The
        bigger a paper's circle, the more often it has been cited") and
        "Reading the graph" (every node but the seed, whose size is fixed).
        Until now it was explained nowhere; the rest of "Teach the visual
        vocabulary" stays open.
      - **A finished build no longer yanks the reader to the Citation
        Graph.** `loadGraph` ended with an unconditional
        `threadToolSet('graph')`, so opening the graph and walking to the
        Reader or Criticisms while it built pulled you back when it landed,
        and so did a settings-change rebuild run while you were on a card.
        Now it switches only when the reader was on the graph (or on a fresh
        exploration with no paper yet) both when the build began and when
        it finished; otherwise the graph waits on its card.
        `test/store/workspace.test.ts` pins all three cases.

- [x] **A chat figure's chip opens its source, and a chip's blue words
      are links** *(v9.41.0, Patrick, 2026-12-09)* — the trace's "🖼 Showed
      Figure 1 of …" chip ends in a blue **source**, which goes where the
      figure's caption does, through one shared `figures/FigureLink`: a
      library figure to the viewer at its page, a web image to its page, and
      a paper's figure to its Reader at the figure (`requestReaderJump`,
      `figure:3` off the label) **when the paper already has a thread in this
      exploration** (Patrick: never a new thread or exploration for a
      figure), else its arXiv page. The figure event carries the paper's node
      id (`Figure.paper`) for that. A read chip's "full text" / "summary"
      opens the paper as its `[n]` would (`ReadTrace.paper`/`url`). Every
      clickable blue word in a chip is underlined at rest, in a fainter blue,
      firmer on hover (it used to underline on hover only), and a count's ▸
      caret sits at the middle of the digits rather than on the baseline
      (`vertical-align: middle` centres on the lowercase x-height, which
      still read low beside "6 passages"). Saves from before keep plain
      words.

- [x] **Skylab and Settings polish** *(v9.41.0, Patrick, 2026-12-09)* —
      - **The notebook bar's "Saved" ends where its buttons end.** A narrow
        bar wraps and the status dropped to the bar's right edge, past a
        wrapped row of buttons. CSS can't see where wrapped items stop (the
        wrapping box is as wide as its line), so
        `skylab/notebook/statusUnderActions` measures them and gives the
        status the difference as a right margin, on every resize.
      - **The file explorer's + Note / + Notebook / + Folder fold to icons
        below 290px** of panel, not 330px: they measure about 282px, so the
        edge can come up nearly to "+ Folder" first (Patrick). Their words
        still trim to "…" if a font runs wider.
      - **"📁 Change" is "📁 Browse"**, in the Skylab folder and config file
        rows: the Open-with list's button at rest, lit blue (wash, outline,
        words) on hover only, and no focus ring, which the OS chooser left on
        it as it handed focus back.
      - **"Show all authors" eases its line open and shut** (`ui/AuthorList`,
        a height animation on the card's line, off under reduced motion).

- [x] **⌥-drag a box over a page in the library's viewer, as in the
      Reader; answers light their passage there** *(v9.40.0, Patrick,
      2026-12-09)* — the library's viewer (v9.31.0) is the Reader's
      `PdfView` over `source:<id>`, but had only text highlights. Now hold ⌥
      (Alt) and drag a box over an equation, a figure or a table
      (`reader/useBoxDraw`): its words are read at once (`pdf-passage` with
      `places`), and its Explain, Simplify or Chat sends the place along, so
      the server crops it from the book (`paper_pdf_url` resolves
      `source:<id>`) and Nova sees a picture of it. A box with no words is
      quoted as `BOXED_AREA` ("the boxed area, pictured"), and the controls'
      ⓘ teaches the gesture.
      - **Answers light their passage on the page** (Patrick, from the first
        browser test), the Reader's way: the passage a highlight or a box
        asked about, else the answer's ⟦quotes⟧, lit in place when the answer
        finishes, and lit and scrolled to when its bubble is clicked (again to
        turn it off). The Reader's logic moved into a shared hook,
        `assistant/useAnswerPassages`, keyed by the view (`source:<id>` here,
        the thread id there) in `store/highlight`, and only answers to
        questions asked beside this source light anything.
      - **Esc lets go of one thing at a time**: the contents, then a drawn
        box, then the lit passage, then the viewer. The first fix read the
        box's state in a later keydown listener, and passed its test, but in
        the browser Esc closed the viewer with the box: a real keypress runs
        React's re-render between listeners, so the later one saw the box
        already gone, while jsdom's synchronous dispatch never does. The
        viewer now reads what's on screen from a ref, in the window's capture
        phase, before anything else handles the key.

- [x] **Explain · Simplify · Chat on Nova's own answers**
      *(v9.35.0, Patrick, 2026-12-09)* — the highlight pill
      (`selection/SelectionMenu`) worked over a lesson and over the Reader's
      page, but not over the chat. Highlight a passage in one of Nova's
      answers and the Reader's three come up: Explain and Simplify ask about
      it where the bar would (the view on screen, or General, never placed
      elsewhere), and Chat attaches it over the bar for your own question,
      held by the panel since it is the chat's own passage rather than a
      tool's. **Answers only** (Patrick): your own turns are what you wrote.
      While Nova is answering, only Chat is offered. Letting go of a highlight
      no longer counts as a click on the answer, which had re-lit its papers
      under the menu. **The full-screen chat stretched the pill to 720px**
      on first try: `.teacher.landing > *` sizes every child to the reading
      column, so the pill renders on `<body>` through a portal.

- [x] **A figure in Nova's chat leads to its source, as a lesson image's
      does** *(v9.35.0, Patrick, 2026-12-09)* — a lesson image's credit was a
      link (`AnswerFigure.link`, v8.24.0), but Nova's figures (`show_figure`,
      `show_source_figure`) carried none, so "**Figure 1.1** · *Source*" went
      nowhere. The `Figure` event now carries `link`: the paper's page
      (arXiv abs, else its URL), or the library PDF at the figure's page.
      The label leads where the credit does, since it is what a reader clicks
      first, and a link to a library PDF opens the **library's own viewer**
      at the page (`requestSourceOpen`, as an `[Sn, p.N]` citation does since
      v9.31.0), lesson images included; ⌘/Ctrl/Shift-click still gives the raw
      PDF. Since the caption now carries the source, `skills/figures.md` tells
      Nova **not to link it again in the prose** before the figure, and to say
      what the figure shows and why it's in the answer instead (Patrick).
      Saved turns from before keep a plain-text credit.

- [x] **Skylab's explorer edge glows as wide as the rail's**
      *(v9.30.3, Patrick, 2026-12-05)* — hovering or dragging the file
      explorer's right edge lit a purple bar 4px wide, against the left
      rail's 3px blue. The rail's handle straddles its border, so its 3px
      band covers the 1px line; Skylab's panel clips its handle inside the
      border, so the 3px band sat *beside* the lit border, 3 + 1. The band is
      now 2px, making 3px with the border, still flush with no dark gap.

- [x] **Browse for the Skylab folder**
      *(v9.30.2, Patrick, 2026-12-05)* — the Skylab folder setting gains
      the **📁 Change** button the config file's Location row already had,
      so a folder can be picked rather than typed. It reuses the native
      chooser behind `POST /api/settings/pick`, which takes an optional
      `{"kind": "folder"}` body to open a folder dialog instead of the JSON
      file one (`osascript choose folder` on macOS, `FolderBrowserDialog` on
      Windows, `zenity --directory` elsewhere; macOS's trailing slash is
      trimmed). A cancelled pick changes nothing. **Verified by**
      `routes/test_settings.py` and `frontend/test/settings/SkylabDirInput.test.tsx`,
      and in the browser on macOS; the Windows and Linux dialogs are untried.

- [x] **Quick search's full-row highlight; glowing paper links**
      *(v9.30.1, Patrick, 2026-12-05)* — two small touches. In the quick
      search, a paper row's hover and selection shade stopped short of its
      **Chat about** button, so the band looked clipped; the shade now
      lives on the `.mention-paper` wrapper (lit through `:has()` on the
      inner row's state), so it runs the full width, button included, while
      the button itself still lights only under the pointer. And the shared
      **Abstract ↗ / PDF ↗** chips (`ui/PaperLinks.tsx`, in the Citation
      Graph's detail panel and a paper's card home) gain a glowing blue
      outline on hover and keyboard focus, the tool cards' neon glow in
      miniature.

- [x] **Animate the rest of the UI — panels and the graph's find bar**
      *(v8.8.0–v8.11.0; closed 2026-12-05)* —
      the sibling of "Animate the arrival of the graph" (below) and of the
      chat motion that shipped in v6.15.0. Patrick's examples: the
      **teacher's side panels** opening and closing, and the **graph's local
      search bar** (`graph/controls/FindBar.tsx`) appearing; the wider ask is
      *"animate everything"* — anything that today cuts between two states.
      Do it as **one motion language**, not per component: a shared duration
      and easing as CSS tokens, used everywhere, so the app moves with one
      voice. Every addition needs a `prefers-reduced-motion` path — several
      stylesheets (`shell.css`, `teacher.css`, `detail.css`,
      `settings.css`) already have one to extend. Start with an inventory of
      the cuts; some transitions can't be done in CSS (mount/unmount, `flex`
      shorthand changes) and need either a stay-mounted-and-hide approach
      or FLIP, so the inventory decides the cost. *(From the `todos.md`
      inbox, 2026-10-02.)*

      **In progress — the order Patrick picked (2026-10-06) from the
      inventory:** (1) shared motion tokens + popovers/menus ✓ and (2) the
      find bar ✓, both **shipped in v8.8.0**, with exits as well as
      entrances via `ui/usePresence` (see [docs/history.md](docs/history.md));
      (3) the assistant and detail panels ✓, **shipped in v8.9.0** — they
      slide by negative margin (`panel-in`/`panel-out`) so the canvas
      glides with them; (4) modals and folding sections ✓, **shipped in
      v8.10.0** — modals via `usePresence`, folds via `ui/Fold` (grid-row
      height), and the graph controls now fold away into a sliders button.
      (5) the thread/exploration switch ✓, **shipped in v8.11.0** — the
      canvas fades in on every explorer remount (fade-in only: a crossfade
      would mean two live explorers at once). Still to do: (6) the graph's arrival,
      which is its own ticket below. Use the `:root` motion tokens in
      `index.css` (`--ease-rise`/`--ease-fade`, `--motion-pop`/`-morph`/
      `-exit`/`-panel`/`-modal`/`-fold`/`-switch`), `usePresence` for anything that
      leaves, and `Fold` for anything that opens in place.

      **Closed 2026-12-05 in a Backlog audit:** steps (1)–(5) shipped in
      v8.8.0–v8.11.0, each with its own entry below. Step (6), the graph's
      arrival, stays open as its own ticket, "Animate the arrival of the
      graph".

- [x] **The dock names its exploration: `Exploration ▾ › Chat ▾`**
      *(v9.24.0; Patrick, 2026-12-04)* — the line under Nova's docked title
      named only the chat ("In …"), so moving to another exploration meant
      opening the rail. It's now a breadcrumb: the exploration first, its own
      menu of the rail's list (`useExplorations`, newest-updated first, the
      current one ticked) with ＋ New exploration, then › and the chat
      picker as before, minus its "In". The new
      `assistant/DockExplorationPicker` gets the list and the rail's own
      open/new handlers through App → Teacher, so a click lands exactly where
      the rail's would. A new exploration not yet saved heads it by its
      record's title. Both names ellipsize, the exploration capped at 55% so
      the chat stays readable. **The 🗑:** Patrick wasn't sure what the new
      half meant for it; it stays after the chat, the thing it deletes, and
      deletes only the chat. Renaming and deleting explorations stay in the
      rail's ⋮, since a bin that could take every chat with it is too heavy
      for a header. The tour gains a `dock-exploration` stop, and its chat
      and 🗑 stops say where they sit now. Covered by
      `test/assistant/DockExplorationPicker.test.tsx`.

- [x] **Abstract ↗ and PDF ↗ on the card home, and the abstract from the
      Reader** *(v9.24.0; Patrick, 2026-12-04)* — the Citation Graph's
      detail panel linked a paper's abstract and PDF; its card home didn't.
      Those chips are now one component, `ui/PaperLinks` (with `pdfUrl`, the
      rule for which PDF: arXiv's, else the provider's free `oa_pdf`, else
      none), shown by both, under the card home's summary. The abstract is
      the paper's `url`, which every provider fills: arXiv's page, else a
      Semantic Scholar page, a DOI, or an OpenAlex work. The Reader's "Not
      on arXiv" state, where no free copy exists anywhere, now offers
      **Open the abstract ↗** to that same page. Covered by
      `test/tools/ToolCards.test.tsx` and `test/reader/Reader.test.tsx`.

- [x] **A background build stays off the other tools** *(v9.22.1; Patrick,
      2026-12-04)* — start a Citation Graph build, back out with ↑ while
      it's still building, then open the Reader or the Knowledge Graph: the
      "Building graph…" card and its scrim came back over a view that never
      needed the graph. The overlay was gated on `loading && tool !==
      'cards'` (v9.11.0 kept it off the cards when the card spinner landed),
      so every tool but the cards counted as waiting on the build. It's now
      `buildCovering = loading && tool === 'graph'` in `App.tsx`, which also
      drives the ↑'s `over-scrim` lift: only the Citation Graph is covered,
      and going back to it mid-build brings the card back. A first cut also
      covered General (no cards to carry a spinner); Patrick asked why, and
      no build ever runs there, so it was dropped. Covered by
      `test/App.test.tsx`; the existing overlay test now builds on the graph
      rather than the Knowledge Graph.

- [x] **Settings ▸ Graphs: Citation Graph and Knowledge Graph** *(v9.22.0;
      Patrick, 2026-12-03)* — the Graph settings section is now **Graphs**,
      split into two sub-pages the way Agents splits into Model Providers and
      Agent Settings. *Citation Graph* holds all four existing rows
      (automatic sizing and the three recent-years numbers). *Knowledge
      Graph* has no settings yet. Patrick wanted the structure in place
      anyway, so it's shown greyed out and inert, in the nav and on the
      section's landing page, with a tooltip saying it has no settings yet.
      A page entry opts into that with a `disabled` reason, which both the
      nav button and the landing link read; giving it rows later means
      dropping the field and tagging the rows `page: 'knowledge'`. The
      section's blurb now describes both graphs. The settings tour's Graph
      size stop stages `graph/citation`, and the main tour's count-slider
      step and the user guide now say Settings ▸ Graphs ▸ Citation Graph.

- [x] **Even chips, evenly spaced icons, and a ⋮ menu nothing clips**
      *(v9.21.1; Patrick, 2026-12-03)* — three fixes. **Chip heights:** in
      the full-screen chat's tool row, 📚 Library filters stood a few px
      taller than Model and Paper filters, because an emoji's line metrics
      are taller than text or a drawn SVG. The 📚 glyph now sets
      `line-height: 1`, and the row's chips are pinned to 26px (Paper
      filters' natural height), so no icon or font fallback can make one
      taller again. **Docked icon spacing:** Model and 📚 inside the docked
      ask bar looked far apart, then uneven. The eye measures ink, not boxes:
      the network glyph fills ~12px of its 15px box, while send's solid
      circle starts at its box edge. The circles went 34px → 30px, and 📚 was
      pulled in so the ink gaps on both sides of 📚 match. Then Patrick asked
      for 3px more air everywhere, so both gaps are ~17px. **Lesson
      recorded:** the first two passes were measured on a mock-up (the
      landing's pickers moved into the bar), where 📚 is a bare
      `.scope-wrap`; docked, it's wrapped in `.source-presence` (its
      slide-in slot), so a `.scope-wrap + .scope-wrap` rule matched nothing
      on the real bar. Measuring a real docked bar found it. The rule now
      targets `.model-picker + .source-presence`, whose slot animation
      already runs the same margin, so the slide still lands smoothly.
      **⋮ menu clipped:** a row's menu was absolutely placed inside its list,
      and both the Explorations dialog and the rail's sessions band scroll
      (`overflow: auto`), so the last row's Delete was cut off at the
      dialog's edge. The menu is now `position: fixed`, placed from the
      row's on-screen box, and flips above the row when there's no room
      below. A scroll that moves its row, or a window resize, closes it; a
      chat streaming in elsewhere doesn't. Covered by
      `test/shell/SessionRow.test.tsx`.

- [x] **Nova blasts off from the full-screen chat's top-left margin**
      *(v9.21.0; Patrick, 2026-12-03)* — Patrick painted Nova blasting off
      on a tractor-beam ring and asked for it at the top of the left margin,
      opposite the waving Nova (v9.7.0). **The cut**
      (`public/nova-blastoff.webp`): the painting faced away from the column,
      so it was mirrored first. Then the paper was keyed out against white
      like the wave's, with three additions. (1) The beam's rings enclose
      pockets of paper that no border flood-fill reaches, so enclosed paper
      outside the figure's convex hull is keyed out too (inside the hull it's
      the body's highlights, kept). (2) The exhaust ran off the painting's
      bottom edge and cropped flat, so its alpha is feathered to nothing over
      the last 50 source rows. 170 rows was tried first and erased the
      trail. (3) A pale glow keyed against white becomes a translucent deep
      blue, which is a glow on white but a dark smudge on the dark page. So
      the paper's alpha is lifted above its grain (7%), and the bluish pixels
      are recoloured light cyan, which reads as light on both themes.
      **Placement:** it shares the wave's `.nova-margin` rules and overrides
      the anchor: 24px left of the column, 64px down (24px was too high). It
      is drawn 112px wide, not 80px, because the beam fills the bottom of the
      picture, so at 112px Nova himself matches the wave's size. That gives
      it its own hide width (a 960px content box), so on a narrowing window
      it goes a little before the wave. Patrick offered to AI-paint a longer
      exhaust if the faint trail ever bothers him; the cut would take it
      as is. The source JPG stays out of the repo like the others.

- [x] **The 📚 Library filters chip animates in with the first source and out
      with the last** *(v9.13.0; Patrick, 2026-11-29)* — the chip used to pop
      into Nova's tool row (or the docked bar) on the first upload and vanish
      when the last source was deleted, so Paper filters jumped sideways each
      time. Now it arrives in two beats. First its slot slides open from
      nothing, so its neighbours glide aside: `Fold`'s grid-track trick turned
      on its side, plus a -6px margin that cancels the row's flex gap. Then
      the chip slowly rises 8px and fades up, 600ms on ease-in-out. Leaving
      plays the same motion backwards, a little quicker: the chip sinks and
      fades, then the slot eases shut. The design went through three of
      Patrick's passes. Slot-and-fade together felt unsmooth, so the chip
      became a separate, slower rise after the slot. Then the exit read as
      jagged next to the entrance, because it ran 160ms on the app's usual
      `--ease-fade`, which accelerates too hard for this. So the exit became a
      mirror of the entrance. The exit runs through `ui/usePresence`, which
      gained an optional per-caller fallback because this exit (about 640ms)
      outlasts the hook's default 600ms. During the exit the chip keeps
      drawing its last sources, so the badge never flashes "0". The entrance
      plays only after the picker has seen the library loaded *and empty*,
      so the startup fetch and a remount between landing and docked never
      replay it (`useSourceScope` now exposes `loaded`). Reduced motion skips
      both. Pinned by `test/teacher/SourcePicker.test.tsx`.
- [x] **A paper's tool cards show when their tool is busy in the
      background** *(v9.11.0; Patrick, 2026-11-06–17)* — leave a tool
      mid-load and go back up to the card home, and nothing there said it was
      still working. **Now a busy card wears the composer's working ring** in
      its own accent (border lit, faint white streaks sweeping round it; lit but
      still under reduced motion) and **a pill in its top-right corner names
      the work**: Building, Writing, Reading, Gathering, beside a small spinner.
      A first cut put a bare spinner at the end of the title's row; Patrick
      asked for the ring, and the pill keeps a word on it. **What counts as
      working:** the Citation Graph's build (`workspace.loading`); any Knowledge
      Graph breakdown, lesson or refit for the thread; Criticisms' gather for the
      paper; and, added at review, the Reader reading the paper in. The last
      three register in **`tools/busy.ts`**, a counted key map with a
      `useSyncExternalStore` subscription (`markBusy` / `trackBusy`), because
      their work already lived at module level to outlive the component but
      nothing re-rendered the cards when it changed. The Reader used to abort
      its fetch on leaving; it now shares one read per ref (`readDocument`), so
      a return joins it rather than starting over. **Two fixes rode along:** a
      build backgrounded this way no longer lays the full "Building graph…" card
      over the cards, and **the ↑ back to the cards is live during a build** —
      it sat under the build's scrim (z-index 5 under 15), so it looked
      disabled and there was no way out but to wait (`.tool-nav.over-scrim`).

- [x] **The Reader's reference list is clickable, like its inline
      citations** *(v9.10.0; Patrick, 2026-11-06–07)* — a `[13]` in the text
      opened a citation card, but the same entry in the references at the
      bottom was inert apart from its DOI/arXiv links. **Each entry is now a
      trigger** (`ReferenceEntry` in `Reader.tsx`): its `[13]` label wears the
      citation accent and previews the card on hover, and a click anywhere on
      the entry pins it, anchored to the label so the card sits tight under it.
      The entry's own links keep their clicks, and a click that ends a text
      selection is left to the highlight menu (the references can be asked
      about like any passage). The entries carry the very ids the inline cites
      point at, so the card needed no new data; `CITE_TRIGGERS` adds them to
      the card's trigger selector so a press on one is its toggle rather than
      "a click elsewhere". A card opened from the list leaves **Reference ↓**
      out (`inList`, read from the card's new `anchor`) — it would go where the
      reader already is. **Two touches at review (2026-11-07):** a TL;DR cut
      to the card's four lines now has a **Show more** under it — measured, so
      a short one gets no button (`Tldr` in `CitationCard.tsx`) — and the mark
      "Reference ↓" leaves on the entry moved from the Reader's red to the
      citations' blue, matching the card that sent it.

- [x] **Nova turns to you and bobs while hovered** *(v9.9.0; Patrick,
      2026-11-01–03)* — the launcher astronaut is **re-cut from Patrick's
      cleaned-up second video**: its paper background keyed out frame by
      frame (a flood that stops at his ink outline, the paper's white unmixed
      from the soft edge so no halo shows on the dark page), his orange eyes
      and mouth shifted 15° of hue to **gold**, and the visor's constellation
      line lightened to the **pale sky blue with a soft glow** it has in the
      landing painting and `nova-wave.webp`, the glow kept inside the visor.
      (Adding his life-support pack with Runway was tried first and dropped:
      it wouldn't come out the way Patrick wanted.) **The motion:** hovered,
      he turns to face you and **bobs for as long as the pointer stays** —
      the rise, the video's half-second hang at the top, the drop and its
      dip, a spring rebound, then a 0.5s rest before the next rise; let go,
      he finishes the drop he is in and turns back. A turn let go of half way
      unwinds and a turn back hovered again runs back into the bob, so no
      change of mind jumps a frame; both turns run 1.25× the video. **Why a
      sprite sheet:** an `<img>` can't hold or loop part of an animated WebP,
      so `astronaut.webp` gave way to `astronaut-frames.webp` (76 frames,
      8 × 10) painted a frame at a time, with the choreography in
      `assistant/launcherFrames.ts` — a pure `nextFrame` plus a
      `frameDuration` for the rest and the quicker turns. **The rebound** is
      a simulated damped spring that takes over at the instant the video's
      spring-back rises fastest, so his momentum carries him past rest; his
      settled pose is shifted along its path. **Recorded so nobody repeats
      them** (all in `assistant/README.md`): replaying the dip's frames
      backwards read as a stutter step; a gentle lift begun after the video
      had slowed him to rest read as floaty; and borrowing the video's arm
      poses so his arms bounce too looked like skipped frames.

- [x] **"Take the tour" is "Help"; the spotlight stays on its target**
      *(v9.8.3)* — the rail's tour item now reads **Help** (same **?** glyph,
      same tooltip). And on a fresh window the first-launch tour's highlight
      box sometimes sat beside what it was pointing at: the tour measured its
      target once and re-measured only on resize and scroll, while the page
      was still settling (fonts swapping in, panels animating open), none of
      which fires an event. `tour/Tour` now tracks the target every
      animation frame while a step is up, re-rendering only when the rect
      actually moves, and scrolls a target into view once on arrival rather
      than on every scroll. Guarded by a test that moves the target with no
      event at all. *(Patrick's ask, 2026-11-02.)*

- [x] **Nova waves from the full-screen chat's margin** *(v9.7.0)* — Patrick
      painted Nova waving and asked for it in the right margin of the
      full-screen chat. **The cutout:** the painting is on white paper, so
      `public/nova-wave.webp` is the paper flood-filled away from the border
      to transparent, the edge pulled in 2px and the white fringe
      un-premultiplied, which leaves one cut that sits on both themes with no
      halo. **Placement** took five rounds in the browser. Nova appears only
      once the chat has a conversation, since the empty landing already shows
      the tractor-beam painting. He's centred in the gutter right of the
      720px column, his feet 16px above the ask bar, and scales between 80px
      and 36px with that gutter. The landing is a CSS size container, so the
      gutter is measured from the landing's width, which the rail eats into,
      not the viewport's. **Recorded so nobody repeats them:** (1) hiding Nova
      under a 1180px landing meant a laptop window with the rail open never
      showed him; (2) 200px, then 96px, loomed; (3) a column that narrowed to
      make room for a fixed-size Nova was undone, since Nova is what gives;
      (4) feet level with the bar's bottom let the bar clip him; (5) pinned
      20px past the column, a narrow window pressed him into it; and (6)
      centring alone, in a gutter narrower than his 36px floor, pushed him
      half off the window, so he now stops 4px short of the right edge. The
      source JPG stays out of the repo. *(Patrick's ask, 2026-10-31;
      browser-tested and approved the same day.)*

- [x] **A paper reopens where you left it** *(v9.4.0)* — Patrick,
      2026-10-30: clicking a paper in the sidebar reset it to its cards, so
      going back to a paper meant finding your place again. Now the **first
      click reopens the tool it was left on** (Citation Graph, Knowledge
      Graph, Reader or Criticisms; a graph comes back from memory, not
      rebuilt), and a **second click, on the paper already on screen, goes up
      to its cards**. This reverses half of v8.16.0's "a rail click always
      opens the thread's cards"; the chat's "Context from" links follow the
      same rule. `openThread` now branches on whether the thread is on screen:
      `activateThread` if not, `threadCardsShown` if so. A question's tag
      (`openTag`) keeps landing on cards first through a new
      `openThreadOnCards`, which sets the tool before activating so a thread
      left on its graph is not rebuilt only to be left. The tour's "Pick a
      tool" step, `README.md` and the `store/`/`tools/` READMEs say so.
      Tests: the rail test now checks the reopen without a rebuild, the
      second click to the cards, and a thread left on its cards coming back
      there.

- [x] **Spellcheck in the chat bars, and edit the latest question you typed**
      *(v9.2.0)* — two halves. **Spelling:** the ticket asked for
      auto-correct in every chat bar (General, the Citation Graph, Knowledge
      Graph and Reader assistants), and to decide between the browser's own
      spellcheck and a real auto-correct. Patrick chose the browser's: the
      bar and the new edit box set `spellCheck` and `autoCorrect`, so typos
      are underlined (fixes on right-click; Safari also corrects as you
      type), and nothing is ever rewritten behind the reader's back, so `@`
      mentions, arXiv ids, titles, math and jargon like *softmax* stay as
      typed. A bundled Hunspell auto-correct was weighed and turned down for
      exactly that jargon. **Editing:** Patrick added a ✎ on the chat's
      **latest** question only, so history is never rewritten. It opens the
      words in the bubble (Enter or Resend sends, Esc or Cancel puts it
      back); Resend drops that exchange and asks the edited words in its
      place, through the path the bar would take: `@` chips kept
      (`withBody`), a direct search searching again (`ChatMsg.searched`), a
      Reader or Course question asked there again. It works mid-answer:
      the running answer is stopped and released from the chat's in-flight
      slot (`stopChat`), so its run ends as superseded instead of marking the
      new turn failed. **Only typed questions are editable** (Patrick): the
      bar stamps what it sends `ChatMsg.typed`, while a passage quoted from a
      highlight and a button's predetermined message (Give Lecture On Paper,
      Explain, Simplify) go out unstamped. This came out of a detour. The
      first build carried a quoted question's PDF places along on an edit,
      then dropped them so the highlight would follow the edited words, and
      that turned out to cost the exact highlight *and* the picture of the
      passage the server sends the model. Making quoted and button messages
      uneditable removed the question altogether. The stamp is positive, so
      a future button is uneditable without opting out; Try again, ⚡ Quick
      response and a reroute carry it along. Chats from before v9.2.0 have
      no stamp, so their last question shows no ✎. *(Spelling from the
      `todos.md` inbox, 2026-10-22; editing Patrick's ask, 2026-10-30;
      browser-tested and approved the same day.)*

- [x] **The landing painting: Nova with a tractor beam** *(v9.0.2)* — Patrick
      repainted the landing astronaut with glowing rings and a jet beneath
      it. Both cuts are rebuilt the v8.6.0 way: **dark** is the painting as
      painted, under the unchanged elliptical CSS mask, and **light** puts it
      inside the earlier oval's brush rim and washes. **Two dead ends, recorded
      so nobody repeats them.** (1) Letting the beam break out of the oval
      (rings over the rim, jet running past the canvas into extra height,
      dark's fade baked into alpha so a mask wouldn't swallow it) was built and
      rejected in favour of the simple look. (2) The first version of the
      painting was a patch on white paper, and no dark cut of it looked right:
      a near-black ground left a dark moat, blurring the paint's edge outward
      dragged paper in as a white rim, the pale edge washes read as a halo, and
      even matching the old cut's ground (`rgb(22, 23, 59)`) with edge colours
      extended into the corners still showed the patch. What fixed it was
      repainting with the nebula running to the edges, so the dark cut needs
      no processing at all. Same 840×469 WebPs; the source JPGs stay out of
      the repo. *(Patrick's ask, 2026-10-29; browser-tested and approved the
      same day.)*

- [x] **Chat information icon aligned before the rounded bar end** *(v8.53.1)* —
      the shared composer notes row has 38px of right padding instead of
      12px, moving its ⓘ left by 26px. It now sits above the bar's straight
      edge just before its curved right cap, across General, Citation Graph,
      Knowledge Graph and Reader chats. Tooltip behavior and keyboard access
      stay the same. Approved by Patrick, 2026-10-27.

- [x] **Paper card homes fade up in a quick cascade** *(v8.49.1)* — the
      paper title, authors and summary now rise and fade in together, with
      the tool cards resolving from the background in sequence. Separate
      rise/ease-out and fade/ease-in animations keep the landing page's motion
      language. After browser tuning, each runs for 450ms, with cards starting
      at 60/100/140ms: the cascade remains, with shorter gaps. The empty
      General/new-exploration hero, greeting and composer also arrive faster,
      at 550ms instead of 700ms; the composer's 120ms offset stays. Entrances
      run on mount, not every render; reduced motion shows content at once.
      Approved by Patrick, 2026-10-25.

- [x] **A thicker upward chevron for Send** *(v8.48.1)* — the chat composers
      use one shared SVG arrowhead instead of a thin text arrow with a stem.
      The 20px icon has a 3-unit rounded stroke and inherits the button's
      colour. General/Citation Graph and the shared Knowledge Graph/Reader
      assistant use the same glyph. The button's accessible name and its
      working/stop behavior are unchanged. This ships the send portion of
      the chat-bar icon-sizing item; reviewing the clear and stop glyphs
      remains in the Backlog. Approved by Patrick, 2026-10-25.

- [x] **Settings header, agent tabs and clearer controls** *(v8.47.0)* —
      the settings pane now has a fixed header for its section title and
      sub-page breadcrumb, with a divider beneath and space reserved for the
      tour and close buttons. Long pages scroll below those controls. Agent
      Settings presents one tab per agent, with keyboard arrows/Home/End,
      retained draft edits and a description above its fields (including the
      Tutor). Search still reaches every agent; the tour selects the Lecturer
      tab for its model stop. Model Providers keeps its foldable groups.
      Graph uses a connected-nodes icon instead of a spider web; the sidebar
      gear and modal close icon are larger. The lecturer's minimum/maximum
      beats share a two-thumb range with defaults 7–12 and reset, preventing
      inverted bounds. Regression tests cover tab navigation, search, edits,
      range ordering, persistence and reset. Approved by Patrick, 2026-10-25.

- [x] **Turn the Tutor's lesson length and images per lesson back into
      number fields** — two Tutor rows under Agents → Agent Settings.
      **Lesson length** (`lesson_words`) is an `ExtrasSlider` (100–1500,
      step 50): make it an incremental number field again, as it was before
      the slider. **Images per lesson** is an `ExtrasRange` over two knobs, a
      floor (`min_images`, default 2) and a cap (`images`, default 3): drop
      the min/max pair for one incremental number field. That means deciding
      what happens to the floor in the tutor's backend, which today sends a
      lesson back when it has fewer images than `min_images`. Bring the row
      hints and the Tutor's README along. *(Patrick, 2026-10-21.)*

      **Shipped in v8.47.0, with the image decision revised by Patrick
      (2026-10-25).** Lesson length is a number field again, bounded to
      100–1500 words with 350 as its default; clearing removes the override.
      Patrick explicitly kept the images-per-lesson min/max slider, so its
      floor and the tutor's backend behavior stay as they are. The settings
      hints and package README describe these controls.

- [x] **Recent chats in the collapsed sidebar** — with the sidebar collapsed,
      there's no way back to a recent chat without opening it again. Add
      buttons for the most recent chats to the collapsed rail, so switching
      between them stays one click. Decide how many, and what each button
      shows when there's only an icon's width. *(From the `todos.md` inbox,
      2026-10-22.)*

      **Shipped as the Explorations shortcut (v8.41.0).** The collapsed rail
      has one chat-bubble icon, with the tooltip “Explorations”, opening the
      saved exploration tree in a compact modal beside it. Expand a parent to
      reach its Chats and Papers, with the same navigation, running indicators
      and row menus as the full sidebar. Selecting a thread closes the modal;
      Escape, the close button and clicking outside also dismiss it. Keyboard
      focus stays inside and returns to the launcher on close. The expanded
      sidebar shows the tree directly and has no duplicate shortcut. One small
      uppercase heading sits beside the close button. The tour teaches the
      shortcut; regression tests cover collapsed-rail navigation and dismissal.
      Approved by Patrick, 2026-10-24.

- [x] **Immediate Quick response context and a compact model picker**
      *(v8.38.2)* — clicking Quick response stamps the replacement turn before
      streaming and immediately fills its timer header with a muted “Quick
      response” label and colored bolt. The tooltip says “Answered from the
      model’s own knowledge.”; the status remains on the finished/saved turn
      across all chat interfaces, including the shared Knowledge and Reader
      assistants. General and Citation Graph quick replies also retain
      “Answered as a question” and the completed reply’s “Lecture on it instead”
      action. The original start time still measures the full wait. The chat
      model picker’s scrolling list is capped at 180px even when its viewport
      measurement finds more space, and shrinks further in tight windows;
      the heading, close control and Settings default stay outside the list.
      Regression tests cover status before prose, completion, routing and
      viewport height limits. Approved by Patrick, 2026-10-24.

- [x] **Equal heights for stacked tool cards** *(v8.36.3)* — the Citation
      Graph, Knowledge Graph and Reader cards use equal fractional grid rows,
      so a single-column layout gives each card the height needed by the
      longest description at the current width. Text still wraps naturally,
      with no clipping or fixed pixel height, and the existing horizontal
      layout keeps its sizing. Approved in the browser by Patrick, 2026-10-23.

- [x] **Responsive Citation Graph legend and local search** *(v8.36.2)* —
      the legend and find control now share the canvas’s bottom row, matching
      the Knowledge Graph’s responsive layout. Legend entries wrap between
      items and ellipsize labels that cannot fit; swatches and the collapsed
      find button retain their size. The expanded search pill uses at most
      65% of the row and lets its input shrink, so narrowing the browser or
      opening docked panels no longer makes it cover the legend. Empty row
      space passes pointer events through to the canvas. Approved by Patrick,
      2026-10-23.

- [x] **Align lecture labels and their clock** *(v8.36.1)* — lecture replies
      now put scope/routing metadata and the response timer in one flex header,
      aligned on the first baseline. The metadata can wrap while the clock
      keeps its own width and the beats keep the full bubble width. This removes
      the empty top strip that the generic answer timer reserved above lecture
      labels, without changing ordinary answer layouts or beat controls.
      Verified by a shared-header regression test and approved in the browser
      by Patrick, 2026-10-23.

- [x] **Concise chat clocks that survive Quick response** *(v8.34.1)* —
      general chats and the Citation and Knowledge Graph assistants share
      a monochrome clock icon matching the timer’s text, with whole elapsed
      seconds rather than decimals (minutes and padded seconds after a minute).
      Completed answers show a dimmed clock and duration instead of the visible
      “responded in:” prefix; tooltips and accessible labels keep its meaning.
      Quick response carries the original start time into the replacement
      exchange, so both its live clock and final duration include the entire
      wait. New messages and ordinary retries still start fresh. Regression
      tests cover the replacement and an original timestamp of zero.
      Approved in the browser by Patrick, 2026-10-22.

- [x] **Pick the model from the chat bar** *(v8.34.0)* — a quick
      agent-selection button in the chat bar, so switching agents doesn't
      mean opening settings every time. Settings keeps the default; the
      chat-bar button switches agents for the conversation. *(From the
      `todos.md` inbox, 2026-10-20.)* **Shipped** as the Researcher's
      **model** (Patrick's pick of the two readings): `teacher/ModelPicker`, a
      network-icon button leading each bar's pickers (left of 📚, in General
      and both graph assistants), listing what `GET /api/settings/models`
      lists under a "Settings default". The pick is the conversation's
      (`Conversation.model`, this sitting only), sent as `model` on all three
      ask routes; `routes/agents._opt_model` passes on only a known vendor's
      `provider:model`, and `factory.model_for(agent_id, model)` caches each
      override beside the configured model. Only the researcher's model
      changes; its scouts keep theirs. The popover drops down on the landing
      chat and cuts its list (the one scroller; the shared `.scope-pop` cap
      had nested a second) to stop 8px short of the window, measured in
      Patrick's browser after two blind fixes missed. Approved by Patrick,
      2026-10-21.

- [x] **A response timer on every answer** *(v8.34.0)* — while the agent is
      responding, show a running timer in the chat box's upper-right corner;
      when the turn ends, replace it with "responded in: <time>". Gives the
      reader a number for the wait the "researcher is slow" ticket is about.
      *(From the `todos.md` inbox, 2026-10-20.)* **Shipped:** `teacher/ResponseTimer`,
      pinned to the top right of each answer's block (`transcript/ChatMessage`,
      so all three chats' answers wear one). It was first one readout over the
      chat bar; Patrick wanted it on the answer it times. `turnStarted` /
      `turnCompleted` stamp `Date.now()` in their `prepare` onto the assistant
      turn (`ChatMsg.startedAt` → `respondedIn`), so a background answer keeps
      its clock and a finished one's time saves with the thread; failed or
      stopped answers keep none. Three rounds of browser polish: a float
      squeezed every line under it (the step list and the prose box both size
      themselves beside a float), so it is pinned instead, sharing the "N
      steps" row or a slim strip of its own; the toggle, ⚡ Quick response and
      the clock now share one 12px voice (Quick response had been inheriting
      `.link-btn`'s larger size); and the thinking dots share the clock's line
      rather than sitting under the strip. Approved by Patrick, 2026-10-21.

- [x] **Bring the double-click re-seed back to the Paper Graph** *(v8.33.0)* — v8.21.0
      removed it: a second click on the open paper closes its panel, and the
      two fought over one gesture (the double-click got hard to land). The
      Knowledge Graph then showed they can live together (v8.23.0): a click
      on the open item waits out the 350 ms double-click window before
      closing, so a quick second click is still the double-click. Patrick,
      2026-10-14: "maybe we should bring the double click back to citation
      graph (perhaps I was wrong to remove it so quickly)". The same wait in
      `detail/useSelection`'s click would restore it; "Explore in a thread"
      stays in the panel either way. Update the hint line and the tour with
      it. **Shipped:** `useSelection` takes `onDoubleClick` again, and its
      click mirrors `useNodeClicks`: a quick (<350 ms) second click on the
      same paper is the double-click; a click on the open paper schedules its
      close for after the window, and the next click cancels it (as does
      unmount or a new graph). `GraphExplorer` re-seeds through the same
      `loadGraph` as "Explore in a thread" (so the paper gets its own
      thread), skipping the seed. The cost is a 350 ms pause on a
      close-by-click; ✕ and Esc stay instant. Hint line ("· double-click to
      explore"), the "Open a paper" tour step and the detail / graph /
      controls READMEs updated. Approved by Patrick, 2026-10-21.
- [x] **The Paper Graph's detail panel can only be resized near its top** *(v8.33.0)* —
      Its resize handle (`.panel-resize-handle`, `app.css`) is placed against
      `.detail`, which is itself the scroller, so the handle covers the first
      screenful and scrolls up out of reach with a long abstract or figures.
      The Knowledge Graph's lesson panel had the same bug and got an inner
      scroller in v8.23.0 (`.knowledge-panel-scroll`, see
      `frontend/src/knowledge/README.md`): the handle and the ✕ stay on the
      still panel. The same move fits `detail/DetailPanel.tsx`; check the
      assistant panel (`teacher/`) while there, though it already scrolls an
      inner pane. Found by Patrick, 2026-10-15.
      **Shipped:** the panel's content moved into an inner `.detail-scroll`
      pane (`detail.css`), and `.detail` became a still flex column with
      `overflow: hidden`, so the handle and the ✕ stay on it however far the
      paper scrolls. The assistant panel needed nothing: it already scrolls
      `.teacher-scroll`. Shipped with the double-click above. Approved by
      Patrick, 2026-10-21.

- [x] **The graph-card icon tiles grow too** *(v8.32.2)* — the citation and
      knowledge icons and their rounded squares scale together by another
      8% when their card is hovered or keyboard-focused, with the card’s own
      easing and duration. Pressing settles the tile to 4% extra scale;
      disabled cards and reduced-motion preferences skip the effect.
      Approved in the browser by Patrick, 2026-10-21.

- [x] **The Papers ＋ `@` on the first new chat, the lesson steps from the
      first step, and three polishes** *(v8.32.1)* — two bugs from the
      `todos.md` inbox (2026-10-20), and three polishes from Patrick's browser
      review of them.
      **The Papers ＋ opened its first new chat without the `@`.**
      `newGeneralChat` handed the draft over before switching threads, so the
      General chat being left heard it first, took it, and was remounted away
      with it; a second click reused the empty chat, nothing remounted, and it
      worked. Drafts are now addressed to their chat (`composerDraft`'s
      `requestDraft(text, chatKey)`), and only that chat's composer takes one
      (see [docs/bugs.md](bugs.md)).
      **The lesson's steps couldn't be unfolded until a second step arrived.**
      `StepLine` listed only the steps before the one on the line, so its
      toggle was disabled through the first, the opening image search and
      the longest wait. It now opens from the first step and lists every step
      so far, the current one included.
      **A chat opened with its `@` arrives with the bar in place** (from
      review: the landing picture showed through the `@` list). The list
      opens inside `.ask-dock`, whose entrance fade made the whole block,
      list included, see-through for most of the rise; a composer that finds
      a draft waiting on its first render (`draftWaiting`) skips the bar's
      entrance (`.drafted`), while the picture and greeting still rise in
      behind it.
      **The quick search's Open lights only under the pointer**, no longer
      with its hovered or keyboard-selected row (Shift+Enter still opens).
      **The Knowledge Graph panel folds long author lists** behind the shared
      `ui/AuthorList` disclosure, as the detail panel and card home have since
      v8.31.1. Approved by Patrick, 2026-10-21.

- [x] **Expandable author lists** *(v8.31.1)* — papers with hundreds of
      authors no longer push the card home or detail panel’s useful content
      off-screen. Both use the shared `ui/AuthorList`: over 160 characters,
      collapse at a comma or word boundary with an ellipsis; “Show all authors
      ▾” reveals the original text and “Show fewer ▴” collapses it. The year
      stays visible, a different paper starts collapsed, and the disclosure
      exposes its expanded state and controlled text to assistive technology.
      Browser review settled on blue semibold text with a caret and no
      underline, separated by a normal space so a wrapped control aligns
      with the author text instead of retaining a left-margin indent.
      Approved by Patrick, 2026-10-20.

- [x] **Graph-choice cards glow and lift** *(v8.30.2)* — inspired by Patrick’s
      card-gallery reference, the Citation Graph and Knowledge Graph cards
      brighten their borders and surfaces, glow in their blue/gold accents,
      lift 4px and grow 2.5% on hover or keyboard focus. Larger outlined icon
      tiles and wider card spacing support the treatment; pressing a card
      settles it slightly. Individual CSS translate/scale properties keep the
      entrance animation’s filled transform from overriding the hover lift.
      Keyboard focus retains a clear outline; reduced motion keeps the glow
      without movement, and disabled cards stay still. Approved in the browser,
      2026-10-20.

- [x] **Theme fades, light-mode helmet outlines, and click-away info tips**
      *(v8.30.1)* — the light/dark toggle crossfades the complete page with
      View Transitions (a fade-in fallback where unavailable), and the
      sun/moon action glyph fades and turns. Reduced motion skips both;
      startup and configured defaults apply immediately. The rail helmet
      keeps its blue shell outline only in the app’s light theme; the tab
      favicon does the same using the browser’s reported color scheme,
      independently of the app. Chrome may retain its cached variant until
      a refresh; reviewed and accepted as-is. Pinned ⓘ tips now close on an
      outside pointer press, including on a non-focusable graph canvas,
      while clicks inside keep them open and Escape still dismisses them.
      Approved in the browser by Patrick, 2026-10-20.

- [x] **Library filters and Paper filters, and no tool row beside a
      graph** *(v8.28.0)* — from the `todos.md` inbox (2026-10-18: "move the
      search-filters icon out of the chat bar"), then reshaped over three
      browser rounds with Patrick on 2026-10-19. Moving the funnel out to the
      chip row beside 📚 surfaced the real problem: two icon-only chips under
      a 340px bar, "📚 All sources" and "▽ Filters", and no telling which
      narrowed what. So: **names by what they limit** — **Library filters**
      and **Paper filters** — and **no row under a docked bar at all**. Docked,
      📚 is a round icon inside the bar beside 🗑, never lit (a lit circle
      read as a button stuck pressed), and the paper filters aren't there:
      over a graph nothing searches papers any more (see the entry under "AI
      teacher & lectures"). On the General chat both are labelled chips under
      the bar. The state moved off the labels: "Answers also draw on 2
      sources (📚)" over the bar in every panel shape, the tooltip, and a red
      **corner count badge** on whichever is applied (`.chip-badge`) — the
      same badge the graph's nodes wear for hidden children, on the docked
      icon too. It replaced an inline "· 1" only the paper chip had, which
      made the pair look inconsistent side by side.

- [x] **Knowledge Graph overlays fit narrow panels** *(v8.23.2)* — the
      legend and lexical search share one bottom row instead of covering each
      other. The legend starts as a single line, wraps into a rounded bubble
      as space tightens, then becomes a vertical list with ellipses on labels
      that no longer fit. In 3D, panels at least 640px wide keep a navigation
      hint below the raised overlays; narrower panels replace it with an ⓘ
      beside search and restore the normal bottom margin. Hover or keyboard
      focus previews the help, click pins it open, and Escape closes it.
      The tour and course-control hints describe the same gestures. Verified
      in Patrick's browser and by the build, full quality gate, and an
      interaction test for hover, focus, pinning and Escape.

- [x] **Quick polish: the Citation Graph, cards from the rail, outlines, and
      masked keys** *(v8.16.0)* — seven Backlog items from the 2026-10-09
      `todos.md` inbox, plus three asks from Patrick's browser round, shipped
      together because each is small.

      - **The Paper Graph is the Citation Graph** on its card, in the tour,
        comments and READMEs; the internal `'graph'` tool id stays.
      - **A rail click always opens the thread's cards**, even for the thread
        on screen, and so does a chat "Context from" thread link. This reverses
        v8.13.0's "revisiting a thread reopens the tool last used". The new
        `openThread` thunk rests the thread on its cards (`threadCardsShown`)
        *before* activating it, so a thread left on its graph never rebuilds
        it; the graph comes back from memory when its card is opened. Opening
        a paper *for* a tool (a node's double-click, a citation's graph icon)
        still lands on that tool, and a reload still reopens the saved tool.
      - **A thin black outline on every Citation Graph node**, 1px on screen at
        any zoom and faded on dimmed nodes. It was briefly light-mode only;
        Patrick preferred it on dark too. The colour is a theme variable
        (`--node-outline`, read through `useCanvasInk`).
      - **↻ Re-summarize** in an exploration's ⋮ menu names it again from the
        papers opened plus every question asked (the first-save title sees
        only the opening turns). It works on an exploration that isn't loaded
        by reading its save, and a null title leaves the name alone.
      - **The Knowledge Graph opens fitted to its course.** A new course shows
        only the paper while its first breakdown is written; the one-shot fit
        landed on that lone node and zoomed in as far as the engine allows,
        then never ran again. See [bugs.md](bugs.md).
      - **Side panels slide in from the side when their tool arrives.** The
        lesson panel (and the Citation Graph's detail panel) rode the whole
        surface's scroll up from the cards; they now wait, hidden, until the
        surface lands, then play their own slide-in (`tools/tools.css`).
      - **The Settings tour lands on its targets again**: `Tour` renders into
        `document.body` and sits above the modal. See [bugs.md](bugs.md).
      - **From the browser round:** the legend's dashed "More to break down" /
        "Discovered" swatch takes the canvas's ring colour, so it shows in
        light mode; and **API key fields are masked like passwords**
        (`SecretInput`: `type="password"`, `autocomplete="new-password"`) with
        an eye button inside the field to reveal a key. Display-only:
        `config.json` holds the plain value.

      Tests: rail clicks onto the cards without a rebuild
      (`test/store/threads.test.ts`), the Knowledge Graph's first fit
      (`test/knowledge/KnowledgeGraph.test.tsx`, new), Re-summarize
      (`test/shell/useExplorations.test.ts`), and the masked, revealable key
      (`test/settings/SettingsModal.test.tsx`).

      The tickets as filed:

      - **Rename the Paper Graph to the "Citation Graph"** — on the card, the
        tour, the tooltips and the READMEs; the internal tool id `'graph'` can
        stay. *(From the `todos.md` inbox, 2026-10-09.)*
      - **Clicking a thread in the rail always opens its cards** — reverses
        v8.13.0's "revisiting a thread reopens the tool last used". The ↑ back
        to the cards stays. Check the places that open a thread *for* a tool
        (double-clicking a node, a citation's graph icon) still land on that
        tool. *(From the `todos.md` inbox, 2026-10-09.)*
      - **Black outlines on the Paper Graph's nodes.** *(From the `todos.md` inbox, 2026-10-09.)*
      - **A "re-summarize" option for an exploration's title** — the title is
        generated once, on first save. Add a rail menu item (beside Rename and
        Delete) that asks the summarizer again from the conversation as it
        stands now. *(From the `todos.md` inbox, 2026-10-09.)*
      - **Knowledge Graph: a new course zooms in too deep on first load** — it
        should open fitted to the graph. *(From the `todos.md` inbox, 2026-10-09.)*
      - **Knowledge Graph: the lesson panel slides in from the side** — opening
        a course with a concept already selected pops the panel up from the
        bottom. *(From the `todos.md` inbox, 2026-10-09.)*
      - **The Settings help tour is broken** — not yet diagnosed; repro
        first. *(From the `todos.md` inbox, 2026-10-09.)*

- [x] **Redesign the title** *(v8.12.0)* — the rail's "Curious Astronaut" wordmark is
      plain bold text in one colour, and Patrick finds it boring in both
      themes. v8.7.0 parked it in the visor rim's glass blue (`--brand`,
      `#6fb6ce`) everywhere, which is fine on dark (8:1) and pale on white
      (~2.2:1) — a placeholder, not a decision. **Tried and reverted during
      v8.7.0's browser round, so don't re-propose them as-is:** splitting
      the words into glass blue and the ^_^ gold, and the visor glass
      `#12314a` on light (dark mode can't use it at all; it is ~1.3:1 on the
      navy rail). Open directions: a wordmark with the helmet mark beside it
      (the rail already has the space when expanded), a typeface rather
      than a colour as the distinguishing move, or treatment that differs by
      theme on purpose. Start from `--brand` in `frontend/src/index.css` and
      `.rail-brand` in `shell/shell.css`. *(Patrick, 2026-10-06, while
      approving v8.7.0.)*

      **Shipped.** Six studies went to a mockup page
      (<https://claude.ai/artifact/QLwaS8FkV7VYchQD2nKhs7>): the helmet beside
      the system bold, Fredoka, Comfortaa and Exo 2; a stacked lockup; and the
      helmet *as* the toggle. Patrick picked the last "by a mile". So the panel
      glyph is gone and the helmet (inline in `SideBar.tsx`, from
      `favicon.svg`, reflection pared down for 22px) is the collapse button,
      and the last thing left at the top of a folded rail. The name is
      **Fredoka 600** at 17px, self-hosted from `@fontsource/fredoka` (latin
      only, 16 KB) so the app never calls a font CDN. Colour is now per theme:
      glass blue `#6fb6ce` on dark (7.5:1), a deeper glass `#1d5f7a` on light
      (7.1:1, up from 2.3:1). On light the ivory shell melted into the white
      rail, so it wears a glass-blue outline (`--helmet-outline`); dark wears
      none. A hover-only outline was tried and dropped in favour of that. Also
      from the same round: **the open paper's title no longer rides beside the
      name** (the `seedTitle` prop is gone) — the highlighted thread already
      says which paper is open. The tour's rail step now says to click the
      helmet. *(Browser-tested and approved by Patrick, 2026-10-06.)*


- [x] **Switching thread or exploration fades instead of cutting**
      *(v8.11.0)* — step (5) of the "Animate the rest of the UI" order. Every
      switch of thread or exploration, a session restore, and a New
      Exploration back to a graph bump the workspace epoch, and
      `GraphExplorer` is keyed on it — so the canvas was a hard cut between two
      graphs. `.canvas-wrap` now fades in on every mount (`--motion-switch`,
      320ms), arriving with the transcript beside it, which already re-rises
      bubble by bubble on the same remount. A re-seed inside a thread doesn't
      remount, so it doesn't replay. **Fade-in only, on purpose:** a crossfade
      needs the outgoing explorer alive beside the incoming one, and two live
      explorers at once is the shape of "Thread switches accumulated entire
      graph explorers" in [bugs.md](bugs.md). The first graph's appearance
      gets the fade too, which step (6) will build on. *(Browser-tested and
      approved by Patrick, 2026-10-06.)*

- [x] **Modals and folding sections animate, and the graph controls fold
      into a sliders button** *(v8.10.0)* — step (4) of the "Animate the rest
      of the UI" order, plus the controls icon from the `todos.md` inbox.
      **Modals** (Settings, Library, the figure lightbox): the backdrop dims in
      while the card rises a few pixels from just under full size, and both run
      back on close; the backdrop owns the exit (its own `animationend` is what
      `usePresence` waits for). The lightbox became always-rendered with a
      nullable `figure`, holding the last one while it fades. **Folding
      sections** — a turn's "N steps" trace, a lecture's beats, the Settings
      groups — go through a new `ui/Fold`: a one-cell grid whose row animates
      `0fr` ↔ `1fr`, i.e. to the content's real height, which `height: auto`
      can't do. It animates only on a *change* (a fold that mounts open just
      appears, or a restored conversation would unfold every trace at once),
      clips only while moving, and has a `keepMounted` mode for the beats,
      which hold their loaded figures. First pass was too quick (240/120ms);
      Patrick asked for a little slower, so folds got their own
      `--motion-fold` (340ms) and `--motion-fold-exit` (260ms). **The graph
      controls** started in `Fold` too and showed the bug that retired their
      collapsed bar: collapsing switched `.controls` to `width: auto` while the
      body was still folding, and for a few frames auto meant the widest
      unwrapped row — the panel ballooned before it closed. Now collapsed is a
      rounded-square **sliders button** (`SlidersGlyph`, drawn inline in
      `currentColor` — Patrick's reference was a stock image, used only for the
      idea), matching the assistant's reopen button; the panel pops out of its
      corner and fades back into it, staying in the DOM behind `hidden` for the
      tour's existence checks, and only the *visible* control carries
      `data-tour="controls-head"`. The paper-count readout that rode the old
      bar now lives in the open panel's footer only. *(Browser-tested and
      approved by Patrick, 2026-10-06.)*

- [x] **The docked panels slide, and the graph glides with them**
      *(v8.9.0)* — step (3) of the "Animate the rest of the UI" order. The
      detail panel and the assistant used to appear and vanish in one frame,
      snapping the canvas to its new width. **They slide rather than
      squeeze:** a panel keeps its full width (`--panel-width`, fed inline
      from its resizable width) and a negative `margin-right` pulls it past
      the edge (`panel-in` / `panel-out`, `index.css`), so its text never
      reflows mid-motion, while the canvas — `flex: 1`, followed by
      `GraphExplorer`'s ResizeObserver — grows by exactly that margin each
      frame. `.shell-body` clips on x with `overflow-x: clip` (not `hidden`:
      no scroll container, and vertical overflow is untouched). **The detail
      panel** goes through `ui/usePresence`, holding the last paper while it
      slides out (the selection is already null by then); it emerges from
      behind the assistant, which follows it in the row and paints on top,
      and switching papers keeps the element, so nothing replays. **The
      assistant** can't unmount — that is what keeps the conversation — so
      the hook only delays `.collapsed` (`display: none`) until the
      slide-out has played, and the slide-in is tied to the *reopen*
      (`reopening`, set when `collapsed` flips false), never to the class,
      so a panel arriving with its graph is left to the graph's entrance
      (step 6). The ↩ reopen button pops in where the panel left. 280ms
      (`--motion-panel`), longer than a popover because the canvas travels
      too. *(Browser-tested and approved by Patrick, 2026-10-06.)*

- [x] **Popovers, menus and the find bar move — both ways — and the data
      source picker opens on one click** *(v8.8.0)* — steps (1) and (2) of
      the "Animate the rest of the UI" order, plus a bug fix.
      **One motion language:** the entrance curves and the `rise`/`fade`
      keyframes moved from `teacher.css` (where only the chat could reach
      them, and where the find bar's borrowed `fade` would have broken the
      day the panel's stylesheet stopped loading first) to `:root` in
      `index.css`, joined by `--motion-pop` (160ms), `--motion-morph`
      (240ms) and `--motion-exit` (120ms — leaving should never make the
      reader wait). **Popovers and menus** — filters, `@` suggestions,
      source scope, the ⋯ row menu, the collapsed data-source menu — open
      with a fade and a slight scale from the edge they hang off (each sets
      its `transform-origin`), and close by the same move run back. **The
      find bar** unfolds out of its 🔍 (a `clip-path` that starts as the
      button's own 34px circle and opens leftward), folds back into it, and
      the 🔍 pops in after. **Exits needed new plumbing:** React unmounts the
      instant `open` drops, so nothing could animate out. `ui/usePresence`
      holds a closing element mounted with `.closing` until its *own*
      `animationend` (the event bubbles; a child's fade must not end the
      parent's exit), skips the exit where none can play (reduced motion; no
      animation engine — jsdom), and falls back on a 600ms timer. Exits are
      their own keyframes, never the entrance reversed — an animation only
      restarts when its name changes. The `@` panel fades over the last list
      actually on screen, because its hook clears the results in the render
      that closes it. Patrick's ask for the exits came out of the browser
      round: *"closing them should also fade out."* **The data-source fix**
      is in [docs/bugs.md](docs/bugs.md). *(Order picked 2026-10-06;
      browser-tested and approved the same day.)*

- [x] **The app wears the favicon's palette** *(v8.7.0)* — the app around
      the helmet mark used none of its colours: a grey-black page and a
      generic blue accent. **Dark** now takes the mark wholesale — the
      helmet's night navy (`#0b1524`) as the page with panels lifted a step
      above it, its ivory shell as strong text, and the visor rim's glass
      blue (`#6fb6ce`) as the accent; filled controls use `#2f7f9c`, the
      glass blue darkened until white on it clears 4.5:1 (the old blue
      managed 3.68). **Light took three browser rounds.** An ivory page (the
      shell colour) read as dingy — warm grey under the question bubbles —
      so the neutrals went back to the cool `#f5f6f8` and only the ink and
      accent took the palette. Then body text at `#46556a` passed contrast
      on paper and still read washed out across a long answer, so it went
      to `#2c3747`. Then the chat bubbles vanished: the answer card's
      background *was* `--bg`, and the question bubble sat one shade off it.
      They got their own tokens (`--answer-bg`, `--question-bg`,
      `--answer-shadow`), which resolve to the old values on dark and to a
      white, faintly shadowed card and a glass-blue wash on light.
      **`--seed-ref` went teal → gold** — the chips that *build* a graph sat
      a hair from the new glass-blue accent of the chips that spotlight
      one, and gold is already the seed's colour on the canvas, which is
      what those chips make. Smaller sweeps: four near-black modal/tour
      scrims tinted navy, two settings tints hard-coded from the old accent
      now `color-mix` the variable. **Deliberately untouched:** the relation
      palette (`graph/theme.ts`), so references keep `#6ea8fe` and no longer
      share the accent's hue. The wordmark went through two looks (blue and
      gold words; the visor glass on light) before being parked in glass
      blue — its redesign is a Backlog ticket. *(From the `todos.md` inbox,
      2026-10-02; browser-tested and approved by Patrick, 2026-10-06.)*

- [x] **A full-bleed astronaut, oval in both themes — and a theme switch
      that re-lights the landing** *(v8.6.0)* — Patrick repainted the home
      page's astronaut (v8.5.0, below) to fill its whole canvas, which made
      v8.5.0's cut-outs obsolete. **Dark** became the painting as painted with
      an elliptical CSS `mask-image` doing the shadowing — a one-number edit
      instead of a regenerated image. **Light took four tries, recorded so
      nobody repeats them:** the same elliptical fade (a grey haze — dark paint
      at partial alpha over off-white); the new painting inside v8.5.0's
      watercolour brush edge stretched to the new width (right finish, wrong
      shape beside dark's oval); that edge warped straight from a square onto
      an ellipse (pinched diagonals, a lemon with points); and what shipped —
      measure where the old painting's paint ends along each of 1,440
      directions, smooth that over ~15° so the square's overall shape divides
      out while the brush wiggle stays, and map it onto an ellipse at 88% of
      the half-size (92% clipped the strokes flat against the image edge). The
      painting sits on white paper inside it and `multiply` makes the paper
      the page. **The theme switch:** Patrick wanted the picture, greeting and
      bar to rise in together on a ☀/☾ toggle. The per-theme `<img>` swap was
      already replaying the picture's entrance by itself (an element leaving
      `display: none` restarts its CSS animations), so the fix was to replay
      the other two with it: a `useTheme()` effect in `Teacher.tsx` restarts
      all three in place via `getAnimations()` (cancel, play), never by
      remounting, which would drop a half-typed question. Reduced motion has
      nothing to replay, since those animations are `none` there. Files:
      `curious-astronaut-{dark,light}.webp`, 31 KB + 30 KB; v8.5.0's two
      `curious-astronaut-floating-*` images are gone. *(Patrick's ask,
      2026-10-04; browser-tested and approved the same day.)*

- [x] **The floating astronaut on the home page** *(v8.5.0)* — Patrick's
      watercolour of the astronaut drifting through a nebula now sits above
      *"What do you want to explore?"*, rising in with the greeting and the
      bar on their shared entrance. The painting came on white paper, and
      that was the whole problem. **A white-to-transparent cut-out didn't
      work on dark:** the pale lavender fringe survived as a torn-paper
      border, and a few near-white specks with it. What did work was to give
      up on the edge entirely: take the solid paint only (holes like the
      white suit filled back in), erode it well inside the dark paint, feather
      it wide, and multiply by an ellipse — inset further on the right, where
      the painting itself is cropped flat — so the navy dissolves into the
      page. Two follow-ups from the browser: the first ellipse still let the
      fringe show as a haze along the top (shrunk), and the crop cut through a
      nearly-transparent tail, leaving a faint straight line on the left (the
      tail now snaps to zero before cropping). **That fade fails on light** —
      dark paint feathering over off-white leaves a grey halo — so light
      gets a second cut: the original paper, `mix-blend-mode: multiply`, which
      makes the white exactly the page colour and keeps the watercolour edge
      as painted. Two WebPs in `frontend/public/` (53 KB + 30 KB, from a
      564 KB JPG kept out of the repo), swapped by `data-theme`, decorative
      (`alt=""`), capped at `30vh` so a short window keeps the composer on
      screen. *(Patrick's ask, 2026-10-03; browser-tested and approved the
      same night.)*

- [x] **Enlarge the favicon** *(v8.4.0)* — the helmet mark read small in a
      browser tab beside full-bleed icons like Gmail's and GitHub's: the
      64-unit drawing grid left real margin around the mark, and the comm
      boxes stood 4.5 units proud of the shell, so the helmet circle filled
      only ~72% of the icon. Two changes, both in `frontend/public/favicon.svg`
      and nowhere else (it is only ever the tab icon): the `viewBox` is
      cropped to the mark (`7 7 50 50`), and the comm boxes are **tucked in**
      to stand 2 units proud rather than 4.5 — the crop alone only reached
      ~82%, because the boxes set the width. The circle now fills ~92%.
      Tried on the way, rendered side by side on the tab-bar colour: a 1-unit
      tuck (`8 8 48 48`, ~96%) — Patrick tried it and went back to 2; and
      dropping the comm boxes entirely (100%), which turns the helmet into a
      plain round face at 16px. The full mascot's shapes and palette are
      untouched. *(From the `todos.md` inbox, 2026-10-02; browser-tested and
      approved by Patrick, 2026-10-03.)*

- [x] **The Library is a modal** *(v7.32.0)* — the rail's 📚 entry now opens
      a centred dialog over the workspace, the same shell as Settings (scrim,
      card radius, shadow — `.library-backdrop` / `.library-modal` mirror
      `settings.css`; narrower, at 680px, since the library is one column,
      and it hugs its content up to 86vh). Its third shape: a right-hand
      drawer to v7.8.0, then a **main-pane view** the rail switched to and
      that hid the workspace behind it — the drawer's 400px had been too
      narrow for a growing list, but a full-pane detour was more page than a
      list-and-upload form needed, and the rail's two management entries,
      Library and Settings, ought to open the same kind of thing. The
      workspace stays mounted and untouched behind it, as it did behind the
      view; what went is the plumbing the view needed — the `ShellView` state,
      the rail's active-entry toggle, `atlas-body`'s `hidden`, the `variant`
      prop with the drawer wrapper the tour had been staging, and the dead
      `.drawer-backdrop`. The modal's scrim sits at z-index 50 so the tour's
      60–62 still spotlights the card on the "Inside the library" step.
- [x] **The data source is a rail row** *(v7.31.0)* — the expanded rail's
      *Data source* was a heading plus a bordered `<select>`, and while the
      Backlog ticket it closes (*"The Data Provider dropdown's text sits
      off-centre"*, filed 2026-08-14 against the header-era
      `.provider-select`) had gone stale with the move to the rail, the
      control was still the one thing on the rail that lined up with nothing:
      its box started at the heading column and its text sat 9px in from
      that, on no column at all, above a band of entries whose glyphs and
      labels share one grid. It is now a **native `<select>` dressed as a
      rail row** — the database cylinder (hoisted into a shared
      `DatabaseGlyph`, so the collapsed icon and the row draw the same mark)
      in the glyph lane, the chosen backend's name on the label column, a
      caret at the row's far end, and the browser's own list on click. The
      row shows the *choice* rather than the words "Data source" because a
      native select can only display its selected option; the tooltip
      carries the heading. Two custom-popup shapes were tried and rejected on
      the way: opening beside the rail (the collapsed rail's behaviour) put
      the list a whole rail-width from its entry, and popping it up from the
      entry read as a second control. One wrinkle: a select keeps focus after
      its list closes and browsers count that as keyboard-visible even off a
      mouse click, so the row stayed ringed after every choice — the change
      handler blurs it, and keyboard focus lights the row like a hover
      instead of boxing the text. Collapsed, the cylinder alone with its
      right-hand popup is unchanged.
- [x] **The search chip names the corpus; the settings nav icons match; "Curious Astronaut"
      lines up** *(v7.30.0)* — three things found looking at the app after
      v7.29.0. The researcher's paper-search chip reads **`🔎 Searching
      Semantic Scholar for “…”`** while the scout runs and **`🔎 Searched
      OpenAlex for “…” · 3 new`** once it has, instead of a bare `Searching
      for` / `Searched`. The name rides the trace event (`SearchTrace.provider`,
      on the pending announcement as well as the finished report, since the
      pending chip is what the reader stares at for the whole run) rather than
      the dropdown at render time, so a turn saved under one provider and
      replayed under the other still says where it actually looked; turns from
      before the field existed render the bare verb they always did. In the
      settings modal, **General's gear was visibly smaller than the other
      four** section icons: `⚙` (U+2699) and `🕸` (U+1F578) are *text-default*
      code points, so the font drew them as small monochrome glyphs beside
      three full-size colour emoji — both now carry U+FE0F, the emoji
      variation selector, and the column is one icon set. And the rail's
      **brand row kept a tighter 6px gap** than the 10px every other entry
      uses ("this row is a wordmark", said the comment), which put "Curious Astronaut" 4px
      left of every label below it; it takes the entry's gap now.
- [x] **Settings: a Library section, per-vendor "Apply Default Models", a
      settings tour, and the dead frontier-window row gone** *(v7.29.0)* — four
      things the settings modal had been missing, found while switching
      vendors after v7.28.1. **Library** (the `sources` config block, editable
      only by hand until now) is a section of four sub-pages — *General* holds
      the `semantic_enabled` master switch, *Embedding* / *Chunking* /
      *Retrieval* mirror the three typed sub-blocks — and applies live: the
      embedder's process-wide singleton is now keyed on the config that loaded
      it, so a saved model/device edit reloads on the next search and the
      switch flipped off and on works without a restart. **Apply Default
      Models** ends each vendor's group on *Model Providers*: one click puts
      the lecturer and researcher on the vendor's *advanced* model and the
      summarizer and both scouts on its *light* one, then moves the modal to
      Agent Settings so the change is visible where it happened; the picks are
      the backend's (`GET /api/settings/models` now carries `tiers`, ranked by
      name on the newest-first listing — Sonnet/Haiku, mainline `gpt-`/`-mini`
      with dated snapshots skipped in favour of the alias, Flash/Flash-Lite
      and never Pro because Pro 429s on the free tier, Ollama by parameter
      count), the tooltip names both before pressing, and the button greys
      out with no credential in the draft. The `live` voice line (`gpt-live-1`,
      `gemini-live-*`) joined the non-chat markers — it had been the "advanced"
      pick purely because letters sort above digits. The **settings tour** is
      the modal's own ringed **?** beside its ✕: the shared `Tour` engine over
      `SETTINGS_TOUR`, mounted inside the modal, whose steps stage
      `<section>/<page>` so the walk drives the nav; auto-runs once on first
      open, then only from the button. Also: the cost badges on the vendor
      headings and OpenAI's compatible-server-URL row are gone as clutter;
      each agent group opens with an italic line saying what the agent *is*,
      with the Model row's hint reduced to "the LLM that drives this agent"
      plus what kind suits; and the lecturer's *Frontier window* row — which
      `LecturerExtras` had dropped in v7.17.0 and, being `extra="forbid"`,
      would have rejected any value typed into it — is deleted. Shapes tried
      and dropped on the way, recorded in `settings/README.md` so nobody
      retries them: an every-agent row of vendor + model selects (bulky, and
      one model for every agent is the wrong idea), a pill on the group
      heading (stray), a labelled "Run every agent here" row with a caption
      line (restated the button), the master switch on the Library landing
      page (read as navigation), and a left rule / translucent card behind the
      agent blurb (too cute). *(2026-09-18.)*
- [x] **Make the provenance line a control, not a caption** *(v7.22.0)* — **superseded
      2026-09-14 by *Threads — one thread, one graph* (Larger phases):**
      under threads a turn's papers are always on its own graph, so the
      line has nothing to re-open and the click below is deleted rather
      than built. Kept until that ships so the reasoning isn't lost. —
      The original ask: the quiet
      summary under an answer ("grounded in 1 of your sources + 1 paper ✦",
      `teacher/transcript/provenance.ts`) reads as a label, but it names the
      one thing a reader most wants to act on. **Ask:** when the paper it
      cites isn't on screen, the line becomes clickable and *seeds the graph*
      on it — tinted like a seeding `[n]` chip and ending in the graph glyph
      instead of the ✦. When the answer's papers **are** already on the graph,
      it stays exactly as it is: current colour, current diamond, because the
      whole-bubble click already re-lights them and a second affordance saying
      the same thing is noise.

      **What to settle first:** which paper it seeds when the answer cites
      more than one. The line is a *count* ("+ 3 papers"), not a reference, so
      there's no single target — options are seeding the first cited paper,
      splitting the count into per-paper chips, or only offering the click in
      the unambiguous one-paper case. The reuse is otherwise clean: the
      chip's colour, glyph and seed handler all exist (`AnswerMarkdown`'s
      `cite-ref-seed` + `GraphGlyph` + `onPaperSeed`), and the
      already-on-the-graph test is the same `onGraphIds` set that greys stale
      chips. Any provider stamp on the seeded id has to come along too — see
      the graph-free provider ticket above. *(Patrick's ask, 2026-08-14.)*

      **Closed as superseded in v7.22.0.** Thread ownership replaces this proposed control.



- [x] **The ask bar holds the question and nothing else** *(v7.11.0)* — the
      composer had accumulated three controls *inside* the pill — the 📚
      source scope, the 🔍 Find-papers toggle and the ▽ Filters button — and
      together they turned the one thing you came to the app to use, a box to
      type in, into a toolbar with a text field wedged in it. Patrick's
      reference was Claude's own composer against ChatGPT's: *"get away from
      putting the scope picker and search filters in the chat bar. It's too
      much clutter."*

      **The pill was emptied; the controls went to whichever row the panel's
      shape already had.** With **no graph** there are no sections to receive
      them, so they became a chip row directly *beneath* the bar
      (`.ask-tools`) — beneath rather than above, so you read the question
      first and then what bounds it, and far enough from the field to stop
      reading as chrome around it. With a **graph** they went *up* onto the
      **Chat** section's caret row, joining the 🎓 and 📚 scopes that landed
      there in v7.10.0 for exactly the same reason: all four bind the
      researcher answering below, not the lecturer above. Each element is
      rendered in one of the two places, never both.

      **Two details the move turned out to depend on.** The bar and its chip
      row are wrapped in `.ask-dock`, which is what the landing surface's FLIP
      now measures — the group drops from the optical centre to the bottom on
      the first question, and a chip row that snapped down while the bar above
      it slid would have read as two unrelated controls. And the filter
      popover, which spans a whole row rather than its button (a year slider
      needs the width), had been anchored to `.teacher-ask`; it now anchors to
      whichever row it lands in and picks its direction from the room —
      upward from the tool row at the bottom of the page, downward from the
      pinned Chat row and from the floating empty-landing composer. The
      `position: relative` that made the bar a containing block is gone, which
      is the mechanical proof nothing is left inside it.

      **The "Answers also draw on N sources (📚)" note became graph-only.** It
      exists because the docked pickers are bare icons with no room for a
      label; in the landing tool row the chip says "2 sources" itself, a
      centimetre below, so the note was the same sentence twice.

- [x] **Drag the rail shut, and drag it back open** *(v7.11.0)* — the left
      rail's resize handle now does two jobs. Keep pulling it past the 180px
      floor and the rail **folds away** instead of sitting there refusing to
      narrow — the Azure DevOps gesture, and what the drag already means:
      someone dragging a panel as narrow as it goes is asking for the space,
      not for 180px of it. The folded rail **keeps its handle**, so the same
      pull the other way brings it back; a collapsed edge you couldn't grab
      would have made the new gesture a one-way door.

      **It's an opt-in on the shared hook, not rail-specific code.**
      `useResizablePanel` gained a `fold` option (`{collapsed,
      collapsedWidth, closeAt, openAt, onToggle}`) that the two right-docked
      panels simply don't pass. Three things it has to get right: both
      thresholds are measured on the **unclamped** drag, so bottoming out
      isn't enough — `closeAt: 130` sits 50px below the floor and `openAt: 96`
      40px past the folded rail's own 56, and the overshoot has to be
      deliberate. A folded panel measures from the width it **shows**, not the
      width it remembers, or the first unfolding drag would start 200px ahead
      of the pointer. And the width you had is saved on the way out, so
      reopening is not a fresh start.

      **The brand row became one hit target while we were in there.** "Curious Astronaut"
      and the seed title are labels rather than controls, and a hover
      highlight that stopped at the glyph made the row look like an icon
      button with two words parked beside it. It is now a `.rail-item` like
      every entry below it — same glyph line, full-width highlight — with the
      seed keeping its own tooltip inside the row's, since it is the one thing
      there that truncates. The tour's rail step teaches both gestures.

- [x] **A chat citation opens the map, not the paper's panel** *(v7.11.0)* —
      **supersedes the deliberate exception carved out in v7.9.0**, below.
      That release stopped every graph from opening with its detail panel
      already covering the canvas, but kept one path: clicking a paper the
      agent cited in a graph-free answer still landed with the seed's panel
      open, on the theory that such a click *asked for that paper*. It asks
      for both — and the panel arrived on top of the half that has to be seen
      first, so the exception reproduced the exact bug it was excepted from.
      Clicking the seed opens it now, like any other node.

      **The whole mechanism came out, not just its effect.**
      `workspace.revealSeedDetail`, the `seedDetailRevealed` reducer that
      spent it, `loadGraph`'s `fromChat` argument and `GraphExplorer`'s
      consuming effect are all deleted — `fromChat` had already lost its other
      job when v7.10.0 made every graph load keep the conversation, so nothing
      was left for it to mean. The comment in `useSelection` that explained
      the effect-ordering trick (the reveal registered *after* the per-graph
      clear so it could set the seed back) now records why there is no
      ordering left to preserve. The README and the tour's "Every answer is a
      way in" step both stopped promising the details.

- [x] **The docked chat scrolled sideways** *(v7.10.0)* — *"beside a graph, the
      assistant panel scrolls **horizontally**, and it should never — content
      belongs inside the panel's width, wrapping or shrinking to fit, and the
      chat box should give width back as the window narrows."* *(From the
      `todos.md` inbox, 2026-08-16.)*

      **The ticket's own hypothesis was wrong, and so were the first two
      fixes.** It guessed a viewport-blind width, and the panel's ask-bar
      crowding. The real cause was in the *prose*: an answer wrote "raised
      **$**3.77 billion … up from **$**1.8 billion", and remark-math paired
      those two currency dollars and rendered everything between them —
      sentence, URL, punctuation — as one inline formula. KaTeX output cannot
      wrap, so the 521px result pushed the transcript sideways. It also
      explained the *other* symptom nobody had connected to it: the same
      paragraph reading as italic, letter-spaced nonsense. Patrick's DevTools
      dump settled it — every overhanging element was inside one `SPAN.katex`.
      Full story in [bugs.md](bugs.md).

      **Three fixes shipped, and only the first was the bug.**
      `notation/prepareMath.ts` makes `splitMath`'s verdict binding on
      remark-math; the width clamp did become viewport-aware anyway
      (`min(680px, 40% of the window)`, re-read on resize, with the reader's
      chosen width stored *unclamped* so a widened window hands it back); and
      the transcript got the containment it should always have had —
      `overflow-wrap: anywhere`, a scroller for `.katex-display`, a
      `max-width` backstop on its children, `.md img` capped, and
      `.source-ref` un-`nowrap`ped (it holds a full book or paper title, and
      `nowrap` defeats `overflow-wrap` outright). Deliberately **not**
      `overflow-x: hidden`, which would have hidden the symptom and clipped
      the wide content the other rules give a scroller of its own.

- [x] **A graph opens onto the graph, not onto its panels** *(v7.9.0)* —
      building a graph used to land with two boxes already covering the
      canvas: the **detail panel** (`useSelection`'s per-graph effect selected
      the seed, so the panel was open before the reader had looked at
      anything) and the **graph controls** (272px of declutter chrome,
      expanded by default). Both now start out of the way — the detail panel
      opens on a click, the controls on their header caret — at the moment
      the reader most wants to see the map. *(From the `todos.md` inbox,
      2026-08-16.)*

      **The assistant is the deliberate exception** and stays docked on graph
      load: the conversation is the product, and Patrick's ask named it
      explicitly. So this is not "hide the chrome", it's "hide the chrome
      that has nothing to say yet" — the two panels that opened themselves
      were both showing defaults (the seed you already know about; filters
      you haven't asked for).

      **Three paths had to keep working, and each is why the change is small
      rather than a redesign.** The **chat-citation** re-seed still opens the
      seed's panel — `workspace.revealSeedDetail` (set by a `fromChat` load,
      consumed in `GraphExplorer`) is an effect registered *after*
      `useSelection`'s per-graph clear, so on the same graph change the clear
      runs first and the reveal puts the seed back; that click *asked* for a
      paper, so it gets its panel. The **guided tour**'s `'details'` stops
      already selected the seed when nothing was open, and its `'controls'`
      stops already expanded a collapsed panel (`stagedOpen`) — staging built
      for a reader who had folded things away, which is now the default
      state. And the controls' collapse is an **initial value only**:
      re-seeding while the explorer is up leaves the panel however the reader
      left it, because expanding it was a choice.

      **The help surfaces moved with it** (the rule from v6.9.0): the tour's
      first controls stop taught "click to collapse" and now says the panel
      starts folded, and the header tooltip reads "Open the graph controls"
      rather than "Reopen". A testing note worth keeping: the panel's body
      hides via `hidden`, which takes it out of the accessibility tree, so
      every GraphControls case about a control *inside* the body now renders
      through a `renderPanel` helper that opens it first.

- [x] **The header becomes a collapsible left rail** *(v7.8.0)* — the top bar
      is gone. A left rail in the ChatGPT/Claude mould replaces it: collapse
      toggle, brand and the open graph's seed title, ✎ New graph, the **saved
      graphs** listed like a chat history, then data source, ＋ Save, 📚
      Library, ⚙ Settings, theme and the tour. *(From the `todos.md` inbox,
      2026-08-15; shape settled from Patrick's reference screenshots.)*

      **Why the shape.** A top bar spends the scarcest axis — vertical — on
      chrome that is mostly idle, and can't be put away; a rail spends the
      plentiful one and folds to 56px when the map wants the room. It also let
      saved graphs stop hiding behind a drawer button, which is the change
      that made the rail worth building: a thing you accumulate should be
      visible. The **Sessions drawer retired** into that band, and `header/`
      and `sessions/` were deleted outright.

      **Rename needed a backend.** `PATCH /api/sessions/<id>` is new, because
      `save_session` overwrites the whole blob — so changing a name used to
      mean holding the entire workspace, which is possible for the session you
      have open and impossible for the other twelve in a list. It moves the
      name in both places (the column and the copy inside the stored blob), or
      the next save would put the old one back, and deliberately leaves
      `updated_at` alone: the list sorts by it, and a rename that reshuffled
      would lose you the row you just labelled. Saving stopped prompting for a
      name at the same time — it names the graph after its seed and you rename
      in place, since the moment you want to save is the moment you least want
      a dialog.

      **Collapsed is actions only.** The saved list and the labelled
      data-source select are expanded-only: a column of identical 🗂 glyphs
      distinguishes nothing, and a bare cylinder can't show *which* source is
      selected. Collapsed, the data source becomes an icon with a one-click
      popup — deliberately unlike the chat bar's source picker, which is a
      multi-select and has to stay open while you tick things.

      **Three placement lessons, each found by testing.** The seed title took
      three homes: top-left of the pane (sat on the graph controls), centred
      over the canvas (still collided at some panel widths), and finally
      beside the brand in the rail, where it truncates instead of colliding.
      The data-source picker moved off the canvas for the same reason — and
      gained something in the move, since in the rail it is reachable with
      **no graph open**, which matters because it decides which backend the
      assistant's paper searches hit (v6.14.0) and the canvas version was
      gated on a graph existing. And the 🎓 that reopens a collapsed assistant
      had to move from the pane to the **canvas overlays**: the detail panel is
      a sibling of `.canvas-wrap`, so a pane-anchored button sat on top of that
      panel's own ✕ and trapped the reader inside it.

      **The rail resizes** like the two right-docked panels;
      `useResizablePanel` gained a `side` option rather than a twin, since a
      left-docked panel is the exact mirror and only the sign of the drag
      differs. **The library became a main-pane view** (`Sources` grew
      `variant="pane"`), with the workspace **mounted but hidden** behind it —
      a detour, not a teardown, the same reasoning that keeps `Teacher` at one
      position in the tree.

      **Saving now says so.** The ＋ cross-fades to a green ✓ and a toast names
      the graph it saved to. Both use *transitions* rather than keyframes so
      the exit is the entrance reversed for free, and both stay mounted through
      an explicit `leaving` phase — unmounting on the way out is what made the
      first version vanish in a single frame. The faces stack with
      `grid-area: 1 / 1`, not absolute positioning, which takes no part in
      layout and collapsed both boxes to nothing.

- [x] **The landing tour leads with the chat bar** *(v7.6.0)* — `HOME_TOUR`
      opened with "Start with a paper" on the header search, then search
      options, then the data source, then the library, and only reached the
      chat bar at step 6 ("Start here"). That order was right when home *was*
      the search box; since v6.13.0 the chat bar has been the front door, so
      the tour spent five steps on secondary controls before naming the thing
      the page is built around — and the step that finally did was titled as
      if it were the beginning. *(From the `todos.md` inbox, 2026-08-14.)*

      Resolved by the ticket it was waiting on. Folding search into the chat
      bar didn't reorder the first steps, it **deleted** them: the search box
      and its Options popover no longer exist, so their two steps went, and
      the ask box leads with two new ones behind it (the direct-search toggle,
      the binding filters). The connective tissue was rewritten rather than
      permuted, as the ticket warned it would have to be — the copy is read in
      sequence, and "This is the front door" only works where it now sits.
      Also swept: the graph tour's find-bar step still said "to pull new
      papers in, use the search box up top."

- [x] **The chat surface got real motion** *(v6.15.0)* — the landing chat was
      visually finished but *arrived* all at once: greeting, composer and every
      answer simply appeared. Now everything that arrives shares one gesture —
      fade up from 16px below, with the fade deliberately lagging the rise so a
      thing surfaces out of the background instead of sliding in
      already-formed. The front door cascades (greeting, then the composer and
      its context note a beat later, moving as one because the note belongs to
      the bar); each chat turn rises in; and each agent trace chip does too,
      which is the one place the motion does real work rather than polish — the
      chips *are* the progress report, and one rising into place reads as
      "something just happened" where a chip silently joining a stack does not.

      **The composer's drop is a FLIP**, because it can't be anything else:
      going from optically centred with the greeting to pinned at the bottom is
      a flex-layout change, and CSS cannot transition those. The bar's position
      is recorded whenever the empty/non-empty state settles, and once the
      browser has placed it anew it's animated from where it *was*. Nothing
      about the layout is faked; only a transform plays over the top.

      **The turn entrance is plain CSS and not state-driven**, which is the
      design rather than the shortcut. A CSS animation fires when an element is
      *created* — exactly once per turn — so the two hazards become structurally
      impossible instead of merely avoided: a streaming answer re-renders on
      every token without restarting anything, and a graph load leaves the
      transcript untouched because the conversation survives a re-seed *without
      remounting*. `HopDots` was extracted at its third caller so the waiting
      bubble, the generating lecture button and the send control share one
      rhythm; `prefers-reduced-motion` drops the CSS entrances and short-circuits
      the FLIP.

      **Two things only testing found.** The lagged fade was first written as a
      mid-keyframe (`55% { opacity: 0.25 }`) — but a timing function applies
      between each *pair* of keyframes, so the fade decelerated into that stop
      and accelerated out of it, a hitch that reads as dropped frames. Splitting
      it into two animations (`rise` eased out, `fade` eased in) gives the same
      look with each curve a single smooth interval. And the transcript turned
      out never to have auto-scrolled at all: the animation merely made it
      visible, since you now watch each chip arrive and then leave. It follows
      its own bottom now, conditionally — scroll up mid-answer and it stops
      chasing, because being yanked back down is worse than the problem it
      solves. The bottom test carries a 40px tolerance precisely *because* of
      the entrance: the last element sits 16px low for the length of its rise,
      and a tight test would disable the follow exactly when a turn arrives.

- [x] **The landing page is a chat bar** *(v6.13.0)* — home was a sentence and
      a button in a lot of empty space, with the assistant filed behind a
      header toggle and gated on owning a library. Now Curious Astronaut opens on a centred
      chat: the assistant is the front door, and needs neither a graph nor an
      uploaded library. Patrick's design, sanity-checked with a co-worker.

      **One instance, two shapes — the decision everything else hangs off.**
      The shell keeps `Teacher` at a single position in the tree and swaps a
      `landing` flag, so entering graph mode collapses the chat into the side
      panel as a *CSS change*. Rendering a separate landing component would
      have remounted the panel and undone v6.11.0's whole point: the answer you
      were reading survives, scroll position and all. The header's Assistant
      tab now appears only in graph mode — it exists to summon something you
      can't see, and on the landing page the chat is already in front of you.
      Ungating deleted `libraryCount` outright; no agent change was needed,
      since the researcher already treats any question as `answered` and
      `search_sources` is `prepare`-gated off when there's no library.

      **Then eight rounds of visual feedback**, which is where most of the work
      went. The ask bar became a single **pill** — the form *is* the control,
      textarea and buttons borderless inside it, focus ringing the whole thing
      — and the docked panel adopted it too, so the chat doesn't change
      character just because a graph appeared. The source scope and Clear both
      moved **into** the bar: on the landing surface the panel head has no
      title and no ✕, so anything left there floated in empty space, and the
      scope was never header furniture anyway — it qualifies the question
      you're about to ask. The scope trigger is now its icon alone (the popover
      shows the truth once open, an accent fill marks a narrowed scope, the
      tooltip spells it out), and its popover opens upward. Clear takes the
      send button's round shape but stays muted — it's the destructive one and
      mustn't compete with the control you came to press. The send doubles as
      **stop**: hopping dots at rest, a stop square on hover, never disabled
      mid-flight, keeping the partial answer.

      **Three bugs found in that feedback loop, each a real defect.** A stale
      first draft of the landing CSS survived a rewrite underneath the new one,
      so `flex: 0 1 auto; margin-top: auto` applied to *every* landing state
      and the bar drifted down the page as each SSE event arrived — the stranded
      block also carried an unscoped `.teacher-head` rule that stripped the
      docked panel's header border. Moving the scope picker inside the `<form>`
      made `.teacher-ask button` match the popover's own All/None/✕ and blow
      them up into giant accent circles (`> button` is the fix, and the comment
      now says what it's protecting). And the error card's ✕ rendered but
      couldn't be clicked: `.overlay` is `pointer-events: none` *by design* so
      a "Building graph…" card doesn't block what's underneath, so the button
      had to opt back in.

      **Light mode got its own pass.** The composer was borrowing `--chip`,
      which on light sits ~1% off `--bg` — it read as nothing at all. It has
      its own theme variables now: dark lifts off the page with fill, light is
      a raised white card with a border and hairline shadow. The panel's
      trace-row and active-answer tints were alpha washes of a pale periwinkle
      tuned against dark; on light they vanished, so the alphas are variables
      and light gets a deeper hue and more of it. Worth remembering from that:
      `--lecture` is declared **on `.teacher`**, so a `:root[data-theme=...]`
      override cannot reach it — custom properties resolve from the nearest
      declaring ancestor, not by specificity.
      *(From the 2026-08-10 design conversation; shipped 2026-08-14.)*

- [x] **Wrap text in the research chat input** *(v6.5.0)* — the ask box was a
      single-line `<input>`, so longer questions scrolled sideways and were hard
      to read while composing. It's now an **auto-growing `<textarea>`** that
      wraps and grows with the content up to a ~140px cap (then scrolls),
      snapping back to one line after a send. **Enter sends; ⇧ Shift+Enter drops
      a newline** (the standard chat gesture), and the Ask button stays pinned to
      the bottom line. A JS `scrollHeight` measure drives the height over a
      `min-height` one-line floor — the floor also saves the first mount inside
      the *collapsed* (`display:none`) panel, where a hidden element measures
      `scrollHeight: 0` and would otherwise pin the box to a clipped zero height
      until the next keystroke. The tour's ask step gained an "Enter to send;
      Shift+Enter for a new line" line so the in-app help tracks the new gesture.
      *(From the `todos.md` inbox, 2026-07-19.)*
- [x] **Larger tour jump caret** *(v6.5.0)* — the ▾ on a tour bubble's title
      (its jump-to-any-stop affordance, `tour/tour.css`) was easy to miss at
      11px; bumped to 15px so it reads as the interactive dropdown it is.
      *(2026-07-24.)*
- [x] **Settings modal stage 2 — the adaptive sizing switch & per-chip count
      sliders** *(v6.3.0)* — the graph-*shaping* half of the settings-modal
      ticket (the modal itself shipped in v6.1.0). A new **Graph** section
      carries a single **"Size graphs automatically"** switch. ON (the default,
      and every build before this) the app sizes itself — the STOP/SKIP rules
      pick the landmark band, the fitted tau rule places the Latest cluster
      start. OFF, the build ships **everything it can** (the
      `UNBOUNDED_LANDMARK_CAP` payload guard as the only ceiling) and hands the
      Latest band shape to the user: cluster start, number of bands, papers per
      band (code defaults in `integrations/caps.py`, overridden per request).
      **The shape is the user's, not the deployment's** — it rides on each graph
      request from a localStorage module store (`graph/buildShape.ts`, the
      `ui/theme.ts` pattern), deliberately *not* back in `config.json` (the
      v6.0.0 purge deleted the old file toggles for exactly this reason). It's
      not a Redux slice either: `workspace.provider` is the closest analogue, but
      that's part of a *saved session*, and reopening a saved graph should
      rebuild it the way *you* currently size graphs, not the way whoever saved
      it did.
      **Non-adaptive mode added no branches to the traversals.** All three
      citation paths (live S2, the S2 corpus, OpenAlex) already take their sizing
      rules as injected callables and already fall back to the flat payload guard
      when a rule declines — so "ship everything" is just a `BuildShape` injecting
      a budget rule that always returns None and dropping the truncated-pool SKIP
      selector. A new `services/graph/shape.py` holds that decision; no provider
      learns shapes exist. Along the way the band constants were made to **resolve
      at call time, not in a signature default** — a literal default would freeze
      `caps.py`'s import-time values, so `number_of_bands`/`nodes_per_band`
      default to None and read the shared constants inside the traversal (which
      also fixed the traversal tests that monkeypatch those constants).
      **The cache key.** Snapshots are keyed `(provider, seed)`, which knows
      nothing about shape — so `BuildShape.cache_suffix()` joins it, but is
      **empty for an adaptive build**, so the default path's key is byte-for-byte
      the pre-shape one and every already-cached snapshot still hits; each
      distinct non-adaptive shape caches beside the adaptive one instead of
      clobbering it.
      **The count sliders come back** (a feature we once had and removed): with
      sizing off, each relation's filter chip becomes the label atop its own
      count slider — styled to match the year/citation range sliders (same 4px
      track, 16px thumb, colored fill) after two of Patrick's design rounds
      (checkbox → pill switch; a separate slider block → the chip-as-label
      layout). Drag to keep the N most-cited of that relation — a **display
      trim**, so widening back costs no rebuild. The chip stays the on/off
      toggle (highlighted while on); turning it off hides its slider. Ranking is
      over the base graph, not the filtered view, so the year slider doesn't
      renumber what "top 20" means.
      The **adaptive switch rebuilds the graph immediately** (one click is a
      complete intent); the band-shape numbers rebuild on modal close (they
      write per keystroke — rebuilding each would hammer the provider), both
      watched in `App.tsx` off the store so the modal stays a settings editor
      that knows nothing about the graph. Open question parked: with adaptive ON,
      whether nodes-per-band should come from the SKIP rule instead of the fixed
      50. The **corpus on/off toggle** — the ticket's other half — stays in the
      Backlog. Two settings-modal tidy-ups rode along: the Latest-bands fields
      now **grey but still show their values** while automatic sizing is on (a
      disabled-input style — the browser default read as still-editable), and the
      lone **Citations Corpus** section folded into **Data Providers ▸ Semantic
      Scholar**, where the `storage.s2_corpus` path belongs. *(From the
      `todos.md` inbox, 2026-07-16; scoped 2026-07-19; switch/slider design
      rounds by Patrick, 2026-07-20; browser-tested.)*

- [x] **A light/dark mode toggle** *(v6.2.0)* — the app was dark-only. A
      header toggle (beside settings) now switches themes, remembered per
      browser, with a new `ui.default_theme` config setting deciding what a
      browser with no saved choice opens in — the same shape as
      `providers.default_provider`, and editable in the settings modal's
      General section. **The icon shows the action, not the state** (☀ while
      dark, ☾ while light): a single toggle labelled with its current state
      is the one people click twice.
      The palette was mostly ready — dark lives on `:root`, light on
      `:root[data-theme='light']` — but the ticket's warning about *what
      doesn't read the tokens* was the real work. **The canvas paints with
      JS**, so it can't inherit a stylesheet: node labels and rings were
      hardcoded near-white and the backdrop a literal `#0f1115`, i.e.
      white-on-white text on a black rectangle in light mode. Three
      `--canvas-*` inks plus the background now come through a
      `useCanvasInk()` hook that re-reads on theme change (the painters are
      inline props, so they close over fresh values next frame). Two floating
      popovers and the controls panel + legend hardcoded a translucent *dark*
      surface — now `--panel-float`/`--panel-float-soft`; black shadows and
      white hover washes became `--shadow`/`--hover` across seven
      stylesheets. **The relation palette is deliberately not themed**: gold
      seed, blue references, green landmarks, and pink search carry meaning
      and read on either background, so only the neutrals flip.
      Two rounds of Patrick's browser feedback shaped the result. The first
      light palette read as harsh, correctly: near-black ink (#11141b) on
      off-white is ~17:1, more than double what even WCAG's strictest tier
      asks, and borders dark enough to outline every panel. Softened toward
      the React/Angular docs' greys (strong text #23272f, barely-there
      borders, a desaturated accent). And the header buttons were three
      different sizes because their geometry was *derived* — height fell out
      of padding plus whatever line box the content produced, so a 17px
      glyph, a bold "?", and a text label each sized their own button;
      `.sources-toggle` now declares a 34px height with flex centring and
      `.icon-toggle` a 34px width, taking content out of the geometry
      entirely. *(From the `todos.md` inbox, 2026-07-19; browser-tested.)*

- [x] **A settings modal — the app's config, editable in place** *(v6.1.0)* —
      there was nowhere in the UI to configure anything: every setting was a
      `config.json` hand-edit plus a server restart. The modal (⚙, top-right
      beside the help button) is a **config-file editor**, laid out like
      Claude Desktop's settings — a left sidebar with a search field and
      grouped nav, a right pane of label-left / control-right rows on
      hairline dividers, skinned with the app's own dark tokens.
      **The file stays the single source of truth:** the modal loads the
      active `config.json`, edits a local draft, and writes the whole object
      back on Save; the server validates *before* writing anything and folds
      accepted values into the running app in place (`config.reload_config`),
      so changes apply **without a restart** — the load-once-at-import
      question the ticket flagged, answered by mutating the shared object
      rather than by a per-request override. A rejected save writes nothing
      and comes back as a **per-field** error list (`{path, message}`),
      rendered one readable line per bad setting instead of raw Pydantic
      text. Sections: General (default data source, graph cache lifetime,
      and the **config-file location** — an editable path plus a 📁 button
      that opens the *native* OS chooser via the backend, because a browser
      never reveals absolute paths; the choice persists in a gitignored
      `.config-location` sidecar), Data Providers (keys, throttles), Agents
      (all five, each with a **model dropdown** populated live from the
      Anthropic Models API, plus the lecturer/researcher/librarian knobs),
      and Citations Corpus. Search is **PyCharm-style** — rows are a
      registry, so typing filters the nav to sections with a matching row
      *and* the pane to the matching rows themselves.
      **Three things this forced open along the way.** (1) `llm.agents[].extras`
      stopped being a free-form `dict[str, Any]` that each agent package
      range-checked by hand at import — it's typed now, per-agent models in
      `config.AGENT_EXTRAS` (`LecturerExtras`/`ResearcherExtras`/
      `LibrarianExtras`) with bounded types, defaults, descriptions, and a
      min≤max beats rule; a nonsensical knob (`min_beats: -1`) is refused at
      save where it used to sail through, and the three agent packages lost
      their defaults dicts and hand-rolled checks entirely. (2) Flask's
      `jsonify` alphabetizes keys, so every modal round-trip was silently
      re-sorting `config.json` — `sort_keys` is off and each save is written
      in the example template's canonical key order, making saves stable and
      diffs readable. (3) `providers.default_provider` turned out to be
      **inert**: the store hardcoded `'s2'` and the frontend names a provider
      on every request, so neither the dropdown's initial state nor the
      backend fallback ever consulted it — the app now seeds the header
      selector from it on mount (only when nothing is loaded, so a restored
      session isn't yanked). Number fields also carry their config field's
      floor client-side (spinner stop + clamp), as a second line behind the
      server's validation. *(From the `todos.md` inbox, 2026-07-16; layout,
      scope, and polish rounds by Patrick, 2026-07-19; browser-tested.
      Stage 2 — the adaptive sizing switch, the revived per-chip sliders, and
      the band-shape inputs — shipped in v6.3.0 (above); the corpus on/off
      toggle stays in the Backlog.)*

- [x] **Show the publisher/venue in the Detail panel** *(v5.26.0)* — the
      panel named no venue. Now the meta block reads **`Authors: …`** /
      **`Publisher: *venue*`** (prefix plain, value italicized — both
      Patrick's browser-round calls) above the unchanged date · citations
      line. Full-stack: both providers gained a **`venue`** on the shared
      node shape — S2 prefers the normalized `publicationVenue` record with
      the legacy `venue` string as fallback (`venue_name()`), OpenAlex takes
      `primary_location.source.display_name` — as a **detail-tier** field
      like the abstract (seed at build via DETAIL_FIELDS/DETAIL_SELECT,
      neighbors hydrate on first open; arXiv-only papers honestly read
      "arXiv"). The graph model defaults it None so pre-venue cached
      snapshots validate, and `cleanNode` persists it (a restored node with
      an abstract never re-hydrates — dropping it would lose the seed's
      venue every restore; note the same gap exists for `fields_of_study`,
      which cleanNode has never persisted). The polish rounds also aired
      out the panel: meta rows 3→10px apart, tag groups 10→16px. Tests: S2
      preference/fallback/empty, OpenAlex primary-location/missing/
      sourceless, a DetailPanel render case; field-tier READMEs updated.
      *(From the `todos.md` inbox, 2026-07-18; shipped 2026-07-18.)*
- [x] **Select-all for find-bar matches** *(v5.25.0)* — the lexical find
      spotlighted matches, but scoping the teacher to them meant
      alt-dragging or shift-clicking one by one. The find pill now commits
      the whole match set to the hand-picked selection in one press — a
      **"select" link** beside the hit count AND **Enter in the box**
      (added on Patrick's browser round; both affordances kept on purpose:
      the link is discoverable, Enter is fast; Enter no-ops on zero hits).
      Additive via `nodeSelectionAdded`, exactly like the marquee, so
      repeated finds build a scope; GraphExplorer clears the find on
      commit so the cyan selection (not the find spotlight) shows the
      result — find → select → ask in three gestures. Tour's find stop,
      input/link tooltips, and the controls README teach both paths
      (final tour phrasing Patrick's own); FindBar suite +2 cases on a new
      makeProps helper. *(From the `todos.md` inbox, 2026-07-18; shipped
      2026-07-18.)*
- [x] **DATA SOURCE dropdown arrow overflows its box** *(v5.24.1)* — the
      header select relied on the native caret, which macOS rendered just
      past the rounded border. Fixed by owning the caret:
      `appearance: none` plus a muted data-URI SVG chevron drawn inside the
      box (`--muted` hardcoded — CSS vars can't reach into a `url()`), with
      right padding reserving its lane. *(From the `todos.md` inbox,
      2026-07-18; shipped 2026-07-18.)*
- [x] **Cleaner layout for expanded nodes — in BOTH layouts** *(v5.24.0)* —
      the researcher's `expand_node` discoveries used to land on top of the
      seed's neighborhood; after v5.23.0's relation clustering the failure
      got legible (a dashed-ring `reference` discovery was absorbed into the
      seed's blue sector, torn away from the node it was expanded from).
      Shipped as the sketched **satellite mini-clusters**: `useDiscovery`'s
      merge stamps a discovery anchored on a non-seed node with `_origin`,
      and the cluster force gathers such satellites just **beyond their
      origin, on the seed→origin ray** (own √population offset, pull 0.12 —
      a touch over the sectors' 0.08 so small groups stay gathered), the
      formation following the origin's live position. Satellite links stay
      short (the per-type orbit distance would have dragged them a whole
      orbit out — the accessor checks resolved endpoints for `_origin`),
      and satellites don't inflate sector populations. **Timeline**: x is
      date-pinned, so the merge bands satellites **outward in y** past
      their origin's side of the settled (height-frozen) mass instead.
      **Restore round**: a browser-verified session-reopen initially
      dissolved the satellites — saves fold discoveries into the graph, so
      the stamps were lost; `clusterForce.deriveOrigins` re-derives them in
      GraphExplorer's base build (first edge's other endpoint, when not the
      seed). Found while chasing a reported restore→Timeline "blank screen"
      via Claude-in-Chrome live debugging — canvas-arc hooks showed all 374
      nodes at finite coords and a mathematically correct zoomToFit, and
      the blank turned out to be a stale cached bundle (gone on hard
      reload), not a code defect. Vitest 147 → 154 (sector-vs-origin
      priority, orphaned-origin fallback, sector-count exemption, origin
      stamping/derivation, the Timeline y-band). *(From the `todos.md`
      inbox, 2026-07-14; shipped 2026-07-18.)*
- [x] **Group graph nodes by relation type in the Force layout** *(v5.23.0)*
      — the force layout mingled every relation into one undifferentiated
      cloud ("way waayyy too much clutter" — Patrick, triggering the
      immediate build). Now a custom d3 force (`graph/clusterForce.ts`)
      organizes the neighborhood into **relation clusters around the seed**:
      fixed compass sectors, stable across graphs — references **west**
      (past-is-left, echoing Timeline), Field Landmarks up-right, Latest
      Publications down-right, the researcher's similar/search discoveries
      on the west diagonals — with anchors computed from the seed's LIVE
      position each tick (drag the seed, the formation follows) and each
      cluster's orbit growing with **√population** (area scales with the
      papers), so big clusters sit farther from the seed and each other.
      In-cluster spacing from a radius-sized collide (Force mode previously
      allowed overlap). The real clutter culprit: the **default link force**
      (distance 30, full strength on leaf nodes) yanked every neighbor into
      one clump on the seed — links now stretch to their relation cluster's
      orbit at low strength (0.08), defaults captured once and restored on
      the switch to Timeline. `useTimeline` became the explicit single
      owner of the d3 force slots (both layouts write 'collide'/'link'/
      'cluster' — two owners would fight on every switch), with one shared
      new-graph effect re-applying whichever layout is active; discoveries
      re-balance orbits for free via the force's own `initialize`. Vitest
      +7 (sector directions, √ orbits, live-seed anchoring, seed exemption,
      discovery re-init). Browser round: approved as-shipped; it also made
      the expansion-clutter failure legible — sharpening the separate
      "Cleaner layout for expanded nodes" ticket (satellite mini-clusters
      around the expansion origin, Timeline y-band treatment). *(From the
      `todos.md` inbox, 2026-07-10; shipped 2026-07-18.)*
- [x] **Reorder the tour steps to match expectation** *(v5.22.0)* — some
      GRAPH_TOUR stops ran in an order that didn't match how the eye moves
      through the UI; re-sequenced live with Patrick over three browser
      rounds (an AskUserQuestion picked the shape, then two corrections
      from walking it). The walk now: the top-left **controls panel walked
      top-to-bottom through its last row** ("Open a paper" — it lives in
      the panel, which round two caught after find was first slotted
      before it), then the **bottom-right find control** (it used to OPEN
      the tour — a leftover from its top-right era; starting on a tiny
      corner button read as a diagonal jump), then a **new whole-panel
      "The paper detail panel" overview stop** (round three's ask;
      spotlights the entire `data-tour="details"` aside, staging
      `'details'` like its section stops) before the five per-section
      detail stops, then the teacher block reordered to **lecture-scope →
      source-scope → lectures → ask** (both scope pickers before the
      lecture grid). HOME_TOUR reviewed and left as-is (header
      left-to-right already). Pure `steps.ts` array surgery + one new
      step; no component changes. *(From the `todos.md` inbox, 2026-07-18;
      shipped 2026-07-18.)*
- [x] **A loading state over the whole Detail panel while its pieces arrive**
      *(v5.21.0)* — the panel fans out to several services after opening
      (S2/OpenAlex abstract hydration, arXiv category tags, HF code links,
      the ar5iv figure strip), and each piece popped in as its call landed,
      so the panel assembled jankily. Shipped in two design rounds. Round
      one built the ticket's sketched "honest middle": per-section
      **skeleton placeholders** — anonymous shimmer shapes (`Skeleton`
      in-file, `.skel-*` variants; `aria-hidden`, shimmer off under
      `prefers-reduced-motion`), headless on purpose since a section may
      resolve to "nothing" and a named header that then vanishes is its own
      jank — each resolving independently. The browser round exposed the
      flaw: figures sometimes beat the abstract, so the assembly still read
      staggered. Round two (Patrick's call) put everything behind **one
      joint gate**: while ANY fetch is in flight, every loadable section
      holds its skeleton — even one whose answer already landed — and the
      whole set reveals in a single paint when the last answer arrives;
      empty sections simply don't appear. Node-local parts (badges, title,
      meta, actions) render instantly. Plumbing: `useSelection` grew a
      `detailLoading` id for the summary hydration; the arXiv-keyed trio
      infers "in flight" from `arxiv_id && response === undefined` (those
      fetches always fire on first open and cache failures), which let the
      old `figuresLoading` prop and the hook's exposed `figLoading` retire.
      The "Loading figures…" text hint retired too. Vitest: new
      `DetailPanel.test.tsx` (5 cases: the gate holding a known abstract,
      the one-paint reveal, instant node-local parts, the non-arXiv paths).
      *(From the `todos.md` inbox, 2026-07-18; shipped 2026-07-18.)*
- [x] **Mirror the collapsed bar's readout in the expanded panel — and fold
      "clear" into the action row** *(v5.20.0)* — the v5.19.0 collapsed bar
      got the honest readout but the expanded footer still read the bare
      `78 / 356 papers`, and the selection status kept its own
      `2 picked · clear` row. Now **one readout string, computed once,
      renders in both places**: `N / total papers shown` under bare filters,
      flipping to `N / shown papers selected` during a hand-pick (same
      shown-papers denominator, honest to the `selected ∩ visible` teacher
      scope). The status row retired, and **clear became a proper Clear
      button** in the action row after Release / Fit / Refresh — always
      present, disabled until a pick or a teacher highlight exists
      (Refresh's disabled pattern), firing the same shared reset as Esc.
      The footer now stacks (readout line above the four-button row):
      side-by-side already wrapped awkwardly with three buttons in
      Patrick's screenshot, and the longer wording + fourth button settled
      it. Tour's actions stop grew into "Release · Fit · Refresh · Clear"
      with a sentence for the new button; controls README reworked; tests
      rewritten around the button's disabled/armed states and both readout
      flips. *(From Patrick's screenshot review, 2026-07-18; shipped
      2026-07-18.)*
- [x] **Collapse the graph controls panel to a single bar** *(v5.19.0)* —
      the declutter panel (`GraphControls.tsx`, pinned top-left) was a fixed
      272px box over the canvas whether or not the user was touching it. The
      panel now wears a **"Graph controls" header strip that is itself a
      button**: one click collapses the whole panel to that slim bar (the
      width shrinks with it — the FindBar's collapse-until-wanted idea,
      panel-sized), another reopens it. The collapsed bar keeps reporting
      state — `N / total PAPERS SHOWN` under bare filters, flipping to
      `N / shown PAPERS SELECTED` while a hand-pick exists (denominator = the
      *shown* papers, honest to the `selected ∩ visible` teacher scope) —
      wording and both fractions tuned across the browser rounds. Collapse
      hides the body via `hidden` rather than unmounting, so the tour's
      `presentIf` existence checks still see the year/citation stops; a new
      tour stop on the header teaches the gesture, and every stop inside the
      panel now stages **`'controls'`** (`Curious Astronaut` → `GraphExplorer`'s
      `tourStage` → the new `stagedOpen` prop), re-expanding a collapsed
      panel mid-walk and never re-collapsing after (the detail panel's
      no-tidy-up precedent). The collapsed flag is the panel's one piece of
      local state, like FindBar's own open/closed. Vitest +3 cases
      (round-trip with hidden-not-unmounted body, the readout flip, the
      staged re-expand); controls + tour READMEs updated. *(From the
      `todos.md` inbox, 2026-07-18; shipped 2026-07-18.)*
- [x] **A query-analyst toggle in the search bar — and rename "Filters"**
      *(v5.18.0)* — the search surface gave no way to skip the query-analyst
      agent; sometimes you want the raw keyword search without the LLM
      expansion round-trip (or its spend). Shipped as the ticket sketched: a
      checkbox in the popover, which therefore stopped being "Filters" — of
      the floated names ("Search options" / "Options" / sparkle-icon button)
      plain **"Options"** won against the mock, since the button sits inside
      the search form and the context is already there. Backend:
      `live_search(analyst=)` + `/api/search?analyst=0|false|no` — off skips
      `_analyze` *and* the recalled-title verification on both provider
      paths and runs the lexical search on the words as typed; the day-long
      result cache now keys on the flag too (a raw search and an expanded
      search must never serve each other's entries). Frontend:
      `SearchFilters` → `SearchOptions` (`analyst: true` in the defaults),
      the switch counts toward the button's badge (a closed popover still
      shows the next search behaves differently) and survives a provider
      switch; "Clear all" became **"Reset"**, since it now turns a checkbox
      back *on*. The browser round added a one-line "why" hint under the
      checkbox — the search only matches words, so "DQN" misses papers that
      never spell it out — Patrick's verdict: "a bit verbose, but necessary
      to explain". Tour step, tooltips, and the READMEs across both trees
      updated in the same change. Suite 522 → 526 backend. *(From the
      `todos.md` inbox, 2026-07-17; shipped 2026-07-18.)*
- [x] **One "Abstract" section in the detail panel, with a TL;DR toggle**
      *(v5.17.0)* — the ticket's premise turned out half-stale (the panel
      already rendered ONE section showing TL;DR *or* abstract), so what
      shipped is the real gap: **abstract-first on both providers, with
      in-section Abstract | TL;DR tabs** — and a TL;DR for papers that have
      none. A new **`summarizer` micro-agent** (`agents/summarizer/`, the
      query_analyst mold: Haiku, structured output, None-on-any-failure; own
      config entry + README) writes one plain-language sentence from
      title + abstract — the digest era's "summarize" button reborn.
      **Billing is structural, per Patrick's rule** ("don't bill my Anthropic
      account for papers I don't read"): generation runs ONLY on the panel's
      explicit ✦-marked TL;DR tab click (`POST /api/paper/tldr` — the sole
      code path that can reach the model; builds/traversals/hydration
      can't), and the result caches **permanently** by node id
      (`tldr:v1:<id>` in `data/digest.db`), so each paper bills at most one
      Haiku call ever. Cached summaries ride ordinary hydration for free
      (`api_paper` back-fills the hole but never overwrites a provider's
      native TLDR) — and keying by node id makes the path provider-agnostic,
      so S2 papers S2 never summarized get the ✦ treatment too. Frontend:
      `SummarySection` in `DetailPanel` (tabs, pending "Summarizing…",
      in-place error with the abstract a tab away, ✦ tooltip naming the
      one-time cost), `useSelection.mergeDetail`, `api.generateTldr`. Tour's
      detail stop rewritten (twice — Patrick smoothing the copy). Suite
      511 → 521 backend, 131 → 135 frontend. *(From the `todos.md` inbox,
      2026-07-16; shipped 2026-07-18 — the last of the four-item UI slate.)*
- [x] **Lexical search over the nodes on screen** *(v5.16.0)* — a keyword find
      for papers **already on the graph** (titles/authors), fully separate from
      the seed search that fetches new ones. Purely lexical and local:
      `model.findMatches` runs a case-insensitive substring match over the
      *visible* view (a filtered-out paper can't match invisibly), and
      GraphExplorer routes the matches through the teacher's highlight
      machinery — matches glow + label, everything else dims, zero hits dims
      the whole graph (honest no-match feedback), and clearing hands the glow
      back to the teacher. The surface took three browser iterations to land
      (each Patrick's call): a box *inside* the graph controls (crowded) → an
      always-open rounded pill top-right (blended into the Timeline axis, then
      floated in no-man's land) → the shipped **collapsed round 🔍 button**
      top-right that expands into a focused pill on click, Google-Maps style.
      A live query pins the pill open; ✕ / Esc / blur-while-empty tuck it back.
      Esc-in-box clears the query first (the global Esc-clears-all skips form
      controls); the clear-all gesture and a new graph reset it too. New tour
      stop; `FindBar.tsx` + tests, `findMatches` tests. *(From the `todos.md`
      inbox, 2026-07-13; shipped 2026-07-18. Moved to the bottom-right corner,
      mirroring the legend, in v5.18.1 — the fallback spot agreed when
      top-right shipped.)*
- [x] **Source-scope picker doesn't appear until a page refresh (+ note it
      above the ask bar)** *(v5.15.0)* — `Teacher.tsx` fetched the library
      once, in a mount-only effect, into local state; an upload in the 📚
      Sources drawer never refreshed it, so the picker (shown at >1 source)
      stayed hidden until a manual reload. Fixed the way the ticket predicted:
      the source list moved into a new **`library` store slice** (the store's
      fourth) that the drawer re-loads through on every upload/URL
      ingest/delete and the panel reads live — mirroring how the
      lecture-scope picker reads `transcript.lectures`. The panel's scope
      choices also flipped to **exclusion-tracking** (`excludedSources`, like
      `excludedLectures`), so a source uploaded after the user last touched
      the picker is searchable by default; a `loaded` flag keeps the panel's
      per-epoch remounts from re-fetching. The ask-bar note is now one
      combined line — *"Answers also draw on 2 played lectures (🎓) · 3
      sources (📚)"* — shown whenever either is in play, graph or
      library-only mode. Browser testing surfaced a latent popover bug the
      newly-usable picker exposed: with a subset checked, "Select all" +
      "Deselect all" both render and overflowed the 240px popover (heading
      wrapped, ✕ off-view, horizontal scrollbar) — bulk actions are now
      compact **All / None** links, the popover is `overflow-x: hidden`, and
      the header no-wraps. Suite 116 → 121. *(Patrick's report, 2026-07-11;
      shipped 2026-07-17.)*
- [x] **One fast "unhighlight everything" action** *(v5.14.0)* — clearing what's
      lit on the graph was piecemeal: the hand-picked selection had its own
      Clear, and a lit lecture beat / chat answer / inline `[n]` ref cleared by
      clicking it again. Now **Esc** (new `useEscapeClear` hook — skips form
      controls, and defers to the lightbox's and tour's own Esc-to-close) and
      the controls' `clear` link both run one `onClearAll`:
      `nodeSelectionCleared()` + `highlightSet([])`. The teacher panel's
      active beat/answer/ref marks follow the emptied global highlight on
      their own (`useConversation` watches the set — which also fixes a latent
      staleness where a graph reload killed the glow but left a beat looking
      lit). The controls row now shows "**N lit** · clear" when only the
      teacher's glow is active, the gesture hint teaches `esc clears all
      highlights`, and the tour's scope stop teaches Esc too. *(From the
      `todos.md` inbox, 2026-07-14; shipped 2026-07-17.)*
- [x] **Thicker dashed ring for "Discovered by teacher" nodes** *(v5.14.0)* —
      the ring was hard to see for a *painting* reason, not just a width one:
      it stroked the node fill's own arc, burying half its 1.2px line under
      the disc. It now draws on its own path just outside the fill
      (radius + 1.5) at width 2, brighter (alpha 0.6 → 0.9), dash 3/2 — and
      restores the fill's arc as the current path so the lit/pinned/selected
      rings after it are untouched. *(From the `todos.md` inbox, 2026-07-14;
      shipped 2026-07-17.)*
- [x] **Release re-condenses a scattered force layout on demand — and keeps
      your zoom** *(v5.14.0)* — Release was disabled with nothing pinned, so
      the only way to pull a drifted force graph back together was abusing a
      filter chip's reheat side effect. Now always enabled: unpins everything
      (Timeline keeps its date columns) and `d3ReheatSimulation`s. Patrick's
      browser pass added the second half: releasing used to re-arm the
      one-shot `fitDone` latch, so the engine-stop re-ran `zoomToFit` and
      yanked the camera out to the whole graph — it no longer does, matching
      the discovery merge's "reheat without camera yank" rule. The tour's
      actions stop now says so. *(From the `todos.md` inbox, 2026-07-11;
      shipped 2026-07-17.)*
- [x] **Hide dateless papers in Timeline, keep them in Force** *(shipped
      inside v5.5.0; ticket retired 2026-07-17)* — filed 2026-07-11, then
      solved en passant by v5.5.0's landmark work: `GraphExplorer.nodeOk`
      drops `year == null` nodes (and, via the visible-set intersection,
      their edges) from the Timeline view only, Force still shows them, and
      the count readout reads the filtered view — everything the ticket
      asked for. Sat unnoticed in the Backlog until the v5.14.0 quick-wins
      batch went looking and found the work already done (with its own test
      pinning the behavior). *(From the `todos.md` inbox, 2026-07-11.)*
- [x] **Guided help tour (coach-mark modal) for the graph tools** *(v5.9.0)* — a
      stepped, spotlight-style onboarding overlay launched from an
      always-present header **"?" button**, walking the user through the app's
      controls one at a time: an anchored bubble dims the rest of the screen
      (the dimming is the spotlight's 200vmax box-shadow, so there's exactly
      one hole), rings the relevant control, and shows **Back / Next**, a step
      counter, a **jump select** (every stop's title, numbered — skip straight
      to any tip instead of Next-ing through the walk), **Skip tips**, and a
      **✕** — the Yotpo-style product tour Patrick mocked up. Shipped as the
      reusable, data-driven component the ticket asked for (`tour/Tour.tsx`
      over a `steps.ts` array of `{ target selector, title, body }`,
      positioning each bubble off the target's bounding rect, clamped into the
      viewport, and skipping steps whose target is absent or hidden — so one
      list describes the maximal tour), plus what the build grew: **two
      phases** with their own localStorage seen-flags (**HOME_TOUR** auto-runs
      once on first launch over the search surface; **GRAPH_TOUR** once on the
      first graph over the graph tools — the "?" re-runs whichever fits what's
      on screen), **staged steps** (`stage:` — the tour opens the
      Library/Assistant/Sessions drawers and the detail panel itself, polling
      briefly for the just-mounted target; `presentIf` proxies gate stops
      whose own target only exists after staging), targets marked by greppable
      `data-tour="…"` attributes planted where the controls render, arrow-key
      / Esc navigation (arrows defer to the jump select while it has focus),
      and re-measuring on resize and capture-phase scroll. The first
      motivation is honored — the node-selector's alt-drag / shift-click /
      alt-click gestures get their own stop — and the researcher stop
      re-states the grounding contract (the papers you've selected, else every
      visible one) for emphasis. 10 jsdom/RTL tests (`test/tour/Tour.test.tsx`)
      pin the walking, absent-target skipping, staging, jump select, and all
      three quit paths. *(From the node-selector session, 2026-07-12.)*
- [x] **The tour's jump select folds into the bubble's title** *(v5.9.1,
      2026-07-16)* — v5.9.0's jump select sat in a row of its own under the
      body. The row is gone: the bubble's `h4` title wears the select itself,
      with the same heading look plus a small muted caret, a hover/focus
      highlight pill, and a transparent native `<select>` stretched over both,
      so clicking the title opens the browser's own dropdown of numbered
      stops. Long titles ellipsize instead of crowding the ✕. This is why tour
      titles have to read well in a list (see v9.14.0's tidy, below).
- [x] **Rename the "Sources" button to "Library"** *(v5.3.1)* — the top-bar
      toggle reads **📚 Library**, and the drawer's own heading/aria-label
      followed ("Your sources" → "Your library") so the button and what it
      opens agree. **User-facing copy only**: the noted naming tension resolved
      as label-over-rename — the feature stays `sources` in code
      (`SourcesConfig`, `/api/sources`, the `Sources` component,
      `onOpenSources`, `sources-toggle`) to keep the "library"-vs-Python-
      packages ambiguity out of identifiers; the header and library READMEs
      document the label↔name mapping. *(From the `todos.md` inbox,
      2026-07-14.)*
- [x] **The assistant's two scope popovers shouldn't overlap** *(v5.3.2, bug)* —
      the AI-teacher header's two `ScopePicker`s ("🎓 All lectures" and "📚 All
      sources") could both be open at once, their popovers overlapping
      illegibly (screenshotted 2026-07-14); each picker held its own `open` in
      component-local `useState`, so nothing coordinated them. Fixed by making
      the picker **controlled** (`open`/`onOpenChange` props) with `Teacher.tsx`
      owning one shared slot (`openScope: 'lectures' | 'sources' | null`) —
      opening either closes the other. Also added a **✕ close button** in the
      popover header next to "Deselect all" (re-clicking the trigger still
      closes too). The controlled contract is pinned by 3 new RTL tests
      (`test/teacher/ScopePicker.test.tsx`, the suite's third jsdom file —
      with the explicit `afterEach(cleanup)` the no-globals setup needs).
      *(Patrick's browser find, 2026-07-14.)*
- [x] **Node selector tool that scopes the lectures and Q&A agents** *(v4.13.0)* —
      **hand-pick which nodes** the teacher works over, right on the graph. An
      **alt-drag marquee** (a transparent overlay that arms only while Alt is
      held, so it captures the drag without fighting react-force-graph's
      pan) sweeps up the enclosed **visible** nodes via screen-space
      hit-testing (`fgRef.graph2ScreenCoords`), and **shift-click** toggles a
      single node. The pick is **additive** — each sweep unions onto it, so
      several clusters build one scope; **alt-click** empty canvas or the
      controls' **Clear** resets it. Picked nodes ring **cyan** and the rest
      **dim**. The pick lives in the workspace slice (`selectedNodeIds`) and
      threads into grounding through `selectGroundingNodes`, which now
      **intersects** it with the filters: grounding = `(selected ∩ visible) ∪
      discoveries`, so hiding a relation after picking also drops those nodes
      (discoveries are always kept). Both the lecture (`streamLecture`) and the
      Q&A researcher (`streamAsk`) already send `nodes: groundingNodes`, so no
      payload plumbing changed — the selection just narrows what they see. The
      controls carry an always-on gesture hint and a picked-count/Clear row;
      the assistant panel notes an active pick above the ask box. *(Design
      calls, made with Patrick: intersect-not-replace for the filter interplay;
      an **additive** marquee rather than an Alt+Shift "replace vs. add" split —
      Alt+Shift is the OS keyboard-layout switch on Windows and can't be used
      mid-drag; see the Bugs log. A guided **help tour** to teach these gestures
      was split into its own backlog ticket below.) *(From the `todos.md` inbox,
      2026-07-11.)*
- [x] **Colour-coded lecture buttons + a two-view assistant panel** *(v4.11.0)* —
      a full pass over the assistant panel, tying each lecture to the nodes it
      narrates and de-cluttering the whole surface. **Buttons are colour-coded to
      their relation** (`MODES` in `Teacher.tsx`, `--c` from `REL_COLOR`, the same
      hex as the filter chips / legend dots): "How we got here" blue (references),
      "What's evolved since" green (landmark citers — **renamed** back from the
      v4.8.0 "The landmark papers since" now the colour carries it), "The current
      frontier" light green (latest), "This paper's intuition" gold (seed). Each
      button shows **only its short node-type word, centred** (References /
      Landmarks / Latest / This paper); the full lecture name moved to the
      tooltip + aria-label and to a **"Now playing" header** above the transcript
      (tinted the relation's colour). The lecture section is ruled off under the
      panel title with a divider + one-line intro. **Two views, one panel**
      (gated on `activeMode`): a shown lecture takes over the scroll (header +
      beats), otherwise it's the Q&A chat — asking a question hides the lecture
      (kept cached) so beats and chat never stack. **The Landmarks green was
      darkened** graph-wide (`REL_COLOR.citation` `#4ade80`→`#22c55e`) to separate
      it from Latest's pale green, and the detail-panel badges gained
      `BADGE_COLOR` / `BADGE_LABEL`: both citing relations (`citation` + `latest`)
      now read as **one "citation" badge** in the original in-between `#4ade80`
      (Latest Publications ARE citing papers), deduped so a node never shows it
      twice. Shipped with a backend fix found while testing — concurrent lecture
      streams hit "Event loop is closed" (see [Bugs](bugs.md)).
      *(From the `todos.md` inbox, 2026-07-11; browser-tested.)*
- [x] **Clickable reference numbers in agent answers** *(v3.8.0)* — inline `[n]`
      markers are now clickable chips that spotlight the paper they cite (the
      `highlightIds` glow); click the same marker again to clear it. Works on
      **both** surfaces: researcher answers (resolved frontend-side against the
      grounding list + idx-tagged discoveries) and **lecture beats** (resolved
      server-side by `prompts.refs_from_text`, emitted on the beat's new `refs`
      field — a lecture numbers the mode-filtered `_story_nodes` the frontend
      never sees). The resolved `[n]`→node-id map persists per message/beat, so
      it survives a saved-session reload. *(From the `todos.md` inbox, 2026-07-07.)*
- [x] **Adjustable side panels** *(v3.7.0)* — both docked panels (detail +
      assistant) are now user-resizable: a drag handle on each panel's inner
      edge (`ui/useResizablePanel.ts`), width clamped 280–680px and remembered
      across sessions in localStorage (`atlas.detailWidth` / `atlas.teacherWidth`).
      *(From the `todos.md` inbox, 2026-07-08.)*
- [x] **Q&A answers need full Markdown + LaTeX rendering** *(v3.8.0)* — agent
      prose now renders through **react-markdown** (`AnswerMarkdown.tsx`):
      remark-gfm (headers, **bold**, lists, tables) + remark-math + rehype-katex
      (the KaTeX the app already uses), with a small `remarkCite` plugin for the
      clickable `[n]` markers above. Reused for **both** researcher answers and
      lecture beats; `MathText` stays for the detail panel, search hits, and beat
      headings. The user's own question bubble stays plain (no Markdown
      surprises). *(From the `todos.md` inbox, 2026-07-08.)*
- [x] **Multi-number citation markers now highlight** *(v4.9.1)* — an agent
      answer that wrote a combined marker like `[14, 29]` used to be inert
      (clicking it highlighted nothing): the whole `[n]` pipeline matched single
      numbers only, so a combined marker never became a chip. Fixed **both**
      ways the ticket floated — the marker regex is now
      `\[(\d+(?:[\s,]+\d+)*)\]` (comma- and/or space-separated) in all three
      places that must agree (`remarkCite` render, `useConversation.resolveRefs`,
      backend `prompts.refs_from_text`), splitting a combined marker into **one
      clickable chip per index** (each resolving to its own paper); **and** the
      `numbered-papers.md` skill now tells agents to emit separate `[14][29]`
      markers, not combined, so the split rarely even fires. Verified with a new
      RTL test that renders the real `AnswerMarkdown` and clicks each chip.
      *(From the `todos.md` inbox, 2026-07-10.)*
- [x] **Lecture buttons: cached toggles, tidied grid, parallel loading**
      *(v4.9.0)* — the lecture-mode buttons were reworked end-to-end (shipping
      the "tidy the buttons" and "cache each lecture" asks together):
  - **Cached show/hide toggles** — each of the four modes caches its beats on
    first play (`store/transcript.ts`: `lectures` = mode → beats, plus
    `activeMode`); re-clicking the shown mode hides it (cache kept), clicking a
    played-but-hidden mode reloads instantly with no re-fetch. Save persists the
    whole per-mode cache (a restore brings every played lecture back, not just
    the visible one; a pre-caching save's flat `beats` folds into `history`).
  - **Everything streams in parallel** — the single "teaching" flag/shared abort
    controller became one controller per in-flight lecture (`Map<mode, ctrl>`)
    plus one for the chat, so a lecture keeps generating in the background when
    you deselect it, ask a question, or start another mode — nothing interrupts
    anything else. `beatAdded` carries its mode so a background stream fills the
    right slot; `onBeat` only drives the graph highlight for the shown mode.
  - **Tidied 2×2 grid** — even equal-height cells (long labels wrap cleanly), a
    **filled periwinkle** selected state, a small dot on a cached-but-hidden
    mode, and **hopping "loading" dots** (cascade animation, honors
    `prefers-reduced-motion`) on a streaming button.
  - **Soft periwinkle palette** — the panel's hard `#ffd166` yellow (buttons,
    active-beat/answer tints, trace chips) swapped for a soft periwinkle
    (`--lecture` / `--lecture-solid` in `teacher.css`), easier on the eyes and
    in the app's blue-accent family. *(Browser-caught + fixed: hover was washing
    out the filled `.active` fill on specificity — scoped hover off `.active`.)*
  - **Contextual Clear**, relocated to a **transcript toolbar** (top-right of
    the content zone, out of the lecture controls): a shown lecture → clear just
    that lecture (`lectureDropped`); no lecture shown → clear the Q&A chat
    (`chatCleared`) and mint a fresh session. The button relabels accordingly.
  - **"The landmark papers since"** — the evolution mode renamed from
    "Summarize the landmark papers since".
  - **Grounding-scope caption** — a quiet note under the grid tells the user a
    lecture covers exactly the papers currently shown on the graph (so filtering
    the graph scopes the lecture). Verified in the browser via Playwright on the
    cached DQN seed. *(Patrick's asks, browser-tested 2026-07-11.)*
- [x] **Drop the per-relation count sliders; filter by citation count instead**
      *(v4.7.0)* — the four per-node-type count sliders are gone; the **relation
      filter chips** (restyled back to the bubbly v2–v3 pills) are now the only
      node-*type* filter. In their place, a **dual-knob citation-count window
      slider** sits beneath the year slider: two thumbs bound a min…max citation
      window on a **log scale** (`model.ts` `citationThreshold`, `log1p`/`expm1`),
      bounded by the graph's *actual* min…max neighbor citation counts — like the
      year slider's real-range bounds — so neither knob idles. It's a pure
      *display* filter over the already citation-budgeted pool (`cite_budget`
      model), not a fetch control; hidden when the neighbors share one citation
      count (nothing to window). **Config cleanup, resolved: keep**
      `graph.cite_limit` / `adaptive_cite_limit`. The OnePager's "(slider max)"
      was a misread — they're the ceiling for the adaptive landmark-budget model
      (`services/graph/budget.py`, `build.py`), independent of the retired
      frontend sliders, so nothing was redundant. *(From the `todos.md` inbox,
      2026-07-10.)*
- [x] **Determinate "Building graph…" progress** *(v3.7.0)* — the build notice
      now shows a real filling bar + live stage label, not just a spinner. As
      predicted, this took a streaming build route: new SSE `GET
      /api/graph/stream` bridges `build_graph`'s five coarse stages (resolve →
      references → citations → similar → assemble) into `progress`/`done`/`error`
      frames via a worker thread + queue (the Sources-ingest pattern), and
      `loadGraph` consumes them into a `buildProgress` store field. A cache hit
      streams no frames, so it stays instant. Covers **both** load paths — a
      fresh build from an empty workspace and a re-seed over an existing graph
      (a restored save rebuilds locally, so it needs no bar). The blocking
      `GET /api/graph` stays for compatibility. *(From the `todos.md` inbox,
      2026-07-08.)*
- [x] **Remove the "Powered by Claude" attribution** *(v5.3.1)* — the v1.11.0
      top-bar credit (starburst SVG + anthropic.com link) removed, with its
      `.cc-credit` CSS and README/comment mentions. *(From the `todos.md`
      inbox, 2026-07-08.)*
- [x] **Tidy the tour's ordering and card titles** *(v9.14.0)* — polish, not a bug: the
      steps teach the right things, they just **arrive in the wrong order**
      and some **card titles want renaming**. Explicitly *not* about length
      (Patrick, 2026-08-16 — "it's not the length of the tour") — no stop
      gets cut to save time. Both lists live in `tour/steps.ts`.

      **The ordering problem is the rail.** `HOME_TOUR` walks ask →
      direct-search → filters → **provider** → **library button** → library
      panel → assistant panel → **rail (saved graphs)** → **settings**, so it
      crosses from the rail to the centre and back: the four rail controls
      are visited in two groups split by a stop in the middle of the screen,
      and within the rail they don't follow the rail's own top-to-bottom
      order (saved graphs sit *above* the data source, but are taught last).
      `GRAPH_TOUR` already follows the eye (controls panel → find → detail
      panel → teacher) and is the smaller job.

      **The titles to re-read** are the ones that name a mechanism rather
      than what the reader gets: *"Release · Fit · Refresh · Clear"* (a list
      of buttons as a heading), *"How many of each"*, *"Open a paper"* (which
      targets the hint line, not a paper), *"Four lectures"* (a count that
      goes stale the moment a mode is added). One rule to hold: the bubble's
      title doubles as the **jump select** (see `tour/README.md`), so titles
      are navigation labels — they have to read well out of context, in a
      list, not just above their own card.

      **Shipped (v9.14.0, 2026-11-30)** — every tour reworked stop by stop
      in the browser with Patrick, well past the original ask:
      - **One shape for every tool tour:** what you're looking at, its
        controls, Return to menu, then Nova. The Knowledge Graph and Citation
        Graph led; the Reader, Criticisms and the cards home followed.
      - **Nova broken into short stops**, shared by every tour
        (`NOVA_PANEL_STOPS`): Chat with Nova, which chat, Delete a chat, the
        conversation, chat filters, Ask, the model picker, the library scope.
      - **A tour leaves the screen as it found it:** whatever a stop opens
        (graph and Knowledge Graph controls, the detail panel, Nova, the
        Contents rail, the sidebar) closes once the walk moves past it, but
        only if the tour was what opened it.
      - **Scrolling stops ride the page:** a stop deep in the paper glides
        there, and the spotlight appears as the target arrives, stuck to it;
        the next stop glides back. Fixed on the way: a stop arriving
        mid-glide recorded the half-scrolled position, so the return
        stopped short of the top.
      - **No flashing stops:** the bubble stays hidden until its target is
        found, and `presentIf` gates view-specific stops (Interconnected links
        only in Force).
      - **The home tour** opens with the conversation and the rail as short
        stops, the rail ones boxing just their piece (with the hover-only ⋮
        and ＋ shown while explained), then the bar, filters, data source,
        Library, Settings, light/dark and Help.

### Infrastructure, quality & tooling

- [x] **Dead `restoreSession` thunk removed** *(v9.22.2; Patrick,
      2026-12-04)* — the pre-v7.22.0 way to reopen a save (fetch it, rebuild
      or reuse its graph, migrate old shapes, mint a conversation key) had
      had no caller since v7.22.0 moved reopening to `shell/useExplorations`
      and `store/threadPersistence`, yet kept its reducer cases in three
      slices and its own tests. Noticed while fixing v9.22.1, since it still
      set `workspace.loading`. Gone: the thunk, its `workspace`/`highlight`/
      `transcript` cases, and the four tests of its rebuild logic. Kept: the
      six legacy-save tests (old `refs` maps, v6/v7 lecture folding), which
      check helpers the live path still uses; they now drive
      `migrateExploration` and live in `test/store/threads.test.ts`.

- [x] **Flaky Reader tests fixed at the cause** *(v9.16.1)* — two tests in
      `frontend/test/reader/Reader.test.tsx` failed now and then on CI's
      `ubuntu-latest` runner only: "goes to the reference from the card,
      which closes" (v9.14.0 merge) and "carries the labels a text selection
      or box reaches into the question" (a41f257). Neither was slow. Both
      caught a real gap in the Reader: the text is on screen a moment before
      its effects run, and a click or selection in that moment was undone or
      ignored. The selection hook now calls its latest handler through a ref,
      and the Reader's four "reset on a view change" effects are layout
      effects. Reproduced first by running each test 600 times with every
      core busy (about 1 failure in 150), then 0 in 1,800 after the fix. The
      story is in [bugs.md](bugs.md).

- [x] **`filelock` upgraded past a HIGH CVE** *(v8.38.1)* — CVE-2026-112940
      (arbitrary file overwrite) in `filelock` 3.29.4, which comes in through
      `huggingface-hub` (and `virtualenv` for nox), fixed in 4.2.1. `uv lock
      --upgrade-package filelock` resolved it to 4.2.4, with `virtualenv`,
      `python-discovery` and `packaging` following. CI's Trivy scan had been
      failing on it since v8.36.1, while releases kept publishing
      (`docs/bugs.md`).

- [x] **`pydantic-ai-slim` raised to 2.28.0 for a HIGH CVE** *(v8.12.1,
      2026-10-08)* — Trivy flagged `pydantic-ai-slim` 2.5.0 for
      CVE-2026-107295. The advisory concerns the library's web chat UI
      (`Agent.to_web()` / `clai web`), which Curious Astronaut never calls,
      but the gate fails on it and the floor belongs above the fix. Locked to
      the **lowest fixed release**, 2.28.0, not the newest (2.54): the newest
      would also have moved `anthropic` across a major version (0.x → 1.x),
      too much for a patch. The lock otherwise moved only `pydantic-graph`
      (2.28.0, released in step) and `genai-prices` (0.1.9). The later move
      to 2.53 (v8.14.1, for CVE-2026-107286) surfaced an event-loop bug; see
      [bugs.md](bugs.md).

- [x] **Install `curious-astronaut` through the work Artifactory**
      *(no release — verified 2026-10-21)* — the publish itself was **done**:
      8.3.0 went to PyPI on 2026-09-27 by trusted publishing from a `v*` tag
      (packaging v8.1.0, automation v8.2.0, the environment fix v8.3.0 — all
      below in this section; the runbook is [releasing.md](releasing.md)).
      **What was left was the check that actually closed this ticket:** `pip
      install curious-astronaut` into a clean venv **through the work-side
      Artifactory remote**. Everything before that was a rehearsal — the whole point is
      the Xray ingress, and nothing outside that network can prove it works.

      **The Xray blocker is CLEARED (2026-09-23, Patrick):** the policy does
      **not** flag *declared* optional dependencies, only what actually
      resolves. Since v7.15.0 moved `pymupdf` into the `pdf` extra, the default
      dependency graph carries no AGPL, so the PyMuPDF →
      `pypdfium2`/`pdfminer.six` swap is **not** required. Settled; don't
      re-open it.

      **The real driver, established 2026-08-09.** Not distribution to the
      public — Patrick needs the code inside his employer's network, and their
      only ingress is an **Artifactory remote that proxies PyPI** (it also
      fronts npm and other public mirrors) with a **JFrog Xray** scan on the
      way in. A public GitHub repo does *not* help if GitHub isn't an approved
      source. Artifactory serves **both sdists and wheels**, so the sdist can
      carry whatever source the work side needs — as of v8.1.0 it carries
      `frontend/src` *and* the built `frontend/dist`. The work copy is a
      **one-way import — no syncing code back** to the GitHub repo (Patrick,
      2026-08-09). **Consequences of that framing:**
      - PyPI gives no *fork* — no git history, no PRs. It seeds a work-side
        repo once; it is not a synced remote. Accepted.
      - **Answered by v8.1.0: the work side gets the frontend TypeScript
        source.** The sdist ships `frontend/src` and `frontend/public`
        alongside the built bundle, so work can either serve the prebuilt SPA
        or rebuild it through their npm mirror.
      - The **Windows CUDA torch routing does not survive publication**:
        `[[tool.uv.index]]` is uv-only resolution config, absent from wheel
        metadata, so `pip install` on Windows silently gets PyPI's CPU-only
        torch — exactly the bug that index block exists to fix. Needs at least
        a documented warning; matters less if the work side is Linux.
      Ties into the licensing work (2026-07-20) — a public, timestamped release
      is also the prior-art defense discussed there, though note
      `docs/licensing.md:61` credits *"this repo, and PyPI"*, so the repo being
      public already serves that goal on its own. **The MIT → Apache-2.0
      relicense trigger does *not* fire on a one-way import** (no outside
      copyright enters the repo); Patrick nonetheless chose to relicense first,
      2026-08-09, as a deliberate preference rather than a prerequisite.
      *(Raised 2026-07-20; re-scoped 2026-08-09 around the work-Artifactory
      driver; narrowed to the publish step 2026-09-27 when the packaging
      shipped; narrowed again to the Artifactory install 2026-10-02, once
      8.3.0 was live.)*

      **Closed 2026-10-21 (Patrick): the package is onboarded at work, with
      no Xray issues** — it came in through the Artifactory PyPI remote as
      published, consistent with the 2026-09-23 read that the policy flags
      only what resolves. Nothing in the repo changed to close it.

- [x] **`urllib3` 2.7.0 → 2.8.0** *(v8.4.0)* — two HIGH CVEs
      (CVE-2026-97687, HTTPS-proxy TLS override; CVE-2026-97689, unbounded
      chunk-parser allocation) published against the transitive `urllib3`
      and failed the `security` session mid-feature. `uv lock
      --upgrade-package urllib3`, nothing else moved. The gate did exactly
      what v8.2.0 made it able to do.

- [x] **`astronaut --version`, and the environment rules that block a tag**
      *(v8.3.0)* — two small things caught in the act of publishing, before
      anything reached PyPI.

      **`--version` did not exist.** The CLI answered `--help` but printed usage
      for `--version`, which is the first thing anyone tries when filing a bug
      against a published package. Added as
      `@click.version_option(package_name="curious-astronaut", …)`, which reads
      **installed package metadata** rather than a second copy of the number in
      the source — so `pyproject.toml` stays the only place a release bumps, and
      a checkout reports the same string as a wheel. Verified by bumping: the
      flag went from 8.2.0 to 8.3.0 with no source change. Two tests guard the
      wiring (that it matches `importlib.metadata`, and that `--help`
      advertises it) rather than the number, so a bump never edits a test. The
      rebrand's last two stragglers went with it: `cli.py`'s docstring still
      described "the `atlas` console script" and suggested `uv run atlas --help`.

      **A `v*` tag cannot deploy to an environment whose rules name a branch.**
      The v8.2.0 release failed with *"Tag "v8.2.0" is not allowed to deploy to
      testpypi due to environment protection rules"* — a tag is not a branch
      ref, so a rule listing `main` never matches it, and `pypi needs testpypi`
      took the whole release down. Both environments now carry an explicit
      **tag rule `v*`**: `testpypi` has that *plus* branch `main`, because it
      runs on both the manual dispatch and the tag; `pypi` has the tag rule
      alone, deliberately, so nothing but a tag can reach PyPI. See
      [bugs.md](bugs.md) — the same misconfiguration bit twice, first pointing
      at a `test` branch and then at `main`, which is what makes it worth
      recording.

      **v8.2.0 therefore never reached PyPI**: its release run died at the
      TestPyPI gate, so 8.3.0 is the first version published. 8.2.0 exists on
      TestPyPI (from the manual rehearsal) and as a git tag. It was not reused
      for this fix on purpose — TestPyPI already held 8.2.0, and
      `skip-existing: true` would have quietly kept the old files, breaking the
      one property the rehearsal exists to provide: that what was tested is
      byte-for-byte what ships. *(Shipped 2026-09-27.)*

- [x] **Make the security gate able to fail; clear a CRITICAL CVE** *(v8.2.0)* —
      found while reading the *first* CI logs anyone had actually been able to
      read (`gh` was pinned in the same release). `noxfile.py` ran
      `trivy fs --scanners vuln,secret .` with **no `--exit-code`**, and Trivy
      exits 0 by default whether or not it finds anything — so the session's
      "success" only ever meant *trivy finished*. A CRITICAL `anyio` CVE
      (CVE-2026-63374, fixed in 4.14.2) printed inside three consecutive green
      gates and shipped in v8.1.0 anyway.

      Now two runs with opposite policies, because the scanners need them.
      **Vulnerabilities fail the gate** at `HIGH,CRITICAL`; MEDIUM and LOW still
      print without blocking, keeping the bar at severities worth interrupting
      work for. **Secrets only report**, skipping `config.json` and `.env` —
      both gitignored, both *meant* to hold live keys, so failing on them would
      leave the gate permanently red on any machine that has run the app, while
      a key in a **tracked** file is still caught. That asymmetry is also what
      hid the bug: the scan always ended with a secret hit on the local config,
      so a passing run always looked alarming, which trained everyone reading it
      to skim. `anyio` went to **4.15.1** in the same change, clearing both its
      CVEs (a HIGH, CVE-2026-63349, came along with the CRITICAL).

      The exit code was verified by making it fail on purpose — re-running with
      the bar at MEDIUM, where a `setuptools` finding sits, and confirming a
      return of 1 — rather than trusting the flag. Remaining findings are a
      MEDIUM (`setuptools`, an sdist `MANIFEST.in` bypass, not our build path
      since we use hatchling) and a LOW (`torch`). Full story and the two
      habits it argues for in [bugs.md](bugs.md). *(Shipped 2026-09-27.)*

- [x] **Release automation: `release.yml` builds and publishes to PyPI**
      *(v8.2.0)* — the second of the release ticket's three stages (CI shipped
      in v6.10.0; deploy is still open). Pushing a `v*` tag now runs
      version-check → build → TestPyPI → PyPI, and the manual trigger publishes
      to TestPyPI on demand so the pipeline can be exercised without cutting a
      tag. Four decisions are load-bearing.

      **Trusted publishing, not an API token.** PyPI removed password uploads in
      2024, leaving API tokens or OIDC. The workflow uses OIDC: `id-token: write`
      lets the runner mint a short-lived token that PyPI verifies against a
      publisher config naming the repo, **the workflow filename, and the job's
      environment**. Nothing secret is stored, so there is nothing to leak or
      rotate — and no credential ever has to exist on a developer machine, which
      is what made this the right shape rather than a convenience. The cost is a
      coupling that is invisible from the repo: **renaming `release.yml` or
      either environment breaks publishing** until PyPI is updated to match.

      **TestPyPI is not skippable.** A PyPI version can never be replaced, only
      yanked, so `pypi` `needs: testpypi` and the dispatch input offers only
      `testpypi` or `both` — there is deliberately no path to PyPI that skips the
      dry run in the same run. `skip-existing: true` on the TestPyPI upload keeps
      a re-run from failing on a version it already has. The real upload also
      sits behind a GitHub **environment**, which is where a required reviewer
      turns the irreversible step into a deliberate click — and whose deployment
      rule permits only `v*` tags, so **a tag is the one and only route to
      PyPI**. The manual trigger therefore takes no inputs: an option to publish
      for real would be a button the environment always rejects. Because
      `testpypi` and `pypi` both consume the *same* artifact from one `build`
      job, the rehearsal is byte-for-byte what gets published — a property that
      an earlier plan to run TestPyPI from a separate branch would have quietly
      destroyed, since a run has exactly one ref and the two uploads would then
      have been different builds.

      **`npm run build` before `uv build`, asserted rather than assumed.**
      `hatch_build.py` bundles the frontend only when it exists, and *must*
      tolerate its absence (hatchling hard-fails on a missing force-include
      source, which would break `uv sync` on a fresh clone). The price of that
      tolerance is that the wrong order produces a **valid** wheel that serves
      the "Frontend not built yet" hint. So a `Verify artifacts` step opens both
      archives and asserts the bundle landed, `config.example.json` is present,
      and the sdist still carries `frontend/src`.

      **The secret audit is now machine-checked.** The same step fails the build
      if either artifact contains `config.json`, `.env`, `.pypirc`, anything
      under `data/`, or a `.db`/`.log` file. This existed only as a habit before:
      `config.json` is gitignored and holds **live API keys** (Trivy flags it
      every run), the sdist's allowlist `include` is the only thing keeping it
      out, and an upload cannot be taken back. Both failure modes were tested by
      constructing bad wheels — one stripped of `_frontend/`, one with a
      `config.json` injected — and confirming the guard rejects each.

      **`gh` is now pinned in `.tool-versions`** as part of this, so the
      bootstrap installs it and a session can actually read its own CI results
      (`gh run view`). Until now nobody could: the v8.0.0 CI run was never
      checked because `gh` wasn't on PATH. Authentication stays out of band —
      `gh auth login` puts the token in gh's own credential store, so no
      credential is ever pasted into a transcript.

      Also corrected here: the v8.1.0 note claiming the legacy
      `license = { file = … }` form was kept for metadata compatibility. It
      isn't — hatchling emits `Metadata-Version: 2.5` either way. See that
      entry, now amended. **The first attempt at this workflow also failed in
      CI**, on `uv build` refusing a `UV_CACHE_DIR` inside the build source
      directory — the pattern was copied from `ci.yml`, which only runs
      `uv sync`/`uv run` and so never trips it. Noted in the header and in
      CLAUDE.md so the "inconsistency" doesn't get tidied back up.
      *(Shipped 2026-09-27.)*

- [x] **Package for PyPI: bundled frontend, installed-layout paths, metadata**
      *(v8.1.0)* — the packaging half of the "Publish to PyPI" ticket, split off
      once the rebrand settled the name. Three things stood between an editable
      checkout and an installable wheel, and all three only break *after*
      installation, which is why nothing in the suite had caught them.

      **(1) The built frontend now ships inside the wheel.** `frontend/dist`
      lands as `curious_astronaut/_frontend/` (64 files), and `app.py` prefers
      that copy while still falling back to the checkout's `frontend/dist`, so
      `npm run build` keeps taking effect in development without a reinstall.
      It goes in through a **custom build hook** (`hatch_build.py`), not a plain
      `force-include`, for a specific reason: hatchling *fails the build* when a
      force-include source is missing, and `frontend/dist` is gitignored — so on
      a fresh clone `uv sync`, which runs the build backend **before**
      `bin/setup` gets to `npm run build`, would die. The hook looks first and
      skips quietly. The consequence to remember when release automation lands:
      **a wheel built without `npm run build` first serves the "Frontend not
      built yet" hint instead of the app.**

      **(2) Path resolution became two-mode.** The old anchor was
      `Path(__file__).parents[2]`, which is the repo root from
      `src/curious_astronaut/` and pure nonsense from
      `site-packages/curious_astronaut/` — it walked off the end of the layout
      and pointed at `lib/python3.14/`. `config.py` now detects a source
      checkout by requiring **both** a `pyproject.toml` and a `src/` dir two
      levels up (`CHECKOUT_ROOT`); `PROJECT_ROOT` is that root in a checkout and
      a `platformdirs` per-user data dir otherwise. The distinction that matters
      is **writable state (`PROJECT_ROOT`) versus shipped assets
      (`PACKAGE_DIR`)** — `config.json`, `data/` and the logs are state and must
      never accumulate in site-packages, while `config.example.json` is an asset
      and is force-included into the package. An editable install still reads as
      a checkout, so development is byte-identical: `PROJECT_ROOT`,
      `CONFIG_PATH`, `data_dir` and `FRONTEND_DIST` all resolve exactly where
      they did before.

      **(3) PyPI metadata.** Keywords, 15 classifiers, and the four
      `[project.urls]` entries. `license = { file = "LICENSE" }` was left in the
      legacy form rather than modernised to PEP 639's `license = "MIT"`.
      **The original reason for that was wrong and is corrected here:** the
      thinking was that PEP 639 emits metadata 2.4 and an Artifactory/Xray
      scanner of unknown vintage might balk. The built wheel reports
      `Metadata-Version: 2.5` either way — hatchling's current version emits
      2.5 regardless of which license form is used — so the legacy form buys no
      compatibility at all. The only real difference is that the full licence
      text is embedded in the metadata instead of an SPDX
      `License-Expression: MIT`. Keeping it is therefore a *neutral* choice, not
      a defensive one, and not worth a version bump to change; the
      `License :: OSI Approved :: MIT License` classifier carries the same
      information regardless. Lesson worth more than the detail: **a
      compatibility argument about generated metadata should be checked against
      the generated metadata**, which takes one `unzip -p` and was not done.

      **Verified by installing it, not by reading it.** The ticket's predicted
      failure was reproduced first — a wheel in a clean venv died with
      `FileNotFoundError: .../lib/python3.14/config.example.json` — then the fix
      was checked the same way, including the non-editable `pip install .` the
      ticket named: `/api/health`, `/` (the real SPA) and `/favicon.svg` all
      200, with `config.json` created under
      `~/Library/Application Support/curious-astronaut`. One more trap surfaced
      there: **`uv build` builds the wheel from the sdist**, so a wheel built
      through it inherited the sdist's exclusions and shipped no frontend at
      all. Fixed with `artifacts = ["frontend/dist/**"]` plus `frontend/dist` in
      the sdist include list — shipping build output in an sdist is unusual, but
      the alternative is requiring npm at install time, and it also makes
      `pip install <sdist>` work, which is what the Artifactory path actually
      serves. Guarded by **13 new tests** in `test/test_packaging.py` (the build
      hook's present/absent behavior, the both-markers checkout rule, and the
      pyproject wiring the wheel silently depends on). *(Shipped 2026-09-27.)*

- [x] **Rebrand: Atlas → Curious Astronaut** *(v8.0.0)* — the PyPI
      distribution-name question turned into a rebrand. Three things forced it.
      (1) **`atlas` was unavailable and uncrowdable** — the PyPI name is held by
      an active project (danijar's "Interactive environments for AI agents",
      last release 2024-12-07), so PEP 541 was off the table and every candidate
      needed a qualifier. (2) **Every qualifier re-narrowed the product**:
      `papers-atlas`, `citation-atlas`, `atlas-graph` all name the *artifact*
      the app renders. (3) **The map metaphor was a ceiling.** Atlas capped the
      product at things that are map-shaped, when the app already runs without a
      graph at all — `services/sources` lets the teacher answer from an uploaded
      textbook, and every exploration has a permanent General discussion. A name
      should name the relationship, not the object on screen; an astronaut is
      the explorer, not the map. "arXiv Atlas" was already vestigial: `README.md`
      said only "Atlas" and mentioned arXiv twice, both incidental.

      Shipped as a 248-file sweep (199 renames): `src/atlas/` →
      `src/curious_astronaut/`, `test/atlas/` → `test/curious_astronaut/`,
      dist name `curious-astronaut`, **CLI `atlas` → `astronaut`**
      (`astronaut serve`), `data/atlas.log` → `data/curious-astronaut.log`,
      `ATLAS_SKIP_TORCH` → `CA_SKIP_TORCH` (CI + both setup scripts), User-Agent
      strings, every package README, and the brand prose throughout. Frontend:
      `Atlas.tsx` → **`App.tsx`** and `atlas.css` → `app.css` — `Shell.tsx` was
      tried first and rejected because `frontend/src/shell/` and
      `frontend/src/shell/shell.css` already exist and macOS's case-insensitive
      filesystem would have made `./Shell` ambiguous; `App` is brand-neutral, so
      a future rebrand never touches it again. `AtlasConfig` → `AppConfig`,
      `.atlas*` CSS classes → `.shell-*`, localStorage keys `atlas.*` → `ca.*`
      (a one-time reset of rail-open, detail-panel width and build shape), and
      `favicon.svg` became the new helmet mark — ivory shell, deep glass,
      gold `^_^`, citation graph ghosted into the visor.

      **Major, not minor:** the CLI name, package name, log path and stored
      prefs all break for an existing install. Two latent bugs surfaced and were
      fixed en route — the User-Agent URLs still pointed at
      `github.com/patrickjames0132/arxiv-digest`, stale since the 2026-07-17
      rename (see [bugs.md](bugs.md)), and CLAUDE.md's "quick backend check"
      imported `app` from `app.py`, which has only ever exported `create_app`.
      Branding assets: <https://claude.ai/artifact/KxjPaM4yNcBNKLEK2fut8p>.
      *(Settled 2026-09-23, shipped 2026-09-25.)*

- [x] **Rename `digest.db` → `cache.db`** *(v7.22.1)* — the ephemeral graph-snapshot store
      is still named `digest.db`, a leftover from the retired daily-digest era;
      it's really the 1-day graph/artifact **cache** now. Rename the file (and
      the `storage.data_dir`-relative path + any `config`/docstring references,
      e.g. `storage/sessions.py`'s note contrasting it with `sessions.db`) so the
      name matches what it holds. A cosmetic rename — old `digest.db` files can be
      left to age out or deleted, since it's a regenerable cache. *(From the
      `todos.md` inbox, 2026-07-11.)* Shipped: `StorageConfig.digest_db` →
      `cache_db`, the file is `cache.db`; every docstring/README/CLAUDE.md
      mention followed. Old `digest.db` files can just be deleted.
- [x] **Rename the `data/oa_pdfs/` PDF cache — "oa" reads as OpenAlex, means
      open-access** *(v7.22.1)* — `services/pdf/fetch.py` caches downloaded PDFs under
      `data_dir/oa_pdfs` (hash-named, LRU-pruned beyond `config.pdf.cache_files`).
      The `oa_` prefix is meant as *open-access* but reads as *OpenAlex*, which
      misleads — the cache is provider-agnostic (any paper's open-access PDF,
      mined for figures/full text). Rename to something unambiguous (`pdfs/`,
      `pdf_cache/`), updating `fetch.py` and the `services/pdf/README.md`
      references; old `oa_pdfs/` dirs can age out (it's a regenerable cache).
      *(From the `todos.md` inbox, 2026-07-20.)* Shipped: now
      `data_dir/pdf_cache/`, with the reason kept in `services/pdf/README.md` so
      the name doesn't drift back.
- [x] **Move `check_identifiers.py` out of `bin/` to the project root** *(v7.22.1)* — the
      no-single-letter-identifiers AST hook lives in `bin/check_identifiers.py`,
      but it's repo-level tooling like `noxfile.py`, which sits at the root; move
      it alongside. Updates the `.pre-commit-config.yaml` `entry`
      (`uv run --no-sync python bin/check_identifiers.py`) and the two CLAUDE.md
      references. *(From the `todos.md` inbox, 2026-07-20.)* Shipped: moved to
      the root beside `noxfile.py`; the pre-commit `entry`, the script's usage
      docstring, CLAUDE.md and `frontend/src/README.md` all point at the new
      path.
- [x] **PyMuPDF is an optional extra — the one AGPL dependency is out of the
      default install** *(v7.15.0)* — a license audit of the installed tree
      (2026-08-09) came back clean everywhere except one: `pymupdf` is **"Dual
      Licensed - GNU AFFERO GPL 3.0 or Artifex commercial"**. Everything else
      was BSD-3 (torch, scikit-learn, flask), Apache-2.0
      (sentence-transformers), or MIT (anthropic, duckdb, sqlite-vec).
      Enterprise scanners commonly ban AGPL outright, and Curious Astronaut is a Flask
      **network service** — precisely the scenario AGPL §13 targets.

      It shipped as one of the three extras in the packaging split (see
      **"The heavy capabilities became optional extras"** under *Reach &
      access* for the size story and the enforced no-module-scope-import
      invariant). `pip install <dist>` now has no AGPL anywhere in its
      dependency graph; `pip install <dist>[pdf]` keeps today's behavior, and
      an install without it degrades by name through `optional.require`
      rather than crashing on `No module named 'fitz'`. **One published
      package, no divergent branch** whose pymupdf-removal could drift back
      into `main` — which was Patrick's stated worry, 2026-08-09.

      It was contained enough to be tractable: pymupdf is imported in exactly
      three modules — `services/pdf/{floats,mine,text}.py` — with references
      in `config.py` and `services/sources/extract.py`.

      **What this does *not* settle** is whether it clears the work-side Xray
      gate: some policy engines flag *declared* optional dependencies, not
      just resolved ones. That question rides with the still-open "Publish to
      PyPI" ticket, along with the fallback if the answer is bad (swapping to
      `pypdfium2` or `pdfminer.six`, a much bigger job since `mine.py` and
      `floats.py` lean on PyMuPDF's layout and image extraction). Shipping the
      extra was worth doing on its own merits regardless: it lightens the
      default install and removes a copyleft dependency from a network
      service. *(Filed 2026-08-09 out of the PyPI packaging discussion;
      shipped 2026-08-28.)*

- [x] **`refs` → `graph_refs`: naming the citation maps apart** *(v6.12.0)* —
      three different `[n]`-marker maps had grown up beside each other, and the
      oldest and most load-bearing was the one with the least specific name:
      `refs` (marker → graph node id) sat next to `sourceRefs` (→ a library
      passage) and `paperRefs` (→ a paper with no graph to point at). v6.11.0
      made the collision matter — it put two kinds of citation chip in one
      transcript — so Patrick called the rename immediately after.

      Renamed on both sides of the wire, keeping each side's convention:
      `Beat.refs` → `Beat.graph_refs` (snake_case, backend-resolved, because a
      lecture's numbered list is the mode-filtered `_story_nodes` the frontend
      never sees), `prompts.refs_from_text` → `graph_refs_from_text`, and
      frontend-side `msg.refs` → `msg.graphRefs` with `refsSet` /
      `resolveRefs` following. Deliberately **not** renamed: `SourceRefs.refs`
      and `PaperRefs.refs`, which are those events' own envelope field rather
      than the graph-ref concept — renaming them would have muddied the
      distinction the ticket existed to draw.

      **The part that needed care was the save format.** `refs` is persisted
      in saved sessions, on chat turns *and* on cached lecture beats, so a
      straight rename would have silently dropped the maps on every existing
      save — and silently is the operative word: the session restores looking
      perfectly fine, with every citation quietly reduced to inert text. A
      restore-time migration reads whichever key a save carries. That path had
      no coverage at all, so it got the frontend suite's first thunk-mocking
      test (legacy save migrates; current save passes through untouched).
      *(Requested 2026-08-13; shipped 2026-08-13.)*

- [x] **CI — run the quality gate on GitHub, and check tag/version at release
      time** *(v6.10.0)* — the first of the three stages in the "build / deploy /
      release strategy" ticket; the rest (repeatable build, publish, deploy)
      stays open. There was **no `.github/workflows/` at all**, so the gate
      depended entirely on remembering to run it — and it was skippable without
      leaving a trace, since a missing `trivy` makes nox's `security` session
      skip *silently* and still report success.
      **`ci.yml`** runs `bin/setup.sh` then `uv run nox` on `ubuntu-latest` and
      `windows-latest`, plus `npm run build`. Design decisions worth keeping:
      **(1)** the toolchain comes from **`jdx/mise-action`** reading
      `.tool-versions`, so CI installs the same pinned python/uv/node/trivy the
      dev machines do — one source of truth, and Trivy genuinely on PATH means
      the security scan *runs* instead of skipping, which was the original
      motivation. **(2)** It **reuses `bin/setup.sh`** rather than restating the
      bootstrap, so CI can't drift from local. **(3)** `npm run build` is a
      separate step because **no nox session typechecks the frontend** — `tsc -b`
      was a manual step in the working agreement, and CI closes that gap.
      **(4)** Windows runners use Git Bash, so one `.sh` serves both and
      `setup.bat` stays a local convenience.
      **The torch finding, which shaped the whole thing.** Nothing in the gate
      needs torch: `sentence_transformers` is imported lazily inside
      `services/sources/embeddings.py`'s `_load_model`, and `stub_embeddings`
      monkeypatches the three entry points. Verified by building a genuinely
      torch-free env — **605 tests passed, mypy clean over 93 source files**.
      *(That verification was true but not the whole story, as the first CI run
      then proved: some of those passes were the suite silently **abstaining**,
      because `_load_model` swallows a failed import and degrades to lexical
      search. See the bugs.md entry below.)* That matters because the lockfile
      carries ~15
      `nvidia-*` CUDA packages gated `sys_platform == 'linux'`, so a naive
      `uv sync` on `ubuntu-latest` downloads the full CUDA stack every cold
      cache (the env drops 951M → 484M on macOS, far more on Linux). Shipped as
      **`CA_SKIP_TORCH=1`**, an opt-in guard added to `bin/setup.{sh,bat}` so
      CI and a local bootstrap remain **one script**. It also makes
      `windows-latest` cheap, since the `[[tool.uv.index]]` CUDA routing never
      engages. **Deliberate side effect: CI now fails if anything imports torch
      at module scope**, which is what keeps the lazy import honest — the fix
      for such a failure is the eager import, never installing torch in CI.
      **`release.yml`** fires on `v*` tags and asserts the tag matches
      `pyproject.toml`'s version. The release ritual is four manual steps and
      nothing had ever checked that the bump and the tag agree — a `v6.9.0` tag
      on a tree still saying `6.8.0` was silent. It deliberately builds and
      publishes nothing; the distribution shape is blocked on the PyMuPDF/AGPL
      question, and the file is where that work will land.
      **Release model — no release branches.** Considered and rejected
      `release/<version>`: that's a **git-flow** artifact solving two problems
      this repo doesn't have (freezing an RC while `develop` takes features, and
      maintaining parallel lines). Solo, single-version, no RC period → pure
      overhead. Also rejected **release-please/semantic-release**: they expect
      Conventional Commits and a generated `CHANGELOG.md`, and would fight the
      hand-written narrative in this very file. Settled on the standard
      **tag-triggered release from `main`**, which is what CLAUDE.md already
      described by hand. Revisit release branches only if a `release/6.x`
      backport line ever becomes real.
      **Verified before merge** by temporarily adding `feature/ci-workflow` to
      the push trigger and watching a real run (a workflow can only be exercised
      from a branch it triggers on, and push/dispatch both need the default
      branch) — the temporary trigger was stripped before the merge. **It paid
      for itself on run #1**, which was green on Linux and crashed the
      interpreter on Windows, surfacing two defects that had been invisible
      locally: `uv run` re-syncing away the torch exclusion (fixed with
      `--no-sync`), and a genuine test-isolation leak where the suite loaded a
      real BERT model whenever torch happened to be importable. Both are
      written up in [bugs.md](bugs.md) — the second is the more valuable find,
      and it argues on its own for keeping the Windows runner.
      **Also corrected here:** `CLAUDE.md` had claimed the repo was **private**
      since before the pivot; the GitHub API says public (MIT, created
      2026-06-28). Two things follow that had been mis-reasoned all session —
      Actions minutes are **free and unlimited** on public repos' standard
      runners, and the "public, timestamped release" prior-art defense in
      `docs/licensing.md` is **already satisfied by the repo itself**, not
      pending a PyPI release.

- [x] **Sweep single-letter identifiers out of the frontend, then machine-enforce
      it** *(v6.9.0)* — the no-single-letter-identifiers convention covers *both*
      halves of the codebase, but only the backend was enforced:
      `bin/check_identifiers.py` reads `.py` and `.ipynb`, so the frontend had
      drifted unnoticed since the one-time v2.4.2 sweep. **72 raw violations
      across 15 files** as of 2026-08-06, worst in
      `test/graph/clusterForce.test.ts` (13), `src/notation/latexToUnicode.ts`
      (9), and `src/api/agents.ts` (9 — the SSE handler params `h`/`t`/`d`/`f`,
      spotted while adding `onSourceRefs` there for structured citations).
      **The enforcement half was cheap, as scouted: oxlint *does* implement
      `id-length`** (as `eslint(id-length)`) — CLAUDE.md's "no min-name-length
      rule" note is about **ruff**, not oxlint, so the frontend never needed the
      custom-hook treatment the backend got.
      **Where the shipped design diverged from the ticket.** The plan was an
      `exceptions: ["a", "x", "y"]` list, since a real share of the 72 are
      exemptions CLAUDE.md already grants (react-force-graph's `node.x`/`.y`,
      the `_s`/`_t` endpoint fields, `AnswerMarkdown.tsx`'s `a:` react-markdown
      override for the `<a>` *tag*, `latexToUnicode`'s map keyed by the LaTeX
      character itself). But a global exceptions list whitelists those letters
      as **variable** names too, which is exactly what the rule exists to stop.
      Shipped instead: **`properties: "never"`** — property access and
      object-literal keys are out of scope, mirroring the backend hook's own
      "attribute reads are out of scope" rule — with `exceptions` holding only
      `_`, the pure-discard idiom. That cut 72 raw hits to **20 genuine ones**
      without whitelisting a single letter as a name. Trade-off, documented in
      `frontend/src/README.md`: a destructured `const { a } = obj` slips
      through; tightening it would flag ~50 legitimate external names.
      **The sweep.** `handlers` not `h` and `trace`/`discovery`/`figure` not
      `t`/`d`/`f` (`api/agents.ts`, JSDoc realigned); `query` not `q`
      (`api/search.ts`, `header/AtlasHeader.tsx`); `event` not `e`;
      `size: { width, height }` not `{ w, h }` (`useTimeline` + its two callers
      and test); `simX`/`simY` in the marquee test helpers. `GraphCanvas`'s two
      inline `VNode & { x: number; y: number }` narrowings became one named
      **`PositionedVNode`** = `Required<Pick<VNode, 'x' | 'y'>>` in `model.ts` —
      better than a disable comment, since the single letters appear only as
      string-literal type keys. The two external field names still *declared* in
      our own types — `VNode`'s `x`/`y`, `LiveSearchResponse.q` (the `?q=` wire
      key the backend echoes; renaming it would mean touching routes + backend
      tests, out of scope for a frontend sweep) — carry a scoped
      `oxlint-disable id-length` plus a comment naming whose field it is,
      because TS property *signatures* are declarations and stay in scope.
      **`test/` is in scope** (Patrick, 2026-08-06) — over half the hits lived
      there and the tests mirror `src/`; the existing `test/**` override block
      relaxes only the jsdoc rules, and `id-length` was deliberately *not*
      added to it. The rule rides the existing `precommit` nox session for
      free. Behavior-neutral: all five nox sessions green (491 backend tests,
      214 frontend tests, strict mypy, Trivy), verified in the browser.
      **Found along the way:** the pre-commit `prettier`/`oxlint` hooks' trigger
      pattern never matched `frontend/test/` — see [bugs.md](bugs.md).
      *(Filed 2026-08-06 out of the structured-source-citations branch; shipped
      2026-08-09.)*
- [x] **Budget vocabulary — name the two rules, define every term once**
      *(v5.10.0)* — the landmark-sizing code had accumulated a vocabulary nobody
      could read: five functions whose names described a *criterion* ("density")
      rather than a *mechanic*, a label written `n*` that most prose quietly
      confused with the rule the app actually serves, and the word **"anchor"**
      meaning three unrelated things (the four worked-example papers; where the
      model's age feature is measured from; force-graph node pinning on the
      frontend). Patrick's diagnosis: *"it's just too confusing to follow without
      precise examples."*
      **The distinction everything turns on**, now carried by the names: both
      rules bucket a seed's citation-ranked citers by publication year and cap
      every bucket at 12; they differ in **one word** — on a full bucket, one
      **STOPS** the walk (`number_of_ranked_citers_before_a_single_year_overflows`,
      the model's training label, and *only* that — no serving path calls it),
      the other **SKIPS** that citer and keeps walking
      (`select_up_to_cap_per_year`, what the live S2 fallback ships). Also
      `density_selection`→`select_landmarks`, `model_budget`→`predicted_budget`,
      `DENSITY_CAP`→`PER_YEAR_CAP`, `is_anchor`→`is_worked_example`, and
      "re-anchoring"→choosing the **age origin**. Config keys deliberately
      untouched (`config.json` is gitignored — renaming them would mean a hand
      migration on every machine).
      **[docs/landmark-vocabulary.md](landmark-vocabulary.md) is new and
      canonical** — every term with a worked example, the three senses of
      "anchor" named apart, and an old→new table so this file's older entries
      stay readable (they keep the pre-v5.10.0 names on purpose: they are
      records of what shipped then). Everything else links there instead of
      restating, per the repo's one-definition rule. Every toy example in it was
      executed against the real functions rather than asserted.
      **Data contracts moved too** (CSV headers; the artifact's `density_cap` key
      → `per_year_cap`) — safe because retraining `cite_budget` from the
      committed corpus reproduced `cv_r2 = 0.6804741428173474` to all sixteen
      digits with identical coefficients, proving a header rewrite is equivalent
      to re-collecting, so no live API traffic was needed. `latest_gap`
      reproduced `tau=0.25`/`max_span=7` likewise and its artifact was left
      untouched.
      **Six bugs surfaced on the way**, the notable one written up in
      [bugs.md](bugs.md): two of the three research notebooks had been
      **un-executable since the src-layout migration** and nobody knew, because
      nothing in the gate runs a notebook; `research/latest_gap/README.md`
      documented the **rejected** quantile design (`q=0.85, max_span=9`) as if it
      were shipped, contradicting its own notebook *and* `bands.py`; and two test
      docstrings claimed the STOP rule was the live fallback's trim — backwards
      since v5.5.0, i.e. the exact confusion this whole change set out to kill,
      sitting in the tests.
- [x] **Phase 2.3 — Legacy teardown** *(v1.4.0)* — retired the digest-era backend
      now that Curious Astronaut stands on its own: deleted `store.py`, `pipeline.py`,
      `summarizer.py`, `embeddings.py`; slimmed `search.py`/`arxiv_client.py` to
      just the seed search; removed 8 legacy `app.py` routes + 8 unused `api.ts`
      functions; trimmed dead `config.py`/`.env.example` settings; `run.py` is now
      `serve`-only. `taxonomy.py` kept **dormant** for near-term features. (See
      "Deliberately dropped" below for the what/why.)
- [x] **Frontend/backend package refactor** *(v1.15.1–v1.15.2)* — the whole
      codebase reorganized into concern packages. Backend: `app.py` → a thin
      factory over `routes/` blueprints; `teacher.py` (1,280 lines) → a
      `teacher/` package (backends, lecture, qa, agentic, tools, sources_chat);
      then (v1.15.2) the remaining flat modules grouped into role packages —
      `integrations/` (S2, arXiv, ar5iv), `services/` (graph, search),
      `storage/` (cache, sessions), `library/` (sources, embeddings) — with
      **Google-style docstrings (Args/Returns/Raises) on all 134 backend
      functions**. Frontend: `api.ts` → an `api/` module; `GraphExplorer.tsx`
      (1,244 lines) → `App.tsx` (a 560-line orchestrator) over concern
      folders — `header/`, `search/`, `graph/`, `detail/`, `teacher/`,
      `library/`, `sessions/` — each owning its components, hooks, and CSS
      (the 1,000-line `curious_astronaut.css` split alongside). Everything
      JSDoc/docstring-documented.
- [x] **`src/` layout for the backend** *(v1.21.2)* — `backend/arxiv_digest/` →
      `src/arxiv_digest/` (the standard `src`-layout), with the project now a real
      **installed package** (hatchling build, uv editable install): `backend/run.py`
      folded into the package as `cli.py` behind an **`arxiv-atlas` console script**
      (`uv run arxiv-astronaut serve` replaces `uv run python backend/run.py serve`;
      same subcommands), and every `sys.path` shim deleted — imports just work in
      tests, nox, and one-liners. mypy/pytest configs retargeted. The move also
      let mypy see `cli.py` for the first time, catching a **real bug**: CLI
      `search-sources` still passed the pre-v1.19 `source_id=` kwarg (a runtime
      TypeError since the multi-select rename) and printed the pre-v1.21
      `distance` field — both fixed. Paves the way for `test/` to mirror
      `src/arxiv_digest/` in the coverage push. *(From the `todos.md` inbox,
      2026-07-03.)*
- [x] **`noxfile` + CI quality backbone** *(2026-07-03)* — **`uv run nox`** runs
      four sessions from `noxfile.py` (all reusing the uv env): **`precommit`**
      (pre-commit hooks + **ruff** lint), **`mypy`** (types), **`tests`**
      (**pytest** over a new `test/`, offline smoke tests), and **`security`** (a
      **Trivy** fs scan that skips cleanly when trivy isn't on PATH, so the gate
      stays green without it). Config lives in `pyproject.toml`; `CLAUDE.md`
      documents the gate. mypy runs on a **lenient baseline** (see next item).
      *(From the `todos.md` inbox, 2026-07-03.)*
- [x] **Burn down the mypy baseline** *(v1.21.1)* — all four silenced error codes
      (`union-attr`, `return-value`, `arg-type`, `call-overload`; 141 hidden
      findings) fixed and `disable_error_code` **deleted**, plus
      `check_untyped_defs = true` turned on (so untyped function bodies are checked
      too — stricter than the original goal). The big one: `teacher/agentic.py`'s
      116 union-attr errors fell to **isinstance narrowing on the SDK's real event
      types** (`RawContentBlockStartEvent` / `RawContentBlockDeltaEvent` /
      `TextDelta` / `ToolUseBlock`) replacing `getattr(…, "type", "")` duck-typing;
      Flask views returning `(body, status)` tuples now use
      `flask.typing.ResponseReturnValue`; `_TOOLS` typed as `list[ToolParam]` via
      `TYPE_CHECKING`; the SSE generators annotated with runtime-enforcing
      `assert isinstance` narrowing on the `(kind, data)` event protocol. Verified
      behavior-neutral by driving `answer_agentic` with a stubbed client emitting
      real SDK event objects (discard, split-sentinel hiding, cited parsing).
- [x] **Expand test coverage (a lot)** *(v1.21.3)* — the suite went from 7 smoke
      tests to **105 offline tests**, in a `test/` tree that **mirrors
      `src/arxiv_digest/`**. Five layers: the **agentic loop** (driven by a
      scripted `FakeClaude` emitting *real* SDK event objects — discard,
      split-sentinel hiding, budgets, wallclock), the **tool runners** (budgets,
      visited-sets, edge directions, scope override), the **S2 client + graph
      service** (node normalization, 429 backoff, batch chunking, cache = zero
      repeat calls), the **routes** (error mapping, SSE framing, sessions CRUD,
      SSRF lock), and the **library** (chunker semantics, real in-memory PDFs via
      pymupdf incl. scanned rejection, scope semantics, delete cascade). Shared
      `conftest.py` fixtures isolate every test onto temp DBs (the real `data/`
      is untouchable) and stub embeddings deterministically (no torch load). The
      route tests **found and fixed a real bug**: all three SSE generators in
      `routes/teacher.py` logged via `current_app` during response iteration
      (outside the request context), so a mid-stream failure raised RuntimeError
      and killed the stream before the `error` event reached the panel — now a
      module logger, with the `token → error` framing locked in by a test.
      *(From the `todos.md` inbox, 2026-07-04.)*
- [x] **File logging + honest search-failure traces** *(v2.1.0)* — `create_app()`
      now logs to a rotating file (`data/curious-astronaut.log`, 5MB × 3 backups) as well as
      the console, so agent runs survive after the terminal scrolls away.
      Diagnosing a real failure (a `search_papers` call for "BERT pre-training
      deep bidirectional transformers...") turned up two gaps: the researcher's
      `search_papers`/`expand_node` tools caught `S2Error` but never logged it
      (unlike `show_figure`/`search_sources`), and the "Tried" trace chip looked
      identical whether a search failed on an S2 error, an empty query, the
      overall step budget, or — the actual cause here — the search-specific
      budget (`BUDGETS["searches"] = 3`) already being spent by earlier calls
      in the same turn. Fixed both: added the missing `log.warning` calls, and
      gave `SearchTrace` a `reason` field (`empty_query` / `steps_exhausted` /
      `budget_exhausted` / `error`) that the chat UI now renders as a specific
      annotation instead of a bare "Tried" (older saved sessions without the
      field still fall back to the old generic wording).
      *(From the `todos.md` inbox, 2026-07-06.)*
      **Next:** sweep other silent-failure spots (other agent tools, route
      error paths) that should log before returning a user-facing message.
- [x] **No single-letter identifiers** *(v2.4.2)* — swept the whole codebase
      (backend `src/curious_astronaut`, `frontend/src`, **and** `test/`) clean of
      single-letter variable / parameter / loop / comprehension / generic-type
      names, renaming each for what it holds: `node` not `n`, `event` not `e`,
      `query` not `q`, `top_k` not `k` (threaded through the public
      `sources.search(...)` kwarg and its callers/tests), `Item` not `T`,
      `(prev) =>` in setState updaters, `catch (error)`. Left the genuinely
      non-single-letter shorthands already in the code (`ctx`, `fg`, `lo`/`hi`,
      `err`, `msg`, `buf`, `frac`) and external property names we don't own
      (react-force-graph's `node.x`/`.y`, the `_s`/`_t` endpoint fields, the
      `"q"` API keys). Made it a **standing convention** in `CLAUDE.md`
      ("Code conventions") so it doesn't drift back. Behavior-neutral: the whole
      quality gate (ruff, strict mypy, 277 tests, tsc + oxlint) stays green.
      *(From the `todos.md` inbox, 2026-07-06.)*
- [x] **CLI → `click`** *(v1.11.0)* — replaced the hand-rolled `argparse` in
      `run.py` with a `click` group (same command names: `serve`, `ingest`,
      `sources`, `search-sources`, `forget`).
- [x] **Session bootstrap scripts + pinned toolchain via mise** *(2026-07-09,
      no version bump — dev tooling, not the app)* — a session that opened on a
      stale env used to fail confusingly (v3.8.0's markdown deps missing from
      `node_modules` broke the frontend build; trivy absent meant nox silently
      skipped the security scan). Now `.tool-versions` pins the toolchain
      (python 3.14.0, uv 0.11.25, nodejs 24.18.0, trivy 0.72.0) and
      **`bin/setup.bat`** (Windows) / **`bin/setup.sh`** (macOS/Linux) — the
      mandated first step of every Claude session, per `CLAUDE.md` — runs
      `mise install` + `reshim`, `uv sync`, and `npm install` + `npm run build`
      for the frontend. **mise** was chosen over asdf deliberately: asdf has no
      Windows support at all (Patrick's primary machine), while mise runs on
      Windows *and* macOS and reads the same asdf-format `.tool-versions`, so
      the pin file stays portable either way.
- [x] **Config reorg: data APIs grouped under `providers`** *(v4.3.0)* — the
      top-level `s2` and `openalex` config groups moved into one
      **`providers`** object (`config.providers.s2.*`,
      `config.providers.openalex.*`), mirroring how `llm.providers` groups
      the LLM vendors — connection settings (keys, URLs, timeouts,
      throttles) now live together per external data API, and adding a
      future source is a field, not a redesign. The LLM vendor model was
      renamed `ProvidersConfig` → `LLMProvidersConfig` so the two
      "providers" concepts can't collide in code. Mechanical rename across
      ~10 consumer modules + tests + docs (`docs/configuration.md` gained a
      `providers` section with an OpenAlex subsection). **Breaking for
      `config.json`** (it's gitignored and single-user, so shipped as a
      minor by agreement): move your `s2`/`openalex` blocks under
      `"providers": { ... }` — values unchanged.
- [x] **Frontend package nesting + full README coverage** *(v4.3.1 — prep
      for the "Frontend quality" backlog)* — `GraphCanvas` and
      `GraphControls` moved into nested sub-packages **`graph/canvas/`**
      and **`graph/controls/`** (Legend joined `controls/` — same
      single-parent DOM-chrome layer), each with its own README;
      `graph/README.md` refactored down to the package overview + the
      cross-cutting RFG identity contract, with the component/hook
      deep-dives relocated into `canvas/`, `controls/`, and `hooks/`
      READMEs. A full-frontend sweep against the hybrid structure rule
      found no other nesting warranted but four folders missing READMEs —
      `graph/hooks/`, `teacher/figures/`, `teacher/transcript/`, `ui/` —
      all written, so `src/README.md`'s "every folder has its own README"
      claim is now true. Zero behavior change (the production bundle hash
      is byte-identical). **New standing convention in `CLAUDE.md`**: every
      new package ships with a README; code changes refactor the affected
      READMEs in the same change. *(Patrick's ask, 2026-07-09.)*
- [x] **Frontend pre-commit (format + lint)** *(2026-07-09, no version
      bump — dev tooling, not the app)* — **prettier** (3.8.4, pinned exact)
      added as the formatter, configured to the existing house style
      (`semi: false`, single quotes, printWidth 100) so the one-time sweep
      stayed small (23 files, +166/−159, render-equivalent JSX whitespace
      reflows only); scoped to `src/**/*.{ts,tsx,css}` + `test/` +
      `vite.config.ts` — deliberately not the hand-formatted READMEs or the
      JSONC tsconfigs.
      Two **local pre-commit hooks** (prettier then oxlint, both running the
      frontend's own npm scripts) join the existing gate, so
      `uv run nox -s precommit` now enforces frontend hygiene the same way
      it does backend hygiene — prettier fixes in place like ruff `--fix`
      (verified with a negative test: a deliberately mangled file failed the
      run and came back formatted). New npm scripts `format` /
      `format:check`. *(From the `todos.md` inbox, 2026-07-07.)*
- [x] **Frontend tests — Vitest + React Testing Library** *(v4.4.0;
      completes the "Frontend quality" backlog section, promoted here)* —
      the frontend now has a real offline test surface: **Vitest 4** (+
      jsdom + RTL), configured in `vite.config.ts`'s `test` block, with the
      suite in **`frontend/test/`** mirroring `src/` the way the backend's
      `test/` mirrors `src/curious_astronaut/`. Seven files / **54 tests** cover the
      pure logic with real edge cases — `graph/model` helpers (incl. the
      `ID_RE` pasted-id fast path), `notation/splitMath` (math vs. currency
      vs. mid-stream unclosed delimiters) and `latexToUnicode`, the
      `<<FIG n>>` interleaver (streaming-tail holdback, invented slots,
      leftovers), `remarkCite` on hand-built mdast — plus a jsdom/RTL pair
      (`Legend`'s conditional agent entries, `useResizablePanel`'s
      seed/clamp/drag/persist). Node environment by default, per-file
      `@vitest-environment jsdom` opt-in, no test globals (everything
      imported from `vitest` explicitly). A new **`vitest` nox session**
      joins the default gate — `uv run nox` is now the whole-repo gate
      (backend 328 + frontend 54; skips cleanly without npm, the Trivy
      pattern) — and prettier's scope covers `test/`. Next natural target
      (per `frontend/test/README.md`): `useConversation` driven by scripted
      SSE events, the `fake_claude` idea client-side. *(From the `todos.md`
      inbox, 2026-07-07.)*
- [x] **No-single-letter-identifiers rule, machine-enforced** *(v5.3.0)* —
      the v2.4.2 naming convention (every binding named for what it holds)
      had only `CLAUDE.md` keeping it true; now a **local pre-commit hook**
      enforces it. Ruff has no minimum-identifier-length rule (E741 only
      bans the ambiguous `l`/`I`/`O`), so **`bin/check_identifiers.py`**
      walks the AST itself and flags every single-character *binding* —
      assignments (incl. walrus), loop/comprehension targets, parameters,
      function/class names, `except`/`with`/import aliases,
      `global`/`nonlocal`, `match` captures, PEP 695 type params — with `_`
      allowed as the pure-discard idiom and attribute *reads* out of scope
      (react-force-graph's `node.x`, a paper's `_s` field aren't bindings we
      own). **Notebooks are covered too**: each `.ipynb` code cell is parsed
      individually and reported ruff-style (`file:cell N:line`; cells that
      aren't plain Python, e.g. magics, are skipped). The sweep that made it
      green caught stragglers in four test files and three research
      notebooks (`k`/`v` → `key`/`values`, `i` → `index`, `lambda *a, **kw`
      → `*args, **kwargs`) — including one in the days-old v5.1
      `test_search.py`, exactly the drift the hook exists to stop.
      Negative-tested: a deliberately bad file fails the run. *(Follow-through
      on the v2.4.2 sweep.)*
- [x] **`astronaut serve` takes `--port` and `--host`** *(v4.10.0)* — the CLI serve
      command gained `--host`/`--port` options that override
      `config.server.host`/`port` per invocation (a second instance, or when 5000
      is busy, no longer needs a config edit). Both default to `None` and fall
      back to config, so existing behavior is unchanged; `app.main(host, port)`
      applies the fallback. Verified live (`serve --port 5055` binds there, 5000
      untouched). *(From the `todos.md` inbox, 2026-07-11.)*
- [x] **Enforce docstrings in the gate, both languages** *(2026-07-10, no
      version bump — quality tooling; the whole sweep is runtime-invisible,
      bundle hash unchanged)* —
      - **Backend:** ruff's pydocstyle **`D` rules on (Google convention)**
        — a missing module/class/function docstring now fails the gate
        (D205 deliberately ignored: the house style opens with flowing
        multi-sentence paragraphs). **pydoclint** evaluated and adopted for
        *completeness*: Args must match the signature, Returns must exist
        where a value comes back (new pre-commit hook + `[tool.pydoclint]`;
        type-matching and raises-checks off — types live in annotations,
        and the house style rightly documents *propagated* exceptions,
        which pydoclint's lexical raises-check would outlaw). Sweep fixed
        ~45 gaps: 20 auto-fixed quote placements, 7 undocumented params
        (incl. every researcher tool's `ctx` and ingest's `on_progress` —
        the exact complaint), 5 tool Returns sections, missing
        `__init__`/method docstrings, `_figure_pool`/`resolvable_id` Args.
      - **Frontend:** oxlint's **jsdoc plugin on** (`require-param` with
        `checkDestructured: false` — component props stay documented on
        their Props interfaces, not duplicated as tags — `require-returns`,
        description/name/tag rules; off for `test/**`, mirroring the
        backend's per-file-ignores). Fixed all 96 completeness findings and
        swept JSDoc onto the 17 still-undocumented functions (components,
        selectors, reducers, hooks), so every function is documented with
        backend-style structure. **Caveat:** oxlint has no `require-jsdoc`,
        so *presence* on brand-new functions stays a convention (CLAUDE.md);
        completeness of anything documented is machine-enforced.
      *(From the `todos.md` inbox, 2026-07-09.)*
- [x] **Research reset: `research/` and `ml_pipelines/` deleted, the live
      constants inlined** *(v6.4.0, 2026-07-23)* — the whole offline-fitting
      apparatus was torn out to start the research effort over, after the
      2026-07-22 citation-threshold session (its Phase 1 found the 20–40
      landmark band unreachable). Removed: `research/` (5 studies),
      `src/ml_pipelines/` (4 pipelines with their committed `.joblib`
      artifacts and corpora), `test/ml_pipelines/`, and the `research`
      dependency group. Nothing user-facing broke, since both serving modules
      already degraded gracefully without a model:
      - **`bands.py`**: `earliest_band_year` is live (all three traversals use
        it), so the fitted `tau=0.25` / `max_span=7` were inlined as
        `bands.TAU` / `bands.MAX_SPAN`, recovered from the deleted artifact's
        metadata sidecar. Behavior is byte-identical, and `test_bands.py`
        pins the constants.
      - **`budget.py`**: `predicted_budget` / `load_model` /
        `compute_features` had no callers left, so that surface went. The
        live rules (`select_landmarks`, STOP/SKIP, `PER_YEAR_CAP`) are
        model-free and stay.

      Alongside it: a new **`research` skill** codifying how research is done
      (frame and build intuition, then hypothesis → experiment → results),
      with a list of things not to do, each drawn from that session; docs
      scrubbed of the deleted apparatus (`docs/citation-threshold.md`
      retired, `predict-vs-compute.md` kept and corrected), with history.md
      and bugs.md left verbatim as the shipped record. The citation-threshold
      *goal* was kept and re-filed to restart under the research process.
      The research tree has since moved to its own `research` branch
      (2026-07-25, see CLAUDE.md).
- [x] **Moved `ml_pipelines/` into `src/` and split `models/` per model**
      *(v4.10.1)* — the training pipelines moved from the repo root to
      `src/ml_pipelines/` — a second top-level package **alongside** `src/curious_astronaut/`,
      **not** bundled into the shipped app wheel (`packages = ["src/curious_astronaut"]`
      unchanged) and not force-typed by strict mypy, but importable everywhere
      because the editable install already puts `src/` on `sys.path`. The shared
      `ml_pipelines/models/` package **dissolved**: each model's committed
      artifact now lives **beside its own code** as `model.joblib` +
      `model.metadata.json` inside `cite_budget/` and `latest_gap/`, so a model's
      collector, trainer, corpus, README, and artifact sit together. The app's
      load paths (`services/graph/budget.py`, `bands.py`) and the trainers' write
      paths point at the new per-package location; `pyproject`'s `pythonpath`
      dropped the repo-root `"."` (everything's under `src/` now). The `models/`
      README was deleted, its "committed / regenerated-not-edited / loaded-
      defensively / version-skew" notes folded into each package README. Verified
      the app loads both models from the new paths and the full gate is green.
      *(From the `todos.md` inbox, 2026-07-10.)*
- [x] **Delete the four dead per-relation count caps — the app should size itself**
      *(v6.0.0)* — `ref_limit`, `cite_limit`, `latest_limit` and `similar_limit`
      were all **`null` in the real `config.json`** and had been for a long time:
      the app already sizes every relation itself (the fitted `PER_YEAR_CAP` of
      12 per publication year, `bands`' fitted `tau`/`max_span`, and
      `UNBOUNDED_LANDMARK_CAP` as the payload ceiling) — knobs nobody turns.
      Patrick's call (2026-07-17): sizing should be **automatic**, with a
      user-facing "show me more" setting later if wanted — not a config file
      nobody edits. Unblocked by v5.11.0 making the two sizings agree on what an
      unset `cite_limit` meant (`predicted_budget` read it as
      `UNBOUNDED_LANDMARK_CAP`, `select_landmarks` as infinity — a field two
      code paths interpret differently can't be deleted).
      **Shipped as the v6.0.0 config purge — scope grown mid-flight (Patrick,
      2026-07-19):** the four caps went, and with them their whole plumbing (the
      `landmark_limit`/`latest_limit` traversal params and every ceiling read in
      `budget.py`/`build.py`); `adaptive_cite_limit` and `adaptive_latest_band`
      went too — sizing is **purely adaptive** now, the toggles were
      off-switches nobody flipped (the settings modal's coming `adaptive`
      checkbox re-introduces the choice as a *user-facing, per-request* concern,
      not a config field), which also collapsed `bands.band_start_rule` into the
      one config-free `earliest_band_year`; and `recs_pool` became a
      **parameter** on `s2.recommendations` (module-constant `"all-cs"`
      default). `UNBOUNDED_LANDMARK_CAP` moved to a new shared
      `integrations/caps.py`, **named as the payload guard it is** (never
      fitted, deliberately not config — the "worth deciding while in there"
      item), where both providers use it without depending on each other. The
      band-shape knobs left config too (Patrick's symmetry argument: if
      landmark sizing isn't configurable, band sizing isn't either), renamed
      on the way out: `caps.LATEST_NUMBER_OF_BANDS` and
      `caps.LATEST_NODES_PER_BAND` (were `latest_band_years`/`latest_per_year`,
      briefly `graph.latest_nodes.*`) — `caps.py` grew from the payload guard
      into the shared cross-provider sizing-constants module. **Migration:**
      `extra="forbid"` fails startup until each machine's gitignored
      `config.json` drops to the two-key `graph` shape, and `CLAUDE.md`'s
      session-start drift check now flags keys the template has *dropped*, not
      just added. Two placement fixes rode along: `default_provider` moved from
      `graph` to `providers` (it lives beside the services it chooses between),
      and the corpus's two storage roots (`storage.s2.{raw,parquet}` — the
      slow-drive/fast-drive split) recombined into one `storage.s2_corpus`
      (one drive held both in practice; the per-release `raw/`+`parquet/`
      subtrees were already shaped for it, so same-directory setups migrate
      with a config edit alone). `GraphConfig` ends at `cache_ttl` alone —
      config.json is operator concerns only, and `docs/constants.md` (new)
      catalogues every code-side constant the purge decisions rest on.
      *(Patrick, 2026-07-17; browser-tested.)*
- [x] **~~Iterative (multi-round) landmark mining to beat recency bias~~ —
      RETIRED** *(v4.0.0)* — this was an idea to loop S2 reference-list mining to
      fill the sparse early-landmark band. The **OpenAlex hybrid** (shipped)
      recovers that band directly with a sorted `cites:` query — no mining, no
      verification, no loop — and the whole S2 mining apparatus it built on was
      deleted. Kept only as a tombstone; the live fallback path is plain deep
      paging.
- [x] **Tie `docs/citation-coverage.md` to its research notebook** — the
      citation-coverage write-up (`docs/citation-coverage.md`) and the experiment
      that backs it (`research/citation_coverage/analyze.ipynb` + its README) live
      apart and can drift. Cross-link them: the doc should point at the notebook as
      the source of its numbers/plots, and the notebook/README should point back at
      the doc — the same doc↔notebook pairing `cite_budget` and `latest_gap`
      already have (each `analyze.ipynb` is referenced from its ship note). *(From
      the `todos.md` inbox, 2026-07-13.)*

---

## Deliberately dropped in v1.0

The digest era's local-first machinery is retired in favor of dynamic queries.
The **code** for all of this was removed in the **v1.4.0 legacy teardown** (only
`taxonomy.py` survives, dormant):

- Local **paper corpus** (`papers` table) + the `store.py` module — no more
  storing paper rows.
- **FTS5** full-text index (`papers_fts`) and **sqlite-vec** vector index
  (`papers_vec`), plus `embeddings.py` and the hybrid `search.py` — search /
  similarity now come from Semantic Scholar.
- The **`pulls` ledger**, category-aware smart-pull, and `pipeline.py` — no
  date-range fetching.
- The **date-range digest table**, pagination, the **Download modal**, and the
  **NotebookLM export** — plus `summarizer.py` (its dual-backend Claude pattern
  lives on in `teacher.py`).

*(Resolved: we committed fully to the graph-first experience — no daily-digest
mode.)*

---

## Legacy — the v0.x.x "digest" era (kept for history)

The app began as a local-first daily digest: pull arXiv papers by category into
SQLite, summarize with Claude, browse in a paginated table with hybrid search,
export to NotebookLM. Milestones:

| Version | What shipped |
|---|---|
| v0.9.0 | Search-aware NotebookLM export (export honors the active search query) |
| v0.9.1 | Category-aware smart pull — per-day/category `pulls` ledger so adding a subject re-fetches days already holding other categories |
| v0.9.2 | Category modal: taxonomy tooltips + "Clear all" |
| v0.10.0 | Live **"Search all of arXiv"** + on-the-fly per-paper **Add** |
| v0.11.0 | Separated **downloading from browsing** — unified Download modal; top-bar View range only filters |

**Enduring tech carried forward into v1.0:**
- **Dual-backend Claude summaries** — Claude CLI (Pro/Max subscription, no API
  billing) or the Anthropic API, with automatic fallback. Reused for narration.
- **arXiv taxonomy** picker/seed data.
- **arXiv search** entry point (title-phrase-boosted; id/URL detection).

**Retired with the pivot:** Gmail/OAuth ingestion (removed even earlier, in the
switch to the `arxiv` package), local hybrid search (FTS5 + sqlite-vec + RRF),
the digest table, and the smart-pull ledger.
