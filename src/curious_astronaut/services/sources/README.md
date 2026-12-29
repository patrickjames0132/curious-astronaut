# `services.sources`

Bring-your-own sources: the user's persistent, semantically-searchable library
of their own material — uploaded PDFs/books and fetched web pages. Upload a
textbook and the teaching assistant can search it through tool use, the same way
it searches Semantic Scholar, effectively becoming an expert in that subject.

> **Naming & placement.** It's `services.sources` — a domain service (it's what
> the `/api/sources` routes and the teacher call), living beside `graph` and
> `search`. The name matches the config group (`config.sources`), the routes,
> and the "Sources" drawer. It was a top-level `library/` in the original app;
> renamed so one word means one thing, and nested under `services` where it
> belongs.

## The pipeline

```
upload/URL ─▶ extract ─▶ chunk ─▶ embed (local) ─▶ store ─┐
                                                          ▼
                       query ─▶ hybrid retrieval (semantic + lexical) ─▶ passages
```

Each source is extracted to text blocks, cut into passages by a **chunking
strategy** (below — page-aware for PDFs so a hit can cite an exact page), **embedded locally** (no API, no key — the
text never leaves the machine, which matters for copyrighted books), and stored
in a dedicated SQLite database with a vector index. Search is **hybrid** — see
below. The one part of the Library that can call a model is **finding
figures** with the vision finder (v9.64.0, below), which shows the AI model
the pages it scans — the same model Nova reads passages with.

## Ingestion progress

`add_source` (and the `ingest_pdf`/`ingest_url` wrappers) accept an optional
`on_progress(done, total)` callback, ticked once when chunking finishes and
then per embedding batch (`_EMBED_BATCH = 64` chunks — the encoder batches
internally anyway; this only sets how often a progress UI updates).
Embedding is where ingestion's time goes, so it's what a progress bar
should measure. The sources route bridges the callback into SSE frames.

**Cancelling (v9.66.0).** They also take a `should_stop()` check, asked
before every embedding batch and once more just before the write. The
route gets it from `track_ingest(id)` — the client's own id for the
upload, registered while the request is handled so an early cancel can't
miss it — and `cancel_ingest(id)` flips it. True raises `IngestCancelled`
("Cancelled — nothing was added."). Because every vector is made before
the single write transaction, a cancelled ingest leaves no source, passage,
vector or kept PDF, and no whole-book figure scan starts. Reading the PDF
itself isn't interrupted; the check runs once it's read. A cancel arriving
after the last check is too late, and the ingest completes — its stream's
`done` is what tells the client. One flag per ingest, unlike the one
library-wide re-embed flag, since several files arrive at once.

## How it's structured

```
errors.py      — SourceError                                   (leaf)
embeddings.py  — the local sentence-transformers model (lazy, degrades)
store.py       — SQLite schema, connection, sqlite-vec + FTS5 setup, record CRUD,
                 and where each uploaded PDF's original file lives (pdf_path)
extract.py     — PDF/URL → clean text blocks (+ the PDF outline's headings)
chunking.py    — blocks → passages, by strategy (Block, ChunkSpec, chunk_blocks)
ingest.py      — chunk → embed → store  (add_source, ingest_pdf, ingest_url,
                 rechunk_source)
retrieval.py   — the hybrid search  (search, + the two rankers and RRF)
figures.py     — a stored PDF's figures, by the layout miner or the vision
                 finder, addressed by page + PNG renders
catalog.py     — which embedding models Settings offers: a curated few, and a
                 Hugging Face search (v9.39.0)
```

Dependencies flow one way (no cycles): `store`→`embeddings`;
`chunking`→`embeddings`+`errors`; `extract`→`chunking`+`errors` +
`arxiv.html_to_text`; `ingest`→`store`+`extract`+`chunking`+`embeddings`;
`retrieval`→`store`+`embeddings`; `figures`→`store`+`services/pdf`
(and, lazily, the `figure_scout` agent);
`catalog` stands alone (used by `routes/settings`, not re-exported). `__init__`
re-exports the public API
(`ingest_pdf/ingest_url/add_source/search/list_sources/get_source/delete_source/
get_source_figures/render_source_figure/page_figures/figures_near/figures_on (v10.38.0, a section's pages, scanning those not yet scanned)/known_figures (v10.15.0, every figure found so far, scanning nothing: the PDF view's ✦)/
render_page_figure/figure_url/figure_link/available/SourceError`, …), so callers use
`sources.search(...)` without reaching into submodules.

