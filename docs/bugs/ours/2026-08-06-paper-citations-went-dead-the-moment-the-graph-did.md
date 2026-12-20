[← Notable bugs](../README.md) · Ours

# Paper citations went dead the moment the graph did

*Found by Patrick browser-testing the librarian retirement (2026-08-06) — the
same bug, in the same shape, as the one fixed a version earlier for library
sources.*

- **Symptom.** In graph-free chat, an answer that cited papers rendered its
  `[n]` markers as inert grey text. Not merely unclickable: there was **no way
  to learn what paper `[1]` was**, so the answer looked sourced while naming
  nothing.
- **Root cause.** The `[n]` protocol carries an unstated assumption — that the
  frontend holds the same numbered list the model was shown. True with a graph
  open (it *is* the visible nodes, so `useConversation` resolves markers
  itself). False without one: every paper arrives mid-answer as a `Discovery`,
  and the graph-free stream had no `onDiscovery` handler and never dispatched
  `refsSet`, so `message.refs` stayed undefined and every marker fell through
  `AnswerMarkdown`'s unresolved-marker branch. The assumption had simply never
  been false before — until v6.7.0 let the researcher run with no graph.
- **Fix.** The same shape as the v6.6.0 fix for library citations: when the
  frontend can't resolve a marker, the **backend streams the resolution**. A
  `PaperRefs` event (`prompts.paper_refs`) carries title + URL for the markers
  the finished prose actually used, and `AnswerMarkdown`'s `citeref` falls back
  to it — rendering the real title, linked to the paper — whenever the graph
  chip isn't available.
- **Lesson / guard.** This is the second instance of one root pattern: *a
  citation whose resolution lives only on one side of the wire dies whenever
  that side is absent.* Sources hit it in v6.6.0, papers in v6.7.0. Any new
  citation flavor should ship its resolution with it rather than assuming the
  frontend can reconstruct one. Guarded on both sides:
  `test_paper_refs_resolve_the_markers_the_prose_used` (backend) and the
  no-graph rendering cases in `AnswerMarkdown.test.tsx`, including that the
  graph chip still wins when a graph *is* open.
