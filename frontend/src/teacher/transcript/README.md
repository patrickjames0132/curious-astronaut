# `src/teacher/transcript`

Rendering the assistant's conversation: chat turns, the lecture beats some of
them hold, Markdown + math + clickable citations. A single-parent cluster
nested per the hybrid structure rule — only `teacher/Teacher.tsx` renders
`ChatMessage`, and only `ChatMessage` renders `BeatList` (it had a second
caller until v7.21.0 — the panel's Lecture section).

```
transcript/
  BeatList.tsx       — lecture beats (click to light their papers, or a guided read's passages)
  ChatMessage.tsx    — one turn: retrieval line, trace chips, prose+figures,
                       or a lecture's beats + the route line
  AnswerMarkdown.tsx — Markdown + KaTeX + citation rendering for answers
  remarkCite.ts      — the remark plugin that turns [n]/[Sn] markers into chips
  remarkQuote.ts     — the Reader Assistant's ⟦quotes⟧ of the paper, as buttons
  remarkPaperRef.ts  — places an answer names ("Section 4.2", "Eq. (5)"),
                       and links it wrote to an arXiv paper's places, as
                       links into the paper's Reader (v9.21.0)
  rehypeFadeWords.ts — wraps an answer's words so each fades in as it appears
  useReveal.ts       — paces an answer that arrives all at once
  paperRefContext.ts — what those links open; none outside Skylab
  hastText.ts        — a hast node's text (a code block's code, a link's words)
  provenance.ts      — the counts under an answer -> the one grounding line
                       (a lecture's comes from its scope instead — see below)
  FoundList.tsx      — the items behind a count ("6 new", "grounded in …"),
                       folded open in place (v9.33.0)
  AnswerVisuals.tsx  — the interactive visuals an answer had drawn from a
                       figure, under its prose (v10.11.0)
```

## The pieces

- **Continue in Skylab** (2026-12-27) — an answer that offers to take a
  request to implement something into a notebook (`ChatMsg.skylabOffer`)
  ends with a button naming it, under its visuals, once the answer is done.
  `Teacher` lends the click (`onContinueInSkylab`) everywhere but Skylab;
  what it does is `skylab/handoff`'s (its README section in
  `skylab/README.md`).
- **`AnswerVisuals`** (v10.11.0) — the interactive visuals Nova asked the
  visualizer for with its `make_interactive` tool, under the answer's prose
  (`ChatMessage` renders it after the figures). Each sits under a credit
  ("Rebuilt from Figure 2 of …", or "the figure you boxed", with the
  original ↗) and is the same shell a Knowledge Graph lesson's visual is
  (`visuals/TutorWidget`), with its conversation at the foot: a visual job
  keyed `chat-visual:<id>`, sending the pinned figure and Nova's brief on
  every call, so it draws in the background and carries on when the chat
  scrolls away. The version on screen and the conversation are kept on the
  turn (`ChatMsg.visuals`, `visualKept`), so a reload shows them at once.

