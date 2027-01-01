# `src/knowledge`

The **knowledge network** (Phase 5b, v8.14.0), the second tool on a paper's
card home. It is a short course on what a reader needs to know before the
paper makes sense, drawn as an interactive **graph of ideas**. The paper sits
in the middle. Breaking any item down adds the **concepts** it needs as new
nodes. Papers are never nodes, and since v8.17.0 lessons don't cite them
either. The goal, in Patrick's words, is that the reader feels they are
*taking a short course on the paper's dependencies and prerequisites*.

```
knowledge/
  KnowledgeNetwork.tsx  — the tool: starts the course, expands items, wires it all
  KnowledgeGraph.tsx    — the 2D canvas (react-force-graph-2d, as the Citation Graph)
  KnowledgeControls.tsx — the folding course controls (sliders button, top-left)
  KnowledgeLegend.tsx   — node kinds, the edge, and node states (bottom-left)
                          (the find bar, bottom-right, is ../graph/controls/FindBar)
  KnowledgePanel.tsx    — the side panel: why it's needed, what it needs, the lesson
  LessonGrounding.tsx   — the line under a lesson built on your library (v9.76.0) or the paper (v10.27.0)
  StepLine.tsx          — what the tutor is doing, one line unfolding into every step (its own file since v10.40.3)
  LessonVideos.tsx      — the YouTube videos at a lesson's end, with a key (v10.40.0; the tutor's README has the flow)
  SelectionBar.tsx      — what to do with the picked nodes; folds to icons when narrow (v9.78.0)
  useFold.ts            — fold a row of buttons to icons when it doesn't fit, measured (v9.78.0)
  look.ts               — shared by the views: colours, sizes, labels, stable data, clicks
  pyramid.ts            — the pyramid's rows (Foundations or Tree), their order, and what the check-offs skip (v8.42.0)
  useRanking.ts         — has new concepts ranked, foundational to advanced (2026-12-30)
  cards.ts              — the pyramid's cards: layout, summary, lead-image cache (v9.79.0)
  bubbles.ts            — the Graph view's speech bubbles: geometry, fade, painting (v9.82.0)
  useLessons.ts         — lesson streaming that outlives the tool's mount
  openLesson.ts         — a request from Nova's chat to open a lesson here (v9.71.0)
  courseSelection.ts    — the picked concepts, readable by Nova's asking: its scope (v9.71.0)
  autoTutor.ts          — "Write lessons as items arrive": the switch, and what to write next
  model.ts              — the graph and the pure rules over it (no React, no store)
  assistant/            — the course assistant, docked beside the course (v8.25.0)
  knowledge.css
```

## How it got this shape (5b's browser reviews)

1. **A syllabus tree first**: an indented outline with a lesson pane, where a
   prerequisite reached twice showed as a "covered above" stub. Patrick: *a
   more visual and interactive knowledge graph network instead of a tree …
   there would be no hierarchy … all edges would simply point to that node.*
2. **A graph with paper and concept nodes**, plus 3D "just for kicks"
   (removed in v9.68.0, see "The views"). It
   was cluttered: a course bar over the canvas, labels everywhere, and a long
   title pill to get back to the cards.
3. **Concepts only, cleaned up** (2026-10-09). A paper bundles several ideas
   and sits at a different level from "Bellman equations", and the reader
   needs the ideas. So the graph holds the paper and concepts, and the paper's
   real references moved into the lessons as citations (removed again in
   v8.17.0: see Lessons). The controls fold
   into a sliders button like the Citation Graph's, a legend explains the
   colours, labels default to the neighbourhood in focus, and the way back to
   the cards is an ↑.

## The graph

- **One node per idea.** A node's id is its `nameKey` (the name with case,
  spacing and punctuation removed). When an expansion names something already
  on the map, it gets **another edge, not another node**. The tutor is sent
  the course's names so that it reuses them, which is what makes the keys
  match in practice.
- **One edge type, "`from` needs `to`"**, carrying the tutor's `why`, because
  the reason belongs to the pair: MDPs are needed by Q-learning for one reason
  and by policy iteration for another. The panel opens with where the
  item fits: each item that needs it, its name heading the reason. Until
  v8.17.0 each line read "*X* needs it: …", which Patrick found clunky.
- **No loops.** An edge whose prerequisite already (transitively) needs the
  item is dropped, so the course always has an order.
- **Context is the shortest route.** An item reachable several ways is
  explained to the tutor (`tutorPath`, `routeWhy`) along its most direct
  route from the paper.
- **Teaching order is a post-order walk** from the paper: each item after
  everything it needs, a shared concept once, the paper last. Among the
  things one item needs, the most foundational comes first (its `level`,
  2026-12-30; see "Ranked, foundational to advanced"). A known item
  counts as done and **prunes what it needs**. "Next lesson" is the next
  unchecked item in that order, wrapping round.
- **The saved shape is versioned** (`version: 3`). A course saved in any
  other shape (the tree, or the graph with paper nodes, both from early in
  5b) is started over rather than migrated: neither shipped.

## Breaking down by contents: sections (2026-12-27)

A paper's or book's first breakdown can be **its own table of contents**: its
chapters and sections, nested as the contents nest them, then a bottom
section's concepts below it. It is a way of breaking down, chosen **per
course** in the controls' **Break down by: Concepts | Contents**
(`KnowledgeControls`, 2026-12-28), not a view: Graph and Pyramid draw the
tree as they are. It started as a third "Contents view", modelled on
NotebookLM's mind map, until it was clear the pyramid already is that mind
map turned on its side (Patrick). For a day it was a tutor setting
(Settings ▸ Agents ▸ Tutor), until Patrick moved it to the graph: the
contents are free to read, so the choice is the course's, not the tutor's.

- **The first way: a paper by Concepts, a library source by Contents**
  (Patrick, 2026-12-28; `firstBy`). The request says which (`by`), and a
  document with no contents to read answers with concepts anyway; the
  course then knows (`hasContents: false`) and the switch goes.
- **Switching keeps both** (`withSwitched`, `knowledgeSwitched`): the course
  as it is is kept whole in `other` and the other way's shows in its place,
  the one kept from before with no call, or the first time the paper
  broken down that way (contents read for free; concepts from the
  server's cache when the course began with them, since `existing` and
  `path` are what the first breakdown sent: `paperAlone`). The paper is one
  item in both: its lesson and check-off go with it. A concept in both
  keeps what was learned of it in either (its lesson, its check-off), and
  one only the view going away holds waits in the archive, so a section's
  breakdown naming it brings it back as it was. `breakdownBy` reads an
  older course's way off its breakdown. "Break it down again" on the paper
  redoes the way on screen and leaves the other alone.
- **A card over the canvas while the paper breaks down** (`breakdownLabel`,
  2026-12-28, Patrick: switching to Concepts read as a pause, the paper's
  ring the only sign): "Breaking down *Playing Atari*…", "Reading its
  contents…", "Laying out the contents…", "Breaking it down by concepts…"
  or "Breaking it down again…", in the Citation Graph's `.overlay-card`,
  over a `.canvas-scrim` when a graph is already drawn under it. **Its ✕
  stops it** (Patrick, as the Citation Graph's build card's does): the
  request is aborted (`inFlight`), a switch or a redo leaves the course as
  it was, and a first breakdown waits on Try again rather than starting
  over on its own. The canvas is its own stacking context (`isolation`),
  so the scrim dims the canvas alone, never the ↑ over the tool.
  A long title starts its lines together beside the spinner and stops at two.
- **The canvas element outlives the course's arrival**: `KnowledgeNetwork`'s
  render before there is a course has the same outer structure as the one
  after, `FigureReturnContext.Provider` included. Without the provider there
  (v10.30.0 to v10.36.0) React rebuilt the canvas, the size observer kept
  watching the old one, and every new course was drawn 0×0, blank until
  reopened.
- **A switch fits the view again** (`KnowledgeGraph`, once, when the new
  course settles): the one-shot fit had already been spent, so a handful of
  concepts sat as a speck in a view sized for a hundred sections.

- **One breakdown lays out the whole tree** (`withContents`,
  `knowledgeContents`): the server answers the paper's breakdown with
  `sections` (`ContentsPart`s, read from the contents, no model call), and
  the paper's breakdown is its top parts, each part with parts inside it is
  broken down into those, and a bottom section is left unexpanded. Patrick
  asked for the tree already open, "so as to not waste tokens". A document
  with no contents to read answers with concepts, as before.
