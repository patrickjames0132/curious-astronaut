# `src/library`

The Library modal (user-facing label "Library" / "Your library" since
2026-07-14; the component keeps its original `Sources` name): manage the
local semantic library the teacher searches — upload PDFs (several at once),
paste a URL, list, open, re-chunk, remove. **Open** puts a PDF source on its
own card home, with its Reader one card away (2026-12-22; the library's
viewer from v9.31.0, since gone).

```
library/
  Sources.tsx       — the modal: upload, paste a URL, the list, Open (PDFs),
                      Re-chunk, Remove
  RechunkForm.tsx   — one source's re-chunk form, opened under its row
  chunking.ts       — strategy/unit names + hints and the size rules,
                      shared with Settings
  sourceRequest.ts  — asking the shell to open (or close) a source, from
                      anywhere (`viewerRequest` until 2026-12-22)
  sources.css
```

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
  Graph, the Reader, and Skylab), with a ✕, since the home is not a place
  on the rail.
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
- **Where it opens.** The Library modal's Open lands on the home, with Nova
  in the source's chats (`requestSourceSpaceOpen`); a `[Sn, p.N]` citation
  lands in the Reader at its page, its passages or a figure's box lit
  (`requestSourceOpen(id, page, passages, box)`); a question's tag and the
  dock's 📚 pick open it where it was left.
- **Esc goes one step at a time**: in the Reader, a selection, a drawn box,
  a lit passage or an enlarged figure first, then up to the home
  (`Reader`'s `onEscape`); on the home, Esc (or ✕) closes the source. The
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
  The Library modal's Open takes Nova into the source's own chats instead
  (v9.65.0, Patrick: it had landed in an untitled exploration).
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
- **✕ or Esc on its home lands where Nova is** (Patrick's pick): in the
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
`test/library/Sources.test.tsx` (the modal's Open).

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
  embeds — an upload, a URL, a re-chunk, a re-embed — the modal holds
  `LIBRARY_EMBEDDING_BUSY` in the busy registry (`tools/busy.ts`), so the
  rail's Library item says so with the modal closed (it stays mounted when
  closed, so its state outlives it). See `shell/README.md`.
- **Parallel uploads, capped at 3** (`runPool`, an in-file single-consumer
  helper per the hybrid rule), with per-file progress rows: successes drop
  out once they land in the library list below; **failures linger with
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
  cause. Without the add-on the rail's 📚 is greyed out anyway
  (`setup/readiness`'s `useExtraReady`), so the modal can't be opened.
- Upload/ingest progress state is modal-local (`useState` where it's used),
  but **the source list lives in the store's `library` slice**: every
  mutation here (upload, URL ingest, delete) re-loads it through
  `loadLibrary`, and the modal re-loads on open — so the teacher panel's
  source-scope picker sees a new source the moment it lands instead of
  after a page reload.
- **Re-chunk, per source** (v9.34.0): each row's sub-line names how the
  source was cut ("Sections · 200 tokens"; nothing for a source from before
  strategies were recorded), and *Re-chunk* opens `RechunkForm` under the
  row, starting from that spec — or the library default the list response
  carries as `default_chunking` (kept in the `library` slice as
  `defaultChunking`). The size is a whole number above 0 — a cleared field
  keeps the last one rather than reading as 0 — and in tokens stops at the
  model's budget (`maxTokens`, from the list's `max_tokens`); switching to
  tokens lowers it, and a recorded size above the budget opens lowered.
  Those rules live in `chunking.ts` (`fitSize`, `withUnit`), shared with
  Settings. Submitting streams progress like an upload, into the
  row; success closes the form and reloads the list, failure keeps it open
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
  a failure). Until then search
  goes by keywords only and the modal takes nothing new — upload, URL and
  re-chunk are locked, as the backend would refuse them: two models' vectors
  in one table make search meaningless. Remove still works, and emptying the
  library clears the state (the next upload makes the table for the new
  model).

- **A whole-book figure scan** (v9.64.0): with Settings › Library › Figures
  set to scan the whole book after upload, the server scans a new PDF's pages
  for figures in the background. While it runs, the list response's
  `figure_scans` gives its `{done, total}` pages (kept in the `library` slice
  as `figureScans`), the row adds "finding figures, N of M pages", and the
  open modal reloads the list every 3 s until no scan is left — the only
  polling here, and only while there's something to watch.

## Who uses it / verified

Rendered by the shell behind the header's 📚 toggle. `tsc` strict +
oxlint; `test/library/RechunkForm.test.tsx` covers the form (edit → submit,
the overlap guard, locking) and `describeSpec`; upload progress and
failure-lingering are browser-milestone items.


## A modal (v7.32.0)

The Library is a centred dialog over the workspace, the same shell as
Settings (`.library-backdrop` / `.library-modal` in `sources.css` mirror
`settings.css`'s scrim and card; only the size differs, this being one
column). It has had three shapes: a right-hand drawer to v7.8.0, then a
**main-pane view** the rail switched to — the drawer's 400px was too narrow
for a growing list, and the view hid the workspace, which the `variant` prop
let the tour keep staging as a drawer — and now the modal, because the rail's
two management entries, Library and Settings, should open the same kind of
thing, and a full-pane detour for a list-and-upload form was more page than
the job needed. The `variant` prop and the `ShellView` state that drove the
pane went with it.

Whatever the wrapper, the workspace behind it stays **mounted** and untouched.
Visiting the library is a detour, not a teardown: unmounting would cost the
graph and the conversation, which is the same reasoning that keeps `Teacher`
at one position in the tree.
