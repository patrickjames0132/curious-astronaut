# `services/watch` — Nova keeps watch, stage 1 (v10.10.0)

Still Nova to the reader, a sub-agent working in the background: **Sentinel**
runs Frontier's engine over the papers of each recent exploration, picks the
few new papers that matter, and keeps them in an inbox. Stage 1 is the
engine and the inbox with **Check now**; the schedule (catch up at launch,
then a timer, weekly by default), pins, the weekly briefing and news, "your
question got answered" and Welcome back are the ticket's later steps.

## What's watched (Patrick, 2026-12-22)

- **Explorations saved in the last `recent_days`** (Sentinel's knob, default
  30, a Settings row). A library source's space never is: it isn't listed.
  "Saved" is the row's `updated_at`, which autosave moves whenever the
  reader works in it.
- **In each, the papers opened in it**: every paper thread's seed
  (`graph_ref.seed`), on the thread's own provider. An exploration with no
  paper opened (chats only) isn't watched.

## A check (`check_exploration`)

1. **Window**: from the day after the last check's end to today; a first
   check looks back `FIRST_WINDOW_DAYS` (7, the weekly rhythm; Patrick,
   2026-12-23: not a setting of its own, it becomes one schedule period
   when the schedule stage lands), and none
   reaches back past `MAX_WINDOW_DAYS` (30). Checked already today, it looks
   at today again.
2. **Candidates** (`candidates`): `frontier.latest` for each paper, with
   Sentinel's `related_from` (5 by default, below Frontier's 20: a check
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
   is recorded so the next starts where it ended.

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
watched exploration in turn; `status()` is the inbox (findings, unread,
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
nothing left to watch, finished silently.

A first live check on Patrick's Quantum Computing exploration (three papers
opened, 2026-12-22): 56 candidates for Dec 15–22, five decoder papers kept,
in 11 seconds.

## Verified by

`test/curious_astronaut/services/watch/test_watch.py` (what's watched, the
window, candidates and ties, a failing paper, the shortlist's order,
Sentinel's picks, the keyless and failing fallbacks, one check at a time),
`storage/test_watch.py` and `routes/test_watch.py`. Frontier and Sentinel
stubbed; no network.
