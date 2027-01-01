# `src` — the Curious Astronaut frontend

React + TypeScript (strict) + Vite. State follows one rule: **a component's
state lives where the component lives; only genuinely cross-cutting state
goes to the Redux store** (`store/` — five slices: explorations, workspace, transcript,
highlight, library). Structure follows the hybrid rule: feature folders at the root
for anything with multiple consumers or render sites; single-parent
components nest inside their parent's folder (e.g. `teacher/transcript/`).

## The render-tree map (find a component by where you see it)

```
<App>                            App.tsx        — the shell
├─ left rail (collapsible)         shell/SideBar.tsx
│  ├─ brand row (the whole row collapses the rail): "Curious Astronaut"
│  ├─ ⊕ New Exploration
│  ├─ threads (💬 chats · 📄 papers · 📚 sources)  shell/ThreadList.tsx
│  ├─ explorations (⋮ → rename / delete)  shell/useSessions.ts
│  │                       autosaved by  shell/useExplorations.ts
│  ├─ folded: the 🔭 popover        shell/RailPopover.tsx
│  ├─ Sentinel (the beacon, its unread count) → its inbox, a modal
│  │                                 watch/WatchRailItem.tsx, watch/WatchModal.tsx
│  │                                 (Nova keeps watch, v10.10.0; its badge,
│  │                                 settled here 2026-12-24)
│  └─ data source · Skylab · Sentinel · 📚 Library · ✎ Skills ·
│                                   Memory (a chip) · ⚙ Settings · theme · ? tour
│                                   — the header died here in v7.8.0; the
│                                   search box had already left in v7.6.0, so
│                                   the chat bar is the app's only text input
├─ Skylab (the beaker)            skylab/Skylab.tsx — the reader's notes as
│  │                                files on disk, a full-page view over the
│  │                                hidden workspace (v9.17.0)
│  └─ notebook                     skylab/notebook/NotebookEditor.tsx — Python
│                                   cells run by a kernel of its own (v9.19.0)
├─ (at #visuals, in place of <App>) visuals/Gallery.tsx — the interactive
│                                   visuals kit's preview page (v9.97.0); a
│                                   tutor-written widget runs in a sandboxed
│                                   frame, a second page: visual.html →
│                                   visuals/frame/main.tsx (v9.107.0)
├─ (beside <App>) "Opening …"      ui/OpeningToasts.tsx — the top-right toast
│                                   while a link's paper or source opens
│                                   (v10.21.0)
├─ Library modal (📚)             library/LibraryModal.tsx — add · re-chunk ·
│                                   remove, and Add to an exploration when
│                                   picking (v10.7.0; a rail section v10.0–10.6)
├─ Library source (in front)      tools/ToolCards.tsx + reader/Reader.tsx on the
│                                   source's thread in the exploration: its card
│                                   home and its PDF, in front of the workspace,
│                                   Nova beside it (2026-12-22; the library's
│                                   viewer from v9.31.0)
├─ Skills modal (✎)               skills/SkillsModal.tsx — the reader's own
│                                   instructions for Nova, Markdown files in
│                                   a folder of their own
├─ Memory modal (a chip, `ui/ChipGlyph`) known/KnownModal.tsx — one shared
│                                   list of what the reader knows, across
│                                   every course's check-offs and chat
│                                   (2026-12-30; named "What You Know" until
│                                   2026-12-31); Nova's graduation-cap
│                                   picture (`/nova-known.webp`) still
│                                   appears by the ✕ and in the empty state
├─ Settings modal (⚙)             settings/SettingsModal.tsx (config-file editor)
├─ first-run setup                 setup/SetupModal.tsx — data keys, Nova's
│                                   vendor, then where to add either later;
│                                   once, before the home tour (v9.45.0).
│                                   setup/readiness.ts greys out what needs
│                                   an AI model while none is set up
├─ guided tour overlay (?)         tour/Tour.tsx (four phases in tour/steps.ts —
│                                   search on first launch, a paper's cards on
│                                   the first one, graph tools on the first
│                                   graph, the course on the first one; each
│                                   auto-runs once)
└─ body                            three states: in General the assistant IS
   │                                 the body (a centred landing chat) and the
   │                                 overlays get their own layer; a paper
   │                                 thread shows its card home or the tool a
   │                                 card opened, with one assistant docked
   │                                 beside it (right or bottom) or behind
   │                                 the floating astronaut (v9.0.0), talking in the
   │                                 dock's chat (store/chats.ts).
   │                                 Teacher stays at one position in the tree
   │                                 across all three, so the switch never
   │                                 remounts it — see teacher/README.md.
   ├─ card home (paper threads)    tools/ToolCards.tsx — the paper, then a
   │                                 card per tool (Citation Graph, Knowledge
   │                                 Graph, Reader, Criticisms, Frontier), and
   │                                 the Skylab card into this paper's folder
   ├─ Frontier                     frontier/Frontier.tsx — the papers that
   │                                 cited it recently, over a window the
   │                                 reader picks (v9.90.0)
   ├─ Criticisms                   criticisms/Criticisms.tsx — what the field
   │  │                              objected to, quoted from its citers, beside
   │  │                              the ways they addressed it
   │  ├─ briefing                  criticisms/Briefing.tsx — where the critique
   │  │                              stands, by Nova, citing the criticisms
   │  └─ timeline                  criticisms/Chart.tsx — when each was raised
   │                                 and addressed, folded (v10.20.0)
   ├─ Reader                       reader/Reader.tsx — the paper itself from
   │  │                              its ar5iv render (v8.37.0)
   │  ├─ contents rail             contents/ContentsRail.tsx (its own;
   │  │                              follows the reading)
   │  ├─ highlight menu            selection/SelectionMenu.tsx (shared:
   │  │                              Explain · Simplify · Chat, v8.38.0)
   │  ├─ the PDF view              reader/PdfView.tsx (pdf.js, lazy-loaded;
   │  │                              v8.40.0), with the Text/PDF switch
   │  ├─ the text                  reader/ReaderBody.tsx — blocks and runs:
   │  │                              equations (notation/ TeX), figures,
   │  │                              tables, citations, refs, footnotes
   │  ├─ citation card             reader/CitationCard.tsx — the paper a
   │  │                              citation cites, and ways on (v8.43.0)
   │  ├─ Knowledge Graph notes     reader/ConceptNote.tsx + ConceptCard.tsx —
   │  │                              the course's concepts by the sections
   │  │                              that build on them (v8.44.0)
   │  └─ criticism notes           reader/CriticismNote.tsx + CriticismCard.tsx
   │                                 — the Criticisms card's criticisms by
   │                                 the passages they're about (v8.54.0)
   ├─ knowledge network            knowledge/KnowledgeNetwork.tsx — a short
   │  │                              course on the paper's prerequisites
   │  ├─ controls (folded)         knowledge/KnowledgeControls.tsx (2D /
   │  │                              Pyramid, release, fit, clear)
   │  ├─ the graph                 knowledge/KnowledgeGraph.tsx (2D, and the
   │  │                              pyramid, v8.42.0)
   │  ├─ legend                    knowledge/KnowledgeLegend.tsx
   │  ├─ find control (🔍 → pill)  graph/controls/FindBar.tsx (shared)
   │  ├─ help ⓘ (bottom-center)    graph/controls/GraphHelp.tsx (shared)
   │  ├─ lesson panel (on click)   knowledge/KnowledgePanel.tsx
   │  │  ├─ lesson images          figures/FigCard.tsx (shared, v8.24.0)
   │  │  └─ highlight menu         selection/SelectionMenu.tsx (shared:
   │  │                              Explain · Simplify · Expand · Chat
   │  │                              here, v8.25.0; Simplify v9.58.0)
   │  └─ image lightbox            figures/Lightbox.tsx
   ├─ the assistant, docked        teacher/Teacher.tsx — one panel beside
   │                                 every view of a paper (v9.0.0), right or
   │                                 bottom; the course and the Reader lend it
   │                                 their words and asking (assistant/views.ts:
   │                                 knowledge/assistant/useCourseView.ts,
   │                                 reader/useReaderView.ts)
   ├─ the floating astronaut       assistant/AssistantLauncher.tsx — opens
   │                                 it while it is closed; dragged anywhere
   ├─ graph area                   graph/GraphExplorer.tsx
   │  ├─ overlays (from the shell): loading / error, and the ↑ back up to
   │  │                              the paper's cards  (App.tsx)
   │  ├─ controls panel (folded)   graph/controls/GraphControls.tsx
   │  ├─ find control (🔍 → pill)  graph/controls/FindBar.tsx
   │  ├─ help ⓘ (bottom-center)    graph/controls/GraphHelp.tsx
   │  ├─ the canvas                graph/canvas/GraphCanvas.tsx
   │  ├─ legend                    graph/controls/Legend.tsx
   │  ├─ detail panel (on select)  detail/DetailPanel.tsx
   │  └─ figure lightbox           figures/Lightbox.tsx
   └─ assistant (🎓)               teacher/Teacher.tsx — landing or docked,
      │                             and since v7.21.0 the SAME shape either
      │                             way. Two folding sections (Lecture above
      │                             Chat) from v7.10.0 until a `/lecture`
      │                             command replaced the button and left a
      │                             caret whose only job was hiding the panel's
      │                             contents (the command itself went in
      │                             v7.23.0: a lecture is asked for in words)
      ├─ notes over the bar        teacher/ComposerNotes.tsx (one line each,
      │                             an ⓘ with them in full when cut, v8.25.0)
      ├─ chat turns                teacher/transcript/ChatMessage.tsx (each
      │  │                          answer's clock at its top right,
      │  │                          teacher/ResponseTimer.tsx, v8.33.0)
      │  ├─ lecture beats          teacher/transcript/BeatList.tsx (a turn
      │  │                          whose answer IS a lecture, behind its own
      │  │                          caret — newest open, older ones folded)
      │  └─ inline figures         figures/FigCard.tsx
      ├─ ask bar                    the question (🗑 clear and send beside it;
      │  │                          docked, the 📚 library-filters icon, v8.28.0,
      │  │                          and the network-icon Model picker, teacher/ModelPicker.tsx,
      │  │                          v8.33.0)
      │  └─ @ suggestions          mentions/MentionSuggestions.tsx — opens
      │                             UPWARD out of the bar; anchored to it,
      │                             because it belongs to the text being typed
      │                             rather than to a control; sibling threads
      │                             above, then other explorations' chats (v9.32.0),
      │                             paper results below
      ├─ tool row (landing only)    teacher/SourcePicker.tsx over ScopePicker.tsx
      │                             (📚 Sources filter over the exploration's
      │                             sources, useSourceScope.ts; ＋ Sources with
      │                             none, v10.7.0; with the Knowledge Graph
      │                             Assistant, v8.25.0), the
      │                             network-icon Model picker, and
      │                             search/SearchControls.tsx (▽ Paper filters —
      │                             year slider, field picker), labelled chips
      │                             under the bar (`.ask-tools`). Docked there
      │                             is no row: 📚 moves into the bar and the
      │                             filters aren't shown (v8.28.0)
      ├─ "working" dots            teacher/HopDots.tsx (the send control, and
      │                             a bubble awaiting its first token)
      └─ figure lightbox           figures/Lightbox.tsx (same instance type as above,
                                    but GraphExplorer and Teacher each own their own)
```

