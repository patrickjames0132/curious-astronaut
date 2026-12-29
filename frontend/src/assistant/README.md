# `src/assistant`

**One assistant for every view** (v9.0.0, the OnePager's "One assistant",
stage 3), called **Nova** wherever the UI names it: the panel's title, the
launcher, the tooltips and the tour (the code keeps saying "assistant").
The panel itself is `teacher/Teacher`: a chat's landing surface,
else docked beside whatever view of a paper is open, against the right edge
or along the bottom, and behind a floating astronaut when closed. This package
holds what that one panel is built from beyond the Citation Graph's own
asking (`teacher/useConversation`): the engine the Knowledge Graph and the
Reader ask through, the shape a view lends the panel, the chat it talks in,
and the dock's controls. Until stage 3 the course (v8.25.0) and the Reader
(v8.38.0) each docked a panel of their own here, `DockedAssistant`.

```
assistant/
  views.ts            — what a view lends the one assistant (AssistantView):
                        its words, how it asks, what its answers light
  useAnswerPassages.ts — what an answer lights in the PDF beside it: the
                        Reader's (v8.45.0) and the library viewer's
                        (v9.40.0), keyed in `store/highlight` by the view
  askAssistant.ts     — the stream engine (`streamAnswer`, a thunk), the
                        course's and the Reader's asking through it, Stop and
                        Clear, the passage messages
  askAt.ts            — asking a question in a view that isn't on screen,
                        in General, or across several papers, where the
                        router placed it (stages 4b, 4c)
  tagPlace.ts         — whether a tag's place is still there to ask in, for
                        an edit going back to it (2026-12-29)
  pendingAsk.ts       — an edited question or a placed lecture, waiting for the panel that arrives
                        at its view to ask it (stage 4b); and since
                        2026-12-27 Skylab's hand-off, waiting for its
                        notebook (a Skylab tag matches by its file)
  keepChatInView.ts   — the full-screen chat, taking the reader to a paper,
                        asks the shell to open the dock there
  inFlight.ts         — the answer in flight in each chat, shared with
                        teacher/useConversation (v9.0.0)
  useTurnTags.ts      — a question's tag as its bubble shows it, and the
                        anchor a click leaves to keep its turn in view (v9.0.0)
  TagFilter.tsx       — the "Showing: All ▾" menu filtering a chat by where
                        its questions were asked (v9.0.0, stage 4a)
  DockChatPicker.tsx  — the line under the docked panel's title: its chat, a
                        menu headed Chats (until 2026-12-18 "Talk in") to
                        switch to another or start one, and a ⋮
                        with the rail's row menu for it (v9.31.0): ✎ Rename
                        in place, ↻ Re-summarize (`workspace`'s
                        `resummarizeChat`, shared with the rail) and 🗑
                        Delete, which beside a paper lets even the last chat
                        go (2026-12-18): the line then reads `No chat`, and
                        its menu is an empty list with ＋ New chat (in an
                        exploration that's only that chat, Delete starts it
                        over, so shows once talked in; v9.3.0, `chatDeletable`). Until v9.31.0 a lone 🗑
                        asked for its own confirmation.
                        Since v9.24.0 a breadcrumb, `Exploration ▾ › Chat ▾`:
                        the ⋮ sits after the chat and acts only on it
  DockExplorationPicker.tsx — the breadcrumb's first half (v9.24.0): the
                        exploration this chat belongs to, and a menu of the
                        rail's own list (`shell/useExplorations`, handed down
                        through App → Teacher) to open another or start one.
                        It does what the rail's rows and ＋ do, so the two
                        can't disagree; rename and delete stay in the rail.
                        ＋ New exploration fixed below the list. A 📚
                        Library section of every source's own space headed
                        it from v9.65.0 to v10.6; sources are in
                        explorations since v10.7.0, so it lists those
                        alone.
  AssistantLauncher.tsx — the astronaut, top-right until dragged of the view's canvas: opens it
                        while closed (v9.0.0)
  launcherFrames.ts     — his sprite sheet, and which frame follows which:
                        turn in, bob while hovered, turn back (v9.9.0)
  launcherBox.ts        — where he is on screen, for the floating chat to pop
                        out of and shrink back into (v9.15.0)
```

The views' own layers are thin:

