[← Notable bugs](../README.md) · Ours

# Two vertical lines in the Timeline — date-poor papers handed a guaranteed quota

*Found & fixed on the `s2-fallback-density-budget` branch (Patrick's browser test, 2026-07-15).*

- **Symptom.** QMIX's Timeline drew two bare vertical bars of ~12 nodes each: one
  skewered through the seed, one at the graph's right edge (visible with the Latest
  chip off).
- **Root cause.** Two mechanisms, one theme — **papers S2 gave no `publicationDate`**,
  each handed a full `PER_YEAR_CAP` bucket by the new per-year landmark band:
  1. *At the seed.* Citers with **no year** were given their own bucket, then
     `useTimeline`'s `noDateX` parked every one of them on the seed's exact x. The
     placement was a deliberate old decision (S2 not knowing a date isn't evidence a
     paper is old) and reasonable per-node — it just never accounted for *all* of
     them landing on one pixel column.
  2. *At the right edge.* `_is_latest` required a `pub_date`, so a **2026** citer
     without one was filed as a *historic* landmark — nonsense for a months-old
     paper. With no month it pinned to the 2026 gridline, and with Latest hidden
     those 12 stood alone.
  In both cases the band's per-year cap didn't cause the bad data, it **guaranteed
  twelve of it**: the buckets were filled by PDF-extraction stubs ("This paper is
  included in the Proceedings of…") that no citation ranking would otherwise reach.
- **Fix.** `select_landmarks` drops undated citers rather than bucketing them (a
  landmark is "top-cited citer *of year Y*" — a claim a yearless paper can't make);
  `_is_latest` falls back to `year` when there's no date, so a post-cutoff year is
  frontier, not history (the cutoff's own year stays a landmark — ambiguous, and
  misfiling a landmark as frontier is the worse error); `_latest_order` gives the
  sort the same fallback so reveal order matches on-screen order; and Timeline now
  filters undated papers out of the view entirely (`GraphExplorer`'s `nodeOk`),
  `noDateX` deleted. QMIX landmarks 120 → 96 (8 years × 12, no junk).
- **Lesson / guard.** **A rule that guarantees N of something will find N of the
  worst things your data has** — quotas are only as good as the pool's floor. And
  *no date is not an unknown position; it's the absence of a claim* — a time axis
  should decline to place it rather than guess. Guarded by
  `test_undated_citers_are_dropped_not_banded`,
  `test_citation_relations_year_settles_a_dateless_citer_inside_the_window`, and
  `frontend/test/graph/hooks/useTimeline.test.tsx`.
