# `src/knowledge/assistant`

The **Knowledge Graph Assistant** (v8.25.0; the code calls it the course
assistant): since v9.0.0 not a panel of its own but the one assistant
(`teacher/Teacher`) docked beside a thread's course, which this folder lends
its words and asking (`useCourseView`, `assistant/views`), talking in the
dock's chat (`store/chats`). Ask what a concept means, how two connect, or what to study next; a
lesson's **Explain** and **Simplify** (a highlighted passage,
`../../selection/SelectionMenu.tsx`) ask here too, and its **Chat** (v8.26.0) attaches the passage to the bar as a
quote card for a question of the reader's own (`quotedMessage`; the card
is `.course-quote` in `teacher/teacher.css`).

```
assistant/
  useCourseView.ts    — what the course lends the one assistant: its words and asking
  askCourse.ts        — what the course sends (askCourse), a lesson's messages
  context.ts          — the course as the assistant reads it
```

**Since v8.38.0 the stream engine is shared** (`../../assistant/`), and
since v9.0.0 the panel too: one assistant for every view. This folder keeps
what is the course's own: its words, its context, and how a lesson's
passage is quoted. The decisions below still hold; they now describe the
one panel as the course uses it.

## Why it is shaped like this

- **The researcher, generalized, not a new agent** (Patrick, 2026-10-17).
  The assistant's `knowledge` view runs the same graph-free researcher as
  the General chat, with the course laid out where a graph would be
  (`orchestrators/assistant`, `context.course_context`). So it keeps the library, paper and
  web search, the citation chips and the trace, and the transcript renders
  exactly as Teacher's does (`teacher/transcript/ChatMessage`). Its prompt
  tells it whose assistant it is and to answer a question *about the course*
  from the course, searching only when the question reaches past it.
- **What it reads** (`context.ts`): every item in teaching order (the paper
  first), with its kind, check-off, what it needs and why, a synthesis's
  concepts and target, and **every lesson written so far**, image markers
  removed. The server shows the open lesson whole and the others' openings,
  under a ceiling, so a long course can't crowd out the question.
- **The dock's chat** (v9.0.0, `store/chats`). It writes to the chat you
  were last in, shared with every view's assistant, each question tagged
  with the paper and its course. Until v9.0.0 assistants were encapsulated
  per tool (Patrick, 2026-10-09) and this one kept the thread's Knowledge
  Graph chat (`<threadId>:knowledge`, `ThreadRecord.courseChat`); the
  OnePager's "One assistant" reversed it on purpose.
- **A thunk, not a hook.** Two places ask: the composer, and Explain or
  Simplify in the lesson panel, which may fire while the assistant is still closed (it opens
  through the shell's `onAssistant`). Both dispatch `askCourse`, and the
  stream addresses its chat by key, so leaving the course or the thread
  never stops or misroutes an answer, as in `teacher/useConversation`.
  Asking again in the same chat supersedes the last question.
- **Smaller than Teacher on purpose**: no landing shape, no lecture routing,
  no paper filters, and its `@` list offers chats only: a paper picked there
  would be nothing but its title in the question, since this agent has no
  numbered papers to attach it to. It does share Teacher's 📚 Library filters picker
  and the one-line notes over the bar (`teacher/SourcePicker`,
  `teacher/ComposerNotes`; Patrick noticed the picker missing at the first
  browser round). Like the docked Citation Graph assistant's, the picker is
  a round icon inside the bar since v8.28.0, with no row under it. The
  Model picker came the same way (v8.33.0, `teacher/ModelPicker`): the bar
  arbitrates its two popovers so only one is open (`openPopover`); and its
  answers wear the same response timer, which `ChatMessage` draws. Also
  since v8.28.0 it doesn't search for papers (the `knowledge` view runs the
  researcher with `paper_search=False`): it answers from the course, the
  library and the web, and finding papers is the General chat's job. A chat
  picked from its `@` list attaches as a chip over the bar (v8.29.0), as in
  the Citation Graph's, and waits for a question: chips alone send nothing.
  Its list has no search row, so Enter with nothing arrowed onto sends.
  While an answer is still searching, ⚡ Quick response on it stops the
  run and asks again with no tools (v8.30.0; `retry(index, true)`,
  `askCourse`'s `quick`), as on the Citation Graph's and the General chat.
- **The tutor's suggested syntheses are still to come.** The OnePager's
  Knowledge Graph assistant ticket planned them as this assistant's tool; it
  shipped without them (Patrick, 2026-10-17) and they stay an open follow-up.

## Verified by

`test/knowledge/assistant/context.test.ts` (order, links, check-offs,
lessons, the outline), `test/knowledge/KnowledgeNetwork.test.tsx` (Explain
and Simplify from a highlighted passage reaching this chat with the course, the graph
untouched; Chat attaching it to the bar, focused, let go by Backspace, and
sent with the reader's question), `test/teacher/history.test.ts` (the per-chat sibling index and a
mentioned course chat's outline), `test/store/threads.test.ts` (the chat
saved and restored beside the thread's own), `test/App.test.tsx` (where it
docks), and on the server `test/curious_astronaut/routes/test_agents.py`.

Quick response preserves the working answer’s original start time when replacing
the exchange, so its running and completed timers include the full wait. New
messages and ordinary retries start a fresh clock.
