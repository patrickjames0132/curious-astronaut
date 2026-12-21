[← Notable bugs](../README.md) · Ours

# The autosave copied one exploration's conversation into another's row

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