| View | Lends it | Ask | Tag |
| --- | --- | --- | --- |
| Knowledge Graph | `knowledge/assistant/useCourseView` | `askCourse` (the `knowledge` view: the course) | `<paper> › Knowledge Graph` |
| Reader | `reader/useReaderView` | `askOrGuideReader` (the `reader` view: the paper id and section) | `<paper> › Reader` |
| Citation Graph, cards, Criticisms, a chat | nothing: `Teacher` asks itself (`useConversation`) | `send` | `<paper> › Citation Graph`, or General |
| Skylab (v9.21.0) | `skylab/useSkylabView` | `askSkylab` (the `skylab` view: the file as it stands, the cell in focus) | `<file> › Skylab` |
| A library source's home and Reader (2026-12-22; the viewer's from v9.31.0) | `reader/useReaderView`, on the source's thread | `askOrGuideReader`, which only asks (the `reader` view, with `source:<id>` as the paper and the page in view) | `<source> › Library` |

**Skylab is the one view that isn't a paper** (v9.21.0). Its tag names a
file (`path`, an empty `threadId`, and the focused `cellId`), so a view now
supplies its own `tag` and `provider`, and `thread` is optional. Three
things follow, all found by mapping every tag consumer before building:
- **The router never places a Skylab question elsewhere** (`placeable:
  false`), where it would lose the file.
