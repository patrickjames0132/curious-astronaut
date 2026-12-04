# `src/skylab/notebook`

**Skylab's notebook** (v9.19.0, the Lab's stage 2): Python cells that run
beside Markdown cells, saved as an `.ipynb` in the reader's Skylab folder. It's
our own UI over a real Jupyter kernel, with nothing of JupyterLab's. The
backend half is `services/skylab/` (`kernels.py`, `environment.py`); its
README covers the kernel side.

```
notebook/
  NotebookEditor.tsx — the notebook: its kernel's life, the run queue,
                       autosave, the header's actions and banners
  Cell.tsx           — one cell: its CodeMirror, run count, tools, outputs
  BroomGlyph.tsx     — the broom: clear a cell's output
  icons.tsx          — the header's other line icons: </>, M↓, open
  Outputs.tsx        — a code cell's outputs, HTML sandboxed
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
- **One kernel per open notebook.** Opening a notebook starts its kernel, in
  the notebook's own folder, so relative paths work. Closing it stops the
  kernel, and so does closing the page (`pagehide`, with a `keepalive` fetch).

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
- **A kernel found gone** (a 404, because the app restarted) is replaced once.
  The cell is run again, and a banner says the old variables went with it.

## The header, wide and narrow (v9.20.1)

Every header action has an icon: ▶ ■ ↻ for Run all, Interrupt and Restart;
the broom; **`</>`** for a code cell and **M↓** (the Markdown mark,
Patrick's reference) for a Markdown cell, with no "+" (Patrick: redundant
beside an icon whose tooltip says "Add"); and an arrow out of a box for
"Open in…". **Below 860px of notebook width the labels drop away** and the
icons stay, their tooltips saying what each does (Patrick). It's a CSS
container query on `.nb`, so it follows the notebook's own width, not the
window's: a docked panel can narrow it too. Each button carries an
`aria-label`, because a hidden label also leaves the button's accessible
name. Code and Markdown stay two buttons, one click each, rather than one +
opening a menu.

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
notebooks), get fresh ids. Saving is `useAutosave`'s job, shared with the note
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
  nothing of it in the app's document.
- `NotebookEditor.test.tsx` runs real CodeMirror against a stubbed API: the
  kernel started and stopped with the notebook, streamed outputs and counts,
  Run all stopping at an error, Interrupt, a vanished kernel replaced once,
  setting up Python first, a missing `lab` extra, the autosave naming
  the version it read, squiggles landing in the right cell, completion asking
  the kernel with the cell's code and cursor, and "Open in…".

The kernel side is tested against a real ipykernel in
`test/curious_astronaut/services/skylab/test_kernels.py`.
