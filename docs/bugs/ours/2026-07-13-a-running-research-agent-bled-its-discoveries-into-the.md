[← Notable bugs](../README.md) · Ours

# A running research agent bled its discoveries into the next graph

*Found & fixed on the `provider-aware-agents` branch (Patrick's browser test, 2026-07-13).*

- **Symptom.** Switching providers (or otherwise re-seeding) **while the research
  agent was mid-search** left the agent running in the background; when the new
  graph rendered, its `expand_node`/`search_papers` discoveries streamed into the
  **new** graph's view — papers that had nothing to do with it.
- **Root cause.** The assistant panel (`Teacher`) is keyed on the workspace
  `epoch`, so every graph change remounts it — but `useConversation` had **no
  abort-on-unmount**. The old instance's in-flight `streamAsk` / `streamLecture`
  fetches kept running after unmount (closures persist), and their `onDiscovery`
  callbacks kept dispatching `discoveryMerged` into the store — which now held the
  *new* graph (`loadGraph.fulfilled` had reset `discoveredNodes` to `[]`, so the
  stale finds landed on a clean slate).
- **Fix.** An unmount cleanup in `useConversation` aborts the Q&A controller and
  every lecture controller (`teacher/useConversation.ts`), so a provider switch /
  re-seed / Home / restore stops any running stream. Captures the ref *objects*
  so the cleanup reads their live `.current` at unmount.
- **Lesson / guard.** **A remount does not stop an in-flight async stream** — the
  fetch and its dispatch callbacks outlive the component unless explicitly
  aborted. Any component that streams into shared (Redux) state and remounts on a
  context change needs an abort-on-unmount, or its stale stream mutates the new
  context's state.
