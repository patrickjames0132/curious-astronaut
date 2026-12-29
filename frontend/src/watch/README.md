# `watch/` — Nova keeps watch's inbox

**Sentinel**, the agent behind Nova keeps watch (stage 1, v10.10.0), looks
for new papers around the papers the reader has opened in their recent
explorations and keeps the few that matter, each with a line on why. This
folder is its inbox, called **Lookout** on screen (v10.26.0, Patrick,
2026-12-27): the view is Sentinel's and the briefer's work together, so it
no longer wears one agent's name. The rail item, the dialog, the notices,
the pins' wording, Welcome back and the tour say Lookout; and so
does its Settings section (v10.29.0). The agent's model, on its tab in Agent
Settings, still says Sentinel. The code keeps
`watch` and `SentinelGlyph`. The backend's story (what's watched, a check's
window, the free shortlist, Sentinel's picks) is in
`src/curious_astronaut/services/watch/README.md`.

## Files

```
WatchModal.tsx    — the inbox as a centred modal (1080px wide since v10.23.0,
                    for the list and reading pane): the house dialog's shell
                    and header (ui/DialogHeader, its ✕), portalled to the
                    body; two tabs (v10.19.0), Inbox and Watching
WatchWatching.tsx — the Watching tab (v10.19.0): what Lookout watches, a
                    📌 toggle on each exploration and paper, Clear all,
                    what isn't watched dimmed
WelcomeModal.tsx  — Welcome back (v10.16.0): opening the app after three
                    days away, Nova's recap and the step to start with,
                    then each exploration used last: Nova's summary (else
                    what the reader did there), what's new and where the
                    reader stopped, each with its button
WatchInbox.tsx    — the inbox's body, as mail (v10.23.0): a folding section
                    per period, the list beside the reading pane (Nova with
                    binoculars while nothing's open, by the modal's ✕
                    once something is), the
                    selection and its bar (Mark as ▾, Delete); Check now
                    and its progress, Mark all read, the keyless note
messages.ts       — the messages worked out from the inbox: one per
                    exploration per period, sectioned newest first; the
                    periods' titles and the rows' times in words
MessageRow.tsx    — a message's row: sender, subject, preview, time, its
                    checkbox and its ⋯ (Mark as read/unread, Delete)
MessagePane.tsx   — the open message in the reading pane: its head (its
                    ✕ puts it away, as its row clicked again does), its
                    briefing card, its body's tabs; read after 1.5 s
WatchBriefing.tsx — the briefings (v10.23.0): a period's At a glance atop
                    its section, each exploration's briefing card heading
                    its message (renumbered citations listed by title,
                    **bold** bold), and the body's three tabs: picked for
                    you, themes, in the news
WatchRailItem.tsx — the rail's Sentinel item (the beacon and its unread
                    count, which pops when it goes up; while a check runs
                    the beacon transmits, its arcs lit from the centre out,
                    and open, a Checking… pill as Skylab's and the
                    Library's) opening the modal; it mounts WatchNotice
WatchNotice.tsx   — the corner notices of new papers (v10.26.0): "Lookout
                    found 3 new papers / for Quantum", piled as macOS's, each kept
                    until its ✕, opening the inbox, never over it
chime.ts          — the chime (v10.26.0): two soft rising notes, made with
                    Web Audio, no audio file
useWatch.ts       — the inbox's store, shared by the item and the inbox,
                    polled while shown; checkNow, markRead, dismiss; new
                    papers told (useNotices, with the chime when on); the
                    pins (usePins, setPin, togglePin, isPinned), which the
                    rail's rows read for their 📌
openFinding.ts    — the request to open a finding's paper in its exploration
                    (a window event App answers)
useSplit.ts       — the line between the list and the reading pane, dragged
                    (v10.23.0), held to both sides' floors
SentinelGlyph.tsx — the beacon
ago.ts            — "3 hours ago", for Last checked
watch.css         — the modal, the inbox and the count bubble
```

## Decisions

