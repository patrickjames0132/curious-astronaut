# `known/` — the Memory modal

One shared, cross-course list of what the reader already knows (2026-12-30;
named "What You Know" until 2026-12-31, renamed for something shorter and
more evocative — the code, routes and storage underneath kept their `known`
names). Opened from the rail's **Memory** item, between Skills and
Settings — its rail glyph and dialog tile icon are a computer chip
(`ui/ChipGlyph`, 2026-12-31; no such glyph exists in Unicode, so it's drawn
rather than an emoji, the way `watch/SentinelGlyph` and `ui/DatabaseGlyph`
are). It briefly wore a 💡 lightbulb, and the pencil Skills now keeps,
before this.
Gathered from three places: a course's own check-offs (synced by
`knowledge/KnowledgeNetwork.tsx` on every toggle), anything the reader has
told Nova directly in chat (the `remember_known` tool, backend side), and
items typed straight into the modal. Every assistant reads it to decide
**how** to explain — skip re-teaching a listed basic, build comparisons on
it — and it is explicitly never grounding: nothing here is cited, and a
concept missing from it is never evidence the reader doesn't know it. The
backend's story (the store, the dedup rules, the prompt block, the tool) is
in `src/curious_astronaut/storage/README.md` and the
`agents/orchestrators/{assistant,researcher}/README.md`s.

```
known/
  KnownModal.tsx — the modal: list, add, remove
  known.css
```

## What it does

- **Lists every item** with a one-line caption for its source: a course
  item names the course (`from "<course title>"`), a chat item says `told
  to Nova in chat`, a manual addition gets no caption — it's plainly the
  reader's own. The header's subtitle is a running count: `"14 items, from
  6 courses and 2 told directly"`.
- **Adds one** from a text box at the top (**Add**), for something the
  reader wants listed without checking it off anywhere or saying it in chat.
- **Removes one** (**×** on its row). Removing a `course` item here does
  **not** un-check it in its course — the two surfaces aren't wired to each
  other that way; un-checking the box in the course is what removes its
  list entry (see `KnowledgeNetwork.tsx`'s sync effect).
- **Reads afresh on every open**, so a check-off or a chat statement made
  since the last open shows without a reload. **Escape** closes it.
- **Nova stands in for an empty list** (`ui/NovaWaiting`, picture
  `/nova-known.webp` — Skills' graduation-cap Nova, kept here when Skills
  took its own archer picture 2026-12-31), teleporting to a small cameo by the ✕
  (`DialogHeader`'s `art`) the moment there's something to show — the same
  crossfade Library/Skills/Lookout use. `items` starts `null` ("not fetched
  yet this mount", mirroring Skills' `folder`) and a reopen's refetch quietly
  replaces it in place rather than resetting to `null` first — the modal stays
  mounted behind `open` (`App.tsx`), so an earlier fix that cleared the list
  on every open made the header's Nova cameo flash off and back on each
  reopen (`novaInHeader`).

## Design decisions worth knowing

- **No dedup across sources, stage 1** (confirmed with Patrick, 2026-12-30).
  Two courses naming the same idea differently — or the same way — each
  keep their own entry; nothing here silently merges them. Revisit only if
  the list gets noisy enough that it's actually felt.
- **The house dialog shell**, like Skills/Watch/Library:
  `ui/DialogHeader` + `usePresence`'s fade (not Settings' edit-and-save
  bar — every action here applies at once) + a portal to `document.body`.
- **A blank add is a no-op**, not an error — `submitDraft` trims and bails
  silently on nothing to add, same posture as Skills' editor.

## Verification

`test/known/KnownModal.test.tsx`: the list with its captions and count, a
removal, and adding a manual item. The API client is `api/known.ts`, tested
in `test/api/known.test.ts`.
