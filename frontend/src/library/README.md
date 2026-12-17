# `src/library`

The Library modal (user-facing label "Library" / "Your library" since
2026-07-14; the component keeps its original `Sources` name): manage the
local semantic library the teacher searches — upload PDFs (several at once),
paste a URL, list, open, re-chunk, remove. And since v9.31.0 the library's viewer, a
source's PDF read in the app.

```
library/
  Sources.tsx       — the modal: upload, paste a URL, the list, Open,
                      Re-chunk, Remove
  SourceViewer.tsx  — the viewer: a library PDF, its contents, zoom, and a
                      highlight's Explain / Simplify / Chat (v9.31.0), or
                      an ⌥-drag box's (v9.40.0)
  RechunkForm.tsx   — one source's re-chunk form, opened under its row
  chunking.ts       — strategy/unit names + hints and the size rules,
                      shared with Settings
  useSourceView.ts  — what the viewer lends Nova: the source on screen, the
                      page in view, its asking (`askSource`) and its tag
  viewerRequest.ts  — asking the shell to open the viewer, from anywhere
  sources.css, viewer.css
```

## The viewer (v9.31.0)

Stage 2 of the OnePager's "Read any PDF or web page" plan. **Open** on a
library row:

- **A PDF** opens the viewer, one attached to a paper under v9.27.0 too
  (Patrick, 2026-12-05: the library reads its own sources, rather than
  jumping into some exploration's Reader).
- **A web page** opens in a new tab, until stage 3 gives it a reading view.

**Each source has its own space** (Patrick, 2026-12-04/05): the library
is global, not one exploration's, so a source's chats shouldn't land in
whichever exploration happens to be open. A **space** is an exploration
marked with its source (`store/explorations`'s `LibrarySpace`), never
listed in the rail: the server keeps it off the list (`saved_sessions`'s
`source_id`). It holds several chats like any exploration, and is made on
the first time Nova moves into it and saved with its first question.

**The bottom bar is the Reader's capsule**: zoom, then behind the same thin
line the page in view, `12 / 340`. Typing a page and pressing Enter goes
straight there (Patrick: no scroll for this one), clamped to the PDF's
pages; Esc puts the box back rather than closing the viewer.

**A chat's `[Sn, p.N]` citation opens the viewer at its page** (Patrick),
in whichever exploration it was cited: `requestSourceOpen(id, page)`, which
`App` turns into the viewer's `goTo`. Over pages already on screen it
scrolls smoothly; into a PDF still opening it goes straight there.
Since v9.61.0 the ask can carry passages too (`requestSourceOpen(id, page,
passages)`: a search chip's passage, or the passages a citation's turn found
on its page), which `App` lights once the viewer is open, through
`store/highlight`'s `passagesLit` as quotes, so the viewer finds them in the
PDF and glides on to the first, in the Reader's red, as it lights an
answer's quotes. Esc or a new highlight lets them go. Since v9.67.0 it can
carry a figure's **box** instead (`requestSourceOpen(id, page, undefined,
box)`: a library figure Nova showed), lit as a place, the way a box drawn
and asked about is (`figures/README.md`).

**No tags in a space** (Patrick): every question there is about its
source, so `useTurnTags` shows none. Questions are still stamped with the
source (`libraryTag`), which costs nothing and keeps them self-describing.
Asked from the viewer into an exploration's chat, the same stamp shows as
the tag it is anywhere else, so the chat says which book it was asked
beside, and a click on it opens the book again.

**The viewer stands in front of any exploration** (v9.63.0, Patrick: *"I
was wrong by not allowing Nova in the Viewer to have access to all the
Exploration chats"*). From v9.31.0 the viewer *was* the source's space on
screen: Open made the space the active exploration, and `App` showed the
viewer while it was one, so Nova beside a book could reach the book's chats
alone. Now the viewer is `App`'s own state, as Skylab is, and:

- **A citation opening a source leaves Nova where it is** (Patrick's pick):
  in the exploration chat it was in, the viewer in front (`viewInFront`, so
  the dock follows its own chat over a full-screen one, as beside Skylab).
  The Library modal's Open takes Nova into the source's own chats instead
  (v9.65.0, Patrick: it had landed in an untitled exploration): its
  `requestSourceSpaceOpen` carries `intoSpace`.
- **The dock's breadcrumb offers both** (`assistant/DockExplorationPicker`'s
  `library`): since v9.65.0 (Patrick) a 📚 Library section of every
  source's own space, over an Explorations section of the rail's, one
  scroll with sticky headers, and ＋ New exploration below it (only
  explorations are made there). Picking a source, from anywhere, opens it
  in the viewer with Nova in its chats (`App`'s `openBook`); v9.63.0 had
  listed just the source on screen, pinned, and only beside the viewer. Moving between them there
  keeps the viewer up (`App`'s `dockMove`); the book's space is opened by
  `shell/useExplorations`'s `openSpace` (the one in memory, else its save,
  `GET /api/sessions/library/<id>`, else a new one) and never joins the
  rail. A chat of the space opened from elsewhere (a mention) goes into the
  space, the viewer up.
- **Anything else that moves the exploration or thread closes it**, as it
  closes Skylab: the rail, or a paper an answer opens as a thread. A link
  to a place that may already be behind it closes it explicitly
  (`requestViewerClose`), since that changes nothing to watch: a question's
  tag (`store/workspace`'s `openTag`, Patrick: it "doesn't exit the
  viewer"), and a figure's or a place's paper, which close Skylab the same
  way (`requestSkylabClose`).
- **✕ or Esc lands where Nova is** (Patrick's pick): in the exploration it
  was moved to, or, from the book's own space, back where the space was
  entered from (`closeSpace`).

Skylab stands in front of the viewer, which stays mounted behind it.
**Removing a source removes its space**, closing its viewer first:
`dropSpace` leaves the space and settles its pending saves, then the server
deletes both.

**The Reader's PDF view without the paper.** The source is read through the
Reader's own routes as `source:<id>` (`/api/paper/source:<id>/pdf`,
`pdf-contents`, `pdf-passage`), which `services/pdf`'s `paper_pdf_url`
resolves to the library's file, so the pages, the contents (the outline,
else the headings found in the text) and a highlight's words in reading
order are the Reader's. A highlight's **Explain** and **Simplify** ask
Nova at once, **Chat** attaches the passage to its bar, all through
`useSourceView`: the `reader` view, the page in view as its section, so
Nova reads the page and as much of the source as fits, sees a highlighted
passage pictured, and searches the library for the rest. **⌥-drag boxes
joined in v9.40.0** (Patrick), the Reader's own (`reader/useBoxDraw`): a
box over an equation, a figure or a table has its words read at once
(`pdf-passage` with `places`), and its Explain, Simplify or Chat sends the
place along, so the server crops it from the book and Nova sees it; a box
with no words is quoted as `BOXED_AREA` ("the boxed area, pictured"), and
the controls' ⓘ teaches it, as the Reader's does. **Answers light their
passage on the page** in the same change (Patrick), the Reader's way: the
passage a highlight or a box asked about (its places), else the answer's
quotes, lit when the answer finishes and lit and gone to when it's clicked
(`assistant/useAnswerPassages`, keyed `source:<id>` in `store/highlight`,
drawn by `reader/usePdfPassages`). Only the answers to questions asked
beside this source light anything. **Esc lets go of one thing at a time**:
the contents, then a drawn box, then the lit passage, then the viewer. It
is read from a ref in the window's capture phase, because a real keypress
runs React between listeners: the first fix read the box's state in a
later listener, saw it already gone, and closed the viewer with it
(jsdom's synchronous dispatch couldn't show that). Left out because they
key on a paper: citation cards, Knowledge Graph and criticism notes, and
the lecture.

Verified by `test/library/` (the viewer with pdf.js stubbed, its asking
and tag, a box's place, a lit answer's place and the Esc order, the
modal's Open).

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
