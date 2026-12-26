# `services.reviews`

The Criticisms card: what the field objected to in a paper, each concern
quoted from the later paper that raised it. `peer_reviews(paper)` is what
`POST /api/reviews` calls.

## Which citers, from where

The sentences are Semantic Scholar's **citation contexts**: the sentence in
which a citing paper cites this one. The prototype's finding that shaped
everything: **which citers matters more than how many.** S2's live endpoint
returns citers newest-first and can't sort, and for Attention 99% of the
citers it would page through were from 2026, mostly uncited, and the card
they made was this month's passing mentions. The **top 200 citers by their
own citation count** produced the field's real answers (the quadratic cost
quoted from *Linformer* and *FlashAttention-2*; DDPM's slow sampling from
*Latent Diffusion*).

So there are two sources, tried in order:

| source | what it reads | when |
|---|---|---|
| `corpus` | the `CITERS` most-cited citers with a sentence, ranked across all history (the corpus's contexts table) | the corpus is on, has a complete contexts table, and resolves the paper |
| `live` | one page of S2's newest ~1,000 citers, ranked locally | otherwise |

The payload's `source` says which answered, and the card words its
provenance line to match: a `live` card is the recent conversation, not the
field's verdict. `source: null` means S2 couldn't find the paper at all.

The paper is named to S2 by `s2_ref`: its arXiv id, else a `CorpusId:` or
raw S2 paperId, else a DOI read off its URL. An OpenAlex paper with none of
those can't be looked up, and gets the `null` card.

## No themes is an answer

`build` reports how much it read (`citers`, `sentences`, `critiques`)
alongside the themes, so an empty card can say why: no citer cited widely
enough yet (a young paper), or sentences that only use the paper. There is
no minimum below which the reviewer isn't asked: with no sentences it makes
no call, and otherwise judging a handful costs little and answers honestly.

## Quotes

The reviewer returns verified sentence ids per theme. This module numbered
the sentences, so it maps each id back to its text and its citing paper's
node, orders a theme's quotes by that paper's citation count, and counts the
distinct papers raising it. A quote's paper is a trimmed node (`id`,
`arxiv_id`, `title`, `year`, `authors`, `citation_count`, `url`): enough to
show the line and open the paper.

## The ways (the Criticisms redesign, 2026-12-21)

Each theme also carries **`ways`**: how some of the papers raising it
addressed it, `{approach, how, tradeoff, quote, paper}` (the `quote`, since
v10.20.0, the abstract's sentence showing it, checked by the reviewer to
be really there, else null; the cache went to `v3` with it, so every card
is gathered again once). `_ways` takes each theme's
first `ADDRESS_CITERS` distinct papers (the most cited, since quotes are
ordered by citation count), hydrates their abstracts in one
`POST /paper/batch` (`s2.get_papers`, the corpus has no abstracts), and
hands every criticism with its candidates to `reviewer.address`. A citer
with no abstract isn't a candidate: the how is written from it. Each
candidate is named to the model as `P1`, `P2`, … and mapped back to its
trimmed node, so a way's paper is always one of that theme's own quotes'.

No themes, no hydration and no call. A failed hydration propagates like the
live fetch (the route answers 502) instead of caching a card whose
criticisms would all read "Not yet addressed" for a month.

## The cache

Each card is cached for `CACHE_SECONDS` (a month) under the paper's S2 ref.
A paper's critiques settle slowly but not never: the corpus refreshes weekly
and a young paper gathers citers fast. **A live card is a stopgap**: it's
kept for `LIVE_CACHE_SECONDS` (a day) at most, and is gathered again as soon
as the corpus can answer for the paper. Found at the card's review: SAC's
card was gathered while the contexts table was still being built, fell back
to live, and would have quoted that week's 4-citation papers for a month. `fresh` (the card's "Gather again")
replaces the entry. Bump `_CACHE_VERSION` when the payload or the reviewer's
prompts change.

## The criticism notes (v8.54.0)

`notes(paper, document, source, provider)` is the Reader's margin notes: the
cached card, pinned by `reviewer.place` to the passages it is about, as
`{card, pins}`. Two rules:

- **Never a gather.** `cached(paper)` reads the card's cache and nothing
  else (a live card only while a day old), so opening the Reader costs no
  half-minute gather (Patrick: notes only once a card exists). No card or no
  criticisms: no pins, no model call.
- **Pinned once per card.** The pins are cached as long as a card is, under
  `reviews:pins:v1:<digest>` of the card's key, the document, the source
  (and provider, for the PDF) and the criticisms' names, so a card gathered
  again (new criticisms) is pinned again and the same card never is. A
  render or PDF that won't open is nothing to pin to, this time, and isn't
  cached.

The sections are `services/reader/sections.py`'s, the same the Knowledge
Graph placer reads.

## The briefing (v9.98.0)

`briefing_events(paper, fresh=, peek=)` is the card's briefing, the state
of the critique in a paragraph or two (`briefer.stream_criticisms`), in the
place the lane chart held. **Only from a card already gathered**
(`cached`): no card, an empty stream and no model call. Each criticism goes
to the briefer with its name, summary, paper count, years (from its quotes'
papers, as the card shows them) and ways with their trade-offs; it cites
them back by number. **Kept as long as the card**, under the card's key
plus a digest of its criticisms' names and way counts, so Gather again's new
card never shows the old card's briefing, while an unchanged card keeps
its own. `peek` answers only a kept one (the card asks on load, so a
briefing survives a refresh); `fresh` writes it anew.

## The one service that imports an agent at the top

`services/search/naming` reaches into `agents/` through a function-local
import, so the search service's other consumers don't construct an agent.
This package imports the reviewer (and, for the briefing, the briefer) at
the top: building the card *is* the reviewer's job, and its only consumer
is the route that needs it.

## Verified by

`test/curious_astronaut/services/reviews/test_reviews.py`, with both sources,
the abstracts and the reviewer stubbed: `s2_ref`'s order, ids becoming
quotes from real citers ordered by citation count, the ways asked of the
citers with abstracts (and none asked without themes), the live fallback, a paper S2 can't name
(and a 404) answered without a model call, and the cache with `fresh`; the
notes needing a card already gathered, pinned once per card and source, and
none for a card without criticisms; the briefing needing a card, reading
its criticisms (years and ways included), kept and peeked, written anew
when fresh, and a regathered card with other criticisms getting its own.
The
route's own tests are in `test/curious_astronaut/routes/test_reviews.py`.
