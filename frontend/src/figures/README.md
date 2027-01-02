# `src/figures`

Figures, wherever the app shows them: the inline figure card, the
`<<FIG n>>` interleaver that places cards in streamed prose, and the
lightbox — click anywhere (or the ✕, or Escape) to close.

```
figures/
  FigCard.tsx  — one figure card: image, label, credit, caption (and a lesson
                 image's description); a linked label and credit lead to its
                 source; click to enlarge; ✦ in its corner (v10.11.0) where
                 its owner can make it interactive
  interactive.ts — what that ✦ asks: the question, and the figure as the
                 request carries it (`ChosenFigure`)
  FigureLink.tsx — that link, shared with the figure's trace chip (v9.41.0);
                 shown in a lesson, it leaves Back to Knowledge Graph in
                 the Reader it opens: the course's own (2026-12-27), or a
                 library book's or another paper's (2027-01-01)
  figureReturn.ts — `FigureReturnContext`: the thread a figure is shown in
                 and the tool to come back to, which the Knowledge Graph
                 provides (2026-12-27); unset, a figure leaves no way back
  openFigure.ts  — where it leads: `libraryPlace`, the paper's thread here
                 (`paperThread`), its Reader at the figure (`figureTarget`,
                 `openFigureInReader`); and since v9.91.0 a read chip's
                 paper, its Reader or its cards (`openPaperAt`)
  split.ts     — the interleaver: pairs <<FIG n>> markers with attached figures
  Lightbox.tsx — the enlarged view, over the shell's middle (see below)
  figureLayer.ts — where it goes: the layer the shell provides over its middle
  figures.css  — the card's and the lightbox's styles (the lightbox's fade
                 lives in index.css with the other motion rules)
```

## ✦ makes a figure interactive (v10.11.0)

