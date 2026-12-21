[← Notable bugs](../README.md) · Ours

# The Sarsa(λ) figure that "didn't exist" — three stacked reasons a captioned textbook figure was unminable

*Found by Patrick browser-testing the v5.28.0 fixes (2026-07-18): asked for
Figure 12.9 (Sarsa(λ)'s backup diagram) by name; the tool insisted the book
had no such extractable figure — while the PDF plainly captions it on p326.*

- **Symptom.** `show_source_figure` reported "no extractable figures" for a
  properly captioned, numbered textbook figure, and the model relayed the
  miss as "returned as uncaptioned inline diagrams" (parroting our error
  text's parenthetical).
- **Root cause.** Three independent gaps, uncovered one beneath the next:
  (1) **paper-sized mining caps** — `extract_floats` stopped at 80 pages /
  12 floats, so a 548-page textbook's manifest ended in chapter 2 and
  everything beyond was invisible; (2) with the caps lifted, the diagram was
  *still* missed because it's drawn as a **swarm of tiny vector pieces**
  (arrow/node clusters of 200–1200 pt²), every one below the 4000 pt²
  per-cluster floor that guarded against junk; (3) with small pieces
  admitted, contact-only chaining (8 pt pad) **couldn't walk the sparse
  diagram** — its pieces relate diagonally, 40–60 pt apart, so only one
  fragment near the caption seeded and the region fell under the size floor.
- **Fix.** Caps became the caller's, with book-sized `config.pdf.library_*`
  values for uploaded sources (paper values unchanged for OA mining); the
  size threshold moved from inputs to the answer (`_MIN_CLUSTER_AREA` now
  only drops dust; the grown region must clear `_MIN_REGION_AREA`); chaining
  became **axis-aware** (`_chain_near`: overlap in one axis, ≤ 60 pt gap in
  the other), which climbs the whole diagram from one seeded piece. Cached
  manifests re-mine via the `srcfloats:v3:` key bump. Verified on the real
  book: 119 floats cover-to-cover in ~6 s, Figure 12.9 mined and rendered;
  the spike corpus (attention/PPO/LDA) mines identically to before.
- **Lesson / guard.** Limits tuned for one corpus (papers) become silent
  data loss on another (books) — size caps belong to the call-site, and
  input-side quality filters discard evidence that only aggregates into
  significance (the swarm was junk piecewise, a figure collectively;
  threshold the *answer*). Guarded by `test_max_pages_cap` (caps are
  per-call), the region-floor behavior in the synthetic float tests, and
  this entry.
