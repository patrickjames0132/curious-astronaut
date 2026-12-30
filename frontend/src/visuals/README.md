# `visuals` — interactive visuals, in one template

The kit that draws an interactive visual: a plot you can drag on, sliders,
toggles and a stepper, a readout in words, and guided experiments. It is the
restart (v9.97.0) of the parked interactive-visuals ticket (see `OnePager.md`).

## Why a template

The first try (`feature/visuals`, 2026-10, never merged) let the model write
each widget whole: its own SVG, its own layout, its own controls. Patrick's
verdict at the browser rounds: "AI slop", inconsistent from one widget to the
next, with controls that nobody explained and nothing saying what was being
shown or how it worked. Figure-grounding didn't fix the look.

So the model, when it comes (step 2), writes **data in a fixed shape**, and
this package owns everything you see. A widget (`types.ts`, `WidgetSpec`)
must carry:

- **a title and an intro**: the idea, and what is on screen;
- **a key** (`legend`): what each colour means;
- **controls, each with a label and an `explains` line** saying what moving it
  changes (slider, switch, stepper with Play/Step/Reset, or a point dragged on
  the plot, its row showing the handle's colour);
- **a readout**: the current state in words, rewritten on every change;
- **experiments**: "Try this" buttons that set the controls, each with a note
  on what to watch for.

`validate.ts`'s `problems` is the gate: a widget missing any of that, or
aiming an experiment or a drag at a control that isn't there, or whose scene
throws, is refused, and `Widget` shows a plain notice instead.

**Drawn by [Mafs](https://mafs.dev)** (MIT, a React library made for
interactive math explainers). The kit's first cut drew hand-rolled SVG with
the browser's own sliders, and Patrick's verdict was "still slop": a settings
panel, not an explainer. Four causes were named, and each has a fix here:

- **Polish**: Mafs draws smooth function plots, proper arrowheads, a grid
  with subdivisions, and draggable points with a ring that grows under the
  pointer (and keyboard moves). The sliders and switches are the kit's own
  (`visuals.css`), not the browser's.
- **Picture first, less text**: a widget is manipulated on the plot where it
  can be (the start of a descent is a ball dragged along the curve; a
  matrix is the two column arrows, dragged, with no sliders at all), and
  each control's line is a few words.
- **Direct manipulation**: `handle` shapes name a point control and may
  `constrain` it (onto a curve, a line). Dragging one restarts any stepper.
- **Motion**: a stepper's steps animate. Its value eases from one count to
  the next (`Widget`'s `step`), so a scene can draw the movement (gradient
  descent's hop), and Play chains them.

Mafs comes in through `Plot.tsx` alone. The preview page is lazy-loaded
(`main.tsx`), so Mafs, its own KaTeX and its Computer Modern font stay out of
the app's bundle until a widget is shown.

Colours go by **role**, not hue (`Tone`): `input` (what you move, the accent
blue), `output` (what results, the seed gold), `highlight` (the Reader's
coral), `warning` (the stop red), `context` (muted grey). They map onto the
app's own inks in `visuals.css`, so both themes work and every widget agrees.

## The template

Every widget is one `WidgetSpec` (`types.ts`). The card (`Widget.tsx`) shows
its parts in this order, always; the gate (`validate.ts`, `problems`) refuses
a widget missing anything marked required.

| Part | What it holds | Required |
|---|---|---|
| `title` | The idea, as a heading | yes |
| `intro` | What you're looking at, a sentence or two (may carry `$math$`) | yes |
| `frame` | The plot's window (`x`, `y` ranges), what each axis measures (`xLabel`, `yLabel`, TeX), grid spacing (`xStep`, `yStep`), `square` for geometry | the window non-empty, both axis names |
| `scene(values)` | The shapes to draw for the current control values | must draw without throwing |
| `legend` | What each colour means: `{ tone, text }` | at least one, each with text |
| `controls` | What the reader can change (below); each has `id`, `label`, **`explains`**, and an optional `group` heading | at least one; unique ids; every one explained |
| `readout(values)` | The current state in words, rewritten on every change | must say something |
| `experiments` | "Try this": `{ label, note, set, play? }`; `set` gives control values (steppers left out go back to 0), `play` starts the first stepper | at least one, each with a note, setting only real controls |

**Controls**, four kinds:

- `slider`: a number, `min`/`max`/`step`/`initial`, optional `digits`;
- `toggle`: on or off, usually a layer of the picture;
- `stepper`: a count from 0 to `max`, with Play, Step and Reset. Its value
  eases from one count to the next over `duration` ms, so the scene can draw
  the motion; readouts round it down;
- `point`: a position dragged on the plot by a `handle` shape, with a `tone`
  shown beside its row. Dragging one restarts every stepper.

**Shapes** the scene returns, in the widget's own units:

- `function`: y = f(x), sampled across the window;
- `curve`: a path through points;
- `segment`: a line, optionally thin and faint (`weight`, `opacity`) for a grid;
- `arrow`: a vector, with an optional TeX `label` past its tip;
- `dot`: a point, with an optional label;
- `handle`: the draggable form of a point control (`control`, `at`), with an
  optional `constrain` mapping the pointer onto a curve or line;
- `polygon`: a translucent fill;
- `label`: TeX on the plot, beside a point.

A handle must name a `point` control, or the gate refuses the widget.

**Tones** (colours by role, never by hue): `input` what the reader moves
(accent blue), `output` what results (seed gold), `highlight` what to look at
(the Reader's coral), `context` the backdrop (muted grey), `warning` something
going wrong (stop red).

So a widget says *what* to show (the math, the shapes, the words) and the kit
decides *how* it looks. The two hand-written widgets in `widgets/` are the
worked examples, and the bar a generated one has to meet.

## The free-form format, and the tutor writes in it (v9.107.0, step 2)

The template's limit showed as soon as the tutor used it: it puts every
concept on an x–y plot, so an MDP came out as states on "arbitrary unit"
axes and a convolution as two signals stacked on one plane. So the tutor
writes in the **free-form format** instead: a visual is a TSX module whose
default export is a **React component** that draws its own SVG, with D3 for
geometry and motion for animation, inside the **house kit** (`house/`),
which keeps the card, legend, readout, controls and Try this the same
everywhere. It imports only `react`, `d3`, `motion/react` and `house`.

The two hand-written visuals in `examples/` (an MDP and a convolution) are
both the bar on the gallery and **the tutor's worked examples**: the build
copies their source into the bundle as `nova-examples/` (a Vite plugin in
`vite.config.ts`), where the tutor's prompt reads them, so there is one copy,
typechecked and linted here. They import `house` by the same name the
tutor's code does (an alias in `vite.config.ts` and `tsconfig.app.json`).
`test/visuals/compile.test.tsx` compiles them from their files exactly as
the sandbox does, presses every Try this, and holds them to its checks.

The tutor (`agents/orchestrators/tutor/widgets.py`, `POST
/api/knowledge/widget`) writes the module; it runs only in **a sandboxed
frame**:

- `SandboxedWidget` loads `visual.html` (a second build entry,
  `frame/main.tsx`) in an `<iframe sandbox="allow-scripts">`: scripts and
  nothing else, no same-origin, so the code can't reach the app, its
  storage or its cookies. It gives the frame 20 seconds for a verdict, so a
  visual stuck in an endless loop fails instead of waiting forever.
- The server sends the frame with a **content-security policy**
  (`app.py`'s `widget_frame_policy`): code and styles only from this server,
  `'unsafe-eval'` for building the visual, and nothing else at all, so no
  fetch, beacon or remote image. It names the server's origin, since a
  sandboxed frame's opaque origin matches no `'self'`. For the same reason
  the built `assets/` carry `Access-Control-Allow-Origin: *`: the frame's
  modules, styles and fonts load cross-origin.
- They talk by `postMessage` only (`frame/protocol.ts`): the app sends the
  source and the theme; the frame says it is ready, shown, or what is
  wrong, and how tall it is. The app believes only its own frame's window.
- In the frame, `compileVisual` (`compile.ts`) strips types and compiles JSX
  and imports with sucrase, and runs the module with a `require` that knows
  only the four names. The visual is drawn **hidden** and checked
  (`frame/audit.ts`: the kit's parts only, in order, present and filled;
  the type scale and the palette, `house/README.md`'s design system; no NaN
  or undefined; no label outside the stage); then every Try this button is
  pressed and it is checked again after each; then it is drawn afresh and
  shown. An error boundary and the window's error events catch a throw,
  then or later, mid-play.

`TutorWidget` drives a request: write (the wait counts its seconds; a whole
visual takes a minute or so), check, and on a refusal send the attempt and
its problems back for **one repair**; a second failure shows a notice with
Try again. The reader never sees a broken visual. **Regenerate**, under a
shown visual, asks for a new one; it and Try again send `fresh`, so the
server skips the cached visual (which, after a failure, is the broken one)
and replaces it.

**The conversation** (v10.9.0, Patrick: "a multi-turn session", replacing
v9.108.0's one-shot **Refine** box): at the foot of a shown visual, a thread
of what the reader and Nova said about it, and a box to say more (Enter
sends, Shift+Enter a new line). Each message goes to the visualizer
(`talkAboutWidget`) with the visual on screen, the conversation so far (the
last dozen turns, each cut) and which version is on screen, and Nova does one
of two things:

- **a change** ("make the animation slower", "add a graph of the
  distribution beside the state graph"): a sentence saying what it changed,
  then the whole revised module, which goes through the same checks and one
  repair, the repair told what the attempt was for. The reply lands in the
  thread once the sandbox passes it, with a **version chip** (`v3`) that
  shows that version;
- **an answer in words** ("why does it settle?"), the visual untouched; a
  change that makes no sense for the visual gets an answer saying why,
  rather than v10.4.0's declined notice, which drafts alone keep.

While Nova works its reply **waits in the thread**: what it is doing
(thinking it over, checking the change in the sandbox, fixing what went
wrong) and the chat's clock; the bar's status line is for drafts. The send
button is Stop meanwhile. What happens besides talk is a muted line in the
thread too: "Drew it afresh." (Regenerate, with its chip), "Stopped.". A
change that fails leaves the visual as it was and says so in the thread,
with what went wrong and Try again on the last line, which sends the message
again rather than adding it again. Only a first draft that fails uses the
notice in place of the visual.

Versions stack (‹ 2 / 3 › on Nova's bar, a pill held to the bar's buttons'
28px and 12px type since v10.21.0) and are **only ever added**, each
with a number of its own (`Version.id`), so a chip always names the same
one: a change made from an earlier version is a new version at the end,
where v9.108.0 dropped the ones after it. The thread scrolls inside the
card, and its header (Conversation, with the count of turns) hides it.

**The conversation is kept on the node** (`KnowledgeNode.visualChat`, via
the job's `onChat`), with the **last five versions** (`SAVED_VERSIONS`, the
one on screen always among them) and the last 40 lines: an exploration is
saved on unload too, where a request's body is capped at 64 KB, and a
visual runs to 20 KB. After a reload the thread is back, Nova remembers
it, and a chip for a version no longer kept is greyed out.

**Nova judges before it draws** (v10.4.0, Patrick, with the highlights'
judgement in the Knowledge Graph): a concept with no idea in it or nothing
to picture, or a change that makes no sense for the visual, is declined
rather than forced into one. The visualizer answers `DECLINE: <reason>` in
place of a module (the prompt's DECLINING section; never for a repair, and,
since v10.9.0, never in the conversation, where it says why in a reply), the
route answers `{declined}` uncached, `writeWidget` throws a
`VisualDeclinedError`, and the job's notice is marked `declined`: "Nova
didn't draw …", with the reason and no Try again, which would only be
judged the same. Since v10.15.0 a decline may carry what Nova would draw
instead (`suggestion`), and the notice offers **✦ Try the suggestion**
(`trySuggestion`): a first draft with the suggestion as its request, a
draft still (its Stop is the bar's), tried again as the suggestion if it
fails.

Turns of the conversation aren't cached by the server, since the
reader may step back from one: the version on screen is **kept**
(`POST /api/knowledge/widget/keep`) as the concept's visual, so asking again
brings back what the reader last saw.

It all sits in one card, the **shell** (v9.108.0): Nova's bar on top
(the versions, Regenerate, Show code), where a draft stands under it
with a light running along the line, the sandboxed visual (its own card
goes bare inside the frame, `frame/frame.css`, so the two read as one),
and the conversation at the foot (v10.9.0; the visual is no longer dimmed
while Nova works, since a turn may only answer a question).

**From a figure, in Nova's chat** (v10.11.0, "figures as a source"): Nova
can hand the visualizer a real figure, one it showed or one the reader
boxed in the Reader (✦ on the box's menu), with a brief on what it shows
(the researcher's `make_interactive`). The visual draws under the answer
(`teacher/transcript/AnswerVisuals`), keyed `chat-visual:<id>`, under a
credit naming the figure. Its job's spec carries the pinned figure
(`/api/figures/<digest>`) and the brief, which go with **every** call,
drafts, repairs and turns of the conversation alike, so a change can look
at the figure again ("closer to the original"); the server reads the
figure only from its pinned store. The prompt's FROM A FIGURE section asks
for the same picture, its notation and readable numbers, made playable,
never inventing data the figure doesn't show.

A visual asked for from the chat has no Show me to stop it, so a **first
draft stops from the bar** too (v10.11.0, Patrick): the button that says
"Regenerating" over a version says "Drawing" before there is one, and
turns to Stop under the pointer. A first draft stopped leaves a note with
**✦ Draw it**, which asks afresh; the Knowledge Graph's lessons get the
same.

**In the Knowledge Graph** (step 3, v10.1.0): a finished lesson's footer
has **✦ Show me**. Nova draws the concept from its lesson (the text without
image markers) and the visual sits **in the lesson**, under its own
**Interactive visual** heading after the lesson's text (v10.40.3); ⤢ on its bar opens it **full screen**
(`VisualModal.tsx`, centred at the kit's width over the app; the ✕ sits at
the end of Nova's bar, and Escape closes it without reaching the graph's
Escape). Drawn on request only. Patrick
first asked for a modal, then: "the visual should be inline, embedded in
the lesson", the modal "what happens in full-screen view".

**Stop is the button that asked** (v10.1.0, Patrick): while Nova works on
a Regenerate or a change, that button spins ("Regenerating", "Refining")
and reads ■ Stop under the pointer; a click drops the request (`stopVisual`:
the call aborted, an attempt being checked dropped) and the visual stays as
it was, with no notice, since nothing failed. The two labels share one
grid cell, swapped by visibility (v10.5.1): Stop is narrower than
"Regenerating", and with the button resizing on hover it slid out from
under the pointer, bringing Regenerating back, in a loop of flashing.
**Code** opens under Nova's
bar, before the visual: at the foot of a tall visual it looked as if the
button did nothing.

**The status line** says what Nova is doing on the left and the wait on
the right (v10.5.1, Patrick): "usually about a minute", then the chat's
clock (`teacher/ResponseTimer`'s `ClockIcon` and `formatDuration`) and the
count. Full screen's ⤢ is drawn, not the character, so it sits centred in
its circle.

**Visuals are jobs** (`jobs.ts`), so they outlive the screen: several can
be drawn at once and revisited while they run (Patrick: "spin up multiple
visuals as needed and revisit while it's running in the background"). A
job, by key (`knowledge:<thread id>:visual:<node id>`, `gallery:<n>`),
holds the versions, the one on screen, what Nova is doing and the last
failure; `TutorWidget` is only a view of one, and two views (the lesson's
and full screen's) show the same job. Attempts are checked by
**`VisualChecker`**, mounted once for the page in `main.tsx`: one hidden
frame per attempt being checked, in a one-pixel clipped strip at the
window's corner (a browser stops laying out a frame it thinks is out of
view, and the checks measure the drawing). So an attempt is checked
wherever the reader is. While Nova works a job holds its key in
`tools/busy.ts`, which spins the paper's Knowledge Graph card on the home
page, and the graph rings the node with the breakdown's dashes. The
version on screen is kept on the node (`visual`), so after a reload the
lesson shows it at once, with no call to Nova.

At `#visuals` it is asked for by the gallery's "Ask Nova" box, with "Show
code" for judging it. The frame needs the built app (`astronaut serve`); the Vite dev
server sends no CSP and may refuse the frame's opaque origin.

The template above (data for a Mafs plot) stays for its two widgets on the
gallery, for now. What made it valuable, a fixed structure and look, now
lives in the house kit and is enforced on every visual.

## Files

```
types.ts              — the template: controls, shapes, frame, legend, experiments
validate.ts           — problems(spec): the gate; initialValues
format.ts             — shown(): numbers for the reader (true minus, no −0.00)
Plot.tsx              — the plot, on Mafs: shapes, handles, labels, axis names
Widget.tsx            — the card: title, intro, plot, key, readout, controls, Try this
visuals.css           — the kit's look, by role
Gallery.tsx           — the preview page at #visuals (main.tsx mounts it), with Ask Nova
compile.ts            — compileVisual(source): the tutor's module into a component, or a problem
SandboxedWidget.tsx   — a widget's code run in the sandboxed frame; sized, themed, verdict passed on
TutorWidget.tsx       — a view of a visual's job: Nova's bar, status, the version on screen, the conversation
VisualModal.tsx       — a visual full screen, from a Knowledge Graph lesson's ⤢ (v10.1.0)
jobs.ts               — visuals as jobs that outlive the screen: versions, work, repair, keep (v10.1.0), the conversation (v10.9.0)
VisualChecker.tsx     — the page's hidden frames that check every attempt, for every job (v10.1.0)
house/                — the free-form format's frame: card, legend, readout, controls, playback
examples/             — hand-written free-form visuals, the tutor's examples: an MDP and a convolution
frame/                — the sandboxed page (visual.html's entry)
  main.tsx            — waits for the source; compiles, draws hidden, checks, presses Try this, shows or reports
  audit.ts            — the checks on a drawn visual
  protocol.ts         — the messages between app and frame
  frame.css           — the widget alone, on a transparent page
widgets/              — hand-written widgets
  gradientDescent.ts  — L(w) = (w − 1)²: every learning-rate regime on one curve, in hops
  linearMap.ts        — drag A's columns; the grid warps; det as the square's area
```

## Design notes

- **One card order, always**: title, intro, plot, key, readout, controls, Try
  this. A reader learns it once.
- **The scene is shapes in the widget's own units** (`function`, `curve`,
  `segment`, `arrow`, `dot`, `handle`, `polygon`, `label`); `Plot` hands them
  to Mafs. Labels are TeX, set as Unicode serif italics (`latexToUnicode`)
  at a fixed pixel gap beside their point; text elsewhere (intro, readout,
  notes) may carry `$…$` math, typeset by `MathText`.
- **A stepper is an iteration** (gradient steps): its value is the count,
  fractional while a step animates; readouts round it down. Play takes the
  next step a beat after each lands and stops at `max`; an experiment resets
  every stepper it doesn't set, and `play: true` starts the first one.
- **The hand-written widgets set the bar** for generated ones: their
  readouts say what just happened and why ("up from 12.25: the step
  overshot…"), not just numbers.
- Step 1 has no model and no sandbox: the widgets are trusted code. When the
  tutor writes them (step 2) their `scene` and `readout` are generated
  functions, which need the old branch's sandboxing; the template and the
  gate stay as they are.

## Verified by

`test/visuals/`: the compiler and the tutor's examples (`compile.test.tsx`),
the sandbox's checks (`frame/audit.test.tsx`), the free-form examples and
the house kit's playback (`examples/`, `house/`),
the sandbox host (`SandboxedWidget.test.tsx`: scripts-only sandbox, source
sent when ready, other windows ignored, a silent frame given up on), the repair flow, the conversation (a change with its chip, an answer in words, a failure in the thread and Try again, a kept conversation brought back), versions
a kept visual, a job carrying on with its view gone, busy while Nova works, and a mid-play break
repaired in place (`TutorWidget.test.tsx`, through jobs and the checker), full screen's closing and
its Escape (`VisualModal.test.tsx`), Show me end to end in `test/knowledge/KnowledgeNetwork.test.tsx`
(two visuals at once, the rings, the card's busy key, kept on the node, full screen), the gate (`validate.test.ts`), the card
(`Widget.test.tsx`, with the plot mocked since Mafs measures a real layout:
explanations shown, experiments, animated steps and Play, a drag restarting
the iteration, the refusal notice), and the two widgets' math, scenes and
readouts (`widgets/widgets.test.ts`).
