# `src/shell`

The left rail names explorations and nests their threads. `SideBar.tsx` owns the
parent navigation; `SessionRow.tsx` supplies the shared rows and menus; `ThreadList.tsx` shows General and graph
threads beneath the active exploration. A row selects that discussion and its
graph together. The ellipsis opens Rename/Delete, with inline editing after Rename. Running conversations show a working indicator even off-screen.

**The library sits under the explorations** (v10.0.0, Patrick), in the same
scroller: `library/LibraryRail`, a row per source behaving like an
exploration's, its chats under its caret (`ThreadList` on the source's
space, which talks beside the source rather than full screen), and its ⋮
holding Re-chunk and Remove through `SessionRow`'s `menu` prop, which
replaces the built-in Rename / Re-summarize / Delete. It was a 📚 button in
the bottom band opening a modal; see `library/README.md`. Folded, its 📚
sits under the 🔭, and both open a `RailPopover`, the Explorations popover
made shared.

**The open rail's two sections fold** (`RailSection.tsx`, v10.0.0, Patrick:
the Library and Explorations should fold like what's under them). The
whole heading is the toggle, its caret after the name so the 🔭 and 📚 still
stand under New Exploration's ⊕; the list folds with `ui/Fold`'s motion,
and each section remembers being folded (`ca.railSection.<id>` in
localStorage). A section's own tools sit at the heading's right end,
outside the toggle, shown on hover: Explorations' ＋ starts a new
exploration (New Exploration above it stays, as the folded rail's way in),
and the Library's ＋ adds to it, unfolding a folded Library since what it
sends shows as rows there. The toggle's padding and the tools' height are
cancelled with negative margins, and the Library heading's 12px top margin
puts its 📚 31px under the 🔭 with Explorations folded, so the marks stand
exactly where the folded rail has them as it opens and shuts (Patrick).

**The two sections share the rail's height** (Patrick: a growing list of
explorations buried the Library). Explorations grows with its list up to
60% of the band (`max-height: 60cqh`, the band a size container), then
scrolls inside itself, never shrinking below that; the Library takes
what's left and scrolls inside itself too, so both headings stay in view.
(Shrinking both, flexbox took the most from the longer list, and a long
library squeezed the explorations to three rows: measured in the browser.) Each list is its section's
`ui/Fold`, whose inner cell already shrinks, so it's plain CSS
(`shell.css`, beside `.rail-scroll`), out of the folded rail's popovers. In the folded rail's popovers a section
is just its list.

