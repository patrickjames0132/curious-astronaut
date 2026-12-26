# `services/skylab`

Skylab's **files layer** (v9.17.0, stage 1 of the Lab in `OnePager.md`): one
global workspace folder of the reader's own plain files, with a folder per
exploration and a subfolder per paper inside it; and since v9.19.0 (stage 2)
its **compute layer**, the kernels that run its notebooks.
`routes/skylab.py` and `routes/skylab_kernels.py` are thin wrappers.

```
skylab/
  workspace.py   — containment, the tree, notes and notebooks (read/write
                   with a conflict check), new/rename/move/copy/trash, and the
                   folders explorations and papers own
  environment.py — the notebooks' own Python, built by uv on first use
  kernels.py     — one kernel per open notebook, wherever its provider
                   runs it; completion and docs from it (v9.20.0)
  kernel_providers/ — where kernels run (v9.91.1): the seam, the local
                   provider (jupyter_client) and a Jupyter server's
                   (v10.18.0); its own README
  lint.py        — the notebook's squiggles: ruff over the .ipynb (v9.20.0)
  apps.py        — "Open in…": the IDEs installed here, and opening one
```

## The shape, and why

The Lab was workshopped with Patrick from 2026-11-03 to 2026-12-02. The full
story is in the OnePager's Lab entry. The decisions that shape this package:

- **Files and compute are separate layers.** This package is the files
  layer: plain `.md` notes now, `.ipynb` notebooks later. The later stages'
  kernels (a local Jupyter server, Pyodide, Docker, the reader's AWS) are
  only compute, and none of them may change where these files live.
- **One global workspace, organised by exploration and then paper.** It is
  not one per exploration: notes cross explorations, and the compute later
  is one instance anyway.
- **The root is somewhere visible**: `storage.skylab_dir`, or
  `~/skylab` when that is null (`StorageConfig.skylab_root`;
  `~/Documents/Skylab` until v9.84.0, moved with the Docker image, whose
  home folder is the app's own). It is
  deliberately not under `data_dir`: these are the reader's files, to open in
  Finder or an editor and to outlive the app. The settings page edits it
  under General.

## Containment

The browser only ever names **workspace-relative** paths
(`Deep RL/Playing Atari/notes.md`). `resolve` turns one into a real path and
refuses (`OutsideRoot`) an absolute path, a drive letter, `..`, a symlink
that resolves outside the root, or any hidden component. That last rule
protects the ownership markers below, and keeps the tree free of
`.DS_Store` and friends. `tree()` lists a symlink where it sits but never
walks into it, so a link can't pull in, or loop through, anything outside.

## Ownership markers

Each folder an exploration or paper owns holds a hidden `.skylab.json`:
`{"kind": "exploration" | "paper", "id": "…"}`. **The marker, not the name,
is how Skylab finds the folder again**, so:

- A folder renamed in Finder, or **dragged anywhere in the tree** (`move`,
  v9.18.0), is still found: `locate` **searches the whole tree** for the
  marker (`_marked_folders`: breadth-first, never through a symlink, within
  the tree's entry cap). The shallowest copy wins, so a folder duplicated in
  Finder resolves the same way every time.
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
- **Writes are atomic**: a temporary file beside the note, then
  `os.replace`, so a crash mid-save never leaves half a note. The temporary
  file is hidden (`.skylab-…tmp`), so it never shows in the tree.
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

Nothing is ever deleted for good. `trash` hands the path to **send2trash**
(the system Trash on macOS, Windows and Linux), a small pure-Python core
dependency since v9.17.0. The tree's 🗑 Delete calls it at once, like the rail's
Delete; a confirmation for every Delete in the app is a OnePager ticket.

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

## The notebooks' Python (`environment.py`)

Kernels run in an environment of their own, **never the app's venv**, so a
`%pip install` in a cell can't break the app. It lives at
`data_dir/skylab-python`, built by uv (the `lab` extra ships it, so installs
from PyPI have it) from the app's own interpreter (`--python sys.executable`,
so uv never downloads a Python). It holds `PACKAGES`: ipykernel, numpy,
matplotlib and pandas, about 160 MB. It is **made with pip in it**
(`uv venv --seed`): a bare uv venv has none, and `%pip` would fail.

The build runs in a background thread; `status()` reports `missing`,
`building`, `ready` or `failed` (with the last lines of uv's error). It is
`ready` only once a marker file is written after every package installed, so
a build killed halfway is `missing` again, and the next one starts clean.

## Kernels (`kernels.py`)

Settled by stage 2's spike (2026-12-03) over `jupyter_server`: **the browser
only talks to our Flask app.** A cell runs on a POST, and its output streams
back over SSE. There's no second server, port, token, CORS or websocket, at a
third of `jupyter_server`'s size.

- **Where a kernel runs is a provider's business** (v9.91.1,
  `kernel_providers/`, which has its own README). The pool asks its provider
  to start a kernel and drives the connection it gets back; it never touches
  `jupyter_client` itself. By default kernels run as processes here, with
  **the app's own kernel spec** so the user's global Jupyter setup is never
  read or touched. With a **Jupyter server** set in Settings (v10.18.0),
  they run there instead, in the matching folder of the mounted Skylab
  folder; the choice is read at each start, so the change applies to
  notebooks opened next. The browser still talks only to our app.
- **A kernel whose connection fails is forgotten** (`_lost`, v10.18.0): its
  waiting cells end `gone`, and the next request is a 404, which the
  notebook answers by starting a fresh kernel. A server's idle cull is the
  usual cause.
- **One kernel per open notebook**, started in the notebook's folder.
- **One reader thread per kernel** takes its iopub messages and puts each on
  the queue of the cell that caused it (by `parent_header.msg_id`), already in
  `.ipynb` output form. A cell's queue is registered under the kernel's lock
  in the same breath as the send, so not even its first message can be lost.
  **Nothing else may read iopub while the reader runs**: ZeroMQ sockets aren't
  thread-safe, and a restart's wait for the new kernel reads iopub too. The
  first test run hung on exactly that. So a restart stops the reader, waits,
  and starts a fresh one. The reader also drains each cell's `execute_reply`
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
- **No orphans.** The page closing shuts its notebooks' kernels down; `shutdown_all` runs at exit;
  and a crash of the app takes its kernels with it, because ipykernel watches
  its parent (the spike checked it with `kill -9`).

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
- **`absolute` and `reveal`** give a file's real path (for "Open in VS Code"
  and for configuring PyCharm) and show it in Finder, Explorer, or the Linux
  file manager. Both sit behind the same containment as everything else.

## "Open in…" (`apps.py`)

**Only what's installed is offered.** At review, a `vscode://` link on a
machine without VS Code did nothing, so the server finds the IDEs itself:
- **Known IDEs** (`KNOWN`: VS Code, Cursor, PyCharm, PyCharm CE). On macOS
  they're found by their app bundles in `/Applications`, `~/Applications` and
  JetBrains Toolbox's folders, with Spotlight by bundle id as a fallback.
  Spotlight alone found nothing on Patrick's Mac, though both apps were in
  `/Applications`. Elsewhere, they're found by their launchers on the PATH,
  **then where their installers put them** (`KnownApp.installs`, glob
  patterns over `${ProgramFiles}` and `${LOCALAPPDATA}`, JetBrains Toolbox's
  scripts and snap), the newest version winning. PyCharm's Windows installer
  leaves the PATH alone by default, so on Windows that second look is how it's
  found. The tests simulate these folders; the real check is a Windows
  machine.
- **The reader's own**: `skylab.open_with` in config.json (Settings →
  Skylab → Open notebooks with), each a name and a command.
