# `criticisms/`

The **Criticisms** card (tool id `'reviews'`): what the field objected to
in a paper, **and how it has been addressed**. Each criticism is a pair: the
problem (its number and headline, how many papers raise it and in which
years, a short summary, and the sentences that raise it, quoted word for
word) beside **the ways papers raising it
addressed it**, each an approach, how it works, its trade-off and the paper;
or a dashed **Not yet addressed**. A click on a pair opens it in full;
above the pairs, a **briefing** by Nova says where the critique stands. The
server does
the gathering (`POST /api/reviews`, `services/reviews` and the `reviewer`
agent); this folder shows it.

```
Criticisms.tsx — the card: loading, error, empty and listed states, the
                 filters and the pairs, in a still frame whose page scrolls
                 under tools/ScrollNav
criticisms.css — its reading column, the pairs and their full view (stacked on a
                 narrow card), and the orange (--criticisms-ink) and teal
                 (--accent) sides
Briefing.tsx   — the briefing: where the critique stands, by Nova,
                 citing the criticisms by number; its panel is the
                 shared `ui/BriefingPanel` (v9.104.0)
Chart.tsx      — the timeline, folded under the briefing (v10.20.0): a
                 lane per criticism over the years, a row opening it in
                 full; its arithmetic (span, years, dots) pure and tested
focus.ts       — which criticism to open at, handed over by the Reader's
                 criticism card
```

## The redesign (2026-12-21)

Sketched with Patrick on a design canvas, since the first card (a numbered
reading column with the Reader's contents rail) read as "very bland" and "a
straight rip off the Reader". What it settled:

- **Problem → ways, side by side.** The left of a pair is the orange
  problem, the right the teal ways, joined by an arrow (dashed when nothing
  addressed it). On a narrow card (`@container criticisms`, under 760px) the
  two stack and the arrow points down.
- **"Addressed", never "answered" or "solved"** (Patrick): a way carries its
  own downsides, and a criticism can be met several ways and stay live. So
  the right side is plural, each way has its **trade-off** (only where a
  source states one: the server never lets the model supply one from its
  own knowledge).
- **Every pair the same height** (`--pair-height`, 240px; 460px at first,
  halved at review). Shipped first with one quote and a sliding Show more,
  which made pairs of different heights (Patrick: "wonky"); now each side's
  head stays put (the summary held to two lines, its whole text the
  tooltip) and its quotes or ways scroll beneath it (`.criticism-scroll`),
  fading at the foot, the padding letting the last one scroll clear. The
  count line says how many quotes there are, so there's a reason to scroll.
  Stacked, the problem keeps the height and the ways take four fifths of it.
- **A click opens the pair in full** (Patrick: "sort of like a full screen
  view", after a corner mark per card that grew it over the page proved
  fussy): anywhere on either card that isn't a link or button (or a text
  selection) opens the full view over a darkened card. Hovered, the pair wears
  the **orange outline** around both cards and the arrow (the one a Reader
  note's criticism lights with; Patrick: "just make it an orange outline",
  after a zoom cursor read too faint and a tinted teal panel too much),
  the cursor a pointer. From the keyboard, an **"Open in full" pill** with
  the pyramid cards' expand chevrons (`ResizeMark`) rises onto the
  outline's bottom-right edge when focused, lighting the outline too.