## Stored PDFs & figures (v5.28.0)

`ingest_pdf` keeps the original file at `data_dir/pdf/library/<id>.pdf`
(`source_pdfs/` until v9.30.0; `storage/pdfs.py` says how it differs from
the other PDF folders)
(best-effort copy after a successful ingest; `delete_source` removes it), so
the caption-anchored extractor built for open-access papers
(`services/pdf/floats.py`) can mine the user's own uploads too: `figures.py`
caches a **figure manifest** per source (kind, page, caption, region — no
pixels; see `docs/pdf-mining.md` for why) and renders entries on demand for
`/api/sources/<id>/figure/<n>`. That's what the `show_source_figure` tools —
the researcher's, one core in
`agents/library_figures.py` — serve into answers, **pinned** as cited since
v9.56.0 (`storage/figures.py`), so an answer's figure outlives the source's
removal; the tutor's lessons pin theirs the same way. URL sources and uploads
from before v5.28.0 have no stored file and report "no figures", never an
error.

## Finding figures: layout or vision (v9.64.0)

Two **finders**, chosen on Settings → Library → Figures
(`config.sources.figures`):

- **Layout rules** — the caption-anchored miner above. Free and local, but it
  only finds what it can anchor (a caption block `CAPTION_RE` recognises), and
  it grows each box from the drawings next to the caption, which in a book
  like Sutton & Barto's swallows grey example panels and paragraphs of body
  text. Uncaptioned inline diagrams, tables set as text and algorithm boxes
  are invisible to it.
- **Vision model** (the default when a model can run) — each page is rendered
  and shown to the `figure_scout` agent (`agents/orchestrators/figure_scout`),
  which boxes every figure, diagram, chart, table, algorithm and code listing,
  captioned or not. `services/pdf/ink.py` turns its pixel boxes into PDF
  points, drops boxes nested in bigger ones (an inset plot), and **shrinks
  each box to the ink inside it** — text, drawings and images mostly within
  it, so axis labels stay and the panel around an example doesn't pull the box
  out. The miner plays no part.

**When pages are scanned** (`scan`): `lazy` (the default) scans a page the
first time a figure on it is asked for, together with `neighbor_pages` on
each side, in parallel — figures are often set a page after the text about
them, and a figureless page's miss message lists the neighbours' figures.
`upload` scans the whole book in a background thread after a PDF is added
(`start_book_scan` → `scan_book`, eight pages at a time; the Library row shows
`figure_scans` progress, and a scan stops if the book is removed). Either way
each scanned page is kept in the library database (`page_figures`, deleted
with its source) **for good** — a page is never rescanned, so its numbering
can't change under a link already handed out; the first scan of a page wins a
race (`INSERT OR IGNORE`).

**Addressing.** A figure is *page and position on the page*:
`/api/sources/<id>/page/<p>/figure/<k>` (`figure_url`), from either finder.
That's what `show_source_figure` and the tutor's library images use. The old
whole-book index, `/api/sources/<id>/figure/<n>`, still serves layout figures
for links made before v9.64.0 (cited figures are pinned anyway).
A figure's **credit link** (`figure_link`, v9.67.0) is the source's PDF at
its page with its box after it — `/api/sources/<id>/pdf#page=<p>&box=x0,y0,x1,y1`
in PDF points — so the frontend opens the library's viewer with the figure
lit; a browser's PDF viewer reads the page and ignores the box.

**Falling back.** Vision runs only when `vision_ready()`: the setting says
vision *and* the figure scout's vendor is configured (`factory.agent_ready`).
Otherwise — and for any page whose scan failed (a model that can't read
images, a network error), which is left unscanned so a later request retries —
the layout miner answers for that page.

