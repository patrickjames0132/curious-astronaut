# `agents/orchestrators/tutor`

The agent behind the **knowledge network** (Phase 5b, v8.14.0), a short course
on what a reader needs to know before a paper makes sense. The paper is the
centre of a graph of ideas: the tutor breaks the paper, or any concept in the
course, into the concepts it needs, and teaches each one.

```
tutor/
  config.py — AGENT_ID, FIT_HEADING, the prompts (EXPAND_PROMPT,
              PHRASE_PROMPT, LESSON_PROMPT, FIT_PROMPT, a synthesis's
              SYNTHESIS_NAME_PROMPT and SYNTHESIS_PROMPT, and
              IMAGES_PROMPT, added when a lesson has its image tools), skills
  main.py   — the Agents, their output models, expand(), name_phrase(), lesson(),
              fit_section(), a synthesis's name_synthesis() and
              synthesis_lesson(), and place() for the Reader's notes
  images.py — a lesson's image tools (v8.24.0): find_images() and
              show_image() over LessonDeps, the library/paper/web candidate
              gatherers, shrink(), and image_bytes()/web_image_url(), which
              serve what was found
  videos.py — a lesson's YouTube videos (v10.40.0): find_videos(), over
              VIDEOS_PROMPT and one search tool
```

## Two jobs, one agent id

- **`expand(item, path, references, existing, outline, section_text, section_pages, known)`** makes one structured call
  and returns `Child`ren: a concept `name` and the `why` the item needs it.
  The result comes back whole, not streamed: an expansion is a short list,
  and the frontend shows a turning ring on the node until it arrives.
