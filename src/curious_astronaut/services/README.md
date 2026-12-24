# `services`

Domain logic — the layer that composes the `integrations` clients and `storage`
into the app's actual features. A `services` function is what a `routes` HTTP
handler calls; the route does request parsing and error-to-status mapping, the
service does the real work.

Each feature is its own package; see each package's README:

- **`graph/`** — assemble a paper's neighborhood graph (`build`), its typed
  Pydantic `Graph` model (`model`), and the adaptive landmark-budget model
  serving (`budget`). The domain core: `/api/graph` is a thin wrapper over
  `build_graph`.
- **`search/`** — seed discovery: a live relevance search across Semantic
  Scholar plus an instant search over the local snapshot cache (`discovery`),
  and the composer's `@`-mention lookup — its merge/rank helpers in
  `discovery`, and in `naming` the resolution of an informal paper name
  ("DQN") to the paper itself. **`naming` reaches into `agents/`**, and
  through a function-local import: a top-level one would make every consumer
  of the search service construct an agent. (`reviews/` is the only other
  service that depends on the agent tier.) It is there because the mapping from a nickname to a title is
  world knowledge that no text match can supply — see its own docstring for
  the measurements.
- **`sources/`** — the bring-your-own-sources subsystem: local ingestion,
  embedding, and hybrid (semantic + lexical) retrieval of the user's own
  uploaded PDFs and web pages.
- **`reader/`** — the Reader card's joins to the rest of the app: its
  bibliography matched to the papers it names (`citations`), for the
  citation cards; the paper's sections as a placer reads them
  (`sections`), for the margin notes.
- **`reviews/`** — the Criticisms card: a paper's most-cited citers'
  citing sentences (the corpus's, else S2's live), judged and grouped by
  the `reviewer` agent into what the field objected to. **The other service
  that depends on `agents/`**, and at the top: building the card is the
  reviewer's job, and its only consumer is the route that needs it.
- **`frontier/`** — the Frontier card (v9.90.0): the papers that cited a
  paper within a date window, from the thread's provider, newest or most
  cited first. S2's whole reachable citer pool, filtered and hydrated here;
  OpenAlex's answered server-side. No model.
- **`watch/`** — Nova keeps watch (stage 1, v10.10.0): Frontier's engine run
  over the papers opened in each recent exploration, shortlisted for free
  and picked by the `sentinel` agent, kept in an inbox (`storage/watch`), on
  a background thread one check at a time; since stage 2 (v10.14.0,
  `watch/schedule.py`) also on its own, every `every_days` while `serve`
  runs. Depends on the agent tier, as
  `reviews/` and `frontier/` do.
- **`skylab/`** — Skylab's files layer (v9.17.0): the reader's notes as
  plain files in one global workspace folder, a folder per exploration and a
  subfolder per paper, every path kept inside the root, and saves that
  refuse to clobber an edit made elsewhere; and since v9.19.0 its notebooks'
  own Python (built by uv) and their kernels (one per open notebook, run by
  a provider behind `kernel_providers/` since v9.91.1: today a local process
  through `jupyter_client`).
- **`skills/`** — the reader's own skills for Nova: Markdown files in a
  folder of their own (`~/nova-skills` by default), each with an on/off
  switch in its header, rendered as one style-only instruction block for
  every agent that answers the reader. Backs the Skills modal.
- **`pdf/`** — open-access PDF mining for papers ar5iv can't serve: resolve
  a paper's OA-PDF URL (either provider), download/cache the file, and
  extract full text plus caption-anchored figures/tables/algorithms for the
  detail panel and the researcher's full reads.
