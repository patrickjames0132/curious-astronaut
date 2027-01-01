# `src/api`

The typed client for the Curious Astronaut backend — one module per backend
concern, re-exported through the `index.ts` barrel so components import
everything from `./api`. This is the only layer that knows URLs, wire
shapes, and SSE frames; components above it deal in types.

```
api/
  sse.ts       — the shared text/event-stream reader (internal plumbing)
  fetch.ts     — `request`, fetch that says why a dropped connection failed (internal)
  agents.ts    — streaming lecture / Q&A / library chat, plus `routeMessage`:
                 all one assistant, each naming its view (routes/agents.py)
  search.ts    — direct search (SSE), field vocabulary (routes/search.py)
  graph.ts     — graph, expand, links between papers, paper detail, figures,
                 code links, category tags (routes/graph.py)
  knowledge.ts — the knowledge network: expand an item, stream its lesson,
                 find a written lesson's images, place the course in the
                 paper for the Reader's notes, and ask for an interactive
                 visual (writeWidget, v9.107.0; talk about it,
                 talkAboutWidget, v10.9.0; keepWidget the version kept,
                 v9.108.0) (routes/knowledge.py)
  reader.ts    — the Reader card's structured document, its PDF's URL and
                 contents, where its passages are (a highlight's words and
                 places, an answer's quotes), and the papers its citations
                 name                                       (routes/graph.py)
  reviews.ts   — the Criticisms card: what the field objected to, and
                 its briefing, streamed                    (routes/reviews.py)
  frontier.ts  — the Frontier card: the papers that cited a paper within
                 a date window, and a page's summaries     (routes/frontier.py)
  sessions.ts  — saved workspaces                          (routes/sessions.py)
  settings.ts  — the settings modal's config read/write     (routes/settings.py)
  skylab.ts    — Skylab's notes on the Jupyter server: the tree, a note's read and save
                 (a 409 is a SkylabConflict), new/rename/move/trash, and a
                 paper's folder                            (routes/skylab.py);
                 and its notebooks (v9.19.0): the server Skylab is on
                 (v10.25.0, `fetchSkylabServer`; `needsServer` reads
                 the 409 `noServer` every route gives without one), a
                 kernel per notebook, a cell's output streamed as SSE
                 (Nova's Skylab view is agents.ts's streamAskSkylab);
                 and (v9.20.0) the squiggles (ruff), completion and docs
                 from the kernel
                                                    (routes/skylab_kernels.py)
  sources.ts   — the local semantic library                (routes/sources.py)
  attachments.ts — a PDF attached to a paper (v9.30.0)     (routes/attachments.py)
  known.ts     — Memory: list, a course's sync, add, remove (2026-12-30;
                 named "What You Know" until 2026-12-31)   (routes/known.py)
  index.ts     — the barrel
```

## Design decisions worth knowing

- **Two failure philosophies, mirroring the backend routes.** Load-bearing
  calls (`fetchGraph`, `searchLive`, `getSession`, ingestion) throw with the
  server's message for the UI to surface. Niceties and fallbacks
  (`fetchFigures`, `fetchCodeLinks`, `fetchCategories`,
  `listSessions`, `getFields`) **never throw** — they degrade to
  empty/unavailable shapes so a flaky upstream can't break a panel.
  `searchLive` throws only on a genuine break: a rate-limited provider is a
  normal result whose summary says so, because the scout behind it degrades
  internally rather than failing the request.
- **One paper type everywhere.** `GraphNode` mirrors the backend's
  `services.graph.Node` and is also the shape of a direct-search hit and a
  discovered paper — graph neighbors, search results, and agent discoveries
  merge into one canvas because they are literally the same type. (The old
  app had a separate `ArxivHit` with different fields; it died with arXiv
  search.)
- **Request bodies carry FULL node shapes.** The old app sent a trimmed
  `TeacherNode` ("only what feeds the prompt"); the new backend's typed
  boundary requires the core `Node` fields and 400s otherwise. Strict
  backend, simple frontend — the payload cost at ~65 nodes is negligible.
