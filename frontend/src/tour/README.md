# `src/tour` — the guided coach-mark tour

A stepped, spotlight-style product tour (the Yotpo pattern): dim the screen,
ring one control at a time, explain it in an anchored bubble with Back / Next,
a step counter, a **jump select** worn by the bubble's title (the heading
highlights on hover; click it and pick any stop's numbered title to skip
straight there instead of Next-ing through the walk — a transparent native
`<select>` stretched over the h4, so the browser's own dropdown does the
work), **Skip tips**, and a ✕. First motivation: the node-selector's
alt-drag / shift-click / alt-click gestures, which are otherwise discoverable
only through the controls' one-line hint.

```
tour/
  Tour.tsx  — the generic overlay: resolves targets, spotlights, positions
              the bubble, walks the steps (arrow keys / Esc wired)
  steps.ts  — HOME_TOUR (the search surface) + CARDS_TOUR (a paper's card
              home) + GRAPH_TOUR (the graph tools) + KNOWLEDGE_TOUR (the
              course) + READER_TOUR (the Reader)
              + SETTINGS_TOUR (the settings modal's own walk),
              and TOUR_KEYS, one seen-flag per phase
  tour.css  — backdrop (z 70) < spotlight (71) < bubble (72); the dimming is
              the spotlight's 200vmax box-shadow, so there's exactly one hole
```

## With and without Nova (v9.45.0)