- **Found apps are defaults the reader can remove** (v9.21.0, Patrick):
  Settings lists them first (`found_apps`, `GET /api/skylab/apps/found`),
  and removing one records its id in `skylab.hidden_apps`, which
  `available` skips. Hiding rather than copying the found apps into
  config.json is the point: a removed app stays removed across restarts,
  and an app installed later still appears by itself.

**Commands never come from the browser:** it sends an app's id
(`custom:<n>` for the reader's own). A custom command is split like a shell
would (`shlex`) but **run without one**, with `{file}` replaced by the
notebook's path as one argument, or the path appended when there's no
`{file}`. macOS opens a found app with `open -a <bundle> <file>`, and
elsewhere the launcher is run with the file. `file_manager()` names "Show in
…" for the server's platform.

## Verified by

`test/curious_astronaut/services/skylab/test_workspace.py` runs against a real
temporary root: the autouse isolation in `test/curious_astronaut/conftest.py`
points `skylab_dir` at the test's temp dir, so no test can touch the real
`~/skylab`. The system Trash is stubbed. The tests cover
containment (including a symlink out), the tree's order and truncation, the
note round trip and its conflict, atomic saves, numbering, `clean_name`,
rename, copy (numbering, refusals, a copied paper folder), trash, and `locate` surviving a Finder rename and never taking over
another folder. `test/curious_astronaut/routes/test_skylab.py` covers the
HTTP surface and each refusal's status code.

`test_lint.py` runs real ruff: errors placed in the right cell counting
Markdown, names across cells and magics fine, unused imports off, and the
repo's own config never applied. `test_kernels.py` runs a **real ipykernel** from the app's own Python (a dev
dependency, so no test builds the environment or touches the network): outputs
in `.ipynb` form, variables kept between cells, the working folder, rich
display and errors, interrupt, restart ending a waiting cell, no process left
after shutdown, and (v9.20.0) completion that
knows the live variables, docs at the cursor, and a completion asked during a
running cell giving up instead of freezing. Since v9.91.1 it also drives the
pool through a scripted fake provider, and `kernel_providers/test_local.py`
checks the private kernel spec; `kernel_providers/test_remote.py` runs
kernels on a real Jupyter server (its README lists what). `test_apps.py` covers only
installed IDEs offered (macOS bundles, PATH launchers), the reader's own
apps with `{file}` as one argument, no shell, and the file manager's name. `test_environment.py` stubs uv and
checks the seeded, app-Python build, `ready` only after a full install, and a
failure's reason. `routes/test_skylab_kernels.py` runs a cell over the real app
and reads its SSE back, and (v10.18.0) checks the status with a server set,
Settings' Check against a real server, and a 502 from an unreachable one.
