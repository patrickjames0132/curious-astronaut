# `src/skylab`

**Skylab** (v9.17.0, stage 1 of the Lab in `OnePager.md`): one global place
for the reader's notes, as Markdown files with a folder per exploration and
a subfolder per paper; **since v10.25.0 they live on the reader's Jupyter
server** (Settings → Skylab), never this machine, and with none set Skylab
shows a connect prompt instead of its tree. **Since v9.19.0
(stage 2) it holds notebooks too**: Python cells that run, beside Markdown,
saved as `.ipynb` (`notebook/`, which has its own README). The backend half is
`services/skylab/` (its README holds the files-layer decisions: containment,
the ownership markers, conflicts, deleting).

```
skylab/
  Skylab.tsx     — the view: header, file tree on the left, the open note
                   on the right (nothing open, or no server: Nova at the
                   bench); owns the tree, the selection and the
                   actions
  FileTree.tsx   — the rows: fold, open, ⌘/⇧-click picks, a folder's +
                   (new note, notebook, folder), ⋮ (rename, delete on the
                   server), a right-click's copy, paste, delete (for
                   the pick), all floating free of the tree; a spinner on a running
                   notebook, and on a folded folder holding one (stage 5)
  NoteEditor.tsx — one note: CodeMirror 6, the KaTeX preview, Undo and
                   Redo, and the "changed on the server" banner
  useAutosave.ts — saving a file a moment after each change, never over an
                   edit made elsewhere; shared by notes and notebooks
                   (v9.19.0, lifted out of NoteEditor; the `Autosaver`
                   class since stage 5, so a notebook saves with no view)
  useSkylabRunning.ts — the notebooks running now (the rail and the
                   file tree), and whether one in a paper's folder is (that
                   paper's Skylab card; stage 5)
  notebook/      — the notebook (v9.19.0): cells, kernel, outputs, .ipynb
  SkylabNova.tsx — Nova at the bench while nothing is open, and the way to
                   ask there: standing in for the floating astronaut
  SkylabIcon.tsx — the beaker, shared by the rail, the card and the header (bubbling: the rail's working mark, folded or open since v9.75.0)
  paths.ts       — pure rules over workspace-relative paths
  onScreen.ts    — the file on screen, for Nova (v9.21.0)
  proposals.ts   — Nova's changes waiting to be accepted or rejected
                   (v9.21.0)
  ProposalView.tsx — one proposal inline: red and green, Accept, Reject
  NovaReview.tsx — Keep all / Revert all for an Autonomous answer's changes
                   (stage 5, step 4), in the notebook and under the chat
  NovaAsides.tsx — around Nova's chat: earlier chats elsewhere, Accept all
  openPaperRef.ts — a place Nova names, opened in its paper's Reader;
                   usePaperPlaces
  readerTrip.ts  — opening a paper from a link, and the way back to Skylab
  SkylabReturnPill.tsx — Back to Skylab, over the Reader a link opened
  SkylabCrumbs.tsx — where you are, in the header: a breadcrumb with copy
  SkylabMarkdown.tsx — a notebook's Markdown cells and a note's preview:
                   math, Reader links, web links in a new tab
  useSkylabView.ts — what Skylab lends Nova, askSkylab and proposeAnswer
                   (v9.21.0)
  highlight.ts   — what a highlight in the file says and where it's from,
                   for the highlight menu (v9.55.0)
  openRequest.ts — asking the shell to open Skylab at a file (v9.21.0)
  handoff.ts     — Continue in Skylab: where a question would continue,
                   and the click that takes the chat there (2026-12-27)
  revealCell.ts  — opening a notebook at one of its cells, from a run's
                   chip in the chat (v9.36.0)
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
- **The Skylab card on a library source's home** (2026-12-22) opens Skylab
  at the source's own folder, `Library/<source>` (`/api/skylab/locate` with
  `{source}`, `services/skylab/README.md`), in front of the source, so
  closing Skylab lands back on its home. A place link in a file there
  (`openPaperRef`, the file's paper carrying `source`) opens the source's
  Reader where it was left (`requestSourceReader`): the places Nova names
  are the text view's to find, and a source has only its PDF. Back to
  Skylab puts the source back on the tool it showed (`returnSourceTool`).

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


**The header says where you are** (v9.21.0, `SkylabCrumbs`): the Jupyter
server (by its host, since v10.25.0), the folders, and the open file (or the folder whose page is
showing) as one breadcrumb, which replaced the root alone up here and each
editor's own path bar below (Patrick). Long paths shorten in the middle,
the folders first; the whole path is its tooltip, and ⧉ copies it as the
server names it (the server's address at the top, which the tree sends as
`root_path`). A folder in it opens its page, as
the tree does. The header's status lines ("Opening …", "Now in …") keep
their words beside it, up to a cap, and the breadcrumb gives way.
## Nova beside Skylab (v9.21.0, stage 4)

Settled with Patrick on 2026-12-03, all three of his picks:

- **The exploration's chats.** Nova talks in the same chats as everywhere
  else, its questions tagged **`<file> › Skylab`**; a click on the tag
  reopens Skylab at the file.
- **The change shown first.** Nothing Nova writes lands unseen.
- **Notes too.** Nova works beside a note as well as a notebook.

And more from his browser tests of it:

- **Proposals, as Windsurf does them.** Every change Nova writes waits in
  the file, inline, red and green, with **Accept** and **Reject** there and
  under its block in the answer. This replaced a first take with a preview
  dialog and an Ask first / Automatic setting: Patrick dropped the setting,
  since a change should always be accepted. Running code is stage 5's, where
  the run modes come in.
- **A notebook that explains itself.** Nova's code came bare, so the
  framing asks for a Markdown cell before each code cell (what it does, the
  paper's section and equation, how the names map to its symbols), and a
  `markdown new` block is proposed as a Markdown cell.
- **Notes get the same.** A Markdown block beside a note proposes **Add to
  note** or **Replace note** (`markdown append`, `markdown note`).
- **The paper first.** Nova was reading the paper (its answers cited the
  sections) but showed only its web and library searches, and ran them every
  time. The answer now opens with a **📖 Read _paper_** step, the framing
  tells it the paper is its source and searching is the exception, and the
  paper card sends the arXiv id (`documentRef`) so it reads the structured
  text with its equations, not the PDF.

How it fits together:

- **Nova docks beside Skylab.** The shell puts Skylab inside the body, in
  front of the paper's surface, which stays mounted behind it, hidden, so
  Nova stays where it is and docks beside it like any view (right, bottom or
  floating). While it's closed, its astronaut floats over an open note;
  with nothing open, the large Nova there is what you click (`SkylabNova`,
  Patrick: two of Nova looked odd; it glows green under the pointer), and the floating chat pops out of it.
- **The file on screen** is registered by its editor (`onScreen`): its
  path, its text as it stands (unsaved edits included), the cell in focus,
  and the edits an accepted proposal makes (a notebook's cells, a note's
  text). `useSkylabView` reads it, and `askSkylab` sends the file, its text
  and the focused cell to the backend's `skylab` view, which adds the paper
  the file's folder belongs to.
- **Nova labels each block** with where it goes (` ```python cell=3 `,
  ` ```python new after=7 `, ` ```python new ` for the end, the same with
  `markdown`; beside a note ` ```markdown append ` or ` ```markdown note `),
  read by `notebook/novaEdits`. New cells once went under the cell in focus,
  so a trained agent's rendering landed near the top of the notebook
  (Patrick); now Nova places each, and a bare `new` is the end.
