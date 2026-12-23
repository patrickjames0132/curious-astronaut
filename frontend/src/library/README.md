# `src/library`

The library in the rail (v10.0.0; the Library modal, `Sources.tsx`, until
then): the local semantic library Nova searches, listed under Explorations
the way an exploration is — upload PDFs (several at once) or paste a URL
from the heading's ＋, open a source from its row, re-chunk or remove it
from its ⋮. A PDF's row puts it on its own card home, with its Reader one
card away (2026-12-22; the library's viewer from v9.31.0, since gone), and
its caret folds open to its chats.

```
library/
  LibraryRail.tsx      — the rail's section: the heading (📚, what it's
                         doing, ＋; folds, `shell/RailSection`), files on
                         their way in, a row per source
                         with its ⋮, a PDF's chats under its caret
  AddSourceDialog.tsx  — ＋: upload PDFs or paste a URL
  RechunkDialog.tsx    — ⋮ → Re-chunk: `RechunkForm` with its progress
  LibraryDialog.tsx    — the two dialogs' shared frame: scrim, card, Esc,
                         `ui/DialogHeader` over a padded body, on the
                         page's body (a portal: inside the folded rail's
                         popover it opened within it)
  ReembedNote.tsx      — "embedded with another model", in Settings → Library
  UnavailableNote.tsx  — why nothing can be added (in the Add dialog)
  work.ts              — the work, as thunks on `store/library`'s `work`:
                         add files / a URL, cancel one, re-chunk, re-embed,
                         remove
  RechunkForm.tsx      — one source's re-chunk form
  chunking.ts          — strategy/unit names + hints and the size rules,
                         shared with Settings
  sourceRequest.ts     — asking the shell to open (or close) a source, from
                         anywhere (`viewerRequest` until 2026-12-22)
  sources.css
```

## In the rail (v10.0.0)

Patrick: *"the library now lives in the rail under Exploration and out of
the buttons underneath."* It was a 📚 button in the rail's bottom band
opening a modal that did everything. A source already owned a space of
chats (below), which is what an exploration is, so it is now listed the
way one is, and the modal is gone. His decisions:

- **A source's row behaves like an exploration's.** Clicking a PDF opens
  its home with Nova in its chats (`requestSourceSpaceOpen`); its caret
  opens it the same way and folds open to those chats (`shell/ThreadList`
  on its space, in `ui/Fold`). In a space, `ThreadList` talks beside the
  source: a chat opens in Nova's panel (`requestChatOpen`) and the ＋ is
  the dock's `newDockChat`, rather than the full-screen chat an
  exploration's opens. The list shows only for the space Nova is in, as an
  exploration's shows only for the open one. A web page's row has no home
  yet, so it opens the page in the browser.
- **Managing is on the rail.** The heading's ＋ opens the Add dialog; it
  closes once something is on its way, which is a row in the section with
  its percentage, a bar and a ✕, then its failure if it fails. Each row's
  ⋮ holds Re-chunk (a dialog) and Remove, through `shell/SessionRow`'s
  `menu`, in place of an exploration's Rename and Delete. The re-embed
  notice moved to Settings → Library, beside the model setting that makes
  it necessary; the rail says a stale library needs it, with a link there
  (Settings' `at`).
- **Folded, 📚 sits under 🔭** and opens the same popover
  (`shell/RailPopover`, the Explorations one made shared), this section in
  it.
- **The dialogs share one look** (Patrick: the first cut looked
  unfinished), the house dialog's, which Skills wears too
  (`ui/DialogHeader`, `ui/dialog.css`): a header (a tile with ✂ or 📚 in the
  library's parchment, the heading, what it acts on under it, a round ✕),
  one filled button for the thing to do (`.btn-primary`), a quiet outline
  (`.btn-secondary`) and a bare Cancel (`.btn-ghost`), all one height;
  `.field` boxes, a select's chevron drawn inside with room (`.select-wrap`,
  as `ui/pager.css` does), and number boxes without spinners. Re-chunk's four fields sit two by two, the
  strategy's hint under them, the buttons at the foot on the right. Add is
  a drop zone with its Choose PDFs button, then "or a web page" and the URL
  line.
- **The work lives in the store** (`store/library`'s `work`, run by
  `work.ts`): the modal held it in its own state and stayed mounted to keep
  it; now the rows, the two dialogs and Settings' notice are separate
  components, any of them unmounted at any time (the rail folds, the
  popover shuts), so the work runs outside every one of them. The rail's 📚
  reads `selectLibraryEmbedding`, where it read the busy registry's
  `LIBRARY_EMBEDDING_BUSY`, which went.

## A source's home and Reader (2026-12-22)

Until 2026-12-22 a PDF source opened in **the library's viewer**
(`SourceViewer`, v9.31.0): a second PDF reader beside the Reader's, with
its own asking (`useSourceView`), its own page box and its own Esc rules.
Patrick asked for a source to be treated like a paper instead, and for the
viewer to go so there's one reader to extend (the OnePager's "A library
source gets a card home" ticket). Now:

- **A source's thread.** Each source's space (below) holds one thread of
  the source, beside its chats: id and identity `source:<id>`, the ref the
  Reader's routes read a source by (`store/explorations`'s
  `sourceThreadId`, `threadSourceId`, `withSourceThread`). Its place in the
  PDF, its tool and, later, its course save with the space like a paper
  thread's. It's never the space's active thread (that's a chat).