- **Pins** (v10.19.0, Patrick, 2026-12-24): with any pin, Sentinel watches
  only the pins (`services/watch/pins.py` says how). Pinned **in the
  rail**: Pin for Lookout is the first item of each exploration's and
  paper's ⋮ menu (`SessionRow`'s `onPin`; chats have none, and sources
  none for now: "let's put a pin in it"), a 📌 after a pinned name; and
  **on the Watching tab**, which also shows what's watched now. Not on the
  paper's home card (Patrick: not necessary). A pin shows at once and
  settles to the server's list. A **pinned exploration covers every paper
  in it** (Patrick): their pins show greyed, in the rail (`pinInherited`)
  and on the tab, and the pins it made redundant are cleared. Unpinning
  one of them (its menu's Unpin, or its greyed pin) unpins the exploration
  and leaves the rest pinned one by one; pinning the last unpinned paper
  pins the exploration instead (the server's answer, which the store
  takes); unpinning an exploration clears everything in it.
- **Clear all** (v10.19.0, Patrick): on the Watching tab with any pin,
  taking every pin away (no confirm: Patrick likes plain). The inbox's
  Clear all went in v10.23.0, for a message's ⋯ Delete.
- **Welcome back** (v10.16.0, Patrick, 2026-12-24): a centred modal in the
  inbox's shell, **about the app, not one exploration**: `App` reports the
  app open (`recordSeen`) on every page load and every return to the tab,
  and the server answers with the welcome after three days away. (First
  built as a welcome on reopening an exploration from the rail; Patrick
  moved it: a welcome taking you to the exploration you just opened says
  nothing.) It
  **never shows over another modal** (Patrick: "careful that it doesn't
  interfere with the setup modals"): it waits while the setup, the tour,
  Settings, Skills, the Library, the Sentinel inbox or Skylab is up, and
  the tour's auto-start waits for it in turn. Its buttons go through
  `App`'s `goWelcome`: an exploration (opened first when it isn't on
  screen), a thread in it (the one on screen stays, not up to its cards),
  its card, a notebook (`requestSkylabOpen`) or the inbox
  (`requestInboxOpen`, which `WatchRailItem` answers).
- **The badge lives in the rail** (Patrick, 2026-12-24, settled): the
  Sentinel item, its unread count on the beacon, between Skylab and the
  Library. The ticket first put it in the app's top-right, but the app has
  no top bar, and Nova's astronaut (draggable) holds the top-right of every
  view; the rail collides with nothing. A full-page inbox is to come too (Patrick:
  "probably need both"), for the weekly briefing.
- **A centred modal, not a popover** (Patrick, 2026-12-23, at his browser
  test): the rail's popover sat awkwardly beside the rail with no way out
  but a click elsewhere. The inbox is a list read through, as the Library
  and Skills are, so it wears their shell: the scrim, the house header with
  its ✕, Escape, one height whatever it holds, and only the findings
  scroll.
- **A finding**: its title (opens it), its date and venue ("related, doesn't
  cite yours" for an S2 related paper), Sentinel's why, or, unpicked
  (keyless, or its call failed), the paper's TL;DR in quiet type; then which
  of the reader's papers it cites or was found near; × dismisses it for
  good (the server never finds it again for that exploration). Unread ones
  carry a dot and an accent border.
- **Opening one** marks it read and asks the app (`WATCH_OPEN_EVENT`) to
  switch to its exploration and open the paper's card home there
  (`openPaper`, by arXiv id when it has one, as a Frontier row opens it),
  stepping Skylab aside; the modal closes.
- **Check now, while it runs** (Patrick, 2026-12-23): the button stays
  where it was and becomes the same pill in the working ring
  (`ui/workingRing.css`), saying "Checking" with the app's animated dots
  (`ui/WorkingDots`), no spinner. Which exploration and how far ("Checking
  Quantum Computing, 1 of 2") is its tooltip and accessible name, not
  text: a long exploration name wrapped the old line across the header.
  Under the pointer it turns into **Stop** (both labels in one grid cell,
  so the width never jumps, as the visuals' Stop learned in v10.5.1); once
  pressed it says "Stopping" until the provider or model call under way
  returns (`services/watch`'s stop is cooperative), and explorations
  already checked keep their findings.
- **Polling** (`nextPollMs`): the store asks every 2 seconds while a check
  runs; when the schedule's next check is due within 5 minutes, once it's
  due; while one is due and not yet started, every 10 seconds for up to 2
  minutes (the server starts it within a minute, 20 seconds after launch
  for the catch-up); else every 5 minutes. Only while something shows it,
  and the rail item always does. (Patrick, 2026-12-24: the catch-up check
  had run unseen, the page's next ask 5 minutes off.) **Asked at once**
  besides when the modal opens, and when an exploration is deleted or
  renamed (`shell/useSessions`): its findings go with it, or take its new
  name, and the poll alone left them on screen for up to 5 minutes. Read and dismiss change
  the screen at once, then ask again.
- **New papers are told** (stage 3, v10.26.0; Patrick, 2026-12-26: a
  toast with the badge's pop, new picks only, the sound in Settings).
  When an answer holds unread findings the page hasn't seen before
  (`useWatch`'s `tellNew`; the first answer only seeds what's been seen,
  so opening the app never tells the old ones), the rail's count **pops and
  glows** and a **notice** drops into the window's top-right corner, where
  the Opening… toasts sit, in two lines: "Lookout found 3 new papers", then
  "for Quantum" ("for Quantum and Deep RL", "for Quantum, Deep RL and 2
  more"), in the accent's blue with the beacon in a tile, as an app's icon
  sits in a macOS notice. Clicking it opens the inbox. Each **stays until
  its ✕** (Patrick, 2026-12-27: one that faded after 8 seconds could go
  unseen), and they **pile up as macOS's do**: one grid cell, the newest in
  front, each behind it a step lower and a little narrower so a sliver
  shows under the one before (two behind at most; the rest wait unseen),
  the pile spreading into a list on hover or focus while the corner grows
  to hold it, so the pointer never drops through a gap. At most
  `MAX_NOTICES` (4), the oldest dropping off, since the inbox holds them
  all anyway. Opening the inbox puts them all away,
  and none shows while it's open. **New picks only**: a rewritten
  briefing, a finding restored by Undo or marked unread, and a read one
  stay quiet. With **Sound** on in Settings → Lookout (off by default;
  the inbox's `sound`), the **chime** plays too (`chime.ts`: E5 then A5,
  sines under half a second, quiet, made with Web Audio so nothing ships;
  a browser that won't play it stays silent). The page tells only what it
  hears while open, polled every few minutes or after Check now.
- **The schedule** (stage 2, v10.14.0): the status line adds when the
  next check is ("Last checked 2 hours ago · next check in 7 days",
  `untilText`; "soon" when one is due), its tooltip saying how often;
  nothing with the schedule off. A scheduled check shows as Check now's
  does.
- **The weekly briefing** (stage 3, v10.23.0; Patrick, 2026-12-24: "a
  overall briefing at the top over all explorations, and a per
  exploration", as Welcome back is laid out): the server writes it after
  every check, on the briefer's model, so there's no Write button.
- **The inbox reads as mail** (v10.23.0; Patrick, 2026-12-25: panels
  stacked on findings "doesn't feel like an inbox anymore… I want that sort
  of Outlook email feel"). The modal widens to hold a **message list** and
  a **reading pane**.
  - **A section per period** (Patrick, 2026-12-26: a refresh overwrote the
    messages, where mail keeps what it was told). A period is the
    schedule's (a week with it off), begun by the first check after the
    last ran out; **Check now inside one updates its messages** rather than
    adding more (the message unread again, "updated" in its subject,
    "Updated …" in its head). The last eight periods are kept. Each
    section is titled by its dates ("Dec 19 – today", then "Dec 12 – 18";
    `periodTitle`) with how many messages and how many unread, and **folds**
    (`ui/Fold`): the current open, the older folded, the reader's choice
    kept while the modal stays open. The head stays in view while its rows
    scroll.
  - Inside, **At a glance**, tinted, folding under its head: the period
    across every exploration. (Named for its scope alone: "week" went once
    a period needn't be one.)
  - Below it, **one message per exploration in the period**: the
    exploration as sender, "Briefing · N picked for you" as subject, the
    briefing's words as its preview (`plainText`), its time at the top
    right (how long ago in the current period, its day in older ones).
    **A message is unread** (bold, a blue dot) while its briefing is
    unopened (a newly written one is unread until its message shows) or a
    pick is unread; the count beside it is the unread picks. **Its ⋯**
    (over its time under the pointer; Patrick: delete as mail does, in
    place of Clear all) has Mark as read (or unread) and **Delete**,
    **soft, as mail's** (Patrick, 2026-12-26, after a test Delete
    dismissed every pick for good): the message leaves the inbox, its
    papers still never found twice, and **Undo** shows in the status line
    for 10 seconds (`UNDO_MS`, `undoDelete`); only a paper's × dismisses it
    for good. New picks in its period bring a deleted message back, as new
    mail arrives.
  - **Selecting several** (Patrick, 2026-12-26: "as Outlook might do it"):
    a checkbox over each row's dot, shown under the pointer and on every
    row once any is selected; ⌘- or Ctrl-click toggles a row, Shift-click
    selects the range from the last one clicked; a section's checkbox
    takes its whole period. With any selected, the status line gives way
    to **N selected**, **Mark as ▾** (read, unread), **Delete** and ✕.
  - **Nothing opens on its own** (Patrick: opening the inbox started
    reading the messages; that's the reader's to do): the pane asks to pick
    a message. **Shown 1.5 seconds (`READ_AFTER_MS`), a message is read**
    (its briefing and its picks), as mail marks one; the dots fade.
  - The message: its head (the exploration and when; no sender line,
    Patrick: every message is Sentinel's), then its **Briefing** card,
    folding under its head (the names say the scope — Patrick found "This
    week" beside "Weekly briefing" read as one thing). The paragraph
    bolds `**name**` (the prompts allow that Markdown and no other) and
    **numbers its citations afresh** in the order it cites them, each the
    house `CiteButton` (`citedPapers`; Patrick: the model's numbers ran to
    30 and said nothing of which paper was which); **the cited papers fold
    behind "grounded in N papers ✦"**, the toggle and caret Nova's answers
    use for their grounding (`FoundToggle`), listed by title when open.
  - **Under the card, the body in three tabs** (`BriefingBody`; Patrick:
    the chips crowded the card, "like the body of an email", and the tabs
    say whose each list is), a page icon on the two about papers (a ticked
    page for the picks, a stack for the themes):
    - **Picked for you**, Sentinel's picks (the findings: the few new
      papers it kept as mattering, each with why, to open or dismiss),
      under a grey line on **why they were picked for you** (`picks_summary`,
      Patrick, 2026-12-26, drawn from Sentinel's whys);
    - **Themes**, the briefing's grouping of every paper it
      read: **each theme a card** in the Criticisms and Frontier cards'
      idiom (rounded, bordered, a light number in the ink), its head
      folding its papers (the first open), its sentence (the model's
      numbers dropped) always showing; its papers **read as the picks'
      cards do**, the same card — title, date and venue, TL;DR (else the
      abstract's opening), a pick tagged Picked with **Sentinel's why in
      place of its TL;DR** (Patrick, 2026-12-26: so the two agents speak
      of the same paper in one place). A briefing kept before
      its papers carried those is written again at the next check
      (`briefing.SHAPE`), even with nothing new;
    - **In the news**: a grey line over it (`news_summary`, Patrick: "a
      short briefing over the news", grey as a theme's sentence is), then
      Frontier's news cards.
    The first that has anything opens.
  - **The line between the list and the reading pane drags** (`useSplit`,
    Patrick: "expand/collapse whichever side for more space"), **held to
    each side's floor** (220px for the list, 320px for the message): a first
    cut folded a side away past its floor, and Patrick wanted neither able
    to hide the other. The grid's own `clamp` keeps the floors when the
    window narrows under a remembered width. Arrow keys move it, Home and
    End take it to either floor, a double-click resets it; the place is
    remembered. A reset slides; a drag follows the pointer.
  - An exploration whose findings were all dismissed is still a message,
    for its briefing. Findings kept before periods carry the current one.
- **It moves** (Patrick, 2026-12-25: "way more animation"): the rows, the
  papers, a theme's papers and the news cards rise in turn; the reading
  pane slides in on each pick, the picked row's bar growing from its
  middle; the tabs rise in turn, their underline growing on the chosen;
  the view cross-fades on each switch and a theme's papers stagger in,
  sliding aside under the pointer; the period sections, At a glance and the
  briefing card fold (`ui/Fold`); a row's checkbox pops in over its dot, the
  selection bar rises in the status line's place; as do the theme cards, which rise in turn, and the
  cited papers; the ⋯ fades in and its menu pops just under it, its right
  edge on the ⋯'s (above the rows below: each row's entrance leaves it a
  stacking context, which buried the menu until the open row was lifted;
  and `.rail-menu`'s `top: 100%` had hung it under the whole row). Reduced
  motion stills all of it.
- **Read-only by default** (the ticket): Sentinel only lists; nothing is
  added to a graph or opened unless the reader clicks.

## Verified by

`test/watch/WatchNotice.test.tsx` (the notice's two lines, new picks told in the corner with the count popping, opening the inbox on a click, the chime only with the sound on, nothing for the first answer, a restored, read or unchanged finding, nor over the open inbox; notices piling newest first, kept until their ✕, at most MAX_NOTICES), `test/watch/useSplit.test.ts` (the line held to both floors however far it's
dragged, the grid's columns, the keys, the reset and remembering),
`test/watch/messages.test.ts` (a message per exploration per period,
sectioned newest first, a period the server didn't list still sectioned,
the periods' titles with the month once, the rows' times),
`test/watch/WatchWatching.test.tsx` (the mode, dimming, covered pins, Clear
all, pinning and reloading), `test/watch/WelcomeModal.test.tsx` (the next
step, what's new, where the reader stopped, each button and closing) and
`test/watch/WatchInbox.test.tsx`: nothing opening on its own, opening one
and its being read once shown, why or summary and ties, Last checked, Check
now and its progress, read, dismiss and open (the event and its payload),
the keyless note, the rail item's count; the periods (a section each, the
newest open and the older folded, their titles and counts, older rows
giving their day, "updated" after Check now, each period's message its
own); selecting several (the checkbox, Shift's range, ⌘'s toggle, the
section's checkbox, Mark as unread, Delete, ✕); and the briefing (At a
glance atop its section and folding, bold rendered, the row's plain
preview, the briefing heading its message, citations opening their papers,
renumbered and listed by title behind the grounding line, unknown ones
dropped, the card's fold, the body's three tabs — picks first, the theme
cards folding with their papers' date, venue, TL;DR and the pick tagged,
the news under its line — a message kept for a briefing alone, a new
briefing unread until shown, the ⋯ menu's Mark as read, Mark as unread and
Delete). Only `Date` is faked there, to 2026-12-26, so the titles hold on
any day.
