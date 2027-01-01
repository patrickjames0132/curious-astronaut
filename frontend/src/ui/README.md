# `src/ui`

Small cross-cutting UI utilities with multiple consumers and no feature
home — the root-level case of the hybrid structure rule:

```
ui/
  AuthorList.tsx       — author lists over 160 characters collapse to an ellipsis
                         with a keyboard-accessible expand/collapse control
                         (detail panel, card home, Knowledge Graph panel);
                         its line's height eases open and shut (v9.41.0);
                         shutting keeps the whole list up until the line
                         reaches the preview's height (v9.73.0), or the
                         text snapped back and only blank space eased
  NovaWaiting.tsx      — Nova large over "nothing yet" in a dialog,
                         teleporting to and from its header: one crossfade
                         on one clock, a fading copy left where it stood
  DialogHeader.tsx     — the house dialog's header (v10.0.0): a tile with
                         the mark, the heading and what it acts on, Nova
                         dressed for the job (`art`: the Library, Skills,
                         Lookout),
                         a round ✕ (`.dialog-close`, worn by Settings'
                         own header too); `.dialog-empty`, Nova large and
                         glowing over "nothing yet"; with `dialog.css`, its buttons (`.btn-primary`,
                         `-secondary`, `-ghost`, `-small`), `.field` boxes,
                         a select's drawn chevron (`.select-wrap`) and a
                         `.drop-zone`. The Library modal and the Skills
                         modal; `.btn-primary`'s hover moves the blue toward
                         the text colour with a soft ring (v10.8.0; a
                         brightness filter washed it out before);
                         `--dialog-ink` tints the tile
  PaperLinks.tsx       — a paper's Abstract ↗ / PDF ↗ chips with their icons
                         (a small size for the Frontier table), and `pdfUrl`, the
                         rule for which PDF (arXiv's, else `oa_pdf`): the
                         detail panel and the card home (v9.24.0). The
                         chips' glow became the shared `.glow-btn`
                         (`app.css`, v9.73.0), worn by the graph's
                         Interconnect chip too
  BriefingPanel.tsx    — the briefing panel: Write briefing, streamed,
                         numbered citations, the fold, a quiet `peek` on
                         load, and a write still out rejoined (and shown
                         writing) after a remount; Frontier's (v9.95.0)
                         and the Criticisms card's, one since v9.104.0.
                         The card gives its key, writer, wording, what a
                         `[n]` opens and anything under the summary;
                         `--briefing-ink` tints it (`briefingPanel.css`).
                         Writing, its outline wears the chat bar's turning
                         ring in that ink, and Stop ends it (the request
                         aborted, the model call with it, nothing kept,
                         back to the briefing it replaced) (v10.5.0);
                         `BriefingSkeleton` holds its place while a card
                         loads
  openInFull.tsx       — a card's full view, `FullView` (a click lifts it
                         to the middle over a darkened page, then grows
                         it; one component since v9.104.0, its dim,
                         stage and close in `openInFull.css`), and its
                         pieces: the two steps' timings and easing,
                         `canAnimate`, `shiftTo` and the expand / collapse
                         `ResizeMark`; the Criticisms card's pairs
                         (v9.96.0) and Frontier's open questions (v9.101.0)
  QuoteTools.tsx       — a quoted paper's line: Abstract ↗ / PDF ↗, then
                         Show in Citation Graph and Open in Reader as
                         chips with the tools' marks (greyed, with
                         why, where the card can't place a paper in the
                         graph); the Criticisms card's quotes and ways and
                         Frontier's open questions (v9.106.0)
  toolIcons.tsx        — the tools' marks (the Citation Graph's nodes and
                         edges, the Reader's open book), sized by the
                         caller: the card home's tool cards and QuoteTools
                         (moved out of tools/ToolCards in v9.106.0)
  Pager.tsx            — the paging tools: « ‹ Page [n] of N › » (the n a
                         box to type a page into) and Per page, with
                         `pageOf`; Frontier's table bar's first, shared
                         when the Criticisms card paged its pairs
                         (v9.100.0), tinted per card by `--pager-ink`
  TurningWords.tsx     — status words taking turns in one place (v10.31.0),
                         the old fading out as the new fades in from below:
                         the rail's rows and the cards' pills
  WorkingDots.tsx      — an ellipsis whose dots pulse in turn, after a
                         word saying what's under way: the Citation Graph's
                         working word (v9.73.0) and Frontier's briefing
                         "Writing…" (shared since v9.95.0)
  skeleton.css         — the loading shimmer, `.skel` (and `.skel-text`, a
                         line to come): the detail panel's, shared since
                         v10.5.0 with the Criticisms and Frontier cards,
                         which load with their parts on screen
  workingRing.css      — the working ring, `.working-ring` (v10.6.0): the
                         chat bar's "Nova is working" outline, a sweep of
                         faint white streaks in `--ring-ink` round
                         `--ring-radius`; worn by the briefing while it
                         writes and by the cards' Gather again, Look again
                         and Find pills while their work runs
  useResizablePanel.ts — drag-to-resize for a docked panel, width
                         remembered in localStorage
  theme.ts             — the light/dark store (below)
  usePresence.ts       — keeps a closing element mounted through its exit
                         animation (below)
  Fold.tsx             — a section that opens and closes by animating its
                         height (below)
  CopyPathButton.tsx   — ⧉ copy a path to the clipboard, a tick for a
                         moment once copied: Skylab's breadcrumb, which
                         styles it in its own bar
  SendGlyph.tsx        — bold upward send chevron, shared by the General,
                         Citation Graph, Knowledge Graph and Reader composers
  MarkIcon.tsx         — a button's leading mark (+, −, ✓, ✕) drawn as one
                         family on a 12-unit grid, for `.btn-marked` buttons
  UploadGlyph.tsx      — an arrow rising out of a tray, the Reader's
                         Upload PDF (v9.27.0)
  DatabaseGlyph.tsx    — the data-source cylinder, shared by the rail's
                         data-source picker and the first-run setup's
                         data-providers page (v9.57.0)
  YouTubeGlyph.tsx     — YouTube's play button, for the setup's lesson videos page (v10.40.0) and Find YouTube Videos
  ProviderLogo.tsx     — a data provider's logo (`public/logos/`), a white
                         and a black copy with CSS showing the one for the
                         theme (`providerLogo.css`): the setup's
                         data-providers labels and, since v9.88.0, the
                         badge on the rail's cylinder
  SlidersGlyph.tsx     — the folded-controls icon, shared by the citation
                         graph and the knowledge graph (v8.14.0) so the two
                         corner buttons are one button
  ChipGlyph.tsx        — a computer chip, Memory's rail glyph and dialog
                         tile icon (2026-12-31); no chip exists in Unicode,
                         so it's drawn like `DatabaseGlyph`/`SentinelGlyph`
  useBoxSelect.ts      — the alt-drag box over a graph canvas (below)
  useSmoothWrap.ts     — eases a wrapping row onto its new lines instead of
                         jumping: a FLIP of its entries and its height when
                         a `ResizeObserver` sees it reflow (2026-12-18; the
                         citation and knowledge legends, squeezed by the
                         find bar or a docked panel)
  CaveatCard.tsx       — a closable yellow warning card for a view's
                         bottom-right corner (`.caveat-cards`): Frontier's
                         caveats, the Knowledge Graph's warning that a whole
                         contents will be written (v10.38.0)
  PinButton.tsx        — the pin in a panel's corner, shared by the paper's
                         detail panel and the lesson panel (v10.37.1)
  InfoTip.tsx          — an ⓘ whose tooltip holds text there isn't room
                         for: hover or focus previews it, a click pins it,
                         Click away or Esc closes it. Born as the 3D
                         course's navigation help (gone with the 3D view
                         in v9.68.0); since v8.25.0 the assistants'
                         cut-short notes (`teacher/ComposerNotes`) and the
                         Reader's help
  QuickResponse.tsx    — ⚡ Quick response, the quiet bolt link that stops
                         slow work and asks for an answer now: the lesson's
                         step line (v8.24.0) and, since v8.30.0, every chat's
                         working answer (`quickResponse.css`)
  Switch.tsx           — the on/off switch (a hidden real checkbox under a
                         painted track and knob), from the settings modal
                         (the knowledge panel's "I know this" used it too,
                         until it became a footer button in v8.23.0).
                         `--switch-on` on an ancestor recolours "on";
                         visible text is `.switch-label`, after the input
  NumberInput.tsx      — a number field bounded to `[min, max]` that can
                         still be retyped: it shows what's typed while
                         focused and reports the clamped number (v9.34.0;
                         Settings' knobs and the Library's re-chunk form;
                         a `className` since v10.0.0, for `.field`)
  opening.ts,          — "Opening “…”…" in the window's top-right corner
  OpeningToasts.tsx      (v10.21.0, Patrick: a paper's Reader could take
                         seconds to come up with nothing to say so):
                         `trackOpening(label, ink, work)` shows a toast
                         until the work settles, in the ink of the card the
                         link was clicked in; `trackWork(words, …)` is the
                         same for other short work (2026-12-30), and
                         `showFailure(words)` says it failed; mounted once beside `<App>`
                         (`main.tsx`); `openingToasts.css`
```

