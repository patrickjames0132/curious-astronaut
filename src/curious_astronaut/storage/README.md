# `storage`

SQLite persistence for the app. Two independent stores with two very
different lifecycles, sharing one small connection helper.

## Why it exists

Curious Astronaut fetches everything live and stores no paper corpus — but two
things still need to persist locally: a **disposable cache** of what's
already been fetched (so repeat exploration doesn't hammer Semantic
Scholar's rate limit) and **durable explorations** (a reader's own
conversations, saved automatically as they work). Same technology (SQLite),
opposite lifecycles, so they're two modules and two separate database
files.

That split is exactly why an exploration cannot simply *be* a cache row: the
cache expires after a day and Settings can wipe it outright, so a history
list backed by it would work all afternoon and then quietly empty overnight.

## How it's structured

- **`utils.py`** — a shared `connect(db_path, schema)` context manager: make
  sure the data directory exists, open the file with row-based access,
  create the schema if missing, commit on a clean exit. `cache.py` and
  `sessions.py` are both thin wrappers around it — each keeps its own local
  `_connect()` (genuinely single-file-private) that just supplies its own
  db path and schema. Extracted specifically to remove near-duplicate
  contextmanager boilerplate that used to exist independently in both
  files — not underscore-prefixed itself, since it's shared across sibling
  modules within the package.
- **`cache.py`** — a generic **key → JSON blob** TTL cache, in `cache.db`
  (`digest.db` until v7.22.1 — a leftover of the daily-digest era; an old
  file left behind is a regenerable cache and can simply be deleted).
  Backs graph snapshots, ar5iv full text/figures, and Hugging Face code
  links — five very different features sharing one table.
- **`sessions.py`** — the durable **exploration** store, in its own
  `sessions.db`. One table, `saved_sessions`: most of the payload is an
  opaque JSON blob (`data` — the conversation, lectures included, and a
  *reference* to the graph that was open), but a few fields (`name`,
  `seed_id`, `seed_title`, `n_nodes`) are lifted into real columns so the
  rail's list view can render without deserializing every blob.
  `source_id` (v9.31.0) marked a library source's **space**, kept off the
  rail's list; since v10.7.0 a source is in an exploration by a thread
  there, so connecting clears the column (the old spaces list as
  explorations) and nothing writes it. `forget_library_source` takes a
  removed source's thread (identity `source:<id>`) out of every saved
  exploration, fixing its active thread. `all_chats` (v9.32.0) lists every
  chat talked in, in every exploration, and `chat_turns` reads one chat's
  turns: what a chat's `@` offers from another exploration, and what a
  mention of one carries.

- **`watch.py`** — Nova keeps watch's inbox (v10.10.0), in its own
  `watch.db`: durable like the explorations (a finding read or dismissed
  stays so), so not the cache. `watch_items` holds one row per finding,
  **unique per paper and exploration**, so a paper found once (dismissed
  or not) is never found again there; `watch_checks` holds each
  exploration's last window, where its next check starts. `forget(ids)`
  drops both for explorations that are gone (`explorations()` lists every
  id the store holds); the service decides which are gone. Since v10.16.0
  `watch_seen` holds, in one row, when the app was last open (`seen`
  records now and says when the time before was), for Welcome back; and
  since v10.19.0 `watch_pins` the reader's pins (`pins`, `pin`, `unpin`,
  `unpin_within`, `unpin_all`), forgotten with their exploration;
  Since v10.23.0 the inbox is **dated issues**, kept rather than
  overwritten (Patrick, 2026-12-26): `watch_periods` holds a row per
  schedule period (`open_period`, `periods`; its first day, the first day
  its issues read from, and its At a glance, `save_glance`), only the last
  `KEEP_PERIODS` (8) kept: an older one's issues go and its findings are
  dismissed, so they're never found again. `watch_issues` keeps each
  exploration's briefing per period as JSON (`save_issue`, `issues`,
  forgotten with its exploration): rewritten in place by a later check in
  the period, keeping `created_at`. `watch_items.period` ties each finding
  to its period. `delete_messages` deletes messages (an exploration in a
  period; in place of Clear all) softly, as mail's: their findings and
  issues hidden (`hidden`), not dismissed, so `deleted=False` brings them
  back (Undo); their papers stay known, so never found twice. A rewritten
  issue stays hidden. An issue is unread
  until its message is opened: `issues` gives `seen` False until
  `mark_issues` sets it in the JSON (`seen=False` for Mark as unread, as
  `mark_unread` does for findings), and a rewrite is unread again. The
  first open after this landed moved the findings kept so far into a
  period starting that day and dropped the first cut's `watch_briefings`
  and `watch_overview` (`_move_to_periods`; a clean switch, one reader).

