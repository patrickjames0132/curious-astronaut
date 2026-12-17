# `agents.orchestrators.figure_finder`

A one-shot vision agent (v9.64.0): shown one page of an uploaded PDF as an
image, it lists every visual element a reader might want as a picture —
figures, diagrams (uncaptioned inline ones too), charts, tables, algorithm
boxes, code listings, photos — each with a pixel box, its printed label and
caption, and a one-sentence description.

It exists because the caption-anchored miner (`services/pdf/floats.py`) can
only find what it can anchor: a figure needs a caption block it recognises,
and its box is grown from the drawings next to that caption, which in a book
like Sutton & Barto's swallows grey example panels and paragraphs of body
text. The model looks at the page the way a reader does.

## Contract

`find_figures(png, width, height)` returns `list[FoundFigure]`, boxes in the
image's pixels, and **raises** on any failure — the caller
(`services/sources/figures.py`) falls back to the miner for that page, and
has to know that it failed to do so. Everything else lives with the caller:
which pages, rendering at a size no Claude model resizes (so pixels map
straight back to PDF points), clamping, shrinking each box to the ink inside
it, dropping boxes that sit inside another, and caching per page.

Its model is the `figure_finder` entry in `config.llm.agents`, shown on
**Settings → Library → Figures** rather than Agent Settings, beside the
other figure settings. A config.json from before v9.64.0 gets the entry
added at load (`config.DEFAULT_AGENTS`). "Apply Default Models" puts it on a
vendor's light model.

## Why these choices

- **Pixel coordinates, not normalised ones.** Claude places boxes well in
  absolute pixels of the image it sees and poorly on a 0–1000 scale; the
  service converts.
- **Haiku 5.5 by default.** A 15-page test on two library books (Sutton &
  Barto; Albrecht et al.) found Haiku 5.5, Sonnet 5.5 and Opus 5.5 equally
  good at finding and boxing figures, at about $0.001, $0.013 and $0.026 a
  page. Any model that reads images works; one that can't simply fails and
  the page falls back to the miner.
- **Captions outside the box for pictures, inside for tables and
  algorithms** — the same rule the miner follows, because a table's title is
  part of what it is, while a figure's caption is shown under the card.

## Verified by

`test/agents/orchestrators/figure_finder/test_main.py` (the `fake_claude`
fixture: a scripted output reaches the caller intact; a failure raises).
