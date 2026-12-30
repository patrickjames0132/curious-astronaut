# `agents.briefer`

The Frontier card's **briefing** (stage 3, v9.95.0): what came out around a
paper in a window, as a short summary in Nova's lecture voice and the
window's papers grouped into a few labelled themes, every claim cited.
Also the Criticisms card's briefing, and since v10.23.0 Nova keeps watch's
prose: Lookout's briefing and its overview and Welcome back's recap
(see "Sentinel's jobs").

`brief(target, papers)` takes the paper's title and the window, and the
papers to read, each with an id, title, kind (`citer` or `related`), venue,
citation count, date and a TL;DR or abstract. Which papers, at most
`MAX_PAPERS`, is the caller's business (`services/frontier.briefing`); this
package only writes, groups and checks. `stream_brief(target, papers)` is
the same call, streamed (below).

## One call, then a check

1. **Write** (the briefer's model). The papers as a numbered list, each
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

## The Criticisms briefing (v9.98.0)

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

## Sentinel's jobs (v10.23.0)

Nova keeps watch's prose is written here too (Patrick, 2026-12-24: the
app's synthesis is one agent, whoever asks for it), on the briefer's own
model like the rest (Sentinel's until v10.39.0, by an `agent_id` each
function took).

* **`watch.digest(exploration, papers, picked)`** — an
  exploration's **briefing**: what the period's checks returned (up to 30; never a window
  of its own, v10.40.4, and its words never call it a week),
  each `CITES` or `RELATED` and the ones Sentinel picked marked `PICKED`,
  written as one short paragraph and at most `DIGEST_THEMES` (4) themes. Its
  output is Frontier's `Draft`, checked by the same `verify`, so every `[n]`
  and theme member is a real paper. Not streamed: it's written after a
  check, unattended.
* **`watch.overview(parts)`** — what is new across every
  exploration's briefing, two or three sentences, the inbox's top line.
  Each part is a briefing with its citations stripped and the titles
  Sentinel flagged; the line comes back uncited and cut to
  `OVERVIEW_CHARS`. No briefings, no call. Both prompts allow `**bold**`
  for a name and no other Markdown (the inbox renders only that).
* **`watch.news(exploration, items)`** — a sentence or two over
  an exploration's news (Patrick, 2026-12-25: "add a short briefing
  over the news"), atop its message's In the news tab: each item's title,
  source and note; plain, uncited, cut to `NEWS_CHARS`. No news, no call.
* **`watch.picks(exploration, picked)`** — a sentence or two atop
  Picked for you on **why Sentinel picked these for the reader** (Patrick,
  2026-12-26: the themes and the news had a line, the picks none, and it
  should say why), drawn from each pick's title and Sentinel's why; plain,
  uncited, cut as the news line is. No picks with a why, no call.
* **`welcome.choose(back, steps)`** — Welcome back's recap
  (v10.16.0; in `sentinel/` until v10.23.0): given how long the reader was
  away and, for the explorations used last, what each is about, what they
  did there, where they stopped and what Sentinel found, plus a numbered
  list of steps the app can take them to, it **writes a summary of each
  exploration, a recap across them, and chooses the step to start with**.
  (Its first version wrote one line that only restated the step; Patrick
  saw no remark at all.) It's told never to pad or guess when little is
  recorded. It only ever chooses among the steps it's given, so its answer
  is always somewhere the app can go; `verify` refuses a number it wasn't
  given, and `services/watch/welcome` falls back to its fixed order then,
  on any failure, and with no model set up.

**Why the briefer, not a worker or a new agent** (Patrick, 2026-12-25):
the agent tiers are about delegation between agents, and nothing hands the
briefer work mid-reasoning; Frontier, Criticisms and the watch all call it
from service code, as a function. It writes what the reader sees, so it
stays an orchestrator; it would earn a worker job the day a model wants
it as a tool (the researcher briefing itself on 60 papers to keep its own
context lean).

## Its own agent id (v10.39.0)

`briefer` in `llm.agents`, with a tab in Agent Settings (Patrick,
2026-12-29: an agent is a job, and none uses another's settings). Until then
Frontier's and the Criticisms briefing borrowed the `researcher`'s model and
the watch's jobs Sentinel's, so changing either changed the briefings, and
nothing said so. A config.json without the entry gets one on the
researcher's model (`config.MODEL_FROM`). `ready` says whether it can run:
`services/watch` asks it before writing, and the cards ask the readiness
probe (`frontend/src/setup/readiness.ts`, `briefing`).

## Who uses it

`services/frontier.briefing`, behind `POST /api/frontier/briefing`;
`services/reviews.briefing_events`, behind `POST /api/reviews/briefing`;
`services/watch/briefing` after each check (`digest`, `news`, `picks`, `overview`); and
`services/watch/welcome` (`welcome.choose`).

## Verified by

`test/curious_astronaut/agents/orchestrators/briefer/test_main.py`: the
stream growing without a half-typed or unknown citation and ending in the
checked whole (a `FunctionModel` streaming its arguments a few characters
at a time), the prompt's numbered list, citations to unknown numbers struck, themes keeping
only given numbers and each paper once, empty themes dropped, the theme cap,
and no call without papers; for the Criticisms briefing, the prompt's
numbered criticisms with their ways (and "Not yet addressed"), the stream
keeping only given numbers with `cited` in order, and no call without
criticisms. `test_watch.py`: the digest's prompt naming the exploration and
marking the picks, its checked citations and theme cap, the overview's
uncited prompt and its cut, the news and picks lines' prompts, their plain
cuts and no call without news or picks, and no call without papers or briefings.
Welcome back's checks are in `test/curious_astronaut/services/watch/test_welcome.py`.
Scripted models only.
