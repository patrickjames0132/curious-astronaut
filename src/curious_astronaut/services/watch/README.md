# `services/watch` — Nova keeps watch, stages 1–3 (v10.10.0, v10.14.0, v10.16.0, v10.19.0, v10.23.0)

Still Nova to the reader, a sub-agent working in the background: **Sentinel**
runs Frontier's engine over the papers of each recent exploration, picks the
few new papers that matter, and keeps them in an inbox. Stage 1 is the
engine and the inbox with **Check now**; stage 2 (`schedule.py`, v10.14.0)
checks on its own, catching up at launch, then on a timer, weekly by
default. Stage 3 has added Welcome back (v10.16.0), pins (v10.19.0) and
the weekly briefing and news (`briefing.py`, v10.23.0); "your question got
answered", the full-page inbox and a sound are the ticket's later steps.

## What's watched (Patrick, 2026-12-22)

- **Explorations saved in the last `recent_days`** (Lookout's setting, default
  30, a Settings row). A library source's space never is: it isn't listed.
  "Saved" is the row's `updated_at`, which autosave moves whenever the
  reader works in it.
- **In each, the papers opened in it**: every paper thread's seed
  (`graph_ref.seed`), on the thread's own provider. An exploration with no
  paper opened (chats only) isn't watched.
