# Bugs — notable, found & fixed

A running log of bugs worth remembering — the ones with a non-obvious root
cause, a surprising reproduction, or a lesson that outlives the fix. Everything
here is already **fixed and shipped**; open work lives in [OnePager.md](../OnePager.md)'s Backlog and the `todos.md` inbox. The point is institutional memory: when a
symptom recurs or someone touches the same code, the story is one grep away
instead of buried in a diff.

Keep it newest-first. One entry per bug, with **Symptom** (what was visibly
wrong), **Root cause** (the actual mechanism, not the surface), **Fix** (what
changed, and where), and **Lesson / guard** (what keeps it from coming back — a
test, an invariant). Small, obvious bugs don't need an entry — the commit
message is enough. This section is for the ones you'd want to re-read a year
later.

Split in two, because the categories age differently. **Ours** are bugs we wrote
and repaired; the lesson is about our own code, and the guard is a test. **Upstream**
are bugs in a provider's data or service — we can't repair those, only work around
them, and the entry's real job is to justify a piece of code that looks wrong
until you know the story. An upstream entry is a **standing** hazard: it can
recur with the next data release, and its workaround must survive future cleanups.

## Ours

### Citations Nova set in backticks rendered as dead code boxes (v9.78.1)

- **Symptom.** In an answer about YOLO, the paper markers `[9]` and `[26]`
  showed as grey monospace code boxes instead of clickable citation chips,
  in prose that had no code in it at all.
- **Root cause.** Our own prompt. `agents/skills/numbered-papers.md` writes
  every example marker in backticks (`` `[n]` ``, `` `[14][29]` ``), and the
  model sometimes copied that notation into its answer. Markdown then parses
  `` `[9]` `` as an inline code node, and `remarkCite` only rewrites markers
  in text nodes, deliberately, so `items[9]` in real code never becomes a
  link. The backend resolved the refs fine; the chip just never got built.
- **Fix.** `remarkCite.ts` now also turns an inline code span made of nothing
  but markers (`` `[9]` ``, `` `[14][29]` ``, `` `[S2, p.460]` ``) into chips;
  a span with anything else in it (`` `items[9]` ``, `` `[sic]` ``) stays
  code. It runs at render time, so answers already saved heal on reload. The
  prompt also gained a rule: write markers as plain text, never in backticks.
- **Lesson / guard.** A model imitates a prompt's formatting as readily as
  its words: notation used to *describe* output leaks into the output. Guard
  the renderer rather than trust the prompt; `remarkCite.test.ts` covers the
  marker-only spans and the code spans that must stay code.

### The lecture-streaming test failed on every CI runner, never on a Mac (test only, after v9.78.0)

- **Symptom.** `test_beats_written_as_text_stream_out_one_at_a_time` failed
  with `assert 17 < 17` on both `ubuntu-latest` and `windows-latest`, on
  every `main` push from v9.75.0 on, and passed on the Mac every time: alone,
  in the full suite, and in a fresh worktree with no `config.json` or `.env`.
  Installed versions matched the lock exactly.
- **Root cause.** The test, not the product. It counts the chunks the fake
  model has sent (`len(sent)`) when each beat arrives, and asserts beat 2 came
  before the last of 17. The model runs on the agent loop's thread, and
  PydanticAI's zero-buffer event stream lets it run **one event ahead** of
  the reader: once event 16 is handed over, that thread can pull chunk 17
  while the reader is still partial-parsing. Beat 2 is released when beat 3
  first validates, and written heading, text, `nodes`, beat 3 only validated
  at chunk 16, when `"nodes": [` began. A margin of one chunk, lost whenever
  the parse ran slower than the next pull, as on a 2-vCPU runner. Beat 2
  really did go out mid-stream.
- **Repro.** Wrap `_partial_beats` in a 1 ms `time.sleep`: the old test fails
  with CI's exact `17 < 17` on the Mac.
- **Fix.** The beats are written `nodes` first with a long narration, so each
  validates as its text starts and the one before goes out many chunks from
  the end; the asserts keep a two-chunk margin. Passes at 0, 1, 10 and 30 ms
  of added parse delay.
- **Lesson / guard.** A test that measures a producer on another thread can
  only count what the reader saw within the lookahead the channel allows.
  Leave that slack in the data, not only in the assert, and slow the reader
  down once on purpose to prove it.

### A reopened exploration's first chat lost its turns on the next save (v9.59.1)

- **Symptom.** A saved exploration came back with its first chat empty: the
  thread's title and Nova's summary were there (`summarizedThrough: 2`), but
  `data.chat` was `[]`. Found 2026-12-16 on "Stochastic Inventory Control
  and Forecasting"; the turns were unrecoverable.
- **Root cause.** The store boots with one exploration whose chat had the
  fixed id `'initial'`, and `transcript` booted its conversation under the
  same key. Thread ids are saved, so an exploration started in that boot
  chat was saved with a chat keyed `'initial'`. After a reload the new boot
  conversation held `byKey.initial` (empty); reopening the save ran
  `seedThread`, whose `??=` won't overwrite a key that's already there, so
  the saved turns were never loaded, and the next autosave wrote the empty
  boot chat over them. `buildSaveBody` reading a missing conversation as
  `[]` was a second way to the same loss.
- **Fix.** The boot key is `FIRST_CHAT_KEY`, a `nanoid()` minted per page
  load in `store/explorations.ts` and shared by `store/transcript.ts`, so
  no save can hold it. Old saves keyed `'initial'` now load normally.
  `explorationBody` keeps a thread's saved turns when this sitting holds no
  conversation for it.
- **Lesson / guard.** An id that gets persisted must never be a constant
  the next session reuses. Regression tests in `test/store/threads.test.ts`
  ("reopening a save after a reload") cover the old `'initial'` save, the
  never-seeded chat, and the fresh boot key; the store README explains why
  the boot key is random.

### Skylab's "Open in…" menu opened at the window's edge, then not at all (v9.57.2)

- **Symptom.** In a notebook, "Open in…" opened its menu at the far left of
  the window, over the file tree, nowhere near its button. The first fix made
  it vanish.
- **Root cause.** v9.52.0 made the shared `.skylab-menu` `position: fixed`,
  so the file tree's row menus could float out of their scrolling panels;
  those rows set `top`/`left` from their buttons' rects. The notebook's menu
  reuses the class but sets no such placement, so its `left: 0` became the
  window's left edge. The first fix gave `.nb-open-menu` `position: absolute`
  and `top: calc(100% + 4px)`, but at equal specificity the later
  stylesheet wins, and `skylab.css` loads after `notebook.css`: the menu
  stayed fixed, and `top: 100%` now meant the bottom of the window.
- **Fix.** `.skylab-menu.nb-open-menu` (both classes) is absolute under its
  relative `.nb-open`, as before v9.52.0.
- **Lesson / guard.** Changing a shared class's positioning moves every user
  of it: grep for the class first (here, two). And an override of a rule in
  another stylesheet can't lean on load order: give it the specificity to
  win anywhere. The comment at `.skylab-menu.nb-open-menu` says both.

### The home tour couldn't get past its 4th card (v9.45.0, before release)

- **Symptom.** The home tour reached its 4th card and Next wouldn't move
  on; the walk went back to the start instead.
- **Root cause.** `App` started passing `Tour` its steps through
  `forNova(...)`, which filters into a new array on every render, and
  `Tour` treats a new steps array as a new tour (`setIndex(0)`). The 5th
  card is staged (`stage: 'rail'`); staging it opens the rail, which
  re-renders `App`, which hands `Tour` a fresh array, which restarts it.
- **Fix.** `tourSteps` is memoized on `[tourPhase, nova]` in `App.tsx`.
- **Lesson / guard.** A prop a child keys a reset on must keep its identity
  between renders: wrap any derived array in `useMemo`. The comment at
  `tourSteps` says why it's memoized, so it isn't "simplified" back.

### Every fresh install thought Nova was set up (v9.45.0)

- **Symptom.** On a new machine with no keys, every AI feature looked
  available, and each one failed on a bad Anthropic key. Even the landing
  search failed, so a keyless install couldn't open a paper.
- **Root cause.** Two things. `config.example.json`, which a missing
  `config.json` is created from, shipped `"api_key": "sk-ant-..."` as a
  placeholder, and `AnthropicConfig.configured` only asked whether the key
  was non-blank, so the placeholder counted as a key. And the landing bar's
  search was agent-driven (the scout), with no path that didn't need a model.
  Hidden in CI the same way: CI copies the template, so the placeholder is
  what made the scripted test agents buildable.
- **Fix.** The template's key is blank, and `configured` rejects the old
  placeholder too, for installs that already copied it. Search falls back to
  a plain provider search when the scout can't run (`agent_ready`). The test
  suite pins its vendors in `conftest._isolate` instead of leaning on the
  template.
- **Lesson / guard.** A placeholder that passes the check it stands in for
  isn't a placeholder. `test_config.py` asserts the template ships no AI key
  and that the placeholder reads as unconfigured; `test_search.py` covers the
  keyless search.

### Nova's chat picker was locked while Skylab stood over a chat (v9.43.0)

- **Symptom.** With a chat open full screen and Skylab opened over it, Nova's
  "Talk in" picker in Skylab ticked another chat but the panel kept showing
  the first.
- **Root cause.** `store/chats.chatOnScreen` returns the active thread when
  it's a chat and the dock's chat (`chatId`) only beside a paper. Skylab
  doesn't change the thread underneath, so the chat full screen stayed the
  active thread, and the picker's `dockChatSet` changed a value nothing read.
  Since v9.17.0, when Skylab became a view over the workspace.
- **Fix.** `ExplorationsState.viewInFront` (never saved), set by `App` while
  Skylab is open: `chatOnScreen` then returns the dock's chat, seeded from the
  chat underneath. Closing Skylab back onto that chat opens the one picked.
- **Lesson / guard.** A view drawn over the workspace must say so to the
  store, or anything keyed on "the thread on screen" reads the one hidden
  underneath. `test/store/chats.test.ts` checks `chatOnScreen(…, true)`.

### Nova couldn't start an empty notebook (v9.43.0)

- **Symptom.** In Autonomous, asked to build a demo in a new notebook, Nova
  wrote nothing and ran nothing; its code came up as Accept/Reject proposals.
- **Root cause.** `insert_cell(after, …)` accepted `1 ≤ after ≤ len`, so with
  no cells every insert was refused, and Nova fell back to fenced blocks,
  which Skylab proposes in any mode. The frontend had the twin gap: an insert
  of cell 1 looked for a cell 0 to follow and was dropped. Both since v9.38.0.
- **Fix.** `after=0` puts a cell first (said in the tool's docstring and the
  prompt), and `applyNovaEdit` inserts cell 1 with `SkylabCells.insertFirst`.
- **Lesson / guard.** Test a tool on the empty case its first use will hit.
  `test_an_empty_notebook_takes_its_first_cell_at_zero`, and the frontend's
  "puts Nova's first cell into an empty notebook".

### A notebook with a saved animation read as empty to Nova (v9.36.0)

- **Symptom.** Asked to run cell 2 of a 22-cell DQN notebook, Nova answered
  that `dqn.ipynb` was empty and suggested adding an imports cell.
- **Root cause.** `assistant/context.skylab_context` cut the request's
  `content`, the notebook's raw `.ipynb` JSON, to 160,000 characters
  (`SKYLAB_LIMIT * 4`) **before** parsing it. The notebook was 555 KB, almost
  all of it the trained lander's animation saved as a base64 GIF, so the cut
  left invalid JSON, `_notebook_lines` returned nothing, and the prompt said
  "(it is empty)". True of every Nova question on such a notebook since
  stage 4 (v9.21.0).
- **Fix.** Parse whole, trim after: a notebook's raw text is bounded only by
  `NOTEBOOK_RAW_LIMIT` (50 MB), and the laid-out text by `SKYLAB_LIMIT` as
  before; pictures were already dropped in the laying out.
- **Lesson / guard.** Never truncate structured text before parsing it.
  `test_skylab_reads_a_notebook_whose_saved_picture_is_bigger_than_the_limit`
  holds a 300,000-character image.

### Every Skylab answer searched the library and the web (v9.36.0)

- **Symptom.** Nova ran a cell, which failed on a missing Box2D, and then
  searched the reader's library for "Gymnasium LunarLander Box2D" and the web
  too, for a question that only asked to rerun a cell.
- **Root cause.** The researcher's look-before-you-answer guard
  (`main._unconsulted`) rejects a substantive answer that didn't search every
  available source, and retries it. It was built for the general chat, but
  ran in Skylab too, against the Skylab prompt's own "don't search the web or
  the library". So since v9.21.0 every answered Skylab turn searched both just
  to be accepted.
- **Fix.** `ResearcherDeps.demand_sources`, off when the question comes with a
  Skylab `workspace`: the notebook and its paper are the sources there.
- **Lesson / guard.** A guard written for one view needs checking against
  every view that reuses the agent. `test_skylab_answers_are_not_sent_back_to_search`.

### A Skylab link did nothing after Back to Skylab (v9.23.0, before release)

- **Symptom.** A section link in a notebook opened the paper's Reader; Back
  to Skylab returned; the same link again did nothing, with no spinner, as
  if dead.
- **Root cause.** Back to Skylab only reopened Skylab over the paper's
  thread, whose tool was still the Reader. The second click re-activated the
  active thread and opened the tool it was already on, so nothing changed,
  and the shell closes Skylab only when the thread or tool *changes*. The
  Reader jumped to the section, unseen behind Skylab. The spinner had shown,
  for an instant, since the paper was already known.
