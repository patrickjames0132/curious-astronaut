[← Notable bugs](../README.md) · Upstream

# Semantic Scholar ships every citation edge twice — a release is two overlapping export batches

*Found on the `corpus-dedupe` branch (2026-07-16), an hour after the first full corpus went live.*

- **Symptom.** With the corpus finally serving, DQN's Field Landmarks came back
  **citation-sorted across all history and visibly right** — DDPG, Soft Actor-Critic,
  A3C, TRPO, Rainbow — but only **32 of them**, against an adaptive budget of 63. The
  relation was half-empty with no error anywhere, and the papers it *did* show were
  the correct ones, which is precisely why it looked fine.
- **Root cause.** **S2's own data.** A release's `citations` dataset is published as
  more than one export batch, and the batches **overlap**. The `2026-07-07` release
  advertises 390 shards — 240 stamped `…_00151_3g69z_…` and 150 stamped
  `…_00016_bxc9g_…` — and our download pulled exactly what their API listed. Together
  they carry **5,112,091,751 rows for ~2.7B distinct edges**: every edge lands about
  twice (DQN: 27,230 rows, 13,729 distinct — 1.98x). So a `LIMIT 63` in
  `landmark_citers` counted **rows, not papers**, and bought ~32 real landmarks.
  Two things hid it: `build.py`'s `add_edge` dedupes endpoints, so the *graph* stayed
  correct — just half-empty; and S2's own `citationCount` for DQN says 13,824, which
  matches the *distinct* count, so the API and the bulk dataset quietly disagree by 2x.
- **Fix (workaround).** `source._citers` groups by `citingcorpusid` **before** the
  join and the limit, so a limit counts distinct citing papers;
  `bool_or(isinfluential)` merges the copies, which matters because **the batches
  disagree** — an edge is influential in one and not the other. Deduping at *ingest*
  is impossible: a duplicate pair spans two different shards, and each shard is
  written independently, so a per-shard `DISTINCT` never sees both copies. Ingest
  therefore stores upstream's rows verbatim and the query collapses them.
- **Lesson / guard.** **A bulk dataset is not a set — don't assume a vendor's export
  is deduplicated, and don't trust the row count as an entity count.** The tell was
  arithmetic, not an error: 27,230 ≈ 2 × 13,824, and 63 → 32. Any `LIMIT` over
  un-deduped edges silently spends the budget on duplicates. The synthetic fixture now
  **ships a second, overlapping batch that disagrees on `isinfluential`**, exactly as
  S2 does, so the ordinary landmark assertions fail if the dedupe is ever removed —
  the guard is in the *data*, not just a test name. Expect this every release; if a
  future one stops duplicating, the grouping is still correct and costs nothing.