**Measured, 2026-12-15.** On 15 pages of two library books, Haiku 5.5, Sonnet
5.5 and Opus 5.5 found the same elements (every uncaptioned diagram and
algorithm box the miner missed, none of its false "figures" from body text)
at about $0.001, $0.013 and $0.026 a page, 1–5 s each; Haiku is the default.
Snapping a model's box to `cluster_drawings` was tried and rejected — it
dropped text labels and latched onto background panels. Pages are rendered at
Claude's standard-tier size (1568 px, 1568 visual tokens), so no Claude model
resizes them and pixel coordinates map straight back.

## A PDF attached to a paper (v9.27.0, legacy since v9.30.0)

Under v9.27.0, a PDF uploaded in a paper's Reader came into the library
**attached to the paper**: the `sources` row's `paper_ref` / `paper_title`
(added to an older library by `_add_columns`, since `CREATE TABLE IF NOT
EXISTS` leaves an existing table alone). The record carries them as
`paper: {ref, title}`, else `paper: None`.

Since v9.30.0 an attachment isn't a library source at all
(`services/pdf/attached.py`): nothing is embedded unless the user adds it
to the library, and an upload here is never linked to a paper. The columns
stay for the sources attached before:

- `services/pdf`'s `paper_pdf_url` still falls back to `attached_source(ref)`
  (the newest match), handing the file out as `source:<id>`.
- `detach_paper(ref)` unlinks one, keeping the source: when a new
  attachment takes the paper, or the Reader's Remove is used on it.
- Removing the source in the Library removes it, and the Reader falls back
  to the paper's own PDF.

## Chunking strategies (v9.34.0)

How a source is cut into passages decides what a search can return: a passage
is the unit that gets one embedding, one BM25 score and one citation. Before
v9.34.0 there was one way — fixed character windows per page, which happily
glued the end of an exercise to the start of the next section and split a
pseudocode box across two passages. Now `chunking.py` offers four, chosen
per source:

| strategy | never split (if it fits) | passages may cross |
|---|---|---|
| `fixed` | a word | nothing — one page per passage |
| `sentence` | a sentence | nothing — one page per passage |
| `paragraph` | a block (PyMuPDF's paragraph-ish text block) | nothing — one page per passage |
| `section` | a block | pages, but **never an outline heading** |

**One algorithm at four grains.** Each strategy breaks the text into *pieces*
at its grain, then packs pieces greedily into passages up to `size`. A piece
too big for a passage alone is broken one grain finer (block → sentences →
words → a hard character cut), so nothing overflows and nothing is lost. When
a passage closes, the next opens with the closed one's trailing **whole**
pieces that fit inside `overlap` — so a paragraph strategy carries no overlap
between whole paragraphs, only inside one it had to split.

**Units: characters or tokens.** `size`/`overlap` count characters (cheap,
model-agnostic) or the embedder's own word-pieces (`embeddings.count_tokens`).
Tokens exist because characters only approximate the model's input limit:
measured on the two RL textbooks in the dev library, 900-character passages
overflowed MiniLM's 254-token budget **11–13% of the time** — their tails
embedded into nothing — against 0% in tokens. A token size above
`embeddings.max_tokens()` is lowered to it — the last line of defence, for a
hand-edited config: the UI already caps it there (`GET /api/sources` reports
the budget as `max_tokens`), and lowers the size when the unit switches to
tokens. A size is always a whole number above 0 (`PositiveInt`); an overlap
of 0 is allowed and means none.

**Sections come from the PDF's outline** (`extract._heading_blocks`), not
from guessing at font sizes. The outline gives a title, a page and usually a
point — but two traps showed up on real books: a running header repeats the
section title at the top of every page (so a title-only match lands on it),
and the point's coordinates are top-down in some PDFs and bottom-up in
others (named destinations). So the heading is the block whose letters and
digits best match the title (fuzzy, so a broken ligature — "O↵-policy" for
"Off-policy" — costs similarity, not the match), near-ties broken by
nearness to the point read either way up; an entry with no match on its
listed page is looked for on the next, since some outlines point a page
early. That found 186/191 headings in one dev textbook and 194/194 in the
other. A PDF with no outline, and every web page, falls back to `paragraph`.

**The applied spec is stored, not the requested one.** `sources.chunking`
holds the JSON spec a source was actually cut with — so a `section` request
on an outline-less PDF reads back as `paragraph`, and a clamped token size as
the clamp. Sources from before v9.34.0 hold NULL (their sizes were never
recorded); the column is added in place on an existing library
(`store._add_columns`).

**Re-chunking replaces, in place** (`ingest.rechunk_source`). The text is
re-extracted — from the stored PDF, or by fetching the URL again — chunked and
embedded *before* anything is touched; then one transaction deletes the old
passages and vectors and writes the new. The source keeps its id, title and
date, so scopes, citations and its figure manifest still point at it. A PDF
uploaded before v5.28.0 has no stored file and can't be re-chunked (the
message says to upload it again). Keeping several chunkings side by side, to
flip between them instantly, was considered and declined: more storage and a
schema change, for a comparison the user can make by re-chunking again.

