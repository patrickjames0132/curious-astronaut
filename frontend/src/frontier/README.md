# `frontier/`

The **Frontier** card (tool id `'frontier'`, v9.90.0): what's new around a
paper. Stage 1 is **What's new**: the papers that cited it within a window
the reader picks, from the thread's provider, as a table to sort, search
and page through. Stage 2 (v9.92.0) mixes in **related papers** on
Semantic Scholar: new work S2 recommends for the window's newest citers
that doesn't cite the paper (below). The server does the fetching (`POST /api/frontier` and
`/api/frontier/details`, `services/frontier`); this folder shows it. A
model only writes the TL;DRs a provider lacks; keyless, those rows say "No
TL;DR" and the rest works, so the card carries no `needs`.

```
Frontier.tsx — the card: window pills, the custom range, Look again (What's
               new) or the tab's Find slot, the
               count and its caveats, the search and chips, the sticky
               bar (count, Columns, pager, per page), Auto-summarize in
               the TL;DR's header (the Paper's when the TL;DR folds),
               the table and its date
               sections, the summaries a page at a time; loading, error
               and empty states
table.ts     — the table's arithmetic, pure and tested apart: sorting by
               a column, search and chips, a page, date sections
columns.ts   — the reader's columns: hidden ones and dragged widths,
               kept in localStorage with the Auto-summarize switch; which
               columns a card of a given width draws or folds; a drag's
               limits
Briefing.tsx — the briefing panel over the table (stage 3): Write
               briefing, the summary's numbered citations, the themes;
               its panel is the shared `ui/BriefingPanel` (v9.104.0)
OpenQuestions.tsx — the What's still open tab (stage 4): found by itself
               once What's new's papers are in (`findOpen`, v10.20.0),
               its progress, each question with who raises it and their
               quotes
News.tsx     — the In the news tab (stage 5): Find news, and each dated
               item with who published it, what it reports and its topic,
               paged as the open questions are
tabIcons.tsx — the tabs' marks (a sparkle, a question, a newspaper)
TabAction.tsx — What's still open's and In the news's Find button, portalled
               into the controls row where What's new has Look again
skeletons.tsx — the shimmering stand-ins: lines to come, and What's still
               open's and In the news's lists to come (bar + three cards),
               shown while the card loads and while Find runs
relatedFrom.ts — how many newest citers are asked for related papers
               (Settings → Frontier), kept in localStorage, live
window.ts    — the window: presets to ISO dates (pure, tested apart), the
               words for a window and a paper's date
frontier.css — the head, pills, bar and table, in sage green
               (--frontier-ink)
```

## Why a table

The first build listed the papers as a column of entries, 25 more at a
time. Patrick (2026-12-20) wanted to page through, search and organize
them the way **v0's arxiv-digest table** did, as a tribute to where the
project started, but in today's style. So the card is a table: Date ·
Paper (title over authors, then Abstract and PDF buttons) · Venue · Cites ·
TL;DR. (A Publisher column came and went the same day: the detail panel
labelled the venue "Publisher:", which it isn't, and once that label said
"Venue:" Patrick didn't need one.) A design-canvas mockup settled it before the
build; the Newest / Most cited pills it replaced became the
Date and Cites column headers.

## The window

Four presets end today: the **past week, month (the default), three months
and year**, plus **Custom**, two date inputs that start from the dates on
screen, and a **Search** button: the dates are a draft until it's pressed
(or Enter), so both can change without a look starting on each (Patrick,
2026-12-21). Search is greyed out until a date changes, and while the
range runs backwards, which says "Pick a start before the end". A month
back is clamped to the shorter month's last day (March 31st → February
28th). **Look again** sits at the end of the pill row. On a narrow card
(a container query on the controls row, under 560px) the pills fold into
a dropdown and Look again into its icon, so the row stays one line
(Patrick, 2026-12-21: the wrapped pills were clutter); both forms are in
the page, and CSS shows one.

**A new window starts from what's already here** (`headStart`, Patrick,
2026-12-21). Every card that came back this session is kept with what was
asked (`RESOLVED`). A narrower window inside a wider card that listed all
its citers is cut from it at once, by the server's own date rule
(`inWindow` in `table.ts`), and the real answer still comes quietly (its
related papers come from its own newest citers). A wider window shows the
widest card inside it as a start, under "These are the ones already
found; looking for the rest of the window…", until its answer replaces it.
If that answer fails, a whole cut window stays; a start gives way to the
error. The server shares the work too: its S2 pool and row fill-ins are
cached per paper, so the real answer is quick.