- **Fix.** The link closes Skylab itself (`requestSkylabClose`) and leaves
  the place for the Reader a frame later, once it shows (a hidden Reader
  can't measure where to scroll). Back to Skylab now also puts back the
  thread and tool that were under Skylab, so closing it lands there, not on
  the Reader.
- **Lesson / guard.** A "close on change" rule misses the change that isn't
  one. `openPaperRef.test.ts` asserts Skylab is closed before the jump is
  left, on a second click to the same thread.

### Nova stopped mid-cell implementing a paper (v9.23.0, before release)

- **Symptom.** Asked to implement SAC in a notebook, Nova wrote one cell and
  ended it on `tau_placeholder = None`. The server saw a clean, complete
  answer: no error, no token limit, no retry.
- **Root cause.** Our own prompt. The researcher's shared teaching voice
  says "Keep it tight: a few short paragraphs at most", right for an
  explanation and wrong for an implementation, so the model squeezed the
  code and gave up partway. (A cut-off structured answer would have failed
  to parse and been retried; this one was the model's own ending.)
- **Fix.** The Skylab framing exempts code and its explanation cells from
  keeping answers short: write all of it, in cells of a few dozen lines,
  never a placeholder or `...`, and say what the next part will do if it's
  too long for one answer.
- **Lesson / guard.** A voice rule written for one view applies to every
  view that borrows the voice; check what a new view asks for against it.
  `test_skylab_frames_the_notebook_and_asks_for_whole_cells` pins the
  exemption.

### Every Skylab save was "Changed on disk" (v9.17.0, before release)

- **Symptom.** The first browser test of Skylab: every edit to a note
  raised the "This note changed on disk since you opened it" banner, and
  nothing saved, though nothing else had touched the file.
- **Root cause.** The conflict check sent the file's `st_mtime_ns` to the
  browser as a JSON number and back with each save. A nanosecond time is 19
  digits (`1796266771493388715`), past 2^53, the largest integer a JavaScript
  number holds exactly, so `JSON.parse` rounded it (`…388800`). Every save
  named a time the file never had, and the server, correctly, refused it.
  The tests used made-up times like `100`, which survive the round trip.
- **Fix.** The time crosses the wire as a string, `version`
  (`routes/skylab.py`, `api/skylab.ts`, `skylab/NoteEditor.tsx`); the
  route refuses a numeric version with a 400 rather than guess.
- **Lesson / guard.** Never put an integer that can pass 2^53 (nanosecond
  times, 64-bit ids) in JSON as a number for the browser. Test with
  realistic magnitudes, not toy ones: `test_skylab.py` asserts the version
  is a string, round-trips exactly and exceeds 2^53, and
  `NoteEditor.test.tsx` uses real 19-digit versions and checks each is sent
  back digit for digit.

### A click on a just-loaded paper could be undone (v9.16.1)

*Found 2026-12-01: two Reader tests failed now and then, on CI's Ubuntu
runner only.*

- **Symptom.** "goes to the reference from the card, which closes" couldn't
  find the card it had just opened (`Unable to find role="dialog" and name
  "Reference 2"`). "carries the labels a text selection or box reaches into
  the question" couldn't find the selection menu's Chat button. The second
  failed at 1040ms against a usual 50ms, so the menu never came at all;
  this wasn't a slow runner missing a deadline. Both passed locally, on
  Windows, and on the next CI run. Running each test 600 times with every
  CPU core busy reproduced them, about 1 failure in 150.
- **Root cause.** React runs `useEffect` *after* the browser paints. When
  the paper arrives, the text is on screen one moment and the Reader's
  effects catch up the next, and an event can land in between. Logging in the
  failing runs showed both orderings:
  1. **The citation card.** The view goes from `null` to `text` in the same
     render that shows the text, and an effect closes every card when the
     view changes. The click opened the card, then the late close shut it.
  2. **The selection menu.** `useTextSelection` attached its `mouseup`
     listener in an effect, holding the `read` from the render it was
     attached in. In the gap, that was still the one from before the paper
     loaded, with `enabled` false, so the release was silently dropped.
  A person is rarely fast enough to hit it; a test clicking the instant the
  text appears, on a loaded runner, eventually does.
- **Fix.** `useTextSelection.ts`: the listeners call `latestRead.current`, a
  ref updated every render, and attach once. `Reader.tsx`: the four resets
  keyed on the view (the citation, concept and criticism cards, the pinned
  contents entry) are `useLayoutEffect`, which runs before the browser can
  deliver any input. 0 failures in 1,800 runs of each test under the same
  load.
- **Lesson / guard.** A test that flakes only on a slow runner may be
  reporting a real race, not a short timeout; reproduce it under load and log
  the order of events before raising a wait or adding a retry. Two patterns
  carry the race: a document listener closing over render state (read the
  state through a ref), and an effect that resets state the user can change
  the moment the new DOM appears (make it a layout effect).

### The web scout wrote its own JSON, and the repair prompt made it invent sources (v9.16.0)

*Found 2026-12-01 by Patrick: Nova kept answering "I could not verify" about
the November 2026 Riemann Hypothesis announcement, even after the date fix
below.*

- **Symptom.** Some `search_web` calls returned nothing and logged
  `web scout failed …: Exceeded maximum output retries (1)`; the October log
  had five of these on Soft Actor-Critic questions, so it wasn't new. Worse,
  some *succeeded* with sources like `https://example.com`,
  `https://arxiv.org/abs/2403.XXXX` and `https://example.invalid/`,
  supporting a "2024 claimed proof" of RH that doesn't exist. One scout
  reported that it had *"no web-browsing tool available in the allowed
  toolset"*. A direct run of the scout on the same question usually worked,
  which is why it took the newly logged summaries and URLs to see it.
- **Root cause — three things, compounding.**
  1. **The model wrote the JSON itself.** `WebFindings` used PydanticAI's
     default *tool* output: the model ends by calling a `final_result`
     function with the findings as arguments. GPT-5.4-mini sometimes produced
     arguments that didn't parse (`Invalid JSON: expected ident at line 1
     column 2`), on the very first response.
  2. **The repair prompt was worse than the break.** PydanticAI answers a
     parse failure with a retry prompt quoting the validation error. The model
     read that as *the task*. It wrote findings about "the broken JSON
     payload", claimed it had no search tool (a spy on the retry request
     showed `web_search` still offered), and filled the required `url` fields
     with placeholders. Nothing downstream checked for placeholders, so they
     arrived at the researcher as real pages.
  3. **Tool output also forced `tool_choice="required"`** with `final_result`
     the only function on offer. "You must call a tool" with one function in
     reach invited answering before searching. That was the source of the
     progress notes returned as results ("I'm collecting official Clay
     material…").
  The retry budget was 1, and the parse failure spent it. So the guard added
  the same day, which sends an empty answer back to search, could almost
  never fire.
- **Fix.** `output_type=NativeOutput(WebFindings)` in
  `agents/workers/search/web/main.py`: the provider's structured-output mode
  (`text.format = json_schema` on OpenAI) guarantees the shape, and with no
  function tools `tool_choice` drops to `auto`. Checked live on both vendors
  the scout ships with: GPT-5.4-mini 3/3, Claude Haiku 4.5 2/2, no parse
  failures. Separately, `_real_sources` drops any URL on a reserved host or
  with a templated path, and collapses repeats, so a placeholder can't pass
  as a citation whatever produces it.
- **Lesson / guard.** *Log what an agent was told, not just how much.* For
  months `search_web` logged a page count, which made a run that cited three
  placeholders look healthy. Its summary and URLs are logged now, and they
  were what found this. Also: **an agent's error-recovery path is a prompt
  too**, and a model can follow it off a cliff. Prefer making the failure
  impossible (structured output) over repairing it. Guards:
  `test_the_scout_asks_the_provider_for_structured_output`,
  `test_placeholder_urls_are_not_sources`, and
  `test_scout_drops_placeholders_and_repeats`. A side finding: `max_uses` on
  the web search is only enforced on Anthropic; PydanticAI's OpenAI model
  never sends it (`docs/constants.md`).

### Nova read this year's news as the future (v9.16.0)

*Found 2026-12-01 by Patrick: "What has AI been able to help solve in 2026?"
came back "I was unable to find the information".*

- **Symptom.** The web scout found the material, including Clay's own
  Navier–Stokes announcement page, but the researcher's next requests called
  it *"suspect"*, *"alleged"*, *"could refer to historical Poincaré
  instead"*, and told the scout *"do not infer current date from future
  event listings"*. It spent its budget trying to disprove real news, then
  answered that it couldn't find any.
- **Root cause.** Only the router was ever told the date (appended to its
  message). Every other agent assumed it was still the year its training data
  ended, so a page dated 2026 read as the future. There was no rule to break;
  the date was simply missing.
- **Fix.** `prompts.today`, listed last in every agent's `instructions=`. It
  is passed as the function, so PydanticAI calls it on every run and a server
  left up past midnight tells the model the new date. Two prompt changes rode
  along once the date was in. The researcher and the scout now **report an
  announced claim with its link and status** instead of leaving out what
  isn't accepted yet: Patrick's settled stance is that the source could be
  wrong and it's on the reader to verify, and they can only verify a claim
  they're shown. The researcher also sends **one topic per `search_web`
  call**, with `web_searches` raised 2 → 3.
- **Lesson / guard.** *What the model doesn't know about the present, it
  fills with its training cutoff, and confidently.* Anything time-relative
  ("recent", "this year", "current") needs the date in front of the model.
  `test_every_agent_is_told_the_date` walks the whole `agents` package and
  fails on any agent without it, so a new one can't ship dateless;
  `test_the_date_is_read_on_every_run_not_at_import` pins the per-run part.

### The Timeline slid against its years after an expansion (v9.10.1)

- **Symptom.** Sometimes, after expanding a paper in Timeline, the whole
  graph sat decades off its axis: a 2020 seed drawn over 1994–95, the year
  labels no longer under the papers they named.
- **Root cause.** A paper's x was `(year − base.minYear) × YEAR_SPACING`,
  and `minYear` is also the axis's left end. `useDiscovery` lowers
  `base.minYear` in place when an expansion brings in a paper older than
  anything on the graph, so the axis redrew from the new origin, but every
  paper already pinned to its year kept the x it was given under the old one.
  It took a hop reaching further back than the graph already did, which is
  why it was only sometimes.
- **Fix.** `Base.yearOrigin`, the build's earliest year, fixed for the life
  of the graph; `nodeTimelineX` and the axis measure from it, and widening
  `minYear` now only extends the axis leftward (`graph/hooks/useTimeline.ts`).
- **Lesson / guard.** A coordinate origin must not share a field with a
  range that grows. `test/graph/hooks/useTimeline.test.tsx` lowers `minYear`
  the way a discovery does and expects every x to stay put.

### The tour's spotlight missed its target on a fresh window (v9.8.3)

- **Symptom.** Opening the app in a fresh window, the first-launch tour's
  highlight box sometimes sat offset from the control it described.
- **Root cause.** `tour/Tour` measured the target's rect once and
  re-measured only on `resize` and `scroll`. The auto-run tour mounts while
  the page is still settling — web fonts swap in, panels animate open — and
  none of that fires an event, so the rect went stale the moment layout
  moved. A re-run from a settled page was always fine, which hid it.
- **Fix.** The step's target is tracked every animation frame while the step
  is up (`setTargetRect` only when the rect changes); `scrollIntoView` runs
  once on arrival instead of on every scroll.
- **Lesson / guard.** Anything anchored to another element's rect has to
  follow layout, not events. `test/tour/Tour.test.tsx` moves a target with no
  event at all and expects the spotlight to follow.

### A placed question lost its ✎ (v9.5.0)

- **Symptom.** Once every question became editable, some still had no ✎:
  "What's the difference between DQN and SAC?", typed in the bar, sat
  uneditable between editable ones.
- **Root cause.** Editing is gated on `ChatMsg.typed`, a stamp the bar sets
  so that button messages and quoted passages stay uneditable. The router's
  path (`placeOrHere` → `askAt`) built its own request and never passed
  the stamp, and nor did a lecture placed on another view or "Ask from …
  instead". While only the latest question was editable this hid: most
  latest questions came straight from the bar.
- **Fix.** `teacher/Teacher`: the placed request sets `typed: true` (only
  the bar's typed messages are placed), and the re-asks carry the
  original's stamp. Saved questions placed before the fix have only
  `placedFrom` to show for it, which only the router sets, so `typed ||
  placedFrom` makes them editable too.
- **Lesson / guard.** A positive stamp is safe by default (a new button is
  uneditable without opting out) but every path that sends on the reader's
  behalf has to carry it. `test/teacher/crossView.test.tsx`'s placing tests
  assert the stamp; `Teacher.test.tsx` covers a saved placed question.

### A finished answer's steps flashed open on the next question (v9.5.0)

- **Symptom.** Sending a question in a chat with history opened the
  previous answer's "N steps" as "Working" for a moment, then folded it
  again as the new answer began.
- **Root cause.** `Teacher` marked the chat's *last* turn as the working
  one whenever the bar was busy. But the bar is busy before the new turns
  exist, while the router places the question (a server round trip), so
  the last turn then was the previous, finished answer.
- **Fix.** `isLive` in `teacher/Teacher`: working means last *and* still
  `unfinished` (which `turnStarted` sets on every live answer) and not
  failed.
- **Lesson / guard.** "Busy" and "this turn is the one being answered" are
  different facts; derive the second from the turn itself.
  `test/teacher/crossView.test.tsx` holds the router pending and checks
  the earlier answer stays folded.

### A question asked in a chat started from the dock vanished (v9.3.0)

- **Symptom.** After deleting the last chat from the dock beside a paper, a
  question asked in the new empty chat sent nothing and showed nothing.
- **Root cause.** A chat's transcript conversation was created only when the
  chat was *opened* (`threadActivated`) or its exploration loaded
  (`explorationOpened`). Deleting the last chat from the dock adds its
  replacement while the paper stays on screen, so it was never opened and
  never got one. The Citation Graph dock's `ask` doesn't create the
  conversation first, unlike the other views' `streamAnswer`, so its
  `turnStarted` was addressed to a key with no conversation and was dropped
  by design (`target` lets a late event from a deleted chat land nowhere).
  The dock's "＋ New chat" had the same hole, unnoticed.
- **Fix.** `transcript.ts` seeds an empty conversation on
  `generalChatAdded`: a chat has its conversation from the moment it exists.
- **Lesson / guard.** "Lands nowhere" is right for a deleted chat and silent
  data loss for a new one. Anything that creates a chat must give it its
  conversation in the same action, not count on navigation to. Guarded by
  the store test "gives a chat started beside a paper a conversation to write
  to", which fails without the fix.

### Closing a chat-bar picker sent the half-typed question (v9.1.1)

- **Symptom.** With text typed in the docked chat bar, changing the 📚
  Library filters and closing the popover sent the message without Enter,
  and the bar came back empty.
- **Root cause.** The docked bar's pickers render *inside* the composer's
  `<form>` (v8.28.0 moved 📚 into the bar), and the popover's **All**,
  **None** and **✕** were `<button>`s with no `type`, which inside a form
  defaults to `submit`. Each click submitted the form, `onAsk` sent the
  question, and the send cleared the input. The triggers were already
  `type="button"`, which is why opening a picker was safe and closing it
  wasn't. The model picker's ✕ had the same hole. On the landing chat the
  pickers sit beneath the form, so it never showed there.
- **Fix.** Every untyped `<button>` in the frontend (44 across 12 files) got
  `type="button"`; neither form had a button relying on the default.
- **Lesson / guard.** Whether a button is in a form is decided by whoever
  renders the component, not whoever writes it, so the type can't be left to
  context. oxlint's `react/button-has-type` is now an error over `src/` and
  `test/`, and `test/teacher/ScopePicker.test.tsx` mounts the picker inside a
  form and clicks every control without a submit.

### One paper's unopenable PDF hid every later paper's (v9.1.0)

- **Symptom.** A paper not on arXiv showed *Not on arXiv: … no open-access
  PDF could be opened*, though Semantic Scholar had its PDF link and the log
  showed the server downloading and serving it with a 200 earlier that day.
- **Root cause.** The Reader is mounted per `epoch`, not per paper, and its
  `pdfFailure` state was only cleared by switching views or retrying. Once
  any paper's PDF failed to open, every paper opened afterwards in the same
  Reader skipped `PdfView` altogether, so its PDF was never even requested.
  The log gave it away: later visits to the paper fetched `/document` and
  `/pdf-contents`, but never `/pdf`.
- **Fix.** `Reader.tsx` resets `pdfFailure` and `pdfInfo` when the paper
  changes, beside the zoom reset that was already there.
- **Lesson / guard.** State that describes *one paper* in a component that
  outlives the paper must reset on the paper's change. When the server says
  it served something the UI says it couldn't get, check whether the UI ever
  asked. Guarded by the Reader test "opens the next paper's PDF after one
  that wouldn't open", which hands the *same* Reader a new thread (swapping
  the component would remount it and hide the bug, as the test's first draft
  did).

### The citation slider hid papers added after the build (v8.52.0)

- **Symptom.** "Show in Citation Graph" from Peer Reviews opened a citing
  paper's detail panel on SAC's graph, but the paper was nowhere on the
  canvas, though it had been added to the graph and selected.
- **Root cause.** The citation slider's resting position wasn't "off". At
  rest, `citationThreshold(0, …)` returns the *built* graph's least-cited
  neighbour, so the floor sat wherever the build's cut (the budget and tau
  rules) left it, well above that 4-citation citer. Anything added after the
  build with fewer citations than every neighbour was filtered by a slider
  nobody had touched; the detail panel opened because selection doesn't go
  through the filter. Low-cited papers from an Expand hid the same way.
- **Fix.** `citationWindow` (`graph/model.ts`): a knob resting at its end
  bounds nothing, `[0, Infinity]`; a moved knob still bounds by the scale.
  The labels on the control keep showing the graph's own range.
- **Lesson / guard.** A filter's resting state must mean "no filter", not
  "the extremes of what was there when it was built": the data grows after
  the build. `test/graph/model.test.ts` pins the resting window.

### A Peer Reviews card from the wrong source, cached for a month (v8.52.0)

- **Symptom.** SAC's card quoted papers with 0–5 citations, though the
  corpus only keeps sentences from citers with 50+.
- **Root cause.** The card was first opened at 20:34, while the contexts
  table was still being built (complete at 20:48). The corpus path
  correctly declined a half-built table and the card fell back to S2 live,
  the newest ~1,000 citers. That's right for the moment, but the result was
  cached like any card, for a month, so the stopgap outlived the gap.
- **Fix.** `services/reviews`: a cached `live` card lasts a day at most
  (`LIVE_CACHE_SECONDS`), and is gathered again as soon as the corpus can
  answer for the paper (a ~1s check, on opening a cached live card only).
- **Lesson / guard.** Cache a fallback for as long as the fallback is the
  best answer, not as long as the real answer would be good for.
  `test_a_cached_live_card_gives_way_once_the_corpus_can_answer` and
  `test_a_live_card_is_kept_a_day_at_most`.

### The Reader's box tests failed only under a loaded machine (v8.50.0)

- **Symptom.** Reader tests that open the box's menu failed now and then in
  a full `uv run nox`, never alone, never the same test twice; probably the
  unexplained flake seen around v8.45.0.
- **Root cause.** They waited for the menu with `findByRole`. A role query
  walks the whole DOM and computes each element's accessible role and
  name, and the Reader renders a whole paper. Under parallel test runs one
  query could take most of `findBy`'s one-second wait, so a few retries
  ran past it although the menu had long since appeared.
- **Fix.** The box tests find the menu by its selector (`boxMenu()` in
  `Reader.test.tsx`), which is instant on any DOM size. Four stress runs
  of the suite in parallel passed.
- **Lesson / guard.** Over a large rendered document, query by selector or
  scope the role query to a small container (`within`); a role query's
  cost grows with the page, and the timeout doesn't.

### The Reader's scrolls stopped short, by up to 1,000px (v8.49.0)

- **Symptom.** Jumps in the Reader's text (a contents entry, a citation's
  Reference ↓, a lit passage) "often stop short" (Patrick). On Attention, a
  jump from the top to the Conclusion left its heading 1,024px down the
  pane instead of 24.
- **Root cause.** Figure images load lazily, and the CSS sized each by its
  loaded image (`width`/`height: auto`, up to 520px tall), overriding the
  width and height the document declares. Until loaded, a figure was its
  bare 20px mat. A smooth scroll fixes its destination when it starts;
  each figure it passed then loaded and grew, pushing the target down
  after the destination was fixed.
- **Fix.** `reservedSize` (`ReaderBody`) sets each figure's final box from
  its declared size, with `aspect-ratio` for a narrower column; and every
  Reader scroll goes through `glide` (`reader/glide.ts`), which measures
  the target again once the scroll settles and corrects up to three times,
  letting go if the reader scrolls.
- **Lesson / guard.** A lazy image must reserve its space, or everything
  computed from positions below it is wrong until it loads; and a scroll
  aimed at content that can move should check where it landed.
  `test/reader/glide.test.ts` moves a target mid-glide; the size fix was
  measured live (jsdom lays nothing out).

### Arriving in the PDF lit the passage but left the reader at the top (v8.48.0, pre-release)

- **Symptom.** With a passage lit, switching from the text to the PDF lit
  the right box (equation (6), page 5) but the pane stayed on page 1.
  Clicking the answer afterwards scrolled there fine.
- **Root cause.** A freshly opened PDF view sizes its pages at once, then
  fits them to the pane's width a moment later. `scrollToPlace` landed in
  between, and PdfView, which keeps the page in view across a change of
  scale, put the pane back where it had been: the top.
- **Fix.** `scrollToPlace` lands only once the page's scale has held for
  250ms (`SCALE_SETTLED`), giving up waiting after ~5s.
- **Lesson / guard.** Two pieces of code that each "keep the reader's place"
  will fight over it on arrival; the later one wins. Reproduced only live,
  since jsdom lays nothing out; the Reader test waits for the scroll.

### A narrowed window left the margin notes over their headings (v8.46.0)

- **Symptom.** Shrinking the window in the text view put a section's
  Knowledge Graph note on top of its heading: "Builds on" and the first
  concept drawn across "3.1 Notation".
- **Root cause.** In a wide pane `layOut` (`useMarginNotes`) lifts each
  margin note with an inline `translate` so "Builds on" sits level with its
  heading. Narrowed, the CSS returns the note to the flow under its heading,
  but `layOut` only ever touched notes still in the margin, so the last lift
  stayed on the inline style and carried the note up over the heading.
- **Fix.** `layOut` clears the shift (`translate`, `data-pushed`) from every
  note that isn't in the margin.
- **Lesson / guard.** Inline styles set for one layout outlive a media or
  container query that switches to another; whatever sets them must also
  unset them. `useMarginNotes.test.ts` checks a note back under its heading
  sheds its lift.

### A drag in the PDF view selected the wrong stretch of the page (v8.45.0)

- **Symptom.** Highlighting in the PDF view often selected something other
  than what was dragged over: a stretch higher up the column, or part of the
  other column. Patrick: "very noisy". Worst when letting go between words
  or at a line's end.
- **Root cause.** Over a gap between pdf.js's text spans, the pointer is on
  the text layer itself, and Chrome ends the selection there, at a *child
  index* of the layer, which in the PDF's written order sits mid-column.
  Reproduced in the browser: the selection's focus was the `.textLayer` at
  child 53. pdf.js's own viewer guards against this (`TextLayerBuilder`'s
  `endOfContent`: an unselectable sheet spread under the words while a drag
  is on), but we use the bare `TextLayer` and had copied only the CSS
  "selection needs", leaving out the sheet and the spans' `z-index: 1` and
  `user-select: text` it relies on.
- **Fix.** `reader.css` has the guard's CSS; `PdfView` adds the sheet once a
  page's text is drawn and the `selecting` class from mousedown to pointerup.
  The passage itself no longer trusts the browser's selection either: only
  where the drag began and ended is sent, and the server reads the words
  between in reading order (`services/pdf/passages.py`).
- **Lesson / guard.** When taking part of a library's component, read what
  its full version does around it, not just its stylesheet. And test a
  drag by hand: the browser extension's synthetic drag selected differently
  from a real one, so it couldn't confirm the fix, only a Range built in
  code could.

### A highlight across two columns reached the assistant as two lines (v8.45.0, pre-release)

- **Symptom.** A passage highlighted from the foot of one PDF column into the
  next went to the assistant as its first line and its last, and its answer
  lit only those ("bits and pieces").
- **Root cause.** The first places build sent the selection's rectangles and
  kept those between the heights the drag began and ended at, to drop stray
  glyphs. In one column that's the passage; across two, everything between
  those heights in the *other* column is outside the band.
- **Fix.** Send the drag's two ends and take the words between them in the
  PDF's reading order (`passage_between`), so columns and pages follow as
  they're read. `test_passages.py` reads a drag across a page whole.
- **Lesson / guard.** A filter on screen geometry assumes a layout; reading
  order is the thing a PDF actually knows.

### The Reader's contents fold lagged, worst in the PDF view (v8.40.0)

- **Symptom.** Folding or unfolding the Reader's contents panel stuttered,
  in the text view a little and in the PDF view badly.
- **Root cause.** The slide animated the panel's `margin-left`, so the
  reading pane changed width on every frame. In the text view that re-laid
  out and repainted the whole paper, KaTeX included, each frame. In the PDF
  view it was worse: a `ResizeObserver` turned every new width into a new
  page scale, and every drawn page redrew its canvas and rebuilt its text
  layer, sixty times a second.
- **Fix.** The fold moves by transform: the layout changes once at the
  start and the pane's contents glide by `translate` (`reader.css`,
  `.glide-*`). The PDF pages follow the width only once it has held for
  200ms, and keep the reader's place when they rescale (`PdfView.tsx`).
- **Lesson / guard.** Don't animate a layout property around a heavy
  document. Animate a transform and change the layout once, and debounce
  anything that redraws on resize.

### Releases kept publishing while CI on `main` was red (v8.38.1)

- **Symptom.** CI on `main` failed for v8.36.1, v8.36.2 and v8.37.0 (v8.36.3's
  run was cancelled), every time the same way: Trivy found a HIGH CVE
  (CVE-2026-112940) in `filelock` 3.29.4. Those releases, and v8.38.0 after
  them, published regardless. Noticed only when a doc-only commit's CI
  failed too, on 2026-10-24.
- **Root cause.** Two gaps that each looked covered. The local gate passed
  because Trivy refreshes its vulnerability database at most daily
  (`NextUpdate`) and the CVE landed after the last local download, while CI
  downloads a fresh one each run. And `release.yml` runs on the tag alone, so
  nothing stops a publish while `ci.yml` is red; nobody checked `main`'s CI
  after merging.
- **Fix.** `filelock` upgraded to 4.2.4 (`uv lock --upgrade-package
  filelock`). The scan went green locally after `trivy fs --download-db-only`.
- **Lesson / guard.** After pushing to `main`, read its CI (`gh run list
  --workflow ci.yml`) before calling a release done, and refresh Trivy's
  database before a release's local gate. Making the release wait on a green
  CI run is the structural fix; it's a proposal, not done.

### A highlighted equation lost its highlight the moment the menu appeared (v8.38.0)

- **Symptom.** Select an equation in the Reader and the Explain · Simplify ·
  Chat pill opened, and the assistant got the right text, but the equation
  showed no highlight at all. Plain text kept its highlight.
- **Root cause.** Showing the pill re-renders the Reader, and React 19
  re-applies `dangerouslySetInnerHTML` when an element re-renders, replacing
  every node inside even when the HTML string is identical. Every KaTeX
  formula is one such span (`notation/MathText`'s `MathSpan`): reproduced
  live, 168 formula subtrees swapped per render. A selection whose nodes are
  removed collapses, after the pill had already read it. React keeps text
  nodes, which is why plain text was fine.
- **Fix.** `MathSpan` is `memo`'d on its LaTeX, so a formula renders once and
  keeps its DOM. Two earlier fixes guessed wrong (a range "anchored in the
  hidden MathML", then snapping a selection to the whole formula); the
  second also made part of an equation unselectable, and both were removed.
- **Lesson / guard.** Reproduce a selection or rendering bug in the real
  browser before theorizing: jsdom has no layout and no selection painting.
  `test/notation/MathText.test.tsx` fails without the memo (a re-render must
  leave a formula's `.katex` node in place).

### An enlarged figure slid under the docked assistant (v8.38.0)

- **Symptom.** Enlarging a figure in the Reader covered the explorer rail
  but was cut off by the Reader Assistant beside it. The graphs had the same
  shape beside their assistants.
- **Root cause.** The lightbox was `position: fixed` but rendered inside the
  tool, whose surface is its own stacking layer: it painted over what came
  before the tool in the DOM (the rail) and under what came after (a docked
  assistant).
- **Fix.** The shell renders an empty `.figure-layer` over its middle (the
  tool surface, or the whole body in General) and provides it through
  `FigureLayerContext`; `Lightbox` portals into it, whoever opened it. An
  enlarged figure covers the middle only (Patrick's rule), so an assistant
  explaining it stays readable beside it.
- **Lesson / guard.** An overlay that must escape its opener belongs in a
  portal, not a `position: fixed` it can't trust. `test/figures/Lightbox.test.tsx`.

### The figure proxy served whatever ar5iv sent, as ar5iv sent it (v8.37.0)

- **Symptom.** None seen. Found while adding SVG figures for the Reader:
  `/api/figure_proxy` relays any ar5iv URL with the upstream content type, so
  it would serve an SVG, or an ar5iv HTML page, as a live document on our own
  origin.
- **Root cause.** The proxy was built for PNG thumbnails inside `<img>`, where
  nothing runs. Its SSRF allowlist limits *where* it fetches from, not *what*
  it hands back, and SVGs are author-supplied files.
- **Fix.** Every proxied response carries `Content-Security-Policy:
  default-src 'none'; style-src 'unsafe-inline'; sandbox` and
  `X-Content-Type-Options: nosniff` (`routes/graph.py`). Inside `<img>`
  nothing changes; opened directly, nothing can run.
- **Lesson / guard.** A same-origin proxy is our origin speaking: allowlist
  the source *and* defang the response. `test_figure_proxy_is_locked_to_ar5iv`
  asserts both headers.

### The Papers ＋ draft was taken by the chat being left (v8.32.1)

- **Symptom.** The rail's Papers ＋ should open a new chat with `@` typed and
  the paper search open. From a General chat, the first click opened an empty
  chat; a second click worked.
- **Root cause.** `newGeneralChat` calls `requestDraft('@')` *before*
  `activateThread`, so the composer still on screen hears the draft event
  first. When that composer was a General chat's, it took the draft, and the
  thread switch then remounted the composer (`Teacher` is keyed by epoch),
  discarding it. A second click found the new chat empty and reused it, so
  nothing remounted and the composer on screen kept the `@`.
- **Fix.** A draft carries the chat it is for (`requestDraft(text,
  chatKey)`), and `takeDraft(chatKey)` hands it only to that chat's composer,
  which reads its key from `transcript.activeKey` and retries when it changes.
- **Lesson / guard.** A one-shot handoff across a remount has two listeners,
  the leaving one and the arriving one, so it needs an address.
  `Teacher.test.tsx`'s "the General chat being left leaves a draft for the new
  chat" and `SideBar.test.tsx`'s Papers ＋ test both fail on an unaddressed
  draft.

### Every Wikipedia image was dropped as page furniture (v8.24.0, pre-release)

- **Symptom.** Lesson images almost never came from the web, though the web
  scout kept returning Wikipedia articles whose figures were exactly right
  (the KL divergence article's two densities, the MDP state diagram). A
  probe found 0 images on either article.
- **Root cause.** `integrations/web/images.py` drops page furniture by
  matching words like `logo`, `icon` and `thumbnail` against an image's
  address, and matched the **whole URL**. Wikipedia's figures are served as
  `…/500px-Markov_Decision_Process.svg.png?utm_source=…&utm_content=thumbnail`,
  so the query string's tracking tag marked every one of them as furniture.
  Nothing failed: the page just "had no figures".
- **Fix.** The furniture pattern is matched against the URL's **path** only.
  Along the way the scraper also learned to take a `srcset`'s largest size
  (and a `<picture>`'s `<source>`s) before `src`, which is often a
  thumbnail under the 200px minimum, and to read backslashes in an address
  as slashes; and the tutor now reads Wikipedia directly through its search
  and REST APIs rather than only when the scout happens to return it.
- **Lesson / guard.** A filter on URLs should look at the part that names the
  resource, not at tracking parameters anyone can append.
  `test/curious_astronaut/integrations/web/test_images.py` keeps a figure
  whose query says `thumbnail`, and drops one whose path says `logo`.

### A synthesis blanked the Knowledge Graph down to the paper (v8.23.0, pre-release)

- **Symptom.** Sometimes, right after "◆ Synthesize", the 2D Knowledge
  Graph showed one dimmed disc on an empty canvas; a reload brought the
  course back. No error, nothing in the console.
- **Root cause.** NaN positions, from three innocent pieces. `useGraphData`
  starts a new item beside its anchor and gave it a `z` even in 2D. d3's
  centring force then averaged `z` over every node and subtracted it, so
  every node with no `z` got `undefined − mean = NaN`. Nothing in 2D read
  `z` until the new `hierarchyForce`, which used it whenever it wasn't
  `undefined`, NaN included, and so spread NaN into every `x` and `y`. The
  canvas skips NaN discs, and the camera fit the one node left. It struck
  "sometimes" because only a new item placed beside an existing one sets a
  `z`, which a synthesis always is.
- **Fix.** A 2D node never gets a `z` (`look.ts`, `useGraphData`), and
  `hierarchyForce` reads `z` only when it is finite (`hasZ`).
- **Lesson / guard.** Found in the browser by trapping NaN writes on the
  live node objects (a property setter logging the stack), after a headless
  simulation without the centring force failed to reproduce it. Tests:
  `KnowledgeGraph.test.tsx` checks that a new 2D node has no `z` and that a
  NaN `z` never reaches `vx`/`vy`.

### Opening any thread blanked the screen (v8.19.0, pre-release)

- **Symptom.** Clicking a thread in the sidebar left the whole app blank,
  for every graph, right after a polish round on the links between papers.
- **Root cause.** A render loop. `usePaperLinks` returned `on ? links : []`,
  so while the links were off (the default) every render got a *new* empty
  array. `GraphExplorer`'s `view` memo had just started depending on that
  list; a new view republished the visible ids to the store, the store
  re-rendered the explorer, and React gave up and unmounted the tree.
- **Fix.** One shared `NO_LINKS` constant returned while off
  (`graph/hooks/usePaperLinks.ts`), so the memo sees the same list each
  render.
- **Lesson / guard.** A hook whose result feeds a memo must keep its empty
  value's identity stable; a fresh `[]` or `{}` per render is a loop waiting
  for a dependency. `usePaperLinks.test` asserts the off value is the same
  array across re-renders; it failed before the fix. No test renders the
  whole explorer, which is how this got as far as the browser.


### One S2 paper, two ids: expansions drew duplicates (v8.18.0, pre-release)

- **Symptom.** Expanding a citation on an S2 graph brought in references
  that hung off the seed instead of the expanded paper, some with no edges
  at all, and the same paper appeared two or three times (Double Q-Learning
  as a green citer and twice more as blue "references").
- **Root cause.** Two id schemes on one graph. The offline citations corpus
  knows papers only by `CorpusId:<n>`, so the seed's corpus-built citers
  wore those ids, while the seed, its references and every expansion came
  from the live API as 40-hex paperIds. An expansion compared hex ids
  against corpus ids, never matched a paper already drawn, and re-added it.
  Worse, a paper's id changed whenever a rebuild switched between the
  corpus and the live API, so saved expansions pointed at ids the rebuilt
  graph no longer had; their edges were dropped and their papers floated
  loose. Found by reading the live store in Chrome, not by any test.
- **Fix.** `semantic_scholar/nodes.py`'s `canonical_id`: every live S2 node
  takes `CorpusId:<n>` when S2 knows it, the hex id only as a fallback.
  Cache keys that hold node ids were bumped (`graph:v4`, `expand:v5`,
  `search:v2`, `papername:v2`). The frontend also stops drawing a discovery
  whose every edge points off the canvas (`useDiscovery`), so a stranded
  save can't float loose again.
- **Lesson / guard.** Two data paths feeding one graph must agree on
  identity, or every "is it already here?" check silently fails.
  `test_nodes.py` pins the corpus-id rule; `useDiscovery.test` pins the
  stranded-discovery guard.


### The Knowledge Graph's 3D view crawled (v8.17.0, pre-release)

- **Symptom.** 3D looked right but was "incredibly laggy" (Patrick), far
  worse than react-force-graph's own demos with many more nodes.
- **Root cause.** Two, both ours. (1) The outline ring round each sphere was
  an empty `three-spritetext` sprite with a rounded border, and its text
  height was set to 0.01 to hide the empty line. The library draws at
  `fontSize / textHeight` canvas pixels per world unit, so that was 9,000 px
  per unit: each node asked for a texture tens of thousands of pixels wide.
  (2) The node objects depended on the hovered node, so every hover rebuilt
  every label and ring in the scene.
- **Fix.** The ring's text height is half its diameter (about a 180 px
  texture, same look), and 3D keeps no hover state: it names every node
  anyway (`knowledge/KnowledgeGraph3D.tsx`).
- **Lesson / guard.** Any `SpriteText` sizing parameter is also a texture
  resolution; a tiny text height is a huge canvas. And a `nodeThreeObject`
  callback's dependencies decide how often the whole scene is rebuilt: keep
  pointer state out of them.

### The 3D view came up blank after switching from 2D (v8.17.0, pre-release)

- **Symptom.** Sometimes switching the Knowledge Graph from 2D to 3D showed
  an empty canvas.
- **Root cause.** The Fit button's counter lives in `KnowledgeNetwork` and
  survives the switch. Each view fitted whenever the counter was non-zero,
  including on mount, so a freshly mounted 3D view fitted its camera to
  nodes still bunched at their starting positions. The course then spread
  out around a camera parked inside it. It happened only once Fit had been
  pressed during the visit.
- **Fix.** `useFitButton` (`knowledge/look.ts`) acts only on a press made
  while the view is showing, never on the value it mounted with; 3D also
  gained the 2D view's one-shot fit once the layout settles.
- **Lesson / guard.** A counter used as a "do it now" signal must be
  compared against the value at mount. `test/knowledge/KnowledgeGraph.test.tsx`
  mounts with a non-zero signal and expects no fit until the next press.

### The Settings tour's spotlight missed every target (v8.16.0)

- **Symptom.** In Settings → ?, the bubble and spotlight pointed beside the
  controls they described rather than at them. Every target and stage still
  existed, so nothing had been renamed out from under the tour.
- **Root cause.** The settings modal mounts its `Tour` *inside* itself. Since
  v8.11.0 the modal enters with `modal-in`, which animates `transform` with
  fill mode `both`. An element in that state is a containing block for
  `position: fixed` descendants. The tour measures targets with
  `getBoundingClientRect` (viewport coordinates) but its fixed spotlight and
  bubble were then placed relative to the modal's corner, so everything
  landed offset by the modal's own position. The app's main tour renders
  outside any such ancestor, which is why only Settings broke.
- **Fix.** `Tour` renders through `createPortal(…, document.body)` wherever it
  is mounted, and its layers moved from z 60–62 to 70–72 so they sit above the
  modal (60) now that they share a stacking context with it.
- **Lesson / guard.** Anything `position: fixed` that places itself from
  viewport rects belongs in a portal: any ancestor animation that touches
  `transform` (or a `filter`, or `will-change`) silently re-anchors it. The
  motion pass that added `modal-in` couldn't have seen this from the modal's
  side.

### A new Knowledge Graph opened zoomed deep into its paper (v8.16.0)

- **Symptom.** Opening a fresh course, the camera sat far inside the gold
  paper node; the concepts arrived around a view nobody could read until a
  manual Fit.
- **Root cause.** A new course starts as one node and expands its paper
  automatically. The force simulation settles (140 ticks) long before the
  tutor's breakdown returns, and `onEngineStop`'s one-shot `zoomToFit` fit a
  bounding box of a single disc, which zooms to the engine's maximum. The
  latch was then spent, so the course grew around that camera.
- **Fix.** The one-shot fit (and the Fit button) skip a graph with fewer than
  two nodes; the concepts' arrival reheats the simulation, which stops again
  and fits then (`knowledge/KnowledgeGraph.tsx`).
- **Lesson / guard.** A "fit once when the layout settles" latch must not fire
  on a placeholder state. `test/knowledge/KnowledgeGraph.test.tsx` stops the
  engine on the lone paper and expects no fit, then one fit after the
  concepts.

### Every streamed answer after a one-shot agent call died once the SDK was upgraded (v8.14.1, pre-release)

- **Symptom.** Found by the live check before releasing the `pydantic-ai-slim`
  2.53 upgrade (for CVE-2026-107286). A tutor expansion worked, but the lesson
  streamed right after it raised `RuntimeError: <asyncio.locks.Event …> is
  bound to a different event loop`. The same sequence on the previous
  versions worked. The gate was green throughout: every test fakes the model,
  so no test ran two real calls on one HTTP client.
- **Root cause.** Two ways of running an agent were in use. Streams went
  through `streams.drive` on the one shared background loop. Seven one-shot
  calls (the tutor's expansion, the summarizer's TL;DR, titles, paper names
  and thread summaries, and both router calls) used `Agent.run_sync`, which
  runs on a loop of its own. All of them share one Anthropic `AsyncClient`.
  The pinned SDK (anthropic 0.x) tolerated its connection pool being touched
  from two loops. The upgrade (anthropic 1.x, which the CVE fix requires)
  doesn't: a connection opened under `run_sync`'s loop holds locks bound to
  that loop, and the next stream on the shared loop trips over them. In the
  app that meant every Knowledge Graph lesson after its expansion, and any
  lecture or answer after a TL;DR or the router's call.
- **Fix.** All seven calls became `streams.run(agent.run(...))`, which is the
  documented way to get a one-shot result on the shared loop; its docstring
  already said a second loop "gets a pool it cannot reuse". Checked against
  the live API: expansion, lesson with a citation, TL;DR, title, another
  lesson, and the router, interleaved in one process.
- **Lesson / guard.** `test/curious_astronaut/agents/test_streams.py`'s
  `test_no_agent_runs_off_the_shared_loop` fails on any `.run_sync(` under
  `agents/`. More broadly, a dependency upgrade that crosses a **major
  version of the HTTP SDK** needs a live check of two real calls in one
  process. A green gate can't see this, because no test shares a real client.

### General stuck on "Opening paper…" after a paper opened from it (v8.13.0, pre-release)

- **Symptom.** Open a paper from General (it lands on its new card home),
  then click back to General: the landing chat sits under an "Opening
  paper…" spinner that never clears, though no paper is being opened.
  Patrick: *"there should never be a paper opening for this thread."*
- **Root cause.** `openPaper` marks its lookup in flight with
  `workspace.openRequestId`, and creates the new thread with
  `threadActivated` *while the thunk is still pending*. Thread activation
  **parks the outgoing workspace whole**, so General was parked with the
  live request id in it. The thunk's `fulfilled` cleared the marker on the
  *new* thread's workspace. On the way back, `workspaceForThread` restored
  General's parked copy, request id and all, and nothing was left running
  to clear it.
- **Fix.** `workspaceForThread` drops in-flight markers when it restores a
  parked workspace (`openRequestId: undefined`, next to the existing
  `loading: false`) — `frontend/src/store/workspace.ts`.
- **Lesson / guard.** A parked workspace is a snapshot of a moment, often
  taken *by* the navigation that is leaving it, so request-scoped state
  must never come back with it. Any new in-flight field on `WorkspaceState`
  needs the same reset. Guarded by `threads.test.ts`'s "never parks an
  in-flight paper open with the thread it left", which failed before the
  fix.

### The data-source picker needed two clicks to open (v8.8.0)

- **Symptom.** With the rail expanded, the first click on the data-source row
  only highlighted it — and wiped its ⌄ caret — without opening the list; a
  second click opened it. Patrick's report: *"it simply highlights and doesn't
  open a dropdown … I have to click on it again."*
- **Root cause.** Two, stacked. The row is a `<label>` wrapping a native
  `<select>`, and the select sat in flow at **its own text height**: the
  cylinder icon, the space above and below the name, and the caret area (where
  people aim) were all the *label*. **Clicking a label focuses its control but
  never opens a select**, so the first click focused, and only a click that
  happened to land on the text line opened the list. Separately, the caret was
  the row's `background-image`, and the hover and `:focus-visible` highlights
  set the `background` *shorthand* — which resets the image — so the focus
  from that first click erased the caret. (Chrome counts a mouse-focused
  select as `:focus-visible`, so a plain click triggered it.)
- **Fix.** `shell/shell.css`: the select is absolutely positioned over the
  **whole** row (`inset: 0`), padded so its text sits on the label column
  exactly as before; the caret moved to a `::after` layer no background rule
  can touch.
- **Lesson / guard.** A native control "dressed as" a row has to *be* the row,
  not sit inside one — a label's activation behaviour differs from the
  control's own. And never put content in `background-image` on an element
  whose state styles set the `background` shorthand. The CSS comments at both
  rules say why, so neither gets "simplified" back.

### A tag could not deploy to an environment whose rules named a branch (v8.3.0)

- **Symptom.** The v8.2.0 release run failed at its first publish step with
  *"Tag "v8.2.0" is not allowed to deploy to testpypi due to environment
  protection rules"* and *"The deployment was rejected or didn't satisfy other
  protection rules."* The identical pipeline, dispatched manually from `main`
  minutes earlier, had succeeded and uploaded to TestPyPI — so the workflow, the
  trusted-publisher config and the artifacts were all demonstrably fine.
- **Root cause.** A GitHub environment's *deployment branches and tags* policy
  had been set to permit `main`. **A tag is not a branch ref**, so `v8.2.0`
  matched no rule and the job was refused before it ran. Because the `pypi` job
  declares `needs: testpypi`, a refusal on the rehearsal took the real upload
  down with it — correct behavior, but it means one mis-scoped rule fails the
  whole release. The trap is that the two triggers this workflow supports run on
  *different kinds of ref*: the manual dispatch runs on a branch, and the
  release runs on a tag, so an environment used by both needs a rule for each.
  It bit twice in one afternoon — first with the rule pointing at a `test`
  branch, then at `main` — which is what proves it is a shape people get wrong
  rather than a one-off slip.
- **Fix.** Both environments carry an explicit **tag rule `v*`**. `testpypi` has
  that plus branch `main`, since it serves both triggers. `pypi` has the tag
  rule *only*, deliberately: nothing but a tag should reach PyPI. The workflow's
  `if: github.ref_type == 'tag'` on the `pypi` job now agrees with the
  environment rule, and CLAUDE.md records that the two must be changed together.
- **Lesson / guard.** **An environment protection rule is part of the release
  path, and it lives outside the repo where nothing reviews it.** No test, lint
  or type check can see it; it is invisible in a diff; and it fails *only* on
  the real trigger, which is the one path you cannot rehearse — the manual
  rehearsal passed precisely because it ran on a branch. So when a pipeline has
  more than one trigger, enumerate the **ref type** each one produces and
  confirm every environment admits all of them. And prefer the cheap failure:
  this cost nothing because the irreversible job sat behind the one that broke.

### The security session reported findings and then passed anyway (v8.2.0)

- **Symptom.** `uv run nox` printed
  `anyio CVE-2026-63374 CRITICAL fixed 4.14.1 → 4.14.2` in the middle of the
  security scan, then finished with `security: success` and an overall green
  gate. The CRITICAL was reported three times across three separate runs, by
  three separate green gates, and shipped in v8.1.0 and v8.2.0 regardless.
- **Root cause.** `noxfile.py` ran `trivy fs --scanners vuln,secret .` with no
  `--exit-code`. Trivy's default exit status is **0 whether or not it finds
  anything** — the flag is opt-in. So the session's success meant only "trivy
  ran to completion," which is not what "the security session passed" reads
  like at a glance, and not what anyone summarising the gate assumes. The
  reason it went unnoticed for so long is subtler: the scan is *verbose* and
  ends with a secret-detector hit on the local gitignored `config.json`, so
  there was always alarming-looking output in a passing run, which trained
  everyone reading it to skim.
- **Fix.** Split into two runs with opposite policies (v8.2.0).
  Vulnerabilities: `--exit-code 1 --severity HIGH,CRITICAL`, so a CVE at that
  bar fails the gate; MEDIUM and LOW still print. Secrets: report-only, but
  `--skip-files config.json --skip-files .env`, because both are gitignored and
  *meant* to hold live keys — failing on them would make the gate permanently
  red on every machine that has run the app, and the thing actually worth
  catching is a key in a **tracked** file. `anyio` went to 4.15.1 in the same
  change.
- **Lesson / guard.** **A check that cannot fail is documentation, not a gate**
  — and the way to tell the difference is to make it fail on purpose once. The
  exit code was verified by re-running the scan with the bar lowered to MEDIUM
  and confirming it returned 1, rather than trusting that the flag did what the
  docs say. Two habits follow. When a tool is wired into the gate, check its
  **default exit behavior** explicitly; "it printed a warning" and "it failed"
  are different, and only one of them stops a release. And when a passing run
  routinely prints scary output, treat that as a bug in the gate rather than
  noise to learn around, because it is what makes a real finding invisible.
  Corollary for reporting: **don't summarise a gate by its session statuses
  alone** — that is exactly how a CRITICAL got called "all five sessions green."

### An installed copy anchored its paths off the end of its own layout (v8.1.0)

- **Symptom.** Every test passed, the app ran fine, and then a non-editable
  `pip install .` into a clean venv died on startup with
  `FileNotFoundError: …/lib/python3.14/config.example.json`. Nothing was wrong
  with the file — the path it was looking in has never existed in any layout.
- **Root cause.** `PROJECT_ROOT` was `Path(__file__).resolve().parents[2]`.
  From `src/curious_astronaut/config.py` that is the repo root, which is
  correct and is the only layout any test ever exercised. From
  `…/site-packages/curious_astronaut/config.py` the same three steps land on
  `lib/python3.14/` — a real directory, so nothing raised until something
  actually tried to read a file out of it. The deeper mistake was conflating
  two different things under one root: **writable state** (`config.json`,
  `data/`, the log) and **shipped assets** (`config.example.json`). The repo
  root happens to hold both, which is exactly why the conflation survived so
  long; site-packages can hold neither, since it is read-only by convention and
  wiped on upgrade. The same `parents[…]` reasoning was independently repeated
  in `app.py` for `frontend/dist`.
- **Fix.** `config.py` detects a source checkout explicitly — `CHECKOUT_ROOT`
  requires **both** a `pyproject.toml` and a `src/` dir at the candidate root,
  so an installed layout can't accidentally satisfy it and a stray
  `pyproject.toml` somewhere up the tree can't either. `PROJECT_ROOT` is that
  root when it exists and a `platformdirs` per-user data dir otherwise; asset
  lookups go through `PACKAGE_DIR` instead, and `config.example.json` is
  force-included into the wheel. `load_settings` also `mkdir(parents=True)`s
  before writing the first `config.json`, which the repo-root anchor had never
  needed. An editable install still reads as a checkout, so development paths
  are unchanged.
- **Lesson / guard.** **A relative path out of `__file__` encodes an assumption
  about the install layout, and a test suite that runs from the checkout can
  only ever verify one of them.** When a path is computed by counting parents,
  say out loud which layouts it is valid in — and separate *state* from *assets*
  at that moment, because the repo root masks the distinction. Guarded by
  `test/test_packaging.py`, which asserts the both-markers rule and the wheel's
  force-include wiring; the real guard, though, is the habit the fix came from:
  **install the wheel into a clean venv and start the app.** Two further traps
  only appeared that way — `uv build` builds the wheel *from the sdist*, so an
  sdist exclusion silently emptied the wheel's frontend, and hatchling *fails
  the build* on a missing `force-include` source, which would have broken
  `uv sync` on any fresh clone (hence `hatch_build.py`).

### Our User-Agent pointed at a repo that had not existed for two months (v8.0.0)

- **Symptom.** None visible — which is the point. Every outbound request to
  arXiv, OpenAlex and the PDF fetcher identified itself as
  `curious-astronaut/1.1 (https://github.com/patrickjames0132/arxiv-digest)`
  long after the repo stopped being called `arxiv-digest`. Nothing broke,
  nothing logged, and no test asserted on it. It was found only because the
  v8.0.0 rebrand grepped for every occurrence of the old names.
- **Root cause.** The 2026-07-17 rename (`arxiv-digest` → `atlas`) updated
  imports, paths and prose, but the repo URL lived **inside a string literal**,
  in four separate modules (`integrations/arxiv/categories.py`,
  `integrations/arxiv/client.py`, `integrations/openalex/client.py`,
  `services/pdf/fetch.py`). A rename sweep driven by identifiers and file paths
  never sees those — they are opaque text to every tool that would otherwise
  catch a stale name, from the type checker to the linter. GitHub's redirect
  then hid the consequence: the stale URL still resolved, so even a human
  clicking it saw the right repo.
- **Fix.** All four updated to the current repo URL in v8.0.0, and the rebrand
  sweep explicitly enumerated string-literal categories (User-Agent strings,
  log filenames, env-var names, localStorage keys) as their own pass rather
  than trusting an identifier-level rename.
- **Lesson / guard.** **A rename is not done when the code compiles.** Names
  leak into string literals that no tool validates: user agents, log paths,
  env vars, storage keys, URLs. When renaming, grep the *old* name
  case-insensitively across every tracked file and account for each hit
  individually — and treat a redirect (GitHub's, a DNS alias, a symlink) as a
  reason the staleness will stay invisible, not a reason it is harmless. The
  same sweep caught `ATLAS_SKIP_TORCH`, which had to stay in lockstep across
  CI and both setup scripts or the Linux CI sync would have silently pulled
  1 GB of CUDA packages.

### No current OpenAI model could run an agent at all (v7.28.1)

- **Symptom.** Point any agent at `openai:gpt-5.6-…` (or `gpt-6-…`) with a
  blank `base_url` and every run failed on the first request:
  `Function tools with reasoning_effort are not supported for gpt-5.6-luna
  in /v1/chat/completions. To use function tools, use /v1/responses or set
  reasoning_effort to 'none'.` Curious Astronaut never sets `reasoning_effort` anywhere,
  which is what made the message read like someone else's bug.
- **Root cause.** `agents/factory.py`'s `openai` arm built PydanticAI's
  `OpenAIChatModel`, i.e. the legacy chat-completions endpoint. We send no
  `reasoning_effort`, so OpenAI applies the model's default — on its current
  models that is reasoning *on* — and chat-completions refuses function tools
  in that state. Every Curious Astronaut agent is function tools (structured output is a
  tool call), so the arm could not drive a current OpenAI model at all. A
  second, silent loss hid behind the same choice: on chat-completions
  PydanticAI strips `WebSearchTool` from every model that isn't a
  `-search-preview` variant, so the web scout on OpenAI would have been
  prompted to search with no way to.
- **Fix.** The arm picks the wire API from `base_url`: blank (OpenAI proper)
  → `OpenAIResponsesModel` (`/v1/responses`, which accepts tools while
  reasoning and carries web search natively); anything else (Groq,
  OpenRouter, LM Studio, … — compatible servers that speak chat-completions
  and rarely implement Responses) → `OpenAIChatModel` as before. Forcing
  `reasoning_effort='none'` was rejected: it throws away what the model is
  for, and older models refuse `'none'`.
- **Lesson / guard.** "OpenAI-compatible" means chat-completions-compatible;
  OpenAI itself has moved on. `test_factory.py` pins both halves
  (`test_openai_proper_uses_the_responses_api`,
  `test_openai_compatible_servers_keep_chat_completions`). The follow-on
  symptom is a different animal: `Rate limit reached … tokens per min (TPM):
  Limit 10000` is OpenAI's no-payment-method tier, and a researcher request
  alone is ~6.6k tokens — see the vendor table in `docs/configuration.md`.

### A paper search was invisible to the model (v7.26.0)

- **Symptom.** A scout search in General, then from a graph thread
  `@thread[General] what other papers appeared in this search?` → *"I don't
  have any record of a prior search … the sibling thread doesn't have a
  summary yet."* The list was right there on screen. The same follow-up
  *inside* General would have failed the same way, and General never got a
  summary however much was searched in it.
- **Root cause.** `useDirectSearch.runSearch` opened its turn with
  `turnStarted` (which sets `unfinished: true` on the assistant message) and
  drove `answerSet`/`paperRefsSet`, but never dispatched `turnCompleted`. On
  screen nothing distinguishes an unfinished turn from a finished one; for
  the model, `teacher/history.ts`'s `conversationHistory` drops unfinished
  turns entirely — the rule that keeps an aborted answer out of history — so
  every scout result stayed unfinished forever and never reached a prompt:
  not as this thread's history, not as `@thread[…]` context, not as the
  summarizer's input.
- **Fix.** `dispatch(turnCompleted())` after the final `answerSet`, on
  success only (`frontend/src/search/useDirectSearch.ts`).
- **Lesson / guard.** A path that reuses the streamed-answer reducers has to
  reuse the *whole* sequence, including the terminal one; a turn that renders
  fine can still be a turn the model never sees. Guard:
  `frontend/test/search/useDirectSearch.test.ts` replays the dispatches
  through the real reducer and asserts the exchange is in
  `conversationHistory` (and that a broken run is not).

### The `@` lookup kept running on the question typed after a pick (v7.26.0)

- **Symptom.** Pick `@thread[General]` (or a paper), keep typing the
  question, and the dropdown reopens with *"All paper results · Searching
  Semantic Scholar"* on every keystroke — a provider lookup for *"thread[General]
  what are some of the other releat"*.
- **Root cause.** A mention deliberately has no closing delimiter (titles
  contain spaces, so `@attention is all you need` must be one mention), which
  means `activeMention` runs from the last `@` before the caret to the caret.
  After a pick the `@` at the start of the message is still the last `@`, so
  the whole sentence after it is the query. Pre-existing for paper picks
  since v7.18.0; noticed with threads because the bracketed text looks so
  obviously finished.
- **Fix.** A completed mention ends the mention: `activeMention` takes the
  draft's completed texts (the composer passes its resolved-mention keys) and
  an `@` opening one of them is not active; a closed `@thread[…]` ends itself
  by regex, its bracket being the delimiter a title lacks. Editing *inside* a
  completed title reopens it, since the text before the caret is then only a
  prefix (`frontend/src/mentions/parse.ts`).
- **Lesson / guard.** "No delimiter" needs a stated end condition somewhere,
  or the open end swallows the sentence. Guards in
  `frontend/test/mentions/parse.test.ts`: ends at a completed paper mention,
  ends at a closed thread reference, reopens inside a completed mention, and
  a later `@` after a completed one is its own mention.

### "OpenAlex requests are failing" — the seed was an S2 paperId (v7.22.2)

- **Symptom.** Switching the provider dropdown from S2 to OpenAlex on a graph
  seeded from a search pick failed the build every time; the log ended in
  `urllib.error.HTTPError: HTTP Error 400: Bad Request` with OpenAlex frames
  above it, so it read as OpenAlex being down.
- **Root cause.** Two layers. `switchProvider` re-seeded with `seedRef`
  verbatim, and after a search pick that is the picked node's own id — an S2
  paperId (`2ee37960…`, 40 hex), which OpenAlex has no notion of. Then
  `openalex.resolve_seed_work` took the hash for a bare arXiv id, missed the
  arXiv-DOI path, and fell back to `arxiv.get_title(hash)` — and **arXiv's
  export API answers a non-arXiv `id_list` with a 400**, not an empty feed. The
  400 came from arXiv, not OpenAlex; the switch had never worked for
  search-seeded graphs (the other direction did, by luck: OpenAlex node ids
  are `DOI:`/`ARXIV:`, which S2 reads).
- **Fix.** (1) `switchProvider` re-seeds by `graph.seed.arxiv_id` when the
  seed has one — the one reference both providers read natively. (2)
  `services/graph/build.py`'s `_traverse_openalex` recognises a bare S2
  paperId and spends one `s2.get_paper` call turning it into the arXiv id +
  title `openalex.resolve_work` reads (journal papers with no arXiv id). (3)
  `resolve_seed_work` only tries the arXiv-title fallback for a ref
  `arxiv.ID_RE` accepts in full; anything else is a clean `None`.
- **Lesson / guard.** A "provider X is failing" symptom deserves a look at the
  *request* before the provider: here the id grammar leaked across providers.
  Guards: `test_openalex_build_translates_an_s2_paper_id_through_s2`,
  `test_resolve_seed_work_never_asks_arxiv_about_a_non_arxiv_ref`, and the
  `switchProvider` block in `frontend/test/store/workspace.test.ts`.

### Thread switches accumulated entire graph explorers (v7.22.0)

- **Symptom.** Switching between General and graph threads left multiple explorer
  panels tiled across the page during browser review.
- **Root cause.** GraphExplorer and Teacher were siblings with the same epoch key.
  Duplicate React keys made reconciliation retain stale explorer elements.
- **Fix.** Distinct `graph:<epoch>` and `teacher:<epoch>` keys preserve the intended
  remount boundary without collisions.
- **Lesson / guard.** `frontend/test/Curious Astronaut.test.tsx` exercises repeated navigation
  through General and two graph threads and counts the rendered panels.

### Lecture follow-ups had no lecture in their history (v7.22.0)

- **Symptom.** Follow-up questions could not refer reliably to the preceding lecture.
- **Root cause.** Lecture prose lived in beats, while the client omitted ordinary
  request history and separate server dictionaries tracked only their own endpoints.
- **Fix.** A single completed-turn converter includes lecture prose; every request
  sends client-owned history, and both server history dictionaries are removed.
- **Lesson / guard.** Hook and route tests check completed lecture-to-question history
  and exclude unfinished turns. A persisted transcript is the history authority.

### A lecture beat card was invisible against the bubble holding it

*Found 2026-09-13 by Patrick, browser-testing the chat-only lecture — "can we
make it so that clicking on the lecture beats is also greyed out... also the
color of the beats so that it contrasts better against the background". Two
separate faults in the same card, both created by the beat list gaining a
second home.*

- **Symptom.** In a lecture answered in the chat, the beat cards did not read
  as cards at all — a faint 1px border on dark, with card and container the
  same colour. And clicking one appeared to do nothing whenever the reader had
  since loaded a different graph.
- **Root cause.** Both faults are the same mistake: a component that had one
  parent acquired a second, and two of its assumptions were about the parent.
  - **The fill.** `.beat` was `background: var(--bg)` — correct in the Lecture
    section, which sat on `--panel` and made the card a slightly-inset well.
    A lecture answered in the chat nests its beats inside an assistant bubble,
    and `.chat.assistant` is *also* `var(--bg)`. Card and container became
    byte-identical `#0f1115`, separated by a `#262b36` border that is very
    nearly invisible on dark.
  - **The click.** `.beat`'s handler was unconditional, while everything else
    in the transcript had already learned that a conversation outlives the
    graph it was written against — inline `[n]` chips grey out against
    `onGraphIds`, and the answer bubble stops being clickable when none of its
    papers are loaded. The beat card was the one control that never got that
    treatment, because until v7.20.0 a beat only ever appeared beside the
    graph it was told over.
  - **A third fault fell out of fixing the first.** `.beat.active` washed the
    lecture hue over the card at 10% alpha, and that alpha is tuned to sit on
    `--bg`. Composited over the lighter fill the fix introduced, the *selected*
    beat came out **darker** than the resting card — so clicking a beat would
    have looked like it receded.
- **Fix.** `.beat` is `var(--chip)`, the app's raised-small-surface token (the
  composer and the reader's own bubbles use it), so the card lifts off either
  surface it can land on. `BeatList` computes `lightable` per beat — at least
  one of `beat.node_ids` present in `onGraphIds`, the same predicate and the
  same partial-overlap rule the bubble uses — and a stale beat drops its
  handler, its pointer, its hover and the ✦ from its footer while keeping the
  count and its full opacity-dimmed text. `.beat.active` mixes the hue *into*
  `--chip` with `color-mix` rather than washing over it.
- **Lesson / guard.** **A component's colours are a claim about its parent, and
  giving it a second parent invalidates them.** Neither fault was a regression
  in the usual sense — nothing about `.beat` changed when v7.20.0 let a lecture
  land in a chat turn; the card was simply now somewhere its assumptions were
  false. The same applies to any alpha-over-a-surface: `--lecture-wash-strong`
  is not a colour, it is a colour *plus an assumption about what is behind it*.
  Guarded by `ChatMessage.test.tsx`, which pins that a beat with no loaded
  papers renders without its handler; the fill has no test (a colour token is
  not behaviour) but carries the reasoning in `teacher.css`.

### A lecture beat lit three papers while naming sixteen

*Found 2026-09-09 by Patrick, browser-testing the one-lecture rework — "the
beats aren't properly scoping all the papers when I highlight the bubble". A
latent bug from the day beats existed, invisible until a lecture's scope got
wide enough for the gap to show.*

- **Symptom.** Clicking a beat whose prose cited sixteen papers by `[n]` lit
  **three** nodes on the graph, and the beat card's footer read "3 papers ✦".
  The numbers were not random — always a small handful, always fewer than the
  prose named.
- **Root cause.** A beat carries two independent paper sets, and only one of
  them drove the highlight. `LectureBeat.nodes` is what the model *picks*, and
  the prompt asks for "the 1-4 papers the beat is about" — a deliberate cap, so
  a beat has a focus. `graph_refs` is the separate marker map resolved from the
  prose by `prompts.graph_refs_from_text`, built so `[n]` renders as a
  clickable citation. `_beat` passed the first to `node_ids` and the second to
  `graph_refs`, and both the graph highlight and the footer count read
  `node_ids` alone. So a beat could *discuss* any number of papers while
  offering at most four to light up, and the cap was doing exactly what it was
  written to do.
- **Why it hid so long.** While each lecture was scoped to one relation of the
  seed's own neighbourhood, a beat covering 1-4 papers *was* most of what it
  had to say — the prose rarely cited far beyond its picks. Widening a lecture
  to whatever the reader has on screen (v7.17.0) made beats that sweep a dozen
  papers ordinary, and the divergence went from invisible to glaring in the
  same release.
- **Fix.** `_beat` (`agents/orchestrators/lecturer/main.py`) now unions the
  two: the model's picks first (the emphasis, hallucinated indices already
  dropped by `idx_to_id`), then every id in `graph_refs` it didn't list, in
  first-mention order, deduped. The dedupe is not incidental — `idx_to_id` maps
  indices one-for-one, so a model listing the same index twice used to light it
  twice and count it twice.
- **Lesson / guard.** *A count the reader can check against the prose is a
  claim, and it has to be computed from the same thing the prose is.* Two
  tests pin the union and the dedupe. The frontend fix that followed is a
  consequence worth noting: a beat can now light a dozen nodes, which is what
  made the canvas's unconditional "always label a highlighted node" rule
  paint an unreadable block — see `graph/canvas/README.md`.

### Every cache hit killed the answer

*Found 2026-09-05 by Patrick — "the try again button keeps failing". A
pre-existing bug the retry button made visible: it reproduced the failure on
demand, which is how it was finally caught.*

- **Symptom.** An answer died with `Tool 'find_papers' exceeded max retries
  count of 1` printed under the bubble, and **Try again** reproduced it
  exactly, every time.
- **Root cause.** A shape mismatch three calls deep, and deterministic rather
  than flaky. `local_search` — the scan over cached graph snapshots — returned
  the **search list's display projection** (`id, arxiv_id, title, authors,
  year, citation_count, url`) rather than the nodes it had actually matched.
  The paper scout feeds those hits into `deps.found`, and `find_papers` builds
  a `DiscoveredNode(**found)` from each. `Node` requires `abstract`, `tldr`,
  `month` and `pub_date` — nullable but **not defaulted**, deliberately, so
  provider drift fails loudly — so every cached hit raised a `ValidationError`
  inside the tool. pydantic-ai retried it once, hit `max_retries`, and raised
  `UnexpectedModelBehavior`, which kills the whole run. **Any question the
  local cache could answer was therefore unanswerable**, and retrying re-read
  the same cache and failed the same way.
- **Fix.** `local_search` returns whole nodes (plus the `has_graph` badge), and
  the wire shape moved to the wire: `display_hits` does the projection, called
  by `routes/search.py`. The scout gets real nodes; the search list stays lean
  (it still drops the abstract, which is most of the payload).
- **Lesson / guard.** *A function with two consumers that need different shapes
  will be written for whichever one came first.* The projection was right for
  the search list and silently wrong for the scout, and nothing typed the
  boundary between them. Guarded by a test that does what the scout does —
  takes a `local_search` hit and constructs a `DiscoveredNode` from it — plus
  one asserting the list projection still drops the abstract. Worth noting the
  *reporting* was the real obstacle: the failure surfaced only as a red line
  under the bubble, so the four-deep chain had to be read out of the traceback
  in `data/curious-astronaut.log`.

### The autosave copied one exploration's conversation into another's row

*Found 2026-08-29/09-01 by Patrick, browser-testing the v7.16.0 autosave.
Three bugs of one shape, each found only by using the thing.*

- **Symptom.** Making two chats and finding **both showed the same history** —
  "almost like one chat overwrites the other". Separately, clicking New
  Exploration made the old chat "spin up multiple saves to the side bar".
- **Root cause — the same race, three times over: an id and the content it
  names moving independently.** A save is a whole-blob overwrite, so any moment
  where the autosave's row id points at one exploration while the store holds
  another is a moment where one can be written over the other.
  1. `flush()` cannot finish synchronously — it awaits a name before it can
     POST — so `goHome`'s next statements (clear the workspace, drop the id)
     landed first. The request then read the *cleared* store and carried no
     id: a spurious empty row, and the exploration being left overwritten with
     nothing.
  2. `onOpenSession` set `openSessionId` immediately, but `restoreSession` is
     async. In that window the id was the exploration being *opened* while the
     store still held the one being *left* — so any save landing there copied
     the old conversation into the new row. Two rows, one history.
  3. A row created by the *leaving* save was never recorded in the shell's
     row→conversation table, so reopening that exploration re-read it from
     disk and discarded whatever its stream had written since.
- **Fix.** `buildSaveBody` was split out so a save can be **assembled
  synchronously**, and `useAutosave.save()` captures the state *and* the id
  before its first `await`. `openExploration` awaits the restore before moving
  the id. The row→conversation pairing is reported by the autosave itself
  (`onSaved`), the one place that always knows both.
- **Lesson / guard.** *An identifier and the data it names must move in the
  same tick, or not at all.* Three regression tests, and the invariant is
  written into `shell/README.md` so the next person adding an await on the save
  path sees why the order matters.

### A save that wrote less than was already stored, and destroyed a finished answer

*Found 2026-09-01 by Claude, browser-testing its own change minutes after
writing it. The most expensive bug of the batch, and the shortest to state.*

- **Symptom.** A completed ~3,400-character answer, verified on disk, came back
  an hour later as an **empty turn marked "This answer stopped before it
  finished."** The work was gone and not recoverable.
- **Root cause.** The `pagehide` flush was written to save *every* conversation
  in the store. But the store holds every exploration **opened for reading**,
  not just the ones this tab has worked in — and a reopened exploration holds
  whatever the restore put there. Flushing it wrote that thinner copy over the
  finished one. Because a save is a whole-blob overwrite, "slightly stale" and
  "destroyed" are the same operation.
- **Fix.** Two guards, in `useAutosave`. A save **refuses to write less prose
  than it last wrote** for that conversation (`proseLength`), and the unload
  path flushes only conversations this tab has actually written.
- **Lesson / guard.** *A whole-blob overwrite turns every staleness bug into a
  data-loss bug.* Where the write is not a diff, the guard belongs at the write
  itself rather than at each of the paths that reach it — there is always
  another path. Two tests, one of which reproduces the exact loss.

### The last save is the one the browser throws away

*Found 2026-09-01, testing what happens when a tab closes mid-answer.*

- **Symptom.** Asking a question and reloading a few seconds later left **no
  row at all** — the exploration was never saved, which is the precise failure
  the autosave exists to prevent.
- **Root cause.** The unload flush `await`ed a title from the model before it
  could POST. A page being torn down cancels in-flight requests, so the round
  trip guaranteed the save that mattered most never left.
- **Fix.** The unload path names the exploration from the reader's own first
  message — no network — and sends the save with `keepalive: true` so the
  request outlives the document.
- **Lesson / guard.** *Nothing on an unload path may await anything it does not
  have to.* Covered by a test asserting the titler is not consulted and
  `keepalive` is set; the 64KB `keepalive` body cap is the accepted trade and
  is documented at the call site.

### A deleted chat came back from the dead

*Found 2026-09-01 by Patrick: "the deleted chat will reappear at random,
sometimes a copy of a completely different chat."*

- **Symptom.** Deleting an exploration **while its answer was still streaming**
  removed the row, which then reappeared moments later.
- **Root cause.** Deleting removed the server row but left the conversation
  live in the store, and left the autosave's bookkeeping holding that row's id.
  `save_session` **upserts** — so the next autosave re-POSTed the deleted id and
  recreated the row. A still-running conversation saves repeatedly, which is
  why it resurrected reliably rather than occasionally.
- **Fix.** Deleting an exploration now drops its conversation from the store as
  well, which makes the rest of the machinery agree it is gone: the autosave
  prunes its bookkeeping, a queued save re-checks existence before POSTing, and
  the stream's remaining writes land nowhere. Deleting the exploration you are
  *looking at* lands you on a fresh one rather than its husk.
- **Lesson / guard.** *An upsert makes "delete" a race against every writer that
  still holds the id.* Deleting has to reach every holder of that id, not just
  the store of record. (The stream itself still cannot be aborted — its
  controller belongs to a panel instance that is gone — so it runs to
  completion server-side and its result is discarded.)

### A hardcoded model list, and the wrong layer to fix it in

*Found 2026-08-27 by Patrick, switching the lecturer to Google. Fixed in
v7.14.0. The bug was small; the detour is the part worth keeping.*

- **Symptom.** Choosing a Gemini model from Settings and running a lecture
  answered `404 NOT_FOUND ... This model models/gemini-2.5-flash is no longer
  available to new users`. The dropdown offered three Gemini models and all
  three were dead.
- **Root cause.** `KNOWN_MODELS` in `routes/settings.py` — a hand-written list
  of model ids for the two vendors we weren't fetching live. It shipped in
  v7.13.0 naming the 2.5 line, Google retired that line for new keys, and the
  list had no way to know. Its own comment claimed a stale entry "costs
  nothing" because the modal "lets the user type anything anyway"; that was
  **false**, the field was a `<select>`, so the stale list was the only thing
  on offer.
- **The wrong fix, and why it looked right.** The false comment was taken as
  the spec: make the field typeable. It became an `<input list=>` combobox over
  a `<datalist>`, so a dead list could be typed past. That dragged in a chain
  of its own defects — Chrome draws its own dropdown arrow inside such an input,
  so the field had two carets; suppressing that needs the rule on a class on
  the input itself (as a descendant selector Chrome ignores it silently) *and*
  `!important` (the UA rule wins otherwise), neither discoverable from
  `getComputedStyle`, which reports the rule as applied either way.

  Then the real one: **a `<datalist>` is filtered by whatever text the input
  already holds.** A field set to `claude-haiku-4-5` offered the two ids
  containing that string and hid the other eight, and a field holding a
  *retired* id offered only itself — so after every fix the dropdown still
  looked stale, for a completely different reason than it originally was.
- **The actual fix.** Fetch the list live from each vendor's API, and put the
  `<select>` back untouched. The `settings.css` diff went to zero and the
  component diff to a single comment.
- **Lesson / guard.** *Fix data problems in the data layer.* The list was
  wrong; the control was fine. Making the control more permissive to tolerate
  bad data kept the bad data and added a second problem on top — and each
  round of UI patching produced a symptom identical to the original one, which
  is what made it expensive to diagnose.

  A corollary about comments: the "user can type anything anyway" note had
  been false since the field became a `<select>`, and it was load-bearing —
  it was the stated reason a stale list was acceptable. A comment justifying
  why something *doesn't matter* is worth re-checking against the code before
  trusting it.

  No test guards the control choice; the guard is the fetch itself
  (`test_models_endpoint_fetches_google_live`,
  `test_a_failed_listing_falls_back_to_the_curated_names`,
  `test_a_listing_is_filtered_to_models_that_could_run_an_agent`).

### The keyless app couldn't start, and the settings modal couldn't change a model

*Found 2026-08-21 while wiring multi-provider support; filed then, fixed in
v7.14.0. Two bugs, one line of code.*

- **Symptom.** Two, and they looked unrelated. A machine with a blank
  `llm.providers` block couldn't start Curious Astronaut at all: `create_app` raised
  before returning, so the **keyless graph explorer** — the half of the app
  that needs no API key, and the half README.md and `docs/configuration.md`
  both promise costs nothing — was unreachable by exactly the people it was
  written for. Separately, editing an agent's vendor or model in Settings
  appeared to work (the modal saved, the value round-tripped, a reload showed
  it) and then changed nothing: the next lecture ran on the old model.
- **Root cause.** One line, repeated in five packages:

  ```python
  agent = Agent(factory.build_model(AGENT_ID), ...)   # module level
  ```

  Building the model at **import** meant importing the app constructed a
  provider for whatever vendor each agent named. Blank block → the provider
  raised → the import failed → no app. Before v7.13.0 the error was
  PydanticAI's own, *"Set the `ANTHROPIC_API_KEY` environment variable"*,
  which is doubly wrong in an app whose config rule is **no env vars at all**.

  The second symptom is the same line seen from the other side. `config.py`'s
  `reload_config` folds fresh values into the **existing** config object
  precisely so that "every consumer holds the module-level `config` and reads
  its fields late" — the codebase's stated convention. The agents were the one
  place that read early, so they held a model built from boot-time config
  forever. The modal's "no restart" promise was true for every setting except
  the ones it was built to change. The web scout had it twice over: its
  `capabilities=[WebSearch(...)]` was decided at import too, so a vendor
  switch could leave it silent on a searching vendor, or vice versa.
- **Fix.** `factory.model_for(agent_id)` — build on first use, cache against a
  **fingerprint of the config that produced it** (the agent's `provider:model`
  string plus the named vendor's whole block, so an edited key invalidates as
  surely as a switched vendor), and pass the result to the *run* rather than
  the `Agent`: `agent.run(..., model=...)`. PydanticAI accepts a model-less
  `Agent` and takes `model=` on every run method, so this needed no proxy and
  no wrapper — and `streams.drive` already forwarded `**kwargs`, so the
  streaming path changed by one argument. The web scout's `capabilities` moved
  to the same call for the same reason.
- **Lesson / guard.** *Import time is config time, and config is not constant.*
  Anything read at module scope silently opts out of `reload_config`, and any
  **construction** at module scope turns a bad value into a failure to boot
  rather than a failure to serve one request.

  The guard is the test that was impossible to write before the fix —
  `test_app_starts_with_no_llm_vendor_configured_at_all` blanks every vendor
  block, **reloads all five agent modules** (the failure was import-time, and
  they are long since imported by the time the suite runs), and asserts the
  app still answers `/api/health`. It fails on the pre-fix code, which is the
  only reason to trust it. `test_model_for_rebuilds_when_only_the_credentials_change`
  guards the subtler half: same model name, new key, must not be reused.

### A dropped connection looks exactly like a finished download

*Found 2026-08-16 by Patrick, as an ingest that died 36 minutes in. Fixed in v7.12.0.*

- **Symptom.** `astronaut corpus ingest --release 2026-08-05` ran for 36 minutes,
  reached citations shard **355/395**, and died inside a DuckDB worker:

  ```
  _duckdb.InvalidInputException: Invalid Input Error: Malformed JSON in file
  "…/raw/citations/20260807_073810_00079_q5mh4_bdf393a8….gz",
  at byte 164 in line 11507038: unexpected end of data.
  ```

  It reproduced identically on every rerun, and — because ingest is
  incremental — each rerun burned straight back to the same shard. The error
  pointed at DuckDB's JSON reader, which was the wrong place to look entirely.
- **Root cause.** The shard on disk was **truncated**: 577,014,079 bytes of a
  1,073,827,198-byte object, its gzip stream ending mid-record at line
  11,507,037. `gzip -t` failed on it; the other 454 shards passed.

  It got there because `download.py` **never checked that a body was
  complete**. `_download_shard` streamed until `response.read()` returned
  empty, then unconditionally renamed the `.part` to the final `.gz`. That
  looks safe until you know what CPython does: `http.client.HTTPResponse.read(amt)`
  does *not* raise `IncompleteRead` when the socket dies mid-body — it returns
  `b""` and closes the connection, with a comment in the stdlib saying it
  would like to raise but won't, for backwards compatibility. So **a dropped
  connection is byte-for-byte indistinguishable from a clean EOF.** The
  half-shard was promoted to final and written into `download.json` as
  `{"bytes": 577014079, "done": true}` — self-consistent, authoritative, and
  wrong, which is why re-running `download` cheerfully skipped it. The
  module's own docstring claimed shards are "only renamed to the final `.gz`
  once complete"; nothing enforced it.

  The shard's mtime (Aug 15) sat days after its neighbours' (Aug 10), so this
  was a single re-fetch in a later session that lost its connection ~54% in.
- **Fix.** `_download_shard` now compares the bytes received against
  `Content-Length` **before** the rename and raises `_ShortRead` if it falls
  short, leaving the `.part` intact so the next of five retries resumes the
  tail via `Range`. The checkpoint records the advertised size alongside the
  byte count, so a shard whose size disagrees is re-fetched rather than
  trusted, and a 416 is now resolved by probing the object's real size instead
  of being guessed at. `astronaut corpus verify [--deep] [--repair]` audits an
  existing corpus. Repairing the real shard cost only the missing 497 MB,
  because a truncation cuts the tail and the bytes on disk are a valid prefix.
- **Lesson / guard.** **The quiet variant is the dangerous one.** This
  truncation happened to land mid-record, so DuckDB threw. Had the cut landed
  on a line boundary the shard would have parsed cleanly, earned its `_done`
  marker, and silently dropped every edge after the cut — a citation graph
  wrong in a way no error would ever surface. A full `gzip -t` sweep of all
  455 shards (408 GB) confirmed this was the only casualty, but nothing in the
  pipeline would have told us.

  Also: **`.part`-then-rename is only as good as the completeness test behind
  it.** The atomic-rename pattern was in place and correctly implemented; it
  guarantees a reader never sees a *partially written* file, which is a
  different property from the file being *whole*. And the downloader had no
  test file at all — `test_download.py` now covers the guard, the resume, and
  the verify pass; removing the four-line check fails three of them.

### Two dollar signs in a sentence about money became one giant formula

*Found 2026-08-16 by Patrick, as a chat panel that scrolled sideways. Fixed in v7.10.0.*

- **Symptom.** Two, and nobody connected them. The docked assistant panel
  scrolled **horizontally** beside a graph. And in the same answer, a
  paragraph read as italic, letter-spaced nonsense with the spaces removed —
  `3.77billioninequityinjustthefirstninemonthsof2025](https://…`.
- **Root cause.** The answer said *"companies raised $3.77 billion … up from
  $1.8 billion in 2024"*. `remark-math` paired those two **currency** dollars
  and rendered everything between them — prose, a full URL, punctuation — as
  one inline formula. KaTeX output cannot wrap, so the 521px box pushed the
  transcript sideways; the "nonsense" was KaTeX faithfully typesetting English
  as mathematics.

  The deeper cause is that **the app had two parsers and only one knew the
  rule**. `notation/splitMath.ts` applies the CommonMark boundary rules (an
  opener isn't followed by whitespace, a closer isn't preceded by whitespace
  nor followed by a digit) precisely so that "costs $5 and $10" stays prose —
  and it has done since the notation work landed, which is why abstracts,
  beats and the detail panel never showed this. Answers were the one surface
  that renders through react-markdown instead, and remark-math pairs dollars
  far more eagerly.
- **Fix.** `notation/prepareMath.ts` makes splitMath's verdict **binding** on
  remark-math: run the parser first, escape every dollar it left in text, and
  re-emit genuine math in `$…$`/`$$…$$` (which also got `\(…\)` and `\[…\]`
  rendering in answers for the first time). Code runs are skipped — `$HOME` in
  a fenced block is a variable, and inside code a backslash is not an escape —
  and an already-escaped `\$` is left alone, since escaping it twice would
  produce a literal backslash *and* a live opener.
- **Lesson / guard.** Two lessons. **One rule, one implementation**: the
  currency heuristic existed and was correct; the bug was a second renderer
  that never asked it. And **a layout symptom can have a parsing cause** — the
  first two rounds of fixes went at the CSS (a viewport-aware width clamp,
  `overflow-wrap`, per-element scrollers) and were all reasonable, all shipped,
  and none of them the bug. What ended the guessing was a DOM measurement:
  listing every element overhanging the panel's right edge showed all of them
  inside a single `SPAN.katex`. Guarded by `test/notation/prepareMath.test.ts`
  (the reported sentence, real math, code runs, mid-stream half-formulas,
  double-escapes) and two end-to-end cases in
  `test/teacher/transcript/AnswerMarkdown.test.tsx`: a paragraph of money
  renders **no** `.katex` at all, and a real formula still does.

### A lecture narrated papers the seed had never cited

*Found 2026-08-15 by Patrick, playing a lecture over an expanded graph. Fixed in v7.7.0.*

- **Symptom.** Expand a paper or two on the graph, then play "How it began".
  The lecture told the story of papers the seed has no relationship to at
  all — confidently, and with correct-looking citations, because every paper
  it named really was on screen.
- **Root cause — a tag says what a relation *is*, never what it is *to*.**
  `_story_nodes` scoped each mode by `relation in node.rels`: HISTORY kept
  nodes tagged `reference`, EVOLUTION `citation`, FRONTIER `latest`. That was
  exactly right while the graph *was* the seed's neighbourhood. Then
  `expand_node` shipped, and an expanded paper is tagged with the relation it
  has to **the paper it was expanded from** — so a reference-of-a-reference
  carries `rels=["reference"]` and is, by tag alone, indistinguishable from
  something the seed actually cites. There was no bug in either feature; the
  bug appeared in the space between them, and only when a reader used both.
- **Fix.** Scope by **edges**, which can express what tags structurally
  cannot. `/api/lecture` now takes the graph's edges, and `_seed_neighbors`
  keeps only papers joined directly to the seed by an edge of that mode's
  relation. Deliberately **direction-agnostic** — a `reference` edge runs
  seed→cited while `citation`/`latest` run citer→seed, but the question is
  adjacency to the seed, not which way the arrow points, so a future relation
  can't be mis-scoped by getting its direction backwards. Empty edges fall
  back to tag scoping: over-including beats a lecture with no papers in it.
- **Lesson / guard.** **A derived label is not a relationship.** `rels` was
  always a *rendering* concern — what colour to paint a node — and it got
  reused as a *semantic* one, which held only while the graph had a single
  origin. When a feature later broke that assumption, nothing failed; the
  label just quietly stopped meaning what its readers thought. Ask whether an
  attribute encodes a fact about the thing or a fact about a *pair* of things.
  If it's about a pair, the edge is the only honest home for it.

  Two guards, one per side. `test_a_paper_expanded_off_a_reference_is_not_part_of_the_seeds_history`
  asserts the satellite is excluded **and** that its tag is identical to a real
  reference's — without that second assertion the test would pass for the
  wrong reason. And a route test pins a trap worth knowing: react-force-graph
  **mutates a link's `source`/`target` from id strings into the node objects
  themselves**, in place, so `{"source": {...node...}}` is the *normal* shape
  off a live canvas. Parsing only strings would have silently yielded zero
  edges, fallen back to tag scoping, and restored the bug with every test
  still green.

  A third thing the fix bought: the reader is now *told*. Papers with no edge
  to the seed are counted (`selectSatelliteCount`, the same predicate the
  backend scopes by) and named in the lecture panel's intro, so their absence
  reads as a stated boundary rather than as the lecture skipping papers.

### A cache-key version bump left the local search silently blind

*Found 2026-08-15 by Patrick, testing direct search's instant results. Fixed in v7.6.0.*

- **Symptom.** Direct search's cache-first list never appeared. The stream was
  provably fine — a timing probe against the real server showed the frames
  arriving 1s apart exactly as designed — and the cache provably had content:
  four graph snapshots sat in `data/digest.db`. But `local_search("qmix")`
  returned **0 hits**, as did every other query. No error, no warning, no
  empty-cache message. Just a cache-first search that had quietly stopped
  being cache-first.
- **Root cause — two places knowing one key format, and only one of them
  updated.** v7.5.0 removed `Counts.similar` from the `Graph` model. Because
  the model is `extra="forbid"`, every *stored* snapshot carrying the dead
  field would now fail `model_validate` — a validation **error**, not a cache
  miss. The fix was to version the key: `graph:{provider}:{seed}` became
  `graph:v2:{provider}:{seed}`, so stale entries become unreadable instead of
  poisonous and age out on the TTL. That worked exactly as intended for
  `build_graph`, which writes and reads the key.

  What nobody noticed is that a *second* reader existed. `local_search` doesn't
  fetch a snapshot by key — it **scans a prefix**, `cache.scan(f"graph:{provider}:")`,
  to sweep every cached graph for papers matching a query. A prefix scan
  can't fail loudly: it matched nothing, returned `[]`, and every caller
  treated that as "the cache has nothing for you", which is a perfectly
  ordinary answer. The feature degraded to its own no-op for two releases.
- **Fix.** One writer of the key format, one reader: `snapshot_prefix(provider)`
  in `services/graph/build.py`, next to the `SNAPSHOT_VERSION` constant and its
  note about when to bump it. `build_graph` composes its key from it;
  `local_search` scans with it. Neither can drift again without the other
  moving.
- **Lesson / guard.** **A prefix scan is a silent reader.** A keyed `get` that
  misses is indistinguishable from a key that never existed, which is fine — a
  miss is a legal outcome. But a *scan* returning nothing is also a legal
  outcome, and that is the trap: when the shape of the key changes, the scan
  doesn't break, it just stops finding things, and "no cached results" is
  exactly what a healthy empty cache looks like. Anything that both writes and
  prefix-scans a key needs the format in **one** place.

  The guard is `test_local_search_reads_the_same_key_prefix_build_graph_writes`,
  which seeds the cache through `snapshot_prefix` and asserts the scan finds
  it — so the two agree by test rather than by everyone remembering. Worth
  noting what would *not* have caught this: the existing `local_search` tests
  all passed throughout, because they seeded the cache with their own
  hardcoded `graph:s2:...` keys. They tested the function against a fixture
  that had drifted with it. A test that builds its input the way production
  builds it is worth several that don't.

### The grounding guard deadlocked the agent into losing the whole answer

*Found 2026-08-15 by Patrick, testing the web→papers join. Fixed in v7.1.0.*

- **Symptom.** A question about a paper already on the graph. The agent read
  four papers, then the trace filled with **failures** — a refused read, then
  two refused web searches — and the panel ended in red: *"The next request
  would exceed the request_limit of 16."* No answer at all, after 87 seconds.
- **Root cause — a guard demanding what the run could no longer reach.** The
  coverage guard (`_must_have_looked`) bounces a substantive answer that
  skipped an available source. "Available" was read from *config*: the web is
  available when its budget is non-zero. But budgets are also spent at
  *runtime*, and this run spent all 12 steps on reads before it ever reached
  the web. From there it was a closed loop, and each lap cost two requests:
  `search_web` refused (`STEPS_EXHAUSTED` — it never reached the scout, which
  is how `data/curious-astronaut.log` proves it, with no `search_web need=` line for the
  whole run) → the model wrote an answer → the guard saw `web_searches_run ==
  0` and bounced it with *"call search_web"* → the model obeyed. Twice, until
  the `UsageLimits` backstop fired. The 16 model requests in the log are the
  whole story: 12 fast ones (the steps), then long-short, long-short — two
  full answers written and thrown away.
- **The near miss.** `web_enabled` exists *for this exact failure* and its
  comment says so — "availability is one fact, and both consumers must read
  the same one or the guard demands a source the model has no way to reach."
  It was written for the operator's off switch and stopped there. The hazard
  was correctly identified and then guarded in only one of its two forms.
- **Fix.** `_unconsulted` now returns only sources that are **still
  reachable** — a spent step budget returns the empty list outright, and each
  source additionally checks its own remaining budget. `_doomed` shares that
  function, so held-back streaming stayed consistent for free. `max_steps`
  went 12 → 16 in the same change, for the separate reason that v7.0.0 and
  v7.1.0 gave the agent more to do per turn (three sources to sweep, then the
  join) than 12 was chosen for.
- **Lesson / guard.** *An enforcement rule must be satisfiable by the agent it
  polices.* The guard's job is to stop the model **choosing** to skip a
  source; punishing it for a budget it doesn't control turns a
  quality check into a liveness bug — and the failure mode is the worst one
  available, since an ungrounded answer (which provenance reports honestly
  anyway) beats no answer. Note that the deadlock needed no exotic state: any
  run that spends its steps before the sweep finishes reproduces it.
  `test_a_spent_step_budget_ends_the_coverage_obligation` and
  `test_a_spent_source_budget_ends_the_library_obligation` pin both halves —
  the second because the library is where the two counters genuinely diverge
  (`search_sources` charges its budget before retrieval and counts the consult
  after, so a retrieval that throws spends one without earning the other).

### The agent looked hung whenever it delegated — and the obvious fix made it worse

*Found 2026-08-15 by Patrick, testing the workers ticket. Fixed in v7.0.0.*

- **Symptom.** Ask "what's new in quantum computing" and the panel sat
  completely empty for up to 90 seconds, then filled in all at once. Nothing
  was broken — the answer arrived, the scouts had done their work — but every
  reader would have concluded the app had frozen and reloaded.
- **Root cause — a queue with no reader.** Tool-side events reach the stream
  through `deps.queue`, which `researcher.answer` drains *between run events*:
  `for event in stream: yield from deps.drain()`. A tool call produces **no run
  events while it executes**, so nothing queued inside a tool can surface until
  the tool returns. That was invisible for years because every tool was one
  quick fetch. A worker delegation is a whole sub-agent — several provider
  calls for papers, a provider-side web search for the web — so the same
  structure that had been fine at 200ms became a 90-second silence.
- **The obvious fix, and why it was wrong.** Announce the step *before* it
  runs, on `FunctionToolCallEvent` — the event that fires when the model
  requests a tool. It is named exactly right and it does not work:
  pydantic-ai delivers it **after** the tool has executed, so the "starting"
  chip arrived *behind* the result it was meant to precede. This was caught
  only because the test asserted the order of the two traces rather than their
  presence. The signal that genuinely precedes execution is `PartEndEvent` —
  the model finishing writing the tool call.
- **Fix.** Scouts emit a `pending` trace on `PartEndEvent`; the finished trace
  **replaces** its pending twin in the store (`traceAdded`) so one chip fills
  in rather than two stacking up. Separately, the web scout dropped from Sonnet
  to Haiku with `max_uses` 4 → 2 — it was the slow half, and `data/curious-astronaut.log`
  had one of its calls holding a connection for 86 seconds.
- **Lesson / guard.** *An event named for a thing is not proof it precedes
  that thing.* When ordering matters, assert the order — a presence check
  would have passed on the broken version and shipped a progress indicator
  that reports the past. `test_a_scout_announces_itself_before_it_runs` pins
  the sequence. The deeper lesson is about the drain: anything long-running
  inside a tool is invisible by construction, so a tool that grows from a
  fetch into a delegation needs its own "starting" signal, not just a result.

### "OpenAlex doesn't build these graphs" — an id handed to the wrong namespace

*Found 2026-08-14 by Patrick, reported as a graph-build failure. Fixed in
v6.14.0.*

- **Symptom.** With the Data source dropdown on OpenAlex, clicking a citation
  in a landing-page chat answer failed with *"Could not build that graph."*
  Every S2 click worked. The obvious reading — and the one the error text
  invites — is that the OpenAlex graph builder is broken.
- **Root cause.** It wasn't the builder; it was handed an id that never
  existed in OpenAlex. `streamAskSources` (`api/agents.ts`) had no `provider`
  field, and `api_ask_sources` (`routes/agents.py`) never read one, so its
  `orchestrator.run(Intent.RESEARCH, …)` call omitted it and the researcher
  fell to the default backend — Semantic Scholar. The chat therefore searched
  S2 while the header said OpenAlex, and its citations carried 40-hex S2
  paperIds. The seeding click (v6.11.0) built with the *workspace's* provider,
  producing `?seed=<S2 paperId>&provider=openalex`, which
  `openalex.resolve_seed_work` correctly found nothing for. `data/curious-astronaut.log`
  had both halves in plain sight: `semantic_scholar.client` requests during an
  OpenAlex session, then `graph build failed for 9ecbd3cf…`.
- **Why it hid.** `/api/ask` and `/api/ask_sources` are siblings serving the
  same agent, and the graph-mode one *did* send the provider — so the feature
  looked implemented. And nothing failed loudly at the boundary: a wrong
  provider isn't a type error, it's a lookup in the wrong namespace, which
  returns "not found" and is indistinguishable from a genuinely missing paper.
- **Fix.** Two parts, because the missing field was only the proximate cause.
  (a) Thread `provider` through the graph-free ask, via the same
  `resolve_provider` every other provider-keyed route uses. (b) Bind ids to
  their namespace: `events.PaperRef` now carries the `provider` that minted
  its `node_id` (stamped by `prompts.paper_refs`), and the seeding click
  builds under *that*, moving the dropdown with it. Without (b) the same
  failure returns the moment the dropdown is switched mid-conversation, or a
  session saved under one backend is restored under the other — neither of
  which (a) touches.
- **Lesson / guard.** *A bare id is not a reference.* Two providers, two id
  spaces, one `str` type — so the compiler, the schema, and the route
  boundary are all blind to a mix-up, and the failure surfaces far from its
  origin as "not found." Anything that crosses a provider boundary (stored,
  saved, or streamed to the frontend) should carry its provider with it. Two
  tests guard the halves: `test_ask_sources_runs_on_the_requested_provider`
  (routes) and `test_paper_refs_carry_the_backend_that_minted_the_ids`
  (researcher), plus the frontend's seed-under-the-ref's-provider case.

### The "fully offline" test suite was loading a real BERT model — and it took Windows CI to notice

*Found 2026-08-09 by the very first CI run (v6.10.0), on `windows-latest`.
Green on macOS and Linux for as long as the test had existed.*

- **Symptom.** `uv run nox` died on the Windows runner with
  `Windows fatal exception: access violation`, the C-level crash of the
  interpreter — exit code `3221225477`. The traceback bottomed out in
  `torch/cuda/graphs.py`'s `is_current_stream_capturing`, reached from
  `sentence_transformers … encode` ← `embeddings.embed_query` ←
  `retrieval._vector_search` ← the researcher's `search_sources` tool ←
  `test_show_source_figure_attaches_a_library_figure`. Linux passed the same
  commit.
- **Root cause — the crash was the messenger, not the message.** That test
  takes only `monkeypatch`; it never asks for `stub_embeddings`. Its scripted
  agent calls `search_sources`, which runs the *real* retrieval path, which
  embeds the query with a *real* sentence-transformers model. So the suite
  downloaded and ran a BERT model on any machine where torch was importable —
  flatly contradicting `test/curious_astronaut/conftest.py`'s "fully offline" guarantee.
  It had never been *noticed* because `_load_model` swallows failures and
  returns `None`: wherever torch was missing or the model wouldn't load, the
  code degraded silently to lexical search and the test passed anyway. Windows
  CI was simply the first environment where torch *was* present, *was*
  loadable, and was the **CUDA build with no GPU** — where the same code path
  doesn't degrade, it segfaults.
- **The second, self-inflicted half.** CI had set `CA_SKIP_TORCH=1` so
  `bin/setup.sh` would skip torch entirely, which would have masked this
  forever. It didn't work: **`uv run` syncs the project before running**, so
  `uv run nox` reinstalled the very package the bootstrap had excluded. The
  timings gave it away — bootstrap 25s (no CUDA download), then `uv run nox`
  3:09. Fixed with `uv run --no-sync nox`.
- **Fix.** The autouse `_isolate` fixture now also forces
  `config.sources.semantic_enabled` off, so no test can reach a real embedder
  by accident. This is deliberately the same place, and the same reasoning, as
  the earlier `s2_corpus` leak — both are "a real resource on the developer's
  machine silently replaces the test double." `stub_embeddings` is unaffected
  (it patches `available`/`embed_texts`/`embed_query`, above the config gate).
  The three loader tests in `test_embeddings.py` opt back in through
  `_install_fake`, which is safe because the `sentence_transformers` it
  installs is a fake module.
- **Lesson / guard.** **A test that passes because a dependency is missing is
  not passing — it's abstaining.** `_load_model`'s catch-all `except` is right
  for production (slow beats unavailable) but it means an isolation leak in
  tests shows up as *nothing at all*. When a fixture exists to replace a heavy
  dependency, the default must be that the real one is unreachable, not that
  well-behaved tests remember to ask. Verified by running the suite with torch
  **installed** and asserting neither `torch` nor `sentence_transformers` ends
  up in `sys.modules`: 605 passed, no leak, and the suite got 2.7x faster
  (7.7s → 2.8s) purely from stopping the model-load attempts. That timing drop
  is itself the tell nobody had thought to look for.

### The frontend format/lint hooks never ran on a test-only commit

*Found 2026-08-09 while wiring oxlint's `id-length` rule (v6.9.0) — not by a
symptom, but by reading the hook config to check the new rule would fire.*

- **Symptom.** None, which is the point. `uv run nox -s precommit` was always
  green, and so was every commit. But `pre-commit` on an actual
  **`git commit` touching only `frontend/test/`** silently ran neither
  prettier nor oxlint.
- **Root cause.** Both hooks are `pass_filenames: false` — they shell out to
  `npm run format` / `npm run lint`, which cover `src/` **and** `test/`. What
  decides whether the hook runs at all is the separate `files:` regex, and
  that had been left at `^frontend/(src/.*\.(ts|tsx|css)|vite\.config\.ts)$`.
  So the *scripts* covered `test/` while the *trigger* did not: the two
  drifted apart the moment the prettier script's glob grew a `test/` entry,
  and nothing tied them together. `nox -s precommit` hid it completely,
  because `pre-commit run --all-files` passes every file and every hook
  matches something.
- **Fix.** Widened both patterns to
  `^frontend/((src|test)/.*\.(ts|tsx|css)|vite\.config\.ts|\.oxlintrc\.json)$`
  — `test/` because the scripts already lint it and the naming convention
  applies there too, and `.oxlintrc.json` because a config-only change should
  re-judge the tree.
- **Lesson / guard.** For a `pass_filenames: false` hook, the `files:` regex
  is a *second, independent* declaration of scope — it must be re-checked
  whenever the underlying script's globs change, or the hook quietly narrows.
  And a green `nox -s precommit` is **not** evidence the git hook fires:
  `--all-files` masks every trigger-pattern gap. To test the real thing, stage
  a file of the kind in question and run `pre-commit run` without `--all-files`.

### A recall answer said nothing about being recall — when there was no library

*Found by Patrick on day one of v6.7.0 (2026-08-06), and misdiagnosed twice
before the logs settled it.*

- **Symptom.** Asking the chat about The Odyssey — deliberately off-topic, to
  see whether recall was reachable at all — produced a full answer with no
  library search and **no grounding line at all**. The answer looked
  authoritative and said nothing about where it came from, which is the exact
  failure the provenance line exists to prevent.
- **The two wrong diagnoses.** Both of us assumed the model had labelled a
  real question `conversational` to excuse itself from searching — a genuine
  design weakness (`_must_have_looked` only fires on `answered`, and `kind` is
  self-reported by the party it constrains), so the story fit. It was wrong.
  `grep 'answer kind=' data/curious-astronaut.log` showed
  `kind=answered library=False searches=0`: the classification was correct
  every time, and there simply was **no library in scope** on those turns.
- **Root cause.** A missing branch in `transcript/provenance.ts`. The
  skip-the-library line was gated on `had_library && searches === 0`, so a
  turn with *no* library fell past every case to `return null`. The one
  situation where the answer is unambiguously recall — nothing to consult, so
  nothing consulted — was the one situation that rendered nothing.
- **Fix (v6.7.1).** Restructure around the question that actually matters:
  once a pleasantry is ruled out, **every** answer that cites nothing names
  where it came from. No library is now its own case ("answered from
  background knowledge") rather than falling through the library-shaped
  branches.
- **Lesson / guard.** Two. First, the code lesson: when a predicate reads
  `X && Y`, check what happens when `X` is false — here the `!had_library`
  path was never written, only unreached. Second, the diagnostic one: *a
  plausible story that fits the symptom is not a diagnosis.* The conversational
  loophole explained the evidence perfectly and was still not the cause; one
  grep of the log ended twenty minutes of confident reasoning in the wrong
  direction. That log line exists because the same ticket added it — which is
  the argument for logging a model's own claims next to the observed counts.
  Guarded by the no-library recall cases in `provenance.test.ts`.

  *(The conversational loophole is real regardless, just not what happened
  here. v6.7.1 narrowed it pre-emptively — `answered` is now the prompt's
  default and `kind` rides on `Provenance` and the log — and the Backlog
  tracks the escalation if it ever does misfire.)*

### A rejected answer streamed to the screen before the guard could reject it

*Caught while designing the look-before-you-answer guard (2026-08-06), before
it ever shipped — the design worked and the plumbing around it didn't.*

- **Symptom.** With the output validator in place, an answer that skipped the
  library got bounced and retried correctly — but the **rejected** prose had
  already streamed into the chat bubble, so the student watched a complete
  answer appear and then be replaced by a different one. Worse, the two could
  disagree: the first was the from-memory answer the guard exists to prevent.
- **Root cause.** A timing assumption that only breaks once something can
  reject an answer. PydanticAI output validators run **after** the output tool
  call completes, but the researcher streams prose *out of that same tool
  call's partial JSON* (`streams.partial_text`) so the answer appears as it's
  written. Nothing was wrong with either half; they simply can't both be true
  — by the time the validator can say no, every token is already on the wire.
  The retry then made it worse: a second output tool call resets `args_buffer`
  but not `emitted`, so the new answer's tokens are sliced against the old
  one's length.
- **Fix.** Evaluate the guard's condition *while* the args stream and withhold
  prose until the attempt is known-good — `_doomed` in `researcher/main.py`,
  checked before any `Token` is yielded. It reads `kind` out of the partial
  JSON, which is safe on a single character because the two values disagree at
  the first: **a**nswered vs **c**onversational. An empty read means the field
  hasn't arrived, so it holds rather than guessing.
- **Lesson / guard.** *Streaming implies acceptance* — the pre-check and the
  validator evaluate the identical predicate, and no tool runs between them to
  change the answer, so anything that reaches the user is guaranteed to
  survive. Any future output validator has to extend `_doomed` too, or it
  reintroduces exactly this. Guarded by
  `test_the_retried_answer_never_reaches_the_stream`, which asserts the
  rejected text never appears in the token stream.

### Paper citations went dead the moment the graph did

*Found by Patrick browser-testing the librarian retirement (2026-08-06) — the
same bug, in the same shape, as the one fixed a version earlier for library
sources.*

- **Symptom.** In graph-free chat, an answer that cited papers rendered its
  `[n]` markers as inert grey text. Not merely unclickable: there was **no way
  to learn what paper `[1]` was**, so the answer looked sourced while naming
  nothing.
- **Root cause.** The `[n]` protocol carries an unstated assumption — that the
  frontend holds the same numbered list the model was shown. True with a graph
  open (it *is* the visible nodes, so `useConversation` resolves markers
  itself). False without one: every paper arrives mid-answer as a `Discovery`,
  and the graph-free stream had no `onDiscovery` handler and never dispatched
  `refsSet`, so `message.refs` stayed undefined and every marker fell through
  `AnswerMarkdown`'s unresolved-marker branch. The assumption had simply never
  been false before — until v6.7.0 let the researcher run with no graph.
- **Fix.** The same shape as the v6.6.0 fix for library citations: when the
  frontend can't resolve a marker, the **backend streams the resolution**. A
  `PaperRefs` event (`prompts.paper_refs`) carries title + URL for the markers
  the finished prose actually used, and `AnswerMarkdown`'s `citeref` falls back
  to it — rendering the real title, linked to the paper — whenever the graph
  chip isn't available.
- **Lesson / guard.** This is the second instance of one root pattern: *a
  citation whose resolution lives only on one side of the wire dies whenever
  that side is absent.* Sources hit it in v6.6.0, papers in v6.7.0. Any new
  citation flavor should ship its resolution with it rather than assuming the
  frontend can reconstruct one. Guarded on both sides:
  `test_paper_refs_resolve_the_markers_the_prose_used` (backend) and the
  no-graph rendering cases in `AnswerMarkdown.test.tsx`, including that the
  graph chip still wins when a graph *is* open.

### A failed figure chip named the wrong figure, in a book that numbers with hyphens

*Found by Patrick browser-testing the librarian (2026-07-19): a failed figure
attach rendered as a bare "Tried **Figure 1**" — naming neither the source it
reached into nor, as it turned out, the figure it actually asked for.*

- **Symptom.** Two different wrongnesses that looked like one. A **failed**
  attach produced a chip with no source name and a figure number the book
  didn't use; a **successful** attach on a hyphen-numbered book (the Feynman
  Lectures: "Figure 3-2") showed the card headed **"Figure 3"** with its
  caption beginning at a stray `-2.`.
- **Root cause.** Three mechanisms, none in the renderer — `ChatMessage.tsx`
  had drawn "of <title>" correctly all along, it was simply never given one:
  (1) the two earliest failure paths in `agents/library_figures.py` fail
  *before* the source resolves, so they emitted `title=None`; (2) `label` was
  only ever set on the success path (it's split off the resolved caption), so
  a failure fell back to `Figure {figure}` — and `figure` is the **page-local
  ordinal** ("the 2nd figure on p.42"), not the source's own numbering, so
  that fallback confidently named a figure that may not exist; (3)
  `captions.split_label`'s number pattern accepted only dotted forms
  (`3`, `12.4`, `A.2`), so **chapter-hyphenated numbering truncated**:
  "Figure 3-2. Two-slit interference." split into label `Figure 3` and rest
  `-2. Two-slit interference.`
- **Fix.** Failure traces now look the title up from `source_id` (a local
  SQLite read on an already-failing path, degrading to an unnamed chip if it
  too fails, so it can never mask the original error) and carry an
  **attempted** label — `figure 2 on p.42` — which says what was asked for
  instead of asserting a number. The label regex accepts hyphen/en-dash/
  em-dash numbering, but only when digits follow immediately, so a spaced
  "Figure 3 - A single slit" keeps its dash in the caption.
- **Lesson / guard.** *A fallback that states a fact is worse than one that
  states a request.* "Figure 1" reads as the source's own label; "figure 1 on
  p.72" can only be read as the address that was tried — and the same
  mislabeling family as the Sarsa(λ) incident below, where our text asserted
  something about a figure we hadn't actually identified. Guarded by
  `test/curious_astronaut/agents/test_library_figures.py` (every emit path's chip
  contract, including the unknown-source and lookup-explodes degradations)
  and the hyphen/en-dash/spaced-dash cases in `test_captions.py`. Note the
  hyphen truncation was found *by writing the test*, not by the browser
  round — the assertion "Figure 3-2 beats the ordinal" simply failed.

### The Sarsa(λ) figure that "didn't exist" — three stacked reasons a captioned textbook figure was unminable

*Found by Patrick browser-testing the v5.28.0 fixes (2026-07-18): asked for
Figure 12.9 (Sarsa(λ)'s backup diagram) by name; the tool insisted the book
had no such extractable figure — while the PDF plainly captions it on p326.*

- **Symptom.** `show_source_figure` reported "no extractable figures" for a
  properly captioned, numbered textbook figure, and the model relayed the
  miss as "returned as uncaptioned inline diagrams" (parroting our error
  text's parenthetical).
- **Root cause.** Three independent gaps, uncovered one beneath the next:
  (1) **paper-sized mining caps** — `extract_floats` stopped at 80 pages /
  12 floats, so a 548-page textbook's manifest ended in chapter 2 and
  everything beyond was invisible; (2) with the caps lifted, the diagram was
  *still* missed because it's drawn as a **swarm of tiny vector pieces**
  (arrow/node clusters of 200–1200 pt²), every one below the 4000 pt²
  per-cluster floor that guarded against junk; (3) with small pieces
  admitted, contact-only chaining (8 pt pad) **couldn't walk the sparse
  diagram** — its pieces relate diagonally, 40–60 pt apart, so only one
  fragment near the caption seeded and the region fell under the size floor.
- **Fix.** Caps became the caller's, with book-sized `config.pdf.library_*`
  values for uploaded sources (paper values unchanged for OA mining); the
  size threshold moved from inputs to the answer (`_MIN_CLUSTER_AREA` now
  only drops dust; the grown region must clear `_MIN_REGION_AREA`); chaining
  became **axis-aware** (`_chain_near`: overlap in one axis, ≤ 60 pt gap in
  the other), which climbs the whole diagram from one seeded piece. Cached
  manifests re-mine via the `srcfloats:v3:` key bump. Verified on the real
  book: 119 floats cover-to-cover in ~6 s, Figure 12.9 mined and rendered;
  the spike corpus (attention/PPO/LDA) mines identically to before.
- **Lesson / guard.** Limits tuned for one corpus (papers) become silent
  data loss on another (books) — size caps belong to the call-site, and
  input-side quality filters discard evidence that only aggregates into
  significance (the swarm was junk piecewise, a figure collectively;
  threshold the *answer*). Guarded by `test_max_pages_cap` (caps are
  per-call), the region-floor behavior in the synthetic float tests, and
  this entry.

### The backup-diagrams incident — a tool that listed pages without captions invited figure hallucination

*Found by Patrick browser-testing the v5.28.0 library-figures branch
(2026-07-18): asked for Sutton & Barto's Bellman backup diagrams, got the
Chapter-2 bandit parameter study confidently captioned as backup diagrams.*

- **Symptom.** The librarian attached a real, correctly-rendered figure
  (image and caption agreed — extraction was NOT at fault) whose content had
  nothing to do with the prose describing it: the model presented Figure 2.6
  (bandit parameter study) as "the backup diagrams for the Bellman optimality
  equations".
- **Root cause.** Three stacked design gaps, reconstructed from
  `data/curious-astronaut.log`. (1) The wanted backup diagrams are **uncaptioned inline
  graphics** — invisible to caption-anchored mining (the documented
  limitation, and textbooks hit it hard). (2) The tool's wrong-page message
  listed the pages that DO have figures **as bare page numbers** — an open
  invitation to grab blind, which the model did (pages 86, 116 missed → it
  took page 60's figure). (3) The success result **didn't echo the caption**,
  so the model never had a chance to notice the mismatch before describing
  the figure as what it wanted it to be.
- **Fix.** `resolve_page_figure`'s miss message now lists candidates **with
  their captions** ("only attach one if its caption matches — otherwise
  explain in prose"); `attach_source_figure`'s success result **echoes the
  attached caption** with describe-only-as-captioned instructions; both
  agents' prompts forbid attaching an unrelated figure as a stand-in.
- **Lesson / guard.** A tool result is the model's only eyes: any affordance
  it lists ("figures exist on pages…") WILL be used, so steering text must
  carry enough information (captions) to be used *correctly* — and every
  attach-style action should echo what was actually attached, because the
  model otherwise fills the gap with what it expected. Guarded by
  `test_resolve_page_figure_miss_lists_candidates_with_captions` and the
  caption-echo text in `agents/library_figures.py`.

### Rule spans that never grew — PyMuPDF's `Rect | Rect` silently ignores empty rects

*Found during the v5.27.0 PDF-figure-mining spike (2026-07-18), in the
booktabs-table extractor.*

- **Symptom.** Caption-anchored table extraction found its seed rule but every
  span came back one-rule tall, so booktabs tables (attention's Tables 1–2,
  PPO's Table 1) all reported "no region" — while the identical logic,
  hand-traced with the same coordinates, was obviously correct. Instrumented
  prints showed the seed found, `same_width` true, `step` in range… and the
  union unchanged after the loop.
- **Root cause.** A hairline rule is a **zero-height rect**, which PyMuPDF
  considers *empty* (`is_empty`: `y0 >= y1` — height-0 qualifies), and
  `Rect.__or__` **ignores empty operands entirely** — `span | rule` returns
  `span` unchanged, no error. Every union in the span-growing loop was a
  silent no-op.
- **Fix.** Build spans from raw coordinates (`min`/`max` over `y0`/`y1`),
  never with `|`, in `services/pdf/floats.py::_rule_span` (and
  `_algorithm_region`, written coordinate-wise from the start).
- **Lesson / guard.** When geometry comes from *drawings*, degenerate rects
  are the norm, not the exception — hairline rules ARE the anatomy of tables
  and algorithm floats, so any PyMuPDF rect-algebra over them must be
  audited for empty-operand semantics (`|`, `&`, `contains` all special-case
  empty). Guarded by the synthetic-PDF tests in
  `test/curious_astronaut/services/pdf/test_floats.py` (`draw_line` produces exactly such
  height-0 rects; the booktabs and algorithm tests fail if `|` sneaks back),
  and by comments at both construction sites.

### The citations ingest slowed 3x across a release — and the process itself was the state that grew

*Found on the 2026-07-15 first-full-release ingest (filed as the "O(n²)" Backlog
ticket); root-caused & fixed on the `ingest-append-mode` branch (2026-07-17) —
a branch named for the hypothesis that turned out to be wrong.*

- **Symptom.** Per-shard cost climbed steadily across the 390-shard citations
  ingest: 26.5 s/shard for the first ten, 76.0 for the last (2.9x); ~5.7h total
  against the ~2.2h a single-shard benchmark predicted. Looked like O(n²) in
  shards-done.
- **Root cause.** Two superimposed effects, neither the filed suspect. The filed
  theory — `OVERWRITE_OR_IGNORE` + `FILENAME_PATTERN '<stem>_{i}'` forcing DuckDB
  to re-scan the ~400k accumulated partition files per shard, fixable with
  `APPEND` mode — **benchmarked as false**: a shard-sized write into the *real*
  399,360-file end-of-release tree costs the same as into an empty dir, both
  modes (DuckDB 1.5.4). What the `_done` marker mtimes (a complete per-shard
  timeline the run left behind) plus five benchmarks actually showed:
  **(1)** the sharp step at shard 241 sits exactly on the export-batch boundary —
  batch-2 shards carry **39% more edge rows** (83.1 vs 59.7 MB Parquet out), so
  ~half the "degradation" was just bigger jobs; **(2)** the rest is the
  partitioned write slowing down **per process**: the same COPY repeated in one
  process degraded 3.04x in 8 minutes *with its output deleted every iteration*,
  survived a DuckDB reconnect without a blip (so not connection state), left CPU
  perf counters flat (not thermal) and Defender at 0 CPU (not AV), spared
  single-file COPYs of the identical sorted+zstd payload — and reset to cold
  speed with every fresh process. Fingerprint: allocator/heap wear from cycling
  1024 per-partition writers, ~0.1s added per COPY, matching the real run's
  ~0.08 s/shard slope.
- **Fix.** `ingest.py::_ingest_citations_shards`: shards route through a
  **single-worker `ProcessPoolExecutor` with `max_tasks_per_child =
  _SHARDS_PER_WORKER` (16)** — the child is replaced before wear accumulates,
  holding every shard near cold speed for ~0.3s respawn per cycle. Markers stay
  parent-written after the worker returns (completion is never recorded ahead of
  rows on disk); runs with ≤ one quota pending stay in-process, so the test
  fixtures and a resumed run's tail pay no spawn. A/B through the real
  `ingest_release`: in-process 2.42 → 4.70 s over 20 shards; recycled saws back
  to 2.48 s at shard 17. Guard: `test_ingest.py`'s recycled-worker test pins the
  pool path (markers, rows, layout) with the quota shrunk to 2.
- **Lesson / guard.** v5.6.0's lesson said *benchmark against a populated tree,
  not an empty one* — right instinct, wrong variable: the tree was innocent; the
  **process age** was the state that grew. When a long batch job degrades,
  reconstruct the real timeline first (marker/file mtimes are a free flight
  recorder), then bisect the layers — same tree/fresh tree, same
  connection/fresh connection, same process/fresh process — before trusting any
  named suspect. And a fix that's mechanism-proof (recycle the process) beats
  one that needs the mechanism named: whatever inside the CRT heap is actually
  wearing out, a bounded process lifetime caps it by construction.

*Found & fixed on the `budget-vocabulary` branch (2026-07-16), while re-executing
the notebooks after a vocabulary rename.*

- **Symptom.** None. That's the entry's whole point. `research/cite_budget/analyze.ipynb`
  and `research/latest_gap/analyze.ipynb` both looked fine in git — committed
  outputs, plausible numbers, prose that matched the code. They simply could not
  run. `jupyter nbconvert --execute` died on the first code cell of each with a
  `FileNotFoundError`.
- **Root cause.** Both loaded their corpus from `../../ml_pipelines/<name>/corpus.csv`.
  The **src-layout migration** moved the pipelines to `src/ml_pipelines/`, and the
  notebooks' relative paths were never updated — from `research/<name>/`, `../../`
  is the repo root, so the path resolves to a directory that no longer exists. The
  third notebook (`live_pool_validation`) was written *after* the migration and
  correctly says `../../src/ml_pipelines/...`, which is why the breakage looked
  like a quirk of two files rather than a class of rot.
  **Why nobody noticed:** the gate has five sessions and none of them execute a
  notebook. `precommit` lints notebook *identifiers* (`bin/check_identifiers.py`
  covers `.ipynb`), so notebooks are touched by CI just enough to feel covered
  while their actual correctness — does this still run? do the numbers still hold?
  — is checked by nobody. The committed outputs are indistinguishable from fresh
  ones, so the write-ups silently became historical artifacts of whenever they
  last ran on someone's machine.
- **Fix.** Both paths corrected to `../../src/ml_pipelines/...`
  (`research/cite_budget/analyze.ipynb`, `research/latest_gap/analyze.ipynb`), and
  both notebooks re-executed. Two further staleness bugs surfaced the moment they
  actually ran, having been frozen behind the failure: `cite_budget`'s cap-grid
  discovery used `col.startswith("n_star_k")` against columns that had been
  renamed, and its final cell pointed at `ml_pipelines/models/cite_budget.joblib`,
  a path that hasn't existed for several versions.
- **Lesson / guard.** **A committed notebook output is a claim, and nothing was
  checking it.** The re-executed `cite_budget` notebook now reproduces
  `CV R2 = 0.680`, matching the committed `model.metadata.json`'s
  `cv_r2 = 0.6804741428173474` — that agreement is the real check, and it was
  unavailable while the notebook couldn't run. No automated guard exists yet: a
  nox session that executes the three notebooks would catch this class outright,
  but two of them read committed corpora (cheap, offline) while any future one
  might not, so it needs a moment's design rather than a reflex. **Filed as a
  Backlog item.** Until then, the rule of thumb: if you change a path, a column
  name, or an artifact location, re-execute the notebooks — they will not tell you
  themselves.

### The corpus ingest wrote 3.5 KB Parquet files — one DuckDB default against our 1024 buckets

*Found & fixed on the `corpus-ingest-perf` branch (2026-07-15), while the first full release was ingesting.*

- **Symptom.** The ingest was "really slow" — 2.8 min/shard, ~18h projected for 390
  citations shards, having managed 18. Merely *listing* the output directory timed
  out after five minutes. Nothing looked broken; it was just never going to finish.
- **Root cause.** **`partitioned_write_max_open_files` defaults to 100**, and we
  partition into `NBUCKETS = 1024`. A `PARTITION_BY` spanning more partitions than
  DuckDB can hold open must close and reopen them as it cycles — and a closed
  Parquet file can't be appended to, so **every reopen starts a new file**. One
  shard produced ~21k files averaging **3.5 KB**, nearly all Parquet footer rather
  than data, on course for ~8M files. Sequential throughput was never the
  bottleneck; **file creation** was. Two aggravators: the corpus sat on the box's
  only spinning disk (an SMR 5400-RPM drive, beside two idle NVMe SSDs), where
  every file create is a seek; and `_connect()` pinned `threads=8` /
  `memory_limit='8GB'` while DuckDB would have sized itself to the machine (16 /
  25 GiB) — *below* its defaults, contradicting the function's own docstring ("the
  ingest is the one place we want DuckDB to use the whole box"), and the tighter
  memory made the premature flushing worse.
- **Fix.** Raise the limit past `NBUCKETS` and stop under-provisioning
  (`corpus/ingest.py::_connect`). One shard, measured: **1024 files across 1024
  buckets — exactly 1.0 each, at 61 KB** (was ~21 per bucket at 3.5 KB); 98.2s on
  the HDD (was ~168s) and **20.6s on NVMe**. Since `raw/` is read once
  sequentially — which a spinning disk does fine — while the Parquet absorbs all
  the partitioned writes, a new optional `config.storage.s2_corpus_parquet_dir`
  lets the two halves live on different drives; `paths.release_paths()` wires both
  roots so a hand-built `ReleasePaths` can't silently ignore the split.
- **Lesson / guard.** **A partition count is a contract with your writer, not just
  a read-side choice** — 1024 buckets were picked to make a seed lookup touch
  ~1/1024 of the edge list, and nothing connected that to a write-side default four
  orders of magnitude away. The corpus README now states the coupling: *changing
  `NBUCKETS` must move `partitioned_write_max_open_files` with it*. Second lesson,
  learned when the 2.2h estimate became 5.7h: **benchmark a bulk job against a
  populated tree, not an empty one** — per-shard cost isn't constant when the job's
  own output becomes part of its input state (see the O(n²) backlog ticket).

### Field Landmarks were never landmarks — the relation rode a pager built for something else

*Found & fixed on the `s2-fallback-density-budget` branch (Patrick's browser test, 2026-07-15).*

- **Symptom.** On the s2 provider, DQN's "Field Landmarks" were 2024–2025 LLM-agent
  surveys — the top one a 394-cite paper called *Trust in AI*. Not one of the
  citers anyone would name (AlphaGo, CQL, Decision Transformer) appeared, and the
  whole 1096-node graph crammed into the last two years of a thirteen-year history.
  Easy to read as "the ~10k offset ceiling, nothing to be done".
- **Root cause.** Not the ceiling — the **stop condition**. `_fetch_citers(deep=True)`
  paged only until the rolling 12-month `latest` window was covered, then quit at
  the first page holding no in-window citer. Landmarks were never its goal: v3.1.0
  mined them from *past* the ceiling (`_mined_landmarks`), v3.4.0 added deep paging
  to fill `latest`, and v4.0.0 retired the mining once OpenAlex's sorted `cites:`
  made it redundant. That left `landmark` quietly living off the `latest` pager's
  one-page overshoot — and when v5.0.0 promoted s2 back to a first-class provider,
  nothing replaced the mining. Measured on DQN: page 1 held **exactly one**
  in-window citer, page 2 held none, so paging stopped at offset 2000 with a pool
  covering 2024–2025. The full reachable list runs back to **2019** and holds CQL,
  Decision Transformer and Dota 2 — six-sevenths of it was never fetched.
- **Fix.** Page the whole reachable list, stopping only at the list's end or the
  ceiling (`semantic_scholar/traversal.py`). `latest` is byte-identical (every
  deeper page is older than the window); the landmark pool goes 1999 → 7999. Cold
  builds cost more, scaling with the citer list (measured: QMIX 4 pages / ~8s, DQN
  9 pages / ~15s, against ~3 before). Also corrected **`_MAX_OFFSET` 9000 → 8000**:
  S2 400s `offset=9000&limit=1000` (verified on two seeds) while 8000 serves, so
  the old constant fired one doomed request per deep build — masked because the
  window break almost always tripped first.
- **Lesson / guard.** **When you retire a capability, audit what was quietly
  depending on the scaffolding it leaves behind.** Deleting the mining was right;
  what went unnoticed is that `landmark` had no source of its own afterwards and
  silently inherited a pager optimising for a different relation. The code even
  said so ("fill the latest window + reachable mid band") and read as intentional.
  Guarded by `test_citation_relations_pages_past_the_latest_window`, which pins
  that an out-of-window page no longer stops the walk.

### The cite-budget model was sizing a pool it was never trained on

*Found & fixed on the `s2-fallback-density-budget` branch (2026-07-15).*

- **Symptom.** With `cite_limit: null` (unbounded) the s2 live path still shipped
  exactly 63 landmarks for DQN — and they piled into two years rather than reading
  as a map of the field.
- **Root cause.** `adaptive_cite_limit` predicts the landmark budget from the seed's
  **age + citation count**, and its label was collected over **OpenAlex** pools —
  where a seed's citers are ranked across its *whole* history. It reads DQN's
  age=13 and infers "old classic, landmarks spread over decades, afford ~63". The
  live S2 pool is truncated at the offset ceiling (2019+, not 2013+), so 63 lands
  three times denser than the label ever meant. The features transferred; the
  *label* didn't. `cite_limit: null` was a red herring — with the adaptive toggle on,
  config is only the ceiling the model clamps against, so a `null` can only ever
  raise a cap the model is already far under.
- **Fix.** The live path stops predicting and reads the pool it already holds
  (`budget.select_landmarks`) — the model's own rationale (don't fetch a pool just
  to size a trim) doesn't apply where the pool is in memory. The model still serves
  the ranked paths (OpenAlex, the offline corpus), where its premise holds.
- **Lesson / guard.** **A model's training distribution is part of its contract, and
  identical features don't make two sources interchangeable.** The skew was invisible
  because the inputs were legal and the output was plausible. It surfaced only by
  running the model's own label rule against the served pool: 63 predicted, 29
  admitted. `test_live_s2_fallback_selects_instead_of_predicting` pins which path
  gets which rule.

### Two vertical lines in the Timeline — date-poor papers handed a guaranteed quota

*Found & fixed on the `s2-fallback-density-budget` branch (Patrick's browser test, 2026-07-15).*

- **Symptom.** QMIX's Timeline drew two bare vertical bars of ~12 nodes each: one
  skewered through the seed, one at the graph's right edge (visible with the Latest
  chip off).
- **Root cause.** Two mechanisms, one theme — **papers S2 gave no `publicationDate`**,
  each handed a full `PER_YEAR_CAP` bucket by the new per-year landmark band:
  1. *At the seed.* Citers with **no year** were given their own bucket, then
     `useTimeline`'s `noDateX` parked every one of them on the seed's exact x. The
     placement was a deliberate old decision (S2 not knowing a date isn't evidence a
     paper is old) and reasonable per-node — it just never accounted for *all* of
     them landing on one pixel column.
  2. *At the right edge.* `_is_latest` required a `pub_date`, so a **2026** citer
     without one was filed as a *historic* landmark — nonsense for a months-old
     paper. With no month it pinned to the 2026 gridline, and with Latest hidden
     those 12 stood alone.
  In both cases the band's per-year cap didn't cause the bad data, it **guaranteed
  twelve of it**: the buckets were filled by PDF-extraction stubs ("This paper is
  included in the Proceedings of…") that no citation ranking would otherwise reach.
- **Fix.** `select_landmarks` drops undated citers rather than bucketing them (a
  landmark is "top-cited citer *of year Y*" — a claim a yearless paper can't make);
  `_is_latest` falls back to `year` when there's no date, so a post-cutoff year is
  frontier, not history (the cutoff's own year stays a landmark — ambiguous, and
  misfiling a landmark as frontier is the worse error); `_latest_order` gives the
  sort the same fallback so reveal order matches on-screen order; and Timeline now
  filters undated papers out of the view entirely (`GraphExplorer`'s `nodeOk`),
  `noDateX` deleted. QMIX landmarks 120 → 96 (8 years × 12, no junk).
- **Lesson / guard.** **A rule that guarantees N of something will find N of the
  worst things your data has** — quotas are only as good as the pool's floor. And
  *no date is not an unknown position; it's the absence of a claim* — a time axis
  should decline to place it rather than guess. Guarded by
  `test_undated_citers_are_dropped_not_banded`,
  `test_citation_relations_year_settles_a_dateless_citer_inside_the_window`, and
  `frontend/test/graph/hooks/useTimeline.test.tsx`.

### `bin/setup` left a venv where `import anthropic` failed — two dists, one import package

*Found & fixed on the `s2-fallback-density-budget` branch (2026-07-15).*

- **Symptom.** After a routine session-start `bin/setup.bat`, the **entire backend
  suite failed to collect** — 14 collection errors, all from `import anthropic`
  raising `ModuleNotFoundError: No module named 'docstring_parser'`. Nothing in the
  working tree had touched either package.
- **Root cause.** `1609833` correctly removed **pydoclint** from the project env
  (it pins `docstring-parser-fork`, which collides with the mainline
  `docstring-parser` that `anthropic` requires). But both distributions install the
  **same `docstring_parser/` import package**, so uv's uninstall of the fork
  **deleted the directory the mainline dist owns** — leaving `docstring_parser-0.18.0.dist-info`
  behind with no code beside it. uv therefore believed the package was installed
  and `uv sync` was a no-op: a broken env that reports itself as current.
- **Fix.** `uv sync --reinstall-package docstring-parser`. Only bites machines whose
  env still had the fork when they pull `1609833`; a fresh checkout is unaffected —
  which is exactly why it survived CI and landed on `main`.
- **Lesson / guard.** **Uninstalling one of two distributions that share an import
  package can silently maim the survivor, and `uv sync` won't detect it** — its
  metadata says installed. If an import breaks for a package nothing changed, check
  whether the *directory* still exists before trusting the resolver. The trailhead
  is the pinned comment in `pyproject.toml`'s dev group explaining the collision.

### A running research agent bled its discoveries into the next graph

*Found & fixed on the `provider-aware-agents` branch (Patrick's browser test, 2026-07-13).*

- **Symptom.** Switching providers (or otherwise re-seeding) **while the research
  agent was mid-search** left the agent running in the background; when the new
  graph rendered, its `expand_node`/`search_papers` discoveries streamed into the
  **new** graph's view — papers that had nothing to do with it.
- **Root cause.** The assistant panel (`Teacher`) is keyed on the workspace
  `epoch`, so every graph change remounts it — but `useConversation` had **no
  abort-on-unmount**. The old instance's in-flight `streamAsk` / `streamLecture`
  fetches kept running after unmount (closures persist), and their `onDiscovery`
  callbacks kept dispatching `discoveryMerged` into the store — which now held the
  *new* graph (`loadGraph.fulfilled` had reset `discoveredNodes` to `[]`, so the
  stale finds landed on a clean slate).
- **Fix.** An unmount cleanup in `useConversation` aborts the Q&A controller and
  every lecture controller (`teacher/useConversation.ts`), so a provider switch /
  re-seed / Home / restore stops any running stream. Captures the ref *objects*
  so the cleanup reads their live `.current` at unmount.
- **Lesson / guard.** **A remount does not stop an in-flight async stream** — the
  fetch and its dispatch callbacks outlive the component unless explicitly
  aborted. Any component that streams into shared (Redux) state and remounts on a
  context change needs an abort-on-unmount, or its stale stream mutates the new
  context's state.

### Topic-search nodes never rendered — the view filter silently ate edge-less nodes

*Found & fixed on the `provider-aware-agents` branch (Patrick's browser test, 2026-07-13).*

- **Symptom.** The researcher's `search_papers` clearly ran (trace chips, "N new"),
  but the pink **`search`** nodes never appeared on the canvas — under *either*
  provider. Expand's citation/similar nodes showed fine.
- **Root cause.** GraphExplorer's `view` filter shows a neighbor only when it's
  **`reachable`** — i.e., at least one *enabled edge* touches it (that's how a
  relation chip trims the graph). But an **ungrounded topic-search hit has no edge
  at all** (it floats near the seed — "the link is topical, not verified"), so it
  was never in `reachable` → always filtered out. A latent bug since the filter
  became reachability-based (the per-relation count sliders' retirement); it only
  surfaced now, exercising search heavily.
- **Fix.** Track a `linked` set (nodes with ANY edge) alongside `reachable`
  (`graph/GraphExplorer.tsx`). A node that's genuinely edge-less is shown when its
  own relation is enabled (`search` is always-on); a node hidden merely because
  its relation is off (it has edges, just none enabled) still hides.
- **Lesson / guard.** **Reachability filtering has a blind spot for nodes with no
  edges** — they can't be "reached." Any relation that legitimately produces
  edge-less nodes (topic search here) needs an explicit path in the node filter,
  not just the edge filter.

### `'node'` KeyError ending some OpenAlex-graph chats — a two-shapes search mismatch

*Found & fixed on the `provider-aware-agents` branch (Patrick's browser test, 2026-07-13).*

- **Symptom.** On an **OpenAlex** graph, *some* researcher answers ended with a
  bare red **`'node'`** error after the prose had already streamed — but only
  sometimes (many chats were fine).
- **Root cause.** Two providers, **two search return shapes.** `s2.search_papers`
  returns the traversal shape `[{"node": …}]`; `openalex.search_papers` returns
  **bare** node dicts `[{id, …}]` (the shape the *seed-search* discovery path
  wants). The researcher's `search_papers` tool — and `agents/traversal.search`'s
  contract — expect `[{"node": …}]` and do `hit["node"]`, so under OpenAlex that
  raised `KeyError('node')`. The orchestrator caught it and surfaced
  `str(exc)` = `"'node'"`. It was **rare because it only fired when the model
  chose the `search_papers` tool** (read/expand-only answers never hit it). Same
  bug hid the pink **`search` relation** — the tool crashed before adding any of
  its search-tagged nodes, so an OpenAlex graph only ever showed expand's
  citation/similar finds.
- **Fix.** Wrap OpenAlex's bare nodes into `[{"node": …}]` at the agent boundary
  (`agents/traversal.search`), honoring the function's documented shape for both
  providers. (A test fake had *masked* this by returning the wrapped shape; it now
  mirrors the real bare-node return.)
- **Lesson / guard.** **When two backends fill one interface, pin the shared
  return *shape* in a test, and make fakes mirror the real contract — not a
  convenient stand-in.** The fake that returned `{"node": …}` for a function that
  really returns bare dicts is why the seam passed CI but failed live.

### OpenAlex detail hydration nulled out a known arXiv id — arXiv tags vanished

*Found & fixed on the `provider-reach` branch (Patrick's browser test, 2026-07-13).*

- **Symptom.** Under the **OpenAlex** provider, a paper's detail panel showed its
  **OpenAlex tags** but not its **arXiv tags** — even for papers plainly on arXiv
  (e.g. Prioritized Experience Replay, `1511.05952`, whose arXiv id OpenAlex
  *does* expose). The arXiv-tags section just never appeared.
- **Root cause.** The arXiv category tags are fetched by the node's `arxiv_id`.
  `openalex.node()` *always* emits an `arxiv_id` key — a value **or `null`**.
  Clicking a node hydrates its detail from the **exact** OpenAlex record (by DOI);
  for a paper whose canonical OA record is the *published* version, that record
  carries **no arXiv location**, so hydration returns `arxiv_id: null`. The
  detail-panel merge `{...node, ...details}` then let that present-but-null key
  **overwrite** the `arxiv_id` the graph build had already extracted (from the
  neighbor traversal's `locations`) → `selected.arxiv_id` went null → the tags
  fetch was skipped. So we *had* the id and threw it away.
- **Fix.** The merge now coalesces: `arxiv_id: detail.arxiv_id ?? node.arxiv_id`
  (`detail/useSelection.ts`), preserving a known id when hydration doesn't supply
  one. arXiv tags now show whenever OpenAlex exposes the id at build time.
- **Lesson / guard.** **A spread-merge of a partial record is dangerous when the
  patch emits keys with `null` values** — `{...a, ...b}` lets `b`'s explicit
  `null` clobber `a`'s good value, unlike an "only fill what's missing" merge.
  When a normalizer always includes a field (even as null), coalesce the ones
  that shouldn't regress. (The genuine OA gap remains: a published-only record
  with no arXiv location has no id to show — that's data, not this bug.)

### Alt+Shift+drag never added to the node selection (Windows)

*Found & fixed on the `node-selector` branch (2026-07-12).*

- **Symptom.** The node selector's other gestures worked — alt-drag picked a
  cluster, shift-click toggled one, alt-click cleared — but the **Alt+Shift+drag
  "add this rectangle to the pick"** gesture did nothing (or panned/replaced
  instead). Only that one modifier combo was dead, and only on Windows.
- **Root cause.** **Alt+Shift is the OS keyboard-layout switch on Windows.** The
  moment both were held, Windows grabbed the combo: the browser never saw a
  clean `event.shiftKey` mid-drag, and the layout-switch focus change fired a
  window `blur` — which our `useMarquee` used to **disarm** the capture overlay,
  so the mousedown fell through to react-force-graph and panned instead of
  marqueeing. Nothing wrong with the code's logic (the reducer + a jsdom test of
  the shift branch both passed) — the gesture was simply un-triggerable on the
  target OS.
- **Fix.** Dropped the "replace vs. add" modifier split entirely and made the
  marquee **additive**: every alt-drag unions its rectangle onto the pick (reset
  is alt-click empty / Clear). No second modifier, so no OS collision. The
  `shiftKey` branch and its test are gone; a new test drives two sweeps and
  asserts they accumulate.
- **Lesson / guard.** **Don't build gestures on OS-reserved modifier combos** —
  Alt+Shift (layout switch) and Ctrl+Alt (AltGr on international keyboards) are
  claimed by the platform before the browser sees them, and a passing unit test
  proves nothing about whether a human can actually *fire* the gesture.
  Single-modifier drags (Alt alone here) are safe; anything richer needs an
  in-app affordance (a mode toggle, a button), not a chord.

### "Event loop is closed" when several lectures stream at once

*Found & fixed on the `color-lecture-buttons` branch (2026-07-11).*

- **Symptom.** Playing all four lectures at once (each button clicked before the
  last finished) surfaced a red **`Event loop is closed`** error in the assistant
  panel. The lectures still played — the error was cosmetic — but it looked
  broken. It only ever appeared under **concurrency**; a single lecture at a time
  never triggered it.
- **Root cause.** The agents, and the one **shared Anthropic `AsyncClient`** they
  hold, are module-level singletons — but `agents/streams.py::drive` opened a
  **fresh `asyncio` event loop per call and closed it at the end**. Fine
  sequentially. But Flask is threaded, so concurrent lectures each ran `drive` on
  their **own** loop over that **one shared httpx connection pool** — and a pool
  binds to the first loop that touches it. The first stream to finish closed
  *its* loop, tearing the pool out from under the streams still running on it →
  `Event loop is closed`.
- **Fix.** `streams.py` now runs all agent async work on **one long-lived event
  loop** (a daemon thread; request threads reach it via
  `asyncio.run_coroutine_threadsafe`). The shared client stays bound to a single
  loop for the process's life, and asyncio multiplexes the concurrent streams the
  way it's meant to. `drive`'s external contract — a sync generator yielding one
  event at a time, context manager always exited — is unchanged, so the lecturer
  and researcher both benefit with no caller edits.
- **Lesson / guard.** A shared async client and a per-call event loop are
  incompatible the moment anything runs concurrently — the loop a pooled
  connection was born on must outlive every stream using it. New test
  `test/curious_astronaut/agents/test_streams.py` drives **8 streams concurrently** and
  asserts they all complete cleanly (the prior suite only ever drove one at a
  time, so it couldn't have caught this).

### The same paper as two (actually three) nodes — cross-source identity in the hybrid graph

*Found & fixed in v4.5.1 (2026-07-10).*

- **Symptom.** Seeding on DQN showed "Continuous control with deep reinforcement
  learning" as **two** node instances, each with a partial view of the paper
  (different rels, wildly different citation counts). An audit of the four
  cached graphs found 24/11/43/30 duplicate-title groups — the graph had been
  quietly double-counting papers since the v4.0.0 hybrid.
- **Root cause.** The node table was keyed by raw id, but the hybrid ships
  **two id schemes**: S2 relations (references, similar) carry bare paperIds
  while OpenAlex citers carry `DOI:`/`ARXIV:`/`W…` ids. The "duplicate" was
  actually **three** sightings — an OpenAlex `ARXIV:` citer, an OpenAlex `DOI:`
  citer from a *duplicate OpenAlex work* (verified live: two QMIX works share
  one DOI), and an S2-paperId similar hit — each minting its own node.
- **Fix.** `build.py::add_neighbor` resolves identity through the **arXiv id**,
  the one id both sources agree on: first sighting wins the node slot, later
  sightings append their rels and upgrade fields they know better
  (`_upgrade_node`: max `citation_count` — S2's counts are far more complete —
  fill-if-None for summary/date fields). `add_neighbor` returns the canonical
  id and the edge loops use it; `add_edge` skips self-loops and duplicate
  `(source, target, type)` triples with ranks staying compact; `counts` are
  post-dedupe. The seed registers its own arXiv id, so a citer that IS the seed
  under another id merges instead of self-looping. Two pinned tests.
- **Lesson / guard.** A graph fed by two sources needs an explicit **identity
  key**, not "whatever id arrived". The known residual is deliberate: a
  journal-DOI record vs. its preprint twin where neither side carries the arXiv
  id can't merge — title matching was rejected as riskier than the rare leftover
  duplicate (same-title distinct papers exist, e.g. Living Reviews editions).

## Upstream — their bug, our problem

Root cause outside our code: a provider's data or service. We can't fix these,
only work around them — so the entry exists to explain why some piece of our code
looks paranoid, and to stop a later cleanup from quietly removing the guard.
**Fix** here means *our* workaround, not a repair; **Lesson / guard** is what keeps
us honest when their data changes again.

### Gemini lectures arrived all at once, not beat by beat (v9.72.0)

- **Symptom.** On Gemini (`google:gemini-flash-latest` as the lecturer), a
  lecture showed nothing until it was finished, then every beat at once
  (Patrick, 2026-12-17). The same lecture on Anthropic or OpenAI arrives a
  beat at a time.
- **Root cause.** The lecturer's beats are its structured output, which by
  default comes back as a call to pydantic-ai's output tool, and
  `streamed_beats` cuts beats out of that call's *argument deltas* as they
  stream. Gemini never streams a function call's arguments: each
  `function_call` part arrives whole, its `args` already a dict
  (pydantic-ai 1.53's `GoogleModel` hands it to `handle_tool_call_delta`
  once). With no string deltas to parse, nothing was emitted until the final
  result flushed every beat.
- **Fix.** `lecturer/main.py`'s `_writes_beats_as_text` (true for a
  `GoogleModel`): on Gemini the run overrides `output_type` with
  `NativeOutput(list[beat])`, so the beats come as JSON written in streamed
  text (the same `{"response": [...]}` envelope), and `streamed_beats`
  partial-parses the text deltas exactly as it does the tool's arguments.
  The guided read shares the function, so it streams on Gemini too.
- **Lesson / guard.** `test_gemini_writes_its_beats_as_text` and
  `test_beats_written_as_text_stream_out_one_at_a_time` (which fails on the
  old tool-delta-only parser). Tool output stays the default for every other
  vendor, as the most dependable way to get the exact shape; the Gemini
  branch looks like an arbitrary special case, but it's the only vendor whose
  tool calls don't stream. Ollama may also send its tool calls whole (not yet
  checked): the same symptom there wants the same branch.

### DQN's target printed as red LaTeX source in the reader (v9.42.1)

- **Symptom.** In DQN (1312.5602)'s Algorithm 1, the "Set y_j = …" line showed
  its raw LaTeX in red instead of the two-case brace (terminal vs.
  non-terminal), while every other formula in the listing typeset fine.
- **Root cause.** arXiv's HTML render is made by LaTeXML, which writes every
  array with a vertical-position argument, nearly always empty:
  `\begin{array}[]{l l}`. That's valid LaTeX, but KaTeX's `array` takes no
  optional argument, reads the `[` as the column spec, and stops with
  `Unknown column alignment: [`. `throwOnError: false` is why it showed red
  source rather than throwing.
- **Fix.** `integrations/arxiv/document.py`'s `_latex()` strips the argument
  (`_POSITION_ARGUMENT`: empty, `[t]`, `[b]` or `[c]` after `\begin{array}`,
  `subarray` or `tabular`). `_PARSE_VERSION` 4 → 5, so documents cached by
  the old parse are re-parsed instead of served broken for 30 days.
- **Lesson / guard.** `test_array_position_argument_is_dropped_for_katex`. The
  regex looks unnecessary because the `[]` is legal LaTeX; it's there for
  KaTeX, so don't remove it in a cleanup. Figure captions (`figures.py`) and
  `fulltext.py` still pass `alttext` through untouched, like the
  `\resizebox` cleanup before it.

### Free papers with no PDF link in either provider (v9.26.0)

- **Symptom.** The Reader showed no PDF for papers anyone can download:
  EDBT 2026's "Benchmarking Multi-Tenant Architectures in PostgreSQL"
  (`openproceedings.org/…/paper-172.pdf`) and CIDR 2005's "Automatic
  Performance Diagnosis and Tuning in Oracle" (`cidrdb.org/…/P07.pdf`).
- **Root cause.** Their data, not our download: both URLs fetch as real PDFs
  with our User-Agent. Semantic Scholar's `openAccessPdf.url` is empty for
  both, `isOpenAccess: false`. OpenAlex calls the EDBT paper open access
  ("green") with `pdf_url: null` on every location; its only link is the DOI
  landing page, which redirects straight to the PDF. The CIDR paper has no
  DOI, OpenAlex says "closed", and its one link (a wisc.edu copy) answers 403.
- **Fix.** `services/pdf/resolve.py` tries more than PDF links: the landing
  pages of OpenAlex's open-access locations (`openalex.nodes.landing_urls`),
  then `https://doi.org/<doi>` last. `fetch_pdf` rejects a non-PDF at its
  first bytes, so a paywall's login page costs one small read. The CIDR
  paper is still unreached: dblp.org lists the working copy, but its
  anti-bot check turns automated clients away, and we don't get around that.
- **Lesson / guard.** A provider's "no PDF" is not "no free PDF". The DOI
  candidate looks redundant next to OpenAlex's locations, and the early
  `%PDF` abort looks like premature optimisation; both are the workaround.
  `test_resolve.py` (the DOI tried last, EDBT's shape) and `test_fetch.py`
  (a page abandoned at its first chunk) keep them.

### LaTeXML's formula text isn't always LaTeX that KaTeX can typeset (v8.37.0)

- **Symptom.** In the Reader, a few of Soft Actor-Critic's (1801.01290)
  formulas showed as red source text, e.g.
  `\displaystyle\resizebox{22609920}{}{$\operatorname{\mathbb{E}}…$}`, and
  `\nicefrac` stayed literal. Its algorithm box lost its nesting: every line
  flush left.
- **Root cause.** **ar5iv's (LaTeXML's) output.** A formula's `alttext` keeps
  the author's box wrapper (`\resizebox`, `\scalebox`, `\adjustbox`) with a
  `$…$` inside, and macros from packages KaTeX doesn't implement. An
  algorithm's indentation is encoded as leading em/en/thin spaces
  (`\u2003\u2002`) in each `ltx_listingline`, which our whitespace tidying
  collapsed.
- **Fix (workaround).** `document._latex()` unwraps box commands by brace
  matching (an unbalanced one is left alone) and swaps known macros
  (`_MACRO_SWAPS`: `\nicefrac` → `\tfrac`); SAC went from 165 to 168 of 168
  formulas typesetting. `_listing()` sums the leading typographic spaces into
  an `indent` in em before tidying. The cache key carries `_PARSE_VERSION`,
  so a fix reaches documents already cached.
- **Lesson / guard.** Check a new paper by running all its formulas through
  KaTeX with `throwOnError: true`, not by eye; a new unsupported macro is a
  one-line `_MACRO_SWAPS` entry. Bump `_PARSE_VERSION` with any change to the
  parse's output. Tests: `test_box_wrappers_are_unwrapped_for_katex`,
  `test_macros_katex_lacks_are_swapped`,
  `test_algorithm_lines_keep_their_number_and_indent`.

### ar5iv answers a failed conversion with a 200 and an empty page (v8.37.0)

- **Symptom.** Adam (1412.6980) came back from ar5iv as HTTP 200, about 8 KB,
  titled "Untitled Document", with no body. A 404 is what the code expected
  for "no render".
- **Root cause.** **ar5iv's service.** Some papers it couldn't convert are
  served as a stub page rather than a 404. ar5iv is also often slow: on
  2026-10-23 four fetches timed out (two at the app's 30s, two with curl at
  90s and 150s).
- **Fix (workaround).** `document.parse_document()` reports a page with no
  sections and no abstract as `available: false`, the same as a 404, and the
  Reader says ar5iv couldn't convert the paper, with a link to the PDF. A
  timeout reads as `error` with Try again.
- **Lesson / guard.** Judge an ar5iv answer by its content, not its status.
  `test_a_page_with_no_body_is_unavailable`. The PDF fallback viewer (the
  Reader's stage 3 in the OnePager) is the real answer to both.
  `fulltext.get_fulltext()` doesn't check for the stub yet; it would hand
  the researcher an empty text.

### Semantic Scholar ships every citation edge twice — a release is two overlapping export batches

*Found on the `corpus-dedupe` branch (2026-07-16), an hour after the first full corpus went live.*

- **Symptom.** With the corpus finally serving, DQN's Field Landmarks came back
  **citation-sorted across all history and visibly right** — DDPG, Soft Actor-Critic,
  A3C, TRPO, Rainbow — but only **32 of them**, against an adaptive budget of 63. The
  relation was half-empty with no error anywhere, and the papers it *did* show were
  the correct ones, which is precisely why it looked fine.
- **Root cause.** **S2's own data.** A release's `citations` dataset is published as
  more than one export batch, and the batches **overlap**. The `2026-07-07` release
  advertises 390 shards — 240 stamped `…_00151_3g69z_…` and 150 stamped
  `…_00016_bxc9g_…` — and our download pulled exactly what their API listed. Together
  they carry **5,112,091,751 rows for ~2.7B distinct edges**: every edge lands about
  twice (DQN: 27,230 rows, 13,729 distinct — 1.98x). So a `LIMIT 63` in
  `landmark_citers` counted **rows, not papers**, and bought ~32 real landmarks.
  Two things hid it: `build.py`'s `add_edge` dedupes endpoints, so the *graph* stayed
  correct — just half-empty; and S2's own `citationCount` for DQN says 13,824, which
  matches the *distinct* count, so the API and the bulk dataset quietly disagree by 2x.
- **Fix (workaround).** `source._citers` groups by `citingcorpusid` **before** the
  join and the limit, so a limit counts distinct citing papers;
  `bool_or(isinfluential)` merges the copies, which matters because **the batches
  disagree** — an edge is influential in one and not the other. Deduping at *ingest*
  is impossible: a duplicate pair spans two different shards, and each shard is
  written independently, so a per-shard `DISTINCT` never sees both copies. Ingest
  therefore stores upstream's rows verbatim and the query collapses them.
- **Lesson / guard.** **A bulk dataset is not a set — don't assume a vendor's export
  is deduplicated, and don't trust the row count as an entity count.** The tell was
  arithmetic, not an error: 27,230 ≈ 2 × 13,824, and 63 → 32. Any `LIMIT` over
  un-deduped edges silently spends the budget on duplicates. The synthetic fixture now
  **ships a second, overlapping batch that disagrees on `isinfluential`**, exactly as
  S2 does, so the ordinary landmark assertions fail if the dedupe is ever removed —
  the guard is in the *data*, not just a test name. Expect this every release; if a
  future one stops duplicating, the grouping is still correct and costs nothing.

### OpenAlex couldn't find "Attention Is All You Need" — a hard seed-resolve failure

*Found & fixed on the `provider-reach` branch (Patrick's browser test, 2026-07-13).*

- **Symptom.** With the **OpenAlex** provider selected, re-seeding (or loading)
  the transformer paper by its arXiv id failed outright — a red **"No paper found
  on OpenAlex for 1706.03762"** — even though the paper is obviously in OpenAlex
  (it's the top hit for a title search). Other papers resolved fine.
- **Root cause.** `openalex.resolve_seed_work` resolves a bare arXiv id
  cheapest-first through the **arXiv-minted DOI** (`doi:10.48550/arXiv.<id>`).
  For a famous *published* paper, OpenAlex's canonical record is the published
  version and is **not aliased to the arXiv-minted DOI** — that DOI simply 404s
  in OpenAlex. The resolver then tried a title search *fallback* but had **no
  title** (it's only given the id), so `_clean_search("")` bailed and the whole
  resolve returned `None` → the route's 404. The v4.x hybrid never hit this
  because S2 resolved the seed; the v5.0.0 provider split unmasked it, and it was
  a *hard failure*, not just the documented "lands on the lower-cited preprint
  stub."
- **Fix.** When the arXiv-DOI path misses, fetch the paper's **title from arXiv**
  (`arxiv.get_title`, a new lookup sharing `categories.py`'s export-API fetch) and
  title-search OpenAlex — which lands the canonical, most-cited record.
  `integrations/openalex` already depends on `integrations/arxiv` (for
  `extract_id`), so the direction is clean. Verified live: 1706.03762 now
  resolves.
- **Lesson / guard.** A "cheapest-first, fall back to title" resolver is only as
  good as its fallback's *inputs* — the title fallback existed but was reachable
  only when a title was already in hand. When you drop a masking layer (the S2
  seed resolve), re-check that every downstream fallback still has what it needs.
  (Separately: the resolved OpenAlex record still carries OA's known ML-undercount
  and the 2025-misdate — a *data* tradeoff, documented in
  `docs/citation-coverage.md`, not this bug.)

### OpenAlex misdates "Attention Is All You Need" to 2025 — nearly broke the cite-budget model

*Found & handled during the v4.5.0 adaptive-budget build (2026-07-10).*

- **Symptom.** While fitting the landmark-budget model (`ml_pipelines/cite_budget`),
  a **sqrt-age** variant that scored *better* on cross-validation (CV R² 0.73 vs
  0.68) predicted a budget of **~2 landmarks** for "Attention Is All You Need" —
  absurd for one of the most-cited ML papers.
- **Root cause.** OpenAlex's canonical record for that paper reports
  `publication_year: 2025` (it resolves to a low-citation duplicate work,
  `W2626778328`, not the 2017 original), so the model saw **age ≈ 1**. The
  sqrt-age transform is steep near zero, so a wrong age of 1 collapsed the
  prediction; plain-age is linear and far more forgiving there (~30, the right
  ballpark).
- **Fix.** Chose the **plain-age linear model** over the higher-CV sqrt variant
  precisely *because* it survives this dating noise (documented in
  `ml_pipelines/cite_budget/train.py` and the notebook). `compute_features` also
  floors age at 0 so a future-dated seed can't go negative. A test pins the
  misdated anchor (`year=2025 → 30`) so a future "improvement" that reintroduces
  the fragility fails loudly.
- **Lesson / guard.** OpenAlex publication years are **not trustworthy** for
  individual works — anything age-based (this model, and the queued
  landmark→latest date-distribution work) must degrade gracefully on a wildly
  wrong year, and CV score alone can hide a catastrophic failure on a single
  important point. Always eyeball the anchors, not just the aggregate metric.

### OpenAlex's coarse dates emptied the "Latest Publications" relation

*Found & fixed during the v4.0.0 OpenAlex hybrid build (2026-07-09).*

- **Symptom.** For the DQN seed, the graph showed **1** "Latest Publications"
  node — obviously wrong for a paper with hundreds of recent citers.
- **Root cause.** The latest relation used a rolling 12-month **date** window
  (`from_publication_date:<today − 12mo>`), ported from the S2 path. But OpenAlex
  dating is **coarse**: a large fraction of works carry a *year-only*
  `publication_date` that OpenAlex defaults to `<year>-01-01`. So a paper
  "published in 2025" is stamped `2025-01-01` and falls *outside* a window that
  starts mid-2025 — the filter silently excluded almost every recent-year citer.
  Confirmed live: DQN had **1** citer via `from_publication_date:2025-07-09`
  but **30** in `publication_year:2025` (6 of them dated exactly `2025-01-01`).
- **Fix.** Split landmark/latest by **publication year**, not an exact date:
  `latest` filters from `<first latest year>-01-01`, robust to the Jan-1 default
  (`integrations/openalex/traversal.py`, `citation_relations`). DQN latest: 1 → 30.
- **Lesson / guard.** Don't assume cross-source date precision. OpenAlex trades
  exact dates for coverage; any *date*-range filter against it must be
  year-granular (or tolerate `-01-01`) or it quietly drops year-only records.
  Pinned by `test_latest_uses_year_window_not_exact_date`.

### Tripled MathML soup in ar5iv figure captions

*Found & fixed v3.2.0 (2026-07-08), while shipping "Proper subscripts & math
notation".*

- **Symptom.** Figure captions in the detail panel and in the teacher's
  answers rendered as garbled, tripled math — e.g. the Double Q-Learning paper
  (arXiv 1509.06461) showed
  `…the action values are Q(s,a)=V*(s)+eaQsasubscriptVssubscriptitalic-ϵaQ(s,a)=V_{*}(s)+\epsilon_{a} and the errors…`.
  The new frontend KaTeX renderer couldn't help — the caption *string itself*
  was already corrupt, and the LaTeX in it wasn't even `$`-delimited.
- **Root cause.** ar5iv renders each formula as a `<math>` element whose
  children are **three redundant text renderings** of the same formula:
  presentation MathML (`<mi>`, `<msub>`…), a content-MathML / semantic
  annotation (the source of the literal words `subscript`, `superscript`,
  `italic-ϵ`), and a LaTeX annotation. `_FigureParser` in
  `src/curious_astronaut/integrations/arxiv/figures.py` stripped tags and accumulated **all
  of it**, concatenating the three into soup. The clean LaTeX was sitting
  unused in each element's `alttext` attribute the whole time.
- **Fix.** `_FigureParser` now tracks `<math>` nesting: on entering the
  outermost `<math>` inside a caption it emits the element's `alttext` wrapped
  in `$…$`, and suppresses the subtree's own text nodes. Captions come out as
  clean, KaTeX-ready `$V_{*}(s)+\epsilon_{a}$`. Covers every figure surface at
  once (detail panel, teacher `FigCard`, lightbox) because they all fetch
  through `get_figures`.
- **Lesson / guard.** When scraping rendered LaTeX (ar5iv/MathJax/KaTeX
  output), prefer the source-carrying attribute (`alttext`, `data-tex`,
  `<annotation encoding="application/x-tex">`) over the visual subtree — the
  subtree is *display* markup, often duplicated for accessibility, and
  text-stripping it is lossy. Two regression tests pin this
  (`test_get_figures_math_becomes_delimited_latex_not_tripled_mathml`,
  `…math_without_alttext_is_dropped_not_garbled`). Note the 30-day figure cache:
  a parser fix doesn't reach already-cached captions until they re-fetch —
  clear `figures:*` from the `cache` table to re-test immediately.