- **A section is a kind of its own** (`kind: 'section'`, `node.section` its
  ref, level and pages), drawn amber, a chapter larger than its sections,
  green once known. **Its id is its ref** (`SECTION_PREFIX` + `pdf:<n>` or
  the render's section id, `childId`), never `nameKey`: two chapters'
  sections can share a title (Sutton & Barto has two "Incremental
  Implementation"s), and a chapter called "Dynamic Programming" is not the
  concept. A breakdown child carries `section` to say so, which is all the
  delete, restore and archive rules need: a section comes back as a concept
  does, a level at a time.
- **A bottom section breaks down into its concepts**, grounded in its own
  text: `breakdownGrounding` sends its ref and the course's paper ids, and
  the server reads its pages. Its concepts join the course like any others,
  one node however they're reached. Section titles stay out of the names
  the tutor reuses (`courseNames`).
- **Teaching order is book order for free.** Sections keep the contents'
  order as siblings, so the post-order walk teaches a section's concepts,
  then the section, then the next section, the chapter after its sections.
- **A section's lesson is a summary of it** (v10.38.0, Patrick): the
  summarizer reads the whole section, however long, and shows the figures
  that appear in it, searching for none, so it comes quickly and there is no
  Quick response to offer. **Have the tutor teach it**, in the lesson's ⋮
  menu, replaces the summary with the tutor's lesson, and **Summarize it
  instead** goes back (`KnowledgeNode.writer`, `knowledgeWriterChosen`).
  Neither asks past the server's cache, so going back to one already written
  is no call; Rewrite does, and keeps the writer. The offer on an unwritten
  section reads "Summarize this section".
- **It reads its own text** (stage 2): `useLessons` sends its ref and the
  server reads the section (the tutor a PDF part's first pages, offering the
  paper's own figures as the paper's lesson does). The line under it names the document and the
  place, "grounded in *Attention Is All You Need*, §3.2.1" or "… *Reinforcement
  Learning*, pp. 47–68" (`LessonGrounding`, `grounding.place`), and opens the
  Reader there with Back to Knowledge Graph (`readerPlaceOf`: a render
  section in the text view, a PDF part at its first page). Patrick: a
  paper's sub-nodes were never grounded, only its seed node. Back to
  Knowledge Graph shows where the link landed the page, not Back to top,
  until the reader scrolls (`tools/ScrollNav`'s `scrolledAway`). The move
  to the Reader is the thread's own (`useToolNav`): a library source's
  thread isn't the active one, and the workspace's `openTool` opened the
  exploration's Reader, so a book's line never got its way back.
- **Written as they arrive when that is on** (v10.38.0, Patrick; sections
  were left out until then). A book's contents arrive a hundred at a time,
  so while the course shows by its contents with the switch on and sections
  still to write (`sectionsToWrite`), **a yellow warning card in the
  graph's bottom-right corner** says the entire contents will have its
  lessons written, how many are to go, and offers **Turn it off**. It is
  Frontier's caveat card (`ui/CaveatCard`). Closed, it stays closed until
  the next switch to Contents.

## Syntheses: combining concepts (v8.23.0)

Patrick's picture was a pyramid: the paper on top, foundations at the
bottom, and between them a layer that **puts the knowledge together**. A
**synthesis** is that layer, one group at a time: several concepts brought
together toward the item they build toward, with a lesson on how they
combine. The design was parked in the OnePager on 2026-10-13 and settled on
2026-10-14. The code uses the reader's word throughout (`kind:
'synthesis'`, `synthesis:` ids, `/api/knowledge/synthesis`,
`withSynthesis` …). It was Patrick's pick at the first browser round over
"big picture", "keystone" and "connection" ("bridge" was out: the OnePager
has a "Bridge two topics" phase).

- **Made by choice, then part of the plan.** A synthesis is **not an
  edge**: it holds its `members` and its `toward` target, and
  `synthesisLinks` draws its lines (to each member, and from the target), so
  `tutorPath` and the breakdowns never see it. But once made it **is a
  lesson in the plan** (Patrick, at the last round: Next lesson should land
  on them): `courseOrder` teaches it after everything it combines and just
  before the item it builds toward, an inner synthesis before one holding
  it, and it counts in `progress`; one building toward a known item is
  pruned with what that item needs. Until then syntheses stayed out of the
  order entirely (Patrick: "we are way too strict about the teaching order
  here … it's not required or anything"), which left Next lesson walking
  past them. It can't be broken down; its panel's kicker says "Synthesis"
  (it said "· optional" too for one round, which Patrick dropped). **It
  checks off like a concept** (Patrick, the second round): the panel's
  Known button and "✓ I know these" both reach it, it turns green, the
  kicker animates to "Known Synthesis" as it does to "Known Concept", and
  the course skips it.
- **Overlap is fine.** A concept can be in several syntheses, the way a
  shared prerequisite already has several edges in. Calculus under both
  supervised learning and deep learning is a shared prerequisite, not a
  cycle; it was only the stacked-boxes picture that had to draw it twice.
- **Made by the reader** (this release): select two or more concepts
  (shift-click, alt-drag) and **◆ Synthesize** on the selection bar.
  The target is `synthesisTarget`, the deepest item that needs every member,
  directly or not (concepts meeting under Q-learning build toward
  Q-learning, not the paper). The tutor names the group
  (`POST /api/knowledge/synthesis`), the synthesis is added (`knowledgeSynthesized`,
  `withSynthesis`) and opens, and its lesson streams from
  `POST /api/knowledge/synthesis/lesson` (`useLessons`). Synthesizing the same concepts
  again opens the one already made (`findSynthesis`).
- **Syntheses build on each other** (Patrick, at the first browser round): a
  member can be a concept or another synthesis, never the paper (`synthesizable`),
  so the middle layer can stack the way the pyramid's does. A synthesis among
  the members counts as the concepts underneath it for the target
  (`conceptsOf`), and `withSynthesis` drops any member that already holds the
  new synthesis, so none ever contains itself (only reusing a name could try).
- **No redundant groups** (Patrick): a pick already inside another pick,
  however deep (a synthesis with one of its own concepts, or with a
  synthesis it holds), or one another pick already builds on through the
  course's own "needs" edges (stochastic gradient descent with the sample
  averages it needs, the browser case that showed the first rule was too
  narrow; for a synthesis, through the concepts underneath it), says
  nothing new and muddles the tutor's brief. `redundancy` finds such a pair
  (`how`: `includes` or `needs`); **◆ Synthesize** is then disabled, its
  tooltip saying "already includes" or "already builds on", and
  `withSynthesis` drops the inner one anyway. A concept two picks merely share
  doesn't count: overlapping syntheses can still be synthesized.
- **Deletable**, like any item (see "Deleting, and bringing back" below):
  one that held it loses that member, and one left with fewer than two goes
  too, and so on up, since a synthesis of one thing says nothing. No
  confirmation: remaking one is a cached call, so it costs nothing to undo
  by hand.
- **The course keeps a tree** (`hierarchyForce`, `look.ts`, both views).
  Patrick asked for "a more hierarchical tree-like structure", with the
  more abstract syntheses nearer their parent, without waiting for the
  pyramid view. Two pulls on top of the charge and links. **Rings:** each
  item is drawn to the ring at its depth around the paper (`courseDepths`,
  the fewest "needs" steps; `LEVEL_GAP` 70 apart, `LEVEL_STRENGTH` 0.25), so
  what an item needs sits outside it. **Syntheses beside their parent:** a
  synthesis is drawn (`SYNTHESIS_STRENGTH` 0.3) to a spot just outside the
  item it builds toward, on its members' side, `SYNTHESIS_REACH` (0.6)
  level gaps out divided by its height (`synthesisHeight`: 1 for plain
  concepts, one more per level of synthesis inside), so the more abstract,
  the nearer its parent, be that the paper, a concept or a synthesis. The
  spot alone was too soft: the charge of the items around a synthesis
  pushed it about two ring gaps out (Patrick: "the diamond isn't close to
  the parent"). So its line to its parent is also a short, full-strength
  spring of that same length (`useHierarchyForce` sets every link's length
  and pull). The spring holds the distance and the spot picks the side. Its
  lines to its members pull at `MEMBER_LINK_STRENGTH` 0.03, so they don't drag
  it back out among them; every other link keeps d3's own strength at
  `LINK_DISTANCE` 48. In a headless run of a three-level course, the gap
  between a synthesis and its parent went from 92 to 53 against a 42
  target. The first
  cut (a spot 60% of the way from the members to the target) left a
  synthesis of deep concepts far out among them, and nothing ordered the
  concepts at all. The constants are eyeballed layout, not fitted: tune
  them in the browser.
- **The tutor's suggested syntheses** were planned as this feature's second
  half and moved to the Knowledge Graph assistant ticket instead (the
  OnePager, Phase 5's follow-ups): an assistant needs a synthesis-making
  tool anyway, so a separate button would be a second path to one thing.
  The assistant shipped in v8.25.0 without that tool (`assistant/`); it is
  still to come.
- **Its id carries `SYNTHESIS_PREFIX`** (`synthesis:`), so a synthesis named like a concept
  never collides with it, and `courseNames` leaves syntheses out so the tutor
  doesn't reuse their names for concepts. The saved shape stays `version: 3`:
  the new fields are optional, and a course without syntheses is unchanged.
- **The look:** a teal diamond (`KNOWLEDGE_COLOR.synthesis`, a hue nothing else
  uses; green once known) with dashed teal lines (`SYNTHESIS_EDGE`); a
  legend entry once the course has one.

## The pyramid (v8.42.0)

A second view beside 2D (the controls' **Pyramid**; a third until 3D went in
v9.68.0), and the ticket
that Patrick's 2026-10-13 picture of a pyramid left open: the paper on top,
foundations along the bottom, the syntheses between them. Reframed on
2026-10-20, it is about **what the reader knows**: the layout is how that gets
drawn. Settled with Patrick on 2026-10-23: a view of its own (not a mode of
the force view), the whole course drawn with the gap standing out, and rows
by height above the foundations.

- **Two orders, a switch in the controls (v9.94.0)**: `PyramidOrder`,
  the controls' **Order** row (Foundations / Tree), remembered per browser
  (`ca.knowledgePyramidOrder`), Foundations by default. The raise below made
  the pyramid a tree shaped by the graph, so a concept with no prerequisites
  could sit high up beside the one thing that uses it, and a row no longer
  said how foundational a concept is. Patrick (2026-12-21) wanted both:
  **Foundations** is the first pass alone, **Tree** both passes. The graph
  is keyed by the order too, so a switch mounts a fresh engine and fits it.
- **By Contents it is always the Tree** (v10.40.2), its Order row gone and
  the remembered order kept for Concepts. A chapter's line to a section means
  "contains", not "depends on": in Foundations every section not broken down
  read as Foundational and a chapter with many levels as Advanced.
- **What isn't settled says so** (`unsettled`, v10.40.2). A row is the longest
  chain beneath an item *on the graph so far*, so a concept not broken down
  sits on the bottom row however advanced it is. Since 2026-12-30 that is only
  true of a concept with no `level` yet (being ranked, or no model to rank
  it), so the mark and its legend entry show only then. In the Foundations order its
  card's bottom edge is dashed (`traceOpenCard`), with a legend entry; broken
  down, it moves up or stays, a foundation after all. Never one the reader
  knows. Not in the Tree or the Graph, whose rows claim nothing.
- **Ranked, foundational to advanced** (2026-12-30, Patrick: building
  intuition from baby steps was the pyramid's original point). When a
  breakdown lands, `useRanking` sends the course's titles and links to the
  `ranker` agent (its README has the trial and the decisions), and
  `knowledgeRanked` saves a `level` of 1 to 5 on each concept (`rankingOf`,
  `withLevels`). In the Foundations order a concept starts on its level's row;
  **the links win**, raising it over anything it needs, and empty rows close
  up. The Tree ignores levels, and a course by Contents is never ranked. It
  asks only while a concept has no level, so a course from before is ranked
  once when opened. It waits for breakdowns in flight, and for a tour, which
  must never cost anything. While it runs, a toast in the window's corner
  says so (`trackWork`, `ui/opening.ts`), in every view, since Next lesson
  follows the levels too. A failure says so there for a few seconds, points
  to the logs, and is not retried until the
  course changes or is opened again.
- **The depth arrow** (`.knowledge-depth` in `KnowledgeNetwork`, v9.94.0):
  in the Foundations order only, since only there do rows mean depth, with a
  tooltip on its labels saying how to read it (v10.40.2). A
  fixed arrow down the canvas's left edge, centred under the controls'
  button and running from just below it to just above the legend, its head
  at the top, labelled along it like a chart's axis: "Foundational" at the
  bottom, "Advanced" at the top. Plain CSS over the canvas, not painted on
  it: a first cut drew it in graph units beside the pyramid and slid it onto
  the edge when zoomed in, and Patrick (at the browser round) wanted it
  never to shrink or move. Head and shaft meet without overlapping, so no
  seam shows through the translucency.
- **Rows by height above the foundations, then raised** (`pyramidRows`).
  First every item that needs nothing goes on the bottom row, and every
  other item one row above the highest thing beneath it (`beneath`: what it
  needs, plus the syntheses building toward it; a synthesis's members). So a
  shared prerequisite is drawn once at its natural level, and a synthesis
  lands between what it combines and what it builds toward. Then, top down,
  in the Tree order, each item **rises to sit just under the lowest item that needs it**
  (Patrick, at the first browser round; the only order until v9.94.0): a foundation needed only near the
  top had sat on the bottom row, its line running straight through the item
  between. Nothing sinks, so what an item needs stays below it. The force
  view's rings count the other way (`courseDepths`, fewest steps down from
  the paper). The paper is always the top row, alone.
- **Long lines curve** (`pyramidCurve`, `PYRAMID_CURVE`): in Foundations a
  foundation needed near the top spans every row between; in the Tree an
  item needed both low and high must stay low; so a line can still span several rows;
  it bends rather than run straight through what stands between.
- **Rows ordered so lines don't cross** (`pyramidLayout`): alphabetical
  first, then a few barycentre sweeps, down and back up, sorting each row by
  the mean x of its neighbours on the row just placed, the standard layered
  graph drawing step. Rows are centred under the paper, `COLUMN_GAP` apart,
  `ROW_GAP` between them. Since v9.79.0 both come from the cards: a card's
  width and a margin, the tallest card and room for the lines.
- **Each item is a card** (v9.79.0, Patrick; `cards.ts`, `paintCard` in
  `KnowledgeGraph`): a rounded card washed in the item's colour (violet,
  green, teal…) and outlined in it, with a written lesson's lead image
  across the top (its first image for a lesson from before leads), its title
  and a one-line summary. The summary is the tutor's own plain sentence
  (`summary`, written with the lesson since v9.79.0), or for a lesson
  written before, its opening sentence unless that holds LaTeX the canvas
  can't render. An item whose lesson isn't written is its title alone
  (Patrick). A summary past three lines is cut with an ellipsis and a
  expand mark at the card's bottom-right (`onToggle`, `paintResize`: two
  chevrons pointing out on the y = -x diagonal, in to collapse; Patrick) grows that
  card to the whole summary and back, easing between the two (`grownBy`,
  `partGrown`; 2026-12-30, Patrick), its lines and arrows following its edge; the click never opens the item, and the growth is the
  moment's, never saved. Zoomed out past reading (the summary under
  `READABLE_PX` on screen, 5px) a card drops its summary and
  shrinks to its image and title (`heightAt`; 2026-12-30, Patrick: to its
  title alone before, and the pictures went with it). Its
  half-height at the current zoom is its `nodeVal` (the zoom kept from
  `onZoom`), so lines from the rows above and below end on its edge with
  their arrows. An expanded card may reach over its neighbours until
  folded: rows are spaced for the folded size. The open, picked and
  answered marks are its outline; the busy dashes ring it, as a disc's.
  Lead images load once (`cardImage`) and the canvas paints again as each
  lands. The Graph view keeps its discs, with speech bubbles since v9.82.0
  (below).

## Speech bubbles on the Graph view (v9.82.0)

Patrick's sketch, filed when the pyramid got its cards: on the Graph view a
node whose lesson has a picture wears a small speech bubble above and to
its right, the lesson's lead picture inside (`lessonLead`, shared with the
cards: the lead, or a lesson from before leads its first), its tail
pointing down-left to the disc (`bubbles.ts`). Patrick's choices: the
picture alone (the title stays the label under the disc), always up and
right.

- **How many: up to seven in view** (Patrick, after the first cut put one on
  every node: "a lot of clutter"; more zoomed in, fewer zoomed out). In the
  default **Auto** mode `placeBubbles` shows at most seven
  (`BUBBLE_LIMIT`: Patrick's first number was five, then ten, then seven
  once tried) among the bubbles in view, besides the live ones, in order of
  importance, leaving out any that would overlap one already placed. Zoomed
  out on the whole course, only the seven that matter most; zoomed in on a
  few nodes, every one of them. A fixed seven is a stopgap: how many should
  show depends on the course's size as well as the zoom, and the ones shown
  should spread evenly over the graph, which is the follow-up ticket's. A second cut let the
  room alone decide (overlap only), and in practice it barely thinned
  anything: a course has space for a bubble on nearly every node, and that
  was the clutter.
- **What counts as important** (Patrick's hunch, made measurable): what the
  reader is doing first (the open, hovered, picked and Nova-lit items),
  then a bubble already showing (it keeps its place, so the settling graph
  doesn't make them flicker), then what isn't checked off, then how much of
  the course rests on the item (`courseWeights`: how many items need it,
  directly or through others, so a foundation outranks a leaf).
- **Each fades in and out** (`BUBBLE_FADE_MS`, 180ms) rather than popping,
  a frame asked for while any fade is under way since the canvas otherwise
  pauses. On top, all of them fade out as the view zooms far out
  (`bubbleAlpha`: whole at 38px wide on screen, gone under 22px).
- **The Image bubbles row** in the course controls, on the Graph view only:
  **Auto** (the default), **All** (every one, the first cut) or **None**,
  remembered per browser (`ca.knowledgeBubbles`). Named "Image bubbles"
  rather than the vaguer "Pictures" (Patrick). A count field under Auto
  ("At most [10] in view", 1 to 25) was built and taken back out: All and
  None already cover the ends, and no one number suits every course.
  Named Auto, not Fit: the
  controls' Fit already fits the course in view. No choice of ranking
  (Patrick's settings preferences: automatic defaults over explicit
  choices); if Auto ranks wrong, the ranking changes.
- **Painted last** (`onRenderFramePost`): the node pass collects each
  bubble as it draws its disc, and the frame places and paints them after
  every node and line, so none hides under a neighbour. A dimmed or skipped
  node's bubble dims with it; its outline is the node's colour.
- **A fixed size in graph units** (40×30), so it grows and shrinks with the
  view like the discs; the picture is cover-fit inside.
- **Only once its picture has loaded** (the cards' image cache,
  `cardImage`, repaints as it lands): until then the node is no candidate,
  so a lesson whose image link is dead never shows an empty bubble, nor
  takes one of Auto's places (Patrick).
- **Not a target**: a click lands on what is under the bubble.

## Hiding, deleting, and bringing back (v8.23.0, split in v8.26.0)

Patrick: a delete for every node, never the paper, with a breakdown able to
bring a deleted concept back. Since v8.26.0 that undoable delete is called
**Hide** (Patrick; "Remove" for one round), and **Delete permanently** is
the one that forgets: unhiding is all-or-nothing, so without it a junk
concept came back with every unhide. The rule for asking first: **confirm
only what can't be undone** (Delete permanently, Break it down again, both
red in the menu), never Hide, so a confirmation means something when it
appears.

- **What goes** (`withoutItems`, `knowledgeDeleted`): the picked items, then
  every concept the paper no longer reaches by "needs" edges, then each
  synthesis left with fewer than two members or without the item it builds
  toward, until nothing changes. "Its children go too" means *what only it
  needed*: the course is a graph, so a prerequisite another item still needs
  stays. Deleted items leave the known list, and an open one's panel closes.
- **Where**: the panel's ⋮ **Hide** (any item but the paper), and the
  selection bar's **Hide** for several at once (shift-click, alt-drag or
  the find's Enter), with the **Delete**/Backspace key as its shortcut
  outside a text field: a shortcut does the undoable thing. It is disabled
  with only the paper picked, and the paper is skipped otherwise (and drops
  out of the selection). Since v9.78.0 (Patrick) a selection's Hide **keeps
  the whole bar and the selection**: "2 hidden", with Hide become
  **Unhide** (the eye open). `hiddenBetween` records what that Hide took;
  `withUnhidden` / `knowledgeUnhidden` put exactly that back (items as they
  were, their lines and check-offs, out of the archive), leaving whatever
  changed since alone, and the bar stays with them still picked. The bar's
  other actions work on the hidden picks **behind the scenes**
  (`withHiddenChange` / `knowledgeHiddenChanged`, `changeHidden` in
  `KnowledgeNetwork`): bring back, check off or synthesize, hide again, so
  Unhide returns it all, a synthesis of them included. Stop works as ever,
  and a lesson that finishes while hidden lands on its archived copy
  (`knowledgeLessonWritten`). The bar reads a hidden selection as if it were
  back (`course` in `KnowledgeNetwork`). A hidden selection ends only with
  Esc (or ✕) or a click on another node, a double-click on what needed them
  included; picking another replaces it. It is no scope for Nova: only
  nodes on the course are mirrored to `courseSelection`. The panel's Hide,
  with nothing selected, still leaves a timed note where the bar was ("Hid
  it. Double-click what needed it to bring it back."). No confirmation,
  since nothing is lost.
- **Delete permanently** (`withForgotten`, `knowledgeForgotten`, v8.26.0):
  the panel's ⋮ only, one item at a time, after a confirmation. It hides
  the item as above, then forgets it: it leaves every remembered
  `breakdown` naming it, on the course and in the archive, and its own
  archived copy goes, which takes the way back for what went with it too.
  A later breakdown that names it again brings it back new, with no lesson.
  A synthesis is never archived, so its removal was already for good: it
  has only **Delete…**, behind the same confirmation.
- **Bringing it back costs nothing, and it comes back as it was.** A
  broken-down item keeps what its breakdown gave (`breakdown`, the tutor's
  `{name, why}` list), so the prerequisites since deleted are known
  (`missingChildren`). While there are any, its **node wears a red count**
  on its top-right, like a notification's on its icon (`hiddenCounts`,
  `badgeText`, "9+" past nine), and its ⋮ menu offers **"Unhide
  *n* children"** (v8.26.0; "+ Break it down" with a count badge before), its
  tooltip naming them. That, or a **double-click on the node**, brings them
  back (`withRestored`,
  `knowledgeRestored`) with no call. Deleted concepts wait in the course's
  `archive`, so one that returns, by a restore or by *any* breakdown naming
  it, comes back as it was (`revived`): violet with its lesson if it had one
  (Patrick: an explored one shouldn't come back grey), green if it was
  known, and broken down, linked again to what of its breakdown is still on
  the course, the rest behind its own count. So a deleted subtree comes back
  one level at a time. A course from before v8.23.0 has no `breakdown` yet;
  the first deletion fills it in from the edges still there (`remembered`).
- **A brand-new concept can arrive known too** (Memory's stage 2,
  2026-12-31, `already_known` on the tutor's child): the tutor
  judges, as it writes a breakdown, which concepts an item in Memory covers,
  in whatever words, and `created`/`revived` check those straight
  off, the same as an archived item's `wasKnown` would — the reader need not
  learn the same idea twice under two courses. A breakdown cached before
  Memory gained an item is marked only where the names are the same.
- **"Break it down again"** (`withBreakdownAgain`): a breakdown the reader
  doesn't like gets one fresh try, **a clean slate for its whole branch**
  (Patrick). Everything below the item leaves the course, except what
  something outside the branch still needs (the delete rule), and the new
  breakdown's concepts start new, even ones the tutor names again: not
  revived from the archive, and marked `freshLesson`, so each lesson is
  written past the server's cache when next asked for (the item's own at
  once, when it had one and is open),
  with its "How it fits in" card. Check-offs survive. Breaking a new concept
  down again uses the server's cached breakdown, so a level the reader liked
  comes back free. The first cut kept the subtree of any concept the new
  breakdown repeated, which left a grey, rewritten parent over violet
  children with lessons written for the old one. That was
  the point of a redo for Patrick, more than new concepts. The tutor isn't
  told to change the concepts: the same breakdown is a fine answer, and a
  redo stays reproducible (one round showed it the previous breakdown and
  asked for a different one; Patrick turned it down). It is the breakdown
  button's third state, once nothing is missing (it was a small link above
  the lesson for one round, which Patrick couldn't find), and since v8.26.0
  it lives in the panel's ⋮ menu with the restore. The request carries `fresh`, so the server
  skips its cached answer and replaces it. The new prerequisites attach
  before the old edges go, so one the new breakdown repeats keeps its lesson,
  check-off and subtree, and whatever only the old one held up leaves. It is
  one call, on purpose. It asks first, in a small
  confirmation dropping from the header's menu (`lesson-confirm`, the settings
  page's danger red): on the **paper** since v8.23.0, since a fresh paper
  breakdown replaces the course's whole top level, and on every item since
  v8.26.0 (Patrick: a concept's redo takes its whole branch with it). The alternative was the settings page's cache clear,
  which wipes every graph, search and lesson to redo one breakdown. **No
  TTL** on breakdowns (Patrick's call): unlike the citation graph's data,
  they don't go stale, and an expiry would only make a restore bill again
  and bring back different concepts.

## The views

- **Click** opens the item's lesson in the side panel and **centres it in
  view** (v8.17.0; so do Next lesson and the panel's links) with a pan. The request carries a `seq`, so Next lesson or a
  panel link to the open item re-centres it after a pan. **A slower second
  click on the open node closes it** (v8.23.0, Patrick, as on the citation
  graph), letting go of its focus; until then it re-centred the node. To keep
  the double-click breakdown, `useNodeClicks` waits out the 350 ms
  double-click window before closing, so a quick second click still breaks
  the item down. **Double-click**, the
  citation graph's re-seed gesture, breaks it down; so does the panel's
  "+ Break it down" button, in the panel's footer beside "Next lesson ›"
  (v8.17.0; it sat above the lesson before) until the item is broken down,
  then in its ⋮ menu (v8.26.0). A click on empty canvas leaves
  the panel open (v8.23.0, Patrick: it closed the panel until then, which
  lost the lesson to a stray click while panning); ✕ closes it, and so
  does **Esc, in two steps as on the citation graph** (v8.23.0): the first
  press drops a selection or a find, the next closes the panel. It runs
  through the citation graph's `useEscapeClear`, which skips form controls,
  so Esc typed in the find box only clears the box (the window listener it
  replaced also dropped the selection then).
- **Select several to check off at once** (v8.17.0), with the citation
  graph's own gestures: **shift-click** toggles a node, and an **alt-drag**
  box adds every node inside it (`ui/useBoxSelect`, the gesture the citation
  graph's `useMarquee` is built on; an alt-click on empty canvas clears).
  Picked nodes' outlines turn the selection blue. The
  panel's own **Known** toggle sits in its header since v8.26.0 (Patrick:
  the footer's "🤔 Unknown / 💡 Known" button, v8.23.0, said again what the
  kicker says, and a switch in small caps before that): captionless, a
  faded 🤔 that becomes a lit 💡 (`aria-label` "Known" with `aria-pressed`;
  its tooltip states the state, Patrick's words: "Unknown or unfamiliar
  concept; lesson will not be skipped" / "Known or familiar concept; lesson
  will be skipped", the noun following the item's kind). Pressing it pops the bulb in
  with a short glow (`known-bulb`), and taking it back fades the 🤔 in from
  below (`unknown-rise`), each only on the click, not on opening an item,
  and both off under reduced motion. Pressing it
  animates the kicker in CSS alone: "Known" widens to push "Concept" right
  and then rises in, and switching off reverses it (`.kicker-known`). The panel no longer
  lists what an item needs (a "Needs" row of chips until v8.17.0): the
  graph's arrows show that, labelled "Depends on" in the legend. A bar
  floating just above the legend's row offers **✓ I know these**
  (`knowledgeKnownSet`; the bar stays after it since v9.78.0, Patrick, so it
  flips to Not known in place), or **Not known** when every picked node is already
  known, and ✕ to clear; Esc clears too. Since v9.78.0 (Patrick: "really
  cluttered", five pills sitting on the legend in a see-through fill and
  running under the lesson panel) it lives inside `.knowledge-footer` and
  rises off that row's top, so a legend wrapped to two lines lifts it too.
  It's opaque, never wider than the canvas, and orders its actions: the
  two it is for (✓ I know these, ◆ Synthesize) first, then **Rewrite**
  (v9.83.0, the ⋮ menu's pencil), **■ Stop**, **Unpin** (v10.37.0, only
  with a pinned node picked) and **Hide** (the menu's
  crossed-out eye), and Clear a small ✕. Stop and Hide were quiet word
  marks until v9.83.0, when Patrick found them another font and size
  beside the pills: every action is now a pill of one size, each in its own
  ink (`--mark-ink`: accent, teal, gold `--seed-ref`, red `--stop-ink`,
  grey `--muted`), and a click leaves no focus ring (the keyboard's shows).
  **Counts are badges, never words** (v9.83.0, Patrick, after "Rewrite 3"
  and "Stop 2"): a pill carries a small round badge in its ink saying how
  many it acts on, **only when that's fewer than the selection**, which
  the bar's own count already says. So five picked with three known reads
  **✓ I know these ②**, the two it will check off (before, nothing said it
  would change only two); Rewrite counts the written ones, Stop those
  writing or queued, Hide all but the paper, Synthesize the concepts and
  syntheses. A pill's accessible name carries it too ("Stop, 2 of 3").
  A mixed known/unknown selection stays one action, not a split pair: it
  checks off the rest, then turns to Not known for them all. `SelectionBar` folds to its icons when it doesn't fit, each
  named in its tooltip and accessible name. That's measured, not a
  breakpoint (a first cut guessed 560px and still clipped): on any change
  of canvas width or contents it lays out in full before paint and folds if
  that overflows its row; folded and still too wide, it wraps. The selection is component state, never saved: it's a gesture,
  not part of the course. Each view hands the box a `KnowledgeEngine`
  (`engineRef`) that hit-tests its own nodes on screen.
- **The panel scrolls inside itself** (`.knowledge-panel-scroll`, v8.23.0).
  The panel element used to be the scroller, and the resize handle, sized
  and placed against it, scrolled away with the lesson, so it could only be
  grabbed in the first screenful (Patrick). Now the handle and the ✕ sit on
  the still panel, and the lesson and its sticky footer scroll inside.
- **Header and footer** (v8.26.0, Patrick). The header (`.lesson-head`,
  v10.4.0) is a row of its own above the scroller, the kicker on the left
  and the tools on the right, so the lesson scrolls beneath it; until then
  the tools floated over the lesson's text as it scrolled (Patrick), and a
  hairline now marks the edge once it has. Its right holds
  four captionless tools in a row (`.lesson-tools`): the **pin** (v10.37.1,
  Patrick: as on the citation graph; `ui/PinButton`, shared with its detail
  panel, in place of a day's "Unpin this node" in the menu), Known, a **⋮ menu**
  and ✕. The menu (the rail's session-menu styles and scrim, closed when
  another item opens) holds the occasional actions: Rewrite this lesson,
  then what shows, "Hide this node" and "Unhide *n* children", then
  what can't be undone, "Break it down again…" and "Delete
  permanently…", with a rule between the three groups (Patrick's grouping),
  each entry led by a line icon of one size and weight in a fixed column
  (`MenuIcon`; mixed glyphs and emoji before, which sat at different sizes
  and pushed the words out of line).
  A "…" marks an entry that asks first, and those two are red; Unhide and
  Break it down again are separate entries since v8.26.0 (one button's
  states before, so a redo was out of reach while anything was hidden). The footer is one row (two rows of four equal
  pills before, which cost the lesson about 180px and gave Delete Known's
  weight): what an Expand just did on the left (`.lesson-note`), then a
  first "+ Break it down" and **Next lesson ›**, wrapping only when the
  panel is too narrow for both. The old 2×2 grid below 440px went with it.
  On the dark theme a lesson image's white ground is dimmed a little
  (`brightness(0.86)`, full on hover) so a diagram doesn't glare.
- **Connections** (v8.23.0, Patrick; "Where it fits" for a round, and a
  bordered list of reasons before that): the item's *immediate* links, in a
  card whose caret header folds it away with `ui/Fold`. Folded, it is only
  its header, a line of counts ("Builds toward 1 · Combines 3") with no
  card around it (v8.26.0; a full-width card reading "CONNECTIONS" before). It starts open,
  and the choice is remembered per browser (`ca.knowledgeFitOpen`, the old
  name kept so the choice survives). "Taxonomy" was Patrick's first name
  for it, passed over because a taxonomy sorts things into kinds, and these
  are dependencies. Its sections (`connectionsOf`, empty ones left out),
  their counts in the header line:
  **Builds toward** and **Combines**, the same two for every kind
  (Patrick; "Required for" and "Depends on" for a concept, for one round):
  for a concept or the paper, what needs it and what it needs; for a
  synthesis, its parent and its members.

  Each row is one line: a dot in the node's own colour (`nodeLook`, a
  diamond for a synthesis), its name as a link that opens it, and a ✓ when
  known. No reasons: a tutor reason folded under each row's caret for one
  round, but the lesson's "How it fits in" card (see Lessons) says it
  better. Hovering a row lights its node on the 2D graph like a hover
  (`pointedId`), everything else dimming, but only that node and the open
  item, with the edge between them: a hover on the canvas lights the
  hovered item's whole neighbourhood, which from the card buried the one
  item being pointed at (Patrick). A selection-blue ring stood in for one
  round, and Patrick preferred the hover's own look.
  A section scrolls past about five rows, so a concept many items share
  can't push the lesson off screen. A tree to explore in place (Patrick's
  sketch) was left to the pyramid view's ticket: the card stays one level
  deep.
- **Colours:** gold for the paper, violet for a concept. **States**
  (`nodeLook`, v8.17.0): **green** once known, and a concept is **grey**
  until it has been explored (its lesson written, or broken down; opening it
  isn't enough since v10.38.0, when it may only be offered its lesson),
  violet after (a written lesson counts since v9.50.0, Patrick: with lessons
  written as items arrive, violet is how you see which are ready), and grey again while its lesson waits to be rewritten after a
  "Break it down again" (`freshLesson`, v8.23.0, Patrick), even when the
  tutor landed on the same breakdown, until it is written. **Outlines follow the citation graph**, on the node's own edge: a
  thin black line on every node (`--node-outline`), the canvas's hard ink on
  the open one (white on dark, near-black on light), and the selection blue
  on picked ones. While a breakdown is in flight, or a lesson is being
  written, moving dashes circle the node, on a ring of their own just
  outside the outline in the soft ring ink (`ink.soft`). Until v9.78.0 they
  were the outline, in the selection blue, so picking a node being written
  changed nothing you could see (Patrick); now the two read apart. On the way here v8.17.0 tried, and dropped, a grey/black "explored" outline,
  a cyan halo round picked nodes, and a separate blue ring for the open one.
  Before it, an opened item was grey and a known one grey with a ✓; and a
  dashed ring meant "more to break down", dropped because it was nearly
  always true: the tutor can keep breaking anything down. The legend
  (`KnowledgeLegend`) lists Paper, Concept, Depends on, Known and New; the
  outlines need no entry; squeezed onto another line by the find bar or a
  docked panel, it eases there (`ui/useSmoothWrap`, 2026-12-18). The panel's kicker takes its node's colour ("Paper"
  gold, "Concept" violet, and "Known concept" / "Known paper" green once
  known), through theme tokens deepened for the light panel.
- **Focus, as on the citation graph** (v8.23.0, Patrick: "the same
  hover/focus/dim logic and functionality"). `KnowledgeNetwork` works out
  the lit items with the citation graph's own `focusOf` and `focusAnchor`
  (`graph/model`), over `neighbourhood` (`model.ts`: what an item needs,
  what needs it, and the syntheses joined to it). **Hovering** an item
  lights it and its links; **the open item holds its links lit** while its
  panel is open; **hovering one of those** shows that one's links until
  the pointer leaves, and hovering a dimmed item changes nothing; **a find
  outranks** both. Everything else dims **in a trace of its own colour**
  (`dimLook`, the citation graph's `dimColor`: known, explored and new still
  read), only the focused item's edges stay lit (`linkLit`, the citation
  graph's `edgeLit` rule), and the focus names what it lights at any zoom.
  **Edges are a neutral slate** (`edgeColor` in `look.ts`, the one rule both
  views paint by; `--knowledge-edge*` per theme, v8.24.0, Patrick): a hue no
  node uses, since violet read as a concept and teal is a synthesis's. Plain
  with no focus, fainter where a focus dims them (the citation graph's grey
  `DIM_EDGE` all but vanished here), brighter where a focus that isn't their
  own lights them (a hovered neighbour, a find), and the selection blue on
  the open item's own edges. A synthesis's line keeps its teal, faint when
  dimmed. Lines run centre to centre beneath the nodes, so each node is
  painted on the background first: a dimmed node's fill is see-through, and
  its edges once showed running into its middle.
  The alt-drag box picks every item inside it, dimmed ones too (v9.78.0,
  Patrick: with a lesson open, picking across the course meant closing it
  first); only a find narrows it, to its matches. That's where this view
  parts from the citation graph, whose box still picks only lit papers. Not carried over: the citation graph's second click to close, since a quick
  second click here is the double-click that breaks an item down.
- **What Nova's answer drew on lights up** (v9.71.0) in the Citation
  Graph's answer gold, a glow and a ring: the lessons it read and the
  concepts it named, with the open item, over the open item's own
  neighbourhood, since a lesson is usually open while Nova is asked about
  it; a hover or a find still wins, and Esc puts them out first. They come
  from `store/highlight`'s `concepts` (`assistant/useAnswerConcepts`), and a
  lesson step in the answer opens its lesson here through `openLesson.ts`.
- **Find a concept by name** (v8.20.0) with the citation graph's own find
  bar (`graph/controls/FindBar`), in the same bottom-right corner, in its
  own wording (`FIND_COPY` in `KnowledgeNetwork`) and with its own tour
  anchor (`knowledge-find`). `findItems` (`model.ts`) is a plain,
  case-insensitive substring match over **names only**: lesson text would
  match nearly any word. While a query is live, every item that doesn't
  match dims (the citation graph's `DIM_NODE`, edges the faint slate unless
  they touch a match) and only the matches are named, at any zoom. **"select", or Enter, adds the
  matches to the check-off selection** and clears the find, so the
  selection's blue rings and its "✓ I know these" bar take over: find →
  select → check off. The query is component state like the selection,
  never saved, and a new course starts with it empty.
- **Labels follow the citation graph's rule** (`labelled` in `look.ts`,
  v8.17.0) with a lower threshold: zoomed in past `LABEL_ZOOM` (0.6, against
  the citation graph's 1.6, since a course is smaller and sparser) every
  node is named; zoomed out, only the paper, the open item, picked
  items and the node under the pointer. Until v8.17.0 a Nearby / All toggle in the
  controls chose between naming the neighbourhood in focus and every node.
- **The controls** (`KnowledgeControls`) fold into a sliders button in the
  top-left corner. It is the shared `ui/SlidersGlyph`, on the Citation Graph's
  own `.ctrl-icon` / `.controls` styles, so the two canvases have one corner
  button. Folded by default. Inside are Graph/Pyramid (the Graph named 2D
  until v9.79.0), on the Graph the Image bubbles row (Auto/All/None, v9.82.0), on the
  Pyramid the Order row (Foundations/Tree, v9.94.0), the citation
  graph's action row **Release · Fit · Clear** (no Refresh: nothing here is
  refetched). The gesture hints it held moved, in v9.81.0, behind an ⓘ at
  the canvas's bottom-center (`graph/controls/GraphHelp`, shared with the
  citation graph), where the 3D view once kept its navigation help. Since v8.17.0 a **drag pins** a node
  where it's dropped, as on the citation graph, and Release unpins them all
  (through each view's `KnowledgeEngine`); pins live on the view's own node
  objects, so a switch of view starts unpinned. **Dragging a selected node
  moves the whole selection** (v10.37.0, Patrick), every one of them pinned
  where it lands: the citation graph's drag, shared as
  `graph/hooks/useGroupDrag`. The lesson panel's **pin**
  holds its node where it is or lets it go (v10.37.1), and the selection
  bar's **Unpin** frees the picked nodes, offered only when one is pinned. The view keeps which nodes
  are pinned by id (`onPinned`), not by reading `fx`, since a group drag
  holds every other node still by its `fx` until the layout settles; a
  pinned node that leaves the course loses its pin. Clear drops the selection.
  Since v9.71.0 the selection is also Nova's scope, as on the citation
  graph: a question asked while items are picked is grounded in their
  lessons (`assistant/README.md`).
  Until v8.17.0 the panel opened with the course's progress and a Next
  lesson button; Next lesson lives in the lesson panel's footer now.
- **The legend and find bar share a single footer row**: the legend stays
  on the left, starting as one long line when space allows. As space tightens it wraps into a rounded
  bubble, then a vertical list, then truncates labels with ellipses. Search
  stays beside it on the right.
- **Fitting the view.** Each view fits itself once when its layout first
  settles, but never around the lone paper a new course starts with. The
  Fit button's counter lives in `KnowledgeNetwork` and survives a switch
  of view, so `useFitButton` (`look.ts`) acts only on a press made while the
  view is showing. Fitting on mount framed nodes still bunched at their
  starting positions, and the 3D view came up blank (v8.17.0).
- **The 3D view is gone** (v9.68.0, Patrick: it served no purpose). Added
  "just for kicks" in v8.14.0 on react-force-graph-3d and three.js, it
  shared `look.ts` with 2D but kept its own workarounds (no hover state, a
  brighter edge slate, camera-facing sprites for rings and diamonds, a z
  guard in the hierarchy force), all of which went with it, along with its
  navigation hint and ⓘ. `git log -- frontend/src/knowledge/KnowledgeGraph3D.tsx`
  has the code if it's ever wanted back.
- `useGraphData` keeps node objects **stable** across updates, because the
  force engine writes positions onto them. A new concept starts beside the
  item that needs it, rather than flying in from the origin.

## The course lives on the thread

`ThreadRecord.knowledge` (`store/explorations.ts`) holds the map: nodes,
edges, the checked-off ids and the open item. It saves with the exploration.
The `knowledge*` reducers take an explicit `threadId`, so an expansion or a
lesson that finishes after the reader has moved on still lands on its own
course. This component holds only what is in flight.

**The Reader reads it too** (v8.44.0): its Knowledge Graph notes put the
course's concepts beside the sections of the paper that build on them, and a
concept's card there checks it off through the same `knowledgeKnownToggled`
and opens it here through `knowledgeOpened`. See `reader/README.md`.

**A library source has a course too** (2026-12-22): this component on the
source's own thread (`source:<id>`, `library/README.md`), drawn by `App` in
front of the shell. Nothing here special-cases it: `rootPaper` gives the
source's id and title as the root, and the server reads `source:<id>` as a
source (`routes/knowledge.py`'s `_source_scope`): the root's breakdown reads
its outline instead of references, and its lessons build on that source's
passages alone, Patrick's choices. Over its course Nova's view
(`assistant/useCourseView`) tags questions with the source, marked
`sourceTool: 'knowledge'`, and keeps them beside it (`placeable: false`);
`useAnswerConcepts` lights concepts for those answers only.

## Lessons

A lesson is written **when the reader asks for it** (v10.38.0, Patrick; by
opening its item before). Clicking a node, or a link to one, opens the panel
with an **offer** centered where the lesson would be: "This lesson hasn't been written
yet" and **Write the lesson**. **Next lesson** is asking (`nextItem`): moving
on through the course writes the lesson it opens. With *Write lessons as
items arrive* on, opening an item writes it too, at once, past the count.
What was asked for waits in one queue in `KnowledgeNetwork` (`asked`): the
open item's starts at once, others a few at a time. A lesson is shown in the
panel with its images once both are ready (v8.24.0; see below), and kept on
the node. Moving on never aborts it (`useLessons`), and
in-flight lessons are tracked at module level, so remounting the tool doesn't
start the same lesson twice. Only the reader stops one (v9.78.0): see
**Stop** below. The paper's own lesson is grounded in its
abstract.

**Or as soon as the item arrives** (v9.50.0, Patrick: "finally!", the
Knowledge Graph's first setting). With Settings → Graphs → Knowledge Graph →
*Write lessons as items arrive* on, `KnowledgeNetwork` starts the lessons of
unwritten items itself (`autoTutor.ts`'s `nextToWrite`): no lesson, not
checked off as known, in `courseOrder` so what's needed first is
written first, and only a few at a time, so a breakdown of a dozen items
doesn't hit a provider's rate limit or queue the lesson the reader opens
behind them. How many is the reader's own number (*Lessons at once*, 1 to
`AT_ONCE_MAX` = 12, kept in this browser too, and open with the switch off,
since rewriting several lessons goes by it as well; 2026-12-30): **2 by default**
(`AUTO_AT_ONCE`), a guess on the safe side rather than a measured value,
since each lesson also searches papers (a keyless Semantic Scholar throttles
hard) and the web for its images, and a local model on one GPU gains nothing
from more (Patrick: a number to play with). The next start as each lands. It goes through the
same `write` as an asked-for one, so the graph marks the item busy and the lesson is
kept the same way. Off by default, since every lesson is a model call; it
waits while the tour holds the stage and when the tutor has no model. A
lesson that fails isn't asked for again on its own (`tried`, cleared when the
switch is turned on again), or a lasting failure would loop. The switch is
kept in this browser, not the config file: it only decides *when* the
frontend asks. `test/knowledge/autoTutor.test.ts`.

**"How it fits in" has its own card** (v8.23.0, Patrick). Every lesson ends
with a section under that exact heading on how its subject serves each item
that needs it, the tutor being handed all of them with their reasons
(`needed_by`); the paper's own lesson has none. A section's summary has one
since v10.40.3 (Patrick): its place in the document, what it builds on and
what later parts take from it, so the course's changes never rewrite it. `splitLesson` cuts the
lesson there (loosely: any heading level or case) and the panel shows the
closing part in a card with the accent stripe (`.lesson-fit`), a lesson
without the heading (from before, or a model that skipped it) showing as one
piece. This replaced the per-row reasons under a caret in Connections:
Patrick found the caret easy to miss and the reason repeated by the lesson
anyway. **When what needs an item changes, only that section is rewritten.**
A lesson keeps the ids its section was written for (`fitFor`); once
`fitNeeds` differs (another breakdown made it a shared prerequisite, or a
parent was deleted), opening it, or the change itself while it's open, asks
`POST /api/knowledge/fit` for the section alone (`refit` in `useLessons`,
`fitIsStale`), and `joinLesson` puts it back on the kept lesson. A failed
rewrite keeps the old section and tries again on the next open.

**Lessons don't cite papers** (Patrick, v8.17.0). From v8.14.0 they cited the
paper's real references as `[n]` links that opened the cited paper's thread.
It was grounded but felt off ("bare numbers read as footnotes", and every
lesson cited the *root* paper's list however deep it sat), so citations are
out for now; a suggestions section of vetted resources is the planned
replacement. A course saved before then still holds lessons with markers and
their `refs`: `lessonText` (`model.ts`) hides just the markers those `refs`
resolved, so a bracketed range like `[0, 1]` in the prose survives.

**A lesson builds on your library when it has the subject** (v9.76.0,
Patrick). The server searches the reader's library for the subject and the
tutor builds on the passages actually about it (the tutor's README, "Built on
your library"); the stream ends with a `sources` frame naming them
(`LessonGrounding` in `api/knowledge.ts`). `useLessons` keeps it, it lands
with the lesson (`knowledgeLessonWritten`'s `grounding`, the node's
`grounding`), and a rewrite or a fresh breakdown clears it with the text and
images. Still no markers in the prose: `LessonGrounding.tsx` puts Nova's line
under the lesson ("grounded in 2 of your sources"), folding open to the
passages through the chat's `FoundList`, each opening in the Library at its
page. A lesson that built on none has no line.

**The paper's own lesson says it read the paper** (v10.27.0, Patrick: "a
provenance line like grounded"). Taught from the paper's full text (the
tutor's README, "The paper's lesson reads the paper"), its `sources` frame
carries `paper`, the paper's title, and the same line names it: "grounded
in *Playing Atari* ✦", or "… and 2 of your sources ✦" (Patrick: "grounded
in <paper title>, which links to the Reader (underline on hover)"). The
title opens the course's own Reader, at the top of the paper rather than
where it was left, with **Back to Knowledge Graph** in the ↑'s place (the
thread's `returnTo`, `tools/ReturnPill`), underlined only under the pointer
(`.lesson-grounding-paper`); the library's count still folds open.

**A lesson comes with a few real images** (v8.24.0, Patrick), inline after
the paragraphs they illustrate, each credited (a link to the web page, the
paper, or the reader's own book at the page) and described in the tutor's
words. The prose is the tutor's own knowledge (built on your library since
v9.76.0, when it has the subject); the pictures are found. Not interactive: a fresh start beside the parked `feature/visuals`
branch, the way the assistant shows figures in its answers.

- **A lead image opens the lesson** (v8.32.0): the tutor's first search is
  for a picture of the subject itself (its best-known diagram), and one it
  places with `lead` is marked so. `KnowledgePanel` takes it out
  (`figures/split`'s `splitLead`) and shows it above the first paragraph,
  wherever the tutor put its marker, so the opening never depends on the
  model's placement. When nothing shows the subject itself the lesson
  opens on prose, and its other images sit after their paragraphs as ever.
- **Found first, then streamed** (Patrick, after trying text first and
  images after, then all at once: images popping in under a lesson already
  being read felt worse, and the text should still stream). The tutor
  searches your library, Wikipedia and the web, and papers for the pictures
  it wants and places them before it writes (see
  `agents/orchestrators/tutor/README.md`). `useLessons` streams the lesson
  with `paper` and `provider` (where the course paper's figures are),
  collecting `image` frames into the draft, so when the text streams its
  images are already in place; text and `images` land on the course
  together when it's done. While streaming, an image whose marker hasn't
  arrived yet waits for it instead of flashing at the end.
- **One status line until the text starts** (`StepLine`, the draft's
  `step`: each search as the tutor asks for it, "Looking at 4 images…",
  "Placing an image from …"), whose words rise in from below as each step
  replaces the last, like a chat app's thinking line (ported from the
  parked `feature/visuals`, slowed to 520ms in review). A search's line can
  run long (the tutor's whole picture description), so it is cut to one
  line with an ellipsis (Patrick: it read awkwardly over six), and a click
  unfolds every step so far (`steps`) as plain lines, the researcher's
  trace without its chips. Its caret follows the words (v8.26.0): in front
  of them it sat against the spinner, two odd marks side by side. It
  unfolds from the first step, the one on the line included (v8.32.1):
  listing only the earlier steps left it disabled until a second arrived,
  and the first, the opening image search, is the longest wait.
- **The lesson follows its own writing**: while the text streams, the
  panel scrolls with it, but only while the reader is at the bottom, so
  scrolling up to re-read stops the chase (the assistant transcript's rule,
  instant rather than smooth so it keeps up with the stream).
- **It comes out word by word, however it arrives** (v10.42.0). A lesson with
  images calls tools first, and Opus and Sonnet send what follows a tool call
  in one burst (`docs/bugs/`), so the panel paces it with the chat's
  `teacher/transcript/useReveal`, each word fading in. Display only: the
  course has the whole lesson at once. Its sources, visual and videos, and
  highlighting, wait until it is out; a lesson already written shows whole.
- **The card home spins while a lesson or breakdown is out** (Patrick,
  2026-11-06). Both outlive this surface, so they hold a key in
  `tools/busy.ts` under `knowledge:<thread id>:`: a lesson (and a refit) as
  its `IN_FLIGHT` key, via `takeOff`/`land` in `useLessons`; a breakdown as
  `expand:<node id>`, via `trackBusy` in `KnowledgeNetwork`'s `expand`. The
  Knowledge Graph card spins while any is held.
- **Quick response**, a link at the line's end behind an outline bolt
  that lights up on hover (`--bolt`: the title's blue in dark mode, the
  gold accent in light; `ui/QuickResponse` since v8.30.0, shared with
  every chat's working answer): `quick` stops the run
  (an `AbortController` kept per lesson at module level, beside
  `IN_FLIGHT`) and writes the lesson from the tutor's own knowledge alone,
  `quick: true`, with no image search. The stopped run's failure is
  ignored, and a quick draft offers no link. It looks like any other
  lesson once written.
- **The footer folds to its icons** (v9.78.0, Patrick) when its buttons
  don't fit a narrow panel: ■, ↻, +, › and a bare spinner, each named in its
  tooltip and accessible name. `useFold` measures it, as it does the
  selection bar: on a panel resize or a change in what the footer holds,
  it lays out in full before paint and folds if that overflows. Every
  button is 34px tall, and folded, a 34px circle (v10.40.3). A section's
  **Find YouTube Videos**, under its lesson, folds to YouTube's mark with it.
- **Stop writing** (v9.78.0), a pill in the footer's left corner
  while the lesson is written. Patrick turned down two
  first cuts: a "Stop" link at the status line's end, and the spinner
  turning into a ■ on hover, which no one finds without hovering by
  chance. `stop`
  aborts the run
  through the same module-level `AbortController`, lands it off
  `IN_FLIGHT` and the card's spinner, and keeps nothing of what was
  written. "Lesson stopped" then stands where the lesson would be, left
  aligned, and the pill becomes **↻ Write the lesson**, which starts it
  again. The server caches a lesson
  only once it finishes, so a stopped one leaves nothing there either; its
  model run ends at the next frame it tries to send. With nodes selected,
  the selection bar's **■ Stop** stops every picked lesson still being
  written at once (shown only while any is); `stop` takes a list for that.
  With "Write lessons as items arrive" on, a stopped lesson isn't
  restarted on its own, but the switch does start the next ones in line,
  so turning it off is how to stop them all.
- **Rewrite this lesson** (v8.24.0): in the panel's ⋮ menu since
  v8.26.0 (a ↻ beside the ✕ before, easy to confuse with Break it down
  again's ↻), there only once the lesson is finished.
  `knowledgeLessonCleared` drops the lesson, its images and `fitFor` and
  marks it `freshLesson`, and it is asked for again past
  the server's cache (`fresh: true`; a synthesis's route honours it too).
- **Rewrite, for a selection** (v9.83.0): the selection bar's **Rewrite**
  (the same pencil as the menu's, badged with how many when that's fewer
  than the selection), shown while any picked lesson isn't being written.
  It writes them all from scratch: a written lesson again, past the cache,
  and an unwritten one for the first time (Patrick: "a little misleading",
  but one button rather than a Write beside a Rewrite).
  `knowledgeLessonCleared` takes a list (an unwritten item it leaves as
  it is), and `KnowledgeNetwork` queues the ids (`asked`), starting them **a few at a
  time**: as many as the reader's *Lessons at once* (2 by
  default) leaves room for beside every lesson already being written, the
  next as each lands. So a dozen picked lessons aren't a dozen runs at once.
  A queued lesson counts as being written to the bar, so **■ Stop** takes
  it out of the queue before it starts. The queue is the view's own: leave
  the tool and what hadn't started stays cleared, offered when it's
  opened, as any unwritten lesson is. Not offered on a hidden selection,
  where nothing would show the lessons being written.
- **✦ Show me** (v10.1.0, Patrick: in the footer "along with Break it
  down and Next lesson"; the visual "inline, embedded in the lesson", full
  screen in a modal): in the footer's left corner (v10.40.3) once the
  lesson is written, until the item has a visual, folding to ✦ like the rest. Nova draws the concept as
  an interactive visual from its lesson (`../visuals/`, the house kit in a
  sandbox), shown under its own **Interactive visual** heading after the
  lesson and its grounded line, before the videos (v10.40.3, Patrick; it sat
  between the lesson and "How it fits in"), with ⤢ for full screen. Each is a job (`visuals/jobs`, keyed
  `knowledge:<thread id>:visual:<node id>`) that outlives the panel and
  the tool, so several draw at once in the background; one being drawn
  rings its node with the breakdown's dashes and spins the paper's card on
  the home page. The version on screen is kept on the node (`visual`,
  `knowledgeVisualKept`) and survives a rewrite of the lesson; Regenerate
  makes a new one. The conversation about it (v10.9.0) is kept there too
  (`visualChat`, `knowledgeVisualChat`), with its last few versions, so a
  reload brings the thread back.
- **Markers in the lesson, like an answer's.** The tutor writes a
  `<<FIG n>>` line after each image's paragraph, the slot-tagged `images`
  sit on the node, and the panel splits it with the shared `figures/split`
  exactly as the chat splits an answer. A rewrite of the closing section
  reads the lesson without its markers (`withoutImageMarks`) and keeps
  them where they were; "Break it down again" clears `images` with the
  lesson. A lesson written before images keeps none, and gets them only if
  it is written again.

## A highlighted passage: Explain, Simplify and Expand (v8.25.0)

Select a word or passage in a **finished** lesson and a small pill appears
over it (`SelectionMenu`, after SpatialRead's, which Patrick pointed at):
**Explain | Simplify | Expand | Chat**, words rather than icons so the pill
reads at a glance, and Chat last so the others kept their places. Simplify
(v9.58.0) sits beside Explain, the other question, in the order the Reader
uses. The pill and its
hook live in `../selection/` since v8.38.0, when the Reader took them up with
its own actions. `useTextSelection` (`useLessonSelection` until then) is the
frontend's first reader of a text selection: it opens the pill when the
reader lets go (not mid-drag), places it above the passage in fixed
coordinates (below it near the top of the window), kept inside the
window's sides (v8.26.0: a passage at the edge squeezed it into a column
of letters, and its buttons don't wrap now either), follows a scroll, and
closes it when the selection collapses or leaves the lesson.

- **Explain** asks the course assistant (`assistant/`) about the passage:
  the shell opens the panel (`onAssistant`) and `askCourse` sends "Explain
  this passage from the lesson on *X*: “…”", with the whole course, the open
  lesson whole, as context. **Nothing is added to the graph.**
- **Simplify** (v9.58.0) is Explain asking for plain words instead,
  "Simplify, in plain words, this passage…", worded as the Reader's
  (`lessonMessage` picks the verb, as `readerMessage` does there).
- **Expand** asks the tutor to name the one concept the passage is about
  (`POST /api/knowledge/phrase`, `tutor.name_phrase`, cached). **The tutor
  judges the highlight first** (v10.4.0, Patrick: "non-sensical highlights
  shouldn't expand the knowledge graph"): half a sentence, a stray word,
  an example's particulars or something the reader plainly knows comes back
  `{declined: reason}`, nothing grows, and the reason shows in a card at
  the top of the graph (`.knowledge-verdict`, kept until ✕ or the next
  Expand), since the lesson's footer note has room for a line, not a
  reason: the note only says "Not added … Nova says why above the graph".
  A highlight worth a concept it then hangs
  under the lesson's item with `withPrerequisite`, which uses the same
  linking as a breakdown. That settles the ticket's open question in favour
  of a node (Patrick): a term two lessons use stays one node with two edges,
  one deleted before comes back as it was, and an edge that would close a
  loop is refused. The item is not marked broken down (double-clicking still
  breaks it down), and the concept joins its remembered `breakdown`, which a
  later breakdown keeps, so deleting it can be undone like any other.
  While the tutor names it, the item wears the breakdown's dashed ring
  (v8.26.0, Patrick: `ringed`, the `expanding` set plus the item). Since
  v8.42.0 an item whose lesson is being written (or its "How it fits in"
  rewritten) wears it too (Patrick): a lesson keeps streaming after the
  panel closes (`useLessons` never aborts one), and the ring is how the
  graph shows it. One ring for both, since the panel says which is
  happening; it reads `writing`, not the drafts, so a lesson still streaming
  from before the tool was left keeps its ring. A note
  in the footer's left (above the lesson until v8.26.0) says what happened
  and links the concept: "Added *X* as something this needs", "Already in
  the course: *X*", or why nothing was added (the passage names the
  lesson's own subject, or *X* already builds on this item). It is cut to
  one line with an ellipsis, the whole sentence its tooltip
  (`phraseSentence`), so it never pushes the buttons onto a second row.

- **Chat** (v8.26.0, Patrick: "just like Claude Code, where I can paste a
  text reference and then talk about whatever") opens the assistant with
  the passage **attached to its bar** as a quote card (accent stripe, three
  lines at most, its lesson under it, a ✕; Backspace in an empty bar lets
  it go too), and the bar takes focus. Nothing is asked until the reader
  types a question; the message then carries the passage and its lesson
  first and the question after (`quotedMessage`), so the transcript reads
  on its own. The quote lives in `App` beside the assistant's open state,
  for the thread it came from, since the lesson and the assistant are
  siblings there; a new Chat replaces it.

## Not yet (later Phase 5 stages, see the OnePager)

There is no challenger agent, no memory of known concepts across papers, no
verified external resources, and no interactive visuals (lesson images, since
v8.24.0, are real figures shown as they are). The course assistant
(`assistant/`) doesn't propose syntheses yet: that half of its ticket is
still open.

## The tour's panel stops

The Knowledge Graph's tour explains the lesson panel from inside it: its
panel stops are staged `'lesson'` (`tour/README.md`), and `KnowledgeNetwork`'s
`tourStage` prop opens an item for them when none is open — one with a
written lesson, else the first concept in the course with its lesson left
unwritten (`tourOpened` keeps the write effect off it), since the tour must
never call Claude. It closes that item once the walk moves on. The anchors
are on the panel: `lesson-pane`, `lesson-known`, `lesson-connections`,
`lesson-body`, `lesson-foot`, `lesson-more`.

The course-controls stop is staged `'controls'`, which `KnowledgeNetwork`
passes to `KnowledgeControls` as `stagedOpen`: it opens a folded panel and
folds it again once the walk moves on, if the tour was what opened it.

## Verified by

`test/knowledge/assistant/useCourseView.test.ts` covers a library source's
course view (its tag, kept beside it, lighting only its own answers);
`test/reader/Reader.test.tsx` its notes in the source's PDF.
`test/knowledge/model.test.ts` covers identity, node kinds, shared concepts,
loops, routes, course order, pruning, next-lesson, `lessonText` and
`findItems`, syntheses (their target, their place in the teaching plan, their
lines, and being found again by their members), and deleting: what only the
deleted item needed going with it, a shared prerequisite staying, syntheses
left short, the paper refused, an unhide from the remembered breakdown (and
one filled in for an old course), a concept coming back as it was (lesson,
check-off, breakdown) by a restore or another breakdown, a permanent
delete that no unhide undoes (forgotten in archived breakdowns too), the
hidden counts behind the badges, and a fresh
breakdown keeping what it repeats; a lesson's image markers coming out for the
tutor, and a fresh breakdown clearing its images; and a breakdown by contents
(2026-12-27): the whole tree at once with sections keyed by ref, a bottom
section's concepts, book order, section titles kept from the tutor, a
section restored a level at a time, a redo by contents or by concepts, and
a section's amber.
`test/knowledge/KnowledgeGraph.test.tsx` covers the 2D view's first fit,
that a shift-click selects without opening, and a find dimming the edges
away from its matches.
`test/knowledge/KnowledgeNetwork.test.tsx` runs the tool over a real store,
with the canvas swapped for a list of node buttons (jsdom can't draw). It
covers a lesson built on your library (v9.76.0: its line, a passage opening
in the Library, a rewrite that built on nothing dropping it), the first
expansion and its grounding, an old-shape course being
replaced, a lesson streamed into the panel and kept, visiting, a check-off,
checking off a selection (and taking it back, and Esc), a find whose
Enter selects its matches, synthesizing two concepts that opens with
no check-off or breakdown (and synthesizing them again reopening it),
removing a selection with the Delete key (the paper refused) and bringing
it back with no call, a fresh breakdown, hiding from the panel without a
prompt against deleting for good behind one,
the next lesson, a shared prerequisite becoming one node with two edges, a
retry, the course surviving a save round-trip, and a lesson's images: one
status line with Quick response beside it until the text starts, then the
text streaming with its image already in place, the image landing right after its paragraph with its
description and linked credit, a closing-section rewrite reading the lesson
without its markers, and a quick response stopping the slow run and writing
the lesson at once, the menu's rewrite of a finished lesson past the cache, a lesson
stopped from its line (nothing kept, written again on asking) and every
selected lesson stopped at once from the bar (v9.78.0), and
the status line unfolding into every step so far, and a highlighted
passage: Expand adding its concept under the lesson's item (and the note
opening it), Explain and Simplify asking the course assistant with the graph untouched,
and Chat attaching the passage to the assistant's bar and sending it with
the question.
`model.test.ts` covers `withPrerequisite`: a new concept, an existing one
linked, an edge already there or closing a loop refused, and a later
breakdown keeping it. The canvas
painting, the folding controls and the legend are checked in the browser.
