# `agents.questioner`

The Frontier card's **What's still open** (stage 4, v9.101.0): the problems recent
papers around a paper say they left unsolved, grouped into a few open
questions, each backed by the papers' own sentences.

`ask(target, papers)` takes the paper's title and the window, and the papers
read, each with its numbered sentences from its limitations, future work,
discussion or conclusion. Which papers, and which of their sentences, is the
caller's business (`services/frontier/still_open`); this package only
groups and checks.

## One call, then a check

1. **Group** (the researcher's model). The papers, each marked `CITES` or
   `RELATED`, with their sentences as `[n]`. The model returns at most
   `MAX_QUESTIONS` questions, each a short question (at most 12 words,
   specific), one sentence on what's open and why it's hard, and the
   `sentence_ids` that name it. It's told to skip sentences that only
   restate what a paper did.
2. **Verify** (code, `verify`), as the reviewer checks its quotes:
   * an id it wasn't given is dropped (and logged);
   * **a sentence sits in at most one question**, the first that names it;
   * each paper is quoted once in a question, by its first sentence there;
   * a question left with no sentences is dropped.

So **the model chooses and groups; it never writes a quote**: the card shows
the sentence the id names, word for word. No sentences means no call. Model
failures propagate, and the route says so in its stream's `error`.

No judge pass, unlike the reviewer: the reviewer reads every sentence that
cites a paper, about 4% of them critiques, while this reads sections given
over to what's open, so the grouping can do the sifting.

## No agent id of its own

It borrows the `researcher`'s model, as the briefer and the reviewer's
grouping do. The card's readiness check (`frontend/src/setup/readiness.ts`,
`open`) needs that agent.

## Who uses it

`services/frontier/still_open`, behind `POST /api/frontier/open`.

## Verified by

`test/curious_astronaut/agents/orchestrators/questioner/test_main.py`: the
prompt's numbered sentences and kinds, real sentences kept once each, one
quote a paper, a question with none dropped, and no call without sentences.
