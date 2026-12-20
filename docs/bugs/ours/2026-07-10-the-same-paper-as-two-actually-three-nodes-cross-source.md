[← Notable bugs](../README.md) · Ours

# The same paper as two (actually three) nodes — cross-source identity in the hybrid graph

*Found & fixed in v4.5.1 (2026-07-10).*

- **Symptom.** Seeding on DQN showed "Continuous control with deep reinforcement
  learning" as **two** node instances, each with a partial view of the paper
  (different rels, wildly different citation counts). An audit of the four
  cached graphs found 24/11/43/30 duplicate-title groups — the graph had been
  quietly double-counting papers since the v4.0.0 hybrid.
- **Root cause.** The node table was keyed by raw id, but the hybrid ships
  **two id schemes**: S2 relations (references, similar) carry bare paperIds
  while OpenAlex citers carry `DOI:`/`ARXIV:`/`W…` ids. The "duplicate" was
  actually **three** sightings — an OpenAlex `ARXIV:` citer, an OpenAlex `DOI:`
  citer from a *duplicate OpenAlex work* (verified live: two QMIX works share
  one DOI), and an S2-paperId similar hit — each minting its own node.
- **Fix.** `build.py::add_neighbor` resolves identity through the **arXiv id**,
  the one id both sources agree on: first sighting wins the node slot, later
  sightings append their rels and upgrade fields they know better
  (`_upgrade_node`: max `citation_count` — S2's counts are far more complete —
  fill-if-None for summary/date fields). `add_neighbor` returns the canonical
  id and the edge loops use it; `add_edge` skips self-loops and duplicate
  `(source, target, type)` triples with ranks staying compact; `counts` are
  post-dedupe. The seed registers its own arXiv id, so a citer that IS the seed
  under another id merges instead of self-looping. Two pinned tests.
- **Lesson / guard.** A graph fed by two sources needs an explicit **identity
  key**, not "whatever id arrived". The known residual is deliberate: a
  journal-DOI record vs. its preprint twin where neither side carries the arXiv
  id can't merge — title matching was rejected as riskier than the rare leftover
  duplicate (same-title distinct papers exist, e.g. Living Reviews editions).