- **Its card home** is `tools/ToolCards` on that thread: the source's title
  and counts, and only the cards that work on a source (the Knowledge
  Graph, the Reader, and Skylab). It had a ✕ until v10.0.0, when the
  source became a place on the rail (Patrick); Esc still closes it.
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
- **Where it opens.** Its row in the rail lands on the home, with Nova
  in the source's chats (`requestSourceSpaceOpen`); a `[Sn, p.N]` citation
  lands in the Reader at its page, its passages or a figure's box lit
  (`requestSourceOpen(id, page, passages, box)`); a question's tag and the
  dock's 📚 pick open it where it was left.
- **Esc goes one step at a time**: in the Reader, a selection, a drawn box,
  a lit passage or an enlarged figure first, then up to the home
  (`Reader`'s `onEscape`); on the home, Esc closes the source. The
  page box's own Esc puts the box back.
- **A web page has no Open** for now (Patrick): how one gets a home is
  staged for later. It stays searchable and citable.

**Each source has its own space** (Patrick, 2026-12-04/05): the library
is global, not one exploration's, so a source's chats shouldn't land in
whichever exploration happens to be open. A **space** is an exploration
marked with its source (`store/explorations`'s `LibrarySpace`), never
listed in the rail: the server keeps it off the list (`saved_sessions`'s
`source_id`). It holds several chats like any exploration, plus the
source's thread. **It's held in memory as soon as the source is shown**
(`shell/useExplorations`'s `loadSpace`: the one in memory, else its save,
`GET /api/sessions/library/<id>`, else a new one), without Nova moving into
it, and saved once it has something in it (a question, or a place read).

**No tags in a space** (Patrick): every question there is about its
source, so `useTurnTags` shows none. Questions are still stamped with the
source (`libraryTag`), which costs nothing and keeps them self-describing.
Asked beside the source into an exploration's chat, the same stamp shows as
the tag it is anywhere else, so the chat says which source it was asked
beside, and a click on it opens the source again.

**An open source stands in front of any exploration** (v9.63.0, Patrick:
*"I was wrong by not allowing Nova in the Viewer to have access to all the
Exploration chats"*). It's `App`'s own state, as Skylab is, and:

- **A citation opening a source leaves Nova where it is** (Patrick's pick):
  in the exploration chat it was in, the source in front (`viewInFront`, so
  the dock follows its own chat over a full-screen one, as beside Skylab).
  Its row in the rail's Library takes Nova into the source's own chats
  instead (v9.65.0 as the Library modal's Open, Patrick: it had landed in
  an untitled exploration).
- **The dock's breadcrumb offers both** (`assistant/DockExplorationPicker`'s
  `library`): since v9.65.0 (Patrick) a 📚 Library section of every
  source's own space, over an Explorations section of the rail's, one
  scroll with sticky headers, and ＋ New exploration below it (only
  explorations are made there). Picking a source, from anywhere, opens it
  with Nova in its chats (`App`'s `openBook`). Moving between them there
  keeps the source up (`App`'s `dockMove`). A chat of the space opened
  from elsewhere (a mention) goes into the space, the source up.
- **Anything else that moves the exploration or thread closes it**, as it
  closes Skylab: the rail, or a paper an answer opens as a thread. A link
  to a place that may already be behind it closes it explicitly
  (`requestSourceClose`), since that changes nothing to watch: a question's
  tag (`store/workspace`'s `openTag`), and a figure's or a place's paper,
  which close Skylab the same way (`requestSkylabClose`).
- **Esc on its home lands where Nova is** (Patrick's pick): in the
  exploration it was moved to, or, from the source's own space, back where
  the space was entered from (`closeSpace`).

Skylab stands in front of an open source, which stays mounted behind it.
**Removing a source removes its space**, closing the source first:
`dropSpace` leaves the space and settles its pending saves, then the server
deletes both.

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
`test/store/threads.test.ts` (the source's thread), `test/App.test.tsx`
(opening a source on its home and at a page) and
`test/library/LibraryRail.test.tsx` (its row).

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
  embeds — an upload, a URL, a re-chunk, a re-embed — the 📚 on the
  Library heading (and the folded rail's) has letters rising out of it and
  "· Embedding…" after the name in the heading's small capitals
  (`selectLibraryEmbedding`; the modal's busy-registry mark until v10.0.0,
  a pill until the polish pass). See `shell/README.md`.
- **Parallel uploads, capped at 3** (`runPool`, an in-file single-consumer
  helper per the hybrid rule), with per-file progress rows in the rail: successes drop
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
  cause. Since v10.0.0 the Add dialog shows it. Without the add-on the
  heading's ＋ is greyed out anyway (`setup/readiness`'s `useExtraReady`),
  saying what to install.
- **The source list lives in the store's `library` slice**, and since
  v10.0.0 the work in progress too: every mutation (upload, URL ingest,
  re-chunk, delete) re-loads it through `loadLibrary`, and the rail loads it
  once on mount — so the teacher panel's source-scope picker sees a new
  source the moment it lands instead of after a page reload.
- **Re-chunk, per source** (v9.34.0): each row's tooltip names how the
  source was cut ("Sections · 200 tokens"; nothing for a source from before
  strategies were recorded), and its ⋮ → *Re-chunk* opens `RechunkForm` in
  a dialog (v10.0.0; under the modal's row before), starting from that spec — or the library default the list response
  carries as `default_chunking` (kept in the `library` slice as
  `defaultChunking`). The size is a whole number above 0 — a cleared field
  keeps the last one rather than reading as 0 — and in tokens stops at the
  model's budget (`maxTokens`, from the list's `max_tokens`); switching to
  tokens lowers it, and a recorded size above the budget opens lowered.
  Those rules live in `chunking.ts` (`fitSize`, `withUnit`), shared with
  Settings. Submitting streams progress like an upload, into the
  dialog; success closes it and reloads the list, failure keeps it open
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
  rail points there. Until then search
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
  pages" and its dots run, and the rail reloads the list every 3 s until no
  scan is left — the only polling here, and only while there's something to
  watch.

## Who uses it / verified

Rendered by `shell/SideBar`: in the open rail's scroller under the
explorations, and in the folded rail's 📚 popover. `tsc` strict + oxlint;
`test/library/LibraryRail.test.tsx` covers the rows (opening a PDF and a web
page, the tooltip, Remove with its space dropped first, the Re-chunk dialog,
a stale library, the figure-scan polling) and arrivals (from the ＋ dialog,
cancelling one, a cancel that came too late, a failure, a URL);
`test/library/ReembedNote.test.tsx` the re-embed notice and the Add
dialog's unavailable notes; `test/library/RechunkForm.test.tsx` the form
(edit → submit, the overlap guard, locking) and `describeSpec`.

The Library had four shapes before the rail: a right-hand drawer to v7.8.0,
a main-pane view to v7.32.0, a modal to v10.0.0 (the same card as
Settings, kept for the two small dialogs as `.library-modal`), and now a
section of the rail. Whatever the shape, the workspace behind it stays
mounted and untouched.
