# `src/setup` — the first-run setup, and whether Nova can run

Two things that belong together because the first decides the second
(v9.45.0): the modal a fresh install opens on its first launch to collect
keys, and the store every Nova-backed feature reads to know whether it has
a model to run on.

```
setup/
  SetupModal.tsx — the four-page first-run modal: data providers, Nova, lesson videos, done
  readiness.ts   — `/api/settings/readiness` as a module store, the
                   feature → agents map, and the first-run flag (SETUP_KEY)
  KeyHints.tsx   — where each optional key comes from, in the same words here and in Settings
  setup.css      — the modal, in the settings modal's tokens and buttons
```

## Why it exists

Installing the app on a machine with no keys used to land on a home page
that couldn't search (direct search *is* an agent, the paper scout) and on
paper cards that all looked ready and all failed. Worse, the template's
Anthropic key was the placeholder `"sk-ant-..."`, which counted as filled
in, so the app believed Nova was set up and every AI call died on a bad key
(see `docs/bugs/`). The setup asks up front; readiness makes the keyless
app honest about what it can do.

## The setup modal

- **Page one, data providers.** The Semantic Scholar key, then OpenAlex as one
  section (the polite-pool email and the key, under one hint that gives the
  signup link first and the key page second), with the warning that keyless means shared
  public limits (rate limiting, OpenAlex's daily usage cap). Every key's hint
  on both pages, AI vendors included, links to where to get it (in a new tab,
  via `ExternalLink`, labelled with its own address).
- **Page two, Nova.** Pick one vendor (Anthropic, OpenAI, Google, Ollama)
  and give its key, or Ollama's server URL (pre-filled with the usual
  `http://localhost:11434/v1`). It says plainly what runs without one:
  search, the Citation Graph, the Reader and Skylab; not Nova, the Knowledge
  Graph or Criticisms.
- **Page three, lesson videos** (v10.40.0). The optional YouTube key, on a page of its own
  so it isn't taken for a data provider (Patrick): no papers come from it.
- **Page four, done.** What was set up, and for anything skipped, where to
  add it later in Settings. A skipped model and skipped data keys each get a
  **warning card** (`.setup-warn`) saying what it costs — Nova, the Knowledge
  Graph and Criticisms off; graph builds slowed or failed by Semantic
  Scholar's rate limits and OpenAlex's daily cap — and a muted line saying
  where to add it. The cards come first, together, and the lines after them.
  (The data one was a muted line alone until 2026-12-20; Patrick wanted it as
  loud as the model's.) **Skip** and **Esc** come here too, never straight
  out, so the "add it later" message is always seen; skipping saves
  nothing.

**Pictures.** The Nova page shows Nova in its top-right corner
(`public/nova-still.webp`, since v10.21.0 the first frame of the launcher's
animation, cut tight from `astronaut-frames.webp` at its full 113×129:
Patrick, it has more detail and lighting than the painting's cut-out,
`nova-icon.webp`, which it replaced), and the data providers' page the rail's data-source cylinder
in the same corner and slot, a little smaller, in the rail's colour
(`ui/DatabaseGlyph.tsx`, v9.57.0, Patrick). The lesson videos' page has
YouTube's play button there, in its own red (`ui/YouTubeGlyph.tsx`, v10.40.0). Each AI provider's box on
the Nova page carries its mark in its own top-right corner
(`VendorMark.tsx`): Simple Icons' CC0 shapes, inline in the text colour, so
one copy serves both themes. The data providers' labels carry their logos
(`ui/ProviderLogo.tsx`, over `public/logos/`), a white mark on the dark theme
and a black one on the light. Both images render and CSS shows the one that
fits, so a theme switch needs no re-render. The component lived here until
v9.88.0, when the rail's cylinder began wearing the chosen logo as a badge.

**Pages slide.** Each move slides the new page's header and body in from
the side it lies on: from the right on Next, Save or Skip, from the left on
Back. The footer stays put. The page wrapper is keyed by page number, so
every move remounts it and replays the CSS animation, with no animation
library and no state to clear. The slide is off under
`prefers-reduced-motion`.

**Saving is two writes.** The key goes first, because a vendor's models can
only be listed once its key is saved (`/api/settings/models`). Then the crew
moves onto that vendor's default models, the same picks as Settings'
*Apply Default Models* (`POST /api/settings/default-models`), but only the agents on a vendor that isn't working.
A free Google key can't use Google's top model; the closing page says so and
names the one chosen instead (v10.44.0).
A crew someone already chose, on a vendor that works, stays theirs. If the
models can't be listed (a bad key, Ollama not running), the key stays saved
and the closing page says to check it and press Apply Default Models.

**Who sees it.** `App.tsx` opens it when neither its flag nor the home
tour's is set. An install that already took the home tour predates it, so
an upgrade doesn't spring it on existing users. The home tour waits until it
closes.

## Readiness

`readiness.ts` holds the probe's answer: per agent, whether its vendor is
filled in. It is fetched on load and again after every settings save,
never polled. The probe is config-only on the server, with no network calls.
`FEATURE_AGENTS` maps each model-backed feature to the agents it needs:

| feature     | agents                  | what steps aside without it                       |
| ----------- | ----------------------- | ------------------------------------------------- |
| `nova`      | researcher, lecturer    | the astronaut and docked panel, the Reader's lecture and highlight menus, the landing bar's model/library pickers (it searches instead) |
| `knowledge` | tutor                   | the Knowledge Graph card (greyed, with a tooltip) |
| `ranking`   | ranker                  | nothing on screen: the pyramid's rows and Next lesson follow the links alone |
| `reviews`   | researcher, summarizer  | the Criticisms card (greyed, with a tooltip)      |
| `tldr`      | summarizer              | the detail panel's ✦ generate-a-TL;DR tab         |
| `briefing`  | briefer                 | Frontier's and Criticisms' Write briefing buttons (greyed, with a tooltip) |
| `open`      | researcher              | Frontier's Find open questions button (greyed, with a tooltip) |
| `news`      | web_scout               | Frontier's Find news button (greyed, with a tooltip); a vendor that can't search the web is told by the server's 503 |

**Unknown reads as ready.** Until the probe answers, or if it fails, every
check says yes, so a configured app never flashes grey on load. A key that
is filled in but wrong still reads as ready: only a call can tell.

**Installed extras too (v9.48.0).** The probe also says which optional
extras are installed (`extras`, from the server's `optional.available`, a
`find_spec` that never loads torch). `extraReady` / `useExtraReady` read it,
unknown again reading as installed, and `needsExtra` writes the tooltip: what
needs the add-on and the command that installs it, by its published name. One
surface steps aside on it today: the rail's 📚 **Library**, without
`sources`, since nothing can be added or searched there (`aria-disabled` and
`.is-locked`, not `disabled`, so its tooltip still shows). Skylab does not:
its notes need no extra, and a notebook without `lab` already says inline that
code can't run (Patrick: keep it as it is).

The tours follow the same switch: `tour/steps.ts`'s `forNova` drops Nova's
stops keyless and adds their keyless twins (see `../tour/README.md`).

## Verified by

`test/setup/` (the modal's skip, save and unreachable-vendor paths against
a stubbed server; `featureReady`), `test/tools/ToolCards.test.tsx` (locked
cards), `test/tour/forNova.test.ts`.
