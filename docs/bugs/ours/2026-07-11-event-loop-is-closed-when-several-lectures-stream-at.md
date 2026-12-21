[← Notable bugs](../README.md) · Ours

# "Event loop is closed" when several lectures stream at once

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
