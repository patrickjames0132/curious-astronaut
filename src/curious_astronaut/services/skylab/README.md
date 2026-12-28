# `services/skylab`

Skylab's **files layer** (v9.17.0, stage 1 of the Lab in `OnePager.md`): one
global workspace of the reader's notes and notebooks, with a folder per
exploration and a subfolder per paper inside it; and since v9.19.0 (stage 2)
its **compute layer**, the kernels that run its notebooks. **Since v10.25.0
both live on a Jupyter server** (Patrick: "Skylab should only work over
HTTP; no file handling on the machine/server"): the files over its contents
API, the kernels over its kernel gateway. Nothing of Skylab's is kept on, or
run on, this machine, and with no server set every request raises
`NoServer` (a 409 at the routes, the frontend's connect prompt).
`routes/skylab.py` and `routes/skylab_kernels.py` are thin wrappers.

```
skylab/
  workspace.py   — names and containment, the tree, notes and notebooks
                   (read/write with a conflict check), new/rename/move/copy/
                   trash, and the folders explorations and papers own, by
                   workspace-relative path, through the store
  stores/        — where the files are (v10.25.0): the seam and the Jupyter
                   server's contents API; its own README
  server.py      — the Jupyter server Settings names (`configured_server`):
                   its address, token and HTTP requests, shared by the store
                   and the kernels (v10.25.0, out of the remote provider)
  errors.py      — what the layer refuses with (NotFound, Conflict, NoServer…)
  kernels.py     — one kernel per open notebook, on the server; completion
                   and docs from it (v9.20.0)
  kernel_providers/ — the seam kernels start through (v9.91.1) and the
                   Jupyter server's provider (v10.18.0); its own README
  lint.py        — the notebook's squiggles: ruff over the .ipynb (v9.20.0)
```

## The shape, and why

The Lab was workshopped with Patrick from 2026-11-03 to 2026-12-02. The full
story is in the OnePager's Lab entry. The decisions that shape this package:

- **Files and compute are separate layers.** The files are notes (`.md`)
  and notebooks (`.ipynb`); the kernels are only compute. Both have a seam
  (`stores/`, `kernel_providers/`), and today one server answers both.
- **One global workspace, organised by exploration and then paper.** It is
  not one per exploration: notes cross explorations, and the compute later
  is one instance anyway.
- **The root is the Jupyter server's root folder** (since v10.25.0).
  Until then it was `storage.skylab_dir` on this machine (`~/skylab` by
  default), plain files to open in Finder; that setting, and the files
  there, are no longer read. The reader opens the files in JupyterLab on
  the same server instead, and a server in Docker keeps them in its volume.

## Containment

The browser only ever names **workspace-relative** paths
(`Deep RL/Playing Atari/notes.md`), and everything here works on those
paths: `_clean` normalises one and refuses (`OutsideRoot`) an absolute path,
a drive letter, `..`, or any hidden component. That last rule protects the
ownership markers below. `server_folder` spells a file's folder as the
server names it, for a kernel's working folder. (A symlink check went with
the local folder: the server's own contents manager keeps its root.)

## Ownership markers

Each folder an exploration or paper owns holds a hidden `.skylab.json`:
`{"kind": "exploration" | "paper", "id": "…"}`. **The marker, not the name,
is how Skylab finds the folder again**, so:

- A folder renamed in JupyterLab, or **dragged anywhere in the tree** (`move`,
  v9.18.0), is still found: `locate` **searches the whole tree** for the
  marker (`_marked_folders`: breadth-first, within
  the tree's entry cap). The shallowest copy wins, so a folder duplicated in
  JupyterLab resolves the same way every time.
- **A paper's marker names its exploration too** (`{"kind": "paper", "id",
  "exploration"}`, v9.18.0): one paper can have a folder in several
  explorations, and once the search spans the tree the paper id alone is
  ambiguous. A marker v9.17.x wrote (no `exploration`) is recognised where
  v9.17.x put it, directly inside its exploration's folder, and upgraded
  there.
- **Renaming an exploration in the app leaves its folder's name alone**
  (Patrick, 2026-12-02): the files are the reader's, and renaming them behind
  their back would be wrong. They can rename the folder themselves.
- A folder whose marker the reader deleted is theirs now, and the next
  `locate` makes a fresh one.
- A name collision never takes over someone else's folder: `locate` numbers
  the new one (`Deep RL 2`).

**A library source's folder** (2026-12-22, `locate_source`, the source
home's Skylab card): `Library/<source>`. One top-level `Library` folder
(`{"kind": "library", "id": "library"}`) holds a folder per source
(`{"kind": "source", "id", "title"}`), both found by marker like the rest,
so a source folder renamed or dragged out of `Library` is still found, and a
title that changed refreshes the marker's `title` (what Nova calls it), not
the folder's name. Patrick's choices: in `Library`, since a source belongs
to the library and not to an exploration; named after the source's title as
it is, a filename included; and **removing the source leaves the folder**,
as an exploration's folder outlives the exploration.

**Looking without making** (2026-12-27, Skylab's hand-off): Nova, asked to
implement something outside Skylab, lists the notebooks already in the
question's folder (`find_owned`, then `notebooks_in`) before offering a
**Continue in Skylab** button. `find_owned` is `locate`'s look-only half:
the same marker search, but a folder not made yet is None, since a question
must never make folders as a side effect. The folder is made when the
button is clicked: `open_or_create_notebook` (behind `POST
/api/skylab/handoff`) opens the notebook Nova named, matched by its path
below the folder, then by its file name anywhere below, case ignored, or
makes it there.

**Folders appear when a paper's Skylab card is opened** (Patrick,
2026-12-02, loosening the OnePager's "on first write"), never for every
paper opened, so the tree doesn't fill with empty folders. A card opened in
an exploration with no saved id yet has nothing to own a folder by; the
frontend opens Skylab at the top instead.

## Notes

- **Markdown only in stage 1.** Other files show in the tree as `file` and
  can't be opened or written.
- **Saves never clobber an edit made elsewhere.** `read_note` returns the
  file's `st_mtime_ns`; `write_note` takes the one the editor read and
  raises `Conflict` (409 at the route, carrying the current time) if the
  file changed since. Saving with the time the conflict reported is a
  deliberate overwrite. `None` writes regardless (a new note).
- **The route sends that time as a string `version`, never a number.** A
  nanosecond time is 19 digits, past the 2^53 a JavaScript number holds
  exactly, so the browser rounded it and every save named a time the file
  never had: a false conflict on every keystroke (v9.17.0's first browser
  test; `docs/bugs/`). The route refuses a numeric version with a 400
  rather than guess.
- **A write is one PUT** of the whole file to the contents API, which the
  server's own contents manager saves atomically. (On this machine it was a
  hidden temporary file and `os.replace`, until v10.25.0.)
- Limits: a note is at most 2 MB (`MAX_NOTE_BYTES`), and the tree lists at
  most 5,000 entries (`MAX_TREE_ENTRIES`), saying `truncated` when it stops.

## Names

`clean_name` makes any title safe on all three platforms: it strips the
characters Windows, macOS or Linux forbid, collapses whitespace, trims the
dots and spaces Windows drops, caps the name at 80 characters, and suffixes
reserved device names (`CON` → `CON_`). New notes and folders take the first
free `Name`, `Name 2`, `Name 3`… A note keeps its `.md` through a rename
whether or not the reader types it.

## Moving

`move(path, folder)` (v9.18.0, the tree's drag-and-drop) puts a file or
folder into another folder under the same name. It refuses the root, a folder
going into itself or one of its own subfolders, and a name already taken at
the destination (`AlreadyExists`, a 409). Moving something into the folder it
is already in does nothing.

## Copying

`copy(path, folder)` (v9.54.0, the tree's Copy then Paste) copies a file or
a whole folder into a folder. Unlike a move it never refuses a taken name:
the copy is **numbered** (`notes 2.md`, `Box 2`), so pasting where the
original sits makes a second one beside it, and pasting twice makes two. It
refuses the root and a folder copied into itself or one of its subfolders.

**Hidden files stay behind**, the ownership markers among them. A copied
paper folder is therefore the reader's plain folder, never a second home for
the paper: `locate` searches the whole tree by marker, and two folders
claiming one paper would leave it choosing between them. What a notebook in
the copy would lose with the marker it keeps another way: **each copied
notebook is stamped with the paper it had where it was copied from**
(`_carry_paper`, as a move does), while the original is left as it was. A
note goes by the folder it lands in, as a moved one does. Chats asked beside
the original stay with the original.

## Deleting

`trash` is the server's `DELETE` (since v10.25.0; `send2trash` and the
system Trash before): into the server's trash where it keeps one, which a
stock Jupyter server does (`delete_to_trash`), gone otherwise. The tree's
🗑 Delete calls it at once, like the rail's Delete; a confirmation for every
Delete in the app is a OnePager ticket, and matters more now that a server
without a trash deletes for good.

## The paper a file belongs to (v9.21.0)

Nova grounds a question asked in Skylab in the paper whose folder the file
sits in. `paper_of(path)` walks up from the file to the nearest folder marked
as a paper's. It's the marker that counts, so a dragged folder still works.
A paper's marker now also carries **`ref`**, how Nova reads the paper (its
arXiv id when it has one, else the provider's id), and its **`title`**: the
card sends both to `locate`, which writes them into a new marker and fills
them into an older one the next time it's opened. Owning a folder still
compares only `kind`, `id` and `exploration`. `paper_of` also names the exploration
whose folder the paper's sits in (from the marker, or the exploration folder
above it for markers older than that), so a place link clicked from another
exploration opens that exploration's paper thread (v9.21.0). A notebook's own metadata comes first, though:
one made in a paper's folder records the paper there
(`metadata.curious_astronaut.paper`, `NOTEBOOK_KEY`), and `move` writes it
into any notebook leaving a paper's folder without one, so a notebook keeps
its paper wherever it goes. The rename and move routes also rewrite the
chats asked beside the file (`storage/sessions.move_skylab_paths`). The rare
cases this leaves are listed in `frontend/src/skylab/README.md`.

**A library source's folder grounds Nova too** (2026-12-22):
`_paper_above` reads a `source` marker as `{id, ref, title, source}`, its id
and ref the source's `source:<id>`. It names no exploration. A notebook
carrying it, copies and moves take it unchanged; the frontend tells it by
`source`. **But it isn't read whole**, as a paper is: a textbook's first
60,000 characters on every question cost a lot and were its front matter
(Patrick, in the first browser test). `assistant/context._source_passages`
lends its `SOURCE_PASSAGES` best passages for the question (the library's
search, scoped to the source), said to be excerpts so Nova never reads what
it wasn't handed as what the book leaves out, with no "Read" step; Nova
searches the library for more. No table of contents: the search answers
"where is it covered" too, and the outline cost on every question.

## Notebooks (v9.19.0)

`.ipynb` files are `notebook` in the tree and read and save through the same
version-checked path as notes, with a bigger limit (`MAX_NOTEBOOK_BYTES`,
50 MB, because plots travel inside as base64) and one check: what's saved over
a `.ipynb` must be a JSON object with a list of cells (`_check_notebook`). The
browser owns the format beyond that. `create_notebook` writes an empty
nbformat 4.5 notebook that Jupyter and VS Code open as-is.

## The notebooks' Python

The server's (since v10.25.0). Until then the app built a Python of its
own for local kernels, in `data_dir/skylab-python`, with uv
(`environment.py`, v9.19.0); a stale copy may still be there to delete. The kernel image in the
`Dockerfile` brings ipykernel, numpy, matplotlib and pandas; `%pip install`
in a cell adds to the server's environment, never the app's.

## Kernels (`kernels.py`)

Settled by stage 2's spike (2026-12-03): **the browser only talks to our
Flask app.** A cell runs on a POST, and its output streams back over SSE.
The app talks to the Jupyter server (its websocket, its token), so the
browser needs no CORS, port or token of its own.

- **Where a kernel runs is a provider's business** (v9.91.1,
  `kernel_providers/`, which has its own README). The pool asks its provider
  to start a kernel and drives the connection it gets back. Since v10.25.0
  there is one provider, the Jupyter server's (v10.18.0); the local one
  (`jupyter_client`, with the app's own kernel spec) went with the rest of
  Skylab on this machine. The server is read at each start
  (`configured_provider`, `NoServer` when none is set), so a change in
  Settings applies to notebooks opened next. A kernel starts in the
  notebook's folder on the server.
- **A kernel whose connection fails is forgotten** (`_lost`, v10.18.0): its
  waiting cells end `gone`, and the next request is a 404, which the
  notebook answers by starting a fresh kernel. A server's idle cull is the
  usual cause.
- **One kernel per open notebook**, started in the notebook's folder.
- **Ready means both channels answer** (v10.25.0, `wait_for_ready`). After
  a restart, the server can answer on the shell channel before it has
  rejoined the new kernel's output channel; the next cell's output, its
  idle included, was then lost and the cell hung forever. So readiness
  waits for a shell reply *and* an iopub message from the same
  `kernel_info` request, asking again until both come, as JupyterLab does.
- **One reader thread per kernel** takes its iopub messages and puts each on
  the queue of the cell that caused it (by `parent_header.msg_id`), already in
  `.ipynb` output form. A cell's queue is registered under the kernel's lock
  in the same breath as the send, so not even its first message can be lost.
  **Nothing else may read iopub while the reader runs**: a restart's wait
  for the new kernel reads it too (the first test run, on ZeroMQ, hung on
  exactly that). So a restart stops the reader, waits, and starts a fresh
  one. The reader also drains each cell's `execute_reply`
  from the shell channel (under the lock, as `execute` sends there), so
  replies never pile up.
- **A restart holds a gate** for its whole length, and a cell sent meanwhile
  waits at it. Before the gate, a cell sent the instant a restart began
  vanished into the dying kernel and never finished. The tests caught it, and
  a reader clicking Restart then Shift+Enter would have too.
- **Streams end.** A cell's events end with `done` (the kernel went idle) or
  `gone` (it restarted or stopped first). A `ping` every 15s keeps an idle
  connection alive through a slow cell. `stream` checks the kernel and cell
  before returning its generator, so the route can still answer a clean 404.
- **Nova runs cells in the same kernel** (v9.36.0, stage 5's spike): the
  researcher's `run_cell` calls `execute` and `stream` with the id the editor
  sent, and passes the events on through its answer, so the notebook shows
  them. `is_running` is how the assistant checks that id before offering the
  tool. Since stage 5's step 2 the kernel belongs to the notebook's session
  in the browser, not its view, so leaving the notebook no longer stops it,
  and Nova's run goes on; the page closing does (`pagehide`), and a run in
  progress then ends `gone`.
- **No orphans, mostly.** The page closing shuts its notebooks' kernels
  down, and `shutdown_all` runs at exit. A crash of the app leaves its
  kernels on the server until the server ends them (a Jupyter server culls
  idle kernels only when told to, `--MappingKernelManager.cull_idle_timeout`).

## IDE intelligence (v9.20.0)

- **`lint.py` runs ruff over the whole notebook** as an `.ipynb` (from stdin),
  so names carry across cells and IPython magics parse. It always runs
  **`--isolated`** with its rules spelled out (`RULES` less `IGNORED`):
  otherwise ruff picks up the nearest `pyproject.toml`, this repo's in a
  checkout, and the first probe flagged import sorting. ruff numbers cells
  from 1 across all cells, Markdown included, and the service returns 0-based
  indexes in the same count. Syntax errors and undefined names are `error`;
  the rest are `warning`. Unused imports and imports below the top are off,
  as noise while a notebook is half-written. ruff ships in the `lab` extra.
- **`complete` and `inspect` ask the live kernel** (`complete_request`,
  `inspect_request`) over the shell channel. The reader thread, which used to
  throw every shell reply away, now **routes** them: a reply whose request is
  waiting (`_Kernel.replies`) goes to it, and an `execute_reply` is still
  dropped. To keep completions quick, the reader polls every `POLL_SECONDS`
  (0.1s, down from 0.5s). A kernel busy running a cell answers only after it,
  so a request gives up after `ASK_TIMEOUT` (3s) with no suggestions rather
  than freezing the editor.

## Verified by

Everything here runs against a **real Jupyter server**: the `jupyter_server`
fixture in `test/curious_astronaut/conftest.py` starts one per session (with
the hidden-files flag), and the `skylab` fixture gives each test a folder of
its own on it, set as Settings' server, so no test can touch a reader's
files. `test_workspace.py` covers containment, the tree's order and
truncation, the note round trip and its conflict, numbering, `clean_name`,
rename, copy (numbering, refusals, a copied paper folder), trash, `locate`
surviving a rename and never taking over another folder, and `NoServer`
with no server set. `stores/test_stores.py` holds the store's own contract.
`test/curious_astronaut/routes/test_skylab.py` covers the HTTP surface and
each refusal's status code, the 409 `noServer` among them. The server rounds
times to the microsecond, so a version check allows 1µs.

`test_lint.py` runs real ruff: errors placed in the right cell counting
Markdown, names across cells and magics fine, unused imports off, and the
repo's own config never applied. `test_kernels.py` runs **real kernels on
the server**: outputs in `.ipynb` form, variables kept between cells, the
working folder, rich display and errors, interrupt, restart ending a waiting
cell, shutdown, completion that knows the live variables, docs at the
cursor, a completion asked during a running cell giving up, and `NoServer`;
it also drives the pool through a scripted fake provider.
`test_server.py` covers the address parsing, the plain-http warning, an
unreachable server and the token header; `kernel_providers/test_remote.py`
what its README lists. `routes/test_skylab_kernels.py` runs a cell over the
real app and reads its SSE back, and checks the server status, no server,
Settings' Check (hidden files included) and a 502 from an unreachable server.
