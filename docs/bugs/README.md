# Bugs — notable, found & fixed

A running log of bugs worth remembering — the ones with a non-obvious root
cause, a surprising reproduction, or a lesson that outlives the fix. Everything
here is already **fixed and shipped**; open work lives in [OnePager.md](../../OnePager.md)'s Backlog and the `todos.md` inbox. The point is institutional memory: when a
symptom recurs or someone touches the same code, the story is one grep away
instead of buried in a diff.

> **Layout (since 2026-12-20).** One file per bug, under `ours/` or
> `upstream/`, named `vX.Y.Z-<short-slug>.md` after the release that fixed it
> (or `YYYY-MM-DD-<short-slug>.md` for the older entries that never named one).
> This page is the index: one line per bug, **newest first** within each half.
> To add one, write its file (start with the back-link line the others carry,
> then a `#` heading naming the bug and its version) and add its line to the
> top of its half below. Until this date everything lived in a single
> 3,000-line `docs/bugs.md`; the entries moved over verbatim.

One entry per bug, with **Symptom** (what was visibly
wrong), **Root cause** (the actual mechanism, not the surface), **Fix** (what
changed, and where), and **Lesson / guard** (what keeps it from coming back — a
test, an invariant). Small, obvious bugs don't need an entry — the commit
message is enough. This log is for the ones you'd want to re-read a year
later.

Split in two, because the categories age differently. **Ours** are bugs we wrote
and repaired; the lesson is about our own code, and the guard is a test. **Upstream**
are bugs in a provider's data or service — we can't repair those, only work around
them, and the entry's real job is to justify a piece of code that looks wrong
until you know the story. An upstream entry is a **standing** hazard: it can
recur with the next data release, and its workaround must survive future cleanups.

## Ours

