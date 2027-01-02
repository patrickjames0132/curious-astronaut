# `src/tools`

A paper thread's **card home** (Phase 5a, v8.13.0): the page a paper lands on
when it gets a thread of its own. The paper sits at the top (title, authors and
year, then the TL;DR or, failing that, the abstract cut to four lines). Below it
is a grid of cards, one per tool that works on the paper. The layout follows a
gallery of launchers: an icon tile, a title and a one-line description.
The Citation Graph's and the Reader's marks live in `ui/toolIcons.tsx`
(v9.106.0), so the quote lines' buttons that open those tools wear them too.

```
tools/
  ToolCards.tsx — the home: paper header + cards; fetches a missing paper once;
                  spins a card whose tool is busy in the background
  busy.ts       — the tools' work in flight, by key, for those spinners
  ScrollNav.tsx — the button over a scrolling tool's page (the Reader,
                  Criticisms): the ↑ at the top (or the way back, when
                  opened from another tool), Back to top below, and
                  `useAtTop`, which says which; over a Reader a Skylab
                  link opened, Back to Skylab in the ↑'s place (v9.21.0);
                  a way back from a link that opened the page mid-way
                  (a lesson's section, 2026-12-27) stays until the
                  reader scrolls by hand (`scrolledAway`)
  ReturnPill.tsx — the way back to the tool this one was opened from, and
                  its words (`RETURN_PILLS`); drawn by App.tsx and ScrollNav
  BackPill.tsx  — the pill itself, for every way back and Back to top; Shift
                  (`useShiftHeld`) turns it into the ↑ to the cards
  UpGlyph.tsx, BackGlyph.tsx — the ↑ and the ↩
  ToolBack.tsx  — the ↑ to the cards (or the way back in its place) over the tools
                  whose page doesn't scroll: a paper's, and a library source's
                  Knowledge Graph (2026-12-22; App's own markup until then)
  toolNav.ts    — how a tool moves its thread to another tool: `openTool` on
                  the active thread, or a library source's own move, which
                  `App` provides (2026-12-22)
  tools.css     — the home, the cards, `.tool-nav` holding `.tool-back` (the
                  ↑ a tool shows to get back here, rendered by App.tsx's
                  overlays) or `.tool-return` in its place (back to the
                  tool this one was opened from), and
                  `.tool-surface`'s scroll between the cards and a tool
```

## A library source's home (2026-12-22)

The same page serves a library source, on the source's own thread
(`store/explorations`'s `threadSourceId`), in place of the library's
viewer: the source's title, then its counts (pages, passages, and "for
“*paper*”" when it's attached to one), and only the cards that work on a
source. A card says so with `forSource`, which carries its blurb for a
source and whether it's still `soon`: the Knowledge Graph (since its
stage 2, 2026-12-22) and the Reader. Skylab, not a tool card, opens at the
source's folder since its stage 3 (`onOpenSkylab`, the same day).

A source's home stands in front of the shell beside whichever exploration
Nova is in, and its thread isn't the active one. Esc closes it (handled by
`App`); its ✕ (`onClose`) went in v10.0.0 (Patrick), when the source became
a place on the rail, as an exploration is. Its cards move
it with `onOpen`, and the ↑ and the way-back pills drawn inside its tools
move it through `toolNav`'s context (its Knowledge Graph's ↑ is `ToolBack`,
which App draws inside the source's surface), which `App` fills with the move by id
(`threadToolSetFor`); a paper's tools get the default, `openTool`.

## Arrival

The paper heading, authors and summary fade up together, then the tool cards
follow at 60/100/140ms. Like the app's landing page, each uses independent
450ms rise and fade animations: the rise eases out while opacity eases in,
so the content resolves from the background as it settles. `both` holds the
invisible starting frame during the stagger. These are mount animations;
paper hydration or another render does not replay them. Returning to the
cards or opening another paper mounts a fresh entrance. Reduced motion shows
everything immediately, with no rise, fade or stagger.

## The cards

