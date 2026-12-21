[← Notable bugs](../README.md) · Ours

# Topic-search nodes never rendered — the view filter silently ate edge-less nodes

*Found & fixed on the `provider-aware-agents` branch (Patrick's browser test, 2026-07-13).*

- **Symptom.** The researcher's `search_papers` clearly ran (trace chips, "N new"),
  but the pink **`search`** nodes never appeared on the canvas — under *either*
  provider. Expand's citation/similar nodes showed fine.
- **Root cause.** GraphExplorer's `view` filter shows a neighbor only when it's
  **`reachable`** — i.e., at least one *enabled edge* touches it (that's how a
  relation chip trims the graph). But an **ungrounded topic-search hit has no edge
  at all** (it floats near the seed — "the link is topical, not verified"), so it
  was never in `reachable` → always filtered out. A latent bug since the filter
  became reachability-based (the per-relation count sliders' retirement); it only
  surfaced now, exercising search heavily.
- **Fix.** Track a `linked` set (nodes with ANY edge) alongside `reachable`
  (`graph/GraphExplorer.tsx`). A node that's genuinely edge-less is shown when its
  own relation is enabled (`search` is always-on); a node hidden merely because
  its relation is off (it has edges, just none enabled) still hides.
- **Lesson / guard.** **Reachability filtering has a blind spot for nodes with no
  edges** — they can't be "reached." Any relation that legitimately produces
  edge-less nodes (topic search here) needs an explicit path in the node filter,
  not just the edge filter.