The library **default** lives in `config.sources.chunking` and applies to new
uploads; the config key `size` was `chars` before units existed, and an old
file's `chars` is still read as `size`.

## The two search modalities, and why we use both

The library holds each chunk two ways, indexed for two very different kinds of
matching:

- **Semantic (vector) search** — every chunk is turned into an embedding (a
  vector of numbers capturing its *meaning*), stored in a **sqlite-vec** virtual
  table. A query is embedded the same way, and we find the chunks whose vectors
  are nearest (cosine similarity, via K-nearest-neighbours). This matches on
  *meaning*: "how do I stop overfitting" can find a passage about "regularization
  and dropout" even with no shared words.
- **Lexical (keyword) search** — the counterpart, matching on the *actual words*.
  This is what **FTS5** does (below). It shines exactly where the embedder is
  weak: exact terms, proper nouns, symbols, and rare jargon (`β2`, `BM25`,
  `AdamW`) that a semantic model blurs together with their neighbours.

Neither is strictly better, so we run both and fuse the results (RRF, below).

### Semantic search — the vector (meaning) half

**What it is.** Semantic search matches on *meaning* rather than words. The idea:
a neural **embedding model** turns a piece of text into a vector — a fixed-length
list of numbers (ours is 384-long) — positioned so that texts with similar
meaning land near each other in that 384-dimensional space, even if they share no
words. "How do I stop overfitting" and "regularization and dropout reduce
generalization error" end up close together. So "find relevant passages" becomes
"find the chunk vectors nearest the query vector."

**How "nearest" is measured — cosine similarity.** Closeness here is the *angle*
between two vectors, not the distance between their tips: two vectors pointing the
same direction are maximally similar (cosine = 1) regardless of length. We
sidestep the cosine arithmetic with a trick: every vector is **L2-normalized**
(scaled to length 1) at embed time, and for unit vectors the plain dot product
*equals* the cosine. So the index only has to do fast dot products. (`embeddings`
normalizes; the table below is told the metric is cosine to match.)

**How it works here.**

