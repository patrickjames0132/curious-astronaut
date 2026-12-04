# `src/skylab`

**Skylab** (v9.17.0, stage 1 of the Lab in `OnePager.md`): one global place
for the reader's notes, as plain Markdown files in a folder on their own disk,
with a folder per exploration and a subfolder per paper. **Since v9.19.0
(stage 2) it holds notebooks too**: Python cells that run, beside Markdown,
saved as `.ipynb` (`notebook/`, which has its own README). The backend half is
`services/skylab/` (its README holds the files-layer decisions: containment,
the ownership markers, conflicts, the Trash).

```
skylab/
  Skylab.tsx     — the view: header, file tree on the left, the open note
                   on the right; owns the tree, the selection and the
                   actions
  FileTree.tsx   — the rows: fold, open, + note, ⋮ (new folder, rename,
                   delete, to the system Trash)
  NoteEditor.tsx — one note: CodeMirror 6, the KaTeX preview, and the
                   "changed on disk" banner
  useAutosave.ts — saving a file a moment after each change, never over an
                   edit made elsewhere; shared by notes and notebooks
                   (v9.19.0, lifted out of NoteEditor)
  notebook/      — the notebook (v9.19.0): cells, kernel, outputs, .ipynb
  SkylabIcon.tsx — the beaker, shared by the rail, the card and the header
  paths.ts       — pure rules over workspace-relative paths
  onScreen.ts    — the file on screen, for Nova (v9.21.0)
  useSkylabView.ts — what Skylab lends Nova, and askSkylab (v9.21.0)
  openRequest.ts — asking the shell to open Skylab at a file (v9.21.0)
  skylab.css     — the view, and the rail beaker's glow
```

## Two ways in, one Skylab

Workshopped with Patrick from 2026-11-03 to 2026-12-02. Skylab is **global**:
it sits beside Library and Settings, not under any one exploration.

- **The rail's beaker** (`shell/SideBar`, in the bottom group above Library)
  opens Skylab at the top, or closes it again.
- **The Skylab card on a paper's card home** (`tools/ToolCards`, the fifth
  card) is a doorway, not a tool. It has no `ThreadTool`, and the thread stays
  on its cards. `App.tsx` asks `/api/skylab/locate` for this exploration's
  folder for this paper, which is made the first time, then opens Skylab
  there (`at`). An exploration not yet saved has no id to own a folder by,
  so the card opens Skylab at the top instead.

**A full-page view, not a modal.** An editor and a tree need the whole page.
`App.tsx` renders `<Skylab>` in `shell-main` and hides the workspace
(`.shell-body[hidden]`) rather than unmounting it, so the graph, the chat and
Nova keep running underneath and **closing Skylab lands exactly where the
reader was**. Going to another exploration or thread from the rail, or
starting a new one, closes it: the reader asked to see that. There's no Nova
dock in Skylab yet.

**The neon purple** is `--skylab-ink` (index.css, per theme: `#c77dff` on dark,
`#7b2cbf` on light, 6.9:1 on white). The glow is the same ink, blurred: a
`drop-shadow` on the beaker in the rail and the header, and a resting
`box-shadow` on the card, which brightens on hover. The card's resting glow
(Patrick: "a nice neon purple that glows") went to every card on the card
home at review, each in its own accent (`tools/README.md`).

## Nova beside Skylab (v9.21.0, stage 4)

Settled with Patrick on 2026-12-03, all three of his picks:
- **The exploration's chats.** Nova talks in the same chats as everywhere
  else, its questions tagged **`<file> › Skylab`**; a click on the tag
  reopens Skylab at the file.
- **A preview before Replace.** The change shows line by line before
  anything is replaced.
- **Notes too.** Nova works beside a note as well as a notebook.

And two more from his first browser test of it:
- **A mode for Nova's edits** (Settings › General › *Nova's edits in
  Skylab*, `skylab.nova_edits`): **Ask first** (the default) shows every
  change, Insert included, and makes it on a click; **Automatic** makes a
  finished answer's changes itself, with an Undo under each block. Neither
  ever runs a cell. Stage 5 grows this into the three run modes.
