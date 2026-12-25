# `src/skylab/notebook`

**Skylab's notebook** (v9.19.0, the Lab's stage 2): Python cells that run
beside Markdown cells, saved as an `.ipynb` in the reader's Skylab folder. It's
our own UI over a real Jupyter kernel, with nothing of JupyterLab's. The
backend half is `services/skylab/` (`kernels.py`, `environment.py`); its
README covers the kernel side.

```
notebook/
  NotebookEditor.tsx — the notebook on screen: a view of its session, with
                       the header's actions and banners
  session.ts         — the notebook apart from its view: cells, kernel,
                       run queue and saving, kept until the page closes, so
                       a run outlives the view (stage 5, step 2)
  Cell.tsx           — one cell: its CodeMirror, run count, tools, outputs
  BroomGlyph.tsx     — the broom: clear a cell's output
  icons.tsx          — the header's other line icons: </>, M↓, open
  Outputs.tsx        — a code cell's outputs, HTML sandboxed, an embedded
                       video in a player of the app's own
  statusUnderActions.ts — "Saved" under the buttons' right end when the
                       header wraps (v9.41.0)
  history.ts         — Undo and Redo, the whole notebook's (pure; v9.25.0)
  intelligence.ts    — squiggles, completions and hover docs as CodeMirror
                       pieces (v9.20.0)
  CodeActions.tsx    — under a block of Nova's answer: its proposal's
                       Accept / Reject / Undo, or Insert and Replace (Add
                       to note, Replace note) to propose it (v9.21.0)
  diff.ts            — the line diff a proposal shows (v9.21.0)
  novaEdits.ts       — reading an answer's blocks: a fence's target
                       (cell=3, new; a note's append, note) and a cell's
                       kind, code or Markdown (v9.21.0)
  model.ts           — reading and writing .ipynb (pure)
  ansi.ts            — a traceback's ANSI colours as styled runs (pure)
  notebook.css
```

## Why it's built this way

Settled with Patrick on 2026-12-03, after stage 2's spike (the OnePager's
Skylab entry has the numbers):

- **Jupyter's engine, our UI.** A JupyterLab iframe was rejected as heavy and
  foreign. The kernel is a real `ipykernel`, so everything Python can do, a
  notebook can.
- **The browser only talks to our Flask app.** A cell runs on a POST and its
  output streams back over SSE (`api/skylab.ts`'s `runSkylabCell`, through the
  shared `readSSE`), the pattern Nova's answers already use. There's no
  second server, port, token or websocket.
- **One kernel per notebook, kept until the page closes.** Opening a notebook
  starts its kernel, in the notebook's own folder, so relative paths work.
  Since stage 5's step 2 closing the notebook doesn't stop it (Patrick,
  2026-12-10, as in Jupyter: a model trained while the reader was elsewhere
  is still there on return); closing the page does (`pagehide`, with a
  `keepalive` fetch), and so does sending the notebook to the Trash. Until
  then, each notebook opened this page-load keeps one Python process.