## `OpeningToasts` — what's opening (v10.21.0)

A link that opens a paper's Reader, or a library source, may wait on a
fetch before anything moves. `trackOpening` takes that open's promise, a
label and an ink, and keeps it in a module-level list (as `tools/busy`
does, so a thunk's caller or an event handler can track one without a
hook) until the promise settles either way; the caller still handles its
own failure. The toasts take no clicks and **fade in only after a quarter
second** (an `animation-delay`, no timer), so an open that lands at once
never flashes one. Who tracks: a Nova answer's read chips and figure links
and its library citations (the shell's source-open handler), in the
accent blue; Criticisms' and Frontier's Open in Reader, in their own inks.
A Knowledge Graph being ranked shows one too (`trackWork`, 2026-12-30), in
the concepts' violet: nobody pressed anything for it, and its cards are about
to move. If it fails, `showFailure` says so in the warning ink for eight
seconds (`FAILURE_MS`), since there is no button to say it beside.
Verified by `test/ui/OpeningToasts.test.tsx`.

## `useSmoothWrap` — a reflow that eases (2026-12-18)

A `flex-wrap` row squeezed by its neighbours drops an entry onto a new line
in one frame and grows a line taller at once; CSS can't transition a layout
change. The hook watches the row with a `ResizeObserver`, and when an
entry's place moves (`offsetLeft`/`offsetTop`, which transforms don't touch,
so a mid-glide read is the resting layout) it plays a FLIP: each moved entry
translates from where it was, and the row's height eases from what it
showed to where it rests. A resize within the lines moves nothing and
animates nothing. The row must be its entries' offset parent (`position:
relative`) with `align-content: flex-start`, or the easing height spreads
the lines. A new entry just appears; reduced motion and jsdom snap. Used by
`graph/controls/Legend` and `knowledge/KnowledgeLegend`; the feel is a
browser check.

## `useBoxSelect`

The alt-drag box, shared by both graphs since v8.17.0: the citation graph's
`graph/hooks/useMarquee` picks the teacher's scope with it, and the knowledge
graph picks concepts to check off. It owns only the gesture: Alt arms a
transparent overlay (so the force engine never sees the drag and plain drag
still pans), the drag paints a rectangle, and release hands the caller the
ids its `hitTest` finds inside, in canvas-local screen pixels. A negligible
drag is an alt-click on empty canvas and calls `onClear`. `inBox` is the
point-in-box test both callers' hit tests use. The full design story is in
`graph/hooks/README.md` under `useMarquee`.

## `useResizablePanel`

Both the detail panel and the assistant panel dock on the right (border on
their left edge), so the drag handle lives on that inner-left edge:
dragging *left* widens, *right* narrows. The hook owns only the width
number + the pointer bookkeeping; the caller renders the panel with
`style={{ width }}` and drops a handle element wired to
`onHandlePointerDown`.

- **`defaultWidth` must match the panel's CSS width** so nothing shifts on
  first paint (the stored width, once one exists, wins).
- Each consumer passes its own `storageKey`, so the two panels remember
  their widths independently.
- Bounds clamp to 280–680px by default, overridable per panel — **and to 40%
  of the window** (`maxFraction`), see below.

### The width is capped by the window, the choice is not (v7.10.0)

A width in px alone is a promise the window cannot always keep. The panels
are `flex-shrink: 0`, so a panel dragged to 600px on a big monitor stayed
600px in a small window and the *canvas* gave instead — until the layout
overflowed and the page scrolled sideways (the docked chat's
sideways-scroll bug). So the ceiling is `min(max, maxFraction × innerWidth)`,
re-read on every `resize`, and `min` yields to it in a window too narrow to
honour both — a panel wider than its share of the screen is the thing being
prevented.

The reader's chosen width is stored **unclamped** and only the *rendered*
width is capped, so narrowing the window borrows width and widening it hands
the choice straight back. A drag is clamped as it moves, so the handle can
never run away from the edge you are dragging.

### A drag can also fold the panel shut — and pull it back open (v7.11.0)

The `fold` option is opt-in: keep dragging past the floor and the hook ends the
drag and calls the caller's `onToggle` instead of sitting at `min`. That is the
Azure DevOps gesture, and it matches what the drag already means — someone
hauling a panel as narrow as it goes wants the space, not the last 180px of it.

The **folded panel keeps its handle**, and dragging it back past `openAt`
unfolds it, because a collapsed edge you can't grab would make the collapse a
one-way door. Three details make the pair behave:

- Both thresholds are measured on the *unclamped* drag, so each needs
  deliberate overshoot — merely bottoming out at `min` must not fold anything.
- A folded panel measures from `collapsedWidth` (what is on screen), not from
  the width it remembers; otherwise the first unfolding drag starts a couple of
  hundred px ahead of the pointer and opens on the first pixel of movement.
- The pre-drag width is restored (and left in storage) when it folds, so
  re-opening returns the panel the reader had, not a floor-width sliver — and a
  folded panel is never *sized* by the drag, only opened.

Only the rail uses it today — the two right-docked panels close with their
own ✕.

## Who uses it

`detail/DetailPanel.tsx` and `teacher/Teacher.tsx` — the two right-docked
panels. (A second consumer is exactly why this lives at the root rather
than nested in either feature folder.)

## How it's verified

`tsc --noEmit` strict + oxlint, plus `test/ui/useResizablePanel.test.tsx` —
width seeding, drag direction, the px bounds, the pointer-up persist, the
viewport cap (including that a widened window returns the stored choice), and
both halves of the fold — bottoming out at `min` must not fold, a real
overshoot must, and the folded panel's handle must pull it back open. The feel
of a live drag stays a browser-milestone item.

## `theme.ts` — light/dark

A module-level store (not a context) behind `useSyncExternalStore`, because
its two consumers sit at opposite ends of the tree: the header's toggle
button and `graph/canvas/GraphCanvas`, which paints with JS and so can't
inherit a CSS variable from a stylesheet.

- **Dark is the default**, and deliberately *not* `prefers-color-scheme` —
  Curious Astronaut is a dark-first app, and a light OS setting shouldn't hand a
  first-time user the theme we treat as the alternative. Light is an
  explicit opt-in, remembered in `localStorage`.
- **The palette lives in CSS**, not here: dark on `:root`, light on
  `:root[data-theme='light']` (`index.css`). This module only stamps
  `data-theme`, so adding a themed color is a stylesheet edit.
- **The relation palette is intentionally theme-independent** — gold seed,
  blue references, green landmarks, pink search carry *meaning*, and read on
  either background. Only the neutrals flip.
- **The toggle's icon shows the action, not the state**: ☀ while dark
  (click for light), ☾ while light. A single toggle button labelled with its
  current state is the one people click twice; the `title`/`aria-label`
  spells it out either way.


## `useResizablePanel` docks either way (v7.8.0)

It was written for right-docked panels (the detail panel, the assistant), where
dragging the inner-left handle *leftward* widens. The left rail is the exact
mirror, so the hook gained a `side` option rather than a twin: it flips the
sign of the drag and nothing else. Both directions keep the same feel — the
pointer moves *away* from the panel's own edge to widen it, which is the only
property that has to hold.

## `usePresence` — exits, not just entrances (v8.8.0)

React removes an element the moment its `open` flag goes false, so anything
could animate *in* but nothing could animate *out*. `usePresence(open)`
splits "open" from "present": when `open` drops, the element stays mounted
with `closing` set, its stylesheet plays an exit keyframe off a `.closing`
class, and the element's own `animationend` unmounts it. Reopening mid-exit
clears `closing`, so the entrance replays.

- **Exits are their own keyframes** (`pop-out`, `find-fold` — in `index.css`
  and `graph/graph.css`), never the entrance with `animation-direction:
  reverse`: an animation only restarts when its *name* changes, so a flipped
  direction would not replay anything.
- **Only the element's own `animationend` counts** — the event bubbles, and a
  child's fade finishing first must not cut the parent's exit short.
- **Nothing lingers as a ghost.** Where no exit can play — reduced motion, or
  no animation engine at all (jsdom) — it unmounts at once; a 600ms fallback (a caller with a longer exit passes its own, as
  `teacher/SourcePicker` does)
  timeout catches any missed event. A `.closing` element sets
  `pointer-events: none`, and the click-away scrims render only while open,
  so the exit never swallows the reader's next click.
- **Content must survive the exit.** The `@` list's hook clears its results
  in the same render that closes it, so `Teacher` hands the panel the last
  list that was actually on screen while it fades.

Users: the filters popover (`search/SearchControls`), the source-scope picker
(`teacher/ScopePicker`), the 📚 chip itself as the library empties
(`teacher/SourcePicker`), both rail menus (`shell/SessionRow`, the collapsed
data-source menu in `shell/SideBar`), the `@` suggestions (`teacher/Teacher` →
`mentions/MentionSuggestions`), the graph's find bar
(`graph/controls/FindBar`), and — since v8.9.0 — the two docked panels: the
detail panel (`graph/GraphExplorer` holds the last paper while it slides out)
and the assistant (`teacher/Teacher`, which never unmounts: there the hook
only delays `.collapsed` until the slide-out has played). Verified by `test/ui/usePresence.test.tsx`, which
stubs an animation engine into jsdom to exercise the exit path.

## `Fold` — sections that open to their real height (v8.10.0)

`height: auto` can't be animated, so `<Fold open>` uses the one-cell grid:
the wrapper is `display: grid` and its single row animates between `0fr` and
`1fr` — a fraction of the content's own height — while `.fold-inner` clips
(`fold-open` / `fold-close` in `index.css`). It only clips *while moving*, so
anything in an open section that overflows (a tooltip, a focus ring) isn't
cut off at rest.

- **Only a change animates.** A fold that mounts already open just appears.
  Without that, a restored conversation would unfold every trace at once.
- **Its column is held to its own width** (`minmax(0, 1fr)`, v8.23.0). A
  grid cell otherwise grows to its widest unbreakable line, so an
  ellipsised one-line name inside ran past the knowledge panel's card.
- **Closed means unmounted, or `keepMounted`.** The default unmounts the
  content after the close plays (via `usePresence`); `keepMounted` keeps it
  behind `hidden`, for content that is costly to rebuild — a lecture's beats
  hold their loaded figures.

Users: the trace steps and lecture beats in a chat turn
(`teacher/transcript/ChatMessage`) and the folding groups in Settings
(`settings/SettingsModal`), and the knowledge panel's Connections card and
its folded reasons (`knowledge/KnowledgePanel`). (The graph controls used it briefly, and moved
to a fade-into-a-button instead — see `graph/controls/README.md`.) Verified by
`test/ui/Fold.test.tsx`.

Theme toggles crossfade the whole scene over 280ms through View Transitions,
with a fade-in fallback and a fading, rotating sun/moon glyph. Reduced motion
skips both animations; startup and configured defaults apply immediately.