Named **Paper Graph** and **Knowledge Graph** at 5b's review (Patrick,
2026-10-09): papers on one card, ideas on the other. The Paper Graph became
the **Citation Graph** in v8.16.0, which says what its edges are. The code
keeps its internal names (the `'graph'` tool id, `GraphExplorer`,
`knowledge/KnowledgeNetwork`).

- **Citation Graph** opens today's explorer.
- **Knowledge Graph** opens `knowledge/KnowledgeNetwork`, a short course
  on the paper's prerequisites (Phase 5b, v8.14.0). Until then it was shown
  disabled under a "Coming soon" badge; the `soon` flag on `ToolCard` is still
  there for the next tool.
- **Reader** opens `reader/Reader`, the paper itself from its HTML render (arXiv's own, else ar5iv's)
  (v8.37.0). Its tool id is `'reader'`; it has no assistant yet (the
  margin teacher is a later Reader stage).
- **Criticisms** opens `criticisms/Criticisms`, what the field objected to
  in the paper, quoted from the later papers that raised it. Its tool id is
  `'reviews'` (its first name, kept so saved threads carry over); it has no
  assistant.
- **Frontier** (v9.90.0) opens `frontier/Frontier`, what's new around the
  paper: the papers that cited it within a window the reader picks, in a
  table to sort, search and page through. Its tool
  id is `'frontier'`. No model is involved, so it carries no `needs` and works
  keyless.
- **Skylab** (v9.17.0) is the fifth card and **a doorway, not a tool**. It
  has no `ThreadTool` and `openTool` never sees it: the card calls
  `onOpenSkylab`, and `App.tsx` opens the one global Skylab at this paper's
  folder (exploration → paper, made the first time), leaving the thread on
  its cards. It only renders when `onOpenSkylab` is given. See
  `skylab/README.md`.

The cards use their icon's accent (glass blue for citations, gold for
knowledge, coral `--reader-ink` for the Reader, orange `--criticisms-ink` for
Criticisms, sage green `--frontier-ink` for Frontier, neon purple
`--skylab-ink` for Skylab)
for a brighter border, tinted surface and soft glow on hover or keyboard focus.
**Every card glows its colour at rest, too** (Patrick, 2026-12-03): Skylab's
card shipped with a resting neon glow, and the other four got it to match. A
faint ring and an 18px halo in the card's accent sit on the base `.tool-card`,
with its icon glowing in the same accent; hover deepens it to a 30px halo. A
disabled card doesn't glow.
They lift 4px and grow 2.5%, with a smaller pressed state. The icon and its
rounded square grow together by another 8% (4% while pressed), using the
same timing on hover and keyboard focus; the grid leaves room
for that movement. Individual `translate` and `scale` properties compose with
the entrance animation instead of being overridden by its filled `transform`.
Reduced motion keeps the highlight and glow but disables movement and transitions.
Keyboard focus retains an explicit outline; disabled cards never lift or glow.

Opening a card dispatches `openTool` (`store/workspace.ts`). **Clicking a
thread in the rail reopens the tool it was left on, and clicking it again,
once it is on screen, lands here** (`openThread`, Patrick 2026-10-30). From
v8.16.0 until then every rail click landed here, which lost the reader's
place. Opening a paper *for* a tool still lands on that tool: the detail
panel's "Explore in a new thread" (its ⋮ menu since v9.73.0; also a node's double-click on the graph
until v8.21.0), or a citation's graph icon. A thread saved or
reloaded on a tool reopens there too. The ↑ at the top of a tool returns here, and the graph stays built in
memory, so going back to it is free. It was a pill bearing the paper's title
until 5b's review: titles run long, and "up" is where the cards are. **Nothing is built until a card is
opened.** The page exists so that opening a paper costs one lookup, not a graph
build.

## Cards that need an AI model (v9.45.0)