- [Leaving a paper while its graph built threw the graph away, and took its word off the rail (v10.43.3)](ours/v10.43.3-leaving-a-building-graph-threw-it-away.md)
- [Lookout kept papers and wrote no briefing about them (v10.40.4)](ours/v10.40.4-lookout-kept-papers-with-no-briefing.md)
- [Every new Knowledge Graph course came up blank until it was reopened (v10.36.1)](ours/v10.36.1-a-new-course-drawn-at-0x0.md)
- [Give Lecture with no chat in the exploration answered nowhere (v10.35.1)](ours/v10.35.1-a-button-with-no-chat-answered-nowhere.md)
- [Gemini's figure boxes landed in the wrong place, because we asked for pixels (v10.33.0)](ours/v10.33.0-gemini-figure-boxes-in-the-wrong-place.md)
- [Any website open in the browser could read the app's settings, API keys included (v10.32.2)](ours/v10.32.2-any-website-could-read-the-settings.md)
- [A library source's course carried its thread's `#suffix` id, so its outline, contents and passages resolved to nothing (v10.30.0)](ours/v10.30.0-source-course-suffixed-id.md)
- [The date field's calendar icon vanished on hover (v9.95.0, before release)](ours/v9.95.0-calendar-icon-wiped-by-background-shorthand.md)
- [A paper found in a cached graph crashed `find_papers` (v9.93.0)](ours/v9.93.0-a-cached-paper-crashed-find-papers.md)
- [The Frontier card's folded controls lost to later base rules, twice (v9.92.0, before release)](ours/v9.92.0-container-query-rules-lost-to-later-base-rules.md)
- [Hidden Frontier columns left phantom columns at the table's edge (v9.90.0, before release)](ours/v9.90.0-hidden-frontier-columns-left-phantom-columns.md)
- [Citations Nova set in backticks rendered as dead code boxes (v9.78.1)](ours/v9.78.1-citations-nova-set-in-backticks-rendered-as-dead-code.md)
- [The lecture-streaming test failed on every CI runner, never on a Mac (test only, after v9.78.0)](ours/v9.78.0-the-lecture-streaming-test-failed-on-every-ci-runner.md)
- [A reopened exploration's first chat lost its turns on the next save (v9.59.1)](ours/v9.59.1-a-reopened-explorations-first-chat-lost-its-turns-on.md)
- [Skylab's "Open in…" menu opened at the window's edge, then not at all (v9.57.2)](ours/v9.57.2-skylabs-open-in-menu-opened-at-the-windows-edge-then.md)
- [The home tour couldn't get past its 4th card (v9.45.0, before release)](ours/v9.45.0-the-home-tour-couldnt-get-past-its-4th-card.md)
- [Every fresh install thought Nova was set up (v9.45.0)](ours/v9.45.0-every-fresh-install-thought-nova-was-set-up.md)
- [Nova's chat picker was locked while Skylab stood over a chat (v9.43.0)](ours/v9.43.0-novas-chat-picker-was-locked-while-skylab-stood-over-a.md)
- [Nova couldn't start an empty notebook (v9.43.0)](ours/v9.43.0-nova-couldnt-start-an-empty-notebook.md)
- [A notebook with a saved animation read as empty to Nova (v9.36.0)](ours/v9.36.0-a-notebook-with-a-saved-animation-read-as-empty-to-nova.md)
- [Every Skylab answer searched the library and the web (v9.36.0)](ours/v9.36.0-every-skylab-answer-searched-the-library-and-the-web.md)
- [A Skylab link did nothing after Back to Skylab (v9.23.0, before release)](ours/v9.23.0-a-skylab-link-did-nothing-after-back-to-skylab.md)
- [Nova stopped mid-cell implementing a paper (v9.23.0, before release)](ours/v9.23.0-nova-stopped-mid-cell-implementing-a-paper.md)
- [Every Skylab save was "Changed on disk" (v9.17.0, before release)](ours/v9.17.0-every-skylab-save-was-changed-on-disk.md)
- [A click on a just-loaded paper could be undone (v9.16.1)](ours/v9.16.1-a-click-on-a-just-loaded-paper-could-be-undone.md)
- [The web scout wrote its own JSON, and the repair prompt made it invent sources (v9.16.0)](ours/v9.16.0-the-web-scout-wrote-its-own-json-and-the-repair-prompt.md)
- [Nova read this year's news as the future (v9.16.0)](ours/v9.16.0-nova-read-this-years-news-as-the-future.md)
- [The Timeline slid against its years after an expansion (v9.10.1)](ours/v9.10.1-the-timeline-slid-against-its-years-after-an-expansion.md)
- [The tour's spotlight missed its target on a fresh window (v9.8.3)](ours/v9.8.3-the-tours-spotlight-missed-its-target-on-a-fresh-window.md)
- [A placed question lost its ✎ (v9.5.0)](ours/v9.5.0-a-placed-question-lost-its.md)
- [A finished answer's steps flashed open on the next question (v9.5.0)](ours/v9.5.0-a-finished-answers-steps-flashed-open-on-the-next.md)
- [A question asked in a chat started from the dock vanished (v9.3.0)](ours/v9.3.0-a-question-asked-in-a-chat-started-from-the-dock.md)
- [Closing a chat-bar picker sent the half-typed question (v9.1.1)](ours/v9.1.1-closing-a-chat-bar-picker-sent-the-half-typed-question.md)
- [One paper's unopenable PDF hid every later paper's (v9.1.0)](ours/v9.1.0-one-papers-unopenable-pdf-hid-every-later-papers.md)
- [The citation slider hid papers added after the build (v8.52.0)](ours/v8.52.0-the-citation-slider-hid-papers-added-after-the-build.md)
- [A Peer Reviews card from the wrong source, cached for a month (v8.52.0)](ours/v8.52.0-a-peer-reviews-card-from-the-wrong-source-cached-for-a.md)
- [The Reader's box tests failed only under a loaded machine (v8.50.0)](ours/v8.50.0-the-readers-box-tests-failed-only-under-a-loaded.md)
- [The Reader's scrolls stopped short, by up to 1,000px (v8.49.0)](ours/v8.49.0-the-readers-scrolls-stopped-short-by-up-to-1-000px.md)
- [Arriving in the PDF lit the passage but left the reader at the top (v8.48.0, pre-release)](ours/v8.48.0-arriving-in-the-pdf-lit-the-passage-but-left-the-reader.md)
- [A narrowed window left the margin notes over their headings (v8.46.0)](ours/v8.46.0-a-narrowed-window-left-the-margin-notes-over-their.md)
- [A drag in the PDF view selected the wrong stretch of the page (v8.45.0)](ours/v8.45.0-a-drag-in-the-pdf-view-selected-the-wrong-stretch-of.md)
- [A highlight across two columns reached the assistant as two lines (v8.45.0, pre-release)](ours/v8.45.0-a-highlight-across-two-columns-reached-the-assistant-as.md)
- [The Reader's contents fold lagged, worst in the PDF view (v8.40.0)](ours/v8.40.0-the-readers-contents-fold-lagged-worst-in-the-pdf-view.md)
- [Releases kept publishing while CI on `main` was red (v8.38.1)](ours/v8.38.1-releases-kept-publishing-while-ci-on-main-was-red.md)
- [A highlighted equation lost its highlight the moment the menu appeared (v8.38.0)](ours/v8.38.0-a-highlighted-equation-lost-its-highlight-the-moment.md)
- [An enlarged figure slid under the docked assistant (v8.38.0)](ours/v8.38.0-an-enlarged-figure-slid-under-the-docked-assistant.md)
- [The figure proxy served whatever ar5iv sent, as ar5iv sent it (v8.37.0)](ours/v8.37.0-the-figure-proxy-served-whatever-ar5iv-sent-as-ar5iv.md)
- [The Papers ＋ draft was taken by the chat being left (v8.32.1)](ours/v8.32.1-the-papers-draft-was-taken-by-the-chat-being-left.md)
- [Every Wikipedia image was dropped as page furniture (v8.24.0, pre-release)](ours/v8.24.0-every-wikipedia-image-was-dropped-as-page-furniture.md)
- [A synthesis blanked the Knowledge Graph down to the paper (v8.23.0, pre-release)](ours/v8.23.0-a-synthesis-blanked-the-knowledge-graph-down-to-the.md)
- [Opening any thread blanked the screen (v8.19.0, pre-release)](ours/v8.19.0-opening-any-thread-blanked-the-screen.md)
- [One S2 paper, two ids: expansions drew duplicates (v8.18.0, pre-release)](ours/v8.18.0-one-s2-paper-two-ids-expansions-drew-duplicates.md)
- [The Knowledge Graph's 3D view crawled (v8.17.0, pre-release)](ours/v8.17.0-the-knowledge-graphs-3d-view-crawled.md)
- [The 3D view came up blank after switching from 2D (v8.17.0, pre-release)](ours/v8.17.0-the-3d-view-came-up-blank-after-switching-from-2d.md)
- [The Settings tour's spotlight missed every target (v8.16.0)](ours/v8.16.0-the-settings-tours-spotlight-missed-every-target.md)
- [A new Knowledge Graph opened zoomed deep into its paper (v8.16.0)](ours/v8.16.0-a-new-knowledge-graph-opened-zoomed-deep-into-its-paper.md)
- [Every streamed answer after a one-shot agent call died once the SDK was upgraded (v8.14.1, pre-release)](ours/v8.14.1-every-streamed-answer-after-a-one-shot-agent-call-died.md)
- [General stuck on "Opening paper…" after a paper opened from it (v8.13.0, pre-release)](ours/v8.13.0-general-stuck-on-opening-paper-after-a-paper-opened.md)
- [The data-source picker needed two clicks to open (v8.8.0)](ours/v8.8.0-the-data-source-picker-needed-two-clicks-to-open.md)
- [A tag could not deploy to an environment whose rules named a branch (v8.3.0)](ours/v8.3.0-a-tag-could-not-deploy-to-an-environment-whose-rules.md)
- [The security session reported findings and then passed anyway (v8.2.0)](ours/v8.2.0-the-security-session-reported-findings-and-then-passed.md)
- [An installed copy anchored its paths off the end of its own layout (v8.1.0)](ours/v8.1.0-an-installed-copy-anchored-its-paths-off-the-end-of-its.md)
- [Our User-Agent pointed at a repo that had not existed for two months (v8.0.0)](ours/v8.0.0-our-user-agent-pointed-at-a-repo-that-had-not-existed.md)
- [No current OpenAI model could run an agent at all (v7.28.1)](ours/v7.28.1-no-current-openai-model-could-run-an-agent-at-all.md)
- [A paper search was invisible to the model (v7.26.0)](ours/v7.26.0-a-paper-search-was-invisible-to-the-model.md)
- [The `@` lookup kept running on the question typed after a pick (v7.26.0)](ours/v7.26.0-the-lookup-kept-running-on-the-question-typed-after-a.md)
- ["OpenAlex requests are failing" — the seed was an S2 paperId (v7.22.2)](ours/v7.22.2-openalex-requests-are-failing-the-seed-was-an-s2.md)
- [Thread switches accumulated entire graph explorers (v7.22.0)](ours/v7.22.0-thread-switches-accumulated-entire-graph-explorers.md)
- [Lecture follow-ups had no lecture in their history (v7.22.0)](ours/v7.22.0-lecture-follow-ups-had-no-lecture-in-their-history.md)
- [A lecture beat card was invisible against the bubble holding it](ours/2026-09-13-a-lecture-beat-card-was-invisible-against-the-bubble.md)
- [A lecture beat lit three papers while naming sixteen](ours/2026-09-09-a-lecture-beat-lit-three-papers-while-naming-sixteen.md)
- [Every cache hit killed the answer](ours/2026-09-05-every-cache-hit-killed-the-answer.md)
- [The autosave copied one exploration's conversation into another's row](ours/2026-08-29-the-autosave-copied-one-explorations-conversation-into.md)
- [A save that wrote less than was already stored, and destroyed a finished answer](ours/2026-09-01-a-save-that-wrote-less-than-was-already-stored-and.md)
- [The last save is the one the browser throws away](ours/2026-09-01-the-last-save-is-the-one-the-browser-throws-away.md)
- [A deleted chat came back from the dead](ours/2026-09-01-a-deleted-chat-came-back-from-the-dead.md)
- [A hardcoded model list, and the wrong layer to fix it in](ours/2026-08-27-a-hardcoded-model-list-and-the-wrong-layer-to-fix-it-in.md)
- [The keyless app couldn't start, and the settings modal couldn't change a model](ours/2026-08-21-the-keyless-app-couldnt-start-and-the-settings-modal.md)
- [A dropped connection looks exactly like a finished download](ours/2026-08-16-a-dropped-connection-looks-exactly-like-a-finished.md)
- [Two dollar signs in a sentence about money became one giant formula](ours/2026-08-16-two-dollar-signs-in-a-sentence-about-money-became-one.md)
- [A lecture narrated papers the seed had never cited](ours/2026-08-15-a-lecture-narrated-papers-the-seed-had-never-cited.md)
- [A cache-key version bump left the local search silently blind](ours/2026-08-15-a-cache-key-version-bump-left-the-local-search-silently.md)
- [The grounding guard deadlocked the agent into losing the whole answer](ours/2026-08-15-the-grounding-guard-deadlocked-the-agent-into-losing.md)
- [The agent looked hung whenever it delegated — and the obvious fix made it worse](ours/2026-08-15-the-agent-looked-hung-whenever-it-delegated-and-the.md)
- ["OpenAlex doesn't build these graphs" — an id handed to the wrong namespace](ours/2026-08-14-openalex-doesnt-build-these-graphs-an-id-handed-to-the.md)
- [The "fully offline" test suite was loading a real BERT model — and it took Windows CI to notice](ours/2026-08-09-the-fully-offline-test-suite-was-loading-a-real-bert.md)
- [The frontend format/lint hooks never ran on a test-only commit](ours/2026-08-09-the-frontend-format-lint-hooks-never-ran-on-a-test-only.md)
- [A recall answer said nothing about being recall — when there was no library](ours/2026-08-06-a-recall-answer-said-nothing-about-being-recall-when.md)
- [A rejected answer streamed to the screen before the guard could reject it](ours/2026-08-06-a-rejected-answer-streamed-to-the-screen-before-the.md)
- [Paper citations went dead the moment the graph did](ours/2026-08-06-paper-citations-went-dead-the-moment-the-graph-did.md)
- [A failed figure chip named the wrong figure, in a book that numbers with hyphens](ours/2026-07-19-a-failed-figure-chip-named-the-wrong-figure-in-a-book.md)
- [The Sarsa(λ) figure that "didn't exist" — three stacked reasons a captioned textbook figure was unminable](ours/2026-07-18-the-sarsa-figure-that-didnt-exist-three-stacked-reasons.md)
- [The backup-diagrams incident — a tool that listed pages without captions invited figure hallucination](ours/2026-07-18-the-backup-diagrams-incident-a-tool-that-listed-pages.md)
- [Rule spans that never grew — PyMuPDF's `Rect | Rect` silently ignores empty rects](ours/2026-07-18-rule-spans-that-never-grew-pymupdfs-rect-rect-silently.md)
- [The citations ingest slowed 3x across a release — and the process itself was the state that grew](ours/2026-07-15-the-citations-ingest-slowed-3x-across-a-release-and-the.md)
- [The corpus ingest wrote 3.5 KB Parquet files — one DuckDB default against our 1024 buckets](ours/2026-07-15-the-corpus-ingest-wrote-3-5-kb-parquet-files-one-duckdb.md)
- [Field Landmarks were never landmarks — the relation rode a pager built for something else](ours/2026-07-15-field-landmarks-were-never-landmarks-the-relation-rode.md)
- [The cite-budget model was sizing a pool it was never trained on](ours/2026-07-15-the-cite-budget-model-was-sizing-a-pool-it-was-never.md)
- [Two vertical lines in the Timeline — date-poor papers handed a guaranteed quota](ours/2026-07-15-two-vertical-lines-in-the-timeline-date-poor-papers.md)
- [`bin/setup` left a venv where `import anthropic` failed — two dists, one import package](ours/2026-07-15-bin-setup-left-a-venv-where-import-anthropic-failed-two.md)
- [A running research agent bled its discoveries into the next graph](ours/2026-07-13-a-running-research-agent-bled-its-discoveries-into-the.md)
- [Topic-search nodes never rendered — the view filter silently ate edge-less nodes](ours/2026-07-13-topic-search-nodes-never-rendered-the-view-filter.md)
- [`'node'` KeyError ending some OpenAlex-graph chats — a two-shapes search mismatch](ours/2026-07-13-node-keyerror-ending-some-openalex-graph-chats-a-two.md)
- [OpenAlex detail hydration nulled out a known arXiv id — arXiv tags vanished](ours/2026-07-13-openalex-detail-hydration-nulled-out-a-known-arxiv-id.md)
- [Alt+Shift+drag never added to the node selection (Windows)](ours/2026-07-12-alt-shift-drag-never-added-to-the-node-selection.md)
- ["Event loop is closed" when several lectures stream at once](ours/2026-07-11-event-loop-is-closed-when-several-lectures-stream-at.md)
- [The same paper as two (actually three) nodes — cross-source identity in the hybrid graph](ours/2026-07-10-the-same-paper-as-two-actually-three-nodes-cross-source.md)

## Upstream — their bug, our problem

Root cause outside our code: a provider's data or service. We can't fix these,
only work around them — so the entry exists to explain why some piece of our code
looks paranoid, and to stop a later cleanup from quietly removing the guard.
**Fix** here means *our* workaround, not a repair; **Lesson / guard** is what keeps
us honest when their data changes again.

- [Every answer landed at once, on Claude and on Gemini (v10.41.1)](upstream/v10.41.1-every-answer-landed-at-once.md)
- [Claude sends an answer that follows a tool call in one burst (v10.41.1)](upstream/v10.41.1-claude-sends-an-answer-after-a-tool-call-in-one-burst.md)
- [Chrome flashed green between two purple glows (v10.35.1)](upstream/v10.35.1-chrome-flashes-green-between-two-glows.md)
- [A cell after a restart hung for ever on a Jupyter server (v10.25.0)](upstream/v10.25.0-a-cell-after-a-restart-hung-on-a-jupyter-server.md)
- [Every web search came back empty, on Haiku 5.5 and on Gemini (v10.3.1)](upstream/v10.3.1-web-search-came-back-empty.md)
- [Gemini lectures arrived all at once, not beat by beat (v9.72.0)](upstream/v9.72.0-gemini-lectures-arrived-all-at-once-not-beat-by-beat.md)
- [DQN's target printed as red LaTeX source in the reader (v9.42.1)](upstream/v9.42.1-dqns-target-printed-as-red-latex-source-in-the-reader.md)
- [Free papers with no PDF link in either provider (v9.26.0)](upstream/v9.26.0-free-papers-with-no-pdf-link-in-either-provider.md)
- [LaTeXML's formula text isn't always LaTeX that KaTeX can typeset (v8.37.0)](upstream/v8.37.0-latexmls-formula-text-isnt-always-latex-that-katex-can.md)
- [ar5iv answers a failed conversion with a 200 and an empty page (v8.37.0)](upstream/v8.37.0-ar5iv-answers-a-failed-conversion-with-a-200-and-an.md)
- [Semantic Scholar ships every citation edge twice — a release is two overlapping export batches](upstream/2026-07-16-semantic-scholar-ships-every-citation-edge-twice-a.md)
- [OpenAlex couldn't find "Attention Is All You Need" — a hard seed-resolve failure](upstream/2026-07-13-openalex-couldnt-find-attention-is-all-you-need-a-hard.md)
- [OpenAlex misdates "Attention Is All You Need" to 2025 — nearly broke the cite-budget model](upstream/2026-07-10-openalex-misdates-attention-is-all-you-need-to-2025.md)
- [OpenAlex's coarse dates emptied the "Latest Publications" relation](upstream/2026-07-09-openalexs-coarse-dates-emptied-the-latest-publications.md)
- [Tripled MathML soup in ar5iv figure captions](upstream/2026-07-08-tripled-mathml-soup-in-ar5iv-figure-captions.md)