- **A Skylab question is asked only beside its own file**: `askAt` has no
  file, so an edit from elsewhere opens Skylab at it first and is asked on
  arrival (2026-12-29, `teacher/Teacher`'s `goAndAsk`).
- **A click on its tag opens Skylab at the file** (`openTag` →
  `skylab/openRequest`, a window event the shell answers).

The shell keeps Nova mounted by putting Skylab inside the body, beside the
dock, rather than hiding the body.

**A library source is the second** (the library's viewer, v9.31.0; since
2026-12-22 the source's home and Reader, through `useReaderView` on the
source's own thread), built on the same three rules: its tag names a
source (`tool: 'library'`, `sourceId`, an empty `threadId`; `store/chats`'s
`paperTag` gives a source's thread that tag), it isn't placeable, its
questions are asked only beside it (an edit from elsewhere opens it first), and a click on its tag opens the
source again (`openTag` → `library/sourceRequest`). On the server it needs
nothing of its own: it asks through the `reader` view, naming the source as
the paper (`source:<id>`), which `services/pdf`'s `paper_pdf_url` resolves
to the library's file.

All ask the one backend assistant, `POST /api/assistant` (v9.0.0), naming
the view they ask from (`api/agents.ts`); the view decides what the model
reads and which tools it gets.

## Why it is shaped like this

- **One panel, views lend it what's theirs** (v9.0.0, stage 3). The course
  and the Reader each docked a panel (v8.25.0, v8.38.0; generalized into
  one `DockedAssistant` in v8.38.0), beside a third for the Citation Graph,
  and each kept a column. Now `Teacher` is the panel for all of them, and a
  view's hook gives it an `AssistantView`: a `copy` (title, hint, notes line,
  tip, placeholder, class), an `available` flag, an `ask` thunk and, for
  the Reader, its `passages`. Since v9.42.0 a view can also put a control of
  its own in the bar (`barControl`, after Model and 📚, sharing their
  one-open-popover slot) and take Shift+Tab in the question box
  (`onShiftTab`): Skylab's run mode switch, both. `Teacher` sends through the view's `ask` when
  there is one, else through `useConversation` as it always has, so the
  Citation Graph's routing, scope and lectures are untouched. The engine
  takes a `prepare(thread)` that returns the view's stream call, or null
  when there is nothing to ask over yet.
- **A thunk, not a hook.** Two places ask: the panel's composer, and a
  highlighted passage's action in the tool, which may fire while the panel is
  still closed (the shell opens it through the tool's `onAssistant`). The
  stream addresses its chat by key, so leaving the tool or the thread never
  stops or misroutes an answer; asking again in the same chat supersedes the
  last question.
- **One chat for every view** (v9.0.0, the OnePager's "One assistant",
  stage 2a). Until v9.0.0 each tool kept its own chat (Patrick, 2026-10-09);
  now a chat is a thread of its own and a tool is where a question was asked.
  Two things follow. **One answer in flight per chat** (`inFlight.ts`):
  the Citation Graph's engine and this one write to the same transcript, and
  a stream writes to the chat's last turn, so both take the chat's one slot
  and a new question supersedes whichever was answering. And **only a tool's
  own answers light it** (`AnswerPassages.owns`): the dock's chat also holds
  turns asked beside other views and papers, which stay unclickable here.
- **Every question wears its tag** (`useTurnTags.ts`; Patrick,
  2026-10-30), `General` or a paper and its tool, and clicking one goes
  there (`workspace.openTag`), keeping the question in view across the
  remount the navigation causes (`anchorTurn`). Tags used to wait for a
  chat to cross views, so an all-General chat wore none, and its first
  question asked beside a paper tagged every question at once. **Tooltips
  say it in words** (Patrick, 2026-10-30): where it was asked and where a
  click goes ("Asked about the Citation Graph of …. Click to go there."),
  and "Ask from … instead" says what it was asked as and what a click asks
  instead, both from `store/chats`' `placePhrase`. Full screen, a General
  tag goes nowhere, since the chat is already there.
  **A tag whose place has gone** (v10.12.0, Patrick) brings it back: a
  paper "no longer in this exploration: click to open it here again"
  (by the id its tag stamped, `store/chats`' `tagReopening`), a source
  "click to add it back and open it there". A source removed from the
  library, or a paper's tag from before keys (a random thread id names no
  paper), keeps its label, has no click, and "has since been deleted". Each is found through `store/chats`' `tagThread`, so a paper
  opened again in a new thread, or from another provider, picks its tags
  back up, and an answer's links light there (`teacher/Teacher`'s
  `elsewhere`).
- **An answer from another view links there** (stage 4a, `teacher/Teacher`'s
  `elsewhere`). What it lights is in that view: a graph's papers, a Reader's
  passages, and since v9.71.0 a course's concepts. So clicking the answer, a
  `[n]`, a quote or a beat goes there first, keeps the turn in view, then
  lights it, through the same highlight the view would have set itself
  (`store/highlight`; `reader/askReader`'s `answerLight` and `beatLight`). A
  course answer's lesson (its step, its grounding line) opens there too.
- **The router decides where a question is about** (stage 4b). Before a
  question goes out, `teacher/Teacher` asks `api.routePlace` whether it is
  about the view it was typed in, no view, or another of the exploration's
  papers and its tool, but only when there is another paper it could mean,
  and never for one with a passage or a paper attached. Placed elsewhere,
  it is asked there (`askAt`) with that place's context, and the reader is
  not moved: the course and the Reader read their paper off its thread, and
  a Citation Graph not on screen is the one parked from the last visit or
  built quietly (Patrick: build or reuse it, 2026-10-26), its finds waiting
  on that paper. Its bubble says where it was typed (`ChatMsg.placedFrom`)
  and offers to ask it there instead, as a re-routed lecture offers the
  answer. `streamAnswer` is the one stream engine all of this runs on.
  **Several papers at once** (stage 4c): a bridge question, comparing or
  connecting papers, is tagged `across` with each of them
  (`store/chats`'s `acrossTag`), and answered over the papers themselves,
  numbered as peers the researcher can read and expand, with no graph
  built (Patrick, 2026-10-27; `api.streamAcross`, the `papers` view). A
  paper with no hydrated details yet has them fetched and kept on its
  thread, as its cards would. No one view holds it, so it **reads as
  General** (Patrick, 2026-10-30; `shownPlace`), and its `[n]`s are the
  gold paper refs a search's are, from the `paper_refs` the backend sends
  for the peers and any paper an expand numbered past them: each opens its
  paper's thread, on its cards. They were resolved as graph refs once,
  which drew them as the blue spotlight chip, promising a glow on a canvas
  that isn't there. Worked through in "One question, three places" below.
  **A lecture goes there** (Patrick, 2026-10-27): placed on another paper's
  Citation Graph or Reader and read as a lecture or a guided read, the
  question can't be answered off-screen, since it lights its graph or paper
  as it goes. So the panel goes to that view (the one exception to never
  moving it unasked: being taught is asking to be shown), the question
  waits in `pendingAsk`, and the panel that arrives asks it through the
  ordinary path once its graph is built or its paper loaded. It carries
  where it was typed (`placedFrom`, since 2026-12-29), so its bubble offers
  "Ask from … instead" like any other placed question.
- **Following the chat to a paper keeps it in view** (Patrick,
  2026-10-27). Full screen, a tag, an answer's link, a placed lecture or a
  paper opened from the chat moves to a paper's view, where the dock is
  closed by default; so it opens (`keepChatInView`, a window event the shell
  listens for). The rail's own navigation leaves the dock as it was.
- **Filtered by where it was asked** (`TagFilter.tsx`). Once a chat holds
  questions from two places or more, "Showing: All ▾" at its top picks one,
  and only the exchanges asked there show: each tool's conversation, back
  when it is wanted. Per chat, and kept for the sitting across views and
  explorations (`chatFilter`, by chat id; Patrick, 2026-12-24): it lived in
  the view's state, so every switch that remounted the chat forgot it; a
  reload still starts on All. A menu, grouped by
  paper, rather than the row of chips it started as, which wrapped into
  rows over the transcript as places added up (Patrick). A bridge question
  (several papers at once) is General here, as on its bubble: it had an
  entry of its own, "Across papers", and a tag of the papers' titles, each
  a link, until it read as General everywhere (Patrick, 2026-10-30). The
  papers it is about are cited `[n]` in its answer, gold like any search's,
  each opening its paper. `store/chats`' `shownPlace` is the one rule.
- **A passage is quoted with where it's from.** `PassageQuote` is `{text,
  from}`, `from` a phrase ("the lesson on Q-learning", "section 3.2,
  Attention") that the quote card shows ("From …") and the messages carry
  ("Explain this passage from …"), so a transcript reads on its own later.

- **Docks right or along the bottom** (Patrick, at stage 3: as PyCharm docks
  a tool window). The header's dock button flips it, remembered, and the
  panel morphs from one edge to the other (a FLIP in `teacher/Teacher`: drawn
  in its old box, animated into the new, its contents fading through the
  middle so the stretch never reads). (Dragging
  its title toward an edge was tried and dropped: the drag selected the
  text it passed over, Patrick.) The
  graph, the course and the paper are wider than they are tall, so a bottom
  dock costs them less. Below 900px it covers the view instead of
  squeezing it, and Esc from inside puts it away.
- **Or floats over the view, popping out of the astronaut** (v9.15.0,
  Patrick). The header's second dock button pops the chat out as a window
  over the view, out of the layout so the view keeps its whole width; the
  same button docks it again, to the edge it left (the edge and
  the float are remembered apart, `ca.assistantDock` / `ca.assistantFloat`).
  It keeps the width it has beside the view, with the same left-edge handle.
  Moving between docked and floating is the same FLIP morph as the edge flip.
  **Opening grows it out of wherever the astronaut stands, and closing
  shrinks it back into him** (`float-in` / `float-out`, teacher.css): Teacher
  writes his centre and width into `--float-dx` / `--float-dy` /
  `--float-scale` before the first frame. The two ends see him differently:
  closing, he is already back (the shell mounts him in the commit that
  collapses the chat) and is measured where he stands; opening, he has
  already gone, whatever opened it (his click, Explain, the full-screen chat
  taking the reader to a paper), so he notes his box as he leaves, from a
  layout effect's cleanup while his element is still attached
  (`launcherBox.ts`). Both are measured with offsets against his canvas,
  never his own box, which his pop-in scale would skew. Never seen, the
  window falls back to the app's plain pop.
  **It opens beside him, and drags by its title row** (Patrick). Beside
  means in his place: he is hidden while it is open, so each open (and each
  pop-out from a dock) pins the window at his corner nearest the view's own,
  so it always unfolds toward the middle (`teacher/floatSpot.ts`). A drag
  moves it from there until it closes; the next open is beside him again.
  The spot is kept from the top-right, like his, so the left-edge resize
  handle grows it under the pointer, and the CSS clamps it again so a
  shrinking view keeps it. Opened with nothing seen of him (a reload with the
  chat already open), it takes the top-right corner. The window isn't
  clipped to its rounding: its popovers (the model picker, the library and
  mention menus) open past its edges.
- **Closed from a dock, he goes home** (v9.15.0, Patrick). A docked chat
  sits nowhere near where he was dragged, so its ✕ (and Esc) forgets his
  spot just before closing (`sendLauncherHome`, `launcherBox.ts`, which
  holds his spot's storage key for that), and he mounts in the corner.
- **Closed after a drag, he lands where the window was left** (v9.15.0,
  Patrick). The chat sends him a box (`sendLauncherTo`): his size, pinned at
  the window's corner nearest the view's own (`teacher/floatSpot.ts`'s
  `launcherInWindow`, `besideLauncher` run backward), so the next open puts
  the window back where it was. He takes it as he mounts
  (`takeLauncherArrival`), since only he can measure his own canvas, and
  writes it straight onto himself in that layout effect, so the window's
  shrink, measured in the same commit, lands on him there. Closed floating
  without a drag, he stays where he was (re-deriving it would drift him by
  the window's 12px margin).
- **One launcher, in the corner, movable** (`AssistantLauncher`). Each tool
  kept a 🎓 in its top-right corner; now one starts there over every view
  (Patrick: the bottom right is where the views keep their find bars). The
  🎓 was draggable for one round and Patrick preferred it staying put; with
  the astronaut he brought dragging back. Dragged, it stays where it was
  left (`ca.launcherSpot`, its distance from the canvas's top-right corner,
  clamped by the stylesheet so a smaller canvas never loses it), and a ↺ on
  hover puts it back. A press that moves under 4px is still a click.
- **The astronaut moves only when reached for** (Patrick). The launcher is
  the project's astronaut, 96px and free of a box: a still frame
  (`public/astronaut-still.png`) until the pointer is over it. Hovered, he
  turns to face you and **bobs up and down for as long as the pointer
  stays**, hanging half a second at the top of each rise as the video does
  (Patrick tried the hang cut to a beat and preferred the pause); the pointer leaving, he finishes the drop he is in and turns back
  to rest (v9.9.0, Patrick — until then a WebP played the whole loop through
  and snapped back to the still on leaving). A turn let go of half way
  unwinds from where it got to, and a turn back hovered again runs back into
  the bob, so a change of mind never jumps a frame. A click stills him at
  once, and reduced motion keeps him still. On the light page he wears a thin
  ink outline and a firmer shadow, or his pale suit fades into the white
  (Patrick, over a painted disc behind it).

  **Why a sprite sheet.** An `<img>` plays an animated WebP start to finish
  and can't be told to hold a stretch or stop part way, so the frames are one
  sheet (`public/astronaut-frames.webp`, 76 frames of 192px, 8 × 10) and the
  launcher paints one at a time as a `background-position`, at the video's own
  23.976 fps. `launcherFrames.ts` is the whole choreography — a pure
  `nextFrame(frame, hovered)` over three runs laid end to end: the turn in
  (0–12), the bob (13–62: the rise, the half-second hang at the top, the
  drop and its dip below rest, then a rebound), the turn back (63–75, ending
  on the resting pose).

  **Thinking, with the chat closed** (Patrick, 2026-12-17). While Nova is
  still answering in any exploration (`App`'s `novaThinking`, from
  `useExplorations`' `working`; a source's space counted too until v10.7.0;
  since v10.21.0 also while a chat answer's visual is still being drawn,
  `visuals/jobs`' `useWorkingVisuals('chat-visual:')`, which carries on
  after the answer's words are done),
  the launcher is Nova's thinking painting (`public/nova-thinking.webp`, the
  ⁰₀° face) and a bright star travels the constellation across his forehead.
  Patrick painted five frames, rest plus the star on each of the four points;
  rather than interpolate them as images, the rest frame is the picture and
  the star is drawn over it: the points were measured by differencing each
  later frame against the first (the star at the brightest gain), and the
  star is a near-zero round-capped dash on that path (`pathLength` 100, a
  linear `stroke-dashoffset`), so it glides at a constant speed, fading in at
  the first point and out past the last. The cut is the margin paintings'
  (paper flood-filled from the border to transparent, the edge pulled in) and
  scaled and placed to the still's own box, 109 × 124 at (46, 46) of 192, so
  thinking and rest swap without a jump. Reduced motion holds the star lit
  mid-constellation.

  **Hovered while thinking, he turns and bobs as at rest** (Patrick). His
  **body is the sheet's own frame**, the same as the hover's, and only his
  **head is the thinking painting**, clipped to a circle round the helmet
  (`shell.css`: centre (84, 82), radius 38 of 192, stopping above the collar)
  and laid over the frame's head. The head follows the frames on
  `launcherFrames.ts`'s `THINKING_POSES`, a turn and a shift for every frame
  (in the 192px frame's pixels), set as CSS variables and stepped with the
  body, not eased: a head easing after a body that steps trailed it and
  bobbled. The poses are **fitted to the sheet**: for every frame, the resting
  helmet's rim and ear pieces (a ring round the helmet, the changing visor
  left out) were matched to that frame's by least squares over the turn and
  both shifts. The turn-in turns it about 25.3° clockwise about (99, 100), and
  the shifts carry the head's rise, hang, drop, dip and spring rebound. (The
  first poses read the constellation's four points instead, which jittered a
  pixel or so from frame to frame and showed once the head sat on a moving
  body; the rim fit holds still through the hang.) Every rule of
  the hover holds for free: the rest between bobs, finishing the drop when
  let go, unwinding a turn half made. *(Until 2026-12-20 the whole painting
  was turned and shifted, since there is no thinking sheet; a turn can't
  swing a body round to face us, so he leaned rather than turned. Patrick
  kept the head and asked for the hover's body. The helmet is near enough
  a circle that the turned head covers the frame's own head in every frame.)*

  **The rebound** (Patrick wanted more bounce and momentum at the bottom).
  From frame 56 of the video — the instant its spring-back is rising
  fastest, 42px a frame at full resolution — a simulated damped spring takes
  over (ω 0.55 rad/frame, ζ 0.3, its swing scaled 1.25×), so his momentum
  whips him about 11px (of the 192) above rest in two frames, swings him 4px
  back below, wobbles once more and settles, all in about ¾ s; its tail is
  cut where the motion drops under a pixel on screen. The frames are his
  settled pose (frame 58) shifted along that path at full resolution before
  scaling, so the motion isn't steppy. No new drawing was needed. Three tries
  came first and are worth not repeating: replaying the dip's own frames
  backwards for a second dip read as a stutter step (reversing straight
  back down throws away the momentum the spring-back built), and a gentle
  lift that began only after the video had slowed him to rest read as
  floaty (the momentum had already died at the handoff). And borrowing the
  video's arm poses for the rebound (arms winging up and drooping with the
  spring's acceleration) looked jumpy, the borrowed frames reading as
  skipped frames — the rigid settled pose stays.

  **A rest between bobs** (Patrick: give him a second after his bounces
  finish). Once the rebound settles he holds still for `BOB_REST_MS` (0.5s;
  a full second, then 0.7s, were tried first and felt long) before rising again. It is a longer *duration* on the bob's last frame
  (`frameDuration`), not repeated frames on the sheet, and it applies only
  while hovered: a pointer leaving mid-rest turns him back at once. The
  first rise after he turns to face you stays immediate.

  **Quicker turns** (Patrick). The turn to face you and the turn back play
  `TURN_SPEED` (1.25×) faster than the video — about 0.4s each instead of
  0.5s; 1.5× was tried and was a touch too quick — and so does a turn unwinding half way, since the speed belongs to
  the turn's frames, not to a direction. The bob keeps the video's own rate.

  **Where the frames came from.** Patrick's generated video, re-cut from his
  cleaned-up second video (2026-11-02): its plain paper background keyed out
  frame by frame — a flood from the edges that stops at his ink outline, a
  soft edge with the paper's white unmixed so no halo shows on the dark page;
  his orange eyes and mouth shifted 15° of hue to gold (Patrick); the
  constellation line in his visor lightened from a crisp cyan to the pale sky
  blue it is in the landing painting and `nova-wave.webp`, with a soft glow
  screened over the dark visor only, so it never spills onto the helmet's rim
  (Patrick) — then scaled so his whole range of motion fills the 192px
  height. Only the video's still opening is cut.

## One question, three places (worked example)

An exploration holds *Playing Atari with Deep Reinforcement Learning*
(DQN) and *Soft Actor-Critic* (SAC) as papers. The reader types **"How
does DQN compare with Soft Actor Critic?"** Where it goes is
`teacher/Teacher`'s `placeOrHere`, asking `api.routePlace`:

| Typed in | SAC in the exploration? | Router places it | Tag | Its `[n]`s |
| --- | --- | --- | --- | --- |
| Home, the full-screen General chat | yes | `papers` [DQN, SAC]: a bridge question (`acrossTag`) | **General**, with no "Ask from General instead": typed and shown read as one place | gold, each opening its paper |
| DQN's Reader, course or Citation Graph (or its cards or Criticisms, which ask as its Citation Graph once that's loaded) | yes | the same bridge question, moved off the view | **General**, offering "Ask from Playing Atari… › *tool* instead" | gold |
| DQN's Citation Graph | no | nowhere else to mean (`placeOrHere` skips the router with no other paper) | `Playing Atari… › Citation Graph` | blue, lighting the papers on that canvas |

The rule underneath: a bridge question is answered from the papers
themselves (`api.streamAcross`), with no graph, so nothing it cites is on a
canvas, and it belongs to no one view, so its tag and the "Showing:"
filter call it General. Blue spotlight chips are only for an answer whose
papers are on the graph it was asked beside. Typed on a view, the bubble's
"Ask from … instead" puts the question back there, answered with that
view's context.

## What an answer can light (v8.45.0)

A view may lend `passages` (`AnswerPassages`): told when an answer is
clicked, and when one of its quotes is, and which answer is lit; the
Reader's view watches for an answer finishing itself. The Reader's view
lights the paper's words an answer is about (`reader/README.md`), the
library viewer's its source's, and since v9.71.0 the course's the concepts
an answer drew on (`knowledge/assistant/useAnswerConcepts`, with no quotes:
`onQuote` is optional). Without them answers stay unclickable.

A passage highlighted in the Reader's PDF view carries **places** too
(`PassageQuote.places`, `AssistantQuestion.places`): where it sits on the
page. `askAssistant` keeps them on the user turn (`ChatMsg.places`) and
sends them with the question, so the server can picture the passage for
the model; a retry sends the turn's places again. Figures boxed in the
Reader's text go the same way (`figures`, kept as `ChatMsg.boxedFigures`,
v8.48.0): the server sends the model their images. And the labels a
passage covers (`labels`, "Figure 1", "(6)") are kept on the turn, not
sent: the Reader lights the passage by them in whichever view it's in.

## Lectures in a docked chat (v8.50.0)

`lectureAssistant` streams a lecture into a tool's chat as one answer turn
of beats, with `askAssistant`'s bookkeeping (a new message supersedes it,
Stop and Clear end it, a lecture that produced nothing says so on its
turn). The Reader's guided read is its one user. `Teacher` passes beat
clicks and Back / Next through `AnswerPassages` (`activeBeat`, `onBeat`). The lecture's button, **Give Lecture**, is the Reader's, by the
paper's title, not the panel's.

## Verified by

The tools' own tests drive it end to end: `test/knowledge/KnowledgeNetwork.test.tsx`
(Explain and Chat from the course) and `test/reader/Reader.test.tsx`
(Explain, Simplify and Chat from the Reader), into the dock's chat.
`test/assistant/askAssistant.test.ts` pins the tag and that a question
supersedes the other engine's answer in the same chat;
`test/teacher/transcript/ChatMessage.test.tsx` the tag on the bubble; and
`test/store/chats.test.ts` and `test/store/threads.test.ts` the dock's chat,
listing, saving and where a tag goes; `test/assistant/AssistantLauncher.test.tsx`
that the astronaut opens it and bobs until let go,
`test/assistant/launcherFrames.test.ts` his frame order,
`test/assistant/launcherBox.test.ts` where the floating chat pops out of; and
`test/App.test.tsx` one assistant beside every view, docked right or bottom or
floating (with `test/teacher/Teacher.test.tsx` the header's dock buttons).

Quick response stamps `ChatMsg.quickResponse` when the replacement turn starts,
before streaming begins. All chat transcripts show a muted “Quick response”
label with a colored bolt beside the clock immediately, retaining it on the
finished/saved turn. Its tooltip says “Answered from the model’s own knowledge.”

The dock's **⋮** after the chat's name (v9.31.0) opens the rail's own row
menu (`shell/SessionRow`'s markup and `.rail-menu` styles) for the docked chat:
**✎ Rename** edits the name in place (Enter or a click away saves, Esc puts it
back without closing the panel or viewer), **↻ Re-summarize** names it again
from its questions through the same `resummarizeChat` thunk as the rail (shown
once the chat has a question), and **🗑 Delete** deletes it, shown when
`chatDeletable` allows. Opening the menu is the first of Delete's two clicks,
as on the rail; until v9.31.0 a lone 🗑 expanded into "Delete this chat?"
itself. Esc, a click elsewhere, or switching chats puts the menu away.
