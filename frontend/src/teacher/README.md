# `src/teacher`

**The one assistant** (v9.0.0, the OnePager's "One assistant", stage 3).
One composer serves chats and every view of a paper: full screen as a
chat's landing surface, else **docked beside the view**, against the right
edge or along the bottom (the header's dock button), or floating over it as a
window that pops out of the astronaut (v9.15.0, the button beside it): it
opens in his place and moves by its title row (`floatSpot.ts`, pure
placement: pinned at his corner nearest the view's own, kept a margin
inside), and behind the floating astronaut when
closed (`assistant/AssistantLauncher`). Below 900px it covers the view
instead of squeezing it, and Esc from inside puts it away. Until stage 3 it
docked beside the Citation Graph only (since v8.15.0), and the Knowledge
Graph and the Reader docked panels of their own; now they lend it their
words, their asking and the Reader's passages (`assistant/views`:
`useCourseView`, `useReaderView`), and `Teacher` sends through the view's
`ask` when it has one, else through `useConversation` as it always has.

It talks in **the dock's chat**, the chat you were last in (`store/chats`),
each question tagged with where it was asked (`ChatMsg.tag`, shown by
`assistant/useTurnTags`). A turn is the view's own when its question was
asked here (`owns`): only those it retries, answers quickly or re-routes,
since a turn asked beside another view needs that view's context. A turn
from another view links there instead (stage 4a, `elsewhere`): clicking it,
a `[n]`, a quote or a beat goes to that view and lights it (a course's
concepts too, since v9.71.0, and a lesson it read opens there). Once a chat
spans places, `assistant/TagFilter`'s menu over the transcript shows one at
a time. Before a question goes out, `placeOrHere` asks where it is about
(stage 4b, `api.routePlace`) when the exploration has another paper it could
mean; placed elsewhere, or across several papers (stage 4c), it is asked
there (`assistant/askAt`), and its bubble offers "Ask from … instead"
(`askInstead`), from the moment the question is placed: clicked while its
answer is still coming (v9.72.0), that answer stops and the exchange goes
(`turnsDroppedFrom`, as an edited question's does), so the question is asked
again where it was typed rather than twice.
A paper holds no conversation of its own, so
opening another paper keeps the conversation and changes the canvas under
it; a discovery for a paper no longer on screen waits on that paper
(`pendingDiscoveries`). Elsewhere Teacher stays mounted but hidden, so a
running answer keeps streaming. With the graph up, the composer names its
subject and scoped paper count.

**Why the graph alone** (Patrick, 2026-10-09). Beside the cards and the
Knowledge Graph this assistant could only answer seedless. `@thread`
borrowing assumed a thread *was* its graph conversation; v8.25.0 answered
that by making a reference address a **chat**, a thread and a tool, so the
Knowledge Graph got an assistant of its own rather than this one. v9.0.0
kept the panels apart but gave them one conversation: a chat is a thread of
its own now, and a tool is where a question was asked (its tag). One panel
for all of them is the OnePager's "One assistant", stage 3.

## Sending and streaming

`Teacher.tsx` owns input, menus, scope controls, scroll behavior and transcript
rendering. `composerDraft.ts` (v8.31.0) hands its input a draft from outside:
the rail's Papers ＋ opens a chat with `@` typed. The composer remounts with
every thread, so the draft waits until a General chat's composer mounts (or
hears the event, if one is already up) and takes it once; a docked one leaves
it. The draft is addressed to the new chat (v8.32.1): the ＋ hands it over
before the switch, so the General chat being left hears it first, and before
the address it took the `@` and was remounted away with it, which left the
first new chat empty. A chat that opens with its draft waiting skips the
bar's entrance (`drafted`, v8.32.1): the `@` list opens inside the bar's block,
and the block's fade left the list see-through over the landing picture.
`useConversation.ts` asks the router whether the message wants the
researcher or lecturer; graphless conversations bypass that choice. The routing
label lets readers correct a model-selected destination **in either
direction**: `lectureInChat` and `ask` both take a `routed` flag and stamp
their turn (`turnRouted`) only when the router chose them, so *"Answered as a
question · Answer as a lecture instead"* is the mirror of *"Answered as a lecture ·
Answer as a question instead"* (the answer side's stamp was missing until v7.27.0). A
retry or a graph-free question carries no stamp and so no offer — those were
never a choice a model made. **A correction is stamped too** (v9.72.0,
Patrick: "at any point I should be able to switch"): switched to a question,
it reads *"Answering as a question · Answer as a lecture instead"*, and the
reader can flip between the two as often as they like (until then it went
unstamped, to avoid ping-pong — which turned out to be what was wanted).
**The offer shows the moment
the route is known** (v9.72.0, Patrick: it used to wait for the answer to
finish), reading *"Answering as a…"* while the turn is still written; taken
then, `reroute` stops the run and drops the exchange, as ⚡ Quick response
does, and asks the other way, so it **replaces** a half-written turn where it
*appends* to a finished one. Another question's answer in flight still holds
the offer back, since the two would abort each other. The transcript follows the
bottom while an answer builds **only if the reader is already there** —
scrolling up mid-answer to re-read must not be fought. A question sent from
the bar follows the same rule (Patrick, 2026-12-31, reversing 2026-12-18's
glide for every question): from the bottom it is followed, and from further
up the transcript **stays where it is** (`followOrStay`). **Whenever the reader
is up from the bottom**, a small bubble over the bar (`ChatBelow`) is the
quick way back: the hopping dots while Nova answers, a ↓ otherwise. A click
on either glides down, and reaching the bottom any way puts it away. The exception is a **button** that asks: a
reroute, an edit, Explain on a highlight, or one from another view (Fix with
Nova), noticed by the chat's question count rather than by a call here. That
is a request to see the answer, so it **glides** down (one smooth scroll,
then a snap to whatever streamed in meanwhile; the follow holds off until it
lands).

**With no chat to talk in** (2026-12-18), the docked panel shows a line and a
**Start chatting** button (`newDockChat`) in place of the transcript: the
exploration's chats were deleted, or its only one was a search box and went
when the paper it found opened (`store/chats`'s `searchOnly`). The bar stays
usable: a question sent starts a chat (`newDockChat`) and is asked there
once the panel has it (`queuedAsk`), through the ordinary send path. A button
that asks for the reader (Give Lecture, Explain, Simplify) starts one too, in
the ask itself (`assistant/askAssistant`'s `chatToAsk`, 2026-12-29). Opening a paper from such a
chat doesn't open the dock either, as following a real conversation does:
there's nothing to keep in view. Lectures are ordinary
chat replies with beats, including real figures and citations. (A `/lecture`
command was the explicit path from v7.21.0 to v7.23.0; asking in words
replaced it once the router could read everything the command said, and more.)

**Which papers a turn is about is one rule, shared by both agents**
(v7.24.0, `scope/README.md` has the full story): what the message asked
for, else the hand-picked selection, else what passes the view filters.
`send` resolves it **once**, with the router's `scope`/period in play — "the
references", "the seed", named papers (one more call, `resolveRoutedPapers`,
with titles/authors/years only), "between 2016 and 2017" — and hands the
same `ResolvedScope` to `ask` or `lectureInChat`, which stamp it on the turn
(`ChatMsg.scope`, shown as *"Scoped to the references, 2010–2019 · 12
papers"*) and never read the store for it again. A message scope **becomes
the selection** (`nodeSelectionSet`: ringed, drawn even where a filter would
hide it) and stays after the turn, like a pick made by hand — Patrick's
call: a request that changes the scope changes it, it does not borrow it. A
message scope that matches nothing **fails the turn in words** for either
agent, never falling through to the next rung, and leaves the selection as
it was. A correction (`reroute`) or a retry re-resolves the turn's *stamped
request* against the graph as it stands now, sets the selection again, and
re-asks. Callers that skip routing (graph-free asks) take `selectScope`, the
default.

Every lecture ends with all of its beats' papers lit and its bubble active —
the same state as clicking the bubble — rather than the last beat alone,
which read as the lecture pointing at its ending rather than at what it
covered.

Bare paper mentions and pasted paper ids open paper threads, through
`seedPaper`: onto the paper's graph when the reader is on the graph tool, onto
its cards otherwise. Paper mentions
inside questions attach those papers without changing the graph. The same `@`
dropdown lists this exploration's other discussions above the paper results;
choosing one inserts `@thread[Title]`, which `readMessage` keeps away from the
paper scout so a bare thread mention can never launch a literature search.
On the General chat a whole-message `@phrase` opens the list on its **search
row**, selected by default: Enter runs the full search, however far the
lookup has got (v8.29.0). A paper or thread is taken only once arrowed onto
(hovering selects nothing). There, in the quick search, a paper opens:
clicking its row, or Enter on it, seeds its thread (`openMention`, v9.29.0).
Its **Chat about** button, or Shift+Enter, attaches it as a chip that waits
for the question. A thread always attaches, and inside a sentence, or docked,
so does a paper. The
composer feeds its resolved-mention keys back into the dropdown so a picked
title ends its mention rather than the question after it becoming the query.
See `../mentions/README.md`.

`useConversation.ts` captures the conversation key when a run starts. Background
tokens and beats land there, and discoveries are held for that thread if it is
not visible. Highlight and error effects consult the current store before
changing the screen. Controllers are retained by thread so returning to a running
discussion can stop it. A successful terminal response marks the turn complete;
aborted or failed partial prose remains visible but never enters model history.
⚡ **Quick response** (v8.30.0, `quickAnswer`) is the one stop that replaces
rather than keeps: on an answer still searching it aborts the run, drops the
working exchange (`failedTurnDropped`, as a retry does) and re-asks the same
question with `quick: true`, the researcher with no tools. `ask` keeps what
it was given in `lastAsk` (the question, named papers, scope and filters),
so the quick answer is about exactly the same papers.

**A sent question shows at once** (`awaiting` in `Teacher.tsx`; Patrick,
2026-10-30). Its turns appear only once it is routed: where it is about
(`placeOrHere`), then lecture or answer on the Citation Graph, or guide or
answer in the Reader, a server round trip each, so the chat used to sit
unchanged for a second after Enter. Now the question and an answer with the
"Thinking" dots stand in from the moment it is sent, hidden as soon as the
chat grows and cleared when the ask settles (a failure, or a lecture taken
to another view, leaves nothing behind). The bar refuses a second send
meanwhile, which the Reader's own routing never did, and its button shows
the hopping dots. **Not in an empty chat** (`standIn`): there the bar sits
centred until the first turns move it down, so a stand-in flashed mid-screen
and then jumped (Patrick). It stays put, the button's dots saying the
question was heard, until the router is done and the move plays as before.
**The bar's ring turns while Nova works** (`.teacher-ask.is-working`,
`teacher.css`; Patrick): from Enter until the answer is done, the light-blue
focus ring holds and three faint white streaks sweep round it, a conic
gradient masked to the ring and turned through a registered `@property`
angle. Reduced motion keeps the ring and drops the streaks.

✎ **Editing a question** (`editQuestion` in `Teacher.tsx`) is the reader's
own replace: any question in the chat opens in its bubble (`ChatMessage`'s
`onEdit`), and Resend **cuts the chat there** (`transcript.turnsDroppedFrom`),
dropping it and every exchange after it, which answered a question that no
longer stands, and asks the edited words from that point (Patrick,
2026-10-30, as ChatGPT does; until then only the latest question was
editable). It is asked where it was asked, not placed again: the view on
screen asks its own questions as the bar would. **One asked in another view
takes the reader there** (2026-12-29, Patrick; `goAndAsk`): its tag's view
opens and the panel that arrives asks it (`assistant/pendingAsk`), so a
Skylab or library question, which needs its file or source on screen, is
editable from anywhere (until then it was only beside its own). The chat is
cut on arrival, not before, so a view that never opens loses nothing. A
General question, or one across papers, is asked at once and the chat opens
full screen. The turn keeps where it was edited from (`placedFrom`), so its
bubble offers **Ask from … instead**, which goes back there and asks. **A
place that has gone** (`assistant/tagPlace`: a paper or source no longer in
the exploration, a course not there, a Skylab file that can't be read)
leaves the edit to be asked where the reader is, with a new tag: this
view's, or General. Lecture folds chosen on the dropped turns are forgotten, or they'd
land on whichever turns take their indices. **Every question, a button's
too** (Patrick, v9.59.0): until then only what the reader typed
(`ChatMsg.typed`) was editable, on the thought that a lecture's request or
an Explain was Nova's boilerplate; editing them is creative freedom, and the
chat reads the same everywhere. The bar still stamps what it types
`ChatMsg.typed` (never a quoted passage or a button's message), and an
edit goes out stamped, but the stamp no longer gates the ✎. An edited
lecture request goes the bar's way, so the router decides again: still a
lecture, or now a question (and the other way round). A highlight's
passage keeps its places, boxes and labels while the quoted words are
unchanged (`questionPassage` on the old and new text), and drops them once
the quote is edited. **The tag stays** (Patrick, v9.59.0): an edit is
asked where it was first asked (its place still there), since the answer was grounded there and most
edits fix wording, not place. Edited away from that place, the box offers
**Chat from current page** (`ChatMessage`'s `editHere`, a compact
`ui/Switch`, off each time the box opens; Patrick named it and wrote its
tooltip). In a narrow chat the edit box's row gives way in steps rather
than wrapping (a container query on `.chat-edit`): the switch's words take
an ellipsis, then Cancel and Resend become ✕ and the send arrow, then the
switch stands alone on its tooltip: ticked, it goes the bar's way here and
takes this view's tag, a quoted passage's places left out because they
point into the other paper. Not offered where nothing can be asked yet (a
view still loading). The tour explains tags and edits in one card, **Tags,
and editing a question**, in every shape of the chat (`tour/steps.ts`'s
`TAGS_BODY`). A working answer is stopped first,
and released from the chat's in-flight slot (`stopChat`) so its run ends as
superseded and never marks the new turn failed. The question goes the way
the bar would send it, minus the placing: a view's own ask, the paper an id names, a search again for a
direct search (`ChatMsg.searched`), else `send`, with its `@` chips kept
(`withBody`) and docked paper chips found on the graph again by title.
Both bars, and the edit box, use the browser's own spellcheck (`spellCheck`,
`autoCorrect`): typos are underlined, never silently rewritten, so `@`
mentions, ids, titles and math stay as typed.

## History and cross-thread knowledge

`history.ts` supplies one conversion for normal sends, retries and borrowed
history. A lecture's heading and beat prose become the assistant's content even
though its `text` field is empty. Failed and unfinished exchanges are excluded,
and `<<FIG n>>` placement markers are stripped. Every research request carries
client history; the backend no longer maintains endpoint-specific copies.

Each request also carries a sibling index: titles and summaries from this
exploration only, **one entry per chat** since v8.25.0 (a paper thread's
Citation Graph and Knowledge Graph each, labelled `PPO › Citation Graph` and
`PPO › Knowledge Graph`; `store/chats.ts`). The `@` dropdown lists the same
chats. Explicit `@thread[Label]` references attach that chat's completed
history, a course chat with its course's outline; a bare `@thread[Title]`
from before still means the thread's Citation Graph chat. The server bounds sibling count, summary length, history turns and total
borrowed text; it labels the result as quoted background with independent paper
numbering. Replies show a `Context from` line linking to explicitly attached
threads. Borrowing a discussion never silently swaps the canvas.

Since v9.32.0 a mention can name a chat in **another exploration** (a
library source's space too, until v10.7.0), as `@thread[Space › Chat]` (the
OnePager's stage 2b, `mentions/spaceChats.ts`). `history.ts`'s async
`mentionContext` puts those chats' histories ahead of the sibling index and
stamps them on the turn with their space, so the chip opens there:
`useConversation` and `askAssistant` await it once per question, after
the turn has started.

## Scopes and citations

Source exclusions remain panel-local; the uploaded-source list is shared Redux
state. `scope/resolve.ts` owns paper scope, for lectures and answers alike; a
discovery is in scope on the same terms as any other paper (eligible,
selected or named — no longer kept regardless for the researcher). Scope
changes do not invalidate earlier answers; each turn keeps its own stamp.

Paper citations highlight their node on the current graph, toggling off on a
second click. Graph icons on search references open or resume that paper's
provider-specific thread directly, on the same rule (graph from the graph,
cards from anywhere else). There is no intermediate paper modal.
Whole-answer and beat clicks highlight their cited papers — for a lecture
turn, the bubble lights every beat's papers at once (the lecture's whole
scope), a beat lights its own. `ChatMsg.graph`
remains for migration and lecture scope counts; observed grounding provenance
(papers, sources and web actually consulted) stays.

The transcript renders Markdown and KaTeX math, structured source references,
streamed tool traces, inline figures and expandable lecture beats. All of that
stays on its turn across save and restore. `transcript/README.md` describes the
rendering boundary; `../figures/README.md` (the shared folder, since v8.24.0)
describes figure placement.

## The composer's notes and the 📚 picker, shared (v8.25.0)

Four pieces of the composer are shared with the Knowledge Graph Assistant
(`knowledge/assistant/`), so the two bars read as one:

- **`ComposerNotes.tsx`**, the quiet lines over the bar: what the message is
  about ("Asking about PPO · 18 papers"), a hand-picked selection, and what
  answers also draw on. In a narrow panel they used to wrap into a block of
  grey text crowding the bar (Patrick, 2026-10-17). Each now keeps to one
  line, ending in an ellipsis with its full text on hover, and an ⓘ
  (`ui/InfoTip`) appears beside them,
  holding them all in full, whenever one is cut. That is **measured**, not
  read off the panel's width. The icon is inset above the bar’s straight edge,
  just before its rounded right end. The bar's placeholder keeps to one line the
  same way (`teacher.css`), where it used to wrap under a one-line bar. The
  ⓘ also always holds **the `@` tip** in full (how to name a paper or bring
  in another chat), and the placeholders name `@` again, cut short by a
  narrow panel (Patrick, 2026-10-17).
- **`@` attachments** (`mentions/AttachedChips`, `mentions/attachments`): a
  pick from the `@` list is a chip over the bar, not text in the question
  (v8.29.0), in this composer and the Knowledge Graph Assistant's alike, and
  a sent question shows the same chips above its text. Chips alone send
  nothing: Send waits for the question, and the placeholder asks for it.
- **`ModelPicker.tsx`** (v8.33.0), the Model picker beside 📚, a small network icon (a chip in the landing
  row, an icon in the docked bar): which model the researcher answers on in
  this conversation, from what `GET /api/settings/models` lists (fetched on
  each open, so a key added in Settings shows without a reload), under a
  "Settings default" that goes back to Settings → Agents. Listing takes a
  second, so a fetch shows the shared `.spin` (Patrick, 2026-12-16): beside
  "Loading models…" where the list will go on the first open, and beside the
  "Select Model" header (until 2026-12-18 "Answer with") while a later open refetches behind the list it
  already has. Each row carries its full name as a tooltip, for one the
  popover cuts short. The pick is the
  conversation's (`Conversation.model`), sent with its every ask and read by
  the assistant's `main._model`; docked, a dot on the icon says the chat has
  its own. The bar's popovers stay one-at-a-time (`openScope`). On the
  empty landing chat its popover drops down from a bar centred mid-page, so
  it measures the room left and cuts its scrolling list (the only part that
  scrolls) to end 8px clear of the window's edge, however small that makes
  it; the wheel scrolls it in the smaller box. It never flips over the
  question box (Patrick). Measured in Patrick's browser, not guessed: two
  blind tries missed, because the shared `.scope-pop` cap made the popover a
  scroller of its own, and then because a 120px floor on the list still
  overran the 150px left under the landing bar.

**`ResponseTimer.tsx`** (v8.33.0) times each answer, pinned to the top
right of its block in the transcript (level with the "7 steps" toggle, or
in a slim header strip of its own when there are no steps: a float squeezed
every line under it, `teacher.css`) (`transcript/ChatMessage`, so every
chat's answers wear one): a running clock while the answer is on its way,
then a dimmed clock and duration. Both use whole elapsed seconds (and minutes
for longer answers), with a monochrome icon matching the readout. The completed
readout keeps “Responded in” in its accessible label, without the visible prefix. It was first a single readout over the chat bar;
Patrick wanted it on the answer it times. The times are the turn's
(`ChatMsg.startedAt` / `respondedIn`, see `store/README.md`), so a
background answer keeps its clock across thread switches and a finished
one keeps its time across a reload. A failed or stopped answer never
completes, so it shows none.
- **`SourcePicker.tsx`** and **`useSourceScope.ts`**, the 📚 picker and its
  choice (tracked by exclusion, so a new upload is searchable by default).
  Each chat keeps its own choice, saved with it (`store/explorations`'
  `ChatChoices`, Patrick, 2026-12-24), as are its model and its ▽ Paper
  filters: held in the panel's state, the picks and the filters reset on
  every switch of view or exploration that remounted the panel (the filters
  also carried over to the next chat), and none outlasted a reload. Since v8.28.0 it is named **Library
  filters**, beside **▽ Paper filters** (`search/SearchControls`); it said
  "All sources" beside a "Filters" chip until then, and readers couldn't tell
  which narrowed what. The trigger wears the name alone: the state ("· 2 of
  5", "· off") is in its tooltip and in the "Answers also draw on 2 sources
  (📚)" note over the bar, which shows in every panel shape now, not just
  docked. Narrowed, the chip also wears a red corner badge with the count
  that's in (on the docked icon too) (`.chip-badge`, `search.css`), as Paper filters wears its
  applied count — the same badge the graph's nodes wear for hidden
  children. Where it sits depends on the panel's shape: docked, it is a round
  icon inside the bar, never lit (its badge says it's narrowed),
  with no row under the bar at all; on the landing chat it is a labelled chip in the row under the
  bar, beside the paper filters. The filters are the landing chat's alone:
  docked, nothing searches papers — the assistant's `citations` view runs
  the researcher with `paper_search=False`, and `@` offers chats only (`useMentionSuggestions`'
  `withPapers`, as the Knowledge Graph's assistant always has), so a bare
  `@words` there is just text in a message — and `Teacher` neither shows the
  filters docked nor sends them (`activeOptions`).
  The picker also comes and goes with the library, in two beats. The first
  upload opens the chip's slot, so its neighbours in the row or the bar
  glide aside instead of jumping, and then the chip slowly rises and fades
  in from nothing. Deleting the last source sinks and fades it out, then
  closes the slot
  (`.source-presence`, a one-column grid whose track grows from `0fr`, plus a
  -6px margin that cancels the flex gap). The exit runs through
  `ui/usePresence` and keeps drawing the last sources it had, so the badge
  never flashes a "0". The entrance needs the picker to have seen the
  library loaded and empty first, so the startup fetch and a remount between
  landing and docked don't replay it. Pinned by
  `test/teacher/SourcePicker.test.tsx`.

The panel's title is **"Nova — your AI research assistant"** in every view since v9.0.0, the astronaut's
name (Patrick); every place the UI said "the assistant" says Nova now. It was
"Citation Graph Assistant" from v8.25.0 ("AI Teacher & Discovery" until
then), beside a "Knowledge Graph Assistant" and a "Reader Assistant".

## Docked: closing and reopening

Beside a graph the panel's ✕ slides it off the right edge, and reopening
slides it back (`panel-out` / `panel-in`, v8.9.0). It never unmounts — that
is what keeps the conversation — so `ui/usePresence` only delays the
`.collapsed` class (`display: none`) until the slide-out has played. The
slide-in is tied to the **reopen** (`reopening`, set when `collapsed` flips
false), not to the class, so the panel arriving with its graph is left to
the graph's own entrance.

## The landing

With no graph and an empty transcript the composer is the whole page: the
astronaut painting, the greeting, then the bar, rising in together on one
entrance. The painting is **two cuts of one full-bleed image**, both oval and
the same proportions, picked by theme in `teacher.css`:

- **Dark** is the painting as painted, its rectangle dissolved by an elliptical
  `mask-image`, so the nebula thins into a page whose navy is close to its own.
- **Light** can't fade that way — dark paint at partial alpha over off-white is
  a grey haze — so its oval is *painted*: the image sits on white paper inside
  a watercolour brush edge, and `mix-blend-mode: multiply` turns the paper into
  exactly the page colour. The edge was lifted from an earlier, square version
  of the painting and remapped onto an ellipse (measure where its paint ends in
  every direction, smooth away the square, keep the brush wiggle).

The empty General/new-exploration entrance takes 550ms for both rise and fade,
with the composer following the picture and greeting by 120ms.

**A theme switch replays the entrance** for all three parts at once. The
effect restarts their CSS animations in place through the Web Animations API
(`getAnimations()` → cancel, play) rather than remounting — a remount would
drop a half-typed question. Both WebPs live in `frontend/public/`; the
full-size source paintings are deliberately kept out of the repo. The images
are decorative (`alt=""`): the greeting is the content.

**Nova in the margin (v9.7.0).** Once a full-screen chat has a conversation,
and the painting above the greeting is gone, Nova waves from the right margin
(`public/nova-wave.webp`). It stands a set 24px (`--nova-gap`) past the
column's right edge, its feet a little above the ask bar's top, so the
transcript scrolls past it, and it fades in. Four earlier placements were
undone: 200px wide and centred halfway up the gutter (it loomed), feet level
with the bar's bottom (the bar clipped Nova on a narrow window), pinned 20px
past the column with no limit on the right (a narrow window pressed Nova into
it), and centred in the gutter (on an ultrawide monitor that left Nova far
from everything). One cut serves both themes: Patrick's painting on white paper, with the paper flood-filled away
from the border to transparent, the edge pulled in 2px, and the white fringe
un-premultiplied so it doesn't glow on the dark page.

**Nova never shrinks and the column never gives** (Patrick, v9.15.1; a column
that narrowed to make room was tried and undone earlier). Nova is a fixed
80px (200px and then 96px both loomed), a 24px gap past the column. When the
gutter can't hold the gap, Nova and 8px of air (112px, which is a landing
content box under 896px wide), Nova is hidden by an `@container` query rather
than squeezed. Container queries can't read custom properties, so that 896px
has to be updated by hand if the size, gap or 720px column change. The
landing is a CSS size container, so the gutter is measured from the landing's
own width (the rail counts against it), not the viewport's. This reverses
v9.7.0's choice. Then Nova was always shown: shrinking down to 36px, then
leaning into the column, because a first cut that hid Nova never showed on a
laptop window with the rail open. Patrick chose hiding over a squeezed Nova,
knowing that trade. The source JPG stays out of the repo like
the others.

**Nova blasting off, top-left (Patrick).** Opposite the wave, a second
painting (`public/nova-blastoff.webp`) sits at the top of the left margin,
64px down and the same 24px gap from the column's left edge. It shares the
wave's `.nova-margin` rules (decorative, fixed size, shown only once there's
a conversation, hidden rather than squeezed) and overrides the anchor
(`right`/`top` for `left`/`bottom`) and the size: 112px wide, because the
beam fills the bottom of the picture, so at 112px Nova himself reads the same
size as the 80px wave. The larger size gives it its own hide width, a 960px
content box (24 + 112 + 8 = 144px of gutter), so on a narrowing window it
goes a little before the wave does. The painting faced away from the column,
so it was mirrored before cutting. The cut differs from the wave's in two
ways. The beam's rings enclose pockets of paper, so besides the paper
reachable from the border, enclosed paper outside the figure's convex hull is
keyed out too; enclosed white inside the hull is the body's highlights and
stays. And the exhaust needed three things. It ran off the painting's bottom edge,
which cropped it flat, so its alpha is feathered to nothing over the last 50
source rows (170 erased the trail). Keying a pale glow against white leaves
it nearly clear, so after dropping the paper's grain (7%) the paper's alpha
is lifted. And a keyed pale blue turns into a translucent deep blue, which is
a glow on white but a dark smudge on a dark page, so the bluish paper pixels
are recoloured a light cyan, which reads as light on both themes.

## Keyless, the landing bar searches (v9.45.0)

With no AI model set up there is no one to answer, so on the landing
surface every message that isn't an arXiv id or a resolved `@paper` goes to
`runSearch`, and `/api/search` answers it with a plain provider search (its
keyless path) in the scout's frame shapes. The greeting and placeholder say
"search", and the Model and 📚 Sources pickers stand aside; the paper
filters stay, since they bind the keyless search too. Beside a paper the
panel stays folded for good and the astronaut is gone (`App.tsx`), so only
the landing needs this.

## Verification

`test/teacher/useConversation.test.tsx` runs the real hook through a lecture and
an ordinary follow-up, asserting that researcher history includes the lecture —
and through the scope priority list's acceptance cases (see
`scope/README.md`): what reaches each agent, a message scope becoming the
selection and staying, an unmatched scope failing the turn, a correction
re-asking for the same papers. `test/scope/resolve.test.ts` pins
the rule itself. `history.test.ts` covers
incomplete exchanges and figure-marker removal. Teacher and transcript
component tests exercise layout controls, lecture folding and citation clicks
offline. Browser handoff checks the complete flow:
General search, two graph threads, independent follow-ups, cross-thread comparison,
and return to the first graph without losing its conversation or selection.

Quick response preserves the working answer’s original start time when replacing
the exchange, so its running and completed timers include the full wait. New
messages and ordinary retries start a fresh clock.

Lecture timers sit in a shared header row beside scope and routing metadata,
with baseline alignment and wrapping text, rather than the standalone answer
timer’s reserved top strip.

Quick response stamps `ChatMsg.quickResponse` when the replacement turn starts,
before streaming begins. All chat transcripts show a muted “Quick response”
label with a colored bolt beside the clock immediately, retaining it on the
finished/saved turn. Its tooltip says “Answered from the model’s own knowledge.”

The model picker caps its scrolling model list at 180px, including when its
window-fitting measurement finds more room. In tight windows it shrinks further;
the heading, close control and Settings default stay outside the scrolling list.

Quick responses in General and Citation Graph chats retain “Answered as a
question” and the completed answer’s “Answer as a lecture instead” action, alongside
the Quick response status. The routing label is stamped before streaming.

The composer leaves deletion to the chat controls: the dock's bin beside the
chat name, or the full-screen chat's rail menu. There is no trash button in
the message bar, leaving more room for typing.
