[← Notable bugs](../README.md) · Ours

# Every cache hit killed the answer

*Found 2026-09-05 by Patrick — "the try again button keeps failing". A
pre-existing bug the retry button made visible: it reproduced the failure on
demand, which is how it was finally caught.*

- **Symptom.** An answer died with `Tool 'find_papers' exceeded max retries
  count of 1` printed under the bubble, and **Try again** reproduced it
  exactly, every time.
- **Root cause.** A shape mismatch three calls deep, and deterministic rather
  than flaky. `local_search` — the scan over cached graph snapshots — returned
  the **search list's display projection** (`id, arxiv_id, title, authors,
  year, citation_count, url`) rather than the nodes it had actually matched.
  The paper scout feeds those hits into `deps.found`, and `find_papers` builds
  a `DiscoveredNode(**found)` from each. `Node` requires `abstract`, `tldr`,
  `month` and `pub_date` — nullable but **not defaulted**, deliberately, so
  provider drift fails loudly — so every cached hit raised a `ValidationError`
  inside the tool. pydantic-ai retried it once, hit `max_retries`, and raised
  `UnexpectedModelBehavior`, which kills the whole run. **Any question the
  local cache could answer was therefore unanswerable**, and retrying re-read
  the same cache and failed the same way.
- **Fix.** `local_search` returns whole nodes (plus the `has_graph` badge), and
  the wire shape moved to the wire: `display_hits` does the projection, called
  by `routes/search.py`. The scout gets real nodes; the search list stays lean
  (it still drops the abstract, which is most of the payload).
- **Lesson / guard.** *A function with two consumers that need different shapes
  will be written for whichever one came first.* The projection was right for
  the search list and silently wrong for the scout, and nothing typed the
  boundary between them. Guarded by a test that does what the scout does —
  takes a `local_search` hit and constructs a `DiscoveredNode` from it — plus
  one asserting the list projection still drops the abstract. Worth noting the
  *reporting* was the real obstacle: the failure surfaced only as a red line
  under the bubble, so the four-deep chain had to be read out of the traceback
  in `data/curious-astronaut.log`.