- **An answer's labelled blocks are proposed as they're written**
  (`proposeAnswer`, on `streamAnswer`'s `onProse`, after every token):
  each the moment its fence closes, so Accept and Reject show while Nova is
  still writing (Patrick: not only at the end). The answer remembers what
  it proposed, so one rejected mid-answer isn't proposed again; a block
  written before an answer failed stays proposed, since accepting is still
  the reader's. A `cell=n` or `after=n` is found by number then; new cells
  after one cell, or at the end, wait in order. Only while that file is
  on screen; otherwise, and for an unlabelled block once the answer ends,
  its buttons (**Insert as new cell**, **Replace cell n**, **Add to note**,
  **Replace note**) propose it. A block still being written shows nothing.
- **`proposals`** holds them all, in memory, this session: pending,
  accepted (with its **Undo**), or rejected. The notebook shows a changed
  cell's diff in place of its editor, and a new cell after the one it would
  follow, layered like a cell (Patrick): the proposal's box at the cells'
  width with its header (Accept, Reject) across the top, and the lines in an
  inner box past the cells' gutter, as a cell's code sits
  (each line's + or − in the gutter, where a cell's run button sits, its
  text in a column of its own so wrapped lines keep their indent and copied
  code leaves the marks behind: Patrick's idea)
  (`ProposalView`, long unchanged runs folded); a
  note shows one proposal at a time in place of its text. With more than
  one waiting, a bar offers **Accept all** and **Reject all**. A run of new
  cells keeps its order however they're accepted (`anchorOf`). Accepting
  needs the file on screen; from elsewhere the answer offers to open it.
  Under a waiting block it's just **Accept · Reject · Show** on one line
  (Patrick: the "waiting for you" line went); what waits is in their
  tooltips. **Show** scrolls the file to the change and makes it glow a
  moment, so the eye finds it even when it was already in view.
- **Accepted changes are ordinary edits**: a notebook's commit at once and
  save, rebuilding only a replaced cell's editor (rebuilding every cell
  threw the page back to the top, Patrick); a note's go through CodeMirror, so ⌘Z takes them back too, and the
  Undo under the block only acts while the note is as the change left it.
- **Following earlier chats isn't a quiet switch** (Patrick: it looked like
  a dead link). Skylab's header says **Opening *exploration*…**, then
  **Now in *exploration*** (the whole sentence on hover, cleared after a few
  seconds), and Nova's panel opens on the chat that asked most about the
  file (`skylab_chats` names it), not whichever was last open there. The
  pointer itself sits under Nova's header, with a ✕, as well as over the
  file.
