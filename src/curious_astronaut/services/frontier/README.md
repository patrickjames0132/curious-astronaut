# `services.frontier`

The Frontier card's **What's new** (stage 1, v9.90.0): the papers that cited
a paper within a date window the reader picks, from the thread's provider.
`latest(paper, provider, since, until)` is what `POST /api/frontier` calls,
and `details(provider, detail_ids)` what `POST /api/frontier/details` calls.
Only the TL;DRs a provider lacks need a model (below); keyless, the rest
works as is. Stage 2 (v9.92.0) adds **related papers** on S2 (below).
Stage 3 (v9.95.0) adds the **briefing**, stage 4 (v9.101.0) **what's still open**
(`still_open.py`) and stage 5 (v10.3.0) **the news** (`news.py`), all below.

## Related papers (stage 2)

A citation list can't see new work in the same vertical that simply didn't
cite the paper (Patrick, 2026-12-21). So on S2, `latest(…, related_from=N)`
also asks S2's recommendations (SPECTER2 similarity) **for the window's N
newest citers, not for the seed** (the seed's own similar papers are a
future card, Related Works), and keeps each recommended paper that:

* falls in the same window,
* isn't a citer (any citer in the pool, not only the window's), and
* isn't the seed (by the thread's id, S2's ref, or its arXiv id).

Each row carries `relation` (`citer` or `related`); a related row also
`recommended_by`, how many of the N citers recommended it, which orders the
related set before the newest-first merge. No threshold, no model: S2's
similarity is the judgment (Patrick: "why are we doing ML here?"), and a
paper several citers agree on is simply more squarely in the vertical.

* **Which pool.** S2's `recent` pool first, `all-cs` only when `recent`
  has nothing. Checked live on 2026-12-21 for a fresh paper: 52 of
  `recent`'s 100 were from the last six months, newest a week old, against
  24 of `all-cs`'s, newest six months old.
* **Cost.** One recommendations call per citer, four at a time (the S2
  client paces them), each cached for a day under
  `frontier:v1:recs:<citer id>`, so a new window or setting reuses them.
  N defaults to `RELATED_FROM` (20, a page) and is clamped to
  `RELATED_FROM_MAX` (100); the reader sets it in Settings → Frontier, kept
  in the browser, and the card sends it as `related_from`. 0 turns it off.
* **Failure.** A citer whose recommendations fail is skipped, with a
  warning in the log, never the card.
* **OpenAlex** has no related rows yet (its `related_works` exists, and is
  the natural twin when wanted).

The related rows are filled in by the same `POST /paper/batch` as the
citers, so they carry authors and venues too, and their summaries come
through `details` like any row.

## The briefing (stage 3)

