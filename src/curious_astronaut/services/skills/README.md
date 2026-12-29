# `services/skills/` — the reader's skills for Nova

The reader's own instructions for Nova: how *they* want it to work with them.
Shorter answers, a way of framing lectures, a favourite way into the
literature ("start from the most recent survey", "favor under-cited work").
Each skill is one Markdown file in the app's data folder, and every
skill that's on goes with every question Nova answers.

Ours are a different thing. `agents/skills/*.md` (`teaching-voice`,
`citation-discipline`, …) are fixed in code and wired into each agent's
`SKILLS` tuple. These are the reader's, live on disk, and the same for all
of Nova.

## The folder

**`data_dir/skills`**, on the machine the server runs on, beside the
databases and PDFs. It isn't a setting (v10.34.0, Patrick): until then it was
`storage.skills_dir`, `~/nova-skills` by default, with a folder picker in
Settings. The files are still plain Markdown to edit in any editor.

It's kept apart from Skylab's folder on purpose (Patrick, 2026-12-21): Skylab
is the reader's notes and notebooks, and these are instructions to Nova, so
mixing them would turn a note into a prompt by accident.

Only top-level `*.md` files count; hidden files and anything else are left
alone. A skill's **id** is its file name without `.md`, checked against a
pattern on every request (letters, digits, `-`, `_`, `.`, space; never a
`/`), so an id can't name a path outside the folder.

## The file

Plain Markdown with an optional header between `---` lines: the shape a
Claude Skill's `SKILL.md` has, so one pasted or dropped in from elsewhere
works as it is.

```markdown
---
name: Concise answers
description: Keep it short.
enabled: false
---
Answer in three sentences or fewer unless I ask for more.
```

Three keys mean something here: `name` (the modal's label and the skill's
heading in the prompt; the file name when absent), `description` (the line
under the name; else the body's first line shows), and `enabled`.

**The switch lives in the file.** Off writes `enabled: false`; on removes
the line, since absent means on. Keeping it in the file rather than in
`config.json` or a sidecar means the file is the one source of truth: a
skill copied to another machine, or edited by hand, says whether it's on.
Any other header key (a pasted skill's `license:`, say) is kept as it is
when the app rewrites the header, and the header is parsed by hand (`key:
value` lines), not as YAML, so no dependency and no surprises from YAML's
typing.

**Adding.** `create` takes the Markdown whole. Its name is the one typed in
the modal, else the header's, else the dropped file's name (a file named
`SKILL.md` with no header name becomes "New skill" instead). The file is
named for the name, slugged, and numbered when taken, never overwritten.

**Saving** keeps the file's name (renaming a skill changes its header, not
its file, so an editor holding the file isn't pulled out from under) and
refuses a save over an edit made elsewhere, by modification time, like
Skylab's notes: the `version` is the time in nanoseconds **as a string**,
because a 19-digit JSON number is rounded by the browser.

**Removing** sends the file to the system Trash, like Skylab, so a slip can
be undone.

**A cap of 20,000 characters a skill** (`MAX_BODY_CHARS`). Every skill that's
on is sent with every question, so an essay pasted by mistake would tax every
turn. The modal shows the count against it.

## The prompt

`render_instructions()` is the block the agents carry, through
`agents/prompts.reader_skills`: a preamble, then each enabled skill under
`## <name>`. It's read from disk on every run, so an edit applies to the next
question; it's `""` when nothing is on (PydanticAI drops an empty
instruction); and a folder that can't be read logs a warning and gives
nothing. A reader's skill must never break Nova. Each render logs the names
of the skills it carried at INFO, so whether a skill applied is a grep of
`data/curious-astronaut.log` (`reader's skills`), not a guess from how the
answer reads.

**Style, never grounding** (settled 2026-12-21). The preamble tells the model
these shape tone, length, format, framing and which work to favor, and that
where one conflicts with the rules above it about searching first,
grounding and citing, the rules win. Skills can't switch off `_must_have_looked`
or `citation-discipline`. If that is ever wanted, it's a deliberate ticket
of its own, not a skill.

**Which agents.** The ones whose words the reader reads: the researcher
(chat, Skylab included), the lecturer and its reading, and the tutor's five
lesson-writing agents. The structural ones (router, search workers, the
tutor's planners, the summarizer) don't, because "keep it short" has no
business in a search query or a JSON plan. The list and its order (just
before `today`, for the prefix cache) are in `agents/README.md`.

## Who uses it

`routes/skills.py` (the Skills modal's API, `frontend/src/skills/`) and
`agents/prompts.reader_skills`.

## Verification

`test/curious_astronaut/services/skills/test_store.py` covers adding
(pasted, dropped, a Claude `SKILL.md`), numbering, the header round trip,
the switch, a hand-written file, the conflict, the id check, the Trash and
the rendered block. `routes/test_skills.py` covers the API and its statuses,
and `agents/test_prompts.py` checks which agents carry the block and that a
change applies to the next run. The tests' autouse fixture points
`data_dir` at a temporary directory, so they never touch the real folder.