- **The model runs locally** (`embeddings.py`, sentence-transformers /
  MiniLM) — no API, no key, the text never leaves the machine. It's loaded lazily
  and degrades gracefully (`store.HAS_VEC` / `embeddings.available()`); if it
  can't load, semantic search is simply skipped. The cached model is keyed on
  the config that loaded it (model id + device, since v7.29.0): the settings
  modal applies a saved config live, so a changed model reloads on next use
  instead of pinning the process to first-use config, and `semantic_enabled`
  off is a config state rather than a remembered failure — switch it back on
  and the next search loads the model. (A changed model still means
  re-embedding: stored vectors came from the old one. See "One model per
  library" below.)
- **Vectors live in sqlite-vec.** `chunks_vec` is a `vec0` virtual table (from the
  **sqlite-vec** extension) declared `float[384] distance_metric=cosine` for
  MiniLM, holding one embedding per chunk. sqlite-vec is a *loadable*
  extension — reloaded on every connection (see `store.connect`), and skipped
  if unavailable.
- **The query gets the same treatment**, then a **KNN** (k-nearest-neighbours)
  lookup pulls the `k` closest chunk vectors: `WHERE embedding MATCH ? AND k = ?`,
  ordered by distance. Those chunk ids join back to `chunks`/`sources` for the
  text. (`retrieval._vector_search`.)
- **Asymmetric models** (not our default) want a query prefixed with an
  instruction while stored passages stay bare — `embed_query` prepends
  `config.sources.embedding.query_prefix` (empty for MiniLM) to cover that.

The weakness this has — exact terms, proper nouns, and rare symbols that the
model blurs into their neighbours — is exactly FTS5's strength, which is why we
run both.

### One model per library (v9.37.0)

A vector is only comparable with another from **the same model**, and a
`vec0` table only takes vectors of the width it was made with. So the library
records which model filled it — `library_meta`'s `embedding_model` and
`embedding_dim` — and treats a mismatch with the configured model as one state
with one way out:

- **The width comes from the model.** `chunks_vec` isn't made by
  `store.connect`: the first ingest makes it (`store.prepare_vectors`), as wide
  as the vectors in hand, and records the model. Until v9.37.0 the width was a
  setting, `embedding.dim`, and the table was made at connect time — before the
  model had loaded (lazily: it's the 1 GB torch import), which is the only
  reason the setting existed. It could never do its job: an existing table kept
  its width (`CREATE … IF NOT EXISTS`), and a new model needs new vectors
  anyway. An old config's `dim` is dropped on load.
- **A library from before the record** is taken as the configured model's,
  at the table's width (`store._record_old_vectors`) — the only model there's
  any record of. One already filled by another model was broken before this,
  and re-embedding fixes it.
- **Stale** (`store.is_stale`): there are passages, and the model that
  embedded them isn't the configured one (or the loaded model's vectors aren't
  the recorded width). Then semantic search skips the vectors — search goes by
  keywords alone, rather than matching noise or failing on a width mismatch —
  and ingestion refuses (`store.require_current`, checked before any
  extraction or embedding, and again inside the write by `prepare_vectors`),
  since two models' vectors in one table make search meaningless. An empty
  library is never stale: the next ingest remakes the table for its model.
- **Re-embedding** (`ingest.reembed_library`, `POST /api/sources/reembed`)
  gives every stored passage a vector from the configured model, then remakes
  the table at the new width and fills it in one transaction, so a failure
  part-way changes nothing. It re-embeds the **stored passages** rather than
  re-chunking each source: that works for every source (a PDF uploaded before
  v5.28.0 has no file to re-extract) and costs embedding alone. A passage sized
  in tokens was sized by the old tokenizer, so it may run a little over or
  under the new model's budget; re-chunking that source fixes it. It can be
  **cancelled** (`cancel_reembed`, v9.39.0): a flag checked between batches
  and once more before the write raises `ReembedCancelled`, and since nothing
  is written until every vector is made, the library stays as it was. One
  flag serves, since the Library runs one re-embed at a time; it's cleared as
  each starts.

Settings → Library shows the stale state with a **Re-embed N passages** button
(`library/ReembedNote`, v10.0.0; the Library modal's, before), and the rail's
Library points there
(`embedding` in `GET /api/sources`, `store.embedding_status`).

### Choosing the model (v9.39.0)

Settings › Library › Embedding › Model is a picker, not a text field
(`catalog.py`, `GET /api/settings/embedding-models`). **Suggested** is a
curated few, each known to load with plain `SentenceTransformer(id)` and to
need nothing but a *query* prefix, the one asymmetry knob here — so the e5
family, which also wants its passages prefixed, is left out, and picking a
listed model sets its prefix (bge's instruction, or none). **Search** is
Hugging Face's model API: `filter=sentence-transformers` (its `library=`
parameter filters nothing, checked live — a time-series and a speech model
came back), then only embedders (pipeline `sentence-similarity` or
`feature-extraction`, not the library's rerankers), and none tagged
`custom_code` (needs `trust_remote_code`, which isn't passed) or `gguf`
(llama.cpp's format) — neither would load. Offline the search is empty and a
typed id still works. A model that doesn't load still only turns semantic
search off, as before. Each model says whether it's **downloaded** (its folder
in the local Hugging Face cache, found the way `huggingface_hub` finds it, so
no optional package is needed to list) and a hub result its **size**, from the
per-number-type parameter counts the API reports (`expand[]=safetensors`):
MiniLM's 22.7M 32-bit floats are its 90.9 MB. A model published only as
`pytorch_model.bin` reports none (bge-m3), and shows its downloads alone.

### FTS5 — the lexical (keyword) search

**What it is.** FTS5 is SQLite's built-in **F**ull-**T**ext **S**earch engine
(version 5). It's the "search the actual words" half of retrieval — a classic
inverted-index keyword search, ranked by **BM25** (the standard relevance
formula behind most keyword search engines: a term matters more when it's rare
across the corpus but frequent in a given passage, with a dampener for very long
passages). FTS5 is a *compile-time* option in SQLite, so it may or may not be
present in a given build — we probe once (`store.HAS_FTS`) and skip lexical
search entirely if it's missing.

**How it works here.**

- **The index tracks a real table.** `chunks_fts` is an FTS5 *external-content*
  table: it doesn't store its own copy of the text, it indexes the `text` column
  of the ordinary `chunks` table. Two triggers (`AFTER INSERT` / `AFTER DELETE`
  on `chunks`) keep the index in sync automatically, so ingestion and deletion
  need no extra wiring — insert a chunk and it becomes searchable; delete a
  source and its words vanish from the index. (`store.py`'s `_FTS_SCHEMA`.)
- **The tokenizer is `porter unicode61`.** `unicode61` splits Unicode text into
  word tokens (so `β2` survives); the `porter` stemmer folds words to their root,
  so a search for "optimizing" also matches "optimizer" / "optimized".
- **Queries are sanitized first** (`retrieval._fts_match_query`). FTS5 has its
  own little query *grammar* — bare punctuation and the words `AND`/`OR`/`NEAR`
  are operators, so feeding it a raw natural-language question
  (`"What's the Adam optimizer's β2?"`) can throw a syntax error. We extract just
  the word tokens and OR them together as quoted string literals
  (`"What" OR "s" OR "the" OR "Adam" …`) — a safe, forgiving "any of these terms"
  match that never trips the grammar. Ranked by `bm25()`, best first.

### RRF — fusing the two rankings

**The problem.** We now have two ranked lists of chunks — one from vector search
(scored by cosine distance) and one from FTS5 (scored by BM25). Their scores live
on **completely different scales** that aren't comparable, so you can't just add
them. Normalizing the two scales into a common range is fiddly and fragile.

**Reciprocal Rank Fusion (RRF)** sidesteps that entirely by throwing the scores
away and using only each chunk's **rank** (its 1-based position) in each list.
Each list contributes to a chunk's fused score:

```
score(chunk) = Σ over lists of   1 / (rrf_k + rank_in_that_list)
```

- A chunk near the **top** of a list (small rank) contributes a lot; one near the
  bottom contributes little. A chunk absent from a list contributes nothing from
  it.
- A chunk that both rankers rank highly gets contributions from *both* and rises
  to the top — so **agreement between semantic and lexical is rewarded**, which
  is exactly the signal we want.
- **`rrf_k`** (we use **60**, the value from the original RRF paper) is a damping
  constant. Larger `rrf_k` flattens the difference between ranks (rank 1 vs rank 2
  matters less); smaller sharpens it. 60 is a well-tested default.

Only ranks matter, so no score normalization is ever needed — that's the whole
appeal. (`retrieval._rrf_fuse`.)

## Graceful degradation

Nothing here is a hard dependency; the subsystem narrows instead of crashing:

| available | behaviour |
|---|---|
| embedder + sqlite-vec + FTS5 | full hybrid search |
| FTS5 missing (or `hybrid` off) | pure semantic (vector) search |
| embedder/sqlite-vec missing | lexical-only search |
| library embedded by another model (stale) | lexical-only search, until re-embedded |
| neither | `search()` returns `[]` |

Ingestion requires the embedder + sqlite-vec (there's nothing to store a vector
in otherwise), and raises `SourceError` with a clear message when they're
missing. `available()` reports the full-capability state up front, and
`unavailable_reason()` (v9.48.0) says which piece is missing, cheapest check
first so a lean install never tries to load the model: `extra` (the `sources`
extra isn't installed), `disabled` (`config.sources.semantic_enabled` is off),
`model` (the embedder failed to load) or `vec` (sqlite-vec didn't). `GET
/api/sources` passes it on as `unavailable`, and the Library says what to do
about each.

## Design decisions worth knowing

- **Local embeddings, on purpose.** Chunks are embedded with a local
  sentence-transformers model, never an API — the text (which may be a
  copyrighted book) never leaves the machine.
- **The embedder uses the GPU when there is one**, via
  `config.sources.embedding.device` (default `auto`). `auto` resolves to
  `None` and lets sentence-transformers do the detection — it already handles
  cuda/mps/xpu and keeps working as torch grows backends, so a hand-rolled
  `torch.cuda.is_available()` ladder here would be strictly worse. An
  explicitly configured device that fails to load degrades to CPU (slow beats
  unavailable). Ingest is what benefits — thousands of chunks in batches
  (~19× on an RTX 3070 Ti); a lone query embedding is overhead-dominated
  either way. Note the *wheel* is what unlocks this: Windows PyPI torch is
  CPU-only, so `pyproject.toml` points torch at PyTorch's `cu130` index for
  `sys_platform == 'win32'` only. See [docs/configuration.md](../../../../docs/configuration.md).
- **Its own connection helper**, not the shared `storage.connect`. This DB needs
  per-connection extension loading (sqlite-vec), capability probing, and
  conditional virtual-table creation that the generic helper doesn't do.
- **Chunking is a per-source choice** — see "Chunking strategies" above.
- **`html_to_text` is borrowed from the `arxiv` package.** `extract.fetch_url` is
  its one non-arXiv consumer; not worth extracting into a standalone module for a
  single caller, so it's imported as-is.
- **Over-fetch when scoped.** A scoped search over-fetches each ranker 8× so the
  `source_id` filter can still yield `k` hits from the chosen subset (and gives
  RRF a deeper pool).

## Who uses it, and how/why (traced, not yet ported)

- **`teacher/tools.py`** — the `search_sources` agent tool calls `search()`; an
  uploaded textbook becomes a searchable knowledge source the assistant can cite.
- **`teacher/sources_chat.py`** — the graph-free "chat with your sources" mode
  retrieves passages via `search()` and answers grounded in them.
- **`routes/sources.py`** — the `/api/sources` CRUD endpoints (`ingest_pdf` /
  `ingest_url` / `list_sources` / `delete_source`), and `/rechunk`
  (`rechunk_source`).
- **`cli.py`** — `ingest` / `sources` / `search-sources` commands.

## Testing

`test_embeddings.py` — device resolution (`auto` → sentence-transformers'
own pick; explicit strings passed through) and the degradation ladder, with a
fake `sentence_transformers` injected into `sys.modules` so no torch loads.
`test_figures.py` — the layout manifest, page-addressed figures, and the vision
finder with a scripted model: lazy scans with neighbours, kept pages, a box
shrunk to its ink, a failed scan falling back to layout, whole-book scans and
their background runner. `test_extract.py` — `extract_pdf` against **real in-memory PDFs** built with
pymupdf (the scanned/image-only rejection, and outline headings found past a
running header and a one-page-early outline entry). `test_chunking.py` — the
contracts every strategy shares (no overflow, no lost or cut words, whole-piece
overlap), what each keeps whole, page vs section spans, the outline-less
fallback, and the token unit's clamp on the stub tokenizer. `test_ingest.py` — the full ingest→search
pipeline, multi-source scope semantics, the stored spec and in-place
re-chunking (PDF and URL, plus the no-stored-file refusal), and one model per
library (the table made from the first ingest's model, a model change going
stale — keyword search, uploads and re-chunks refused — re-embedding at a new
width, an emptied library taking the new model, a pre-record library adopted),
and cancelled ingests (stopped between batches or just before the write,
leaving no source, passage or file; one cancelled while others go on),
on the `stub_embeddings` hash embedder
(no torch) with real sqlite-vec. `test_retrieval.py` — the FTS5 query sanitizer
and RRF fusion as pure functions, plus the lexical path and FTS-purge-on-delete
driven through the real `search()` with the vector side stubbed off. All offline;
the FTS tests skip cleanly if FTS5 isn't compiled into the SQLite build.