- **Nova's astronaut over Skylab** starts in the bottom-right corner, not
  the top-right, where the notebook's Saved and the note's status sit; once
  dragged, it keeps its own spot.
- **Banners over the file** have a ✕: the notebook's notices (a copied
  interpreter path, say), and **"This notebook was created in …"**
  (`EarlierChatsBanner`, dismissed per file for the session): the
  exploration whose folder the file is in, when it isn't the open one
  (`workspace.exploration_of`), linking there with Nova on the file's chat
  if there is one. Nova's panel keeps its own line, "Earlier chats about …
  are in …", about where the chats are (Patrick wanted the two worded
  apart).
- **Around the chat** (`NovaAsides`, lent as the view's `notice` and
  `footer`): **Accept all / Reject all** under the last message, as over
  the file; and, over the ask bar, **where the file's earlier chats are**.
  Skylab is global but chats are each exploration's, so from another one a
  file's conversation was out of sight (Patrick, choosing a pointer over
  switching chats for him). `GET /api/skylab/chats` finds the explorations
  that asked about it; a click opens one with Skylab kept at the file (a
  window event; the shell lets that one exploration switch through without
  closing Skylab).
- **Places in the paper are links** (Patrick: "Section 4.2" should link,
  as the web finds do). `remarkPaperRef` marks "Section 4.2", "§3",
  "Appendix B", "Eq. (5)", "Figure 3", "Table 1", "Algorithm 1" in any
  answer; the Skylab view lends `openPlace` only for a file in a paper's
  folder (`GET /api/skylab/paper`), so elsewhere they stay words. A click
  (`openPaperRef`) resumes the paper's thread in this exploration, or opens
  it as a new paper thread (Patrick's choice), shows its Reader, and leaves
  the place for it (`reader/paperRefs`), which the Reader jumps to once its
  text is in. The shell's Skylab-closing key includes the tool, so the
  paper whose card home Skylab was opened from still shows its Reader. A
  place the paper hasn't (or a PDF-only paper) opens the Reader at the top.
  **Nova's own links to the paper count too**: its first answers linked
  places itself ("[Section 2](https://ar5iv…/1312.5602#S2)"), and the
  plugin's link inside that web link let the web link win, off to the paper
  online (Patrick). Now the plugin leaves links' words alone, and
  `AnswerMarkdown` reads a link to an arXiv or ar5iv paper as a place: its
  anchor first (the Reader's ids are the same LaTeXML ids, `S2`, `S2.E1`),
  then the place its words name. A link to another paper opens in a new tab;
  every other link always did. The framing also asks for places as plain
  words, never links.
  **The file's own Markdown follows the same rules** (`SkylabMarkdown`): the
  notebook's Markdown cells, which is where Nova's accepted explanations
  land, and a note's preview. They rendered bare Markdown, so their web
  links replaced Curious Astronaut in its own tab and their sections weren't
  links (Patrick, the second time round: those were the links he'd
  clicked, not the chat's). Both editors provide the opener
  (`usePaperPlaces`, shared with Nova's view) for a file in a paper's folder.
  **The trip there and back** (`readerTrip`, Patrick's next test):
  - a file in **another exploration's** folder opens that exploration's
    thread for the paper (`paper_of` names the folder's exploration; the
    shell lends its exploration switch), not a new paper here, which had
    meant fetching it again;
  - while it opens, Skylab's header says **Opening _paper_ in the
    Reader…** with a spinner: a lookup, a switch or a new paper fetched
    can take a while, and the link looked dead until the paper appeared.
    Skylab's rail item and its card on a paper's card home spin too, in
    case the reader left Skylab meanwhile (in the folded rail, in the
    beaker's place);
  - the Reader it opened shows **Back to Skylab** (`SkylabReturnPill`,
    drawn by `tools/ScrollNav` in the ↑'s place: one pill, Patrick) where
    the link landed it, until the reader scrolls the page themselves (a
    wheel, a touch, the keys, the scrollbar, heard on the document since
    the page isn't there until the text is), then Back to top, and Back to
    Skylab again at the top;
  - Back to Skylab is the shell's (`requestSkylabReturn`): back to the
    exploration, then the thread and tool that were under Skylab when the
    link was clicked (the trip keeps them), then Skylab at the file, with
    its close-on-change rule held off meanwhile. So closing Skylab after
    lands on the card home it was opened from, not on the Reader the link
    left behind it (Patrick). The link closes Skylab itself (`requestSkylabClose`): after Back to
    Skylab the Reader is already the thread's tool, behind Skylab, so the
    shell's thread-or-tool rule saw no change and the link again did
    nothing (Patrick). The place is left for the Reader a frame later,
    once it shows, since a hidden Reader can't measure where to scroll.
- **Fix with Nova**, under any error output, focuses the failing cell, opens
  the dock and asks why it failed, so its answer's change aims at that cell.

## Continue in Skylab (the hand-off, 2026-12-27)

Asked to implement something anywhere but Skylab (a chat, the Reader, a
paper's graphs, a library source), Nova offers to continue in a notebook:
a **Continue in Skylab: _name_** button under its answer, in Skylab's
purple with the beaker. Patrick's three choices:

- **Nova offers, the reader clicks.** Nothing opens by itself, as stage 4
  chose proposals over auto-apply. The button waits for the answer to end,
  since a click asks a new question and would supersede it.
- **The chat moves to the file.** The same chat, docked beside the
  notebook (`dockChatSet`, then `keepChatInView` opens the dock), its next
  question tagged `<notebook> › Skylab`; where it started keeps the
  exchange that offered it.
- **Nova starts straight away.** The task is asked the moment the notebook
  is on screen, through `assistant/pendingAsk` as a placed lecture is (its
  match includes the file's path, since a Skylab tag names a file), and in
  Autonomous it waits for the notebook's kernel first (`askSkylab`), so
  Nova can run what it writes.

How it fits together:

- **The home** (`handoff.skylabHomeOf`): the folder a question would
  continue in, named by its owner as the paper's Skylab card names it (the
  exploration and the paper, by the ref Nova reads it by; a library source;
  the exploration alone for General or several papers). Every ask outside
  Skylab sends it (`skylab_home`, in `askAssistant.streamAnswer` and
  `teacher/useConversation`), so Nova's `skylab_notebooks` can list the
  notebooks already there, and the offer keeps the home it was asked with,
  so a click opens that folder whatever is on screen by then. Saved on the
  answer (`ChatMsg.skylabOffer`), so the button survives a reload.
- **The click** (`requestSkylabHandoff`, heard by `App.tsx`): Skylab opens
  at once with "Opening _name_…" in its header, `POST /api/skylab/handoff`
  finds the notebook Nova named or makes it (the folder too, the first
  time), then Skylab moves to it. With no Jupyter server set, Skylab stays
  at its connect prompt; the backend offers nothing then anyway.
- **Not in Skylab itself** (`Teacher`'s `continueInSkylab`), where the
  notebook is already open.

## Nova runs cells (v9.36.0, stage 5's spike)

With the run mode `autonomous`, Nova runs the notebook's cells in its own
kernel and reads what they print (`researcher/running.py`). In **Accept
edits** (`ask` on the wire, the default) it proposes and the reader runs,
and the server is never sent leave to run.

- **The switch** (v9.42.0, `RunModePicker`): ▷ in Nova's bar while a
  notebook is open (the view's `barControl`), or **Shift+Tab** in the
  question box (`onShiftTab`, as in Claude Code). Autonomous shows the
  budget (cell runs, tries per cell, minutes; each field keeps a typed
  draft, digits only, 1 to its cap) and a plain warning that Nova's code
  runs with the reader's permissions, pointing to Settings → Skylab to run
  it elsewhere. **With a Jupyter server set** (stage 7, v10.18.0) it says
  where instead, in the accent's colour rather than amber: the server's
  host, reaching what that machine and its mounted folder allow. It asks
  `GET /api/skylab/python` (whose `server` names it) each time it opens
  in Autonomous, since Settings may have changed. The line over the bar names the mode, and the
  notebook's header wears a pill: grey "Nova: Accept edits", amber "Nova:
  Autonomous". The mode was called *Ask before running* until Patrick
  renamed it to match the pill.
- **Where it lives:** `runSettings` keeps mode and budget in this browser
  (`localStorage['skylab.run']`), and `askSkylab` sends them; a note always
  asks. A browser starts in Accept edits until the reader picks Autonomous
  (Patrick, 2026-12-27). The spike's old flag (`skylab.runMode`) is ignored
  and cleared on load; it used to start a browser in Autonomous that never
  chose it.

- **The editor lends its kernel** through `onScreen` (`SkylabFile.kernel`),
  and `askSkylab` sends it with the mode. The kernel is the notebook's
  session's (`notebook/session`, step 2), so it lives on when the reader
  leaves the notebook, and so does Nova's answer's run in it.
- **A run shows as the reader's own do.** The kernel's events come back
  through Nova's answer as `cell_run` events; `showNovaRun` finds the cell by
  the number Nova ran it by (once, at `start`, so the run stays with its
  cell) and hands each event to `SkylabCells.novaRun`, which the notebook's
  session applies with the same `showRun` its Run button uses: the `[*]`,
  the outputs streaming in, whether the notebook is on screen or not.
- **The chat's chip** ("▶ Ran cell 7 of dqn.ipynb · error"): its
  blue outcome opens the notebook at that cell (`revealCell`). The cell
  waits there until the notebook's editor has loaded and takes it, or the
  editor already showing the file hears the window event; it's selected,
  scrolled to the middle and lit a moment (`nb-cell-shown`). The chip
  keeps the path, the number and (since v9.52.1) the cell's id, so a saved
  turn's still works and lands on its cell wherever it has moved; a chip
  saved before the ids goes by the number.
- **Cells by id** (v9.52.1). Nova's events carry each cell's nbformat id
  (`cell_id`, and an insert's `after_id`), and `showNovaRun` /
  `applyNovaEdit` find cells by it, so cells the reader adds or deletes
  during an answer don't move where Nova's edits and runs land. A cell
  Nova adds takes the id the server made (`insertAfter`/`insertFirst`'s
  `id`, unless taken), so its later runs find it. The number is the
  fallback, for a notebook that sent no ids.
- **Nova edits as it goes** (v9.38.0). Its `write_cell` / `insert_cell`
  come back as `cell_edit` events, and `applyNovaEdit` makes each in the
  notebook's session at once (`SkylabCells.replace`, or `insertAfter` the
  cell before, or `insertFirst` for cell 1: Nova's `after=0`, the way into
  an empty notebook, whose edit used to be dropped), so it lands on the notebook's Undo like any change. Edits
  arrive in order, so Nova's numbering and the notebook's agree unless the
  reader adds or deletes cells meanwhile. Since step 2 an edit lands, and
  saves, even after the reader has left the notebook.
- **Keep all / Revert all** (step 4; decision 1(a), Patrick 2026-12-09:
  the run mode picks the review shape). Edits still land as Nova works,
  each on Undo; the session remembers each cell an Autonomous answer
  rewrote, added or ran, as it was before (`autonomousCells`, used by
  `applyNovaEdit` and `showNovaRun`; an accepted proposal goes through
  `novaCells` and isn't reviewed again). Once the answer ends
  (`beginNovaAnswer`'s release) `NovaReview` shows "Nova changed N cells ·
  Keep all · Revert all" over the cells and under the chat, and the changed
  cells wear a purple edge (`nova-changed`). Revert all restores them, code
  and outputs, and removes the added ones, as one Undo step; the kernel
  can't be put back, so when Nova had run cells a note says the kernel
  still holds what they ran, with Restart (the catch the OnePager names).
  Changes from several answers gather into one review until the reader
  decides.
- **Runs outlive the view** (step 2). The notebook's cells, kernel, queue
  and saving live in its session (`notebook/session`, see its README) for
  as long as the page is open, so a run goes on when Skylab closes or
  another file opens, the reader's or Nova's, and reopening the notebook
  shows what streamed meanwhile. The paper's **Skylab card says
  "Running…"** while a notebook in its folder runs (`useSkylabRunning`:
  each `skylab:<path>` key in `tools/busy`, matched to its paper by
  `paperOfFile`, by paper id). The card alone doesn't say which notebook,
  or show up when the reader lands on another paper's page (Patrick, at
  review: Skylab opened from the rail, then left onto the exploration's
  last thread), so **the rail's Skylab item says "Running…"** while any
  notebook runs, naming them in its tooltip, and **the file tree spins on
  each running notebook**, and on a folded folder holding one so it can be
  found (`useRunningNotebooks`). The chip: "✎ Edited cell 3 of dqn.ipynb · updated".
- **Nova's hint and ⓘ tip follow the mode**, and the Skylab tour has a stop
  on the switch itself ("Execution Modes", since v9.49.0), which names both
  modes and Shift+Tab.

## Rare cases worth remembering (v9.21.0)

Collected at Patrick's request, so the edges of how a file knows its paper,
and how chats follow a file, aren't rediscovered the hard way.

**How a file knows its paper.** `paper_of` asks, in order:
1. **The notebook itself.** A notebook made in a paper's folder records the
   paper in its own metadata (`metadata.curious_astronaut.paper`), and keeps
   it wherever it's moved. So does an older notebook the first time Skylab
   moves it out of a paper's folder: it takes the paper of the folder it's
   leaving.
2. **The nearest paper folder above it** (its hidden `.skylab.json`). Notes
   are plain Markdown with nowhere to carry a paper, so a note always goes by
   its folder.

What follows from that:
- **A note moved into another paper's folder** belongs to that paper now:
  Nova reads that paper, and "Section 4.1" in it opens that paper's 4.1.
  Nova's own links to the original paper's arXiv page don't match the
  folder's paper, so they open in a new tab.
- **A note (or a loose notebook) moved to Skylab's top level or an
  exploration's folder** has no paper: places are words again, and Nova
  answers about it without a paper.
- **A notebook copied in JupyterLab** keeps the paper it carries, wherever the
  copy lands, even into another paper's folder.
- **A notebook moved in JupyterLab** out of its paper's folder, if it was made
  before notebooks carried their paper, goes by its new folder: only a move
  made in Skylab gives it its paper first.

**When a place link fetches a paper into a new thread.** Normally it opens
the paper's own thread, in the exploration whose folder the file is in,
switching to it. It fetches the paper again only when there is no such
thread to open:
1. **That exploration was deleted.** Skylab never deletes your files, so its
   folders stay; the link opens the paper in the exploration you're in.
2. **The paper's thread was deleted** from its exploration while its Skylab
   folder stayed.
3. **An older paper folder was moved out of its exploration's folder.** Paper
   folders made before v9.21.0 don't name their exploration; it's read from
   the exploration folder they sit in, and outside one it's unknown, so the
   link looks in the exploration you're in.
The fetch can take a while; Skylab's header, its rail item and its card all
show "Opening … in the Reader…" meanwhile.

**Chats that follow a file.** A question asked beside a file is tagged with
its path. Renaming or moving the file, or a folder above it, **in Skylab**
rewrites those tags in every saved exploration (and in the chats loaded
here), and its waiting proposals follow it. Not covered:
- **Moves and renames made in JupyterLab**: the tags keep the old path, so those
  answers lose their Accept/Reject and links beside the file, and their tags
  open nothing.
- **A deleted file**: its tags open nothing.
- **Proposals** live in memory only: a reload forgets the waiting ones (the
  answer's buttons can propose them again).

## The tree

Folders come first, then files, case-insensitively, as the backend sends
them. **Clicking a folder closes the open note**, back to that folder's
"+ New Note" page, and **clicking the open note again closes it**, selecting
its folder (Patrick, v9.17.1: the editor was a dead end). The page's button
says just **+ New Note**; the folder it goes in is its tooltip, since a
paper's title made the button run the width of the page. A note shows without its `.md`. Other files are listed but greyed out,
because stage 1 opens notes only. Selecting a folder, or a note inside it,
makes it **where the page's + New Note and + New Notebook put things**
(`targetFolder`); a folder's own **+** makes a note, notebook or folder
inside it. A new note
or folder opens straight into a rename, so it gets a real name. The note
editor doesn't steal the focus from that rename.

Rename is in place, like the rail's rows (Enter or blur commits, Esc
abandons). Renaming a folder carries the selection, the unfolded folders and
the open note along with it (`movedPath`). **🗑 Delete acts at once**, like
the rail's own Delete. Since v10.25.0 it is the Jupyter server's delete,
into its trash where it keeps one (its tooltip says so); until then it was
the system Trash, so a slip could always be put back. Two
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

**Pick several rows with ⌘ or ⇧** (v9.54.0, Patrick). ⌘-click (Ctrl
elsewhere), with or without ⇧, adds a row to the pick or drops it, and the
row a plain click had selected joins the first one, as in Finder. ⇧-click
picks the run of rows **on screen** from the last row clicked to this one
(`visibleRows` in `paths.ts`: a folded folder's children aren't on screen,
so they aren't picked). Neither opens, closes or folds anything; a plain
click drops the pick, and so do Escape in the tree and any rename or move,
since a pick names paths. **Picked rows draw as one band per run**, as VS
Code's explorer does (Patrick): `FileTree` marks each picked row whose
neighbour on screen is picked too (`joins-above`, `joins-below`), and those
edges go square, so a run is one rounded block across the tree's width. No
focus ring inside it: Chrome lights one on the clicked row once ⌘ has been
pressed, which cut the band in two.

**A right-click opens Copy, Paste and Delete** at the pointer (Patrick),
acting on the whole pick when the row is part of one, else on the row; Paste
is there but unavailable until something is copied. **⋮ stays the row's
own**, Rename and Delete for that row alone. **⌘C and ⌘V** do the same from
the keyboard while focus is in the tree (never in a rename's box): ⌘C copies
the pick, or the selected row; ⌘V pastes into the folder of the row last
clicked. A row inside a picked folder goes with the folder, never twice
(`groupOf`). Copy keeps the paths in Skylab (not the system clipboard) until
the next Copy, so one copy can be pasted more than once. **Paste** lands in
the row's folder, or the folder itself for a folder's row, through the
backend's `copy`, which numbers a taken name rather than refusing it. Delete
trashes each, the open note and any notebook session among them closing
first, as for one.

**Dragging a picked row carries the whole pick** (`dragGroup`): they all dim
while carried, `canDrop` refuses a folder inside any of them (or one that
already holds them all), and the drop moves each that isn't already there.

Files Skylab can't open (a `.pt`, a log, an image) are greyed and do nothing
on a plain click, but they're `aria-disabled` rather than `disabled`, so ⌘
and ⇧ can still pick them.

**The tree's panel resizes and folds** (v9.20.1, Patrick). Drag its right
edge, as with the app's other side panels: `ui/useResizablePanel` with
`side: 'left'`, 200–560px, and at most 45% of the window, the width
remembered. **«** at its foot folds it to a 34px strip with a **purple
folder** at its top, *File Explorer*, and **»** at its foot, which opens it
again. **The folder opens the tree in a modal beside the strip** (Patrick,
2026-12-15; until then it unfolded the panel too), as the folded app rail's
speech bubble opens the explorations: the same native `<dialog>` and frame
(`.explorations-dialog` in `shell/shell.css`), placed by the folder's own
position. One tree is mounted at a time: it moves into the modal while
that's open, so the rename that greets a new note happens in the tree on
screen. Files nest deeper than explorations, so in the modal the names keep
their full length and the tree **scrolls sideways** as well as down, under a
header that stays put. Opening a note or notebook from it closes it; a
folder only unfolds. Escape closes it, except mid-rename, where it abandons
the rename. **A row's menus float above it** (v9.52.0, Patrick): a
folder's **+** offers *New note*, *New notebook* and *New folder* inside it,
and **⋮** keeps *Rename* and *Delete*. Both are `position: fixed`, placed
under the button they opened from (above it when the window has no room
below), as the explorations' row menus are, so neither the modal nor the
panel, both scrolling, clips them; a scroll that moves the row, or a
resize, closes them. Dragging well past
the floor folds it too, and dragging the strip outward reopens it, as the
app's left rail does. « sits at the open panel's right end, by the edge it
folds toward. It opens at
340px by default. Open or folded is
remembered. **Folding and opening animate**: it's one panel whose width
eases between open and its strip, with the docked panels' timing
(`--motion-panel`). Its contents ride in an inner layer that keeps the open
width (`.skylab-side-inner`), so they're clipped away rather than reflowed
mid-motion, and they fade as they go (`inert` while folded). There's no
animation mid-drag, so the edge tracks the pointer, and none under reduced
motion. **The panel has no row of new-item buttons** above the tree any
more (v9.53.0, Patrick): the + Note / + Notebook / + Folder row went, with
the container query that dropped its words when narrow and its tour stop.
Things are made from a folder's **+** and the empty page's buttons.

The tree is re-read after every change and **whenever the window regains
focus**, so notes made or moved in JupyterLab show up on return, and when
Settings closes, so a server set there shows its files at once. A refusal
from the server (a name taken, a note gone) shows in the header.

**No Jupyter server set** (v10.25.0, Patrick's call: a connect prompt): the
tree comes back 409 `noServer` (`needsServer`), and the whole body says
Skylab works on a Jupyter server, how to start one
(`jupyter server --ContentsManager.allow_hidden=True`, or the kernel image),
with **Open Settings** at Skylab's section. **A server that is set but
down** (v10.45.0, Patrick; a 502, `serverDown`) keeps the usual page, with
what went wrong in place of its main text, and **Try again** and Open
Settings in place of + New Note and + New Notebook, which couldn't work. It
also recovers when the window regains focus. With a file open, that stays on
screen, unsaved writing and all, and the header says it instead. A paper's Skylab card opens it
the same way, since its folder can't be found without a server.

## The note

- **CodeMirror 6**, chosen over a plain textarea because stage 2's code
  cells need it anyway. The editor has history, the default keymap with Tab
  indenting, Markdown highlighting in the app's own colours (`NOTE_HIGHLIGHT`,
  via CSS variables, so it follows the theme), and line wrapping.
- **Undo and Redo** are CodeMirror's history: Cmd/Ctrl+Z and
  Cmd/Ctrl+Shift+Z, and since v9.25.0 **Undo and Redo buttons** (the
  notebook's circular arrows) at the left of the note's bar,
  each on only while there's a step to take (`undoDepth`/`redoDepth`). A
  click puts the focus back in the text. Nova's accepted change is written
  through the editor, so it's one step of the same history. A notebook's
  history is its own, notebook-wide: see `notebook/README.md`.
- **The preview is the chat's own Markdown**: `react-markdown` with GFM,
  `remark-math` + `rehype-katex`, through `notation/prepareMath`, in the
  shared `.md` styles. So `$x^2$` reads the same here as in Nova's answers.
  **Preview** in the header hides or shows it, remembered in localStorage.
  Below 900px it stacks under the note.
- **Autosave**: `SAVE_DELAY_MS` (700ms) after the last keystroke. The status
  line says Editing…, Saving…, Saved, Couldn't save (with the reason on
  hover) or Changed elsewhere.
- **It never clobbers an edit made elsewhere.** Every save names the
  version the note was read at: its modification time, kept as the string
  the server sent. As a number it was rounded (19 digits, past 2^53), and
  every save was a false conflict (`docs/bugs/`). If the file changed since,
  because another editor or a sync client touched it, the server answers 409
  and a banner offers **Keep this version** (save again, naming the time the
  server has) or **Load the saved one**. Autosave waits while the banner is up.
- **Leaving a note sends a save still waiting** (unmount). Skylab calls the
  editor's `flush()` before renaming the open note or a folder above it, so
  the save can't land under the old path and resurrect it, and `discard()`
  before trashing it, for the same reason.

### The highlight menu (v9.55.0)

Highlight anything in the open file, a note's source or preview, a cell's
code or rendered Markdown, an output, and the shared `selection/` pill
offers **Explain · Simplify · Chat**, as in the Reader (Patrick). Explain
and Simplify ask Nova about the file at once (`askSkylab`, so the question
carries the file and is tagged with it, like any asked in Skylab); Chat
attaches the passage to Nova's bar. App hands Skylab `onAssistant` only
while Nova is set up, and the menu is absent without it. The quote is
keyed `'skylab'` in App's `quote` state, so it shows over the bar while
Skylab is up and not beside a paper.

Two readings worth knowing (`highlight.ts`):

- **Text in an editor is read from CodeMirror**, not the page. A CodeMirror
  line is a `<div>`, so the browser's reading of a range runs lines together
  and only sees the lines on screen; the editor's own selection is the text
  as written, indentation and all. Elsewhere it is the shared reading
  (formulas as LaTeX).
- **Where it's from names the cell**, by `Cell`'s `data-cell-number`:
  "cell 3 of “q.ipynb”", "the output of cell 3 of …", or the file's name
  in a note, so the question reads on its own later.

## Help surfaces

`tour/steps.ts` has a **SKYLAB_TOUR**, auto-run on the first open under
`TOUR_KEYS.skylab`. Reorganized in v9.49.0 (Patrick: thin, out of order, and
pointing at a folded tree) to run in the order the work does: what Skylab
is and its two ways in; the files (the server they're on, then the tree, whose
stop also says what a note and a notebook are, since v9.53.0 dropped the
stop on the + Note / + Notebook / + Folder row along with the row);
writing a note; running a notebook; then Nova (what it reads, Chat with
Nova, the docked panel's stops every tool tour shares) and, last, the
run-mode switch, whose button names its mode as the menu does, "Accept
edits" or "Autonomous" (it said "Ask" until v9.49.0). The tree's two stops stage `'skylab-tree'`:
App hands the tour's stage to Skylab as `tourStage`, and a folded tree shows
while it's set (`treeShown`), without touching the remembered choice, so
the tree folds again once the walk moves on. The home tour has
a rail stop for the beaker, and the cards tour and the Help stop name the
card. The note stop and Nova's tip in Skylab mention the highlight menu
(v9.55.0). The tooltips on the rail item, the card, the header's folder path and
the row controls describe what each does.

## Verified by

`test/skylab/`: `paths.test.ts` covers the pure rules. `Skylab.test.tsx` (the
editor stubbed) covers opening at a paper's folder, opening notes but not
other files, a new note in the selected folder, Delete, a rename
carrying the open note, a refusal in the header, closing, and the highlight
menu's Explain and Chat (and its absence without Nova). `highlight.test.ts`
covers a highlight's reading in a real CodeMirror and where it's from.
`NoteEditor.test.tsx` runs real CodeMirror in jsdom: loading and the KaTeX
preview, the delayed save naming the read time, the conflict banner's two
answers, the save on the way out, a note that's gone, and Undo and Redo.
`test/tools/ToolCards.test.tsx` covers the card's doorway.