Every list goes through `forNova(steps, nova)` in `App.tsx` before it
reaches `Tour`. With no AI model set up, Nova's own stops drop out. That
covers every stop staged on the open panel (`stage: 'assistant'`), every
stop spotlighting the astronaut or the panel (`NOVA_SPOT` /
`NOVA_PRESENT`), and any marked `needs: 'nova'`, i.e. stops about Nova's
gestures on a surface that stays (the Reader's highlight menu, the landing
bar's "While Nova answers"). Stops marked `needs: 'keyless'` take their
place: the landing bar's search-flavoured "Start here", and the cards'
"Some cards need AI". With a model, the keyless stops drop. The home tour
also waits for the first-run setup (`../setup/`) to close before it
auto-runs.

## Six phases

The app has six first-times, so the tour has six phases, each with its
own localStorage seen-flag: **HOME_TOUR** (the chat bar, its two toggles, the
data-source dropdown, and the three header drawers — Library, Assistant,
Sessions) auto-runs on first launch, before any paper is open;
**CARDS_TOUR** (a paper thread's card home: the paper, its tool cards, and since
v9.0.0 Nova, the launcher already on screen there)
auto-runs on the first card home, since v8.13.0; **GRAPH_TOUR** (the graph
tools, the ↑ back up to the cards, the detail panel, the astronaut that opens the
assistant — which docks on the Citation Graph alone — the lectures, the Q&A
researcher) auto-runs when the first
graph lands; **KNOWLEDGE_TOUR** (the graph's colours and gestures, the
legend, the folding course controls with 2D/Pyramid, the lesson panel and its
citations) auto-runs on the first course, since v8.14.0; **READER_TOUR**
(the text's live citations, refs and footnotes, the contents, the highlight
menu and the Reader Assistant's 🎓 since v8.38.0, the Text/PDF switch since
v8.40.0, the Knowledge Graph notes since v8.44.0 (only when a course has
put some there), the criticism notes since v8.54.0 (only once a Criticisms
card has), the ↑ back)
auto-runs on the first paper read, since v8.37.0; **CRITICISMS_TOUR** (the
Criticisms card: where its critiques come from, the numbered criticisms and
their real quotes, its contents, the ↑ back) auto-runs on the first one opened; **FRONTIER_TOUR**
(v9.90.0: the Frontier card, its window, the count and where it comes from,
the search and chips, the pager, the Columns menu, the sortable columns, one
citing paper, Look
again, the ↑ back) the same way; **SKYLAB_TOUR**
(what Skylab is; the folder on disk, the tree and making things; a note; a
notebook run; then Nova, the docked panel's stops and, last, its run-mode switch,
reorganized in v9.49.0, its tree stops staging `'skylab-tree'` so a folded
tree shows for them) auto-runs the first time Skylab opens, since v9.17.0. `App.tsx`
picks the list by which of the seven is on screen (Skylab first, since it
covers the rest) —
the same "?" click tours whatever the user is actually looking at. Swapping the `steps` prop mid-run restarts the walk from the new list's
first stop.

## The third list: the settings modal (v7.29.0)

`SETTINGS_TOUR` is not driven by `App.tsx` at all: `SettingsModal` mounts
`Tour` itself and launches it from
the ringed **?** beside its ✕ (auto-run once on the first open, under
`TOUR_KEYS.settings`). Its steps stage `<section>` or `<section>/<page>`,
which the modal turns into a nav click — the same staging contract, with a
nav in place of drawers. Every staged step uses the nav itself as its
`presentIf` proxy, since the nav is always there and the rows only render
once their section is.

**`Tour` renders into `document.body`** (a portal) wherever it is mounted,
and its layers sit at z 70–72, above the modal's 60. Until v8.16.0 it
rendered inside the modal, whose `modal-in` entrance (v8.11.0) animates
`transform` with fill `both`. That makes the modal a containing block for
`position: fixed` descendants, so the spotlight was placed relative to the
modal's corner rather than the viewport and missed every target.

## Staged steps — the tour opens panels

A step may carry `stage: '<name>'`: on entering it, `Tour` calls the caller's
`onStage(name)` and then **polls briefly for the target** (a just-opened
drawer needs a beat to mount) before spotlighting it — so the Library /
Assistant / Sessions steps open their own panel and the walk continues
inside it, and the graph-controls steps stage `'controls'` to expand a
collapsed controls panel (via `GraphExplorer` → `GraphControls`'s
`stagedOpen`) — since v7.9.0 that panel *starts* collapsed, so the staging
is what the walk relies on rather than a fallback for a reader who folded it
away. `'assistant'` does both jobs at once as of v7.10.0: it opens the panel
*and* reaches `Teacher`'s own `stagedOpen`, which unfolds the lecture section
— folded by default there too, and for the same reason. Entering a step with no stage fires `onStage(undefined)`, which is
the caller's cue to put drawers away again. **A tour leaves the screen as it
found it** (2026-11-29): everything a stage opened closes once the walk moves
off it, or the tour ends — the controls panel re-collapses, the paper the
detail stops selected (the most-cited one on screen but the seed, since
v9.81.0: the seed's panel has no ⋮ for Jump off) is deselected, Nova's panel closes, the lesson closes —
but only what the *tour* opened. Each site remembers whether it did the
opening, so a panel the reader already had open stays open. Consecutive stops
with the same stage keep it open throughout. A staged step's target may
not exist (or be visible) at mount, so its walk-membership is judged by
`presentIf` — an **existence** check, not a visibility one, because it gates
on the *data condition* (the lecture-scope picker only renders once a lecture
has been played; the ✕-able panel steps probe their toggle button) while the
staging is what makes the element visible when reached. A staged step with no
`presentIf` is assumed stageable. A staged target that never shows within the
polling window drops its stop and the walk moves on (the bubble stays
hidden while it waits, so a stop that never shows doesn't flash up first) — so conditional UI like
the scope pickers simply joins the tour once it exists, and a "?" re-run
teaches more as the panel grows.

**The tool tours share one order (Patrick, 2026-11-17).** What you do on the
surface first (a stop on the canvas itself: the Citation Graph's "Click on a
paper to open it", the Knowledge Graph's "Click on a node for its lesson"),
then its controls, then the way out (**Return to menu**, the ↑, titled the
same in every tool's tour, after any "Back to …" pill), then Nova, then the
legend, then the find bar, then the panel a click opens (the graph tours
reordered since, below). The Citation Graph
was reshaped to it first: its canvas got a `data-tour="graph"` anchor and
the legend a `data-tour="legend"` one, "Open a paper" (pointed at the
controls' hint line) became the opening stop, and Nova's chat stops moved
out; they came back as the shared Nova stops below, which every tool tour
now carries.

**The graphs' panels moved up (Patrick, v9.81.0).** Both graph tours open by
saying *click something*, and the panel that click opens came 20-odd cards
later, after the controls and every Nova stop, so the main feature arrived
last. They now run: the click, **the panel it opens** (the Citation Graph's
seven detail stops: the panel, then **Pin it in place** on the pin alone and
**Jump off from here** on the ⋮ alone, once one stop over both, the Knowledge Graph's six lesson stops, then its
Synthesize stop), what's always on the canvas (**legend → help ⓘ → find**,
the ⓘ being each graph's bottom-center gesture list, `graph/controls/GraphHelp`,
its stop titled **Hints and Tips** on both and summing the list up in a step's
optional `bullets`, the one stop shape that lists rather than tells),
the folded controls, the way out (any "Back to …", then Return to menu), and
Nova last, its stops long and the same on every page. The other tool tours
keep the shared order below. The Reader followed: the paper, then what sits on it (Give
Lecture On Paper, the margin notes from the Knowledge Graph and Criticisms),
then reading it (citations, the highlight menu, ⌥-drag boxes, each its own
short stop), then Contents and Text or PDF, Return to menu, and Nova. Its
citation stop targets the first in-text `.reader-cite`, so the arrival scroll
brings one into view; its Contents stop stages `'contents'`, which `Reader`
(via the `tourStage` prop) uses to open a folded rail, folding it again after.
Criticisms came last, the same way: the card and its source line, then one
criticism taken apart on the first one in the list (its heading, a quote,
the citer's Open and Show buttons, Show more), Gather again at the end, then
Contents (staged `'contents'`, through the same `useTourRail`), Back to
reading when it applies, Return to menu, and Nova.

**`'lesson'` (the Knowledge Graph's panel stops, 2026-11-17).** The lesson
panel had one stop on the graph, "Click a node for its lesson", a single
paragraph covering the panel, its images, its ⋮ menu, Known, selection,
Synthesize and hiding (Patrick: far too long, and most of it about a panel
that wasn't open). Reshaped at review: the graph's opening stop and the
click merged into **Click on a node for its lesson** (what the colours and
arrows mean, click to open, double-click to break down), followed by
**Synthesize multiple lessons** (Shift-click / Alt-drag, "◆ Synthesize",
"✓ I know these", Delete, the red hidden count), then the course
controls, **Return to menu** (the ↑ back up to the paper's cards: the Citation
Graph's stop, its words fitted to the course; every tool's tour titles that
stop "Return to menu" since this review), Nova's launcher, the legend and Find. The panel's own parts each
get a stop staged `'lesson'`, in this order: the panel, Known (🤔/💡),
**More options** (the ⋮), its links, **Highlight a passage** (the pictures,
the status line and Quick response folded into the highlight menu's stop),
and the footer (Break it down, Next lesson).
`KnowledgeNetwork` (via App's `tourStage`) opens an item when none is open:
one whose lesson is written, else the first concept in the course **without
writing its lesson**, because a tour must never bill. It closes what it
opened when the walk leaves the stage, and leaves an item the reader opened
alone.

## The contract

`Tour` is data-driven and dumb: a `steps` array of
`{ target, title, body }` where `target` is a CSS selector, plus one
`onClose(completed)` callback. **Mounting starts the tour**; the caller owns
open/closed state and what "seen" means. Steps whose selector matches nothing
— or matches a hidden element (`checkVisibility`, so a collapsed panel's
children skip too) — are dropped at mount, and the counter reflects only real
stops, so one list describes the *maximal* tour: the year/citation sliders
only render on graphs that span a range, the lecture grid needs the assistant
panel open, and none of that needs step-list logic.

Targets are marked with `data-tour="…"` attributes where the controls render
(`search/Search.tsx`, `graph/controls/GraphControls.tsx`,
`detail/DetailPanel.tsx`, `teacher/Teacher.tsx`) rather than by reusing style
classes — a rename-safe, greppable contract between `steps.ts` and the DOM.

## Who drives it

`App.tsx`: auto-runs each phase **once ever** (guarded by its
`TOUR_KEYS` localStorage flag) — home on first launch, graph on the first
graph — and re-launches the current phase from the header's always-present
**"?"** button (`.tour-launch`). Done, Skip, ✕, and Esc all mark the phase
seen — the auto-run never nags twice; re-runs are a deliberate click.

## Placement

The bubble prefers the target's right (the controls live top-left), falls back
to the left, then below, and always clamps into the viewport; the spotlight
tracks its target every animation frame (only re-rendering when the rect
actually moves), not just on resize and scroll — on a fresh window the
first-launch tour starts while the layout is still settling (fonts swapping
in, panels animating open), none of which fires an event, and a rect measured
once left the spotlight beside its target. If a step's target
disappears mid-tour — its panel was closed under the spotlight — the stop is
dropped rather than pointing at nothing.

A target off screen is glided into view on arrival, centred, with the same
smooth scroll as the Reader's contents jumps (instant under reduced motion;
once, so it never fights the reader's own scrolling; a target already on
screen isn't moved). The scroll is **glided back when the walk moves on**
(2026-11-30): the stop notes where each scrolling ancestor and the page sat
before it scrolled and restores them as it leaves, the tour's end included.
So the Reader's note and citation stops scroll down the paper to their
target, and the next stop starts from the top again.
A stop that arrives while the last one's glide back is still under way
notes where that glide is *headed*, not where the pane happens to be on its
way (`RETURNING`): otherwise two scrolling stops in a row each inherited a
halfway point, and the walk's last glide back stopped short of the top.

**A scrolling stop rides with the page** (2026-11-30). Its spotlight and
bubble stay hidden, the screen dimmed, until the target has glided into the
window; then they appear on it and stick to it with no easing (`riding`
drops the spotlight's 0.18s transition), as if part of the page. The same
holds while a glide back is still moving the page under the next stop. A
target that never lands wholly in the window shows after 1.2s anyway.
Before this, the box and bubble showed first and the paper slid in behind
them, the eased spotlight trailing its target.

## Motion (2026-12-22)

The tour **fades in** over the app and **fades out** when it ends: the
backdrop plays the modals' `backdrop-in` / `backdrop-out` keyframes, and the
spotlight and bubble ride along as its children. It's opacity only, never a
transform, because a transformed backdrop would become the containing block
of its fixed children (the v8.16.0 miss, above). Ending is two steps: Done,
Skip, ✕ and Esc set `leaving` (how the tour ended), `ui/usePresence` keeps
the overlay mounted through the exit, and `onClose(completed)` fires once the
exit is over. Under reduced motion, or in jsdom, that happens at once. A tour
with no stops at all still closes immediately, since nothing was ever shown.

**Each card fades in where it lands**: on every new stop, and when a
scrolling stop's target arrives. The fade is a short rise played with
`element.animate` from a layout effect rather than a CSS class, because
restarting a CSS animation means remounting the bubble, and that would take
the keyboard focus off Next. It's skipped under reduced motion.

## How it's verified

`test/tour/Tour.test.tsx` (jsdom/RTL): absent-target skipping and the honest
counter, Back/Next/Done walking, the jump select, all three quit paths,
arrow-key navigation, and the no-targets-at-all immediate close. Pixel placement and the spotlight
look are browser-pass items.


## Anchors after the shell rewrite (v7.8.0)

The header is gone, so the steps that pointed at it moved. The two Sessions
steps (a button and its drawer) became one `[data-tour="rail"]` step, since
saved graphs are now a band in the rail rather than a drawer behind a button;
`[data-tour="provider"]` moved onto the rail's data-source entry; and
`library-panel` sat on the Library modal's card (v7.32.0 — it was the drawer
`Sources` kept a variant for until then). From v10.0.0 to v10.6 the library
was a section of the open rail, its stop on `[data-tour="rail-library"]`;
the modal's stage and `library-panel` went then (no stop had staged
`'library'` since 2026-11-30). Since v10.7.0 "Your library" is a stop on
the bottom band's 📚, `[data-tour="library-btn"]`, saying a source is added
to an exploration from its Sources ＋, and the "Chats, papers and sources"
stop names the three groups. Since 2026-12-24 it walks with the band's other
buttons, in the band's own order (Skylab, Sentinel, Library, Skills,
Settings), unstaged like them since the 📚 shows on a folded rail too
(Patrick: it was a `'rail'` stop among the threads', and read as missing).

**The home tour's order (2026-11-30).** The conversation and the rail come
first, each split into four short stops ("Every answer is a way in", "One
chat, every view", "Ask across papers", "Sort a busy chat"; "Your
explorations live here", "Make room", "Chats and papers", "Rename, delete,
re-summarize"), then the
bar ("Start here", "Type @", "While Nova answers", the model and 📚
pickers), then the filters and the data source, then the rail's buttons in
their own order: Library, Settings, light or dark (`theme-btn`), and Help
(`help-btn`), which says every page has its own tour.

The first rail stop spotlights the whole rail; the next three narrow to what
they describe (Patrick: a box round the whole rail said too little):
`rail-threads` (the open exploration's Chats and Papers groups),
`session-row` (the open exploration's row) and `rail-collapse` (the helmet
row). The first two exist only with an exploration open, so on the landing
page each falls back, through a `:not(:has(…))` clause in its selector, to
the explorations list (`rail-explorations`) and its first row; the second is
skipped only when there are no explorations at all. That test reads the
rail's `data-explorations` count, not the rows themselves: a folded rail
renders no rows at mount, before the stage unfolds it, so a row-based
`presentIf` dropped the stop whenever the tour started folded. All four stage
`'rail'`, which `App` uses to unfold a folded rail and fold it again once the
walk moves past them (the same remember-what-it-opened rule as Nova's
panel). While a stop is on an element, the tour marks it
`data-tour-spot`, and `shell.css` uses that to show the ⋮ and ＋ that
otherwise wait for a hover: a stop about a menu should show its button.

Worth remembering when moving anchors: `presentIf` **silently skips** a step
whose target is missing. That is the right behaviour at runtime and a poor one
while editing — a typo'd selector doesn't fail, it just quietly shortens the
tour.

**Nova's panel is shared stops.** `NOVA_PANEL_STOPS` (the turns, the
exploration and chat pickers, the chat's ⋮, the "Showing:" filter, the chat bar, and the bar's model and 📚
buttons) is spread into the cards tour and every tool tour (Citation
Graph, Knowledge Graph, Reader, Criticisms, and Skylab since v9.49.0) after its own Nova stop, staged `'assistant'`. The
filter and the 📚 only render when they apply, so they carry no
`presentIf` and drop out quietly when absent. The anchors are
`assistant-turns` (`teacher/Teacher`'s scroller), `dock-exploration`
(`assistant/DockExplorationPicker`, v9.24.0), `dock-chat` and
`dock-chat-options` (`assistant/DockChatPicker`, the ⋮ that was the 🗑 until v9.31.0), `chat-filter`
(`assistant/TagFilter`), and the bar's existing `ask`, `source-scope` and
`model-picker`. The home tour's 📚 and model stops share their wording,
and so does **Tags, and editing a question** (`TAGS_BODY`, v9.59.0): what a
question's tag means, that an edit keeps it, and **Chat from current page**. It
is one card in every shape of the chat, full screen (the home tour, on
`assistant-turns`) and docked or popped out (the panel's stops), because
Patrick judged the tag rules confusing without it.

**Nova's presence is its panel, not the astronaut.** Beside a paper the panel
is always mounted, open or folded, so Nova's stops gate on `assistant-panel`
(`NOVA_PRESENT`). Each tool's own Nova stop points at the astronaut when the
panel is closed, or at the open panel (`NOVA_SPOT`). Gating on the astronaut
alone dropped every Nova stop when the reader already had the panel open. The
cards tour's "Meet Nova" points at the astronaut first. Every tour's panel
stops then open with `CHAT_WITH_NOVA` ("Chat with Nova"), staged
`'assistant'`, which opens the panel and says what just opened. The shared
`NOVA_PANEL_STOPS` then start with **Dock it, or pop it out** (v9.81.0,
Patrick: its own card, once the tail of "Chat with Nova"), outlining the
dock buttons and the ✕ together (`data-tour="nova-dock"` on Teacher's
`.teacher-head-right`). On the Citation Graph it follows "Answers you can
trace", on the Reader "Quotes you can trace".