- **The kernel may run on a Jupyter server** (stage 7, v10.18.0), set in
  Settings → Skylab. The browser doesn't change: it still talks only to our
  app, which talks to the server. `GET /api/skylab/python` then answers
  `ready` (with the server's host), so nothing is built here. A kernel the
  server stops (culled as idle, say) ends its waiting cell, and the next
  run's 404 starts a fresh one with the same notice as after an app restart.
  The header says where it runs, beside the kernel's chip: "On this
  device", or "On host:port" in the Lab's colour. The session records the
  server from the status it asked just before starting (`kernelServer`), so
  a kernel already running keeps its label when Settings change, as it
  keeps its place.

## The session: runs that outlive the view (stage 5, step 2)

Until step 2 the cells, the kernel, the queue and the autosave were
`NotebookEditor`'s own state, so closing Skylab or opening another file
unmounted them: the queue stopped, the kernel shut down, and Nova's runs and
edits had nowhere to land. Patrick's pinned ask (2026-12-07), a "Running"
spinner on Skylab's card, needed the opposite, and so did Nova's runs.

- **`session.ts` holds one `NotebookSession` per path**, made when the
  notebook is first opened (`notebookSession`) and kept until the page
  closes or the Trash takes it (`closeNotebookSessions`). The editor is a
  view: `useNotebookSession` gives it the session and its state
  (`useSyncExternalStore`), and every change goes through the session's
  `updateCells`, which commits at once and saves.
- **Saving needs no component.** `useAutosave`'s logic became the
  `Autosaver` class (`../useAutosave.ts`), which the session owns; a note's
  editor uses it through the same `useAutosave` hook as before. Outputs
  that stream with no view open save as they always did.
- **Reopening reads the disk again**, as opening always did, unless a run is
  still going or a change still waits to save (`session.open`): then memory
  is newer, and the notebook shows as it stands, with what streamed
  meanwhile.
- **Nova's runs and edits land in the session**, on screen or not
  (`useSkylabView`'s `showNovaRun` and `applyNovaEdit` call
  `existingSession(path).novaCells`).
- **A run in flight holds `skylab:<path>`** in `tools/busy` (the reader's
  queue or a run of Nova's; and `askSkylab` holds it for a whole Autonomous
  answer, since Nova may edit or run at any moment of it — Patrick, at
  review: nothing spun while Nova worked between cells), which Skylab's card reads through
  `../useSkylabRunning`. The key has no trailing `:` because the card lists
  the keys and matches each path to its paper, rather than asking about a
  prefix.
- **A rename or a move carries the session** (`moveNotebookSessions`, from
  Skylab's `followed`; the waiting saves go first, `flushNotebookSessions`),
  kernel and all.
- **The review of an Autonomous answer** (step 4) is the session's too:
  `beginNovaAnswer` holds the notebook busy for the answer and hides the
  review until it ends; `autonomousCells` records each cell's state before
  the answer first touched it; `keepAll` forgets that, `revertAll` puts it
  back (one Undo step) and raises `kernelAhead` when Nova had run cells.
  See `../README.md`, "Keep all / Revert all".

## The notebooks' Python

Kernels run in a Python environment of their own, never the app's (a
`%pip install` in a cell can't break the app). Until it exists, opening a
notebook **builds it automatically**: opening one is the intent, and the
banner says so ("about a minute; it only happens once"). The notebook polls
`GET /api/skylab/python` every `SETUP_POLL_MS` until it's ready, then starts
the kernel. A failed build shows its reason with **Try again**. On an install
without the `lab` extra, the notebook says exactly what to install, and cells
can still be written and saved.

## Running

- **Shift+Enter** runs the cell and moves on, adding a code cell after the
  last one. **Cmd/Ctrl+Enter** runs it in place. ▶ in the gutter runs it, and
  **Run all** runs every code cell top to bottom. On a Markdown cell, the
  same keys render it.
- **One cell at a time, through a queue.** A cell's outputs clear when it
  starts and fill in as they stream. Its count reads `[*]` while it runs and
  `[…]` while it waits. Outputs join the way Jupyter's do (stdout after
  stdout is one block), and `clear_output(wait=True)` clears on the next
  output, so animations work.
- **An error stops the queue**, and **Interrupt** empties it, as in Jupyter.
  **Restart** clears the variables but keeps the cells and outputs.
- **Clearing output** (Patrick, at v9.19.0's review): a broom in a code
  cell's tools clears that cell's outputs and run count, and **Clear
  outputs** in the header clears every cell's. The kernel keeps its
  variables, and the cleared notebook saves like any edit. The broom is
  `BroomGlyph`, the second attempt (v9.20.0, from Patrick's reference): drawn
  upright on the 24-unit icon grid and turned 45°. The first, freehand on a
  16-unit grid, read oddly and stood in as the 🧹 emoji for v9.19.0. Delete
  is the app's line trash can (`ui/ClearGlyph`). The type picker fits the
  option it shows (CSS `field-sizing`, with a width worked out from the label
  where a browser lacks it), not its longest.
- **Nova's runs show the same way** (v9.36.0): `showRun` is the one place a
  run's events land in a cell, shared by `runOne` and `novaRun`, both the
  session's now (see `../README.md`, "Nova runs cells").
  Cells carry `data-cell-id`, for a chip in the chat to scroll to.
- **A kernel found gone** (a 404, because the app restarted) is replaced once.
  The cell is run again, and a banner says the old variables went with it.

## The header, wide and narrow (v9.20.1)

**"Saved" ends where the buttons end (v9.41.0, Patrick).** A narrow
header wraps, and the save status drops to its own line at the bar's right
edge, which a wrapped row of buttons stops short of, so it hung out past
them. CSS can't see where wrapped items stop (the wrapping box is as wide
as its line), so `statusUnderActions` measures the buttons and gives the
status the difference as a right margin, again on every resize of the bar
(`statusInset`, pure, is what `test/skylab/notebook/` checks).

Every header action has an icon: ▶ ■ for Run all and Interrupt; for Restart,
an open circular arrow with an outlined stop square in its gap, as PyCharm
draws it (v9.25.0:
the ↻ glyph passed for Redo beside it, Patrick);
the broom; a circular arrow each way for Undo and Redo (v9.25.0: the ↶ ↷
text glyphs read as hooks, Patrick); **`</>`** for a code cell and **M↓** (the Markdown mark,
Patrick's reference) for a Markdown cell, with no "+" (Patrick: redundant
beside an icon whose tooltip says "Add"); and an arrow out of a box for
"Open in…". **Below 860px of notebook width the labels drop away** and the
icons stay, their tooltips saying what each does (Patrick). It's a CSS
container query on `.nb`, so it follows the notebook's own width, not the
window's: a docked panel can narrow it too. Each button carries an
`aria-label`, because a hidden label also leaves the button's accessible
name. Code and Markdown stay two buttons, one click each, rather than one +
opening a menu.

## Undo and Redo, the whole notebook's (v9.25.0)

Patrick asked for Undo/Redo buttons and shortcuts. Each cell already had
CodeMirror's own Cmd-Z, but only for its own text: a deleted cell, a move or
a Clear outputs couldn't come back. Now there is **one history for the
notebook** (`history.ts`), and every way in uses it: the header's Undo and Redo,
Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z (or Ctrl+Y) in a cell's editor, and the same
keys outside the editors (on the notebook, or with the focus lost to a
deleted cell's button), but only while the notebook is on screen. Each takes
back **whatever was done last, wherever**: typing in any cell, adding,
deleting or moving a cell, changing its type, Clear outputs (one or all),
and an accepted change of Nova's (which keeps its own Undo too).

- **A step is the cells before and after.** Cells are immutable, so that's two
  arrays of references. Every recorded change goes through `updateCells` with
  `remember`; it commits to `latest` at once rather than through a state
  updater, so Undo right after a change, or the next streamed output, sees it.
- **Typing joins one step** while it keeps coming in one cell
  (`TYPING_GROUP_MS`), so Undo takes back a burst, not a letter. A cell keeps
  **no history of its own** any more (`history()` is gone from its
  CodeMirror), or two histories would fight over Cmd-Z. Text put back by an
  undo flows into the cell's editor as the smallest change (`textChange`),
  marked `EXTERNAL` so it isn't echoed back out as typing, with the cursor at
  its end. That also replaced the per-cell rebuild an accepted change used to
  need.
- **Running isn't a step, and Undo leaves outputs alone**: a cell's outputs go
  back with a step only while they're still the ones that step left
  (`restoreCells`, by reference). So undoing typing after a run keeps the
  new outputs, while undoing Clear outputs, or Code → Markdown → Code, brings
  the old ones back.
- **The history starts afresh** when the notebook is (re)loaded from disk,
  and holds `HISTORY_LIMIT` steps. It's in memory, so it doesn't survive
  closing the notebook.

## IDE intelligence (v9.20.0, stage 3)

Patrick's first find while testing stage 2 was that broken code wasn't
underlined. Everything here is borrowed:

- **Squiggles: ruff**, over the whole notebook as it stands (unsaved edits
  included), `LINT_DELAY_MS` after the last change. ruff reads an `.ipynb`
  cell by cell the way Python will run it, so a name from an earlier cell
  isn't "undefined" and `%pip` isn't a syntax error. The backend returns each
  problem with its cell's index among **all** cells, and the notebook pairs it
  with the cell that was at that index when it sent the text. Syntax errors
  and undefined names are red; the rest are amber. Hovering an underline shows
  ruff's message. An install without the `lab` extra stops asking.
- **Autocomplete: the live kernel** (`complete_request`, as JupyterLab does),
  so suggestions know the real variables (`df.` lists the DataFrame's
  columns). It asks after a word character or a dot, or on Ctrl+Space, then
  narrows the same list as typing goes on (`validFor`). The kernel's kinds
  pick CodeMirror's icons. A kernel busy running a cell answers nothing
  rather than freezing the editor (the backend gives up after 3s).
- **Hover docs: the live kernel too** (`inspect_request`): a name's signature
  and docstring, in IPython's colours, in a box that scrolls.
- **Open in…** in the header lists **only the IDEs installed here**
  (Patrick, at review: a `vscode://` link on a machine without VS Code did
  nothing). The server finds VS Code, Cursor and PyCharm by itself and adds
  the reader's own from Settings → General → **Open notebooks with**. The
  menu asks each time it opens, so a new install shows up. When none is
  found, it says where to add one. Choosing one saves the notebook first, then
  sends only the app's **id**: the command is the server's, never the
  browser's. **Show in Finder** is named for the machine the files are on
  (Explorer on Windows, "file manager" elsewhere), as the server reports it.
  **Copy Python path** copies the interpreter to set in the IDE, so the
  notebook runs there with the same packages. Heavy debugging belongs in a real IDE (the OnePager's
  reorder); "Fix with Nova" and a visual debugger come later.

## Outputs, and why HTML is sandboxed

From a display's MIME bundle, the richest kind Skylab can show safely wins
(`MIME_ORDER`): HTML, PNG/JPEG, GIF/WebP, SVG, Markdown, LaTeX, JSON, then
plain text. GIF and WebP since v9.21.0: an animation (a trained agent's
rollout, as IPython's `Image` writes it) showed as its text fallback,
`<IPython.core.display.Image object>` (Patrick's CartPole).

**An animation should be a GIF, not a JavaScript player.** Matplotlib's
`to_jshtml()` (and Plotly, Bokeh) draw with a script, and scripts don't run
here (below), so they show blank: Patrick's DQN lander, v9.25.0. Asked
whether to let scripts run in an isolated frame, Patrick chose to keep them
off; the notebook makes a GIF instead (`PIL`, which comes with Matplotlib).
**A video** (`IPython.display.Video(..., embed=True)`, HTML that is only a
`<video>`) plays in a `<video>` of the app's own since v9.25.0: in the
sandboxed frame it was measured before it loaded, a sliver.
`embeddedVideo` parses the HTML with `DOMParser`, which runs nothing and
loads nothing, and lifts out the sources only when they're all base64
`data:video/…` carried in the notebook. A video pointing at a file beside the
notebook, or at the web, stays in the frame: there's no route that serves a
Skylab file's bytes yet.
**HTML never runs in the app.** An `.ipynb` someone sends you can carry a
script in its saved outputs, so HTML (a pandas table, say) goes into an
`<iframe sandbox="allow-same-origin">` with no `allow-scripts`: it can't run
code, submit forms or navigate anywhere. Same-origin with scripts off is only
what lets the cell measure the frame to fit its height. SVG goes through
`<img>`, where it can't script either. Tracebacks keep IPython's colours
(`ansi.ts`).

## The file

`model.ts` reads nbformat 4 into one string per text field and writes it
back the way Jupyter does (line lists, one-space indents, nbformat 4.5 with
cell ids). **Anything it doesn't use is carried through** (cell metadata,
tags, the notebook's own metadata), so a notebook from elsewhere loses
nothing by being opened here. Cells without ids, or with repeated ones (older
notebooks), get fresh ids. Saving is `useAutosave`'s `Autosaver`'s job (held by the session), shared with the note
editor: a moment after a change, never over an edit made elsewhere. Outputs
are saved too, so a notebook reopens as it was left.

## Known limits (v1)

- ipywidgets don't render, and there's no PDF export; both are out of v1.
- Renaming or moving an **open** notebook remounts it, so its kernel restarts
  and its variables go. Its cells and saved outputs stay.
- `input()` isn't supported (`allow_stdin` is off).
- **On Windows, Interrupt lands between Python steps**, so a blocking call
  (`time.sleep`, some I/O) runs to its end before the cell stops. A Python
  loop stops at once. This is ipykernel's Windows behaviour (it interrupts by
  scheduling Python's own interrupt handler, not with a real signal), found
  when CI's Windows runner took the full 30 seconds on a `time.sleep(30)`.

## Verified by

`test/skylab/notebook/`:

- `intelligence.test.ts` covers ruff's rows and columns as offsets, zero-width
  problems made visible, completion kinds, and when autocomplete asks.
- `model.test.ts` covers the `.ipynb` round trip (Jupyter's own shape
  preserved), ids, line lists, joined streams, and ANSI.
- `Outputs.test.tsx` covers text, the MIME choice, images, SVG through
  `<img>`, coloured errors, and HTML in a frame where scripts can't run, with
  nothing of it in the app's document; and an embedded video in a player of
  its own, lifted out only when it's a lone video carried in the notebook.
- `history.test.ts` covers typing joined into a step, a new change forgetting
  the redo, a deleted cell brought back with its outputs, a run's outputs kept
  through an undo and a cleared one's restored, the cell selected, the keys,
  and the smallest text change.
- `NotebookEditor.test.tsx` runs real CodeMirror against a stubbed API: the
  kernel started and stopped with the notebook, streamed outputs and counts,
  Run all stopping at an error, Interrupt, a vanished kernel replaced once,
  setting up Python first, a missing `lab` extra, the autosave naming
  the version it read, squiggles landing in the right cell, completion asking
  the kernel with the cell's code and cursor, "Open in…", and Undo/Redo:
  typing back into the editor from the buttons, a deleted cell back with Cmd+Z on
  the page, a move undone from inside a cell, a run's outputs kept, Clear
  outputs taken back, and Nova's accepted change undone.

The kernel side is tested against a real ipykernel in
`test/curious_astronaut/services/skylab/test_kernels.py`.
