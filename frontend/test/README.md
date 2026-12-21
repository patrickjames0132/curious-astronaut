# `frontend/test`

The frontend test suite: **Vitest** (+ React Testing Library for the DOM
cases), mirroring `src/` the way the backend's `test/` mirrors `src/curious_astronaut/` —
a test lives in the folder matching the module under test.

```
test/
  api/
    agents.test.ts            — `routeMessage` never rejects: it fronts every
                                message, so a dead backend routes to `answer`;
                                `resolveRoutedPapers` likewise matches nothing;
                                which view each function asks the one
                                assistant from (v9.0.0)
  assistant/
    askAssistant.test.ts      — a docked question lands in the dock's chat,
                                tagged with its paper and tool, and supersedes
                                the other engine's answer there (v9.0.0)
    DockChatPicker.test.tsx   — the dock's chat picker: switch, start one,
                                delete in two clicks, never a paper (v9.0.0)
    AssistantLauncher.test.tsx — the astronaut opens the assistant, bobbing while hovered (v9.0.0)
    launcherFrames.test.ts    — his frame order: turn in, bob, turn back, no jumps (v9.9.0)
    askAt.test.ts             — asking where the router placed a question:
                                General, a parked graph, a graph built
                                quietly (v9.0.0, stage 4b)
    useTurnTags.test.tsx      — every question wears its tag; a clicked
                                one anchors its question, once (v9.0.0)
  detail/
    DetailPanel.test.tsx      — the joint loading gate: one skeleton set, one
                                reveal, once every fetch has answered
    SummarySection.test.tsx   — abstract-first with a TL;DR tab; ✦ generates
                                on the first toggle only
    useSelection.test.tsx     — a new graph opens onto the graph: selection
                                starts null and clears on every re-seed
  graph/
    model.test.ts             — formatPubDate/primaryRel/nodeRadius/cleanNode/
                                countRels/ID_RE (the pure view-model helpers)
    buildShape.test.ts        — the persisted graph shape + its corrupt-blob
                                fallbacks
    clusterForce.test.ts      — the Force layout's relation sectors and orbits
    controls/Legend.test.tsx  — the legend's conditional agent entries
    controls/FindBar.test.tsx — the collapsible find control's open/pin/clear
    controls/GraphControls.test.tsx — the action row, the shared readout, and
                                the panel's folded-by-default bar
    hooks/useDiscovery.test.tsx — a discovery's `_origin` anchor tracking
    hooks/useEscapeClear.test.tsx — Esc clears, except while typing
    hooks/useMarquee.test.tsx — the alt-drag marquee's hit-testing
    hooks/useTimeline.test.tsx — year + month fraction x-placement
  notation/
    splitMath.test.ts         — math vs. currency vs. mid-stream tolerance
    latexToUnicode.test.ts    — the canvas-label LaTeX approximation
    prepareMath.test.ts       — money is not math: what remark-math is
                                allowed to see
  settings/
    OpenWithList.test.tsx     — the apps list: New, edit in place, Enter
                                and Escape, empty rows going, move, delete;
                                found apps hidden and shown again
    SettingsModal.test.tsx    — draft/dirty/save-error, search, the config
                                -file switch
    FolderInput.test.tsx      — a folder setting (Skylab's, Skills'): the
                                default written out, saved as no setting,
                                and the 📁 folder pick
  store/
    library.test.ts           — one shared copy of the uploaded sources
    transcript.test.ts        — the exploration lecture's show/hide/drop, and a
                                routed lecture landing on its own chat turn
    threads.test.ts           — thread ownership, legacy migration, and the
                                card home: a paper opens on its cards with no
                                graph, which builds in place when opened; the
                                dock's chat, and where a tag goes (v9.0.0)
    chats.test.ts             — chats and papers, the dock's chat, mentions,
                                and tag labels (v9.0.0)
    workspace.test.ts         — hand-picked selection, and the default scope
                                (selection outranks filters)
  scope/
    resolve.test.ts           — the priority list rung by rung, the
                                empty-scope signal, periods, and the words
  search/
    useDirectSearch.test.ts   — the scout's turn completes (so the search is
                                history), and a broken run stays unfinished
  teacher/
    Teacher.test.tsx          — the panel's folding sections: the defaults,
                                the carets, tour staging, which of its two
                                homes the 📚 source picker renders in, and
                                what Enter does with the @ dropdown open
    crossView.test.tsx        — a chat across views, over a real store: the
                                Showing menu, an answer from another view
                                linking there and lighting it, and a folded
                                lecture staying folded across a remount; a
                                question placed on another paper and asked
                                back where it was typed; a placed lecture
                                taken to its graph and given there; following
                                the chat to a paper keeps it in view (v9.0.0)
    HopDots.test.tsx          — the shared indicator's accessibility contract
    ScopePicker.test.tsx      — the controlled open/close contract (popover
                                only when `open`; trigger and ✕ report via
                                `onOpenChange`)
    transcript/ChatMessage.test.tsx — a turn the router placed: beats where the
                                prose goes, and the one-click correction; a
                                question's tag, a link or plain text (v9.0.0)
    transcript/remarkCite.test.ts — [n] markers → citeref nodes, on mdast
    transcript/remarkPaperRef.test.tsx — places an answer names, links only
                                with a paper to open
    transcript/AnswerMarkdown.test.tsx — clickable `[n]` chips, end to end
    transcript/provenance.test.ts — the grounding line's honest cases
  figures/
    split.test.ts             — the <<FIG n>> interleaver's edge cases
  knowledge/
    model.test.ts             — the course rules: identity, shared
                                prerequisites, loops, routes, teaching
                                order, pruning, next lesson
    KnowledgeNetwork.test.tsx — the tool end to end over a real store, with
                                the tutor's calls stubbed and the canvas
                                swapped for node buttons; a written lesson's
                                images land inline, described and credited
    SelectionBar.test.tsx     — the selection bar folds to its icons when it
                                doesn't fit its row (widths stubbed), stays
                                named, and unfolds with room (v9.78.0)
    cards.test.ts             — the pyramid's cards: the summary and its
                                fallbacks, wrapping, a card's size (v9.79.0)
    bubbles.test.ts           — the Graph view's speech bubbles: the picture
                                shown, their place, their fade, the course
                                weights, and which fit (v9.82.0)
  reader/
    paperRefs.test.ts         — a place found by number or label; the jump
                                left for one paper's Reader
    Reader.test.tsx           — the Reader over a stubbed document: the text,
                                the contents, citation cards (v8.43.0), the
                                Knowledge Graph notes (v8.44.0), the
                                criticism notes and their card (v8.54.0)
                                and footnote clicks,
                                each reason there's nothing to read, and the
                                highlight menu's Explain, Simplify and Chat
                                into the Reader Assistant (v8.38.0), and the
                                PDF view with pdf.js stubbed (v8.40.0)
    CriticismNote.test.tsx    — a criticism note: chips by number, its
                                passage found and lit on hover, its anchor
    useCriticismNotes.test.ts — pins grouped into one note per passage
  contents/
    ContentsRail.test.tsx     — the shared contents rail: entries by
                                number, the active one, a pick, folding under
                                its own key
  criticisms/
    Criticisms.test.tsx       — the Criticisms card: the request for the
                                thread's paper, numbered criticisms and their
                                quotes, the contents (listed, clicked, folded
                                apart from the Reader's, absent when empty),
                                the retry, honest empty states, and Open
  skylab/
    paths.test.ts             — Skylab's pure path rules
    Skylab.test.tsx           — the view (editor stubbed): opening at a
                                paper's folder, notes vs other files, new
                                notes, Delete, renames, refusals
    useSkylabView.test.ts     — asking from Skylab: the file, the focused
                                cell, the tag; the tag's label and key; an
                                answer's changes proposed as each block is
                                written
    readerTrip.test.ts        — Skylab's header line, busy then clearing;
                                a trip's scrolled-away mark
    proposals.test.ts         — nothing changed until Accept; new cells in
                                order; Reject, Undo, accept-all
    ProposalView.test.ts      — the diff's unchanged runs folded
    NovaAsides.test.tsx       — the file's chats in other explorations, and
                                following one; Accept all under the chat
    openPaperRef.test.ts      — a place opened in the file's paper's Reader:
                                a new thread, or the one there, or the one in
                                the folder's exploration; "Opening…" meanwhile
    SkylabCrumbs.test.tsx     — the header's breadcrumb: folders opening,
                                the path on disk copied
    SkylabMarkdown.test.tsx   — a file's own Markdown: Reader links, the web
                                in a new tab
    SkylabReturnPill.test.tsx — Back to Skylab, only over the Reader a link
                                opened; following back to its exploration
    NoteEditor.test.tsx       — real CodeMirror in jsdom: the preview, the
                                delayed save, the on-disk conflict's two
                                answers, the save on the way out; Nova's
                                write and its proposal in place of the note
    notebook/
      CodeActions.test.tsx    — Insert and Replace proposing; Accept, Reject,
                                Undo; the fence's cell; notes; Open from
                                elsewhere; under Python and Markdown blocks
      diff.test.ts            — the line diff behind that preview
      fakeCells.ts            — an in-memory notebook's cells, for the two
                                above and novaEdits
      novaEdits.test.ts       — fence targets, cell kinds, an answer's
                                closed blocks, a note's blocks
      intelligence.test.ts    — ruff positions as offsets, completion kinds,
                                when autocomplete asks
      model.test.ts           — .ipynb read and written as Jupyter would,
                                ids, line lists, joined streams; ANSI
      Outputs.test.tsx        — the MIME choice, images, coloured errors,
                                HTML in a frame where scripts can't run
      NotebookEditor.test.tsx — real CodeMirror, API stubbed: the kernel's
                                life, streamed runs, Run all stopping at an
                                error, Interrupt, a vanished kernel, setting
                                up Python, a missing lab extra, autosave;
                                Nova's proposals inline, made on Accept
  tools/
    ScrollNav.test.tsx        — the ↑ or Back to top; Back to Skylab in the
                                ↑'s place over a Reader a link opened
    ToolCards.test.tsx        — the card home's paper header, its four
                                tool cards and the Skylab doorway, and the
                                one-time paper fetch
  tour/
    Tour.test.tsx             — step walking, absent-target skipping, the
                                three ways out
  ui/
    useResizablePanel.test.tsx — width seeding, drag direction, clamping, the
                                 viewport cap, the pointer-up persist
    theme.test.ts             — what the theme store defaults to, persists,
                                and stamps on the document
```