- **Shared with Frontier** (2026-12-22): the timings, the easing, the
  motion checks and the expand / collapse mark live in
  `ui/openInFull.tsx`, so Frontier's open questions open in full the same
  way; since v9.104.0 **the view itself** too (`FullView`, with
  `ui/openInFull.css`'s dim, stage and close), which each card had its own
  copy of. The card hands it the pair (`PairCards`), its page element's id
  to fly from, and `grows=".criticism-card"`: the pair's two cards grow,
  not the pair. `criticisms.css` keeps only the pair's own `.full` and
  `.full.expanded` rules, stacking under `@container full-view`.
- **Two steps each way** (Patrick: "first smoothly move the cards
  unexpanded … then expand what needs expanding"). In: the pair slides
  from its page place to the middle exactly as it was (collapsed, its page
  width kept; a `translate` from its page box, 640ms), then its cards grow
  to what they hold (each card's height glided from 240px, 500ms), but
  never past the window less a 48px margin top and bottom (`max-height` in
  `cqh` of the sized stage): a longer card stops there and its list
  scrolls, a short one grows only as far as it needs,
  both eased in and out (cubic: Patrick asked for a slow start up to
  speed and a slow settle),
  from their middles, which stay level, so the arrow runs centre to
  centre. Out, backwards: the cards fold to their page height
  while still laid out expanded, so they shrink in place toward their
  level middles (folding in the collapsed layout jumped each card's top to
  its row's first, caught at review), then the pair slides home, and
  only then does the page pair (a gap meanwhile, `.away`) reappear; the
  dark lifts as it slides. A close waits for an opening to finish. (Stacked on
  a narrow window, the view itself scrolls.) Still under reduced motion; not
  remembered (a moment's view, as the Knowledge Graph's grown cards are).
- **The arrow**: dashed on an unaddressed pair, on the shaft only, so the
  head stays whole; turned downward when the pair stacks.
- **The briefing, in the lane chart's place** (v9.98.0, `Briefing.tsx`).
  A chart above the pairs (a row per criticism over the years, an orange
  dot per paper raising it, teal for one that also addressed it) replaced
  the old contents rail, then came out at review (Patrick found it "kind of
  useless"); its last version was kept at the local git ref
  `refs/wip/criticisms-chart`, and came back in v10.20.0 as the folded
  timeline (below).
  In its place, **Frontier's briefing panel in the card's orange** (one
  component, `ui/BriefingPanel`, since v9.104.0; the Criticisms copy had
  missed Frontier's fix for leaving mid-write and coming back, which
  showed the old briefing with no sign it was writing): one
  line ("Briefing", and what it read) with **Write briefing**, written
  only on the reader's word (one model call, kept with the card on the
  server, `POST /api/reviews/briefing`), streamed as it's written, folding
  at the bar's far end. It sums up **where the critique stands**: what the
  field objects to most, what has been addressed and at what cost, what is
  still open (the card's wording rule holds: addressed, never solved). It
  cites **criticisms**, not papers: each `[n]` is a button opening that
  criticism in full (showing every criticism first if the filter hid it).
  No theme chips, unlike Frontier's: the criticisms are the groups. Keyed
  by the paper and its criticisms, here and on the server, so Gather
  again's new card never shows the old card's briefing; a kept one is
  asked for on load (`peek`), so it survives a refresh. It opens unfolded:
  it's what the card leads with. While it writes, its outline wears the chat bar's
  turning ring in orange, and **Stop** ends it (v10.5.0; the request
  aborted, the model call with it, nothing kept, back to the briefing it
  was replacing or to Write briefing), as Frontier's does.
- **The timeline, folded under the briefing** (v10.20.0, `Chart.tsx`'s
  `TimelinePanel`; Patrick: "add timeline stash back into play
  somewhere", and of the places offered, a folded panel above the pairs).
  The stashed lane chart, whole: a row per criticism over the years from
  the paper (or its first critic, when its year is unknown) to today, an
  orange dot per paper raising it in the year it did, stacked a few pixels
  apart within a year, teal for one that also addressed it; the lane runs
  on to today either way, since addressed isn't settled, dashed where
  nothing addressed it. Its bar is the briefing's shape and orange
  (`ui/briefingPanel.css`'s classes): its mark, **Timeline**, what it
  spans ("When each of the 7 criticisms were raised and addressed, 2017 to
  2026"), the caret at the far end. **Folded at first**, then as the reader
  left it for the session, on every paper's card. A row **opens its
  criticism in full**, as a briefing's citation does (on its page first);
  a row the filter hides is dimmed, and a Reader note's criticism is lit
  there too. While the card gathers, its bar waits with the briefing's
  (`TimelineSkeleton`). On a narrow card the per-row tags go.
- **Paged** (v9.100.0): the pairs come a page at a time, with **the
  paging tools Frontier's table has** (`ui/Pager`, shared, so the two
  can't drift apart): « ‹ Page [n] of N › », the n a box to type a page
  into, and Per page (3, 5 or 10; 5 by default, since the reviewer returns
  at most 8 criticisms). Patrick kept the cards, not a table. They share one
  bar over the pairs with the filters (Patrick: "on the same line as the
  page tools"): the filters on the left, then "1–5 of 7 criticisms", the
  pages and Per page on the right, in the card's orange (on a narrow card
  the paging wraps under the filters), sticky at the top of the scrolling page as Frontier's is. A new
  page starts at the list's top; a filter starts at its first page; a
  criticism keeps its card number on any page. A Reader note's criticism
  and a briefing's citation go to the page holding it first (`reveal`,
  every criticism shown if the filter hid it). The page and Per page are
  remembered with the scroll and the filter.
- **Filters**: All / Addressed / Not yet addressed, with counts. The picked one is teal
  (as an applied Paper filters chip is), since in light mode every pill,
  Gather again and the quote lines' buttons wear Nova's chat bar's darker
  edge, and an outline alone couldn't say which is picked.
- **Every paper, the same line.** A quoting or addressing paper alike: its
  title opens it in a new Exploration (as Frontier's titles do), then
  `ui/QuoteTools` (v9.106.0, shared with Frontier's open questions):
  **Abstract ↗ / PDF ↗** (`ui/PaperLinks`, small), then two chips of
  their shape, each with the mark of the tool it opens (`ui/toolIcons`,
  the card home's own) and its words (icons alone, first, lost them,
  Patrick at review): **Show in Citation Graph** and **Open in Reader** (Patrick:
  "taking the user to the Reader where the quote is on the paper",
  `reader/openReaderAt`): the paper's thread here (or its own, never a new
  exploration) on its Reader, the quote lit and scrolled to as a Nova
  answer's quotes are. A way's Open in Reader opens at its quote.
- **A way quotes its abstract** (v10.20.0, Patrick: each way's paper should
  read as a quote's does, "so that the teal left bar has somewhere to
  go"). Under its approach, how and trade-off, the abstract's sentence
  showing it, word for word, under the **teal** bar a problem's quotes
  wear in orange, with its paper line beneath as a quote's figcaption, so
  the two sides of a pair read alike. The reviewer picks the sentence and
  the server keeps it only when it really is in the abstract
  (`agents/orchestrators/reviewer`); a way whose quote didn't check out
  (or a card gathered before) has its paper line alone, as before. Every
  cached card was gathered again once for it (`reviews:v3`).

## From the Reader (v8.54.0)

The Reader notes each criticism beside the passage it is about, once this
card has been gathered (`reader/README.md`, "The criticism notes"). A
note's card has **Read in Criticisms**: it hands this card the criticism's
number (`focusCriticism`), sets `returnTo: { tool: 'reader', from:
'reviews' }` and opens it. Here, once the criticisms are on the page, the
card takes the number (`takeFocus`, once) and scrolls to it, lit (the
orange outline, `usePinnedEntry`) until the reader scrolls (showing every criticism first if the
filter hid it); and `ScrollNav` shows **Back to
reading** in the ↑'s place, to the same place in the paper.

## The name

Shipped as **Peer Reviews** (v8.52.0; it was "Criticism" before that),
renamed **Criticisms** 2026-10-27 (Patrick). The rename stops at what people
see and the frontend's own names: the tool id `'reviews'`, the
`/api/reviews` route, the server's `services/reviews` and `reviewer` agent,
its month-long card cache and the tour's seen-flag
(`curious_astronaut.tour.reviews`) keep the first name, so saved threads,
cached cards and a tour already seen all carry over. When OpenReview's
conference reviews come (v2), they join this card: they're criticisms too.

## Numbers

Each criticism carries its number (1, 2, …, in the card's order, the most
raised first), in orange before its headline, so one can be named by it.

## Not conference reviews

v1 reads the **literature**, not OpenReview: the weaknesses later papers
found, from the sentences in which they cite this one. OpenReview's reviews
are meant to join it later, so the card says plainly where its critiques come from: the hint
under the heading, and the provenance line above the themes. That line
differs by source: the most-cited citers (the offline corpus), or the most
recent ones (S2 live, for a paper outside the corpus), which it calls the
recent conversation rather than the field's verdict.

## States

- **Loading**: "Reading what later papers said about *<title>*… this
  takes about half a minute. Explore elsewhere meanwhile if you like. It
  keeps going without you." (Patrick's words since v10.20.0, matching
  Frontier's): the server judges a few hundred sentences
  and groups the critiques on a first open, then caches the card for a
  month, and the gather survives leaving the card (below). **The card's
  parts stay on screen while it gathers** (`LoadingCard`, v10.5.0;
  Patrick: not "the whole page being blank with a spinner and some short
  dialogue"): that line in the provenance line's place, the briefing bar
  waiting (`ui/BriefingPanel`'s `BriefingSkeleton`), the filters greyed
  with their counts to come and the range to come, and three pairs in
  their own frames (`SkeletonPair`) shimmering where the criticisms will
  be (`ui/skeleton.css`'s `.skel`). None of it takes the pointer.
  Gather again's place reads "Gathering…" meanwhile, in
  `ui/workingRing.css`'s working ring in orange (v10.6.0), as Frontier's
  Look again does.
- **Error**, with "Try again", which asks fresh, following the message's
  last word (a flex row until v10.20.0 stood a long message and the
  button apart as two columns).
- **Empty**, saying why (`emptyReason`): Semantic Scholar doesn't know the
  paper, no widely cited paper cites it yet, or none of the sentences read
  criticises it. Always shown: the card never hides itself.
- **Criticisms**: the filters and the pairs. "Gather again", a pill with
  a replay arrow at the right end of the provenance line, above the
  briefing (as Frontier's Look again sits; at the card's foot until
  v9.100.0), replaces the cached card; on an empty card it's there too.

Gathered cards live in a module-level map for the session, by paper id, so
leaving the card mid-gather and coming back joins the same request.

**A gather in flight holds the card home's spinner** (`tools/busy.ts`,
`reviews:<paper id>:`): leaving mid-gather doesn't stop the request, so the
Criticisms card spins until it lands (Patrick, 2026-11-06).

## The ways to a citing paper

Under each quote and each way, the paper's title, year and citations, and:

- **Its title** — the paper in a new Exploration, on its card home
  (`openPaper`). By arXiv id when it has one, which opens under either
  provider; otherwise by its S2 corpus id, which only S2 resolves, so that
  open uses S2.
- **Abstract ↗ / PDF ↗** — `ui/PaperLinks`: arXiv's pages when it's on
  arXiv, else its Semantic Scholar page and no PDF.
- **Show in Citation Graph** — `showCiterInGraph` (`store/workspace.ts`):
  build the graph if it isn't, add the citer if the graph lacks it, select
  and centre it, its detail panel open and its links lit, as the Reader's
  citation card does. **The graph keeps only a cut of a paper's citers** (on
  Attention, 6 of a card's 13 quoted papers), and the button first greyed out
  for the rest, which read as a bug (Patrick, at the card's review: it worked
  before the graph was built, then went dead). Every quoted paper cites this
  one by construction, so it's added as a discovery with that citation edge,
  the way an expansion adds a paper, and saved with the thread. A citer
  matches a drawn paper by id or arXiv id; the tooltip says when it will be
  added. Before switching, it sets `returnTo: { tool: 'reviews', from:
  'graph' }`, so the graph shows **Back to Criticisms** in its ↑'s place,
  and back means the same place: the card remembers, per paper for the
  session, how far down it was scrolled and the filter (not the full view).
  With the graph's mark since v9.106.0, a chip like Abstract's.
- **Open in Reader** (v9.106.0) — `reader/openReaderAt`: the paper
  opens as `figures/openFigure`'s `openPaperAt` opens a figure's paper (its
  thread here, else its own in this exploration, by the id its title
  opens by), on its Reader, then the quote is lit with `passagesLit` and
  scrolled to, found by its words in the text view and by the server in
  the PDF's. It's left once the Reader is mounted, since a light left
  before only lights. A quote the paper's text doesn't hold (S2's citing
  sentences are its own extraction) lights nothing, and the paper is
  still open at the top. No way back is set: it's another paper's thread,
  and the threads strip leads back.

Often the paper naming a weakness is the one that fixed it (*Linformer*,
*FlashAttention*), which is why the graph is one click away.

## Help surfaces

The card home's card (`tools/ToolCards.tsx`), the CARDS tour's "Pick a tool"
step, and the CRITICISMS tour phase (`tour/steps.ts`), which anchors on
`data-tour="criticisms"`, `"criticisms-source"`, `"criticisms-briefing"`,
`"criticisms-filters"`, `"criticisms-pager"`, the first criticism's `"criticism-first"`, the first
quote's paper line's `"criticism-actions"`, the first quote list's
`"criticism-quotes"`,
the first pair's right side `"criticism-ways"`, `"criticisms-timeline"`
(v10.20.0) and `"criticisms-again"`,
and the Citation Graph tour's "Back to Criticisms" step (on the pill's
`data-return="reviews"`, the tool id). Change what the card does and update
those with it.

## Verified by

`test/criticisms/Criticisms.test.tsx`: the request for the thread's paper, a
criticism's number, its years and quote count with every quote on the
page, the
provenance line, the error's retry (asked fresh) landing on an honest empty
state, a title opening the paper by arXiv id, a paper's Abstract and PDF
links, Show in Citation Graph setting the way back (and the card reopening
where it was scrolled), a click on a card opening the full view (but not
a click on its links or buttons) and the dark, Esc and the corner mark
closing it, each source's and each empty card's
wording, the ways (every one, a trade-off only where there is one, Not yet
addressed, a way's quote under its bar or its paper line alone), the
timeline (folded at first, its lanes, a row opening its criticism in
full, its bar waiting while the card gathers; `Chart.test.ts` its span,
years and dots), the briefing (written only on the word, streamed with its
numbers plain until it ends, its citations opening their criticism in full,
folding, and a kept one shown without a write), the filters, none on an
empty card, a Reader note's criticism opened lit, and the paging (five to
a page, the arrows, the page box, Per page, a filter back to its first
page, and a briefing's citation going to its criticism's page).
`test/App.test.tsx` covers the pill itself.
