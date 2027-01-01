# `src/shell`

The left rail names explorations and nests their threads. `SideBar.tsx` owns the
parent navigation; `SessionRow.tsx` supplies the shared rows and menus; `ThreadList.tsx` shows General and graph
threads beneath the active exploration. A row selects that discussion and its
graph together. The ellipsis opens Rename/Delete, with inline editing after Rename. Running conversations show a working indicator even off-screen.

**A paper's or source's own work shows in words** (v10.31.0, Patrick:
`activity.ts`, `ActivityStatus.tsx`), one per card, in that card's colour:
Building (Citation Graph), Teaching (Knowledge Graph), Reading (Reader),
Reviewing (Criticisms), Looking (Frontier), and a source's Re-chunking and
Scanning in the library's. The words and colours are `tools/working.ts`'s,
which the cards' pills read too.
- **Drawing and Briefing aren't rail words** (Patrick): they happen in more
  than one card, so they'd say what without saying where. The card's pill
  says them.
- **Chats keep the three bouncing dots** (Patrick loves them), for an answer
  and, since v10.31.0, for a visual still drawing in one (`chatWorking`).
- **Several take turns** (`ui/TurningWords`), the old word fading out as the
  new one fades in from below; the tooltip names them all.
- **A fold never hides work**: a folded Papers or Sources heading shows its
  rows' words, and a folded exploration's row shows its papers' and sources'.
- **Building stays when the reader leaves** (v10.43.3), like the rest: a graph
  build is held under its paper's thread (`graph:<thread id>:`), not only the
  workspace's `loading`, which is whichever thread is on screen.
- **Left out**: Skylab's notebook runs (its rail item says Running…, and
  matching one to its paper is a file lookup) and re-embedding or adding to
  the library, which the Library item's Embedding… covers.
- It was first built, more widely (chats and headings too), on 2026-12-22 and
  dropped the next day.

**An exploration's threads come in three groups** (`ThreadList`):
💬 Chats, 📄 Papers and, since v10.7.0, 📚 **Sources**, the library sources
it holds (Patrick: the marks sit still on the headings, no animation). A
source's row opens it on its home in front of the exploration
(`requestSourceHome`; a web page opens in the browser), and its ⋮ holds
*Remove* (`sourceLeft`, in red; its tooltip says the library keeps it), through `SessionRow`'s
`menu` prop, which replaces the built-in Rename / Re-summarize / Delete.
The group's ＋ opens the Library to pick from (`requestLibrary(true)`).
**All three groups always show** (Patrick, 2026-12-29), an empty one as
its heading and ＋ alone, since the ＋ is the way to add the first one.
Papers used to go with its last paper, and Sources without the `sources`
add-on; now its ＋ is greyed there, its tooltip saying what to install. A chat row
clicked while a source is in front becomes the dock's chat and closes the
source, rather than landing full screen behind it.

**The Library is a 📚 button in the bottom band again** (v10.7.0, its 9.x
place, after Skylab), opening `library/LibraryModal` through
`onOpenLibrary`; from v10.0.0 to v10.6 it was a section under the
explorations, each source a row with a hidden space of chats. See
`library/README.md`.

**Explorations is a plain heading** (v10.7.0, Patrick): 🔭 and the word,
lined up under New Exploration's ⊕, the 🔭 sparkling while anything in an
exploration is still working. From v10.0.0 to v10.6 it was a folding section
(`RailSection.tsx`, gone) with its own ＋, sharing the rail's height with
the Library's section; with the Library back in the bottom band there was
nothing to fold it against, and New Exploration above starts one. Folded,
the 🔭 opens a `RailPopover` of the same tree.

The bottom band's glyphs (data source, Skylab, Library, Skills, Memory,
Settings, theme, Help) all spin in on mount with the theme glyph's entrance (`.rail-glyph-in`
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

A library source is in an exploration by its thread there (v10.7.0), so
it saves with it: the flush counts a thread with an identity (a paper's or
a source's) as content, so a New Exploration a source joins is saved and
named after it. Removing a source from the Library (`dropSource`) takes its
thread out of every exploration in memory and waits for their saves before
the server deletes it. Until v10.7.0 each source had a hidden **space**
held here (`loadSpace` / `openSpace` / `closeSpace` / `dropSpace`).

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
Escape cancels). Since v10.19.0 an exploration's and paper's menu
opens with 📌 Pin for Lookout (`onPin`, from `watch/useWatch`), and a
pinned row shows a 📌 after its name; a greyed one (`pinInherited`) when
its exploration's pin covers it. Deleting an active thread returns to a General chat and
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
(one per paper opened), each header a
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
  `@` attachments line. A lecture is an answer too, though all beats and no
  text (`store/chats`' `answered`; it waited for a second answer until
  2026-12-24), and the titler reads each turn through `titlerTurns`: what a
  question was asked about, and a lecture's headings, so it comes out
  "Lecture on …"; the fallback says the same, from the paper's title. One try per chat, and only while it still wears the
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
2026-12-17): while a source embeds (`store/library`'s
`selectLibraryEmbedding`), small letters and symbols rise out of the 📚,
glowing, and fade (`LibraryLetters.tsx`), folded or open (v9.75.0), the
whole flurry fading in as the work starts and out as it ends, and the
open rail's item has an "Embedding…" pill at its right end like Skylab's
"Running…", in warm parchment (`--library-ink`). An answer beside a source
is its exploration's (`working`), its rows' dots and the 🔭's sparkles; the
"Answering…" the Library said for a source's space went with the spaces
(v10.7.0). From v10.0.0 to v10.6 the status sat on the rail section's
heading.

The collapsed rail’s Explorations icon opens the same exploration tree in a
compact modal beside the rail. While anything in any exploration is still
working (`SideBar`'s `anyWorking`: an answer coming, or a paper or source at
work, so whatever the rows' dots and status words show, which folding hides;
only answers until 2026-12-29), three gold sparkles twinkle
about the 🔭 (`TelescopeSparkles.tsx`, Patrick, 2026-12-17, the sibling of
Skylab's bubbling beaker): each fades in from nothing as it grows and turns,
twinkles at its brightest with a glow, and fades away, a third of a cycle
apart, and all three fade in as the work starts and out as it ends rather
than popping (2026-12-29; `usePresence` holds the layer until its fade is
done, for the Library's letters too). The emoji itself is untouched — it is the font's drawing, with nothing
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