`assistant/` (the docked assistants' shared panel and stream engine) and
`selection/` (the highlight menu) joined it in v8.38.0, when the Reader
became the second user of what the Knowledge Graph had built.

`figures/` is the frontend's first true multi-consumer, root-level folder:
`Lightbox.tsx` was promoted from `teacher/figures/` once the detail panel became
a second caller, and `FigCard.tsx` + `split.ts` followed it in v8.24.0, when
lesson images made the knowledge panel a third (`teacher/figures/` is gone) —
see "the hybrid rule" above.

Non-visual folders: `api/` (the typed backend client — the only layer that
knows URLs and SSE frames), `store/` (the five slices + typed hooks),
`notation/` (the cross-cutting math renderer — `<MathText>` for the DOM
surfaces, `latexToUnicode` for canvas node labels), `graph/hooks/` +
`graph/model.ts`/`theme.ts` (the sim machinery), `ui/` (cross-cutting UI
utilities — `useResizablePanel` for both right-docked panels),
`mentions/` (the chat bar's `@` lookup for papers, sibling threads and, since
v9.32.0, other explorations' chats — its grammar, typeahead and dropdown), `scope/` (which papers a turn is about — the message → selection →
visible priority list both agents share), `search/useDirectSearch.ts`,
`shell/useSessions.ts`, `detail/useSelection.ts`,
`teacher/useConversation.ts` (each feature's state/logic hooks).

(`commands/` sat here from v7.21.0 to v7.23.0 — the `/lecture` command's
grammar and menu. It went when the router learned to read a lecture's scope
off the words, which a two-value command could never express; its shape —
`mentions/` minus the network half — is in `docs/history/` if a command
system is ever wanted again.)

Every folder has its own README with the full story — this file is just the
map. Verified by `npm run build` (strict tsc + Vite) and oxlint; behavior
by the end-of-phase browser milestone.

One oxlint rule is worth calling out because it encodes a house convention
rather than a correctness check: **`id-length`** (`min: 2`) is the frontend
half of CLAUDE.md's no-single-letter-identifiers rule — the backend half is
`check_identifiers.py`. It runs over `src/` and `test/` alike. Two
deliberate settings:

- **`properties: "never"`** — object-literal keys and member access are
  exempt, because those names are usually not ours: react-force-graph's
  `node.x`/`.y`, a `VLink`'s `_s`/`_t`, react-markdown's `a:` component
  override, `latexToUnicode`'s subscript map keyed by the LaTeX character
  itself. The cost is that a destructured `const { a } = obj` slips
  through — an accepted trade for not drowning in false positives.
- **`exceptions: ["_"]`** — the pure-discard idiom, `.map((_, index) => …)`.

TypeScript property *signatures* are still checked (they're declarations, not
accesses), so the handful of genuinely external field names declared in our
own types carry a scoped `oxlint-disable` with a comment saying whose name it
is — see `graph/model.ts` (`x`/`y`) and `api/search.ts` (the `q` wire key).

A second rule guards a bug rather than a convention:
**`react/button-has-type`** — every `<button>` says `type="button"` or
`type="submit"`. Untyped, a button inside a `<form>` is a submit button, and
the docked chat bar is a form with pickers nested in it: until v9.1.1 the 📚
Library popover's All, None and ✕ each sent the half-typed question and
cleared the bar. A button's placement is decided by whoever renders it, not
whoever writes it, so the type is required everywhere rather than only inside
forms.

Thread navigation remounts the canvas and chat with distinct sibling keys
(`graph:<epoch>` and `teacher:<epoch>`). The shell regression test cycles
between General and two graphs and checks that only one explorer and one
chat panel remain mounted. General renders no explorer.
