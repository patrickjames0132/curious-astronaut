[← Notable bugs](../README.md) · Upstream

# OpenAlex couldn't find "Attention Is All You Need" — a hard seed-resolve failure

*Found & fixed on the `provider-reach` branch (Patrick's browser test, 2026-07-13).*

- **Symptom.** With the **OpenAlex** provider selected, re-seeding (or loading)
  the transformer paper by its arXiv id failed outright — a red **"No paper found
  on OpenAlex for 1706.03762"** — even though the paper is obviously in OpenAlex
  (it's the top hit for a title search). Other papers resolved fine.
- **Root cause.** `openalex.resolve_seed_work` resolves a bare arXiv id
  cheapest-first through the **arXiv-minted DOI** (`doi:10.48550/arXiv.<id>`).
  For a famous *published* paper, OpenAlex's canonical record is the published
  version and is **not aliased to the arXiv-minted DOI** — that DOI simply 404s
  in OpenAlex. The resolver then tried a title search *fallback* but had **no
  title** (it's only given the id), so `_clean_search("")` bailed and the whole
  resolve returned `None` → the route's 404. The v4.x hybrid never hit this
  because S2 resolved the seed; the v5.0.0 provider split unmasked it, and it was
  a *hard failure*, not just the documented "lands on the lower-cited preprint
  stub."
- **Fix.** When the arXiv-DOI path misses, fetch the paper's **title from arXiv**
  (`arxiv.get_title`, a new lookup sharing `categories.py`'s export-API fetch) and
  title-search OpenAlex — which lands the canonical, most-cited record.
  `integrations/openalex` already depends on `integrations/arxiv` (for
  `extract_id`), so the direction is clean. Verified live: 1706.03762 now
  resolves.
- **Lesson / guard.** A "cheapest-first, fall back to title" resolver is only as
  good as its fallback's *inputs* — the title fallback existed but was reachable
  only when a title was already in hand. When you drop a masking layer (the S2
  seed resolve), re-check that every downstream fallback still has what it needs.
  (Separately: the resolved OpenAlex record still carries OA's known ML-undercount
  and the 2025-misdate — a *data* tradeoff, documented in
  `docs/citation-coverage.md`, not this bug.)
