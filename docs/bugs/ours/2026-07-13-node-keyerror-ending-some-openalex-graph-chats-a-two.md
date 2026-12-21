[← Notable bugs](../README.md) · Ours

# `'node'` KeyError ending some OpenAlex-graph chats — a two-shapes search mismatch

*Found & fixed on the `provider-aware-agents` branch (Patrick's browser test, 2026-07-13).*

- **Symptom.** On an **OpenAlex** graph, *some* researcher answers ended with a
  bare red **`'node'`** error after the prose had already streamed — but only
  sometimes (many chats were fine).
- **Root cause.** Two providers, **two search return shapes.** `s2.search_papers`
  returns the traversal shape `[{"node": …}]`; `openalex.search_papers` returns
  **bare** node dicts `[{id, …}]` (the shape the *seed-search* discovery path
  wants). The researcher's `search_papers` tool — and `agents/traversal.search`'s
  contract — expect `[{"node": …}]` and do `hit["node"]`, so under OpenAlex that
  raised `KeyError('node')`. The orchestrator caught it and surfaced
  `str(exc)` = `"'node'"`. It was **rare because it only fired when the model
  chose the `search_papers` tool** (read/expand-only answers never hit it). Same
  bug hid the pink **`search` relation** — the tool crashed before adding any of
  its search-tagged nodes, so an OpenAlex graph only ever showed expand's
  citation/similar finds.
- **Fix.** Wrap OpenAlex's bare nodes into `[{"node": …}]` at the agent boundary
  (`agents/traversal.search`), honoring the function's documented shape for both
  providers. (A test fake had *masked* this by returning the wrapped shape; it now
  mirrors the real bare-node return.)
- **Lesson / guard.** **When two backends fill one interface, pin the shared
  return *shape* in a test, and make fakes mirror the real contract — not a
  convenient stand-in.** The fake that returned `{"node": …}` for a function that
  really returns bare dicts is why the seam passed CI but failed live.
