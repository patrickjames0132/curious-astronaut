# `skills/` — the Skills modal

The reader's own instructions for Nova: how they want it to answer them.
Opened from the rail's **✎ Skills** item, between the Library and Settings.
Each skill is a Markdown file in the server's data folder (`data/skills`),
and every skill that's on goes with every
question, in chat, lectures and lessons. The backend's story, including the
file format and why skills shape style but never the grounding, is in
`src/curious_astronaut/services/skills/README.md`.

## What it does

- **Lists the skills** with a switch each (`ui/Switch`). Flipping it saves at
  once, optimistically, and rolls back with the server's message if refused.
  A skill that's off dims rather than disappearing. Each row shows the
  skill's description, else its first line of prose.
- **Adds one two ways**, the two Patrick asked for: **＋ New skill** opens the
  editor, where Markdown can be typed or pasted, and it saves only once it
  has a name; **dropping `.md` files** anywhere on the modal (or **Add
  files**) adds each one as it is, named by its header or its file. A file
  that isn't Markdown is refused by name, and the rest still go in.
- **Edits one** in the same editor (**Edit** on its row): a name and the
  Markdown body, with a character count against the server's cap. A save
  over an edit made in another editor meanwhile is refused (409) with the
  server's message.
- **Previews it** (v10.41.0, Patrick): **Preview** in the editor's foot shows
  the Markdown rendered (`AnswerMarkdown`, as Nova's answers are) in the text
  box's place, at its height, and **Edit** goes back. A switch rather than a
  split, since the modal has little room and must not grow for it. The box is
  hidden, not unmounted, so its undo and scroll survive. A pasted file's
  header is left out (`previewText`): it isn't part of the instructions.
- **Removes one** (**Remove** on its row) to the system Trash.
- **Escape** leaves the editor first, then the modal.

The folder is read afresh on every open, so a file edited elsewhere shows
as it is now. Where the folder is isn't a setting, and the modal doesn't say
(v10.34.0, Patrick: a footer gave the path until then).

## Design decisions worth knowing

- **A modal of its own, not a Settings page or a Skylab folder** (Patrick,
  2026-12-21). It's a second editor beside Skylab's, deliberately: Skylab
  holds the reader's notes and these are instructions to Nova, and keeping
  them apart means a note never becomes a prompt by accident.
- **Changes apply at once**, not on a Save bar like Settings: each switch,
  save or trash is one request, and the next question Nova answers reads the
  folder fresh.
- **It's laid out like the Library** (Patrick): the description, then the
  add box, then the list, a card per skill with its actions as text at the
  row's end. The shell matches too (scrim, card, the shared entrance and
  exit animations in `index.css`), with classes of its own (`skills-*`) so it
  doesn't lean on `library/sources.css`. Since v10.0.0 it wears the house
  dialog, as the Library's Add and Re-chunk do (Patrick: format it like
  them): `ui/DialogHeader` (a ✎ tile, Skills or Edit skill with what it acts
  on under it, Nova in a mortarboard by the round ✕) over `.dialog-body`, a `.drop-zone` with Add files
  and a filled ＋ New skill, `.field` boxes, and Edit and Remove as small
  ghost buttons (`ui/dialog.css`).
- **It holds one height** (v10.8.0, Patrick: scroll the list, don't grow the
  modal; 470px, or 85% of the window). Everything under the header
  scrolls as one (Patrick, 2026-12-28; the list scrolled alone before).
  With no skills, Nova moves from the header to the middle,
  over "No skills yet." (`.dialog-empty`). The header draws Nova only once
  the list is known to hold something (v10.34.0): drawn while it loaded, Nova
  flashed by the ✕ on the first open after a page refresh. The editor ends
  in its own Cancel and Save.
- **The description folds** (v10.8.0, Patrick): its lead-in shows with a
  **Show more** link, and what a skill can shape and the line on what it
  can't fold open under it (`ui/Fold`'s motion), back with Show less. Folded
  by default, so the list has the modal's room.

## Verification

`test/skills/SkillsModal.test.tsx`: the list and its switch, a pasted new
skill, an edit at its version, the preview and back, a dropped file (and a refused non-Markdown
one), the Trash, and the row summary. The API client is `api/skills.ts`.