The Knowledge Graph and Criticisms are written by Nova's agents, so with no
AI model set up they can't run. Each declares the feature it is (`needs:
'knowledge'` / `'reviews'`, mapped to agents in `../setup/readiness.ts`), and
while that feature isn't ready its card is **locked**: greyed by a filter
(the entrance animation's fill pins opacity, so opacity can't do it), no
glow or lift, a "Needs an AI model" line, and a tooltip saying where to add
one. Locked means `aria-disabled` and a no-op click, never `disabled`: a
disabled button can swallow the hover its tooltip needs. The Citation Graph,
the Reader and Skylab never lock; they work keyless, just without Nova.

## A spinner on a card whose tool is still working (Patrick, 2026-11-06)

Leave a tool mid-load and come back up, and its card says it's still at it
until the work lands, two ways (Patrick's call at review, 2026-11-17):

- **The working ring**: the composer's (`teacher.css`'s
  `.teacher-ask.is-working`), in the card's own accent: its border lit, with
  faint white streaks sweeping round it (`.tool-card.is-working`, its own
  `--card-sweep` angle). It's the app's existing "I'm on it", seen from across
  the page. Under reduced motion the ring stays lit and nothing sweeps.
- **A pill in the top-right corner** naming the work (`working.ts`: Building,
  Teaching, Reading, Reviewing, Looking, the words the rail uses too, plus
  Drawing and Briefing on the card they happen in; several take turns,
  v10.31.0) beside a small `.spin` in the accent,
  `role="status"`. The ring alone might be missed, and a word says *what* is
  happening where a bare spinner can't. A first cut put a bare spinner at
  the end of the title's row, where it read as part of the title.

What counts as "working", per tool:

- **Citation Graph**: the build, `workspace.loading`, set again on coming back
  to a paper whose build is still running (v10.43.3, `resumeGraphBuild`). The ↑ back to the
  cards stays live over a build (`.tool-nav.over-scrim`, z-index 16, between
  the build's scrim at 15 and its card at 20). Until then the scrim covered
  it, so it looked disabled, and there was no way out of a build but to wait. The workspace is always
  the active thread's, and the cards only show for the active thread. The
  full "Building graph…" card and its scrim cover only the Citation Graph,
  never the cards or another tool
  (`buildCovering` in `App.tsx`): `openTool` switches to the graph before it
  builds, so they're only skipped for a build the reader has walked away
  from. Until v9.22.1 they covered every tool but the cards, so backing out
  of a build and opening the Reader or Knowledge Graph brought the card back
  over a view that never needed the graph.
- **Knowledge Graph**: any lesson, refit or breakdown for this thread, held in
  `busy.ts` under `knowledge:<thread id>:` (see `knowledge/README.md`).
- **Criticisms**: its gather for this paper, under `reviews:<paper id>:`, the
  same id it gathers for (`thread.paper`, else the graph's seed), and since
  v9.104.0 its briefing being written, under `reviews:<paper id>:briefing`
  (the shared `ui/BriefingPanel` registers it, as Frontier's always did).
- **Frontier**: its fetch for this paper, under `frontier:<paper id>:`, by
  the same id; its briefing too.
- **Reader**: while it reads the paper in (Patrick, at review), under
  `reader:<ref>:` by `reader/askReader`'s `documentRef`. It used to abort the
  fetch on leaving, so there was nothing to show; the read is now shared at
  module level (`Reader.tsx`'s `readDocument`), so it finishes, and coming
  back joins it. Often too quick to notice, which is fine. **Its PDF opening
  counts too** (v10.31.0), under `reader:<ref>:pdf`: a first opening waits on
  the download, and it carries on when the reader leaves (`reader/pdf.ts`'s
  `openPdf`).
- **Skylab** (stage 5, step 2): "Running…" while a notebook in this paper's
  Skylab folder runs, the reader's cells or Nova's, Skylab open or not, or
  while an Autonomous answer about one is still going. A
  notebook's session (`skylab/notebook/session`) holds `skylab:<path>`
  while it runs; `skylab/useSkylabRunning` lists those keys (`useBusyKeys`)
  and matches each path to its paper, by id. The other status it shows,
  "Opening the Reader…", wins while a place link opens the paper.

**Why a registry, not Redux.** Two of the three already kept their in-flight
work at module level (the lessons' `IN_FLIGHT`, Criticisms' `GATHERED`), because
it has to outlive the component, but nothing re-rendered the cards when it
changed. `busy.ts` is a counted key map with a `useSyncExternalStore`
subscription: `markBusy(key)` returns a release, and `trackBusy(key, promise)`
holds a key while a request is out. Counted, so a "Try again" overlapping the
first request keeps the key held until both end. Keys end in `:` so one id
can't be a prefix of another (`W12` vs `W123`).

## The scroll between the cards and a tool

The cards sit "above" the tools. Going back up, the cards come down from the
top; opening a tool, it comes up from below (`.tool-surface.scroll-up` /
`scroll-down`, `--motion-scroll`). `App.tsx` wraps a paper thread's surface in
a `.tool-surface` keyed by thread and tool. It works out the direction during
render by comparing with the previous surface, so the class is there on the
first frame, and only **within one thread**: arriving at a thread from the
rail keeps the plain fade. The class clears on its own `animationend`, so a
surface that swaps its content later (a graph arriving after its build) doesn't
scroll in twice. `.shell-body` is `overflow: clip` on both axes so the
off-screen half of the move never shows a scrollbar. Only the arriving surface
moves; the leaving one is already unmounted, because keeping a live graph
mounted through the move would cost more than the effect is worth.

## Decisions worth knowing

- **The paper header is free.** `openPaper` resolves the seed with one
  `/api/paper` call to create the thread, and that response is the header.
  Threads made any other way (a graph build, or a save from before v8.13.0)
  have no `paper`. For those, the home fetches it once on mount and stores it
  on the thread with `threadPaperSet`, so it saves with the thread and is not
  fetched again. Until then the thread's own title heads the page.
- **The paper is a click away** (v9.24.0, Patrick). Under the summary, the
  same Abstract ↗ and PDF ↗ chips as the Citation Graph's detail panel,
  from one component (`ui/PaperLinks`) so the two pick the same links: the
  abstract is the paper's `url` (arXiv's page, else the provider's), the PDF
  arXiv's, else the free copy a provider found (`oa_pdf`), else none.
- **General has no cards.** It has no seed, so there is nothing for a tool to
  work on. It stays the search and chat surface.
- **No assistant on the cards.** Since v8.15.0 the assistant docks beside
  the Citation Graph alone (each tool keeps its own voice; see
  `teacher/README.md`). Until then it docked beside the cards and followed
  into every tool, where it could only answer seedless.

## Verified by

`test/tools/ToolCards.test.tsx` covers the header, the four cards, the
one-time fetch and the spinners (on for this thread's and paper's work, off
for another's), and a library source's home (its counts, its three cards,
the two still soon, its ✕); `test/tools/busy.test.ts` the registry's counting and prefixes. `test/store/threads.test.ts` ("card home") covers the
navigation underneath: opening onto cards without a build, building in place
without a twin thread, resuming on the last tool, opening from the rail onto
the cards without a rebuild, and saving `tool`/`paper`. `ScrollNav` is
covered through its two users: `test/reader/Reader.test.tsx` and
`test/criticisms/Criticisms.test.tsx` ("trades the ↑ to the cards for Back to
top").

Author lists longer than 160 characters use the shared `ui/AuthorList` disclosure:
a preview ending at a comma or word boundary with an ellipsis, then “Show all
authors” / “Show fewer”. The accent-colored, semibold text button uses a disclosure chevron instead of an underline.
A normal word space separates it from the authors, so a wrapped control aligns
with the start of the text rather than retaining an inline margin. The full provider text is preserved, and the
publication year stays visible when the author list is collapsed.

The card grid uses equal fractional auto rows, so stacked cards share the
height of the tallest card at the current width. Text wraps without clipping
or a fixed height, and the existing side-by-side sizing stays the same.

## The way back stays an ↑ (v8.37.0 review)

The Reader's review tried a ← instead, first for the Reader alone (a centred
↑ over a page of text can read as "scroll to top"), then for all three tools
in their top-left corners, with the graphs' controls moved right to make room.
Patrick preferred the ↑ in both rounds (2026-10-23): it matches the cards
sitting "above" the tools, and the top-left versions looked worse. So every
tool, the Reader included, keeps the centred ↑. Don't re-propose the ←
without a new reason.

**Over a scrolling page, the ↑ becomes Back to top** (v8.50.0, the Reader;
Criticisms since it shipped): within 120px of the top (`AT_TOP`) the ↑
to the cards, below that a **Back to top** pill, words alone until the
surface is narrow and then its icon (`.tool-to-top`). The tools whose page
scrolls draw it themselves (`ScrollNav`), inside a frame that doesn't
scroll, and the app leaves its own ↑ out for them; the graphs keep the
app's. It was the Reader's own code until Criticisms wanted it too
(Patrick). **A library source does the same** since
2027-01-01 (Patrick). From v10.0.0 it kept the ↑ however far down, so its
cards were always one click away; with Shift on the pill they still are.
**A way back stays where its link landed the page** (2026-12-27, Patrick):
a lesson's section opens the Reader mid-paper, and the page not being at its
top showed Back to top at once, with Back to Knowledge Graph nowhere. The
Reader now passes `scrolledAway`, set by the reader's own scrolling (a wheel,
a touch, the keys, the scrollbar, the same signals Back to Skylab watches)
and cleared by each new way back: until then the way back shows wherever the
page is; after, Back to top below the top and the way back at it.

**In its place, sometimes, "Back to reading"** (v8.44.0): when a concept's
lesson is opened from the Reader's Knowledge Graph notes, the Knowledge Graph
shows "Back to reading" where the ↑ would be; and since v8.49.0, when a
citation card's **Show in Citation Graph** opens the graph, the graph does
too. It goes straight back to the
Reader, which reopens where the reader left off (`ThreadRecord.returnTo`,
`readerPlace`), and the Reader's own ↑ leads on to the cards. Patrick found
the way round through the cards, then finding the place again, tedious; a
first version showed the pill beside the ↑, and the two round buttons side
by side read as a pair. Where the tool's surface is under 480px wide, the
pill folds to its ↩ (a container query on `.tool-surface`) so it stays clear
of the corners' buttons. The way back lasts only while the thread stays on
the Knowledge Graph.

**Hold Shift and the pill is the ↑** (Patrick, 2026-12-31): from a way back,
the cards took two steps, back and then that tool's own ↑. With Shift held,
every pill in that spot (`BackPill`: the ways back, Back to Skylab, Back to
top) shows the ↑ and goes straight up to the cards. Shift and not Ctrl,
which on a Mac makes a click a right-click. A line under the
pill on hover says so, **shift + click to return home**, shift drawn as a key (Patrick:
how would a reader know, without the tour?). It always shows: v10.49.0 put it
away for good after one use, which is easily forgotten. The tour says it too.
It keeps the pill's size, so the pointer over its edge doesn't fall off it,
and Shift while typing does nothing. Touch has no key to hold and keeps the
two steps (Patrick). Gone to the cards this way, Back to Skylab's trip ends.

**A way back can lead to another thread** (2027-01-01, Patrick): a lesson
shows figures from library books and other papers, and following one opens
that book's or paper's Reader, which until then had no way back.
`ReturnTo.threadId` names the lesson's thread, `goBackTo` goes there (a
source through the shell, a paper from behind any source open over it), and
`useWayBack` offers it only while that thread is still in the exploration.
It is for that visit alone: leaving the paper, or opening the book again
from elsewhere, drops it.

**And "Back to Criticisms"**, the same pill (Patrick, at the Criticisms
card's review): a citing paper shown in the Citation Graph from Criticisms
puts it on the graph, and it returns to the same place in the reviews, which
keep how far down you were and which themes showed all their quotes. The
pill's words follow the tool it returns to (`RETURN_PILLS` in
`ReturnPill.tsx`), and it carries `data-return` so each tour targets its own:
the Knowledge Graph's tour explains "Back to reading", the Citation Graph's
"Back to Criticisms". **"Back to Frontier"** (v9.106.0) is the same, after an
open question's quote showed its paper in the graph. **"Back to Knowledge Graph"**
(v10.27.0) is the Reader's, after a lesson's "grounded in <the paper>"
opened the course's paper, at its top (the saved place is forgotten:
`threadReaderPlaceSet` with `place: null`).