`briefing_events(paper, provider, since, until, related_from=…)`, behind
`POST /api/frontier/briefing`: the window summarized in Nova's lecture voice and
grouped into themes, by the `briefer` agent (`agents/orchestrators/briefer`,
on the researcher's model), every citation and theme member a real row.

* **Which rows** (`_briefed`): all of them up to `briefer.MAX_PAPERS` (80);
  past that, the related papers most citers recommended take up to a
  quarter of the room and the most-cited citers the rest, either kind
  filling what the other leaves (Patrick, 2026-12-21).
* **What it reads**: each row's TL;DR, else its abstract, through
  `details(…, write=False)`, so a briefing never writes TL;DRs, and a row
  with neither goes in on its title.
* **Cached** for a day per provider, paper, window and `related_from`
  (`frontier:v1:brief:…`); `fresh` writes it anew. The card it reads comes
  from `latest`, cached the same way.
* **Streamed** (Patrick, 2026-12-21): `("summary", text)` each time the
  summary so far grows (`briefer.stream_brief`), then `("done", briefing)`:
  `{summary, sources, themes, read, total}`; the summary cites rows as
  `[n]`, `sources` maps each `n` to a row id, themes are `{label, summary,
  paper_ids}`. A cached briefing is one `done`; `peek` answers only that, or
  nothing, never writing (the card's load-time check, so a kept briefing
  survives a page refresh). `briefing(…)` is the same,
  whole: the last event.

Written only on the reader's word (Write briefing), one model call per
window; the route answers 503 without the researcher's model.

## What's still open (stage 4, v9.101.0)

`still_open.open_events(paper, provider, since, until, related_from=…)`,
behind `POST /api/frontier/open`: what the window's papers say they left
unsolved, read from their own sections and grouped into open questions by
the `questioner` agent (`agents/orchestrators/questioner`, on the
researcher's model), every quote a sentence a paper wrote. Its own module,
since `__init__` was long; it reads the card through `latest`.

* **Which papers**: the window's rows **on arXiv only** (Patrick,
  2026-12-21): arXiv's HTML render is what gives a paper's sections
  (`integrations/arxiv/document.get_document`, cached). Picked as the
  briefing picks (`pick_rows`, shared), at most `MAX_READ` (30), fetched
  `_WORKERS` (4) at a time.
* **Which sections** (`passages`): headings that say limitations, future
  work, open problems, outlook or challenges, read whole with their
  subsections. A paper with none gives its **conclusion or discussion, but
  only the sentences that point at something open** (`_OPEN_CUE`: future,
  remains, however, plan to, …). A conclusion opens by restating the paper
  ("In this work, we presented the Transformer…"), and on the cached
  renders the first look found those crowding out its last, forward-looking
  lines. A venue's checklist (NeurIPS's "Limitations: Answer: [Yes]") is
  skipped: a form, not the paper's view. At most `SENTENCES_PER_PAPER`
  (14) a paper, numbered across the window.
* **Streamed**: `("progress", {read, total})` as each render arrives, then
  `("done", answer)`: `{questions, read, tried, arxiv, total, tried_ids,
  read_ids}`, each question's raisers newest paper first. `read` counts
  papers that gave sentences, `tried` those fetched, `arxiv` the window's
  rows on arXiv; the two id lists name them (v10.20.0).