## The whole window, in the browser

The server sends **every paper in the window** at once, newest first (up
to 1,000; a caveat says so past that), as light rows: date, title,
authors, venue, citation count, links, the survey flag. Sorting, the
search and the chips then run here (`table.ts`), with no request: sorting
by citations or finding a venue needs every row in hand, not the first
page of one order.

* **Sort:** click Date, Paper, Venue or Cites; again to reverse. A new
  column starts its own way (newest, A–Z, most cited first). Rows missing
  the value (no venue, no count) go last either way; ties go newest first.
* **Search:** every word somewhere in the title, authors or venue. The
  count beside the box ("15 of 30") shows only while it narrows.
* **Chips:** **On arXiv** (the row has an arXiv id) and **Surveys** (the
  provider marks it a survey or review). A venue picker was dropped from
  the mockup as redundant with the Venue column. With related papers on
  the card, **Citers** and **Related** keep one kind (each a toggle, one at
  a time), each wearing its dot.
* **Pages:** 10, 20 (the default, as v0), 50 or 100 per page. ‹ › step a
  page, « » jump to the first and last, and "Page [n] of N" takes a typed
  page (Enter or leaving the box goes, clamped; Escape puts it back; since
  v9.100.0 the tools are `ui/Pager`, shared with the Criticisms card and
  tinted green here by `--pager-ink`), since the arrows alone take a while on a long table (Patrick,
  2026-12-21). Any change
  to the window, sort, search or chips goes back to page 1; a page turn
  scrolls back to the table's top if it was scrolled past.
