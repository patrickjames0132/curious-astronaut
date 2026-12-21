[← Notable bugs](../README.md) · Ours

# OpenAlex detail hydration nulled out a known arXiv id — arXiv tags vanished

*Found & fixed on the `provider-reach` branch (Patrick's browser test, 2026-07-13).*

- **Symptom.** Under the **OpenAlex** provider, a paper's detail panel showed its
  **OpenAlex tags** but not its **arXiv tags** — even for papers plainly on arXiv
  (e.g. Prioritized Experience Replay, `1511.05952`, whose arXiv id OpenAlex
  *does* expose). The arXiv-tags section just never appeared.
- **Root cause.** The arXiv category tags are fetched by the node's `arxiv_id`.
  `openalex.node()` *always* emits an `arxiv_id` key — a value **or `null`**.
  Clicking a node hydrates its detail from the **exact** OpenAlex record (by DOI);
  for a paper whose canonical OA record is the *published* version, that record
  carries **no arXiv location**, so hydration returns `arxiv_id: null`. The
  detail-panel merge `{...node, ...details}` then let that present-but-null key
  **overwrite** the `arxiv_id` the graph build had already extracted (from the
  neighbor traversal's `locations`) → `selected.arxiv_id` went null → the tags
  fetch was skipped. So we *had* the id and threw it away.
- **Fix.** The merge now coalesces: `arxiv_id: detail.arxiv_id ?? node.arxiv_id`
  (`detail/useSelection.ts`), preserving a known id when hydration doesn't supply
  one. arXiv tags now show whenever OpenAlex exposes the id at build time.
- **Lesson / guard.** **A spread-merge of a partial record is dangerous when the
  patch emits keys with `null` values** — `{...a, ...b}` lets `b`'s explicit
  `null` clobber `a`'s good value, unlike an "only fill what's missing" merge.
  When a normalizer always includes a field (even as null), coalesce the ones
  that shouldn't regress. (The genuine OA gap remains: a published-only record
  with no arXiv location has no id to show — that's data, not this bug.)
