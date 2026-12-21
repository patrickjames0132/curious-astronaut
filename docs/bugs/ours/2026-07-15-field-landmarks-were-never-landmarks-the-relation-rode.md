[← Notable bugs](../README.md) · Ours

# Field Landmarks were never landmarks — the relation rode a pager built for something else

*Found & fixed on the `s2-fallback-density-budget` branch (Patrick's browser test, 2026-07-15).*

- **Symptom.** On the s2 provider, DQN's "Field Landmarks" were 2024–2025 LLM-agent
  surveys — the top one a 394-cite paper called *Trust in AI*. Not one of the
  citers anyone would name (AlphaGo, CQL, Decision Transformer) appeared, and the
  whole 1096-node graph crammed into the last two years of a thirteen-year history.
  Easy to read as "the ~10k offset ceiling, nothing to be done".
- **Root cause.** Not the ceiling — the **stop condition**. `_fetch_citers(deep=True)`
  paged only until the rolling 12-month `latest` window was covered, then quit at
  the first page holding no in-window citer. Landmarks were never its goal: v3.1.0
  mined them from *past* the ceiling (`_mined_landmarks`), v3.4.0 added deep paging
  to fill `latest`, and v4.0.0 retired the mining once OpenAlex's sorted `cites:`
  made it redundant. That left `landmark` quietly living off the `latest` pager's
  one-page overshoot — and when v5.0.0 promoted s2 back to a first-class provider,
  nothing replaced the mining. Measured on DQN: page 1 held **exactly one**
  in-window citer, page 2 held none, so paging stopped at offset 2000 with a pool
  covering 2024–2025. The full reachable list runs back to **2019** and holds CQL,
  Decision Transformer and Dota 2 — six-sevenths of it was never fetched.
- **Fix.** Page the whole reachable list, stopping only at the list's end or the
  ceiling (`semantic_scholar/traversal.py`). `latest` is byte-identical (every
  deeper page is older than the window); the landmark pool goes 1999 → 7999. Cold
  builds cost more, scaling with the citer list (measured: QMIX 4 pages / ~8s, DQN
  9 pages / ~15s, against ~3 before). Also corrected **`_MAX_OFFSET` 9000 → 8000**:
  S2 400s `offset=9000&limit=1000` (verified on two seeds) while 8000 serves, so
  the old constant fired one doomed request per deep build — masked because the
  window break almost always tripped first.
- **Lesson / guard.** **When you retire a capability, audit what was quietly
  depending on the scaffolding it leaves behind.** Deleting the mining was right;
  what went unnoticed is that `landmark` had no source of its own afterwards and
  silently inherited a pager optimising for a different relation. The code even
  said so ("fill the latest window + reachable mid band") and read as intentional.
  Guarded by `test_citation_relations_pages_past_the_latest_window`, which pins
  that an out-of-window page no longer stops the walk.
