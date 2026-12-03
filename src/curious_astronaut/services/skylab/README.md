# `services/skylab`

Skylab's **files layer** (v9.17.0, stage 1 of the Lab in `OnePager.md`): one
global workspace folder of the reader's own plain files, with a folder per
exploration and a subfolder per paper inside it. `routes/skylab.py` is a thin
wrapper over `workspace.py`.

```
skylab/
  workspace.py — containment, the tree, notes (read/write with a conflict
                 check), new/rename/trash, and the folders explorations and
                 papers own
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
  `~/Documents/Skylab` when that is null (`StorageConfig.skylab_root`). It is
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
  test; `docs/bugs.md`). The route refuses a numeric version with a 400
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

## Deleting

Nothing is ever deleted for good. `trash` hands the path to **send2trash**
(the system Trash on macOS, Windows and Linux), a small pure-Python core
dependency since v9.17.0. The tree's 🗑 Delete calls it at once, like the rail's
Delete; a confirmation for every Delete in the app is a OnePager ticket.

## Verified by

`test/curious_astronaut/services/skylab/test_workspace.py` runs against a real
temporary root: the autouse isolation in `test/curious_astronaut/conftest.py`
points `skylab_dir` at the test's temp dir, so no test can touch the real
`~/Documents/Skylab`. The system Trash is stubbed. The tests cover
containment (including a symlink out), the tree's order and truncation, the
note round trip and its conflict, atomic saves, numbering, `clean_name`,
rename, trash, and `locate` surviving a Finder rename and never taking over
another folder. `test/curious_astronaut/routes/test_skylab.py` covers the
HTTP surface and each refusal's status code.