- **The paper first.** Nova was reading the paper (its answers cited the
  sections) but showed only its web and library searches, and ran them every
  time. The answer now opens with a **📖 Read *paper*** step, the framing
  tells it the paper is its source and searching is the exception, and the
  paper card sends the arXiv id (`documentRef`) so it reads the structured
  text with its equations, not the PDF.

How it fits together:
- **Nova docks beside Skylab.** The shell puts Skylab inside the body, in
  front of the paper's surface, which stays mounted behind it, hidden, so
  Nova stays where it is and docks beside it like any view (right, bottom or
  floating). While it's closed, its astronaut floats over the note area.
- **The file on screen** is registered by its editor (`onScreen`): its
  path, its text as it stands (unsaved edits included), and for a notebook
  the cell in focus and the edits an answer can make. `useSkylabView` reads
  it, and `askSkylab` sends the file, its text and the focused cell to the
  backend's `skylab` view, which adds the paper the file's folder belongs to.
- **Code in an answer** about the notebook on screen (`notebook/CodeActions`)
  offers **Insert as new cell** and **Replace cell n**. Nova labels each
  fence with where it goes (` ```python cell=3 `, ` ```python new `;
  `notebook/novaEdits` reads it); a fence that names no cell aims at the
  cell the question was asked from (the tag's `cellId`), and new cells go
  after it. Both show the change line by line first (`notebook/diff`) and
  change nothing until confirmed; a change made offers its **Undo**
  (in memory, this session). Nothing ever runs.
- **Notes get the same** (his next test: Nova wrote good notes but couldn't
  put them in the note). A Markdown block in an answer beside a note offers
  **Add to note** and **Replace note**, the fence's label (`markdown
  append`, `markdown note`) putting its own first; an addition previews just
  what's added. The note editor writes them through CodeMirror, so they save
  like typing and Cmd-Z takes them back too; the Undo under the block only
  acts while the note is as the change left it.
- **Automatic** (`applyIfAutomatic`): when an answer ends whole (never a
  failed or stopped one: `streamAnswer`'s `onCompleted`) and the setting
  says so, its labelled blocks are made into the notebook at once, cells
  found by number before any insert shifts them; a note takes its
  whole-note replacement first, then each addition in order. Only while that notebook
  is still on screen; otherwise the buttons stay.
- **Fix with Nova**, under any error output, focuses the failing cell, opens
  the dock and asks why it failed, so its answer's Replace aims at that cell.

## The tree

Folders come first, then files, case-insensitively, as the backend sends
them. **Clicking a folder closes the open note**, back to that folder's
"+ New Note" page, and **clicking the open note again closes it**, selecting
its folder (Patrick, v9.17.1: the editor was a dead end). The page's button
says just **+ New Note**; the folder it goes in is its tooltip, since a
paper's title made the button run the width of the page. A note shows without its `.md`. Other files are listed but greyed out,
because stage 1 opens notes only. Selecting a folder, or a note inside it,
makes it **where + Note and + Folder put things** (`targetFolder`). A new note
or folder opens straight into a rename, so it gets a real name. The note
editor doesn't steal the focus from that rename.

Rename is in place, like the rail's rows (Enter or blur commits, Esc
abandons). Renaming a folder carries the selection, the unfolded folders and
the open note along with it (`movedPath`). **🗑 Delete acts at once**, like
the rail's own Delete, and sends the item to the system Trash rather than
deleting it for good (its tooltip says so), so a slip can be put back. Two
confirmations were tried at review, a sentence with two buttons and then the
row itself turned into Trash / ✕, and Patrick found both awkward. **A
confirmation is a OnePager ticket for the whole app** (explorations, threads
and Skylab alike), not a Skylab one-off.

**Drag a row onto a folder to move it there** (v9.18.0), or onto the tree's
empty space for the top level. The folder a drop would land in glows purple
(`.drop-target`); dropping on a file lands in that file's folder; holding
over a closed folder for `SPRING_OPEN_MS` (600ms) opens it. Skylab owns the
drag's state (`dragging`, `dropTarget`), and `canDrop` refuses a row's own
folder and a folder going inside itself, so neither ever lights. As with a
rename, the open note follows its file, and a save still waiting goes first.
The backend's `move` refuses a name already taken in the destination.

**The tree's panel resizes and folds** (v9.20.1, Patrick). Drag its right
edge, as with the app's other side panels: `ui/useResizablePanel` with
`side: 'left'`, 200–560px, and at most 45% of the window, the width
remembered. **«** at its foot folds it to a 34px strip whose **»** opens it
again. Dragging well past the floor folds it too, and dragging the strip
outward reopens it, as the app's left rail does. « sits at the open panel's
right end, by the edge it folds toward; » centres in the strip. It opens at
340px by default. Open or folded is
remembered. **Folding and opening animate**: it's one panel whose width
eases between open and its strip, with the docked panels' timing
(`--motion-panel`). Its contents ride in an inner layer that keeps the open
width (`.skylab-side-inner`), so they're clipped away rather than reflowed
mid-motion, and they fade as they go (`inert` while folded). There's no
animation mid-drag, so the edge tracks the pointer, and none under reduced
motion. The new-item buttons are **+ and an icon** (the tree's own page,
notebook and folder) with the word beside them, and the words drop away
below 330px of panel (a container query), so a narrow panel never wraps "+"
over "Note" (the bug that started this). The cutoff was 300px until "+ Folder"
was clipped just above it. The buttons may also shrink, their words trimming
to "…", so nothing is cut off at the edge if a font runs wider than the
cutoff assumes.

The tree is re-read after every change and **whenever the window regains
focus**, so notes made or moved in Finder show up on return. A refusal from
the server (a name taken, a note gone) shows in the header.

## The note

- **CodeMirror 6**, chosen over a plain textarea because stage 2's code
  cells need it anyway. The editor has history, the default keymap with Tab
  indenting, Markdown highlighting in the app's own colours (`NOTE_HIGHLIGHT`,
  via CSS variables, so it follows the theme), and line wrapping.
- **The preview is the chat's own Markdown**: `react-markdown` with GFM,
  `remark-math` + `rehype-katex`, through `notation/prepareMath`, in the
  shared `.md` styles. So `$x^2$` reads the same here as in Nova's answers.
  **Preview** in the header hides or shows it, remembered in localStorage.
  Below 900px it stacks under the note.
- **Autosave**: `SAVE_DELAY_MS` (700ms) after the last keystroke. The status
  line says Editing…, Saving…, Saved, Couldn't save (with the reason on
  hover) or Changed on disk.
- **It never clobbers an edit made elsewhere.** Every save names the
  version the note was read at: its modification time, kept as the string
  the server sent. As a number it was rounded (19 digits, past 2^53), and
  every save was a false conflict (`docs/bugs.md`). If the file changed since,
  because another editor or a sync client touched it, the server answers 409
  and a banner offers **Keep this version** (save again, naming the time on
  disk) or **Load the one on disk**. Autosave waits while the banner is up.
- **Leaving a note sends a save still waiting** (unmount). Skylab calls the
  editor's `flush()` before renaming the open note or a folder above it, so
  the save can't land under the old path and resurrect it, and `discard()`
  before trashing it, for the same reason.

## Help surfaces

`tour/steps.ts` has a **SKYLAB_TOUR** (the tree, the note, where the files
are), auto-run on the first open under `TOUR_KEYS.skylab`. The home tour has
a rail stop for the beaker, and the cards tour and the Help stop name the
card. The tooltips on the rail item, the card, the header's folder path and
the row controls describe what each does.

## Verified by

`test/skylab/`: `paths.test.ts` covers the pure rules. `Skylab.test.tsx` (the
editor stubbed) covers opening at a paper's folder, opening notes but not
other files, a new note in the selected folder, Delete, a rename
carrying the open note, a refusal in the header, and closing.
`NoteEditor.test.tsx` runs real CodeMirror in jsdom: loading and the KaTeX
preview, the delayed save naming the read time, the conflict banner's two
answers, the save on the way out, and a note that's gone.
`test/tools/ToolCards.test.tsx` covers the card's doorway.
