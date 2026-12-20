[← Notable bugs](../README.md) · Ours

# A deleted chat came back from the dead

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