- **Unless something is pinned** (`pins.py`, v10.19.0, Patrick,
  2026-12-24): then only the pins. A pinned exploration is watched however
  old, with every paper in it (Patrick: "everything underneath is
  auto-pinned"), and the pins inside it go, being redundant; pinned papers
  narrow an exploration that isn't itself pinned to those. Pinning every
  paper in an exploration one by one pins the exploration; unpinning one
  paper under a pinned exploration unpins it, the rest staying pinned;
  unpinning an exploration clears everything in it; Clear all takes every
  pin. **Not library sources, for now** (Patrick: "let's put a pin in it"
  until sources join Sentinel's workflow). A pin whose paper left its
  exploration is dropped on the next read; a deleted exploration's go with
  it. Pinned from the rail's ⋮ menus and the Sentinel modal's Watching tab
  (`GET /api/watch/watching`, `POST`/`DELETE /api/watch/pins`).

## A check (`check_exploration`)

1. **Window**: from the day after the last check's end to today; a first
   check looks back `FIRST_WINDOW_DAYS` (7, the weekly rhythm; Patrick,
   2026-12-23: not a setting of its own, it becomes one schedule period
   when the schedule stage lands), and none
   reaches back past `MAX_WINDOW_DAYS` (30). Checked already today, it looks
   at today again. **And it looks back `LOOKBACK_DAYS` (2) before that**
   (v10.24.0, Patrick, 2026-12-26), for papers a provider indexes days
   after their date, which a check of only the days not checked yet
   missed; a paper is found once per exploration, so looking again never
   finds one twice.
2. **Candidates** (`candidates`): `frontier.latest` for each paper, with
   Lookout's `related_from` (5 by default, below Frontier's 20: a check
   runs over every paper in every watched exploration, and each related
   lookup is a provider call), so citers and, on S2, related papers. Merged
   by id, each with its **ties**, the reader's papers it came from. The
   exploration's own papers (by id or arXiv id) and anything found for it
   before are left out. A paper whose provider call fails is skipped and
   logged.
3. **Free shortlist** (`shortlist`), at most `sentinel.MAX_CANDIDATES`: by
   ties, then how alike its title reads to the reader's papers' titles (the
   local embedder, `sources.embeddings`, when the `sources` extra is
   installed and semantic search is on), then citations, then recency.
4. **Summaries** (`_summarized`): `frontier.details` without writing, so
   S2's TL;DRs and abstracts, from the cache when Frontier already read
   them.
5. **Picks** (`_picked`): Sentinel's, each with a why; **keyless, or when
   its call fails, the shortlist's top `picks`** without one, which the
   inbox shows with their summaries.
6. **Kept** in `storage/watch`, each paper once per exploration; the check
   is recorded so the next starts where it ended (less the look-back).
7. **Briefed** (`briefing.write`, v10.23.0): see below.

## The briefing (`briefing.py`, stage 3, v10.23.0)

**Periods and issues** (Patrick, 2026-12-26: "a refresh of Sentinel
overwrites current message explorations entirely"; mail keeps what it was
told). A check belongs to the **current period** (`current_period`): the
schedule's length (`every_days`, a week with it off), begun by the first
check after the last one ran out, so **Check now inside a period updates
its issues** rather than starting new ones. Each finding is kept with its
period, and each exploration has an **issue** per period: its briefing,
rewritten by the period's later checks (unread again each time). The last
eight periods are kept (`storage/watch.KEEP_PERIODS`).

After a check keeps its findings, the **briefer** (`agents/orchestrators/
briefer/watch.py`, on its own model since v10.39.0) writes the exploration's issue
from **what the period's checks returned** (`_returned`, v10.40.4): the
period's findings, marked as picked, then the check's other shortlisted papers,
then those its earlier checks returned, up to 30. It has **no window of its
own** (Patrick, 2026-12-29: leave the dates to Sentinel). Until then it read
"the period's window" from Frontier again, which on a daily schedule was
today alone, while the check looks back to the last one and two days more: the
4 papers a check kept, all dated two days before, got no briefing and no At a
glance, silently. What a briefing read is kept with it (`returned`, left out of
the inbox's answer), so a later check in the period adds to it, and a later
period doesn't brief the same unpicked papers again as the look-back returns
them. A check that returned nothing new leaves the issue as it is; one that
kept papers with no briefing written logs a warning. The days shown on it, and
searched for news, are the checks'. The briefing is a short
paragraph and at most four themes, every `[n]` and theme member a real paper (Frontier's `verify`). Then, when the web
scout can search (`news.can_search`), its **news run** adds the window's
dated news around the exploration: given its papers' titles, the
shortlist's newest titles and the briefing's themes, as Frontier's In the
news is, and with news a line over it (`briefer.watch.news`, kept as
`news_summary`; a failed line is news without one). The picks get their
line too, on why Sentinel picked them for the reader, from its whys
(`briefer.watch.picks`, kept as `picks_summary`; none without a why). At the end of a check that briefed anything, and wasn't stopped,
**the period's At a glance** across every live exploration's issue in it.

Decided with Patrick (2026-12-24): the week's shortlist; written after
every check, never on demand; on the briefer's model (Sentinel's until v10.39.0); shown as Welcome back
lays out its recap, **At a glance atop each period's section and each
briefing atop its message**. Deleting a message (its ⋯ in the inbox, or a
selection's Delete, which replaced Clear all) hides its issue and findings
until Undo, or until a check finds new picks for it in the period, which
bring it back as new mail; At a glance leaves a deleted message out. The inbox counts a
new or rewritten issue unread until its message is opened, and Mark as
unread puts one back (`POST /api/watch/unread`).

**Never in the way of the findings**: no model for Sentinel, no briefing;
a failed briefing keeps the period's last and the check goes on; a failed news run
is a briefing without news (`news` null). Stop between the findings and
the briefing ends the check there, the findings kept. The papers a
briefing cites, groups or picked are kept with it, each with its provider
and (since the inbox shows them as cards, `_card`) its date, venue and
TL;DR, else its abstract's opening (a briefing kept in an older shape,
`briefing.SHAPE`, is written again at the next check even with nothing
new),
so the inbox opens one in its exploration as it opens a finding.

**One pool per exploration, not per paper** (Patrick, 2026-12-23): every
paper's candidates are ranked together and Sentinel keeps `picks` for the
whole exploration, so a famous paper's flood of citers can crowd a quiet
paper out of a week (ranking by ties first, and Sentinel judging relevance,
push back on it). **The alternatives, kept for if that bites:** a
per-paper quota on the shortlist (each paper sends its top few, Sentinel
still picks `picks` overall; the one recommended), or picks per paper
(the inbox then grows with the exploration).

## Running

**One check at a time, on a daemon thread** (`start_check`), over every
watched exploration in turn; `status()` is the inbox (findings, unread — the unread findings and,
since v10.23.0, the unopened briefings —
`checking` with done/total and the exploration under way, `last_checked`,
`sentinel_ready`), which the frontend polls. A failing exploration sets
`checking.error` and the rest go on. The thread dies with the server, which
is the ticket's settled "only while `astronaut serve` is up". A check with
nothing to watch (no exploration saved in the last `recent_days` has a
paper opened in it) ends at once and sets `checking.nothing_to_watch`, so
the inbox can say so; `status()` carries `recent_days` for its wording.

**A deleted exploration's findings go with it** (`_prune`, on every
`status()` and before a check): `storage/watch` keys findings by
exploration id, so the service drops those whose exploration no longer
exists, dismissed ones and the check record too. Pruning on read rather
than in the delete route keeps `storage/sessions` unaware of the watch, and
it also clears findings left behind before the rule existed. Found at
Patrick's browser test (2026-12-23): the live check's copy of an
exploration was deleted, its five findings stayed, and Check now, with
nothing left to watch, finished silently. `_prune` also returns the live
explorations' names, and `status()` shows each finding under its
exploration's name **now**, not the one it had when found (a rename).

A first live check on Patrick's Quantum Computing exploration (three papers
opened, 2026-12-22): 56 candidates for Dec 15–22, five decoder papers kept,
in 11 seconds.

