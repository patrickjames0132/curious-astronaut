# `services.frontier`

The Frontier card's **What's new** (stage 1, v9.79.0): the papers that cited
a paper within a date window the reader picks, from the thread's provider.
`latest(paper, provider, since, until)` is what `POST /api/frontier` calls,
and `details(provider, detail_ids)` what `POST /api/frontier/details` calls.
Only the TL;DRs a provider lacks need a model (below); keyless, the rest
works as is. Later stages (new
directions, the period summarized, what's still open, news from the web
scout) build on this list; see the Frontier item in `OnePager.md`.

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

`{source, since, until, total, capped, papers}`. `source` is the provider
that answered, or None when it couldn't find the paper (that card isn't
cached, so a paper the provider learns about later isn't stuck). Each paper
is `{id, detail_id, arxiv_id, title, authors, year, pub_date, venue,
citation_count, url, oa_pdf, is_survey}`. `details` answers
`{detail_id: {tldr, abstract, written}}`, the abstract whole, `written`
saying the TL;DR is the summarizer's. With `write=False` it writes no
TL;DRs, only reads the ones written before: the card reads a page that way
first, so S2's own show at once, then asks with `write=True` for only the
rows still missing one (Auto-summarize, or a row's Summarize button).

Cards cache for a day per provider, paper and window
(`frontier:v2:latest:…`; v1 carried an order and the summaries). A preset
window ends today, so its key moves daily anyway. `fresh` replaces both the
card and the S2 pool.

## Verified by

`test/curious_astronaut/services/frontier/test_frontier.py` (both providers
stubbed: the window, the whole window listed and filled in, the `LISTED`
cut, the cached pool, a failed fill-in, unknown papers, both providers'
summaries and their cache, TL;DRs written once and kept, S2's own never
rewritten, `write=False`), `routes/test_frontier.py`, and
`citers_between`'s paging and `abstracts`' query in
`integrations/openalex/test_traversal.py`.
