# `src/library`

The library: the local semantic library Nova searches, and the **Library
modal** where it's managed (v10.7.0, back in the rail's bottom band as in
9.x): upload PDFs (several at once) or paste a URL, re-chunk or remove a
source. **A source is read inside an exploration** (v10.7.0, Patrick):
added to one from its 📚 Sources group's ＋ (or the composer's ＋ Sources
chip), it is a thread there as a paper is, its row opening it on its own
card home with its Reader one card away (2026-12-22), and Nova in that
exploration searches only the sources it holds.

```
library/
  LibraryModal.tsx     — the Library: adding at the top, the arrivals, a
                         row per source with Re-chunk (its form under the
                         row) and Remove; picking for an exploration, Add
  AddSourceForm.tsx    — the modal's top: drop or choose PDFs, or a URL
                         (`AddSourceDialog` until v10.7.0)
  ArrivalRow.tsx       — a file or page on its way in: progress, ✕, failure
  LibraryDialog.tsx    — the modal's frame: scrim, card, Esc,
                         `ui/DialogHeader` (Nova with books by its ✕,
                         or over "No sources yet." while empty)
                         over a padded body, on the
                         page's body (a portal); `wide` for the Library
  ReembedNote.tsx      — "embedded with another model", in Settings → Library
  UnavailableNote.tsx  — why nothing can be added (in the Add form)
  work.ts              — the work, as thunks on `store/library`'s `work`:
                         add files / a URL (into an exploration, when
                         picking), cancel one, re-chunk, re-embed, remove
  RechunkForm.tsx      — one source's re-chunk form
  chunking.ts          — strategy/unit names + hints and the size rules,
                         shared with Settings
  sourceRequest.ts     — asking the shell to open (or close) a source, or
                         the Library, from anywhere (`viewerRequest` until
                         2026-12-22)
  sources.css
```

## Sources in explorations; the Library back as a modal (v10.7.0)

The Library had moved into the rail in v10.0.0, a section under the
explorations where each source owned a hidden **space** of chats. Groups
of sources were to come next, and Patrick's question turned it round:
*"it just seems so natural to get rid of the Library altogether and merge
it into Explorations."* His design:

- **The Library stays the one place every source is managed**, a modal
  behind 📚 in the rail's bottom band, as in 9.x, in the house dialog's
  look the v10.0 dialogs had (the tile, the drop zone, the filled button).
  It adds, lists, re-chunks and removes; **it has no Open** (Patrick): a
  source's home features are reached through an exploration.
  **It holds one height** (v10.8.0, Patrick: scroll the list, don't grow
  the modal; 485px, or 85% of the window; the list keeps four rows'
  height, 240px, the body scrolling round it past that): the blurb and the adding stay, and the arrivals and sources
  scroll under them (`.library-scroll`), picking or not.
