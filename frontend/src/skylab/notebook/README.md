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
  Outputs.tsx        — a code cell's outputs, HTML sandboxed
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
- **Clearing output** (Patrick, at v9.19.0's review): 🧹 in a code cell's
  tools clears that cell's outputs and run count, and **🧹 Clear outputs** in
  the header clears every cell's. The kernel keeps its variables, and the
  cleared notebook saves like any edit. A hand-drawn line broom was tried and
  dropped (it read oddly at 14px), so the broom stays an emoji for now; Delete
  is the app's line trash can (`ui/ClearGlyph`). The type picker fits the
  option it shows (CSS `field-sizing`, with a width worked out from the label
  where a browser lacks it), not its longest.
- **A kernel found gone** (a 404, because the app restarted) is replaced once.
  The cell is run again, and a banner says the old variables went with it.

## Outputs, and why HTML is sandboxed

From a display's MIME bundle, the richest kind Skylab can show safely wins
(`MIME_ORDER`): HTML, PNG/JPEG, SVG, Markdown, LaTeX, JSON, then plain text.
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

- `model.test.ts` covers the `.ipynb` round trip (Jupyter's own shape
  preserved), ids, line lists, joined streams, and ANSI.
- `Outputs.test.tsx` covers text, the MIME choice, images, SVG through
  `<img>`, coloured errors, and HTML in a frame where scripts can't run, with
  nothing of it in the app's document.
- `NotebookEditor.test.tsx` runs real CodeMirror against a stubbed API: the
  kernel started and stopped with the notebook, streamed outputs and counts,
  Run all stopping at an error, Interrupt, a vanished kernel replaced once,
  setting up Python first, a missing `lab` extra, and the autosave naming
  the version it read.

The kernel side is tested against a real ipykernel in
`test/curious_astronaut/services/skylab/test_kernels.py`.