* **Cached** a day per provider, paper, window and `related_from`
  (`frontier:v2:open:…`; v1 didn't name the papers read), like the
  briefing; `peek` answers only that, never reading or asking.
* **A narrower window is cut from a wider one** (`narrowed`, v10.20.0,
  Patrick: the card finds its open questions by itself once the papers
  land, so each window looked at would otherwise be a model call). With no
  answer of its own, a window inside one answered today (the narrowest
  such, same `related_from`) keeps that answer's questions with only the
  quotes of its own papers; a question left with none goes, and the counts
  are recounted from the id lists. Marked `narrowed_from: {since, until}`,
  never cached (it mustn't outlive its source), answered on a peek too; no
  model call. `fresh` (Look again) finds the window's own. A wider window
  can't be built from narrower ones: their papers would be missing. **Not cached when a fetch failed**: arXiv down would
  otherwise read as "nothing open" for a day; the renders that came are
  cached on their own, so asking again is cheap.

## Two tiers: the whole window, then a page's summaries

The card is a table the reader sorts, searches and pages **in the browser**
(Patrick, 2026-12-20: v0's digest table, in today's style). Sorting by
citations, or finding a venue, needs every row in hand, not the first page
of one order, so:

* `latest` lists **the whole window** as light rows, newest first, up to
  `LISTED` (1,000; the card says when there are more). No TL;DRs or
  abstracts: they're the heavy part, and most rows are never looked at.
* `details` fetches the TL;DR and abstract of **one page of rows** (at most
  `DETAILS_MAX`, 100), by each row's `detail_id`: the S2 id, or the bare
  OpenAlex `W…` id. S2 answers through one `POST /paper/batch`; OpenAlex
  through `openalex.abstracts` (an `openalex_id:` OR filter selecting only
  the inverted-index abstract; it has no TL;DR). Each id's summaries cache
  for a day (`frontier:v2:detail:<provider>:<id>`), an id the provider
  can't find included, as two Nones, so a page never asks twice.
* **A row with an abstract and no TL;DR gets one written** (Patrick,
  2026-12-21: "the agent should always summarize whatever page is shown";
  the card shows only TL;DRs, no abstracts). That's every OpenAlex row, and
  the S2 rows S2 never summarized. `_write_tldrs` asks the summarizer agent
  (`agents/orchestrators/summarizer`), `SUMMARY_WORKERS` (10) at a time, and
  keeps each under `tldr:v1:<detail_id>`, the detail panel's permanent
  cache, so a paper costs one model call ever. Only the page on screen is
  written, never the window's other rows. Without a model
  (`factory.agent_ready`) nothing is written and the TL;DR stays None; a
  failed write isn't cached, so the next look tries again.

## Two providers, two shapes

| provider | how the window is read | total |
|---|---|---|
| `s2` | the whole reachable citer pool (`s2.reachable_citers`, up to ~9k), filtered by date and sorted **here** | counted here; a lower bound (`capped`) when the pool hit S2's offset ceiling |
| `openalex` | a `cites:` query with `from_/to_publication_date`, sorted newest first server-side and cursor-paged 200 at a time, at most five pages (`openalex.citers_between`) | OpenAlex's `meta.count`, exact |

**Why S2 pages everything.** S2's citations endpoint has no date filter and
its order is only roughly newest-first: on DQN the first 1,000-citer page
held a single citer from the past year (see `_fetch_reachable_pool`'s
docstring). Stopping at the first out-of-window page would quietly miss
recent work further down. So the pool is fetched whole and **cached for a
day per paper** (`frontier:v1:s2pool:<ref>`); any window after the first
costs nothing. A cold pool for a busy paper is up to nine pages, which
measured 44s on DQN keyless (most of it 429 back-off) and ~10–15s with a key.

**Filling in the rows.** The pool's light citer fields carry neither
authors nor venues, so the listed papers go through `POST /paper/batch`
(500 ids a request, so two for a full 1,000) for those and the open-access
PDF, but not the TL;DR or abstract, which wait for `details` (the
citations endpoint refuses `tldr` anyway: HTTP 400, checked live). If that
batch fails, the rows still list with their titles, dates and counts.

**OpenAlex as is.** Its citation links lag for arXiv-only papers, and it
splits some papers into duplicate records (OnePager: "Latest Publications is
thin on arXiv-only seeds"). Patrick's call for stage 1 (2026-12-19): **ship
as is, say so**. The card adds a caveat for an arXiv paper on OpenAlex
rather than mixing in S2 here. On DQN's past three months OpenAlex actually
listed more (256) than S2 (101), so neither provider is simply "fuller".

## Dates

`in_window` keeps a dated paper when its date is inside the window (a
month-only date counts as the month's first day). A **year-only** paper is
kept only when the whole year is inside, the conservative read: otherwise
every undated recent paper would land on January 1st, in or out of a short
window by accident. OpenAlex applies its own filter, and its year-only dates
default to `<year>-01-01` (its traversal's docstring).

## The payload

`{source, since, until, total, capped, related_total, papers}`. `source` is the provider
that answered, or None when it couldn't find the paper (that card isn't
cached, so a paper the provider learns about later isn't stuck). Each paper
is `{id, detail_id, arxiv_id, title, authors, year, pub_date, venue,
citation_count, url, oa_pdf, is_survey, relation}`, a related one also
`recommended_by`. `details` answers
`{detail_id: {tldr, abstract, written}}`, the abstract whole, `written`
saying the TL;DR is the summarizer's. With `write=False` it writes no
TL;DRs, only reads the ones written before: the card reads a page that way
first, so S2's own show at once, then asks with `write=True` for only the
rows still missing one (Auto-summarize, or a row's Summarize button).

Cards cache for a day per provider, paper, window and `related_from`
(`frontier:v3:latest:…`; v1 carried an order and the summaries, v2 had no
related rows). A preset window ends today, so its key moves daily anyway.
`fresh` replaces the card, the S2 pool, the fill-ins and the
recommendations.

**Windows share their work** (Patrick, 2026-12-21: why rerun what's
already here?). The S2 pool is one per paper, and the authors, venues and
PDFs a card fills in through `/paper/batch` are kept per seed too
(`frontier:v1:fill:<ref>`, `_filled`): a window asks S2 only for the rows
no earlier window filled in, so the past week after the past three months
asks for nothing, and the year after the month asks only for what's new.
A row S2 didn't answer for is remembered as asked. The card does its part
in the browser (`frontier/README.md`): it shows a narrower window at once,
cut from a wider card.

## In the news (stage 5, v10.3.0)

`news.news(paper, provider, since, until, related_from=…)`, behind
`POST /api/frontier/news`: what the web said inside the window about the
paper and the problem it works on, found by the web scout's **news run**
(`agents/workers/search/web/news.py`, the scout's model with a prompt, an
output and a budget of its own: `news_searches`, default 4).

* **What's searched** (Patrick, 2026-12-22): **the field, inside the
  window**, named by the titles of the window's newest papers
  (`RECENT_TITLES`, 12, from the cached card): a paper's own title is
  often years old, and given it alone the model found only the paper's
  release coverage, long before the window, so every item was dropped.
  **Only a card already cached** (`cached_latest`, v10.20.0, Patrick: the
  news shouldn't wait on What's new's papers): a search started before the
  window's card is here goes on the paper's title alone, rather than
  fetching the card first.
  The prompt has it search the field with the window's month and year in
  its queries, spend every search, and look up the paper by name once.
  Also **the briefing's themes** when the window has one written
  today, read straight from its cache (`briefed_themes`, the key
  `briefing_events` writes). No briefing, the paper alone; the answer's
  `themes` says which, so the tab can suggest writing one.
* **Only dated news, inside the window** (Patrick's pick over keeping
  undated items): the model must give the date its page states, and code
  keeps an item only with a real `YYYY-MM-DD` between `since` and `until`.
  A placeholder URL or a paper's own page is dropped (the scout's own
  guards), each URL once, newest first, at most `MAX_ITEMS` (12).
* **One request, not a stream**: one web-search run with nothing to show
  until it ends. `{items, themes, searches}`, each item `{title, url,
  published, source, note, topic}`, `topic` `paper` or a theme as given.
* **Cached** a day per provider, paper, window and `related_from`
  (`frontier:v2:news:…`; v1 searched the paper's title alone), `peek` answering only that. An empty answer is
  cached too: the web having nothing is an answer, and Find again asks anew.
* **No search, no call**: the route answers 503 before any model call when
  the web scout isn't set up or its vendor has no provider-side search
  (`news.can_search`); a failed run is a 502, never an empty tab.

## Verified by

`test/curious_astronaut/services/frontier/test_frontier.py` (both providers
stubbed: the window, the whole window listed and filled in, the `LISTED`
cut, the cached pool, a failed fill-in, unknown papers, both providers'
summaries and their cache, TL;DRs written once and kept, S2's own never
rewritten, `write=False`; stage 2's related papers from the newest
citers, with the pool fallback, `related_from=0` and a failing citer; the
fill-ins reused across windows; the briefing),
`test_still_open.py` (dedicated sections whole, a conclusion's forward
lines only, checklists and missing renders skipped, the arXiv rows read
with progress, numbered across the window, newest raiser first, cached and
peeked, and a failed fetch not cached), `test_news.py` (the paper searched,
the briefing's themes from its cache and only for its own window, cached,
peeked and fresh; the run's checks in
`agents/workers/search/web/test_news.py`), `routes/test_frontier.py`, and
`citers_between`'s paging and `abstracts`' query in
`integrations/openalex/test_traversal.py`.
