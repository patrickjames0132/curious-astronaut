# `settings/` — the settings modal

A config-file editor in the style of Claude Desktop's settings window: a left
sidebar (search field + grouped nav items) and a right content pane of
label-left / control-right rows. A fixed header above the scrolling content
shows the current section (and sub-page breadcrumb), with the tour and close
buttons on its right. A hairline divider keeps the fields out of the controls’
space even when a long section is scrolled. Opened from
the header's ⚙ button (`App.tsx` holds the visibility state, like the other
overlays).

`KernelServerInput.tsx` is Skylab's "Jupyter server" row (v10.18.0).
`SecretInput.tsx` is the masked API-key field (with its 👁 reveal). It moved
out of `SettingsModal.tsx` in v9.45.0 so the first-run setup
(`../setup/SetupModal.tsx`) can use the same field. After the modal closes,
`App.tsx` refreshes `../setup/readiness`, so a key added here turns Nova's
features on at once.

## Design decisions worth knowing

- **The config file is the single source of truth.** The modal loads the
  active `config.json` on open (`GET /api/settings`), edits a **local draft**,
  and writes the *whole* object back on Save (`PUT /api/settings`). The server
  validates before writing anything and applies accepted writes to the running
  app in place — no restart; a rejected save comes back as a **per-field**
  error list (`{path, message}` each), rendered in the footer as one readable
  line per bad setting rather than a wall of raw Pydantic text. Hand-edits and modal edits are therefore
  the same thing, and sections the modal doesn't render round-trip untouched
  (the `AppConfig` type keeps unknown sections via index signatures).
- **Explicit Save/Discard, not autosave.** A dirty draft (deep-compare against
  the last-loaded config) raises a footer bar; nothing touches the file until
  Save. Cheap to reason about, and a bad edit can't half-apply.