- **`BeatList`** — each beat is a card: heading, prose, optionally one real
  paper figure (adapted to the `AnswerFigure` shape the shared
  `figures/FigCard` renders).
  Click a beat to light its papers on the graph; click the active one again
  to clear. Which beat is lit is panel-local UI state — only the resulting
  highlight ids are global (the store's highlight slice).

  **Rendered in exactly one place since v7.21.0**: inside a `ChatMessage`
  whose answer is a lecture. It had a second home — the panel's Lecture
  section — from v7.20.0, when a routed lecture first landed on a turn, until
  the section was deleted. Worth knowing because of what the two homes left
  behind: a lit beat is addressed by **turn + index** (`activeChatBeat`), not
  by index alone, since a conversation can hold several lectures and an index
  would light a beat of the wrong one. The section's single lecture was the
  case an index sufficed for.
- **`ChatMessage`** — one turn end-to-end: the library-retrieval summary
  (graph-free mode), the researcher's live trace chips (reads / expansions
  / searches — a failed search explains *why* in plain words:
  `searchFailReason` maps the backend's `reason` codes), the prose
  interleaved with its `<<FIG n>>` figures (via the shared `figures/split`), and
  the cited-papers footer — clickable to re-light the answer's whole
  grounding set.

  A turn whose answer is a **lecture** (`message.beats`) renders a
  `BeatList` where the prose would be — a beat with no papers (the synthesis
  that closes most lectures) keeps its full colour but is not a control:
  `.paperless`, no pointer, no click; it used to be dimmed like a beat whose
  papers had left the graph and read as disabled — behind its own **caret**
  (`.beats-toggle`, naming the beat count), and under a `.chat-routed` line
  naming the assistant that answered and offering the other when a model chose
  it. Details that are easy to get wrong and are pinned by tests: beats must
  suppress the "Thinking" dots (a lecture turn's `text` stays empty, which is
  exactly what the dots key off, so without this every lecture streams under a
  placeholder that never resolves); the beat click, the caret and the reroute
  button all `stopPropagation`, since the bubble's own handler would otherwise
  replace a beat's highlight with the turn's whole grounding set; the route
  line appears whenever `routedTo` is set even when the offer itself is
  withheld — the turn still has to account for what happened to it; and
  `beatsOpen` **defaults to open**, so a caller that forgets to manage it shows
  the lecture rather than silently hiding it. Folded beats are `hidden`, not
  unmounted, so their figures stay loaded and unfolding is instant.

  **Which turn is open is the caller's call, not this component's** — the rule
  is "the newest lecture, until the reader says otherwise", and that is a fact
  about the whole conversation. `Teacher.tsx` derives it and holds the reader's
  overrides; see its README.

- **A turn belongs to one thread.** The old graph-switch provenance line and
  off-canvas greying checks are removed. Graph stamps remain for migration and
  lecture scope counts. Explicitly borrowed sibling discussions appear in a
  `Context from` line, with stable ids for navigating to their own threads.

- **A lecture gets its own grounding line.** An answer's footer comes from
  `provenance`, which counts what the backend watched itself do — and a lecture
  makes no tool calls, so it has none and used to carry no footer at all. Its
  line comes from `message.graph.nodes` instead: *"narrated 14 papers"*, in the
  same `.chat-cited` class, because what a lecture covered is the honest
  equivalent of what an answer cited and the two should read alike.
- **`AnswerMarkdown`** — **two consumers since v8.14.0**: the transcript, and
  the knowledge network's lessons (`knowledge/LessonPane.tsx`, `text` only,
  no citation props). By the hybrid rule in `src/README.md` that is a case for
  promoting it to a root folder. It stays here for now because it brings
  `remarkCite` and the citation chips with it; promote it if a third consumer
  arrives. The researcher replies in Markdown
  with `$…$` math and inline citations; this renders all three for
  real: remark-gfm for structure, remark-math + rehype-katex for math (the
  same KaTeX the rest of the app reaches through `MathText` — beats, the
  detail panel, and search hits keep `MathText`; only answers get the
  fuller Markdown treatment), and `remarkCite` for the markers. Links
  always open a new tab — an answer lives in a docked panel.
- **`useReveal` + `rehypeFadeWords`** (v10.41.1) — an answer comes out word by
  word, each fading in. Opus and Sonnet send an answer that follows a tool
  call in one burst (`docs/bugs/`), so `ChatMessage` shows what has arrived at
  about 500 characters a second, the pace Opus writes at, and faster when
  that would take over 4 s; a steady stream keeps up with itself.
  It is **display only**: the store has the whole text at once, so saving,
  Stop and background chats don't wait. Only text that arrives while the turn
  is live is paced; an old answer, or another chat's drawn in its place
  (`startedAt` tells them apart), shows whole. The fade is a CSS animation
  that plays as a word's span mounts, and the spans go once the last has
  finished. Markdown redraws words as what follows them arrives ("Eq." then
  "Eq. 1", a link), so `FadeWord` remembers when each word first appeared and
  resumes its fade there; starting over flickered. Two more guards keep
  redraws rare: `closeMarkup` closes a quote or bold the cut left open, so it
  is drawn as one from its first word, and `AnswerMarkdown`'s components are
  a constant that reads its props from a context. Knowledge Graph lessons use
  both too (v10.42.0). The grounding line, unplaced figures
  and the Skylab offer wait for the end. Under reduced motion, text shows as
  it arrives.
