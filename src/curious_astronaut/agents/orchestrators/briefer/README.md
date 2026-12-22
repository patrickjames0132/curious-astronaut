# `agents.briefer`

The Frontier card's **briefing** (stage 3, v9.93.0): what came out around a
paper in a window, as a short summary in Nova's lecture voice and the
window's papers grouped into a few labelled themes, every claim cited.

`brief(target, papers)` takes the paper's title and the window, and the
papers to read, each with an id, title, kind (`citer` or `related`), venue,
citation count, date and a TL;DR or abstract. Which papers, at most
`MAX_PAPERS`, is the caller's business (`services/frontier.briefing`); this
package only writes, groups and checks. `stream_brief(target, papers)` is
the same call, streamed (below).

## One call, then a check

1. **Write** (the researcher's model). The papers as a numbered list, each
   marked `CITES` or `RELATED`, with its TL;DR, or its abstract cut to
   `ABSTRACT_CHARS`. The model returns a summary citing papers as `[n]`, and
   at most `MAX_THEMES` themes, each a label, a sentence and its
   `paper_numbers`.
2. **Verify** (code, `verify`), as the reviewer checks its ids:
   * a citation in the summary to a number it wasn't given is struck from
     the text (and logged), and `sources` maps every number it still cites
     to the paper's id;
   * a theme keeps only numbers it was given, **a paper in at most one
     theme** (the first that names it), and a theme left empty is dropped.

So every citation and every theme member on the card is a real row of its
table: the model chooses and groups, it never invents a source. No papers
means no call. Model failures propagate, and the route says so in its
stream's `error`.

## Streamed

`stream_brief` yields the summary as it's written (Patrick, 2026-12-21:
it arrived all at once), then the verified `Briefing`, last. It reads the
output's arguments as they arrive through `streams.drive`, as the lecturer
streams its beats (`streams.partial_text` on the `summary` field), and on
Gemini, which sends a function call whole, asks for native structured text
instead, as the lecturer does (docs/bugs/). Each partial passes
`partial_summary`: unknown numbers struck as in `verify`, and a citation
still being typed (`[`, `[1`) held back until it closes, so the reader never
sees one flicker in and vanish.

## The Criticisms briefing (v9.97.0)

A second job, for the Criticisms card (in the lane chart's old place):
`stream_criticisms(title, criticisms)` sums up **the state of the
critique**, what the field objects to most, what has been addressed and at
what cost, and what stands open. Its input is the card's criticisms in the
card's order, each with its name, summary, paper count, years and ways
(approach, how, trade-off, or "Not yet addressed"); its prompt
(`CRITICISMS_SYSTEM_PROMPT`) keeps the card's wording rule, **addressed,
never answered, solved or overcome** (a way has its own costs), and forbids
anything the list doesn't say. It returns only a summary, citing
**criticisms** as `[n]`: no themes, since the criticisms already are the
groups. `verify_criticisms` strikes a number it wasn't given and lists
`cited`, each once, in the order first cited.

Both jobs stream through one loop (`_stream`), which reads the output's
`summary` as it arrives and yields the model's output last; each job
verifies its own.

## No agent id of its own

It borrows the `researcher`'s model, as the reviewer's grouping does: the
crew's strongest writer of grounded prose, and Agent Settings doesn't grow
an entry for a job an existing one describes. The card's readiness check
(`frontend/src/setup/readiness.ts`, `briefing`) needs that agent.

## Who uses it

`services/frontier.briefing`, behind `POST /api/frontier/briefing`; and
`services/reviews.briefing_events`, behind `POST /api/reviews/briefing`.

## Verified by

`test/curious_astronaut/agents/orchestrators/briefer/test_main.py`: the
stream growing without a half-typed or unknown citation and ending in the
checked whole (a `FunctionModel` streaming its arguments a few characters
at a time), the prompt's numbered list, citations to unknown numbers struck, themes keeping
only given numbers and each paper once, empty themes dropped, the theme cap,
and no call without papers; for the Criticisms briefing, the prompt's
numbered criticisms with their ways (and "Not yet addressed"), the stream
keeping only given numbers with `cited` in order, and no call without
criticisms. Scripted models only.
