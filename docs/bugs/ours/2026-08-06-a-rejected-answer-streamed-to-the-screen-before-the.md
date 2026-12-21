[← Notable bugs](../README.md) · Ours

# A rejected answer streamed to the screen before the guard could reject it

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
