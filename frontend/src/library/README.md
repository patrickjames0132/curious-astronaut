# `src/library`

The Library modal (user-facing label "Library" / "Your library" since
2026-07-14; the component keeps its original `Sources` name): manage the
local semantic library the teacher searches — upload PDFs (several at once),
paste a URL, list, open, remove. And since v9.28.0 the library's viewer, a
source's PDF read in the app.

```
library/
  Sources.tsx       — the modal: upload, paste a URL, the list, Open, Remove
  SourceViewer.tsx  — the viewer: a library PDF, its contents, zoom, and a
                      highlight's Explain / Simplify / Chat (v9.28.0)
  useSourceView.ts  — what the viewer lends Nova: the source on screen, the
                      page in view, its asking (`askSource`) and its tag
  viewerRequest.ts  — asking the shell to open the viewer, from anywhere
  sources.css, viewer.css
```

## The viewer (v9.28.0)

Stage 2 of the OnePager's "Read any PDF or web page" plan. **Open** on a
library row:

- **A PDF** opens the viewer, one attached to a paper under v9.27.0 too
  (Patrick, 2026-12-05: the library reads its own sources, rather than
  jumping into some exploration's Reader).
- **A web page** opens in a new tab, until stage 3 gives it a reading view.

**Not a thread** (Patrick, 2026-12-04): the library is global, not one
exploration's, so the viewer stands in the shell's body in front of
whatever is open, as Skylab does, with Nova docked beside it. Going to
another thread, tool or exploration, or opening Skylab, closes it.

**The Reader's PDF view without the paper.** The source is read through the
Reader's own routes as `source:<id>` (`/api/paper/source:<id>/pdf`,
`pdf-contents`, `pdf-passage`), which `services/pdf`'s `paper_pdf_url`
resolves to the library's file, so the pages, the contents (the outline,
else the headings found in the text) and a highlight's words in reading
order are the Reader's. A highlight's **Explain** and **Simplify** ask
Nova at once, **Chat** attaches the passage to its bar, all through
`useSourceView`: the `reader` view, the page in view as its section, so
Nova reads the page and as much of the source as fits, sees a highlighted
passage pictured, and searches the library for the rest. Left out because
they key on a paper: citation cards, Knowledge Graph and criticism notes,
the lecture, ⌥-drag boxes and answers lighting their passages (both
possible later, through the same routes).

Verified by `test/library/` (the viewer with pdf.js stubbed, its asking
and tag, the modal's Open).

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
- **Parallel uploads, capped at 3** (`runPool`, an in-file single-consumer
  helper per the hybrid rule), with per-file progress rows: successes drop
  out once they land in the library list below; **failures linger with
  their messages** — the backend's user-facing `SourceError` text
  ("no extractable text — is it scanned?") surfacing exactly where the
  user needs it.
- **The availability warning** renders off the list response's `available`
  flag — the UI explains a disabled semantic search instead of failing
  mysteriously. (Ingestion genuinely requires embeddings; chat retrieval
  degrades without them.)
- Upload/ingest progress state is modal-local (`useState` where it's used),
  but **the source list lives in the store's `library` slice**: every
  mutation here (upload, URL ingest, delete) re-loads it through
  `loadLibrary`, and the modal re-loads on open — so the teacher panel's
  source-scope picker sees a new source the moment it lands instead of
  after a page reload.

## Who uses it / verified

Rendered by the shell behind the header's 📚 toggle. `tsc` strict +
oxlint; upload progress and failure-lingering are browser-milestone items.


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
