[← Notable bugs](../README.md) · Ours

# The last save is the one the browser throws away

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
