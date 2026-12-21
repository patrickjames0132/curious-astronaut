[← Notable bugs](../README.md) · Ours

# A save that wrote less than was already stored, and destroyed a finished answer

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