## The discipline (the backend's, mirrored)

- **Fully offline** — no live backend, no network. Everything covered so far
  is pure logic or self-contained DOM; when API-touching code gets tests,
  its `fetch`/SSE layer gets stubbed, never called.
- **Environment: node by default, jsdom by opt-in.** Config lives in
  `vite.config.ts`'s `test` block (`test/**/*.test.{ts,tsx}`). Pure-logic
  tests run in node; component/hook tests declare
  `// @vitest-environment jsdom` as their first line (all the RTL files do).
- **No globals** — `describe`/`it`/`expect` are imported from `vitest`
  explicitly, so the tests type-check without ambient type wiring.

## Running

- `npm test --prefix frontend` — one-shot (`vitest run`); what the gate runs.
- `npm run test:watch --prefix frontend` — watch mode while developing.
- `uv run nox -s vitest` — the same one-shot, as part of the repo-wide gate
  (`uv run nox` runs it after the backend tests; it skips cleanly when npm
  isn't on PATH, the Trivy pattern).

## What deliberately isn't tested (yet)

The force-graph canvas and the sim hooks (`graph/hooks/`) — their behavior
is mutation-heavy and visual (pins surviving filters, discoveries settling
near anchors), which the end-of-phase browser milestone exercises by hand;
jsdom has no canvas. The streaming teacher pipeline (`useConversation`) is
the next natural target: its SSE handlers can be driven with scripted
events, the same idea as the backend's `fake_claude`.

## Exploration-thread regressions

`store/threads.test.ts` covers thread identities, navigation, migration and
background ownership. `shell/useExplorations.test.ts` replaces the old single-chat
autosave tests; `shell/saveQueue.test.ts` covers ordered teardown recovery and
deletion. `teacher/useConversation.test.tsx` verifies a lecture followed by an
ordinary question includes the lecture in client-owned researcher history, and
runs the scope priority list's acceptance cases through `send`: what reaches
each agent, a message scope becoming the selection and staying (through a
mid-turn edit and a failure alike), an unmatched scope failing the turn for
either agent, and a correction re-asking for the same papers.