- **`known.py`** — Memory (2026-12-30, renamed from "What You Know"
  2026-12-31): what the reader already
  knows, shared across every course, in its own `known.db`. One table,
  `known_items`, three `kind`s: `course` (a course's own checked-off
  concept, `course_id`/`course_title`/`node_id` set, one row per node —
  `known_course_item` is a unique index on `(course_id, node_id)` where
  `kind='course'`, so a resync never duplicates), `chat` (the reader told
  Nova in conversation) and `manual` (typed straight into the page).
  `replace_course(course_id, course_title, items)` is a **full replace**
  for that course in one call: upserts every item still checked, deletes
  every row for that course whose `node_id` isn't among them — including
  *all* of them when `items` is empty, which needs its own branch since
  `node_id NOT IN ()` is never true in SQL. One call therefore serves both
  the one-time backfill of a course that pre-dates this feature and every
  later toggle, check or un-check alike — un-checking removes the item
  from the shared list too, by design (Patrick, 2026-12-30). `add_chat`
  and `add_manual` dedupe case-insensitively, but **only within their own
  kind** — stage 1 deliberately does not merge a `course` item with a
  same-named `chat`/`manual` one, or two courses' own items with each
  other: that's two courses' own checkboxes, not one fact, and merging
  would make un-checking one course's item silently remove another's.
  `courses()` counts distinct `course_id`s among `kind='course'` rows, for
  the page's "from N courses" line. Read by every assistant
  (`agents/orchestrators/assistant/context.py`'s `known_context()`) to
  shape *how* it explains, never *what* is true — this store is never
  cited and never grounds an answer. `known_titles()` (stage 2, 2026-12-31)
  is every title lower-cased, which `routes/knowledge.py` checks the
  tutor's matches against: the tutor judges which item covers a new
  concept, and only an item really here counts.
- **`pdfs.py`** — where PDF *files* live (v9.30.0): `data_dir/pdf/`, one
  folder per kind, made on demand by `pdf_dir(kind)`. Files, not SQLite,
  but kept here because this package is where the data directory's layout
  is decided. The three kinds differ in where a file came from and how long
  it's kept:

  | Folder | Holds | Kept |
  | --- | --- | --- |
  | `pdf/downloads/` | PDFs downloaded from arXiv, Semantic Scholar and OpenAlex for the Reader and Nova (`services/pdf/fetch.py`) | a cache: pruned least-recently-used beyond `config.pdf.cache_files`, since any can be fetched again |
  | `pdf/library/` | library sources' original files, beside their embedded text, for figures and the viewer (`services/sources/store.py`) | until the source is removed |
  | `pdf/attached/` | the user's own copy of a paper, attached in its Reader and read instead of the paper's PDF; not embedded (`services/pdf/attached.py`) | until removed or replaced |

  They were `pdf_cache/`, `source_pdfs/` and `attached_pdfs/` directly in
  `data_dir` until v9.30.0 (Patrick: the names didn't say how they
  differ). `pdf_dir` moves each old folder into place the first time it's
  asked for, so nothing is re-downloaded or lost. An older release run on
  the same data dir afterwards wouldn't find them.

- **`figures.py`** — **pinned figures** (v9.56.0): the PNG of every mined
  PDF figure (a library book's or a paper's) that a lesson or an answer
  *cites*, in `data_dir/figures/<sha256>.png` and served from
  `/api/figures/<sha256>`. A mined figure's live link names its place in a
  manifest (`/api/sources/<id>/figure/<n>`, `/api/pdf_figure/<token>/<n>`),
  which removing or re-adding the source breaks and re-mining can renumber,
  showing the **wrong** picture silently; a pinned one is the picture as
  cited. Content-addressed, so a figure cited twice is stored once and a
  link can never mean another picture; written atomically. `pinned_or`
  keeps the live link when pinning fails, so a placement never fails over
  it. **`sweep_unreferenced`** deletes files that no saved exploration
  (`sessions.texts_mentioning`) and no cached lesson
  (`cache.texts_mentioning`) links, sparing any younger than a day, which a
  lesson still being written may be about to save; `app.main` runs it once
  per server start, on a background thread. A carve-out from
  `docs/pdf-mining.md`'s "pixels are never stored": see its *Pinned figures*.

## Design decisions worth knowing

- **An exploration stores the conversation, not the graph** (Patrick,
  2026-08-29). The blob carries a `graph_ref` — the seed reference, provider
  and layout — and reopening rebuilds the graph, instantly while the snapshot
  cache is warm and from the provider when it is not. The trade is deliberate
  and worth stating so nobody "fixes" it later: rows stay small and the chat
  history is the spine, at the cost of rate-limited calls on a cold reopen and
  a rebuilt graph that can differ from the one you left, because citation data
  moves. **The agent's discoveries are the one exception and *are* stored** —
  no cache holds them and no rebuild reproduces them, since they are a product
  of the conversation rather than of the seed.
- **Legacy blobs are read, never migrated.** Rows written before the reference
  shape carry the whole graph inline; `get_session` hands the blob back
  verbatim and the frontend uses whichever shape it finds. An old save
  therefore keeps the exact papers it was stored with, which a rebuild would
  silently swap for whatever the provider says today. `_count_nodes` reads
  both shapes for the same reason.
- **`n_nodes` is a list-view hint, not a guarantee.** For a reference-shaped
  row nothing in the process has fetched the graph, so the count is whatever
  the reference recorded plus the stored discoveries. A rebuild can come back
  a different size; nothing depends on the number being exact.
- **TTL lives with the caller, not the row.** `cache.get(key, max_age)`
  takes the freshness window as an argument each time; the table itself has
  no opinion on expiry. That's why five unrelated features can share one
  schema — "how stale is too stale" is each integration's own decision.
- **Lazy expiration, deliberately — not a gap.** Expired cache rows are
  never actively deleted; `get()` just refuses to return them past
  `max_age`. This was a specific, discussed decision: `cache.scan(prefix)`
  (which powers direct search's instant list — papers you've already
  explored) takes no age filter at all and deliberately returns stale entries
  too. Actively
  evicting expired rows would silently break that feature — most
  exploration history would vanish from instant search after a single day
  (the graph snapshot TTL). For a local single-user SQLite file, unbounded
  growth isn't a real concern either: `set()` upserts in place, so the
  table only grows with the number of *distinct* things ever looked at, not
  with usage volume.
- **`save_session`'s upsert preserves `created_at` via an explicit
  pre-`SELECT`**, not SQLite's "omit a column from `DO UPDATE SET` and it
  keeps its old value" upsert behavior — a simplification was considered
  and deliberately declined in favor of the more obviously-correct
  two-step version.
- **`rename_session` edits metadata without rehydrating the thing it
  describes** (v7.8.0). `save_session` overwrites the whole blob, so renaming
  used to require holding the entire workspace — fine for the session you have
  open, impossible for the other twelve in a list. It moves the name in *both*
  places (the column and the copy inside the stored blob), or the next save
  would put the old one back; and it deliberately leaves `updated_at` alone,
  since the list sorts by it and renaming a session is not working on it.
- **`skylab_chats` reads across explorations** (v9.21.0). Skylab is one
  folder for every exploration, but a question asked beside a file lives in
  the exploration it was asked in, tagged `{tool: "skylab", path}`. To point
  back to it from elsewhere, rows are narrowed in SQL (`instr` on the path's
  JSON spelling) and only those blobs parsed and walked for user turns with
  that tag. Cheap at a person's few dozen explorations; an index would only
  pay at thousands.
  Each exploration also names the chat that asked most about the file
  (`chat`), which Nova's panel opens when the reader follows there.
- **`move_skylab_paths` follows a moved Skylab file** (v9.21.0): the
  rename and move routes call it, and every saved blob's Skylab tags at or
  under the old path take the new one. It leaves `updated_at` alone, like
  `rename_session`: following a file isn't working on the exploration.
- **An overwrite moves `updated_at` only when the conversation changed**
  (v9.8.0). The autosave re-POSTs on every settled change, and most are the
  view moving: the open thread, the Reader's page, the tool beside a paper.
  So simply opening an exploration used to pull it to the top of the list.
  `save_session` now compares the stored blob's turns with the new one's
  (`_conversation_of`, per thread, either blob shape) and keeps the old
  `updated_at` when they match. The blob is still written either way. A new
  chat with nothing said in it doesn't count, and an unreadable stored blob
  counts as a change.
- **`cache.clear()` empties the table, and is safe by construction** (v7.6.0,
  behind the settings modal's "Drop cache"). Everything in here is *derived* —
  snapshots, searches, hydration — so the worst outcome is a slower next few
  minutes. That is the whole reason a one-click button can exist, and the
  reason it lives nowhere near session deletion: a session is the only copy of
  something the reader made, and it is in a different table. `clear()` returns
  the row count it removed so the UI can report a real number rather than
  claiming success blankly.
- **A prefix scan is a *silent* reader — see `docs/bugs/`.** `scan()` can't
  fail loudly: when the shape of a key changes under it, it doesn't raise, it
  just stops matching, and "nothing cached" is exactly what a healthy empty
  cache looks like. That is how `local_search` went blind for two releases
  after graph snapshots gained a `v2:` segment. Anything that both writes and
  prefix-scans a key must get the format from one place (graph snapshots now
  use `services.graph.snapshot_prefix`).
- **`cache.delete()` has no callers anywhere yet** — kept anyway (not
  deleted) as a natural, cheap-to-maintain piece of CRUD completeness for a
  key-value cache, and plausible for near-future use (e.g. invalidating a
  source's cached figures on re-ingest). `sessions.delete_session()`, by
  contrast, is real and used — and unlike the cache version, it *returns*
  whether anything was actually deleted, since it's user-facing (a delete
  button in the UI) rather than internal bookkeeping.

## Who uses it, and how/why

(Traced against the original app; these callers aren't ported yet, but the
mechanism carries over unchanged.)

`cache.py`:

- **`integrations/figures.py`** — caches ar5iv figure renders under
  `figures:<arxiv_id>`, TTL **30 days**. A paper's rendered figures never
  change, so a long TTL is safe — even a "no render available" result gets
  cached, so a paper without one isn't re-fetched every time its detail
  panel opens.
- **`integrations/fulltext.py`** — same pattern, `fulltext:<arxiv_id>`, and
  literally borrows figures' 30-day constant (`_FT_TTL = figures._FIG_TTL`)
  since both rest on the same assumption: ar5iv renders are static.
- **`integrations/huggingface.py`** — caches Hugging Face Papers code/
  artifact links under `hf_code:<arxiv_id>`, but only **1 day**. Unlike
  figures/fulltext, a paper's linked models/datasets/Spaces can grow at any
  time, so this needs to refresh far more often.
- **`services/graph.py`** — the big one: caches a *whole assembled graph*
  (seed + references + citations + recommendations, one JSON blob) under
  `graph:<seed_ref>`, TTL = `config.graph.cache_ttl` (1 day). This is what
  makes re-exploring a paper you've already mapped cost zero Semantic
  Scholar calls.
- **`teacher/neighbors.py`** — two uses, both backing the agentic Q&A tool
  loop: `expand:<relation>:<paper_id>` (one hop of references/citations/
  similar — the `expand_node` tool's cache, so it doesn't refetch the same
  hop twice in one session) and `search:<query>:<year_from>-<year_to>` (a
  free-text S2 search result backing the `search_papers` tool). Both share
  the graph snapshot's 1-day TTL.
- **`services/search.py`** — the odd one out: `cache.scan("graph:")` for
  "instant search," not `get()`. Scans *every* graph snapshot ever cached,
  regardless of age, to find papers you've already explored; separately
  checks each snapshot's age only to decide whether to badge it "instant"
  (fully cached neighborhood, explorable with zero API calls) versus just
  "seen before."

`sessions.py`:

- **`routes/sessions.py`** — the only caller. One Flask blueprint mapping
  1:1 onto the storage functions (list/save/get/rename/delete), backing the
  rail's list/restore/rename/delete UI and the autosave's writes directly.

`known.py`:

- **`routes/known.py`** — the modal's list/sync/add/remove, 1:1 onto the
  storage functions.
- **`frontend/src/knowledge/KnowledgeNetwork.tsx`** — syncs a course's
  whole checked-off set on every toggle and on first open, via
  `replace_course`.
- **`agents/orchestrators/assistant/context.py`**'s `known_context()` and
  **`agents/orchestrators/researcher/tools.py`**'s `remember_known` tool —
  the model's read and write side, gated by `config.known.enabled`.

## Testing

`test_cache.py` (11 tests) and `test_sessions.py` (11 tests) — neither had
a dedicated test file in the original app; both were previously exercised
only indirectly through whatever called them. TTL expiry is tested by
backdating rows directly via raw SQL rather than sleeping. `test_known.py`
covers the full-replace semantics (a resync, an un-check, clearing a
course entirely), the per-kind dedupe, and `known_titles()`'s lower-casing
(stage 2, 2026-12-31).

## Exploration containers

Threaded saves use the same SQLite row with a versioned exploration container.
Each ordered child retains the existing session payload. The parent count sums
its threads as a list-view hint; it does not claim globally distinct papers.
The storage layer never eagerly migrates legacy blobs. The frontend reads them
without writing, then uses the new shape on a later edited save.