- **An exploration holds sources the way it holds papers**: a thread per
  source (identity `source:<id>`, an id of its own per exploration,
  `source:<id>#…`; `store/explorations`'s `sourcesAdded`, `sourceLeft`,
  `sourceThreadOf`, `explorationSourceIds`). It's listed under the
  exploration's **📚 Sources** group in the rail (`shell/ThreadList`),
  beside 💬 Chats and 📄 Papers; the group's ＋ opens the Library to pick
  from (`requestLibrary(true)`), each row offering **Add** alone, or once
  added ✓ Added and a ✕ taking it out of that exploration (Re-chunk
  and Remove stay in the rail's Library: beside Add, Remove read as taking
  it out of the exploration, Patrick), and a file uploaded there joins the
  exploration once it lands (`work.ts`'s `into`). A source can be in several explorations; its ⋮ there takes it
  out of that one alone.
- **Nova searches only the exploration's sources** (Patrick): the 📚
  Sources filter under the ask bar (the Library filter before) lists them
  and always sends the checked ones as the scope, `[]` for none
  (`teacher/useSourceScope`); the server reads `[]` as nothing and no
  scope as the whole library, kept only for older callers. With no source
  held there's no filter; a **＋ Sources** chip stands in its place,
  opening the Library to pick (the way in for a New Exploration: adding
  saves it).
- **An exploration with no graph opens its first source's home**, as one
  with papers opens its seed (`App`). How a near-empty exploration should
  look is its own OnePager ticket.
- **The spaces became explorations.** The server's `source_id` column is
  cleared at start (`storage/sessions.py`), so a space saved before is
  listed like any exploration; its old `library` mark is read once into
  the source's thread (`withSourceThread`) and dropped.
- **The work lives in the store** (`store/library`'s `work`, run by
  `work.ts`, since v10.0.0), so it outlives the modal: close it while a
  book embeds and the rail's 📚 keeps its rising letters and an
  "Embedding…" pill (`selectLibraryEmbedding`).

## A source's home and Reader (2026-12-22)

Until 2026-12-22 a PDF source opened in **the library's viewer**
(`SourceViewer`, v9.31.0): a second PDF reader beside the Reader's, with
its own asking (`useSourceView`), its own page box and its own Esc rules.
Patrick asked for a source to be treated like a paper instead, and for the
viewer to go so there's one reader to extend (the OnePager's "A library
source gets a card home" ticket). Now:

- **A source's thread.** An exploration holding a source has one thread of
  it, beside its chats and papers: identity `source:<id>`, the ref the
  Reader's routes read a source by, and an id of its own there
  (`source:<id>#…`, so two explorations' never collide; a space's from
  before v10.7.0 keeps the bare `source:<id>`). See `store/explorations`'s
  `newSourceThread`, `threadSourceId`, `sourceThreadOf`, `withSourceThread`.
  Its place in the PDF, its tool and its course save with the exploration
  like a paper thread's. It's never the active thread (Nova talks in a
  chat); the source stands in front instead (below). A source in several
  explorations has a place and a course in each, and one Skylab folder.
- **Its card home** is `tools/ToolCards` on that thread: the source's title
  and counts, and only the cards that work on a source (the Knowledge
  Graph, the Reader, and Skylab). It had a ✕ until v10.0.0 (Patrick); Esc
  closes it.
- **Its Skylab** (2026-12-22) is the one global Skylab, opened at the
  source's folder, `Library/<source>`, in front of the source
  (`skylab/README.md`). Removing the source leaves the folder.
- **Its Knowledge Graph** (2026-12-22) is `knowledge/KnowledgeNetwork` on
  that thread, a course rooted in the source: its first breakdown reads the
  source's outline, and its lessons and their pictures draw on the source
  alone (`knowledge/README.md`). Its questions carry the library tag marked
  `sourceTool: 'knowledge'`, which tells them from the Reader's.
- **Its Reader** is `reader/Reader` on that thread, in its PDF view alone:
  the contents, zoom and the page box, a highlight's or an ⌥-drag box's
  Explain / Simplify / Chat, answers lighting their passages. What keys on
  a paper (the text, citation cards, criticism notes, an attached PDF, the
  lecture) is left out; its course's concept notes show once it has a
  course. Its asking is the Reader's
  (`askReader`, `useReaderView`), tagged with the source
  (`store/chats`'s `paperTag` gives a source's thread the library tag).
- **Where it opens.** Its row in an exploration's Sources lands on the
  home (`requestSourceHome`), Nova staying in the chat it's in; a
  question's tag opens it where it was left (its Knowledge Graph for a
  course's question, `requestSourceKnowledge`) while the exploration holds
  it. A source taken out, its tag says so and a click adds it back and
  opens it (v10.12.0; it used to add it back without a word), and one
  removed from the library says it has been deleted and has no click
  (`store/chats`'s `tagThread`). A citation in an answer opens, and adds, it
  likewise.
- **Esc goes one step at a time**: in the Reader, a selection, a drawn box,
  a lit passage or an enlarged figure first, then up to the home
  (`Reader`'s `onEscape`); on the home, Esc closes the source. The
  page box's own Esc puts the box back.
- **A web page has no Open** for now (Patrick): how one gets a home is
  staged for later. It stays searchable and citable.

**A question beside a source is tagged with it** (`libraryTag`), so the
chat says which source it was asked beside, and a click on the tag opens
the source again. Until v10.7.0 each source had its own **space** of chats
(2026-12-04/05), never listed, where no tags showed since every question
was about its source; the spaces are explorations now (above).

**An open source stands in front of its exploration** (v9.63.0, Patrick:
*"I was wrong by not allowing Nova in the Viewer to have access to all the
Exploration chats"*). It's `App`'s own state, as Skylab is, and:

- **Nova stays where it is**: in the exploration chat it was in, the source
  in front (`viewInFront`, so the dock follows its own chat over a
  full-screen one, as beside Skylab). A chat row clicked in the rail while a
  source is up becomes the dock's chat and closes the source.
- **Anything else that moves the exploration or thread closes it**, as it
  closes Skylab: the rail, or a paper an answer opens as a thread; moving to
  an exploration with no graph shows its first source instead. A link to a
  place that may already be behind it closes it explicitly
  (`requestSourceClose`), since that changes nothing to watch: a question's
  tag (`store/workspace`'s `openTag`), and a figure's or a place's paper,
  which close Skylab the same way (`requestSkylabClose`). Its thread taken
  away (the ⋮'s Remove) closes it too.
- **Esc on its home closes it**, back to the exploration's view.

Skylab stands in front of an open source, which stays mounted behind it.
**Removing a source from the Library takes it out of every exploration**,
closing it first: `useExplorations`' `dropSource` drops its thread from the
explorations in memory and settles their saves, then the server deletes
the source and rewrites the saved explorations still holding it
(`forget_library_source`). Their chats stay.

**The Reader's routes, by `source:<id>`.** `/api/paper/source:<id>/pdf`,
`pdf-contents` and `pdf-passage` resolve through `services/pdf`'s
`paper_pdf_url` to the library's file, so the pages, the contents (the
outline, else the headings found in the text) and a highlight's words in
reading order are the Reader's own. Nova reads the page in view and as much
of the source as fits, sees a highlighted passage or a box pictured, and
searches the library for the rest.

Verified by `test/reader/Reader.test.tsx` (a source's Reader: its ref, what
it leaves out, its asking and tag, its Esc order, a citation's page, the
page box), `test/reader/useReaderView.test.ts` (the source's view and its
lit answers), `test/tools/ToolCards.test.tsx` (the source's home),
`test/store/threads.test.ts` (the source's thread: added, its id per
exploration, a space read from before, leaving), `test/App.test.tsx`
(opening a source on its home and at a page) and `test/shell/SideBar.test.tsx`
(its row under Sources).

## Design decisions worth knowing

- **A PDF attached to a paper under v9.27.0** (from the Reader's Upload
  PDF) is listed like any other, with "for “*title*”" after its counts.
  Remove detaches it too: the Reader goes back to the paper's own PDF.
  Since v9.30.0 an attachment isn't put in the library: it arrives here
  only from the Reader's **Add to library**, as a plain source.

- **Real progress bars** (browser-milestone addition): the ingest endpoint
  streams `{done, total}` chunks-embedded frames, and each upload row (and
  the URL busy row) renders a determinate bar + percent. Before the first
  progress frame the row reads "reading…" — extraction/chunking happens
  before the bar starts moving.
- **Embedding shows on the rail** (Patrick, 2026-12-17): while anything
  embeds — an upload, a URL, a re-chunk, a re-embed — the 📚 on the rail's
  Library button (open or folded) has letters rising out of it, and the
  open rail's an "Embedding…" pill (`selectLibraryEmbedding`; the busy
  registry's mark until v10.0.0, the rail section's heading v10.0–v10.6).
  See `shell/README.md`.
- **Parallel uploads, capped at 3** (`runPool`, an in-file single-consumer
  helper per the hybrid rule), with per-file progress rows in the modal: successes drop
  out once they land in the library list; **failures linger with
  their messages** until closed with their ✕ (v9.66.0) — the backend's user-facing `SourceError` text
  ("no extractable text — is it scanned?") surfacing exactly where the
  user needs it.
- **Cancel an arriving file** (v9.66.0): each upload is sent with its own
  id (`newIngestId` — not `crypto.randomUUID`, missing over plain http on
  another machine), and its row's **Cancel** posts that id to the server,
  which stops it before its next batch of passages. Nothing is written until
  every passage is embedded, so a cancelled file leaves nothing behind; its
  row goes when its stream says so. A file still waiting its turn in the
  pool never goes up at all. A cancel that lands once the write has begun is
  too late: the stream ends in `done`, and the row **stays, saying it was
  added** (`note`, closed with its ✕), so the UI never claims a cancel that
  didn't happen. Cancel is a ✕ (tooltip "Cancel…") at the status text's
  size, not `.link-btn`'s 14px: the word crowded the row. The same ✕ closes
  a row that stays, which is why a failure reads "failed", not "✕ failed". A
  pasted URL's ingest has the same Cancel.
- **The availability warning** renders off the list response's `available`
  flag — the UI explains a disabled semantic search instead of failing
  mysteriously. (Ingestion genuinely requires embeddings; chat retrieval
  degrades without them.) Since v9.48.0 it says **why**, from the response's
  `unavailable` (`UnavailableNote`): the `sources` add-on isn't installed (the
  command to add it), semantic search is off in Settings (where), the
  embedding model didn't load (which one, and the log), or sqlite-vec didn't.
  Until then it asked "Is the embedding model able to load?" whatever the
  cause. The Add form shows it (the Add dialog v10.0–v10.6). Without the add-on
  an exploration's Sources group isn't shown at all (`setup/readiness`'s `useExtraReady`),
  saying what to install.
- **The source list lives in the store's `library` slice**, and since
  v10.0.0 the work in progress too: every mutation (upload, URL ingest,
  re-chunk, delete) re-loads it through `loadLibrary`, and the modal loads
  it when it opens — so the teacher panel's source-scope picker sees a new
  source the moment it lands instead of after a page reload.
- **Re-chunk, per source** (v9.34.0): each row's tooltip names how the
  source was cut ("Sections · 200 tokens"; nothing for a source from before
  strategies were recorded), and its *Re-chunk* opens `RechunkForm` as a
  line under the row, 9.x's shape in the house fields (in a dialog
  v10.0–v10.6, two by two), starting from that spec — or the library default the list response
  carries as `default_chunking` (kept in the `library` slice as
  `defaultChunking`). The size is a whole number above 0 — a cleared field
  keeps the last one rather than reading as 0 — and in tokens stops at the
  model's budget (`maxTokens`, from the list's `max_tokens`); switching to
  tokens lowers it, and a recorded size above the budget opens lowered.
  Those rules live in `chunking.ts` (`fitSize`, `withUnit`), shared with
  Settings. Submitting streams progress like an upload, under the
  row; success closes it and reloads the list, failure keeps it open
  with the server's message so the user can adjust and retry. One re-chunk
  at a time, and nothing else ingests meanwhile (`locked`) — each is a whole
  book's worth of embedding. The default itself is set in Settings ›
  Library › Chunking, from the same `chunking.ts` words, so the two lists
  can't drift.

- **A library embedded by another model** (v9.37.0): when Settings' model
  isn't the one that filled the library (`embedding.stale` in the list
  response, kept in the `library` slice), a notice names both models and
  offers **Re-embed N passages**, with progress in place and a **Cancel**
  beside it (v9.39.0; the library stays as it was, so a cancel isn't shown as
  a failure). Since v10.0.0 the notice heads Settings → Library, and the
  Library points there. Until then search
  goes by keywords only and the library takes nothing new — upload, URL and
  re-chunk are locked (`selectLibraryLocked`), as the backend would refuse them: two models' vectors
  in one table make search meaningless. Remove still works, and emptying the
  library clears the state (the next upload makes the table for the new
  model).

- **A whole-book figure scan** (v9.64.0): with Settings › Library › Figures
  set to scan the whole book after upload, the server scans a new PDF's pages
  for figures in the background. While it runs, the list response's
  `figure_scans` gives its `{done, total}` pages (kept in the `library` slice
  as `figureScans`), the row's tooltip adds "finding figures, N of M
  pages" and its dots run, and the modal, open or closed (since v10.31.0,
  for the source's Scanning… on the rail), reloads the list every 3 s
  until no scan is left — the only polling here, and only while there's something to
  watch.

## Who uses it / verified

`LibraryModal` is rendered by `App`, opened by the rail's 📚 Library
(`shell/SideBar`) or, picking for the exploration Nova is in, by a
`requestLibrary(true)` from an exploration's Sources ＋ or the composer's
＋ Sources chip. `tsc` strict + oxlint; `test/library/LibraryModal.test.tsx`
covers the list (what a row says, no Open), Remove with the shell told
first, Re-chunk under its row, a stale library, arrivals (files, cancelling
one, a failure, a URL) and picking (Add alone, and an upload joining the
exploration); `test/library/ReembedNote.test.tsx` the re-embed notice and
the Add form's unavailable notes; `test/library/RechunkForm.test.tsx` the
form (edit → submit, the overlap guard, locking) and `describeSpec`.

The Library has had five shapes: a right-hand drawer to v7.8.0, a main-pane
view to v7.32.0, a modal to v10.0.0, a section of the rail to v10.6, and a
modal again, its rows reached from each exploration. Whatever the shape,
the workspace behind it stays mounted and untouched.