* **Sections**, only while sorted by date: "This week" (the past 7
  days), "Last week", "Earlier in <month>", then month by month (with the
  year when it isn't this one), and "Sometime in <year>" for papers dated
  only by year. A section that began on an earlier page says
  "(continued)"; its count is the whole list's, not the page's.

## The bar that stays

The count ("Showing 21–40 of 87"), **Per page** and **‹ Page 2 of 5 ›** sit
in one bar over the table, and the bar and the column headers are `position:
sticky` inside the scrolling page, so the pager and the sort stay in reach
anywhere in a long page. Patrick chose that over a second pager at the
bottom (2026-12-20). Nothing between the table and `.frontier-page` may set
`overflow`, or the sticking stops.

## Narrower

A narrow card squeezed the Paper column until titles wrapped a letter a
line (Patrick, 2026-12-20), so the table **folds instead of squeezing**.
`layoutColumns` measures the table's own width (a ResizeObserver on the
card: Nova's panel narrows it as much as the window does) and, while the
columns don't fit, folds the next one into the Paper cell: **Venue, then
the TL;DR, then Cites, then Date**. A column "fits" at its dragged width,
else its stylesheet one (`DEFAULT_WIDTHS`, mirroring frontier.css), and
Paper and the TL;DR at the room they read comfortably in (`FILL_COMFORT`:
320px and 240px), so a full table wants about 880px. Date, Venue and Cites
fold onto one line under the authors ("Dec 17, 2026 · ICML · 12
citations"). The TL;DR folds in under a grey **TL;DR** heading of its
own (Patrick, 2026-12-21), cut to three lines (`ClampedTldr`): **Show more
/ Show fewer** appears only when there's more than that (measured, so a
short one gets none), and the height slides between the two on the app's
fold timing (`--motion-fold`), the cut-off line fading out. A row without a
TL;DR shows its Summarize button there directly. (The first fold hid every
TL;DR behind Show more, which a row without one didn't need.) If even Paper
alone can't fit at a dragged width,
the dragged widths are set aside for the defaults. Folded, a column can't
be sorted by; search still finds it. At 640px the bar also drops its words
(the count, "Per page", "Columns"), a container query.

**What folds is decided in code, not CSS.** The first build hid cells with
container queries at fixed widths, which went wrong twice (Patrick,
2026-12-21). The date-section rows still spanned every column, so the table
kept the hidden ones as empty columns at its right edge ("a huge space left
over"). And fixed breakpoints ignored dragged widths: a wide Paper and Date
left the TL;DR a letter a line, and the table ran past the card and
scrolled sideways. Now a row renders only the columns the layout draws, a
section row spans exactly those, and the layout counts dragged widths. The
page also never scrolls sideways (`overflow-x: hidden` on the scroller
itself, which keeps the sticky bar working), in case a moment's mismatch
slips through.

The **Abstract and PDF buttons** sit under the authors (Patrick,
2026-12-21: they replaced a Links column of bare "abs / pdf"). They're
`ui/PaperLinks` at its small size, the same component as the card home and
the detail panel, with the same icons. The Paper cell is a container of its
own (`.frontier-paper`), so below 300px the buttons drop their words and
keep the icons, whatever made the column narrow: the card or a wide
neighbour. The words are hidden visually only, so they still name the
links.

## Your columns

As in a spreadsheet (Patrick, 2026-12-20): **drag a column name's right
edge** to resize it (double-click the edge for its usual width), and the
**Columns** menu in the bar hides or shows any column but Paper, with
**Reset widths**. **Every column has a handle, Paper included** (Patrick,
2026-12-21, who asked why it couldn't be sized). Until dragged, Paper and
the TL;DR **fill**: they have no width of their own and share out what the
fixed columns leave, so the table always spans the card. A dragged one
keeps its width, and the spare room goes to whichever still fills. A drag
stops where the others would be left less than they keep: a fixed column
its width, a filling one its comfortable room (`FILL_COMFORT`, the same
the layout leaves it, so a drag never folds a column away), and Paper is
never dragged under 220px either, so it can't be
squeezed back to a letter a line. With every column dragged, the browser
spreads the spare room across them; Reset widths puts them back.

A hidden column is gone from the table entirely, its folded copy too. The
setup (`columns.ts`) is kept in localStorage under
`curious_astronaut.frontier.columns`, for every paper's card: it's how the
reader likes to read, not something about one paper. A saved setup that
doesn't parse, or names a column that isn't there (the old Links), is
ignored. Widths sit on the header cells (`table-layout: fixed` reads the
first row).

## Summaries, a page at a time

The TL;DRs are the heavy part, and most rows are never looked at, so
they're fetched for **the rows on the page on screen**
(`fetchFrontierDetails`, by each row's `detail_id`: the answering
provider's own id), once per session (`DETAILS`). The cell shows only the
TL;DR (Patrick, 2026-12-21: no "Show abstract"; the Abstract button is the
paper's own page): Semantic Scholar's own when it has one, else one the
summarizer wrote from the abstract, kept for good and marked with a spark
(tooltip: "Written from the abstract by the summarizer"). OpenAlex has no
TL;DRs, so there that's every row; on Semantic Scholar only the papers it
never summarized.

**Two steps, so only the missing ones wait.** The page is first read with
`write: false`: Semantic Scholar's own TL;DRs and any written before show
at once ("Loading…" until then; a failure offers "Try again" under the
table). Only then are the rows still without one written, and only they
say "Summarizing…". The first build did both in one request, so every row
said "Summarizing…" until the model was done with the last, which read as
summarizing everything (Patrick, 2026-12-21; the server had in fact
written 40 of 117 rows, none that had S2's own).

**Summarize and Auto-summarize.** A row with an abstract and no TL;DR has a
**Summarize** button (Patrick: "the auto-summarize implies there should be
a manual summarize"), which writes that one. **Auto-summarize**, a switch
("in case the user doesn't want to waste tokens"), presses it
for every such row on the page; it's on by default and kept in localStorage
(`curious_astronaut.frontier.autoSummarize`). A row a write gave nothing
for (`UNWRITTEN`: a model failing) isn't asked again automatically, and
its button's tooltip says what happened. The switch sits in the TL;DR
column's header, the column it fills, and in the Paper's header when the
TL;DR folds under each title (Patrick, 2026-12-21; it began in the bar).
Writes aren't cancelled by paging
on: what they write is kept, in `DETAILS` and on the server. Without a
model (`useFeatureReady('tldr')`) the switch is disabled and such rows say
"No TL;DR"; a paper with no abstract says so. Hiding the TL;DR column asks
for no summaries at all.

## Opening a row

**The title opens it as its own thread**, on its card home (Patrick,
2026-12-19): by arXiv id under the thread's provider when it has one, else
by the answering provider's own id. Its authors show the first three, then
"et al." (the full list in the tooltip).

## Remembered

The window, sort, search and chips, rows per page, page and scroll position
are remembered per paper for the session (`PLACES`), and fetches are shared
at module level (`FETCHED`) so leaving mid-fetch and coming back joins the
same request, as Criticisms' gather does. The fetch registers in
`tools/busy` under `frontier:<paper id>:look:` for the card home's spinner
(which watches the whole `frontier:<paper id>:` prefix) and What's new's
tab spinner (v10.6.0: before, the tab spun only for its briefing).

## Loading, in place (v10.5.0)

While the card looks, **its parts stay on screen** (`LoadingCard`;
Patrick: not "the whole page being blank with a spinner and some short
dialogue"): the header, the tabs and the window controls as ever (a window
can be changed mid-look), "Looking for papers that cite *<title>*… this
takes about a minute. Explore elsewhere meanwhile if you like. It keeps
going without you." (Patrick's words, v10.20.0) in the summary line's place, then the tab's parts, waiting. What's new: the
briefing bar (`ui/BriefingPanel`'s `BriefingSkeleton`), the search and
chips greyed (**Citers and Related among them** whenever related papers can
come, on S2 with Related papers from above 0: v10.20.0, Patrick, since on
a first open they popped in only once the card came), the bar's range to come, and the table's own header (the
columns as they'll be laid out) over eight rows shimmering where the
papers will be (`SKEL_WIDTHS` staggers each column's lines, so they don't
stack like bricks). What's still open (`OpenLoading`, also while the rest
of a window is still being found): the tab's intro line and three cards'
frames (its Find button waits for the tab itself, in the header's slot).
**In the news doesn't wait** (v10.20.0, Patrick: it shouldn't be gated on
What's new's papers): the tab is live under the window's line whatever
that line says (looking, the count, no papers, an error), so its kept
answer is peeked and Find news can start at once; the server reads the
window's newest titles only from a card already cached
(`services/frontier`'s `cached_latest`), never fetching one first. The
tabs' lists to come are `skeletons.tsx`'s, and **Find and Look again show
them too** while they run, under the progress, as Look again shows the
table's (v10.5.0, Patrick). The shimmer is `ui/skeleton.css`'s
`.skel`; none of it takes the pointer.

**Working, the pill wears the ring** (v10.6.0, Patrick): while the card
looks (a first look, Look again, a new window), Look again's place reads
"Looking…" with a spinner, in `ui/workingRing.css`'s working ring in
green, as the briefing's panel does while it writes; What's still open's
and In the news's working pills (`TabAction`) wear it too. Before a first
search, Find news looks like every other button there, green only on
hover.

## Saying what it is

The line over the table counts the papers and names the window and
provider (`summaryLine`). Caveats follow only when they apply (`caveats`):
a count that's a lower bound (S2's ~9,000-citer ceiling), a list cut to the
newest 1,000, and **OpenAlex's lag on arXiv papers**, which Patrick chose
to state rather than patch in stage 1. Each is **a yellow warning card**
with a warning triangle (v10.5.0, Patrick), in `--warning-ink`, a light
and dark pair in `index.css`, **floating over the card's bottom-right
corner** (`Caveats`, each a shared `ui/CaveatCard`), off the busy line under the header, and **closable**
(Patrick: not a card to see every time). A closed caveat is remembered in
localStorage (`frontier.dismissedCaveats`) as `provider|paper|caveat`, so
it stays closed through window changes and visits; it comes back only for
a paper never seen, another provider, or **Look again** (`reopenCaveats`,
which also remounts the stack by its `key`). An empty card says why
(`emptyReason`): the provider doesn't know the paper, or nothing cited it
in the window.

## Citers and related papers (stage 2)

One table, both kinds mixed (Patrick, 2026-12-21), told apart by dots
stacked before the title (`RowDots`), always in the same order so each kind
sits in the same place: first **green** (`--frontier-ink`) for a citer or
**hot pink** (`--related-ink`) for a related paper, whose tooltip says how
many of the newest citers it came from; then **blue** (`--arxiv-ink`) when
it's on arXiv, and **orange** (`--survey-ink`, the Citation Graph's survey
ring) when it's a survey, which replaced the "Survey" tag. Each chip wears
its kind's dot, so the chip row is the legend. The pink is the Related Works card's colour-to-be, and the dot is
meant to open that card once it exists, to keep the exploration
connected. The line over the table counts both ("30 papers cited it, and
12 related papers came out in the past month"); the chips appear only when
there are related rows, so OpenAlex cards and a setting of 0 look as
before. The setting (`relatedFrom.ts`) is part of the fetch's cache key,
so changing it fetches anew.

## The briefing (stage 3)

A panel between the caveats and the search (`Briefing.tsx`, which hands
the shared `ui/BriefingPanel` what's Frontier's: the window's key, the
paper citations and the theme chips; one panel with the Criticisms card's
since v9.104.0, so a fix to it lands in both), folded to one
line ("Briefing · 4 themes · from 80 of 312 papers") until opened (writing,
its outline wears the chat bar's turning ring, in green, v10.5.0), by the
round caret at the bar's far end (Patrick, 2026-12-21: tucked after the
title it went unnoticed). **Write briefing** asks `POST
/api/frontier/briefing`: one model call per window
on the reader's word (Patrick, 2026-12-21: like Summarize, opt-in), kept
for the day on the server and for the session here (the panel's
`BRIEFS`; a write still out is joined, as `look` joins a card, and wins
over the briefing it replaces, so leaving mid-Write-again and coming back
shows it still writing, not the old text). Greyed out, with a tooltip,
without the researcher's model (`useFeatureReady('briefing')`).

* **Streamed**: the summary fills in as it's written ("Writing" with
  `ui/WorkingDots`), the panel open while it does (`LIVE`, a store a
  remount mid-write rejoins); its numbers stay plain until the whole
  arrives with their papers, then turn into buttons.
* **Stop** (v10.5.0, Patrick: "stop a briefing agent in the middle of its
  write"), beside "Writing" while it writes: the request is aborted
  (`fetchFrontierBriefing`'s `signal`), so the dev server, its next frame
  undeliverable, closes the stream and the model call with it. Nothing of
  it is kept (the server caches a briefing only once whole); the panel goes
  back to the briefing it was replacing, or to Write briefing. Writing,
  the panel's outline wears the chat bar's turning ring.
* **Citations** are the rows': each `[n]` in the summary is a small numbered
  button that opens its paper as its own thread, its title in the tooltip;
  the server already struck any number that isn't a row.
* **Themes** are chips: one narrows the table to its papers
  (`FrontierFilter.theme`), and while it does, a "theme ×" chip in the
  filter row says so and clears it, so a folded briefing never hides why
  the table shrank. A new window drops the theme (its papers were the old
  window's).
* **Kept across a refresh**: on load the panel asks the server for the
  day's briefing with `peek` (`peekFrontierBriefing`, never a model call),
  once per window (`PEEKED`), so a kept one comes back folded, caret and
  Write again showing. Write again always writes anew (`fresh`).
* A write that finishes after the reader moved to another window is kept
  for that window, never shown on the new one.
* Hidden while the table is a start borrowed from another window (stage 2's
  head start), since the briefing is about the window's own papers.

## The tabs, and What's still open (stage 4, v9.101.0)

The tab bar arrived with stage 4, when there was a second tab to switch to
(Patrick, 2026-12-19): **What's new** (the briefing and the table) and
**What's still open** (`OpenQuestions.tsx`), under the header, whose title
and hint follow the tab. Both share the window controls and the count line,
since the open questions read the same window's papers. The tab is part of
the card's remembered place (`Place.tab`).

Each tab wears a mark left of its title (`tabIcons.tsx`, drawn as
`ui/toolIcons.tsx`'s are), green when active. Under 520px of card the
titles hide and only the marks show (Patrick, 2026-12-22): the header's
title still names the tab, and each tab keeps its title in its tooltip and,
clipped rather than removed, as its accessible name.

What's still open **finds by itself** (v10.20.0, Patrick: it reads What's
new's papers, so it follows from them, and Find open questions went; it
was opt-in, like the briefing, from 2026-12-21). The moment a window's
papers are all in (not a head start still filling in), the card calls
`findOpen` whichever tab is showing: a quiet `peek` first (the day's
answer, or one the server cuts from a wider window already found, at no
model cost: `services/frontier`'s `narrowed`), then `POST
/api/frontier/open` if there's none. Once per window a session; a failure
shows with Try again and isn't retried by itself. The answers, requests,
peeks, errors and progress live in one store the tab subscribes to
(`ANSWERS`, `ASKING`, `PEEKING`, `ERRORS`, `PROGRESS`), so a find started
while another tab showed is there the moment the tab opens. A cut answer
says which window it was cut from, and **Look again** finds the window's
own (or a fresh one).
**The tabs show the dependency** (Patrick picked both of the two offered):
a chevron joins What's new › What's still open, a divider sets In the news
apart (it follows from nothing), and while the papers come the open tab
waits, greyed and spinning, its tooltip saying it waits for What's new's
papers. Keyless, the tab says to set up a model instead. (It was "Find again" until v10.5.0, to keep it
apart from What's new's Look again, which re-asks the provider for the
papers; Patrick renamed it for consistency: each tab's one button in that
row, once it has an answer, says Look again for its own tab's work.) While the
quiet peek is out, the button's place holds a shimmer (`TabAction`'s
`checking`, the tab's `peeking` state); In the news does the same, so it
doesn't flash "Find news" before a kept answer turns it into Look again. While it works, a sage progress bar and "Reading papers, 12 of
30" as each render arrives, then "Finding the open questions" (`PROGRESS`,
a store a remount rejoins).

**One button in the controls row per tab** (Patrick, 2026-12-22): Look
again shows on What's new only; on What's still open and In the news that
place holds the tab's own button (`TabAction.tsx`: its work, then Look
again; In the news's Find news first), and the boxed bar
that held it over the list is gone. The tab owns its state, so it portals
the button into a slot the card keeps in the row (`actionSlot`, a callback
ref). While the work runs the button's place says what's happening with a
spinner (only the spinner on a narrow card, as Look again folds to its
icon); before an answer a quiet line under the controls says what Find
will do; after one, what was read follows the range line's count ("1–5 of
6 open questions · from 23 papers' limitations…").

* **A question** (`Question`): its number, the question, "Raised by N
  papers · latest Dec 10, 2026", one sentence on what's open, and the
  quotes, newest first. **Every card is one height** (240px), as the
  Criticisms card's (Patrick, 2026-12-22): its head stays put, the summary
  held to two lines (the whole text its tooltip), "· N quotes" on the
  who-line, and the quotes scroll beneath, fading at the foot. **A click opens it in
  full** (2026-12-22): the Criticisms card's view, brought over by
  Patrick, one component with it since v9.104.0 (`ui/openInFull.tsx`'s
  `FullView`, its dim, stage and close in `ui/openInFull.css`); the
  question grows itself, held at its page height until then. Anywhere on the
  card that isn't a button (or a text selection) opens it; from the
  keyboard, Enter on the focused card. In two steps each way, as there:
  the card slides from the page to the middle as it is (its width and
  height kept) over the darkened card, then grows to its whole summary and
  every paper's quote,
  never taller than the window less a 48px margin (past that it scrolls).
  The dark, Esc or the collapse mark plays it backwards: it folds to its
  page height in place, then slides home, and the card (a gap meanwhile,
  `.away`) comes back. The view is portalled into `.frontier-main`, since
  `.frontier-inner` is a size container and would trap it. Hovered, a
  question wears a green outline. Not remembered: a moment's view.
* **A quote's buttons** (v9.106.0; Patrick: the open questions "have none
  of the buttons" the Criticisms card's quotes have): under each quote,
  `ui/QuoteTools`, as there: Abstract ↗ / PDF ↗, **Show in Citation
  Graph** and **Open in Reader**, chips with the tools' marks, a little
  apart from the line naming the paper (Patrick: "a little too close for
  comfort"). The card hands them down as `QuoteActions` (with the title's
  `onOpen`). The graph button sets `returnTo: { tool: 'frontier', from:
  'graph' }`, so the graph offers **Back to Frontier** (`tools/ReturnPill`),
  to the same tab and page. A citer is added to the graph when it isn't
  drawn, as Criticisms adds one; a **related paper** only shows where the
  graph already draws it, since it doesn't cite this paper (an edge to it
  would say it did): otherwise the button is greyed out, the tooltip saying
  why. Open in Reader opens the paper's Reader at the quote (`reader/openReaderAt`,
  as on the Criticisms card), the quote lit and scrolled to.
* **Paged** as the Criticisms card's pairs are (Patrick, 2026-12-22): a bar
  over the questions that sticks to the top, "1–5 of 6 open questions",
  then `ui/Pager`'s « ‹ Page [n] of N › » and Per page (3, 5 or 10, five
  at first), tinted green by `--pager-ink`. The numbers run on across the
  pages; the page and Per page are kept per window for the session, and a
  fresh search starts at page 1.
* **Leaving mid-search** (Look again, then away and back) shows the search
  still under way, not the answer it's replacing; the briefing's Write
  again likewise (Patrick, 2026-12-22: it showed the old text, and no sign
  it was writing).
* **Spinners while it works** (2026-12-22): the briefing's writing and the
  questions' finding register in `tools/busy` under the paper id the look
  uses (`frontier:<id>:briefing:…`, `frontier:<id>:open:…`), so the card
  home's Frontier card spins for them too, and each tab wears a spinner on
  its label while its own work runs (What's new's for its look as well as
  its briefing, since v10.6.0).
* **A quote** is the paper's own sentence (the server checked it), with the
  paper's title (a button that opens it as its own thread, as a row does),
  its date and the section it came from.
* **Nothing found** says why: no arXiv papers in the window (only those can
  be read section by section), none with a section to read, or none naming
  anything open.
* Waits while the table is a start borrowed from another window, since it
  reads the window's own papers.

Stage 5 (news from the web scout) is in `OnePager.md`'s Frontier item.

## In the news (stage 5, v10.3.0)

A third tab (Patrick, 2026-12-22, over a panel in What's new: news is kept
apart from papers and labelled as news). **Find news** has the web scout's
model search the web for the paper's field inside the window (named by
the window's newest papers' titles, which the server passes on), the paper
by name, and, once a briefing is
written, its themes (the server reads them from the briefing's cache).
It never waits on the papers (v10.20.0): drawn under the window's line in
every state of it, a search started before the window's card is here
goes on the paper's title alone; the
range line says which were searched, and the empty line suggests a briefing
when there was none.
While it searches, "Searching the web" pulses in Find's place with `ui/WorkingDots`, and
the tab and the card home's Frontier card spin (`frontier:<id>:news:…` in
`tools/busy`). Coming back mid-search joins it, as the other tabs do.

* **Only dated items inside the window** (Patrick's pick): the server
  keeps an item only with the date its page states, inside the window,
  and never a paper's own page (those are What's new's rows).
* **An item** (`NewsCard`): its date and who published it (the site's
  host too, unless it's the publisher's own name), the page's title as a
  link out (↗), what it reports, and a chip for what it's about: "This
  paper and its field", quiet, or the briefing theme, green.
* **Look again isn't on this tab**: it shows on What's new only (see
  "One button in the controls row per tab" above).
* Paged as What's still open is (Patrick, 2026-12-22): the same sticky
  bar, `ui/Pager` and Per page (3/5/10, 5 at first), kept per window for the
  session; a new search goes back to page one. A run keeps at most twelve
  items.
* Kept for the day on the server and peeked on load (`peekFrontierNews`),
  as the briefing and the open questions are; Look again searches anew.
  Greyed without the web scout's model (`useFeatureReady('news')`); a
  vendor that can't search the web (a local Ollama model) is told by the
  server's 503, shown with Try again.

## Verified by

`test/frontier/window.test.ts` (presets, clamping, custom ranges, words),
`test/frontier/table.test.ts` (sorting, search and chips, pages, sections),
`test/frontier/relatedFrom.test.ts` (the setting clamped and kept),
`test/frontier/columns.test.ts` (hiding, the saved setup, the layout and
what fills, Auto-summarize kept, the drag's limits)
and `test/frontier/Frontier.test.tsx` (the fetch, the first page and its
summaries, the TL;DR cell and the links, paging and per page, sorting,
search and chips, the briefing (written on the word, citations, themes as
filters, folding, streaming with its numbers plain until the end, a
failure and its retry; its client's event stream in
`test/api/frontier.test.ts`), the tabs and What's still open (found on
the word with progress, quotes, a question opened in full and closed
by Esc and Close, the tab's and card home's spinners while finding and
while writing the briefing, opening a quoted paper, a
kept answer with its empty reason, a failure and its retry; its client's
stream in the same API test), In the news (found on the word with its
spinners, the items' dates, bylines, links and topics, Look again, a
failure and its retry, the empty reason, Find news there while the
papers still load and when they fail; its client in the same API test),
the dots and the Citers/Related chips (waiting with the rest while the
card looks, unless no related papers can come), the page box and
« », window changes and the custom dates' Search, the head start from
another window's card, both retries, empty, opening a citer,
the Columns menu and the columns it leaves, folding on a narrow card, a
long folded TL;DR's Show more,
Auto-summarize writing only the rows without a TL;DR, Summarize, the
wording).
