[← Notable bugs](../README.md) · Upstream

# OpenAlex's coarse dates emptied the "Latest Publications" relation

*Found & fixed during the v4.0.0 OpenAlex hybrid build (2026-07-09).*

- **Symptom.** For the DQN seed, the graph showed **1** "Latest Publications"
  node — obviously wrong for a paper with hundreds of recent citers.
- **Root cause.** The latest relation used a rolling 12-month **date** window
  (`from_publication_date:<today − 12mo>`), ported from the S2 path. But OpenAlex
  dating is **coarse**: a large fraction of works carry a *year-only*
  `publication_date` that OpenAlex defaults to `<year>-01-01`. So a paper
  "published in 2025" is stamped `2025-01-01` and falls *outside* a window that
  starts mid-2025 — the filter silently excluded almost every recent-year citer.
  Confirmed live: DQN had **1** citer via `from_publication_date:2025-07-09`
  but **30** in `publication_year:2025` (6 of them dated exactly `2025-01-01`).
- **Fix.** Split landmark/latest by **publication year**, not an exact date:
  `latest` filters from `<first latest year>-01-01`, robust to the Jan-1 default
  (`integrations/openalex/traversal.py`, `citation_relations`). DQN latest: 1 → 30.
- **Lesson / guard.** Don't assume cross-source date precision. OpenAlex trades
  exact dates for coverage; any *date*-range filter against it must be
  year-granular (or tolerate `-01-01`) or it quietly drops year-only records.
  Pinned by `test_latest_uses_year_window_not_exact_date`.
