# `services/skylab/stores`

**Where Skylab's files are** (v10.25.0, the Lab's stage 7, step 3 in
`OnePager.md`): on a **Jupyter server**, read and written over its contents
API, the way JupyterLab does it. The files layer (`../workspace.py`) owns
everything about what the files *mean*: notes and notebooks, the ownership
markers, the conflict check on a save, the paper a file belongs to. This
package owns only *where they are*: a store lists, reads, writes, renames,
copies and throws away, by workspace-relative path, and the workspace does
the rest through it.

```
stores/
  base.py    — the seam: Store, Entry (one file or folder: name, path,
               folder, link, mtime_ns, size), and the path helpers join,
               parent and is_within
  jupyter.py — JupyterStore, the only store: a Jupyter server's
               /api/contents, through `../server.py`'s JupyterServer
```

## How it got here

Stage 7 let notebooks run on a Jupyter server (v10.18.0) while their files
stayed in `~/skylab` on this device. Step 3 was to make the server see the
same files. The first plan copied them across before each run. Patrick
chose the contents API instead (2026-12-26): the server *is* Skylab's
folder. The seam came first as a pure refactor, with a local store behind
it and the Jupyter one beside it. Then Patrick made the design decision
that shaped this package: **"Skylab should only work over HTTP; no file
handling on the machine/server."** So the local store went, and with it
everything Skylab did on this machine: its own Python (`environment.py`,
built with uv), the local kernels (`jupyter_client`), "Open in…" and Reveal
in Finder (`apps.py`), and the `storage.skylab_dir` setting. With no server
set, `workspace.store()` raises `NoServer` and the app shows a connect
prompt. The seam stays, so another home for the files (a hosted one, say)
is a new store, not a rewrite.

## Choices worth knowing

- **Paths are strings, relative to the top** (`Deep RL/Atari/notes.md`,
  `""` for the top), never `pathlib` paths: the files have no path on this
  device. `JupyterStore.server_path` spells one as the server names it,
  which is what a kernel's working folder is given.
- **The store trusts its path.** Cleaning what the browser sends (no `..`,
  nothing hidden, nothing absolute) happens once, in the workspace, before a
  store sees it.
- **Listings leave hidden names out, but a hidden file can be read by
  name.** That is how the ownership markers (`.skylab.json`) stay out of the
  tree yet are still found: the workspace reads `<folder>/.skylab.json`
  directly. This needs the server to allow hidden files
  (`--ContentsManager.allow_hidden=True`); without it, writing a marker is a
  400, which the store raises as `HiddenRefused`, and
  `JupyterStore.keeps_hidden()` (a probe file written and deleted) is what
  Settings' Check asks.
- **A folder listed once answers its children.** `stat` and `read` look in
  a cache of the names the last listing of their folder held, hidden ones
  included, so the workspace walking a tree doesn't ask the server once per
  marker it doesn't have.
- **Trouble is an `OSError`**, `FileNotFoundError` for a missing path (the
  server's 404), as the filesystem raises it, so the workspace turns it into
  the reader's message in one place. The server failing outright is the
  `JupyterServerError` it was, a 502 at the routes.
- **A version is `mtime_ns`**, from the server's `last_modified`, parsed to
  exact nanoseconds. The server rounds its times to the microsecond, so a
  version read back can differ from the one written by under 1µs: the
  conflict check compares what the store reports, never a time it made up.
- **Writing makes the parent folders first**, as the local disk did with
  `mkdir(parents=True)`: the contents API doesn't. Copy walks the tree with
  reads and writes, since the API has no copy of a folder.
- **Deleting is the server's** `DELETE`: into its trash where it keeps one
  (a stock Jupyter server's `delete_to_trash`), gone otherwise.
- **A store is made per call** (`workspace.store()`), from the Settings of
  the moment, so a change in Settings applies to the next request without a
  restart.

## Verified by

`test/curious_astronaut/services/skylab/stores/test_stores.py` runs the
store against a real Jupyter server (the `jupyter_server` fixture in
`test/curious_astronaut/conftest.py`, started with the hidden-files flag),
in a folder of its own per test: writes making their folders and reading
back, hidden names left out of a listing yet readable by name, a missing
file raising `FileNotFoundError`, rename, a copy leaving hidden files
behind, trash, a rewrite's new version, and `keeps_hidden`. Everything the
workspace does on top is in `test_workspace.py`, which runs through the
same server (the `skylab` fixture).
