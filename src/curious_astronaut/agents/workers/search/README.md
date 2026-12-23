# `agents/workers/search`

One source each, one bounded question each. A worker is handed a *need* in
plain words, goes to its source, and comes back with findings — it never
addresses the student, never writes the answer, and never decides what the
turn is about.

```
workers/search/
  papers/     — the academic-paper source (Semantic Scholar / OpenAlex),
                searched with reformulation, recency bounding, exact-title
                recall and a semantic hop
  web/        — the open web, via a provider-side web-search capability;
                its news run (`news.py`, v10.3.0) is the Frontier card's
                In the news: dated pages inside a window, on its own budget
```

Grouped under `search/` because "go look something up somewhere" is one job
with several backends: the next one (an arXiv listing, a code index, the
reader's own notes) belongs here beside them, not as another top-level
worker. A worker of a different *kind* — one that transforms rather than
retrieves — would get its own group next to this one.

The other tier is `orchestrators/`. The split is **flat and deliberately two
levels deep, no more** — see "Why not deeper" below.

## What earns worker status

> **A capability earns worker status when it needs judgment or context
> isolation. Otherwise it stays a plain function.**

That rule is the whole design, and it is written here so it isn't
re-litigated every time something new is added. Applied:

| Capability | Verdict | Why |
| --- | --- | --- |
| **Web search** | worker | Both criteria, unambiguously. It must phrase the query, judge when it has enough, and compress long low-signal pages into findings — and those pages would crowd out the researcher's own context if they landed there. |
| **Paper search** | worker | Judgment: *query reformulation, recency bounding, and which of three channels to use*. A lexical, citation-weighted search answers "what's new in X" with landmarks from a decade ago; the fix is to look at what came back and ask again with a year floor — or, when the vocabulary itself is the problem, to stop re-phrasing entirely and either name the paper outright (`match_title`, v7.6.0) or hop semantically off one already found (`more_like`, v7.4.0). That is a loop with a decision in it, which is exactly what a function isn't. |
| `traversal.expand` | function | *Which* node to expand is the orchestrator's reasoning about a graph it can see. Delegating it would blind the agent that has the map. |
| `sources.search` (the library) | function | Passages already come back compact and `[Sn, p.N]`-tagged — there is nothing to compress and no query to reformulate. Promote it later **if measured**, not on principle. |
| `read_paper`, figure mining | function | Fetch and format. No decision inside. |

No shared-tools package was created for the functions: `agents/traversal.py`
already is that seam.

## Why not deeper

Depth beyond these two tiers was considered and rejected, on two independent
grounds. Anthropic's own Managed Agents **enforces single-level delegation** —
a roster containing a rostered agent fails validation — so the platform that
has run this pattern at scale draws the line in the same place. And current
Opus guidance is to delegate *less*, because every sub-agent re-establishes
context from nothing and then has to report back through a narrow channel;
each hop is a place for the original question to blur.

## The return-shape contract

> **A worker returns structured findings. Never prose, never indices.**

The orchestrator owns everything that has to be globally consistent: the
numbered paper list and index assignment, citation resolution, provenance,
the `Done`/`Error` stream contract, the turn kind, and the answer itself.

The papers worker makes this concrete — it returns **raw provider node
dicts**, and the researcher's `find_papers` tool is what turns them into
numbered `DiscoveredNode`s. That isn't ceremony. `[n]` has to mean the same
paper to the prose, to the citation resolver and to the frontend chip that
builds a graph from it, and that invariant survives exactly as long as one
agent owns the list. Two agents assigning indices is not a bug you find in
review; it is a bug you find when a reader clicks `[3]` and gets someone
else's paper.

The web worker returns sources with **real URLs**, which is the same rule in
its other form: a claim the reader can't check isn't a finding. Since v9.16.0
that is checked, not just asked for: `_real_sources` drops any URL on a
reserved host (`example.com`, `.invalid`, `.test`, …) or with a templated
path (`arxiv.org/abs/2403.XXXX`), and collapses repeats. Both placeholders
reached the researcher on 2026-12-01 as sources for a Riemann proof that
doesn't exist.

The web worker also **doesn't return papers** (since v9.60.0). The papers
worker owns them, through S2/OpenAlex, where a hit comes with a graph node, a
reader and a citation count; the same paper as a web link is a worse copy of
it, and on 2026-12-16 the WEB list of an answer was two arXiv abstracts and
an OpenReview page already in its PAPERS list. The scout's prompt steers it
to pages *about* the work (blogs, wikis, lecture notes, project pages, news),
and `_split_papers` catches what it returns anyway: a page on a paper host
(`_PAPER_HOSTS`, matched on the host and its parent domains, plus a few paths
such as `huggingface.co/papers/`) leaves `sources` and its title goes into
`WebReport.paper_leads`, which the researcher gets as names to look up with
`find_papers`. Publishers that also run journalism (nature.com, science.org)
are deliberately not on the list. The filter runs after the search rather
than as the provider's `blocked_domains`, because Google, the default
scout's vendor, has no such option; one code path covers every vendor.

## The workers don't talk to each other — the orchestrator joins them

Worth stating, because the obvious reading of "one source each" is that the
sources stay apart. They don't: a web announcement's real value to this app
is the **paper behind it**, since only a paper can be seeded into a graph. So
the web's findings have to reach the paper search.

That join is the **researcher's** job, not a worker's, and it shows up here
as two prompt obligations rather than as a channel between the two scouts:
the web scout must *name things* (the system, chip, lab, and the paper title
where a page gives one) so the name survives the hand-back, and the paper
scout must expect a need that names a **thing** rather than a topic — where
the paper is titled after the result, not the product. Neither knows the
other exists.

Keeping the wiring out of the workers is what leaves the door open for the
alternative if prompting measures badly: a *reconciliation* worker ("given
these pages and these papers, which pair up?") is a different job from
searching, so it would earn its own group beside `search/` rather than
joining it. See the researcher's README, "The join", for the measurement
that chose prompting first (v7.1.0).

## Design decisions worth knowing

- **A failed worker costs the answer its source, never the answer.** Both
  `scout` functions catch everything and come back empty with the reason as
  their summary. A scouting run that breaks must not take the turn down with
  it — the researcher can still answer, and the provenance line will honestly
  show it had less to go on.
- **The web is a grounded source, not recall.** Worth stating because a
  reader who finds v6.8.0 cutting the "general-assistant" ambition will
  reasonably wonder. What was cut there was the model answering from its own
  weights. A web page is as real, as citable and as retrievable as a paper or
  a page of the reader's own book: this *extends* the grounding boundary
  rather than abandoning it.
- **Not every vendor has a web search** (since v7.13.0). The capability is
  attached only when the agent's configured vendor offers one —
  `factory.supports_web_search` decides, and Ollama is the vendor that
  doesn't. When it isn't available the scout returns empty **without calling
  the model at all**, which is the part that matters: an agent instructed to
  search while holding no search tool does not fail cleanly, it invents
  plausible sources. Not asking it is the only honest degradation, and the
  researcher simply loses web grounding for that turn the same way a failed
  search already cost it.
- **`capabilities.WebSearch`, not `native_tools.WebSearchTool`.** The bare
  native tool is accepted and then silently dropped, leaving an agent prompted
  to search the web with no way to. mypy catches it; the runtime does not.
  (Confirmed against the agent's resolved native-tool list — see the comment
  at the call site.)
- **The capability rides the run, not the `Agent`** (since v7.14.0). It used
  to be decided once at import, alongside the model — which meant switching
  this agent's vendor in Settings left it with the boot-time answer: a scout
  pointed at Anthropic that still believed it was on Ollama and stayed silent,
  or the reverse. Both the vendor check and the model are now read per call
  (`factory.supports_web_search` / `factory.model_for`), so the two stay
  consistent with each other and with whatever config currently says.
- **Budgets are small on purpose.** The papers scout's value is two or three
  aimed attempts, not ten: every one is a live provider call the reader is
  waiting on. The web scout's `max_uses` is enforced **provider-side**, so
  unlike every other budget here the model cannot exceed it however it's
  prompted — **on Anthropic**. PydanticAI's OpenAI Responses model never sends
  `max_uses` (checked 2026-12-01), so there the model sets its own number of
  searches. The news run's `news_searches` (default 4, v10.3.0) is the same
  kind of budget, on the same terms, and its own: news digs further than an
  answer's grounding, which the reader waits on.
- **The web scout's output is `NativeOutput`** (since v9.16.0): the provider's
  structured-output mode guarantees the `WebFindings` JSON. Under the default
  tool output the model wrote the JSON itself into a `final_result` call. When
  that JSON broke, PydanticAI's repair prompt did more damage than the break:
  the model took "fix your JSON" as the task, claimed it had no web search
  tool, and returned placeholder sources. Tool output also meant
  `tool_choice="required"` with `final_result` the only function on offer,
  which invited answering before searching. Checked live on both vendors the
  scout ships with (GPT-5.4-mini, Claude Haiku 4.5): the web search and
  structured output coexist in one request. One guard remains
  (`must_have_searched`): a first answer with no pages is sent back once to
  actually search; a second empty one is believed.
- **Deduping happens against the caller's world.** `scout` takes the caller's
  `known_ids` and copies it, so the papers it reports are only what is
  genuinely new — and the caller's own set doesn't gain ids for papers it
  hasn't accepted yet.

## How it's verified

Through the researcher, which is the only consumer: `test/curious_astronaut/agents/
orchestrators/researcher/test_main.py` stubs each `scout` (the *worker* is
the dependency, not the provider call two levels below it) and asserts the
contract — the scout finds, the researcher numbers; a repeated need is a
cache hit; a zero web budget unregisters the tool. The suite forces the web
scout **off** by default in `test/curious_astronaut/conftest.py`, for the same reason the
corpus and the real embedder are forced off there: a capability configured on
the developer's machine must not silently join every test.


## Two callers, and what the difference is allowed to change (v7.6.0)

The paper scout has two consumers now: the **researcher**, which folds its
findings into an answer, and **`/api/search`** — direct search — which shows
them to the reader as a list to pick from. Same worker, run two ways, and the
boundary between what may differ and what may not is worth stating.

**What the caller supplies** (legitimately different):

- **The brief.** The scout's own prompt says to stop as soon as it has what
  was asked for — right when a researcher is waiting on the papers, wrong when
  a *reader* is. Direct search appends `_PICKER_BRIEF` asking for a spread
  instead. It rides on the call, not in the shared prompt, precisely because
  it is a fact about the consumer.
- **`known_ids`.** The researcher passes what is already on the graph, so the
  scout's summary can't claim to have found a paper the reader is looking at.
  Direct search passes **nothing**: you are choosing a seed, and hiding a
  paper because it happens to be on the canvas is exactly backwards.
- **`limit`, and the filters.** A caller showing papers to a reader wants more
  per lookup than one feeding another agent. The filters are the reader's
  either way — the chat bar carries one set for both of its modes.
- **`on_lookup`.** Direct search streams; the researcher already has its own
  event bridge. A caller that doesn't pass it simply gets no progress.

**What may not differ:** the return shape, the numbering rule (the scout's
numbers are its own and never leave it), the dedupe, and the fact that a
failure comes back as a summary rather than an exception. Those are the
worker's contract, and a second caller is exactly the pressure that would
erode them if they lived in the caller instead.
