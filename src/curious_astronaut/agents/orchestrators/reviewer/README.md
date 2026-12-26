# `agents.reviewer`

The Criticisms card's themes: **what the field objected to in a paper**,
grouped from the sentences in which later papers cite it, every quote a real
sentence from a real citing paper.

`review(target, sentences)` takes the paper (title, authors, year) and every
citing sentence to read, each with an id, and returns verified themes. Which
sentences, from which citers, is the caller's business
(`services/reviews`); this package only judges, groups and checks.

## Two passes, then a check

1. **Judge** (the summarizer's model). Batches of `JUDGE_BATCH` sentences,
   `JUDGE_CONCURRENCY` in flight: each sentence is a critique *of this
   paper* or not, plus the weakness in a few words. Critique is rare —
   about 4% of sentences on the prototype's landmarks; most citations are
   background ("we use Adam [23]").
2. **Group** (the researcher's model). The critiques, with the judge's
   points, become at most `MAX_THEMES` themes, each citing sentence ids.
3. **Verify** (code). A theme keeps only ids the judge called critiques; a
   theme left with none is dropped, and the loss logged. So **the models
   choose and group, they never write a quote**: the card shows the
   sentence the id names, word for word.

A verdict for an id the judge wasn't given is dropped, and an id it skipped
counts as not a critique. No sentences means no model call; no critiques
means no grouping call. Model failures propagate, and the route answers 502.

## Ways (the Criticisms redesign, 2026-12-21)

`address(target, criticisms, candidates)` is a third call, after the
grouping: the researcher's model reads each criticism with its candidates
(the papers raising it that have an abstract: id, title, year, the abstract
cut to `ADDRESS_ABSTRACT_CHARS`, and the sentence raising it) and returns,
for each paper whose abstract shows it **addressing** the criticism, a way:
an approach headline, how, a trade-off, and **a quote**: the abstract's one
sentence that best shows the paper addressing it, word for word (v10.20.0,
Patrick: so the ways' side reads as the quotes' side does, each under a
quote's bar). Patrick's word is *addressed*,
never *solved*: a way has its own downsides and a criticism can be met
several ways and stay live, so the prompt says so, asks for a trade-off
**only where the abstract or a sentence states one** (else null, never from
the model's own knowledge), and says a paper that only names the weakness
and works around it isn't addressing it. A wrong way is worse than none.

`verify_ways` keeps a way only when its paper is **one of that criticism's
own candidates**, at most `ADDRESS_MAX_WAYS` a criticism and one per paper;
a blank trade-off becomes None, and so does a **quote that isn't in the
paper's abstract** (compared as `comparable` compares a pin's, spacing,
case and punctuation aside, and at least 12 letters long); the way is kept
without it, since its how still stands. Like the quotes: the model chooses
among real papers and real sentences; the how is its prose, held to the
abstract by the prompt.

## Pins for the Reader (v8.54.0)

`place(criticisms, sections)` is a separate call, for the Reader's criticism
notes once a card exists: the researcher's model reads the paper's sections
(each cut to its share of `PLACE_CHARS`) and the card's numbered criticisms,
and for a criticism about something the paper says or does quotes the
passage it applies to (one sentence or clause, prose only). **Not every
criticism gets a pin**, and the prompt says a wrong pin is worse than none:
one about what the paper never tried has nothing in it to point at.

`verify_pins` then keeps a pin only when its criticism and section exist and
its quote is **in that section's text**, compared as letters and digits
(`comparable`, as the Reader finds quotes), at most `PLACE_MAX_PINS` a
criticism and no passage twice, in the paper's order. As with the quotes on
the card: the model chooses, the paper's own words are what's shown.

## No agent id of its own

It borrows two: `summarizer` for the judge (the crew's cheapest, and the
judge reads a few hundred sentences a paper) and `researcher` for the
grouping (the strongest writer of grounded prose). The summarizer's titler
set the precedent: a seventh entry in Agent Settings would be one more model
to choose for a job two existing entries already describe. The cost is that
changing the researcher's model changes the card's grouping too.

## The prompts' known weaknesses

From the 2026-10-24 prototype, on Attention and DDPM:

- A criticism of a **whole family** the paper belongs to ("autoregressive
  models are slow (Vaswani et al.; …)") can slip through as a criticism of
  the paper. The judge's prompt names the case; it still happens.
- A long tail of **single-paper themes that are barely critiques** (an
  implementation note). The grouper is told to leave those out.

## Where it came from

Prototyped 2026-10-24 (filed from `docs/brainstorm.md` as the Criticism
card); named Peer Reviews and scoped with Patrick 2026-10-25, and renamed
Criticisms 2026-10-27 (the frontend's name; this package keeps its own). The full
decision record, including why OpenReview's reviews wait for v2, is the
card's entry in `docs/history/` (until it ships, `OnePager.md`).

## Verified by

`test/curious_astronaut/agents/orchestrators/reviewer/test_main.py`, with
scripted models: the judge's batches and its byline, an invented verdict
dropped, the grouper seeing critiques only, ids that aren't critiques
removed from a theme and a theme left empty dropped, and no call when there
is nothing to judge or nothing to group; a pin kept only where its quote is
the section's own words (spacing and case aside), at most two a criticism,
the placer shown every section and criticism, and no call without either;
a way kept only when its paper raised that criticism (one per paper, at most
three a criticism, a blank trade-off None, a quote kept only when it's in
the paper's abstract), the addresser shown each
criticism's candidates with their sentences and cut abstracts, and no call
without a candidate.