Patrick: "for images in lesson or answers, we don't need to highlight the
image/text; instead we can just add the star button somewhere in the inline
image". A card given `onInteractive` wears Nova's ✦ in its top right
corner, on a dark chip so it reads over a white figure. The chat passes it
to its answers' cards (`teacher/Teacher`'s `makeInteractive`, only while
nothing is being answered), the Knowledge Graph to its lessons' cards
(`KnowledgeNetwork`, asking in the course's chat). Either way the question
is `interactiveMessage`'s ("Make Figure 2 of “…” interactive, as a visual I
can play with") and the request carries the figure (`chosenFigure`): the
server reads the picture where it lives (pinned, an ar5iv figure, a library
PDF's; the assistant's `context.attached_figure`), and Nova's
`make_interactive` rebuilds it under the answer, credited with the card's
label and paper. The figure stays on the user turn (`ChatMsg.chosenFigure`)
so a retry or a quick response sends it again. A lecture's beats in the
chat offer it too (Patrick), and since v10.15.0 the Reader's concept cards
and its text view's own figures (`reader/README.md`).

## An enlarged figure covers the middle, never the side panels (v8.38.0)

The lightbox was `position: fixed` over the whole window, but it renders
inside whatever opened it, and a tool's surface is its own stacking layer.
So it covered the explorer rail (painted before the tool) and slid *under* a
docked assistant (painted after it): the Reader's Figure 2 cut off by the
Reader Assistant explaining it (Patrick, 2026-10-24). The graphs had the
same shape. Now the shell renders an empty `.figure-layer` over its middle
(the tool surface in a paper thread, the whole body in General, where the
chat *is* the middle) and provides it through `FigureLayerContext`; every
lightbox portals into it, whoever opened it, an assistant's answer
included. The rail and the docked assistants stay readable beside the
figure, which is the point when an assistant is explaining it. With no layer
(a test, a component outside the shell) it falls back to the whole window.
`test/figures/Lightbox.test.tsx` covers both.

## Why it's here, not nested in a feature folder

The frontend's first true multi-consumer folder, so it lives at the root per
the hybrid structure rule (`src/README.md`): a component with more than one
render site gets its own folder; a single-parent one nests inside whichever
feature owns it.

All three started in `teacher/figures/`, built for the agent's cited answer
figures. `Lightbox` was promoted first, once the detail panel's own paper
figures (`detail/DetailPanel.tsx`) became a second, unrelated caller. `FigCard`
and `split.ts` followed in **v8.24.0**, when the knowledge panel's lesson images
made a third (`teacher/figures/` went with them), and their styles moved out of
`teacher/teacher.css` into `figures.css` so the card looks the same wherever it
is mounted.

## `split.ts` — the interleaver's edge cases

`splitAnswer(text, figures)` returns the prose split into interleaved
text/figure parts, plus the `leftover` figures whose marker never appeared
(those render at the end — the pre-inline fallback, which also covers old
saved sessions whose figures carry no slot). `splitLead(figures)` (v8.32.0)
takes a lesson's lead image out first, so the knowledge panel can open the
lesson with it; its marker, finding no figure, drops from the prose like
any unmatched one. The details that earn their keep:

- **`FIG_TAIL` holds back a partial marker** at the end of streaming prose
  (`<<FI`, `<<FIG 1`) so a marker split across token chunks never flashes
  raw before completing.
- **An invented slot's marker vanishes cleanly** — text accumulates in a
  buffer so a marker with no matching figure disappears without gluing its
  surrounding paragraphs together.
- **A slot renders at most once** — duplicate markers for the same figure
  are dropped after the first.

The knowledge panel uses it unchanged: the tutor writes a lesson's markers
itself, as the researcher does an answer's, each on its own line after the
paragraph its image illustrates (`tutor/images.py`'s `show_image`), so the
panel splits a finished lesson exactly as the chat splits a streamed answer.

## `FigCard` — deliberately dumb

Image (already proxied same-origin by the backend — the frontend never
hotlinks ar5iv, or a web image), its label (the float's own designation, else
`Figure N` by slot), the credit, and the caption (credit and caption through
`MathText` — captions carry LaTeX), and an `onEnlarge` callback the parent
wires to a `Lightbox`. Two optional fields began with **lesson images**
(v8.24.0): `description`, the tutor's words on what to see, shown first on its
own line (and as the image's alt text), and `link`, which turns the credit
into a link to where the image came from — the web page, the paper, or the
reader's own book at the figure's page. **Nova's figures carry `link` too
since v9.35.0** (the paper's page; the library PDF at the page), and the label
("Figure 1.1") leads where the credit does, since it is what a reader clicks
first (Patrick). A link to a library PDF (`/api/sources/<id>/pdf#page=<n>`,
`libraryPlace`) opens in the **library's own viewer** at that page
(`requestSourceOpen`, as an `[Sn, p.N]` citation does since v9.31.0), lesson
images included; ⌘/Ctrl/Shift-click still gives the raw PDF. **Since
v9.67.0 the figure is lit there**: the backend's link names its box after
the page (`#page=<n>&box=<x0>,<y0>,<x1>,<y1>`, PDF points from the page's
top left, `services/sources/figures.figure_link`), `libraryPlace` reads it,
and `App` lights it through `passagesLit` as a place — as a box drawn with
⌥-drag and asked about is. The box rides in the link, so answers saved
before keep working (no box, nothing lit), and a browser's own PDF viewer
just ignores it.

**A paper's figure opens in its Reader, when it can (v9.41.0).** Nova's
paper figures carry the paper's node id (`paper`), and the link opens that
paper's thread **in the exploration on screen**, on its Reader, at the
figure (`requestReaderJump` with `figure:3` / `table:2`, read off the
label), **lit there by its label since v9.67.0** (`figureLabel`: "Fig.
12.4" → "Figure 12.4", dispatched by `openFigureInReader` through
`passagesLit` as the float an answer covers is lit, in the text and the
PDF view alike; a figure with no label, or one the view can't find, just
isn't lit). With no such thread it followed `link`, the arXiv page, until
v9.68.0: Patrick first didn't want a click on a figure to open a new thread,
then found that from the citation graph a figure in an answer or a lecture
should take you to its paper, as the answer's citations do. (In between,
an unclickable link with a tooltip was tried and taken back the same day.)
Now `openFigurePaper` opens the paper in a thread of its own **in the
exploration on screen**, never a new exploration (`openPaper`, which also
finds one already open under another id), then goes to the figure in its
Reader, lit. The figure carries the **provider** its paper id belongs to
(`provider`, Nova's answers; a lecture's figure falls back to the one in
use), so it opens under the right one after a switch; if the paper can't be
had, the arXiv page opens after all. **Cmd/Ctrl/Shift-click stays in the app too**
(v9.68.0; until then it was left to the browser, as a new tab): a tab would
only hold the PDF or the arXiv page, less than the Reader a click opens. **Lecture figures link too since
v9.68.0**: their beat figure carries `label`, `link` and `paper`
(`teacher/transcript/BeatList`'s `asAnswerFigure`), so a lecture's card
heads with the figure's own designation and leads where an answer's does.
**Lesson figures too since v9.83.0**: a lesson's paper figure linked only
its arXiv page until then, with no `paper`, so its label and credit opened
the abstract in a new tab (Patrick, 2026-12-20). The tutor's placed image
now carries `paper` and `provider` as an answer's figure does (the paper's
node id, or the course paper's arXiv id, which `openPaper` opens just the
same), and a figure saved without one whose link is an arXiv page has its
id read off the link (`arxivPaper`), so lessons written before open in the
Reader too.
The same `FigureLink` is the **"source" word on the figure's trace chip**
(`teacher/transcript/ChatMessage`), so chip and caption can't lead to
different places. Verified by `test/figures/FigCard.test.tsx` and
`test/figures/openFigure.test.ts` (and the
chip by `test/teacher/transcript/ChatMessage.test.tsx`).

**An image that won't load keeps its caption (v9.47.0).** Figure links are
not durable: a library figure is addressed by its source's id and its place
in the source's figure list (`/api/sources/<id>/figure/<n>`), so a source
removed from the Library, or removed and added again under a new id, leaves
every saved lesson and answer that showed its figures pointing at a 404.
Until then the browser drew its broken-image icon and the alt text (the
tutor's description), which read as a figure that was only words (Patrick,
2026-12-14). Now the image's `error` swaps it for a line saying why
(`missingReason`: a library figure's source is gone; anything else just
couldn't load) above the caption, which still leads to the source.
Since v9.56.0 a cited library or paper-PDF figure is **pinned** server-side
(`storage/figures.py`): new lessons and answers link `/api/figures/<sha256>`,
which outlives its source, so the fallback is for links saved before then
(and for a figure that couldn't be pinned).

## `Lightbox` — design decisions worth knowing

- **One prop shape serves very different callers.** `AnswerFigure`
  (`api/agents.ts`) has only `image`/`caption`/`title` required — `figure`,
  `index`, and `slot` are optional because the detail panel's paper figures
  have none of them (they're just a list in DOM order, not individually
  numbered/cited the way an agent's `show_figure` attachment is). The
  caption line renders `Figure N` only when `figure` is a number (or the
  `label` when there is one), and joins whatever combination of
  label/`title`/`caption`/`description` is actually present rather than
  assuming all of them.
- **The detail panel passes `title: null`.** Showing the paper's own title
  in its own lightbox would be redundant — you're already looking at its
  detail panel. The teacher's answer figures need it (they can be for *any*
  cited paper, not just the one you're looking at).
- **Each caller owns its own lightbox state.** `Teacher.tsx`,
  `graph/GraphExplorer.tsx`, `knowledge/KnowledgeNetwork.tsx` and
  `reader/Reader.tsx` (v8.37.0) each hold
  their own `useState<AnswerFigure | null>` and render their own
  `<Lightbox>` instance. Simpler than threading one shared instance through
  unrelated component trees for a view that's never open from two places at
  once. The knowledge network holds it outside its sliding lesson panel, so
  the panel's animation never becomes the fixed overlay's containing block.
- **Its label and credit are links (v9.68.0).** The same `FigureLink` the
  card uses, so the enlarged figure leads where the card does — the
  paper's Reader (in a thread of its own if need be), the library's
  viewer with the box lit, or the page —
  and `onFollow` closes the lightbox as it goes (the link stops the click
  reaching the overlay's own close). A figure with no `link` (the detail
  panel's) keeps them plain.
- **It is always rendered, and takes `null` when closed (v8.10.0).** That
  lets it fade out: `ui/usePresence` holds it mounted through the exit, and
  it keeps the last figure it showed, because the caller has already set its
  state to null by then. The Escape listener is attached only while a figure
  is open.

## Who uses it, and how/why

- **`teacher/transcript/ChatMessage.tsx`** — interleaves an answer's prose
  with the figures the researcher attached (`show_figure` /
  `show_source_figure`); `teacher/transcript/BeatList.tsx` shows a lecture
  beat's single figure in the same card. `teacher/Teacher.tsx` owns their
  lightbox.
- **`knowledge/KnowledgePanel.tsx`** (v8.24.0) — interleaves a lesson with
  its images, each described and credited; `knowledge/KnowledgeNetwork.tsx`
  owns their lightbox.
- **`graph/GraphExplorer.tsx`** — enlarges one of the selected paper's own
  figures (ar5iv), rendered in `detail/DetailPanel.tsx`.

## How it's verified

`test/figures/split.test.ts` covers the interleaver's edge cases;
`test/knowledge/KnowledgeNetwork.test.tsx` checks a lesson image lands right
after its paragraph with its description and linked credit. Click-to-enlarge
and Escape-to-close are browser-milestone items.
