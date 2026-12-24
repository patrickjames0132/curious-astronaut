# `agents/orchestrators/sentinel`

**Sentinel**, the agent behind Nova keeps watch (stage 1, v10.10.0). Given
an exploration (its name and the papers its reader has opened in it) and a
numbered shortlist of new papers around them, it picks the few that matter
to this reader, best first, each with one sentence on why, written to the
reader ("extends the decoding in your Comp-BP paper").

```
config.py — AGENT_ID ("sentinel"), the system prompt, MAX_CANDIDATES (30),
            SUMMARY_CHARS, WHY_CHARS
main.py   — Target, Candidate, the structured Draft, verify, pick, ready
```

## Decisions

- **Its own agent id** (Patrick, 2026-12-22), unlike the briefer and the
  questioner, which borrow the researcher's model: it runs unattended over
  every watched exploration, so the reader can put it on a cheap model
  alone. Its Settings rows (Agents → Sentinel) are its model and its
  knobs, `SentinelExtras` in `config.py`: `recent_days` (30), `picks` (5),
  `related_from` (5), and the schedule's `every_days` (7; v10.14.0, see
  `services/watch/schedule.py`). A config file from before gets its entry on load
  (`DEFAULT_AGENTS`), on the summarizer's model (`MODEL_FROM`).
- **Named Sentinel** (Patrick, over "watcher", 2026-12-22): a guard on
  duty, always on.
- **The model chooses, code checks** (`verify`), as the questioner's quotes
  are checked: a number it wasn't given, or one picked twice, is dropped,
  a why is collapsed to one line and trimmed to `WHY_CHARS`, and at most
  `picks` are kept. No candidates (or no room) means no call.
- **Relevance before volume** (the ticket): the prompt says citing one of
  the reader's papers isn't relevance on its own, and gives each candidate
  its **ties** (which of the reader's papers it cites or was found near),
  so a paper tied to several reads as stronger. The free ranking before it
  is `services/watch`'s.
- **Model failures propagate**; `services/watch` logs them and keeps the
  free ranking, so a check never comes back empty for a model's sake.

## Verified by

`test/curious_astronaut/agents/orchestrators/sentinel/test_main.py`: the
prompt's numbered candidates, ties and room; verify's dropping and capping;
no call without candidates. Scripted models only.

## `welcome.py` — Welcome back's recap (v10.16.0)

A second call on Sentinel's model, made when the reader opens the app after
three days or more away: given how long they were away and, for the
explorations used last, what each is about, what they did there, where
they stopped and what Sentinel found, plus a numbered list of steps the app
can take them to, it **writes a summary of each exploration, a recap across
them, and chooses the step to start with**. (Its first version wrote one
line that only restated the step; Patrick saw no remark at all.) It's told
never to pad or guess when little is recorded.
It only ever chooses among the steps it's given, so its answer is always
somewhere the app can go; `verify` refuses a number it wasn't given, and
`services/watch/welcome` falls back to its fixed order then, on any
failure, and with no model set up.