The bottom band's glyphs (data source, Skylab, Skills, Settings,
theme, Help) all spin in on mount with the theme glyph's entrance (`.rail-glyph-in`
in `index.css`, v9.89.0), cascading top to bottom from the data source,
60ms apart. The stagger sits under the rail's `is-entering` class, which
lifts a second after mount: the theme glyph replays its entrance on every
swap (it's keyed on the theme), and without the lift each swap would wait
300ms for its place in a cascade that's long over.
The data-source glyph is a different element in each rail state, so it
remounts on every collapse and expand. It therefore takes the entrance only
under `is-entering`, not through `.rail-glyph-in`, or it would spin in each
time the rail folds (v9.89.1).

The data-source picker sits in the rail's bottom band: a native select when
the rail is expanded, a popup to the right when collapsed. In both states the
database cylinder wears the chosen source's logo as a small badge in its
upper-right corner (`ui/ProviderLogo.tsx`, v9.88.0), so the rail shows which
database is live even when collapsed and there's no room for its name. The
badge is the white mark on an accent disc, with a thin notch cut out of the
cylinder around it by a CSS mask. A bare logo over a notch looked like a bite
out of the icon; the disc makes it read as a badge and gives the notch a
round edge to hug. A mask rather than a ring in the panel colour, because the
row's hover fill is translucent and a ring would show as a patch.

The list is ordered by when each exploration last held a conversation: a
question asked lifts it to the top, and opening one leaves it where it is (the
backend's `save_session` decides, v9.8.0). `useSlide.ts` animates that move.
Each exploration and its thread list are one `[data-slide]` box. When the order
changes, every box that moved is drawn back at its old offset and slid to rest
(FLIP). Reduced motion skips it.

`useSessions.ts` remains the thin server-list CRUD client. `useExplorations.ts`
coordinates that list with the live Redux exploration records. Returning to a
live exploration uses memory, not an older server response. A first server load
passes through the lazy migration in `store/threadPersistence.ts`.

A library source's space can be **held without being opened**
(`loadSpace`, 2026-12-22): the one in memory, else its save, else a new
one, dispatched with `explorationLoaded` so the active exploration doesn't
change. An open source's home and Reader work on the space's source thread
from beside whichever exploration Nova is in; `openSpace` loads it the
same way and then moves into it. The flush saves every record in memory,
a held space included, but not one whose only content is its untouched
source thread.

## Saving without losing background work

Each save takes one immutable state snapshot before any await. It includes all
threads of the exploration, not whichever chat happens to be visible when the
network request finishes. The short debounce coalesces streamed changes; a
settled background conversation participates in the same snapshot. Naming runs
independently, so a slow model never delays storing the reader's words. Only the
first substantive request names an exploration, and manual names persist.

`saveQueue.ts` serializes writes per exploration. It records the latest body in a
local outbox synchronously, which covers page closure while an earlier network
request is in flight. An acknowledgement removes only its own exact body, never a
newer pending one. On launch pending bodies are replayed; opening a row waits for
its pending recovery. Deletion stops queued writes, waits for any request already
sent, then removes the row, so autosave cannot resurrect it.

A newly read legacy record establishes an in-memory baseline. It is not written
merely because its graph was rebuilt. New turns, thread navigation, renames and
other saved edits cause subsequent saves in the new format.

## Summaries

A thread is settled when its Redux `running` list is empty. Its completed history
(including lecture prose) feeds `/api/sessions/summary` when it has moved beyond
`summarizedThrough`. The response is accepted only for the transcript length it
read. One attempt per observed length prevents provider failure from creating an
unbounded retry loop. Summaries are persisted with the thread and rolled up into
the exploration's saved summary. They are background context, never substitutes
for the actual transcript.

## Verification

`test/shell/useExplorations.test.ts` exercises the real hook with isolated Redux
stores and stubbed APIs. It covers empty sessions, debounced streams, stable row
identity, one-time naming, delayed naming, a new General chat's naming (v8.31.0), background writes, legacy reads and
deletions. `saveQueue.test.ts` covers ordered writes and browser-close recovery.

Explorations and threads share `SessionRow`: identical typography, spacing,
hover controls, Rename/Delete menu and inline name editing (Enter or blur saves;
Escape cancels). Deleting an active thread returns to a General chat and
discards its transcript.

**The ⋮ menu floats free of its list** (Patrick). It is `position: fixed`
(`.rail-menu-floating`), placed from the row's on-screen box: under the row,
or above it when the window has no room below. An absolutely placed menu was
clipped by whatever list held its row, since the Explorations dialog and the
rail's sessions band both scroll (`overflow: auto`), so the last row's
Delete was cut off at the dialog's bottom edge. Fixed, it no longer follows
its row, so a scroll that moves the row (not one elsewhere, like a chat
streaming in) or a window resize closes it. This relies on nothing between
the row and the viewport having a `transform`, which would trap a fixed
child; `useSlide`'s row animations leave none behind once they finish.

**Chats and Papers** (v8.31.0, Patrick). One General chat meant a reader
who'd used it for a search had to clear it to talk about anything else, so
an exploration can hold several chats now — and once it could, a flat list
mixing them with paper threads stopped saying which row was which.
`ThreadList` groups them: **Chats** (threads with no paper) then **Papers**
(one per paper opened; the header shows once there is one), each header a
caret that folds the group and a ＋ on hover. The group eases open and shut
through `ui/Fold`, as the exploration's whole list does.

- **A thread's group is what it is**, never what's typed in it. The
  Papers ＋ opens a chat with `@` typed (`newGeneralChat({ forPaper })`,
  handing the draft to the composer through `teacher/composerDraft`); delete
  the `@` and it's an ordinary chat, which it was all along. A paper joins
  Papers only when one is opened.
- **Both ＋s reuse an empty chat** rather than adding one, so chats opened
  and abandoned don't pile up as `New chat`s.
- **Every chat is named from its first exchange**, the first one included
  (an exploration saved before keeps its `General`). A new chat is **New
  chat** until its first answer or search has landed and settled; then
  `useExplorations` names it with the titler an exploration's first save
  uses (`titleForConversation`), falling back to the question without its
  `@` attachments line. One try per chat, and only while it still wears the
  placeholder (`awaitsTitle`: `New chat`, numbered or not, or an old
  exploration's `General`), so a reader's own rename always wins.
- Every chat renames and deletes like any thread, the last one included
  beside a paper (2026-12-18): an exploration can hold no chats, and the
  Chats group then shows its ＋ and no rows. A chat only used to find a
  paper goes by itself when the paper opens (`store/chats`'s `searchOnly`).
  An exploration that is nothing but one chat starts it over instead
  (v9.3.0): `deleteThread` puts a fresh `New chat` in its place. The last chat offers Delete only
  once it holds a conversation (`store/chats`'s `chatDeletable`, shared with
  the dock's 🗑): an empty one is already new.
- **A chat's ⋮ has ↻ Re-summarize**, as an exploration's does: its
  first-exchange name goes stale as the talk wanders, so `ThreadList` titles
  it again from every question it holds (attachment lines stripped; a null
  title leaves the name). Paper threads don't get it: their natural name is
  the paper's, though they rename like any thread.

Each exploration has a caret. Only the active, expanded exploration renders
its thread list, inside a `ui/Fold` so it eases open and shut and its caret
turns with it, rather than snapping; a fresh unsaved exploration never appends an orphan General
beneath another session. `SideBar.test.tsx` verifies collapse, new-exploration
navigation, rename and active-thread deletion.

The rail helmet has a glass-blue shell outline only in the app’s light theme.
The browser favicon similarly drops its outline when the browser reports a dark
color scheme (`prefers-color-scheme`), independently of the app setting.
The theme action glyph fades and turns as the new palette fades in.

**Skylab** (v9.17.0) heads the bottom group: a beaker in the
neon purple `--skylab-ink`, glowing (its styles live in `skylab/skylab.css`
with the rest of Skylab's look). It toggles Skylab, the one global place for
notes, at the top of its folder, and reads as active while Skylab is on
screen. It sits with the app-wide items rather than under an exploration
because Skylab belongs to no one exploration. A paper's card opens it at that
paper's folder instead (`skylab/README.md`).
While a notebook runs (Skylab stage 5: runs outlive the view), the item shows
a "Running…" pill at its right end, spinner first like the paper's Skylab card, and the
beaker bubbles, three bubbles rising up the neck and out of the mouth
(`SkylabIcon`'s `bubbling`) — folded or open, since v9.75.0 (Patrick: keep
the marks when the rail is expanded; folded, the beaker is all there is); its tooltip names the notebooks
(`skylab/useSkylabRunning`'s `useRunningNotebooks`). Opening the Reader
from a place link, the item's other status, wins while it lasts.

**Library** (📚) shows the library at work the same way (Patrick,
2026-12-17), on its heading since v10.0.0 (the bottom band's item before):
while a source embeds (`store/library`'s `selectLibraryEmbedding`)
"· Embedding…" after the name, or while Nova answers in a source's own
chats "· Answering…", in the heading's own small capitals, in warm
parchment (`--library-ink`) with a light running through it (a pill until
Patrick's polish pass: it looked out of place on a heading), and, folded or open
(v9.75.0), small letters and symbols rise out of the 📚, glowing, and fade
(`LibraryLetters.tsx`). Embedding wins when both are true. A space's answer
is counted here and on its source's row (`answeringSources`), *not* in the
explorations' `working` (`useExplorations` splits `libraryAnswering` out),
because spaces aren't Explorations rows: before, it set the folded 🔭
sparkling for an answer no row showed.

The collapsed rail’s Explorations icon opens the same exploration tree in a
compact modal beside the rail. While any exploration's answer is still coming
(the rows' three dots, which folding hides), three gold sparkles twinkle
about the 🔭 (`TelescopeSparkles.tsx`, Patrick, 2026-12-17, the sibling of
Skylab's bubbling beaker): each fades in from nothing as it grows and turns,
twinkles at its brightest with a glow, and fades away, a third of a cycle
apart. The emoji itself is untouched — it is the font's drawing, with nothing
of ours to animate — and the sparkles are an SVG laid over it, in the helmet's
gold (`--seed-ref`). Under reduced motion all three hold still, lit. The expanded sidebar shows the tree directly,
its Explorations heading's 🔭 sparkling the same way (v9.75.0), beside the rows' own dots.
The modal shares expansion state and row controls with the full sidebar. The native dialog contains keyboard focus, closes with
Escape, its close button or a click outside, and restores focus to the launcher.
Opening another exploration loads its children just as the sidebar does.

The home tour points into the rail at five anchors: `rail` (the whole rail),
`rail-explorations` (the list, its fallback on the landing page),
`rail-threads` (`ThreadList`), `session-row` (the active `SessionRow`) and
`rail-collapse` (the helmet row). `shell.css` shows the hover-only ⋮ and ＋
while the tour's `data-tour-spot` mark is on their row or list, so the stop
explaining them doesn't point at an invisible button (`tour/README.md`).
