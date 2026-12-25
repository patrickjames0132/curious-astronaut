# `watch/` — Nova keeps watch's inbox

**Sentinel**, the agent behind Nova keeps watch (stage 1, v10.10.0), looks
for new papers around the papers the reader has opened in their recent
explorations and keeps the few that matter, each with a line on why. This
folder is its inbox. The backend's story (what's watched, a check's
window, the free shortlist, Sentinel's picks) is in
`src/curious_astronaut/services/watch/README.md`.

## Files

```
WatchModal.tsx    — the inbox as a centred modal: the house dialog's shell
                    and header (ui/DialogHeader, its ✕), portalled to the
                    body; two tabs (v10.19.0), Inbox and Watching
WatchWatching.tsx — the Watching tab (v10.19.0): what Sentinel watches, a
                    📌 toggle on each exploration and paper, Clear all,
                    what isn't watched dimmed
WelcomeModal.tsx  — Welcome back (v10.16.0): opening the app after three
                    days away, Nova's recap and the step to start with,
                    then each exploration used last: Nova's summary (else
                    what the reader did there), what's new and where the
                    reader stopped, each with its button
WatchInbox.tsx    — the inbox's body: findings by exploration, Check now and
                    its progress, Mark all read, the keyless note
WatchRailItem.tsx — the rail's Sentinel item (the beacon and its unread
                    count; while a check runs the beacon transmits, its
                    arcs lit from the centre out, and open, a Checking…
                    pill as Skylab's and the Library's) opening the modal
useWatch.ts       — the inbox's store, shared by the item and the inbox,
                    polled while shown; checkNow, markRead, dismiss; the
                    pins (usePins, setPin, togglePin, isPinned), which the
                    rail's rows read for their 📌
openFinding.ts    — the request to open a finding's paper in its exploration
                    (a window event App answers)
SentinelGlyph.tsx — the beacon
ago.ts            — "3 hours ago", for Last checked
watch.css         — the modal, the inbox and the count bubble
```

## Decisions

- **Pins** (v10.19.0, Patrick, 2026-12-24): with any pin, Sentinel watches
  only the pins (`services/watch/pins.py` says how). Pinned **in the
  rail**: Pin for Sentinel is the first item of each exploration's and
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
- **Clear all** (v10.19.0, Patrick): beside Mark all read in the inbox, in
  its font and size, dismissing every finding as × does one (no confirm:
  Patrick likes plain); and on the Watching tab with any pin, taking every
  pin away.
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
- **The schedule** (stage 2, v10.14.0): the status line adds when the
  next check is ("Last checked 2 hours ago · next check in 7 days",
  `untilText`; "soon" when one is due), its tooltip saying how often;
  nothing with the schedule off. A scheduled check shows as Check now's
  does.
- **Read-only by default** (the ticket): Sentinel only lists; nothing is
  added to a graph or opened unless the reader clicks.

## Verified by

`test/watch/WatchWatching.test.tsx` (the mode, dimming, covered pins, Clear all,
pinning and reloading), `test/watch/WelcomeModal.test.tsx` (the next step, what's new, where the
reader stopped, each button and closing) and `test/watch/WatchInbox.test.tsx`: grouping with why or summary and ties,
Last checked, Check now and its progress, read, dismiss and open (the event
and its payload), the keyless note, and the rail item's count.