- **`remarkCite`** — rewrites citation markers into synthetic elements the
  renderer maps to chips. Two flavors, matched in one alternation so neither
  can swallow the other: `[n]` → `citeref` (a graph paper) and `[S2, p.460]`
  → `sourceref` (a passage from the user's own library). It only rewrites the
  *shape*; whether a marker resolves is decided at render time — `[n]` from
  the answer's `graphRefs` map (highlight a paper on the current graph) or
  `paperRefs` map (graph icon opens that paper's graph thread directly), and
  `[Sn]` from `sourceRefs` (the real source title and page). A source with a
  stored PDF (`pdf` on its ref) is a link that opens it in its Reader at
  that page (v9.31.0, Patrick, then in the library's viewer;
  `library/sourceRequest`), scrolling smoothly when it's already open. Since v9.61.0 it lights what
  it cites, too: the passages the turn's source searches found on that page
  of that source (`passagesBySource` over the turn's trace, passed in as
  `sourcePassages`), in the Reader's red, as the chip's rows do. A page none
  of them sat on just opens. Until v9.31.0 it opened the raw PDF
  in a new tab, `/api/sources/<id>/pdf#page=N`, which stays the link's `href`,
  so ⌘/Ctrl-click still does. A URL source has no PDF, so its ref carries the `url` it was
  added from, and the link opens that web page instead (`prompts.source_refs`
  returns only http(s) addresses). One with neither (an old upload, or a save
  from before the flags) stays quiet grey text. The spotlight and
  graph glyphs distinguish these actions; neither opens a paper modal.
  Unresolved markers retain their text. Whole-answer and beat clicks can still
  spotlight the associated papers.

  All of this runs on mdast text nodes only, so markers inside code or math
  are left untouched, with one exception: an inline code span made of
  nothing but markers (`` `[9]` ``, `` `[14][29]` ``) becomes chips too
  (2026-12-19). The model sometimes copies the backtick notation its prompt
  (`agents/skills/numbered-papers.md`) uses for markers, and a span that is
  only a marker is a citation, never code; `` `items[9]` `` stays code. The
  prompt now also says to write markers as plain text.

  Why the two resolve differently: the frontend already holds the numbered
  paper list, so it can resolve `[n]` itself; only the *backend* knows which
  library sources a turn retrieved, so `[Sn]` arrives pre-resolved on the
  stream (see `agents/README.md`).

- **`provenance`** — the grounding line under each answer. The backend ships
  *counts* (library searches, paper searches, passages, what the prose cites),
  never a verdict, so the wording lives here and can change without touching
  the agent. The rule it encodes: say what the answer drew on, and never imply
  grounding that isn't there — an answer that cited nothing says so, and
  "searched your library (no matches)" reads differently from "nothing was
  searched", because those are different things to tell a student. A
  conversational turn renders no line: a greeting asserts nothing, so
  attributing it would be noise.

- **`FoundList`** — the items behind a count (v9.33.0). A trace chip's
  `6 new` / `5 pages` / `3 passages` and the grounding line itself used to be
  numbers the reader took on trust; each now carries its list
  (`TraceEvent.papers`/`sources`/`pages`, the same three on
  `ProvenanceEvent`), and the count becomes a `FoundToggle` — same words, a
  caret — that folds a `FoundList` open in place, indented under the chip
  behind a hairline in its accent. An inline fold, not a popover (Patrick): it
  matches the trace's own caret and the lecture's beats, and stays open while
  the reader works down it. Things worth knowing:
  - **Underlined at rest, firmer on hover.** The bubble around a count lights
    up on hover too, so the toggle and every listed item underline under the
    pointer — that is what says which of the two a click will hit (Patrick).
    Since v9.41.0 a chip's clickable blue word is underlined at rest too, in
    a fainter blue (Patrick: a chip's blue status should read as a link).
  - **More chips' blue words lead somewhere (v9.41.0).** A figure chip ends
    in "source", which goes where the figure's caption does (`FigureLink`:
    a source's Reader, the paper's Reader when it has a thread here, else
    its page); a read chip's "full text" / "summary" opens the paper as its
    `[n]` would (`ReadTrace.paper`/`url`). Saves from before keep them plain.
    **Since v9.91.0 a read chip leads where its word says** (`onPaperRead`,
    `FoundActions.onRead`, `figures/openFigure`'s `openPaperAt`): "full
    text" to the paper's Reader, "summary" to its cards, which head with its
    TL;DR or abstract, what a summary read is (Patrick). In its thread here,
    the one on screen included, else a thread of its own in this
    exploration, as a figure's link opens one; a paper that can't be had
    opens its page. Opening it as its `[n]` would spotlit it over a graph,
    and on the paper already open (the Knowledge Graph's chat, whose `[1]`
    is the course's paper) did nothing at all.
    Since v9.71.0 a lesson chip ("🎓 Read the lesson on …", the Knowledge
    Graph's `read_lesson`) ends in "lesson", which opens it in the course
    (`FoundActions.onConcept`, given only on the course's own answers).
    The grounding line lists the lessons read too (`Provenance.lessons`,
    under "Course lessons" when other kinds are listed), each opening the
    same way.
  - **An item opens what its marker would.** A paper is spotlit when the turn
    was asked over a graph (`message.graph` set) and seeded as a thread of its
    own when it wasn't — with the backend the chip recorded, since a paper id
    means nothing outside it; a library source opens where it was left, through the turn's `[Sn]` index; a web page opens in a
    new tab. Every click stops at the item, so none also re-lights the answer.
  - **Passages list by source,** with their pages: five passages from one book
    are one book read at five pages, not its title five times.
  - **…and then one by one, under the title** (v9.61.0, Patrick): a source
    search's `FoundSource.hits` are listed as rows of their own, the page
    and the passage's opening words cut to one line (the whole of it, to
    320 characters, in the tooltip). A row opens the source's Reader at its page
    with the passage **lit in the Reader's red**, its words travelling with
    the open (`requestSourceOpen(id, page, [text])`) and found in the PDF
    as an answer's quotes are (`/pdf-find`). Measured before it shipped:
    60 of 60 sampled chunks of each of two textbooks were found, every one
    on its own page, since the chunks are the PDF's own words. The title's
    line keeps its count but drops its pages, which the rows now say. Saves
    from before carry no `hits` and list the title alone.
  - **The grounding line's sources list their cited pages** (v9.62.0,
    Patrick): the backend reads the pages off the answer's `[Sn, p.N]`
    markers (`prompts.cited_pages`, into `FoundSource.pages`), and
    `withCitedPassages` gives each cited page a row carrying the passages
    the turn's searches found there (`passagesBySource`, which lists a
    passage two searches both found once), lit the same way. A cited page
    none of them sat on is a row of its page alone, opening there unlit. A
    source cited without a page, and saves from before, list the title
    alone.
  - **The grounding line's web pages are every page found,** not the cited
    ones: web pages are counted, never cited (see `provenance`).
  - **Older saves keep their plain counts.** A turn saved before the lists
    existed has nothing to fold open, so nothing becomes a toggle.

## A guided read's beats (v8.50.0)

The Reader's guided read is a lecture too, a turn of the Reader Assistant's
chat, so its beats come through `BeatList` like the graph's. A beat that
names a passage (`quote`, `labels`) is a control without any papers: it
lights that passage in the Reader. Given `onStep`, the lit beat shows
**‹ Back · n of N · Next ›** and is kept in view in the chat as you step;
without it, beats are only clicked.

**← and → press Back and Next (v9.28.0), only while the lecture has
focus.** With an `onStep`, the `<ol>` is focusable (`tabIndex={-1}`), so a
click on a beat focuses the list (the browser focuses the nearest focusable
ancestor of what you clicked). The keys are an `onKeyDown` on the list, not a
`window` listener. That is deliberate: a click anywhere else takes focus, and
the arrows with it, so a lecture lit earlier never competes with the arrows of
whatever you are working in now. Back and Next sit inside the list, so
pressing either keeps the keys live. A modified press (⌥← and ⌘← move a caret,
and ⌘← is history-back) and a press at either end are both left alone: the
steps don't wrap.

**The Citation Graph's chat lectures step too (v9.12.0).** `Teacher.tsx`
hands their turns an `onStep` backed by `useConversation`'s
`onChatBeatStep`. A step differs from a click in two ways: it always lands
lit (a click on the lit beat toggles it off), and a beat with no papers, the
synthesis that closes most lectures, stays the marked beat although it lights
nothing on the graph. The second goes through the store, not the panel.
`useConversation` un-marks its beat whenever the global highlight empties, so
that the graph's Esc puts the panel's mark out with the glow. A step onto a
paperless beat therefore dispatches `paperlessBeatMarked` (`store/highlight`)
instead of an empty `highlightSet`: the graph goes dark, `markedUnlit` holds
the mark, and the graph's Esc counts it as something lit, so the first press
clears the beat rather than skipping on to closing the focused paper. Any
later `highlightSet` ends it. A lecture shown in a view other than its own
(`elsewhere` in `Teacher.tsx`) still only clicks: its click first opens the
view the lecture belongs to.

## The trace, and answers that never arrive

- **The tool trace collapses itself.** Watching the agent work is the
  interesting part *while it works*; once the answer is there the trace is a
  wall of chips above the thing the reader came for. `TraceBlock` opens on its
  own when a run starts and folds to a one-line summary (`3 steps`) when it
  ends. **A reader's own click wins from then on** — the automatic collapse
  stops fighting them for the rest of that turn, because the point of an
  affordance is to be in control of it.
- **⚡ Quick response rides the trace's header** (v8.30.0) while the agent
  is still searching, before any prose: the lesson's link (v8.24.0,
  `ui/QuickResponse`), for chat. `ChatMessage` shows it when handed
  `onQuick` and the turn has no text yet; the composer decides when to hand
  it over (the last turn, a researcher answer, not a lecture). A click
  stops the run, drops the working exchange and asks the question again
  with `quick: true` — no tools — so the transcript ends with the quick
  answer, whose provenance line then reads "answered from background
  knowledge — nothing was searched" (or names the graph papers it cited).
- **✎ edits a question in its bubble** when handed `onEdit` (the composer
  hands it to every question, wherever it was asked; editing one cuts the chat
  there, `Teacher`'s `editQuestion`). The bubble's words become a spellchecked box —
  Enter or Resend sends, ⇧ Enter is a new line, Esc or Cancel puts it back —
  and only the reader's own words are edited: the `@` chips stay as chips.
  It focuses once, as it opens, never per render, so a streaming answer
  can't pull focus back into it.
- **The paper-search chip names the corpus** — `🔎 Searching OpenAlex for
  “…”` while the scout runs, `🔎 Searched OpenAlex for “…” · 3 new` once it
  has. The name is read off the trace event (`TraceEvent.provider`, v7.30.0),
  never off the provider dropdown at render time: a turn saved under one
  provider and replayed under the other must still say where it actually
  looked. Turns from before the field existed carry no name and render the
  bare `Searched “…”` they always did.
- **A cell Nova ran** (v9.36.0, Skylab) is `▶ Running cell 7 of dqn.ipynb`
  with a spinner, then `▶ Ran cell 7 of dqn.ipynb · success` or `· error`
  (a red edge; Patrick's words, v9.38.0, over "ran" / "raised an error"). As with the counts on the other chips, only the blue
  outcome is clickable, underlined on hover (Patrick: consistent with the
  rest); it opens the notebook at that cell (`skylab/revealCell`).
- **A cell Nova edited** (v9.38.0) is `✎ Edited cell 3 of dqn.ipynb ·
  updated` or `✎ Added cell 4 of dqn.ipynb · new`, the same shape: the blue
  word opens the cell. The code itself is never in the chat, only in the
  notebook (Patrick's pick: "chips, no code").
- **A failed answer says so on the turn itself**, not in panel state. The
  commonest failure by far is a run the reader *left* — closed the tab, or the
  page died mid-answer — so a message living in component state would be gone
  by the time they came back to look. It is written in two places for that
  reason: by the stream when it ends without prose, and by the **save** for
  the case where the client never reached the end of the run at all (see
  `settleInFlight`, which is the pagehide flush).
- **Try again re-runs the question, with the conversation behind it.** The
  failed exchange is dropped first, so the transcript keeps one exchange
  rather than a graveyard of attempts. The turns still on screen are sent with
  the request and used **only if the server has none of its own**: its history
  is in memory keyed by an id a reload discards, which is exactly the state a
  retry is usually in. A failed turn was never written to that history (it is
  recorded on success only), so what is sent is precisely the conversation up
  to the question being retried.

## Who uses it

`teacher/Teacher.tsx` renders `BeatList` and `ChatMessage`; the click
callbacks dispatch into the store's highlight slice. `AnswerMarkdown` and
`remarkCite` are internal to this cluster.

## How it's verified

`tsc --noEmit` strict + oxlint, plus `test/teacher/transcript/` — where
`ChatMessage.test.tsx` covers the routed turn, and most of its weight is on
the *correction affordance*, since one-click correction is what makes routing
by model affordable in the first place. Beats lighting as they stream, trace
chips, and clickable `[n]` citations are standing browser-milestone items.
Its `the items behind a count` block pins the fold-open lists: a chip's and
the grounding line's toggles, what a listed paper opens with and without a
graph, and an older save's counts staying plain text.

Lecture turns put their scope/routing metadata and response timer in a shared
flex header, aligned on the first baseline. Only the metadata wraps; the timer
keeps its own width. This avoids the standalone timer spacer pushing lecture
labels down, while beats retain the full bubble width.

Quick response stamps `ChatMsg.quickResponse` when the replacement turn starts,
before streaming begins. All chat transcripts show a muted “Quick response”
label with a colored bolt beside the clock immediately, retaining it on the
finished/saved turn. Its tooltip says “Answered from the model’s own knowledge.”

Quick response status does not replace the question-routing line or its
optional lecture action: both remain visible when the turn is marked as an answer.
