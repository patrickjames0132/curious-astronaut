# `agents/orchestrators/ranker`

The **ranker** says how foundational or advanced each concept of a Knowledge
Graph course is: a level from 1 (a starting point) to 5 (right beneath the
paper). The pyramid's rows and the teaching order follow it, so a course
builds intuition in baby steps (Patrick, 2026-12-29: the pyramid's original
point).

```
config.py — AGENT_ID ("ranker"), TOP_LEVEL (5), the system prompt
main.py   — Concept, the structured Draft, verify, rank
```

## The flow

1. A breakdown lands, and the frontend (`knowledge/useRanking.ts`) sends the
   course's titles and links, with the levels it had, to
   `POST /api/knowledge/rank`.
2. The route answers from its cache, or calls `rank`: one call over the whole
   course.
3. The levels are saved on the course's nodes. The pyramid
   (`knowledge/pyramid.ts`) starts each concept on its level's row, raises it
   over anything it needs, and closes up empty rows; `courseOrder` teaches
   the most foundational first where the links allow.

## Decisions

- **One call ranks the whole course.** A rating per concept as it arrives was
  turned down: calls that never see each other can't be compared. For the
  same reason a level means nothing outside its own course.
- **The levels before are a guide, not frozen.** Freezing them was the first
  design, and its first live try broke: a course grows downward, so a concept
  at level 1 leaves its own prerequisites nowhere lower to go (seven links
  tied). Now all are judged again with their old levels shown. Growing Soft
  Actor-Critic from 6 concepts to 23 and YOLOv12 from 6 to 12, twice each, no
  pair ever swapped order; most breakdowns moved none to two concepts, and
  one moved ten up a level to make room beneath them.
- **The links win, and in one place.** The prompt asks for a concept above
  what it needs, but only the frontend enforces it, since only it draws rows.
- **An agent id of its own** (Patrick, 2026-12-30), not the tutor's: it runs
  while the reader watches, so it needs a quick model whatever teaches the
  lessons. A config file from before gets its entry on load
  (`DEFAULT_AGENTS`), on Sonnet 5.6 and not the tutor's model.
- **Why Sonnet 5.6.** The trial (2026-12-30) ranked four real courses twice
  per model. `gemini-4-neon` ordered them well but thought for 13 to 153
  seconds. Sonnet took about 3, broke no links and never swapped a pair
  between runs. Haiku 5.5 was no faster and a little less steady; Gemini
  Flash-Lite, GPT-5.4 mini and nano moved about half the concepts between
  runs, and the two GPT models broke links.
- **Code checks the numbers** (`verify`): a number it wasn't given, or a level
  off the scale, is dropped, and an answer missing a concept is sent back.
- **The course works without it.** Failures propagate, the route logs them
  and answers 502, a toast says so, and the rows are the ones the links give,
  as before there was a ranker.

## Verified by

`test/curious_astronaut/agents/orchestrators/ranker/test_main.py` (scripted
models only), the route in `routes/test_knowledge.py`, and the rows, order
and requests in `frontend/test/knowledge/`.