- **Ingestion streams progress**: `uploadSource`/`ingestUrl` consume an SSE
  stream (`progress` → callback, `done` → the record, `error` → thrown with
  the server's user-facing message) instead of one long silent POST.
- **Graph builds stream progress too**: `fetchGraphStream` (used by
  `loadGraph`) reads the SSE `/api/graph/stream` endpoint the same way —
  `progress` → callback (coarse build stage), `done` → the graph, `error` →
  thrown — so the "Building graph…" overlay shows a real bar. `fetchGraph` (the
  plain GET) remains for non-streaming callers.
- **One assistant behind every agent stream (v9.0.0).** `streamAsk`,
  `streamAskSources`, `streamAskCourse`, `streamAskReader`, `streamLecture`
  and `streamGuideReader` all post to `/api/assistant`, each naming the
  view it asks from (`AssistantView`: `citations`, `general`, `knowledge`,
  `reader`) and, for a lecture or a guided read, the workflow; one
  `relayAssistant` hands every frame to whichever handler the caller gave.
  The functions keep the shapes the panels already called, so stage 1 of
  the OnePager's "One assistant" changed no caller; `routeMessage` and
  `routeReaderMessage` are `/api/assistant/route` in the graph's and the
  Reader's view.
- **`sse.ts` exists because `EventSource` is GET-only.** The agent
  streams are POSTs answering `text/event-stream`, so the reader hand-decodes
  frames from `fetch`. Malformed frames are skipped, never fatal; a non-OK
  response throws with the server's JSON `error` before any streaming.
- **A failure always says why** (`fetch.ts`, v10.2.0). Every client calls
  `request` rather than `fetch`: when the server never answers, the
  browser's only words are "Failed to fetch", so `request` throws `DROPPED`
  instead ("The connection to the server dropped before it answered,
  usually because the server restarted or stopped…"); `readSSE` does the
  same when a stream is cut off mid-answer. A stop the reader asked for
  stays an abort. An error answer with no `error` of its own gets
  `noReason(status)`, which points at the server's log. The server's side
  is `agents/failures.py`.
- **The SSE vocabulary is the backend's event vocabulary.** Frame name =
  the typed event's `type` tag; payloads are `model_dump` shapes. Deltas
  from the old app, absorbed here so components stay oblivious:
  `nodes` frames → `discovery`; error frames carry `{message}` (was
  `{error}`); the `discard` frame is **gone** (pre-answer narration is never
  streamed, so nothing is disavowed); traces always carry their `action`
  tag. `RetrieveEvent` keeps `action` optional only so sessions saved by
  the pre-rewrite app still type-check on restore. Lecture streams carry
  beats only — lectures never expand the graph, so no trace/discovery
  frames appear (old saves' `hist_trace` field is tolerated and ignored).
- **`searchLive` streams, and its filters are promises.** It reads an SSE
  body rather than a JSON one: a `cached` frame (papers already on disk,
  instantly), `trace` frames as the scout issues each lookup, `papers` frames
  as each one lands, then the authoritative `result`. The `SearchOptions` it
  sends are enforced in the scout's deps server-side, so they cannot be
  widened by anything the model writes — which is why the same object is also
  sent as the assistant's `general` view (one filter set for the whole chat
  bar, not one per mode).
- **The detail-panel category tags are server-labelled.** `fetchCategories`
  hits a dedicated per-paper endpoint (`/api/paper/<ref>/categories`) that
  returns each arXiv tag already labelled, so the client does no code→name
  lookups of its own. (`getFields` — the *search* filter's vocabulary — is a
  separate concern: it fetches `/api/taxonomy/<provider>` for the selected
  provider's `{id, name}` fields. The `/api/taxonomy/arxiv` provider was retired
  in v5.1.0.)

## Who uses it, and how/why (traced from the old app; components port next)

- **`App.tsx`** — `fetchGraphStream` (seed/re-seed, via the `loadGraph`
  thunk), session save/restore via `sessions.ts`.
- **`search/`** — `useDirectSearch` calls `searchLive` on submit (an SSE
  stream: `trace` frames as the scout works, then one `result`); `getFields`
  fills the filter picker once, lazily.
- **`teacher/Teacher.tsx`** — the three `agents.ts` streams; `Discovery`
  payloads flow up to the graph via `useDiscovery`. Also `routeMessage`, the
  one non-streaming call here — it returns a *decision* (which assistant a
  typed message wants) and the composer then streams from the endpoint it
  names. It is the only client function that **cannot reject**: it sits in
  front of every message the reader sends, so a network failure comes back as
  `answer` rather than breaking the ask.
- **`detail/DetailPanel.tsx`** — `fetchPaperDetail`, `fetchFigures`,
  `fetchCodeLinks`, `fetchCategories` on node click (lazy, degradable).
- **`library/work.ts`** (v10.0.0; the Library modal, `Sources.tsx`, before) — `sources.ts` CRUD; **`shell/useSessions.ts`** —
  `sessions.ts` CRUD, including `renameSession` (`PATCH`), which exists
  because re-saving to change a name means holding the whole workspace blob
  and so only works for the session you have open.

## How it's verified

`tsc --noEmit` under `"strict": true` (new in the rewrite — the old frontend
never enabled strict mode; this is the TS counterpart of the backend's
strict mypy). No unit tests — this layer is thin I/O; the browser-test
milestone at the end of Phase 6 exercises it end-to-end against the real
backend.

## Exploration threads and client history

`sessions.ts` reuses `SessionData` for each thread and adds a versioned parent
container. A save owns General plus graph threads, their active id and summaries.
The API continues using `/api/sessions` CRUD; SQLite stores the container verbatim.
The shell's ordered save queue handles browser-close recovery separately from
server persistence. Graph references are rebuilt; agent discoveries are stored.

Both researcher stream functions send completed `history` on every request and
optional `thread_context` (sibling summaries plus explicitly attached histories).
There is no server session id. Lecture beats are converted to ordinary prose by
`teacher/history.ts`; aborted/failed exchanges never enter this history.

`fetchPaperDetail` returns `PaperDetails`: bibliographic fields without graph
roles (`rels` / `is_seed`). Canvas hydration overlays those fields onto its
existing node, preserving its graph relationships.