- **`lesson(item, why, path, abstract, needed_by, pictures, passages, full_text)`**
  streams `Token` events, and no citation markers: lessons don't cite
  (v8.17.0). Since v9.76.0 it closes with a `LessonSources` event when it
  built on the reader's library (see "Built on your library"). It uses the same
  structured-output streaming as the researcher (a `Lesson.text` field read
  out of the output's partial JSON, `streams.OutputReader`), so no preamble can leak into the
  page.
- **Every lesson ends with a marked closing section** (v8.23.0, Patrick).
  The prompt asks for `FIT_HEADING` (`### How it fits in`) verbatim, then
  how the subject serves each item under **NEEDED BY** (`needed_by`, every
  item that needs it, each with its reason), and none on the paper's own
  lesson. The prompt always ended on how the item above it on the path uses
  it, which Patrick noticed read as the lesson's link back to its parent; marking it lets
  the panel show it in its own card without guessing at a last paragraph,
  and handing over every parent, not just the path's, covers a shared
  prerequisite. **`fit_section(item, body, needed_by)`** rewrites that
  section alone (one structured call, `FIT_PROMPT`) when what needs the
  subject has changed since; the rest of the lesson stays as written.

- **`name_phrase(phrase, item, path, existing)`** (v8.25.0) names the one
  concept behind a passage the reader highlighted in a lesson (its
  "Expand"): one structured call (`PHRASE_PROMPT`) returning a `Child`, or
  None when the model names the item itself or something above it (that
  would be a cycle). The frontend hangs it under the lesson's item as a
  breakdown would, so the same name dedup applies, and `existing` lets the
  model reuse a name already in the course. **It judges first** (v10.4.0):
  the output (`PhraseConcept`) carries a `decline`, and a highlight with no
  idea worth learning in it (a fragment, filler, an example's particulars,
  a word the reader knows, something unrelated) comes back `Declined` with
  the reader-facing reason, as does an answer with no name; the route
  answers `{child: null, declined}`, cached like a name.

- **`place(sections, concepts)`** (v8.44.0) finds where in the paper each of
  the course's concepts is needed, for the Reader's Knowledge Graph notes:
  one structured call (`PLACE_PROMPT`) over the paper's sections, each cut
  to its share of 60,000 characters. A section needs a concept when its
  argument, method or equations rely on it, named or not, not where it is
  merely mentioned; every concept is placed at least once where the text
  allows, at most four sections, the most specific first. The prompt said
  less at first and left layer normalization, residual connections and
  label smoothing unplaced on Attention while piling five concepts on its
  Model Variations section; asking for each concept at least once, and
  ruling out experiments that only vary a thing, fixed both. Names and
  section ids the model makes up are dropped.

- **A synthesis** (v8.23.0; the reader sees it as a **synthesis**) is an
  optional node made of several concepts the course already holds, or of
  earlier syntheses, synthesized toward the item they build toward.
  **`name_synthesis(members, toward, path)`** names what they become together and
  what that gives the target (one structured `SynthesisName` call), and
  **`synthesis_lesson(name, members, toward, path)`** streams how they combine.
  Its prompt assumes the reader has met each concept, so it says what each
  contributes and where they meet rather than re-teaching them. It streams
  through the same `_stream_text` as `lesson`. Syntheses never touch
  `expand`: they sit beside the course, not in it (see
  `frontend/src/knowledge/README.md`).

- **A lesson is written with images** (v8.24.0; `images.py`) unless the
  reader asks for a quick response: `lesson` and `synthesis_lesson` take
  `pictures` (where the course paper's figures are), and with it run
  `illustrated_lesson_agent` / `illustrated_synthesis_agent`, the same
  prompts plus `IMAGES_PROMPT` and the image tools. See "Lesson images".

All read the tutor's `config.llm.agents` entry **per call**: the model
through `factory.model_for` and the knobs from `extras` (`children`, the
most concepts one expansion lists, `lesson_words`, the target lesson
length, `images`, the most images a lesson shows, 0 for none,
`min_images`, the fewest, and `image_searches`, the searches a lesson may make for them; see
`config.TutorExtras`). A settings edit therefore applies to the
next expansion without a restart. The tutor sits on the lecturer's tier: the
settings modal's "Apply Default Models" gives it the vendor's advanced model.

## Decisions worth knowing

- **The graph holds ideas, not papers** (Patrick, 2026-10-09).
  5b's first build also had *paper* nodes, grounded in the reference list.
  They were dropped because a paper bundles several ideas and so sits at a
  different level from "Bellman equations", and the reader needs the ideas.
  The prompt asks for ideas and never papers or authors, so every child is a
  concept.
- **The real reference list grounds the paper's breakdown.** The paper's
  own expansion sees it, to judge which ideas the paper really builds on.
- **Lessons don't cite** (Patrick, v8.17.0). From v8.14.0 to v8.16.0 every
  lesson saw the reference list numbered and could cite a paper only by its
  number, resolved server-side (`cited_references`) to the real paper, so an
  unknown paper could never appear. It was grounded but read oddly: bare
  numbers look like footnotes to a reader who never saw a list, and every
  lesson, however deep, cited the *root* paper's list. The prompt now asks
  for no markers and no reference list, and lets a lesson name a paper only
  where an idea is commonly known by it. The planned replacement is a
  suggestions section of vetted resources (the OnePager's "Verified
  resources").
- **The path is context.** Every call carries the path from the paper down to
  the item, because eigenvectors under PCA and eigenvectors under policy
  iteration are different lessons. That is also why the server's cache keys
  include the path.
- **Cycles and duplicates are dropped here.** A child naming the item or
  anything above it on the path is discarded, and so is a repeat within one
  listing, compared case- and space-blind. A concept that is already
  elsewhere in the course is kept: the frontend, which owns the whole graph,
  turns it into a second edge into the existing node.
- **Fewer is allowed.** The prompt asks for at most `children` items, and an
  empty list for an elementary concept rather than padding. The cap is also
  enforced after the call.

## A one-line summary (v9.79.0)

With the lesson's `text`, the tutor returns `summary`: one plain sentence
on what the subject is, under 20 words, with no Markdown or LaTeX. It is
for the item's card on the pyramid, a canvas that can't render either.
`lesson` and `synthesis_lesson` send it after the text as `LessonSummary`
(through `_stream_text`'s `outcome`, which also carries `used`), and the
route caches it with the lesson and replays it as a `summary` frame. A
closing-section rewrite (`fit_agent`) isn't asked for one.

## The paper's lesson reads the paper (v10.27.0)

Patrick: the paper's own lesson should read the paper, as Skylab does
before it writes code, rather than its abstract alone. It is the lesson
where inventing results matters most. `paper_text(arxiv_id, ref, provider)`
is the researcher's reader: ar5iv's render first (equations kept as LaTeX),
then the PDF the reader attached or an open-access copy (`services/pdf`),
cut to `PAPER_TEXT_CHARS` (60,000, about 15,000 tokens: a paper's body, with
the references and appendices past it the first to go). The prompt's block
is THE PAPER'S FULL TEXT, and the lesson prompt grounds the paper in it,
falling back to the abstract when there is none.

- **The paper's lesson alone.** Concept lessons read nothing of the paper
  (settled 2026-12-24): a course writes dozens, often in the background,
  and textbook ideas don't need it. No tools either.
- **A library source's own course reads none**: a book's first 60,000
  characters are front matter, and its passages already come through the
  library search, scoped to it.
- **Never raises**: any failure is a lesson from the abstract, logged.
- **The lesson says so**: its `LessonSources` carries `paper` (the title),
  alone or with the library's passages, for the line under it: "grounded in
  <the paper's title> ✦", the title opening its Reader (Patrick).
- **Keyed by what it read** (the route adds the text's digest to the cache
  key only when there is one), so a paper whose text turns up later gets a
  lesson written from it, and every other lesson keeps its cache.

## Built on your library (v9.76.0)

Patrick's decision on the Backlog's "Where the tutor's lessons come from"
(2026-12-17): **the prose builds on the reader's library when it has the
subject**, and is written from what the model knows when it doesn't. The web
and papers stay out of the prose: a course has many lessons and every one
would pay for the searches, while Nova's chat already goes further on
request (it reads the lessons and then searches). Images were already
searched for everywhere (below), so they're unchanged.

- **`library_passages(subject, source_ids)`** searches the library for the
  lesson's subject (`sources.search`, the library's own `search_k`): since
  v10.7.0 only the sources the lesson's exploration holds (`[]` for none, so
  nothing; None, the whole library, is left for a caller that sends no
  scope), and it never raises:
  no library, or no `sources` extra, is no passages. The route calls it,
  because the passages key the cache (below).
- **No cutoff decides what "has the subject" means.** The search always
  returns its nearest passages, about the subject or not, and its fused
  scores are ranks, not an absolute measure. So the tutor judges: the
  passages reach the prompt numbered (`[P1] (Sutton & Barto, p.131)`) with
  `LIBRARY_PROMPT`, which says to build on the ones about the subject
  (their framing, notation and examples, so the lesson matches what the
  reader is studying), ignore the rest, and list the ones it used in
  `Lesson.used`. The same way Nova's answers say what they `cited`.
- **Still no markers in the prose.** The grounding shows under the lesson
  instead: `_grounding` turns `used` into a `LessonSources` event (unknown
  numbers and repeats dropped, one entry per source in the order first
  used, its passages in page order, each source numbered with the
  `SourceRef` that opens it), sent after the text. The panel renders it as
  Nova's answers do: "grounded in 2 of your sources", folding open to the
  passages. A lesson that used none sends nothing.
- **The cache.** `routes/knowledge.py` keys a lesson by its passages too,
  so a library that gains the subject writes a new lesson rather than
  serving the old one; keyed only when there are passages, so a reader
  without a library keeps the lessons already cached. The cached entry
  keeps the `sources` frame and replays it.
- **Syntheses don't search yet**: they're written from the concepts' own
  lessons.

## Memory, stage 2 (2026-12-31)

Two places the tutor reads what the reader already knows across every
course (`assistant.context.known_context()`, the same block the researcher's
prompt carries):

- **Lessons build on it, never cite it.** `lesson` and `synthesis_lesson`
  take a `known: str = ""`, appended as its own block (`_known_block`) near
  the library's and before the word-count line: it shapes *how* the lesson
  teaches — skip re-teaching what's listed, build comparisons on it — never
  *what* is true. `routes/knowledge.py`'s `api_lesson`/`api_synthesis_lesson`
  fetch it and key the lesson's cache by it, as the library's passages
  already were: a reader telling Nova something new writes a fresh lesson,
  one written before this ships keeps serving as it was. A section's lesson
  written by the **summarizer** (below) doesn't read it yet — summarizing a
  section's own text is a different job from teaching a concept at the
  reader's level.
- **A newly expanded concept arrives already checked off**
  (`api_expand`'s `already_known`), **and the tutor judges the match**
  (Patrick, 2027-01-01: an exact title match missed "MDPs" under "Markov
  decision processes"). `expand` is given Memory's list and names, for each
  concept, the item that covers it (`Child.known_as`): the same idea in
  other words, or a basic part of it; empty when unsure, since a wrong match
  skips something the reader needs. It costs no extra call, and no
  embeddings: the list is short enough to send whole, and cosine similarity
  says two ideas are *related*, not that knowing one is knowing the other.
  The name is a claim the route checks (`_marked_known`) against Memory as
  it is now, so an invented item, or one removed since the breakdown was
  cached, marks nothing. The frontend (`knowledge/model.ts`'s `created`/`revived`) adds it to
  `map.known` the moment the node is made, the same sync effect then
  recording it under the new course too (stage 1's "no merging" rule: each
  course keeps its own row). The judgement is made when the breakdown is
  written: a cached one is marked for an item Memory gains later only when
  the names are the same, until "Break it down again". `name_phrase`'s
  single-concept "Expand" on a highlight doesn't check Memory yet.

## Breaking down by contents (2026-12-27)

A paper's or book's first breakdown is its **own table of contents**, its
chapters and sections nested as the contents nest them, when the request
asks for it (`by: "contents"`): the Knowledge Graph's per-course **Break
down by: Concepts | Contents** switch (2026-12-28; a tutor knob for a day
before), Concepts at first for a paper and Contents for a library source.
That breakdown is no model call at all:
`routes/knowledge.py` returns `services/reader/contents.document_contents`
as `sections`, and the frontend lays the whole tree out at once. A document
with no contents to read breaks down by concepts as before.

- **A section is a `Kind` of its own** (`"section"`): it reaches the tutor
  on the path ("3.2 Attention (section)") and as an item.
- **A bottom section breaks down into its concepts, grounded in its text**:
  `expand`'s `section_text` and `section_pages` become the `SECTION TEXT
  (pp. 47–68)` block, and `EXPAND_PROMPT` asks for what a reader needs
  *before* that section, never what the section itself teaches or its
  siblings. The route keys the cache by the section's ref too, since two
  chapters' sections can share a title.
- **A section's lesson is the summarizer's by default** (v10.38.0,
  `summarizer/section.py`). The tutor writes one when the reader asks for it
  (`writer: "tutor"`), or when the section's text can't be read.
- **The tutor teaches a section from its text** (stage 2): the route reads
  it (`_section_read`) and passes `lesson`'s `section`, a `SectionRead` of
  the text, the document's title and its place (`"§3.2.1"` from a render
  section's number, else its title; `"pp. 47–68"` from a PDF). The prompt
  gets `THE SECTION'S TEXT (<document>, <place>)` and `LESSON_PROMPT` says
  to teach the section from it in its own notation. Its `LessonSources`
  carries `paper` (the document) and `place`, for the line under it; the
  paper's own figures are offered as for the paper's lesson. Keyed by the
  section's ref and a digest of its text.
- **A library source's thread id carries a suffix** since v10.7.0
  (`source:<id>#…`): `_course_ref` drops it, without which a source's
  course read no outline, no contents and no passages.
- Settled with Patrick: structure first, then concepts; from the table of
  contents, not the model; a setting, not a third view (it started as a
  "Contents view" beside 2D and Pyramid, until it was clear the pyramid
  already is NotebookLM's mind map turned on its side).

## A library source's own course (2026-12-22)

A library source has a Knowledge Graph of its own (stage 2 of the
OnePager's "A library source gets a card home"). Its course's root is the
source, named `source:<id>` where a paper's id would be, and
`routes/knowledge.py`'s `_source_scope` reads that id. Settled with Patrick:

- **The breakdown reads its outline** (`expand`'s `outline`, the `OUTLINE`
  block; `EXPAND_PROMPT` says what it is): the source's contents headings,
  from `services/reader/sections.pdf_outline`, in place of a paper's
  reference list. No reference fetch is tried: `source:<id>` means nothing
  to a provider. An outline that can't be read gives a breakdown from the
  title alone, as a failed reference fetch does.
- **Since 2026-12-28 it breaks down by its contents first** (see below:
  a library source's course starts by Contents), and the outline is only
  read when it is broken down by concepts or there are no contents.
- **Its lessons read that source alone**: `library_passages(subject,
  source_ids)` scopes the library search to it, so a lesson builds on the
  book's own passages, and the rest of the library stays out.
- **Its pictures too**: `Pictures.source_ids` reaches `LessonDeps`, and
  `_library_candidates` searches only the source for figures. There is no
  paper PDF behind it to mine (`paper_ref` is empty), so the source's own
  figures arrive through that library search instead.

## Lesson images

Real images placed in a lesson where they help, each credited and described
(Patrick, 2026-10-17). **The prose stays the model's own**: it teaches from
what it knows and cites nothing, as lessons have since v8.17.0. The tools
ground only the pictures. Not interactive, and a fresh start beside the
parked `feature/visuals` branch, whose generated widgets never read well
enough to ship.

- **The tutor finds its images while it writes** (Patrick's call, after
  trying it the other way). It holds two tools: `find_images(what, where)`
  searches for one picture it wants, described specifically ("a backup
  diagram for the Bellman optimality equation"), in the reader's
  **library**, **papers** and the **web**, and returns the candidates
  numbered **with their pixels** (shrunk to 768px a side first), so it
  looks at each one; `show_image(number, description)` places one and
  answers with the `<<FIG n>>` marker it writes on its own line after the
  paragraph the image shows, a paragraph it then writes to point at it. So
  each image is chosen by the writing that explains it.
- **Why not after the lesson** (the first build, kept here so it isn't
  re-tried): it wrote the lesson, searched once on the subject's name, and
  had a second model fit images into prose that never knew about them.
  Almost no lesson got one. A dry run for "Bellman equations" showed why:
  the name alone ranked Sutton & Barto's backup diagrams sixth of seven in
  the library (three reached the picker), the web gave one usable page, and
  the only paper searched was the course paper, whose figures are results
  plots. The tutor's own phrase for the picture fixes the ranking, and it
  can only write that while writing the lesson.
- **Every search looks everywhere, and no source outranks another**
  (Patrick, 2026-10-17). Left to choose where (an early `where` argument),
  the tutor named one or two places a search, the web most, and a 4/3/5 cap
  over 8 slots left papers no room at all, so the reader's library and
  papers were rarely seen. Now each search covers all three; each source is
  sure of a share (`LIBRARY_SHARE` 3, `PAPER_SHARE` 2, `WEB_SHARE` 3 of
  `PER_SEARCH` 8), slots a source can't fill go to the others in turn, and
  the candidates are interleaved, one from each source in turn, so their
  order favours none. The tutor judges them on their merits.
- **A lead image first** (v8.32.0, from the OnePager ticket "Lesson images
  should show the concept itself, first"). Left to itself the tutor
  illustrated *side* ideas a lesson touched on, each after its paragraph,
  and the lesson's own concept went unpictured. Now its first search is for
  the subject itself, its best-known diagram (`find_images(..., lead=True)`,
  which sets `LessonDeps.lead_searched`), and a candidate that shows the
  subject is placed with `show_image(..., lead=True)`: marked `lead` on its
  `LessonImage`, one per lesson, and told to open the lesson with its
  marker. The panel puts it above the first paragraph whatever the model
  did with the marker. `send_back` sends a lesson that never made the lead
  search back to make it (`SEARCH_FIRST`, reworded), while it has a search
  left; *placing* a lead isn't required, since a side idea's picture as the
  opening is worse than prose. The lesson cache key gains `"lead"`, so older
  lessons aren't served as ones with a lead.
- **Several images are welcome** where more than one paragraph would be
  clearer with a picture, each searched for on its own, up to the `images`
  knob; one is the least, not the goal.
- **Where candidates come from**: figures within a page of the library passages
  `sources.search` matches; **Wikipedia**, read directly through its search
  and REST APIs (no key, no scout: the subject's article, then the best one
  for `what`, figures ranked by caption match), then the web scout's pages,
  their pictures read with `integrations.web` and downloaded through its
  guarded fetch (a vendor without web search gets Wikipedia alone); and
  papers, an S2/OpenAlex search on the lesson's **subject** (a long picture
  description finds noise) and the ar5iv figures of the first hits with a
  render, ranked by caption match to `what`. The **course paper's
  own figures are offered only in its own lesson** (`paper_lesson`): in a
  concept lesson, required to place something, the tutor placed SAC's
  Hopper results plot. Tables and algorithm boxes are no picture. A failing
  source gives none, never an error, and a later search never re-offers an
  image.
- **Why Wikipedia is read directly** (2026-10-17): a dry run found every
  Wikipedia figure had been dropped as page furniture, because its image
  addresses end `?utm_content=thumbnail` and the furniture filter matched the
  whole URL (now the path only: `integrations/web`). And Medium answers
  server-side fetches with 403; we don't dress the fetch up as a browser to
  get past that. Wikipedia's figures are the canonical ones a lesson wants,
  captioned and free to reuse: with it, KL divergence placed Wikipedia's two
  densities, MDPs Sutton & Barto's agent–environment loop.
- **One description per image** (Patrick): a figure keeps its own caption,
  and the tutor's `description` stands in only for an image with no real
  caption (fewer than three words: an `alt` is often a file name like
  `maze_one_path`).
- **Images aren't optional** (Patrick, 2026-10-17). Left to choose, the
  tutor searched in one lesson of four and wrote the rest from memory (the
  `lesson images` log lines showed `0 search(es)`). `must_show_an_image`,
  an output validator on both illustrated agents, sends a lesson back until
  it has searched (`SEARCH_FIRST`) and placed an image (`place_more`: place
  the best candidate, or search again with a different description). It
  goes out without one only when its searches are spent with nothing found,
  or after `NUDGES` returns, so a model that won't comply still gives the
  reader a lesson. With it, the three lessons that had placed nothing each
  placed a fitting image.
- **…and one isn't enough** (v8.32.0, Patrick). With one required, the log
  showed every lesson in an evening placing exactly one, the lead or a
  paragraph's, and stopping, though the prompt welcomed several: the model
  treats the floor as the goal. So the floor is a knob, `min_images`
  (default 2, never above `images`; `LessonDeps.least`), the prompt asks
  for "at least N and at most M", and `send_back` returns a lesson holding
  fewer while it has searches left or candidates unplaced. Requiring a
  *placement* rather than just a search trades some weaker second images
  for the guarantee; 0 hands the choice back to the tutor (not even the
  lead search is demanded). The log now marks lead searches and
  placements, and says how many of how many images a lesson held when it
  was sent back. A rejected draft must never reach the page, and the
  text should still stream (Patrick), so `send_back` is the one rule both
  read: the validator enforces it, and the stream checks it as each draft
  starts. It depends only on what the tools did before the draft, never on
  its text, so a draft that streams is the one kept; one that will be sent
  back is held.
- **Budgets are knobs**, like the researcher's search limits:
  `image_searches` (default 4) caps the searches a lesson makes
  (`LessonDeps.searches`), `images` caps what it places and `min_images`
  sets the fewest; the tools answer
  in words when either is spent, or for a number they never showed, or an
  image already placed.
- **The status line follows the tools.** Nothing streams while a tool runs,
  so a search's line ("Searching your library, papers and the web for …")
  is said the moment the tutor writes the call (`pending_step`, the way the
  researcher's pending chips work), and the tools queue "Looking at N
  images…" and "Placing an image from …" for the stream (`LessonDeps.drain`).
- **A quick response** is the lesson without the tools: `pictures` is None,
  the plain agents run, and no image is searched. The frontend asks for one
  when the reader clicks "Quick response" on the status line, and every
  lesson is one with the knob at 0. A model that can't see images fails a
  lesson with images; the reader can take the quick response.
- **Nothing is fetched by URL from the browser or the model.** A candidate's
  `key` resolves only to an ar5iv image, a PDF token this server minted, a
  library source, or a web image a search registered under an opaque
  handle (`web_image_url`); `image_bytes` refuses anything else. A web
  image is never stored, only its address.
- **A placed library or paper-PDF figure is pinned** (v9.56.0,
  `_cited_link`): `show_image` keeps its pixels in `storage/figures.py` and
  the lesson links `/api/figures/<sha256>`, because the live link names a
  place in a manifest that removing, re-adding or re-mining the source
  breaks or renumbers. Only what's placed, never the candidates; a web
  image and an ar5iv one keep their links, and a figure that can't be
  pinned keeps its live one.
- **A paper's figure names its paper** (v9.83.0): the candidate and the
  placed `LessonImage` carry `paper` and `provider` (a searched paper's node
  id; the course paper's `paper_ref`, its arXiv id when it has one), as an
  answer's figure does, so the card opens the paper's Reader at the figure
  (`frontend/src/figures/FigureLink`) rather than following `link`, its
  arXiv page or PDF, to a new tab. Library and web images carry neither.

The candidate gathering is adapted from `feature/visuals`' `figures.py`,
which built and reviewed it on 2026-10-16.

## Interactive visuals (v9.107.0)

**It judges before it draws** (v10.4.0). The prompt's DECLINING section
lets the visualizer answer `DECLINE: <reason>` instead of a module, for a
concept with no idea in it or nothing to picture, or a change that makes no
sense for the visual; `write_widget` raises `VisualDeclined` and the route
answers `{declined}`, uncached. Never for a repair: a "DECLINE:" there goes
to the checks like any other answer, and a fenced module always wins over a
stray "DECLINE:" in prose (`declined`).

**A decline may suggest what to draw instead** (v10.15.0, Patrick: "can we
add a quick button for trying its suggestion?"). A second line
`INSTEAD: <a short request>` (`suggestion`, cut to `SUGGESTION_LIMIT`)
rides on `VisualDeclined` and the route's `{declined, suggestion}`; the
card's ✦ Try the suggestion sends it back as a first draft's `request`
(no PREVIOUS, no CURRENT), which the prompt says to draw and which is never
declined, nor read from the cache. A figure is judged the same way (the
FROM A FIGURE section names a photo, sample images, a table only read):
the visualizer judges, since it sees the picture; Nova hands any figure
it's asked about on.

**Its own agent entry, the visualizer** (v10.1.0). The visuals live in
this package but run on `config.VISUALIZER_ID`, the `visualizer` entry in
`config.llm.agents`, not the tutor's: a long module that must compile and
pass the sandbox is a different job from a short lesson, and with a whole
module per draft, refinement or repair, several now running at once, it is
the course's costliest call. Settings ▸ Agents has a Visualizer tab with
its model; a config.json from before gets the entry at load with the
tutor's model (`config.MODEL_FROM`), so nothing changed until the reader
picks another.

`widgets.py`'s `write_widget` writes one interactive visual for a concept:
step 2 of the interactive-visuals ticket. It writes in the frontend's
**free-form format** (`frontend/src/visuals/README.md`): a TSX module whose
default export is a React component that draws its own SVG, with D3 for
geometry and motion for animation, inside the house kit, importing nothing
else. The prompt (`config.WIDGET_PROMPT`) is that format's API plus the bar
a visual has to meet: the concept drawn in its own shape, never forced onto
axes; the thing itself manipulated; a process played step by step with
motion; nothing unexplained (intro, each control, legend, readout, each Try
this); the maths exact and the randomness seeded.

It started in the kit's fixed template, data for a plot. The tutor's first
visuals showed the limit: an MDP drawn on axes labelled "arbitrary units".

- **Two worked examples**, the frontend's hand-written visuals
  (`frontend/src/visuals/examples/`, an MDP and a convolution), follow the
  prompt, license headers stripped (`examples_block`). They live in the
  frontend, typechecked, linted and shown on the gallery; the frontend build
  copies their source into the bundle's `nova-examples/`, and they are read
  from there (`examples_dir`, the bundle `app.py` serves), in a checkout and
  an installed wheel alike. An unbuilt frontend means a prompt without
  examples, and a warning; the app can't run unbuilt anyway.
- **Plain text out**, the module in a ```tsx fence (`extract_code` takes the
  longest block): a model writes code better in a fence than escaped inside
  JSON. Room for 32,000 tokens (`SETTINGS`); the examples run about 5,000,
  and a thinking model counts its thoughts against the limit too: at
  16,000 Gemini often thought it away before writing a line (v10.15.0,
  "not all the time but often"). A call that does so anyway is asked once
  more (`LIMIT_RETRIES`), the thinking varying run to run.
- **Repair, not validation, here.** Python can't run the visual, so the
  frontend's sandbox compiles it, checks it and presses its buttons; a
  failure comes back as `previous` + `problems` and the same call repairs it
  (the frontend allows one repair).
- **The conversation** (v10.9.0, replacing v9.108.0's one-shot Refine): the
  same call talks with the reader about a visual they have seen: `current`,
  their message (`request`), the conversation so far (`Turn`s, the last
  `CONVERSATION_LIMIT` each cut to `TURN_EACH`; a Nova turn that made a
  version says so) and which version is `on_screen`. The prompt's
  CONVERSATION section gives two answers: a change, as a sentence or two on
  what changed followed by the whole module (change only what is asked, and
  adding a picture means drawing both in the one stage); or plain prose with
  no module, for a question or a change that makes no sense. So
  `write_widget` returns a `WidgetAnswer` (`source`, or None for words
  alone, and the `reply`), split by `_reply_of`: the largest fence is the
  module, the prose outside it the reply. A conversation never declines; a
  stray `DECLINE:` is dropped and the reason becomes the reply. A repair of
  a change carries its request, so the fix keeps the change.
- **From a figure** (v10.11.0): `write_widget(figure=, brief=)` sends a
  PNG (a paper's figure, or one the reader boxed, pinned) as an image with
  Nova's brief, on every call; the prompt's FROM A FIGURE section asks for
  that picture rebuilt and made playable, with its notation and readable
  numbers, never invented data. Nova's `make_interactive` tool is what
  asks for one (`researcher/README.md`).
- The house's design system (`frontend/src/visuals/house/README.md`): the
  card's parts in order, a five-class type scale inside the picture, and a
  closed palette of the house's colour variables, spelled out in the prompt
  and enforced by the sandbox, so a visual that strays is repaired.
- The route (`POST /api/knowledge/widget`) caches by concept and lesson; a
  repair replaces the cached attempt it fixed, and so does `fresh`
  (Regenerate, and Try again after a failure).

## A lesson's videos (v10.40.0)

With a YouTube key set, a finished lesson ends with up to two videos. The
flow, across four files:

1. The panel shows a finished lesson and asks `POST /api/knowledge/videos`
   (`LessonVideos.tsx`). Only a lesson on screen asks, so a course written in
   the background spends no searches. A section only checks what was chosen
   before (`kept_only`) and searches on **Find YouTube Videos** (v10.40.3, Patrick):
   a book has a hundred sections, and a day has 100 searches.
2. `find_videos` runs the tutor with one tool, `search_videos`, at most
   twice. It numbers what YouTube returned, and the tutor answers with
   numbers and a sentence each. It never writes a link, so it can't invent a
   video. It may choose none, but not without searching. It says each step
   as it goes ("Searching YouTube for …", "Comparing 10 videos…"), the
   route streams them, and the panel shows them on the lesson's own
   `StepLine` (v10.40.3).
3. The route keeps the choice for good, by idea and course: **only ids and
   the tutor's sentences**. Titles, lengths and channels belong to YouTube,
   whose policies let nobody store them past 30 days, so
   `integrations/youtube` looks them up and keeps them a week.
4. That lookup drops videos that are gone. When all of a lesson's have, the
   tutor looks again; "nothing fits" stands for 30 days.

It is its own call, not a tool of the lesson's, so lessons are no slower and
ones written before this get videos too.

## Verified by

`test_videos.py` covers the videos: picked by number from the search, an
invented number dropped, an answer without a search sent back, and the
searches capped.


`test/curious_astronaut/agents/orchestrators/tutor/test_main.py` covers the
concept children, cycle and repeat dropping, the width cap, the references
and course list in the expansion prompt, a lesson's prompt carrying no
references but every item that needs it, its tokens adding up to its text,
the closing section's rewrite seeing the lesson and what needs it, a synthesis's naming
prompt and streamed lesson, a highlighted phrase named as one concept
(never the item or its path, the passage and the course in its prompt), and
the course placed in real sections in the paper's order (made-up names and
ids dropped, the sections and the course in its prompt), and Memory's block
in a lesson's and a synthesis's prompt, present only when given one (stage
2, 2026-12-31). `test_images.py` covers lesson images: library
figures near the matching passage, the course paper's PDF fallback, searched
papers' best-matching figures (and a failed search giving none), web images
behind opaque handles and downloaded once, a key reading only what it may, a
large image shrunk, a lesson written with images end to end (its steps, the
tutor seeing the candidates' pixels, the image placed with its marker and
description), a quick response carrying no tools, the tools' budgets, a
lesson sent back until it has searched and placed an image (kept when none
can be had, or past its nudges) with only its kept draft streamed, an
image's own caption standing in place of the tutor's description (and the
tutor's used for a file-name alt), Wikipedia's figures from the subject's
article, and the course paper's figures offered only in its own lesson.
A lesson built on the library is covered there too (v9.76.0): the
passages numbered in its prompt, only the ones it used coming back, grouped
by source in page order, nothing said when it used none, and the search
never raising. So is the one-line summary (v9.79.0): sent last by a
lesson and a synthesis, and not at all when the tutor left it empty. The routes' grounding,
caching and degradation are tested in `test/curious_astronaut/routes/test_knowledge.py`,
including a lesson's `sources` and `summary` frames streaming and replaying, and a library
that gains the subject keying a new lesson.

`test_widgets.py` covers the visual prompt: both examples in it from the
built bundle, headers stripped, and none (with a warning) when the frontend
isn't built; a first attempt carrying the concept and its lesson; a repair
carrying the attempt and its problems; a turn of the conversation carrying
the visual, the message, the last turns and the version on screen, its
answer split into a reply and a module or words alone, and a change's
repair carrying its request; the
module taken out of its fence; and the run on the visualizer's model, not
the tutor's.