- **The config-file row is different** — it sits at the bottom of *General*
  (it's a setting about the file, not a section of its own) and applies
  *immediately* via `PUT /api/settings/location`, because it isn't part of
  the file's contents; the modal then reloads everything from the new file.
- **Number fields carry their config field's floor** (`ui/NumberInput`,
  shared with the Library's re-chunk form since v9.34.0): the spinner stops
  there and a typed-in lower value is clamped, so a bounded knob can't reach
  the save bar looking valid. The server still validates — this is the second
  line, not the only one. The clamp applies to what the field *reports*, not
  what it *shows*: while focused it shows what was typed, even empty, and on
  blur the bounded value. Clamping the display on every keystroke made a
  field impossible to retype — emptying it snapped back to the last digit
  (Patrick, v9.34.0's review).
- **Some rows are browser state, not the config file**: the Citation Graph's
  four (`adaptive` plus the three band-shape numbers, `graph/buildShape.ts`),
  the Knowledge Graph's two (the lesson switch and its count,
  `knowledge/autoTutor.ts`) and Frontier's related-papers count
  (`frontier/relatedFrom.ts`). They aren't part of the file's contents: each
  belongs to the person exploring in this browser (the build shape rides on
  each graph request, see `graph/README.md`). **They wait for Save like every
  other row** (2026-12-28). Until then they wrote their stores on every change
  and never raised the Save bar, so flipping one looked like nothing to save
  (Patrick: switching a Knowledge Graph setting didn't bring up Save). Now
  they edit a second draft, `BrowserDraftContext`, which holds only the rows
  touched, read over the saved values; the Save bar counts it, Save writes
  the changed ones to their stores (before the config PUT, since they can't
  fail; none is sent when only they changed), and Discard or reopening drops
  it. They're rendered as small components that call `useBrowserDraft()`
  themselves, which is why the `RowDef.control` signature didn't need
  widening for non-config rows.
- **One rebuild, on Save.** A saved build shape that would build a different
  graph (`sameBuild`) rebuilds the one on screen once, whichever of the four
  rows changed. It isn't wired through this component: `App.tsx` watches the
  store, so the modal stays a settings editor that knows nothing about the
  graph. (Before 2026-12-28 the switch rebuilt at once and the numbers on the
  modal's close, since both wrote through.)
- **API keys are masked like passwords** (`SecretInput`, v8.16.0): the S2,
  OpenAlex, Anthropic, OpenAI and Google key fields are `type="password"`
  with `autocomplete="new-password"`, so a key isn't on show during a
  screenshare and the browser neither autofills a saved login into one nor
  offers to save the key. An **eye button** flush inside the field's right
  edge reveals it in plain text (to check a paste) and hides it again; it
  isn't remembered, so a key is masked whenever the modal opens. It is display-only: the draft, the PUT and
  `config.json` all hold the plain value. Ollama's base URL is not a secret
  and stays plain text.
- **`adaptive` is a switch, not a checkbox** (`ui/Switch`, shared with the
  knowledge panel's "I know this" since v8.17.0) — a real
  checkbox stays in the markup for keyboard and screen readers, visually hidden,
  with the track and knob painted from `:checked` / `:focus-visible`.
- **The band fields grey out — but keep showing their values — while automatic
  sizing is on** (`input:disabled` in `settings.css`), so it reads as "this is
  what's in use, tunable once you switch sizing off" rather than as empty or
  still-editable. The cluster-start field's `auto` placeholder already looked
  muted; this brings the two number fields to match.
- **The citations-corpus path lives under Data Providers ▸ Semantic Scholar**,
  not a section of its own — it's an S2 setting (`storage.s2_corpus`, the offline
  corpus the s2 provider draws its citers from), so it sits with the rest of
  the S2 connection knobs.
- **General carries the browser-level defaults** — default data source
  and colour theme — which config *seeds* and an in-app control then
  overrides per browser (the header dropdown, the ☀/☾ toggle). Both are
  defaults, not locks; see `ui/README.md` for the theme store's rule.
- **Rows are data too** (`ROW_DEFS`): each row carries its section, group
  heading, label/hint text, and control renderer — one registry drives
  rendering *and* the PyCharm-style search, which reaches individual settings
  (nav narrows to sections with a matching row; the pane shows the matching
  rows; the active section auto-jumps to the first hit).
- **The Browse button is a backend picker.** A browser's file input never reveals
  absolute paths, so `POST /api/settings/pick` opens the OS chooser on the
  server's machine (same machine in this app's model). The pick (or a typed
  path) waits in the box with the Save / Discard bar up, like any edit: Save
  writes any other edits to the current file first, then switches; Discard
  puts the current path back; Enter in the box is Save. Until v9.45.0 a pick
  switched files at once (Patrick: it should ask first). A missing default `config.json` is auto-created
  from the example server-side, so there's always a writable file.
- **Agent knobs edit `llm.agents` extras**: a blank input shows the code
  default as a placeholder; typing writes an override into the entry's
  `extras`; clearing deletes the override.
- **Lesson length is a number field** (100–1500 words, default 350), like
  the other numeric agent knobs: typing sets an override and clearing uses
  the code default. The summarizer's **Summary length** and **Figures per
  summary** (v10.38.0) are its own, apart from the tutor's. **Images per lesson stays a two-thumb slider**
  (`ExtrasRange`, `min_images` and `images`, 0–6). Its readout shows the range,
  and ↺ clears both overrides. The floor's thumb stops at the cap; dragging
  the cap below the floor pulls the floor down too, so the saved config never
  holds a minimum above its maximum. The lecturer uses the same range control
  for minimum/maximum beats (default 7–12). Its track spans 1–30, expanding to
  preserve a larger configured maximum. Reset clears both beat overrides.
- **Every section carries a one-paragraph `blurb`** saying what it is for.
- **Nova stands at the foot of the sidebar** (Patrick, 2026-12-28), hard
  hat and wrench, in what room the sections leave: never a reason for the
  sidebar to scroll, smaller when there's less, and hidden when a short window leaves too little.
- **Frontier has its own section** (v9.92.0, Patrick: a Settings section,
  not a control on the table): how many of a window's newest citers the
  card asks Semantic Scholar for related papers (`frontier/relatedFrom.ts`,
  kept in the browser like the Knowledge Graph's "Lessons at once").
- **Agents holds every agent and its model; the feature's section holds how
  it behaves** (v10.33.0, Patrick). Where one agent works behind one feature,
  that section also has a *Model* row, `AgentModelLink`: one button, shaped
  like a select, showing the model and opening the agent's tab (`goToAgent`,
  `RowDef.control`'s fifth argument). Never a second editor: two controls for one setting read
  as two settings. Library ▸ Figures has one for Figure scout, Lookout two:
  Sentinel's, which picks, and the Briefer's, which writes (v10.39.0; the
  Briefer writes Frontier's and Criticisms' briefings too).
- **Lookout has its own section** (v10.29.0, Patrick), moved off the
  Sentinel tab of Agent Settings, which keeps the agent's model: these are
  about the inbox, not the model behind it. They edit the config's
  `lookout` section, which moved out of the `sentinel` agent's `extras` with
  them. **Check automatically** (v10.14.0) is a select of Off, Daily, Weekly
  (the default) and Every two weeks over `every_days`; **Sound** (v10.26.0)
  is a `Switch` over `sound` that plays the chime once as it's turned on; and
  three `LookoutNumber`s set the days an exploration stays watched
  (`recent_days`), the papers kept per exploration (`picks`) and the
  related-paper lookups per watched paper (`related_from`, 0 allowed).
  Emptying one removes the key, so the backend's default applies.
- **Skylab has its own section** (v9.21.0, Patrick: not in General). Since
  v10.25.0 it holds one row, the Jupyter server, because Skylab keeps
  nothing on this machine: the folder row (`storage.skylab_dir`) and the
  "Open notebooks with" list (`OpenWithList`, `skylab.open_with` and
  `hidden_apps`) went with the local files they served. **Jupyter server** (v10.18.0, `KernelServerInput`): a
  Jupyter server's address and token (`skylab.kernel_server`), and nothing
  else: **Server address** and **Token (optional)**, each named above its
  field, then a note, then **Check** under them all (Patrick's layout). An
  empty address leaves Skylab off, which the note says (Patrick: the
  row is just the address and token, not a choice of where), so there's
  no on/off switch. The placeholder is an example address; a server run
  without a token gets no `Authorization` header. The token is a `SecretInput`, since it is code execution on that
  machine. **Check** asks the server with what's typed, before saving
  (`POST /api/skylab/kernel-server/check`), and says what it found, or
  why not, plus a warning for plain http off this machine, and an alert
  with the flag to start it with when the server refuses hidden files
  (`--ContentsManager.allow_hidden=True`, v10.25.0); an edit forgets the
  last check.
- **Library is a section of five sub-pages** (since v7.29.0; the config
  block is `sources`, the app calls the feature the Library): *General*
  holds the master switch `semantic_enabled`, and *Embedding*, *Chunking*,
  *Retrieval* and *Figures* (v9.64.0) mirror the typed sub-blocks of
  `config.sources`. *Figures* holds the finder (vision model or layout
  rules), when to scan (page by page, or the whole book after upload), the
  pages scanned around a requested one (`SourcesNumber` with a `max`). The
  model that looks is the **Figure scout** agent's, in Agent Settings with
  the others since v10.33.0 (Patrick: an agent missing from Agents is
  unintuitive); a *Model* row here shows it (`AgentModelLink`). The section blurb says
  plainly that finding figures with a vision model shows it the pages it
  scans; searching still calls no API. The settings GET fills an older
  file's draft with the `figures` block and the agent entry, so the rows
  render and the next save writes them.
  *Embedding*'s *Model* is a picker since v9.39.0 (`EmbeddingModelPicker`),
  shaped like the full-screen chat's quick search (Patrick, at review): type
  into the field, and a list pops **over** the rows below — they don't move —
  with *Suggested* (the curated few, filtered by the text) then *Hugging
  Face* (a search, spinner and status line while it runs), ↑↓/Enter/Esc and
  a footer saying what Enter does. It reuses the quick search's panel and row
  styles (`mentions/mentions.css`), dropped below the field. Each row names a
  model's download size unless it's already downloaded, and a hub result its
  downloads. Typed text that isn't listed is its own first row, so any id
  works. The listing is fetched as the row shows, so focus opens onto a full
  list. Not an `<input list=>`, for the reason the agents' model field
  stopped being one (a datalist filters its suggestions by the text already
  in the box). A suggested pick sets its query prefix; any other model resets
  it to none.
  *Embedding* has no *Vector size* since v9.37.0: the size is read from the
  model, and a changed model is the Library's to handle (a re-embed notice),
  which the *Model* hint says; the settings GET drops an old file's
  `embedding.dim` from the draft, so the next save leaves it out.
  *Chunking* (v9.34.0) sets the library's **default** — strategy, unit,
  size, overlap — for new uploads; its strategy and unit names come from
  `library/chunking.ts`, shared with the Library's per-source re-chunk form,
  and the strategy row's hint says an existing source keeps its own until
  re-chunked there. The size is a whole number above 0 and, measured in
  tokens, stops at the embedding model's budget (`max_tokens` from
  `GET /api/sources`, fetched on open into the `TokenLimit` context, since
  the rows' controls take only the draft); switching the unit to tokens
  lowers a bigger size to it (`chunking.ts`'s `withUnit`). The settings GET upgrades a pre-v9.34.0 `chunking` block
  (`chars`, no strategy/unit) to the current shape, since the draft is the
  file's raw JSON and would otherwise lack the fields these rows render.
  The switch sat on the section's landing page at first, above the links —
  the reasoning being that a sub-page of one field wastes space — and moved
  to its own General page because a control on a landing page reads as
  part of the navigation. The row filter still supports a section's own
  rows: in a section with `pages`, a row with no `page` shows on the landing
  page only, never repeated on every sub-page; nothing uses it now. The number
  fields (`SourcesNumber`) refuse to be cleared, unlike an agent knob: the
  file always carries a value here, there is no code default to fall back
  to. The backend's embedder cache is keyed on the config that loaded it, so
  a saved model/device edit applies live (see `services/sources/README.md`).
- **Every vendor group ends in an "Apply Default Models" button** (v7.29.0,
  `VendorApply`, a `bare` row — no label column, the control alone where a
  label would start) that gives each agent the newest model of the line its
  job calls for, leaving the knobs alone, and then **moves the modal to Agent
  Settings**, where every agent's row shows the new vendor: the change is
  visible where it happened, not implied by a Save bar. That is why
  `RowDef.control` takes a fourth argument, `goToPage`. The tooltip lists
  every pick before it is pressed (`defaults` from
  `GET /api/settings/models`); with no credential in the draft or nothing
  listed it is disabled and the tooltip says why (enter the key and Save, or
  the key/server could not be listed). It was briefly a labelled row, "Run
  every agent here", with a caption line under the button — the label only
  restated the button and the caption was clutter.
  - **The list is Patrick's** (v10.44.0), three tiers in the backend's
    `agents/default_models.py`, which first-run setup reads too. The two kept
    copies of the split until then, and they had drifted apart.
  - **The press asks again** (`POST /api/settings/default-models`): a free
    Google key lists Neon without being able to call it, so it's tried first
    and Helium takes its place. `goToPage`'s second argument carries that to a
    line over the save bar, since the button's own page is gone by then.
  - **Ollama goes by size**, the largest it has pulled and the smallest.
  Two earlier shapes are worth
  not retrying: a row of its own at the top of the page (vendor select +
  model select + Apply) was bulky, and one model for every agent was the wrong
  idea anyway — the long generations and the short structured calls want
  different models; and a pill button on the group heading beside a cost
  badge looked stray. Under the credentials, it reads as the next step after
  entering a key.
- **The modal has its own tour** (v7.29.0): the ringed **?** beside the ✕
  (`.settings-help`) mounts the shared `Tour` engine over `SETTINGS_TOUR`
  (`tour/steps.ts`), *inside* the modal so it stacks above it. Steps carry a
  `stage` of `<section>` or `<section>/<page>`, which `onTourStage` turns into
  a nav click (and clears any search) before the step is measured, so the walk
  drives the modal's own nav; targets are `data-tour` anchors on the search
  box, the nav, the help button, and individual rows via `RowDef.tour`. It
  auto-runs once ever on the first open (`TOUR_KEYS.settings`), like the app's
  two phases, then only from the button; Done, Skip, ✕ and Esc all mark it
  seen.
- **The Agents section is two nav sub-pages** (since
  v7.13.0): *Model Providers* and *Agent Settings*, reached from the sidebar
  tree rather than a tab strip inside the pane. Sub-pages show only while their
  section is selected — the nav is somewhere to navigate, not an outline of
  everything — and the pane's heading becomes a breadcrumb (`Agents › Model
  Providers`). Tabs were tried first and framed the two as views of one thing,
  which they aren't: one holds vendor credentials, the other per-agent tuning.
- **The Graphs section is two sub-pages too** (Patrick, 2026-12-03):
  *Citation Graph*, which holds all four of its rows, and *Knowledge Graph*.
  The section is named Graphs, plural. Knowledge Graph sat greyed out and
  inert until v9.50.0 gave it its first row, **Write lessons as items
  arrive** (`knowledge/autoTutor.ts`, kept in this browser like the graph's
  automatic sizing). It also holds the **YouTube API key** for lessons' videos
  (v10.40.0): a config value, but about lessons, not a source of papers, so
  not under Data Providers (Patrick), and **Memory** (2026-12-30; named
  "What You Know" until 2026-12-31): a
  `Switch` over `known.enabled` — off, the page and a course's check-offs
  still sync the shared list; only Nova stops reading or adding to it. The three optional keys (Semantic
  Scholar, OpenAlex, YouTube) each say where to get one at the end of their description, in the
  first-run setup's own words (a row's `where`, from `setup/KeyHints`). A page with nothing on it yet can still mark itself
  that way with a `disabled` reason, which both the nav button and the
  landing link read (`pageDisabled`); none does today.
- **A section with sub-pages opens on its own landing page** (`page === ''`):
  the blurb plus a plain text link per sub-page. Dropping the reader straight
  into an arbitrary first child never says what the section as a whole is, and
  the landing page costs one click to skip. Clicking the parent in the nav
  always returns there. The links are links, not cards — a boxed row per
  sub-page reads as a control worth deliberating over, when these are only the
  way through.
- **An agent group opens with what the agent is** (`GROUP_BLURBS`, v7.29.0):
  an italic, muted paragraph under the heading, above the knobs, with clear
  air before the first row (a left rule and a translucent card were tried
  and dropped as too cute). The Model row's hint
  used to carry the job description and it was the wrong place — that row is
  only the LLM driving the agent, and its hint now says so plus what kind of
  model suits (small and fast for the scouts, quality for the lecturer and
  researcher, a cloud vendor for the web scout). The description is the
  group's because the whole group *is* the agent.
- **The Visualizer** (v10.1.0) has a tab of its own, its model alone: the
  interactive visuals' agent, split off the Tutor so visuals can run on a
  model chosen for code. Its entry arrives in an older config.json at load,
  carrying the tutor's model.
- **Agent Settings uses one tab per agent** (`AgentTabs.tsx`), on one row
  that scrolls sideways (v10.29.0, Patrick: not stacked). An end with more
  tabs past it fades, in place of a scrollbar, under a small arrow that
  moves the row that way (v10.39.0, Patrick: for anyone who can't scroll);
  the selected tab is scrolled clear of both; and an ordinary mouse wheel moves the row. Tabs stay above the scrolling
  fields, with the selected agent's description, model and tuning knobs together.
  Arrow keys, Home and End switch tabs; changes remain in the shared draft when
  switching. Search bypasses tabs and shows every matching row. The tour selects
  the Lecturer tab before explaining its model.
- **Model Provider group headings fold their own rows.** Both sub-pages keep
  the modal's ordinary label-hint-control row; provider headings fold so long
  credential pages can still be tidied. Groups are
  **open on arrival** — folding is for putting away a section you are done
  with, not a wall to dismantle first — so state is tracked as the set of
  *folded* names. The heading is a `<button>` and therefore needs an explicit
  `font: inherit`, or it renders in the platform UI font.
- **One group per vendor, every vendor listed.** Every vendor the backend
  can build gets a group whether configured or not: the two free paths are
  precisely what a newcomer has *not* set up, so listing only what already
  works would hide the options most worth finding. `GET /api/settings/models`
  returns `{models: {vendor: [...]}, vendors: [...], known: [...], defaults, prices}`,
  and `known` is what drives that. (The headings carried a cost badge —
  `paid` / `free tier` — from v7.13.0 to v7.29.0; it went as clutter, and the
  free vendors' key-field hints already say they cost nothing.) OpenAI's
  `base_url` — the OpenAI-compatible-server hook — is config-file-only since
  v7.29.0: a row for it was superfluous for the one-key common case.
- **Each model shows its price** (v10.44.0, Patrick): `$4 / $20` beside its
  name in the open list, so models compare as you choose, and a small table
  under the chosen one (`ModelPrice.tsx`) that names the pair, input and
  output, with a second row for
  requests long enough to cost more. A first cut in one line ("$2 in, $10
  out per million tokens; more for very long prompts") explained neither.
  Closed, the box shows the name alone: a `<select>` can only show its
  option's own text, so that is transparent and the name is drawn over it. From `prices` in
  `GET /api/settings/models` (the backend's `agents/prices.py`); a model
  without a known price, a local one, or one behind another OpenAI-compatible
  server shows none.
- **An agent's model is two controls, not one string.** The single
  `"vendor:model"` dropdown this replaced made the vendor invisible — a prefix
  inside a long string — where the real fact is that **each agent picks its own
  vendor**. Changing vendor rewrites both halves, since an Anthropic model name
  under an `ollama:` prefix is a config that cannot run. A value the listing no
  longer offers is preserved as its own option at either level rather than
  silently rewritten.
- **Both controls are `<select>`s, and the model list is fetched live**
  (v7.14.0). The model names used to be hardcoded server-side for Google and
  OpenAI, and that list rotted: it shipped in v7.13.0 naming the 2.5-era Gemini
  models and was answering `404 ... no longer available to new users` within
  weeks, with a dropdown offering nothing but dead options. The fix belongs in
  the backend, not the control — `routes/settings.py` now asks every vendor's
  own API what it has (see its `KNOWN_MODELS`, demoted to an offline
  fallback). A brief attempt to solve it in the UI instead, by making the model
  field an `<input list=>` combobox, is worth knowing about so nobody retries
  it: a `<datalist>` is filtered by whatever text the box already holds, so a
  field set to `claude-haiku-4-5` offered the two ids containing that string
  and hid the other eight. A dropdown shows everything, which is the job.
- **Search ignores sub-pages, tabs and folding.** A query has to reach every
  matching row, and an unselected sub-page or a fold hiding one is the thing
  search exists to avoid.

## Verified by

`frontend/test/settings/` (drafting, dirty detection, save/error paths, the
location switch, the Library landing/sub-page split and its edits, a
vendor's one-click crew, the tour's auto-run and ?-launch) plus the backend
contract in `test/curious_astronaut/routes/test_settings.py`.


## The one row that isn't a setting: Drop cache (v7.6.0)

Every other row edits `draft` and is saved by the modal's Save. `DropCacheButton`
edits nothing — it's an **action**, and it takes effect the moment you confirm.
It lives here anyway because "empty the derived data" is app maintenance, which
is what this modal is for, and because there is nowhere better: the graph
toolbar is about the graph you can see, not the ones on disk.

Three decisions inside it:

- **Two-step, not `window.confirm`.** A native dialog blocks the whole page
  (and any automated session driving it), and the warning worth showing is too
  specific for a one-liner: what goes, and — the part a reader actually needs —
  what emphatically does not. **Saved sessions and the library are untouched.**
  A cache entry can be refetched; a session is the only copy of something the
  reader made, and lives in a different store.
- **It reports a count** (`Dropped 1,204 cached entries.` / `Already empty.`)
  rather than claiming success blankly, so you can tell a real drop from a
  no-op.
- **It borrows the row controls' shape rather than inventing one.** The modal
  styles its controls by element selector (`.settings-row-control input,
  select`), and `<button>` was never in that list — so this first shipped as a
  raw platform button, white-on-dark and obviously foreign. Same padding,
  radius, border and background now; only the destructive confirm differs, in
  red, and it sits behind Cancel in the reading order.