## The schedule (`schedule.py`, stage 2, v10.14.0)

Sentinel checks on its own every `every_days` (Lookout's setting: Off,
Daily, Weekly by default, Every two weeks), **only while `astronaut serve`
is up**: the ticket settled a local app with no OS-level job, catching up
once at launch, then on a timer.

- **Started by `serve`, not `create_app`** (`app.main`, beside the
  pinned-figure sweep), so tests and the Flask test client never start it;
  under the debug reloader only the serving child does.
- **Two rhythms, not to be confused** (Patrick asked, 2026-12-24): the
  **check** runs every `every_days`, daily or weekly; the **loop** only
  asks whether one is due, a database read, 20 seconds after launch (the
  catch-up) and then every minute. Each ask reads the setting afresh, so
  Settings apply within a minute, without a restart.
- **Due** when the schedule is on, no check runs (Check now's counts), and
  the latest check of any exploration is a period old or there's none.
  A scheduled attempt then waits an hour before the next: a check that
  checks nothing (nothing to watch, or every exploration failing) records
  no time, and would otherwise be due again every tick.
- **A first check looks back one period** (Patrick, 2026-12-23: not a
  setting of its own), a week with the schedule off. After that each
  check continues where its exploration's last ended, up to 30 days, so a
  long absence is caught up in one check.
- **The inbox shows it**: `status()` carries `every_days` and `next_check`
  ("Last checked 2 hours ago · next check in 7 days"); a scheduled check
  shows as Check now's does, Checking with Stop. The page asks when the
  next check is due, and every 10 seconds while it's due and not yet
  started (`useWatch`'s `nextPollMs`): a catch-up check ran unseen at
  first, 20 seconds after launch, with the page's next ask 5 minutes off.

## Welcome back (`welcome.py`, stage 3's first part, v10.16.0)

Opening the app after **three days or more** away (Patrick, 2026-12-24): a
recap of where the reader left off and what happened meanwhile, with one
step to start with, each something the app can take them to. All local
state, as the ticket said. It was first built as a welcome on reopening one
exploration; Patrick moved it to the app, since a welcome that takes you to
the exploration you just opened says nothing.

- **Seen** (`storage/watch`'s `watch_seen`, one row): the page reports the
  app open on every load and every return to the tab (`POST
  /api/watch/seen`), and the time away is since the time before. The first
  time on record says nothing.
- **The explorations used last** (`RECENT`, 3, by last update): for each,
  what the reader did there (the papers open, chats and the questions last
  asked, a course's items opened and marked known, the Skylab notes and
  notebooks edited last; Patrick: "it should summarize much more"),
  Sentinel's unread findings since then, and where the reader stopped: the
  thread on screen and its card; a lesson left open (a course's `openId`);
  a chat whose last turn is the reader's, a question nothing answered; and
  the newest notebook in the exploration's Skylab folders
  (`workspace.folders_of`, walked with `workspace.files_under` since
  v10.25.0, so it reads them wherever the Skylab folder is) whose saved outputs hold an error. Any other
  exploration with new findings gets one line (`elsewhere`).
- **The step to start with**: by a fixed order (unanswered questions,
  failed notebooks, the new papers, open lessons, back to what was on
  screen; the most recent exploration first within each), or, with
  the briefer's model set up, Nova's choice among exactly those steps, with a
  recap across the explorations and a summary of each, which the page shows
  in place of the plain list (`agents/orchestrators/briefer/welcome.py`,
  a briefer job since v10.23.0);
  its failure (a 429, a bad pick) leaves the fixed order's and no recap.
  Patrick: "saved state without an API key; Nova writes it with one".

## Verified by

`test/curious_astronaut/services/watch/test_watch.py` (what's watched, the
window, candidates and ties, a failing paper, the shortlist's order,
Sentinel's picks, the keyless and failing fallbacks, one check at a time),
`test_schedule.py` (due, the retry wait, off, the next check, a first
window of one period, one thread per process), `test_welcome.py` (last
seen, the three days, the explorations used last, each place, what's new
since and elsewhere, the fixed order, Nova's recap and its fallback),
`test_pins.py` (only the pins, a pinned exploration however old, papers
narrowing, both ways between paper and exploration pins, stale pins, Clear
all, the listing, what can't be
pinned), `test_briefing.py` (written from the shortlist with the picks,
the whole period read whatever the check's window, no rewrite with nothing new,
kept in place of the last, kept when there's nothing, no model or a
failure, the news run's window and its failure, the news line and its
failure, a card's abstract standing in for a TL;DR, the overview over live
briefings, a whole check briefing then overviewing, deleting a message),
`storage/test_watch.py` and `routes/test_watch.py`. Frontier and Sentinel
stubbed; no network.
