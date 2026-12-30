# `services/reader`

The Reader card's backend services, beyond the document itself (parsed in
`integrations/arxiv/document.py`) and its PDF (served by `services/pdf`):
what joins the paper being read to the rest of the app.

## `citations.py` — the citation cards (v8.43.0)

`get_citations(arxiv_id, provider)` matches each entry of the paper's
bibliography to the paper it names, so a `[12]` in the Reader can show that
paper and open it (`GET /api/paper/<arxiv_id>/cited`). It returns
`{bibliography entry id: node}`, cached a day as
`readercites:v1:<provider>:<arxiv_id>`.

- **Matched against the provider's own reference list** for the paper: Semantic
  Scholar's, or OpenAlex's for an OpenAlex thread, so a matched paper's id is
  one that thread's Citation Graph, detail panel and `openPaper` all know.
  The reference list and the bibliography are the same papers; matching them
  is the job (settled with Patrick, 2026-10-23).
- **By evidence in the entry's text, strongest first:** an arXiv id written
  in it (`arXiv:1607.06450`, `abs/1409.0473`, or in a link) equal to a
  reference's, then the reference's whole title found in it, compared as
  lowercase words. Titles under three words aren't matched on alone: "Adam"
  or "Dropout" appear in other entries. Each reference matches one entry at
  most.
- **Hydrated in one batch on S2** (`get_papers`, the detail fields), so a
  card has authors, venue and TL;DR without a request of its own. OpenAlex's
  reference nodes go out as they come; the card shows what they carry.
- **A nicety, never an error:** the route answers `{papers: {}}` for a paper
  not on arXiv or a provider that's down, and the card shows the
  bibliography's own text. A failed lookup isn't cached.
- **The PDF view has no cards.** Its citations are drawn text; parsing a
  PDF's reference list properly needs something like GROBID, a Java service,
  wrong for an easy install (OnePager, settled 2026-10-23).

Verified by `test/curious_astronaut/services/reader/test_citations.py`
(matching on the real shapes of Attention's and SAC's bibliographies, the
cache, the providers, all offline) and the route's tests.

## `figures.py` — figures boxed in the text (v8.48.0)

`figure_pngs(sources)` turns the figures a box over the Reader's text took
into PNGs for the model, which the assistant's `reader` view sends with the
question (`assistant.context.boxed_figures`).
An image can't be selected, so before the box the model only ever saw a
figure's caption.

- **Held to the figure proxy's allowlist.** The Reader sends the image
  sources as the page shows them, our proxy's URLs (`/api/figure_proxy?src=`);
  each is unwrapped and checked with `arxiv.is_render_url` (ar5iv, and
  arXiv's HTML render) before anything is fetched, so a question can't make
  the server fetch anywhere else.
- **Every one a PNG.** Many renders draw their plots as SVG (all of SAC's
  results), which the model can't take; pymupdf (the `pdf` extra) renders
  SVG, JPEG and the rest to PNG, an SVG at twice its size to stay legible.
  Without the extra only PNGs go.
- At most eight images a question (SAC's results figure is six panels; a
  cap of four cut it short); anything refused, unfetchable or
  unreadable is left out, never an error.

Tested with a real SVG rendered by pymupdf (`test_figures.py`).

## `contents.py` — a document's own parts (2026-12-27)

`document_contents(paper, arxiv_id, provider)` is the Knowledge Graph's
**breakdown by contents**: a paper's or book's chapters and sections as its
table of contents nests them, which `/api/knowledge/expand` returns for the
course's paper when asked to (`by: "contents"`: the Knowledge Graph's per-course
Concepts | Contents switch, Contents at first for a library source).
Read, never generated: exact, instant and free, so the whole tree is laid
out at once (Patrick: "so as to not waste tokens").

- **Where from:** a library source's PDF contents (`source:<id>`); a paper's
  arXiv render sections down to `sections.DEPTH` when it has one (what the
  Reader shows), else its PDF's contents. Refs are the Reader's, `pdf:<n>`
  or the render's section id, so stage 2 can open the Reader at a part.
- **Nesting and pages** (`_nested`): each `Part` knows its parent and its
  1-based level; a PDF part spans from its page to the page before the next
  entry at its level or above (the last at its level runs to the last
  entry's page). A broken outline's stray page (Sutton & Barto's
  "Policy Gradient Methods" says page 1) takes its first section's page.
- **Left out, with everything under them:** front and back matter (preface,
  notation, lists of figures, index, references…), chapter summaries, and
  Exercises and Problems, which belong to Flight Check (`_SKIPPED`, matched
  with the numbering and a leading `*` taken off). Stray LaTeX layout in a
  title (`[23pt][l]9.7Nonlinear…`) is cleaned off.
- **A lone top entry is unwrapped** (a book whose outline holds everything
  under its title starts at its chapters), and **past `PART_LIMIT` (250)**
  the deepest level goes first. That is above the outline's 150 because a
  tree costs no tokens and Sutton & Barto's chapters and sections are 165.

`part_text(paper, arxiv_id, provider, ref)` reads one part's own text for
its concept breakdown: a PDF part's first `PART_PAGES` (12) pages, a render
section's text (`sections.text_sections`), at most `PART_CHARS`. With
`whole=True` (v10.38.0, for the summarizer) it is all of it: every page, or
the render's section with every section inside it, uncut.

`titles_inside(paper, arxiv_id, provider, ref)` names the parts directly
inside one, so its summary covers each. `outline_around(...)` gives the top
level and whatever sits beside the part on the way down to it, for the
summary's "How it fits in" (v10.40.3).

`part_figures(paper, arxiv_id, provider, part, title)` lists the figures that
appear in one part, for its summary: exact from a render, by page from a PDF
(so a page two sections share offers its figures to both). Only the
document's own. A library source's come from `figures_on`, which scans the
section's unscanned pages when the vision finder is on (a few seconds, once
per page); taking only figures already found left most of a book without. A
figure with no caption or description is left out, since the summarizer picks
by words.
Tested in `test/curious_astronaut/services/reader/test_contents.py` on the
real shapes of Sutton & Barto's outline, and through the route.

## `sections.py` — the paper as a placer reads it (v8.54.0)

`paper_sections(paper, source, provider)` is what the margin notes' model
calls read: the Knowledge Graph placer (`/api/knowledge/place`) and the
reviewer's pins (`/api/reviews/notes`). Moved out of `routes/knowledge.py`
when the second one needed it.

- **The text** (`text_sections`): the arXiv render's sections down to
  `DEPTH` (subsubsections, as deep as the Reader's contents), each with
  the text of the deeper ones under it folded in. A paragraph heading
  ("Encoder:") is a section of its own in the document, and its text belongs
  to the subsection it sits in.
- **The PDF** (`pdf_sections`), for a paper the Reader can only show as a
  PDF: its contents entries as `pdf:<n>`, each with the text of the pages it
  spans (at most `PDF_PAGES`), the reference list left out; empty without a
  PDF, contents or the `pdf` extra.
- **The outline alone** (`pdf_outline`, 2026-12-22): the same contents as
  headings, indented two spaces a level, the reference list left out, at
  most `OUTLINE_LIMIT`. Not a placer's read: it is what a library source's
  own course starts from (`/api/knowledge/expand` on `source:<id>`), in
  place of a paper's abstract and reference list (Patrick chose the outline
  over the opening pages or the whole text). Tested in `test_knowledge.py`.

Its ids are the Reader's own (document section ids, or the n-th entry of
`/pdf-contents`), which is what lets a note land where it was placed.
Tested through both routes (`test_knowledge.py`, `test_reviews.py`).
