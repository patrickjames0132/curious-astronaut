# `visuals/house`

The **house kit** for free-form visuals (v9.107.0): everything around the
picture, so a visual can draw whatever its concept needs (a state diagram,
three grids, a tree) and still read as one family with every other.

The template (`../README.md`, "The template") put every concept on an x–y
plot, and the tutor's first widgets showed what that does to an MDP or a
convolution: diagrams on axes labelled "arbitrary units". Here the picture is
the visual's own SVG; only the frame is shared.

## The order a visual follows

```
<Visual title intro>         the card: a claim as the title, what to look at and do
  <Stage width height label> the picture: the visual's own SVG, in its own units
  <Legend items>             what each colour means
  <Readout>                  what the picture shows right now, with numbers
  <Controls>
    <Slider/> <Choice/> <Player/>   each row says what it changes
  <TryThis items>            set-ups worth trying, each with what to notice
```

## The design system

The structure, type and palette are the house's, not each visual's, and the
sandbox enforces all three (`../frame/audit.ts`): a visual that strays goes
back to the tutor for repair, like one with a part missing.

**Structure.** Inside `<Visual>`, only the kit's parts, in the order above;
anything more to draw goes inside the `<Stage>`.

**Type.** The app's own font throughout. The card's text is set by the kit,
on a scale of its own (v9.108.0, as `--vis-size-*` variables): 18px the
title, 14px the reading text (intro, readout), 13px the controls, buttons
and Try this notes, 12px the notes (legend, what a control changes), 11px
the section heads. Inside the stage, every `<text>` takes one class of the scale, and sets no font,
size or weight of its own:

| Class | Size | For |
|---|---|---|
| `vis-name` | 14px, bold | the main things drawn: states, panels, nodes |
| `vis-label` | 13px, medium | smaller things: actions, edges, axis names |
| `vis-number` | 13px, tabular | a value |
| `vis-note` | 12px, muted | an annotation or a hint |
| `vis-small` | 11px, bold, tabular | dense values inside small cells |

`vis-halo` joins any of them when text sits over lines.

**Palette.** Colours come only from the house's variables, never hex,
`rgb()`, `hsl()` or a named colour, so a visual follows the theme:

- roles (set on `.vis-widget`): `--vis-input` (what the reader controls,
  cyan), `--vis-output` (the result, gold), `--vis-highlight` (look here
  now, coral), `--vis-warning` (danger, red), `--vis-context` (everything
  else, muted grey). Since v9.108.0 these are the app's accent, seed gold,
  Reader coral and stop red turned up: the app's inks recede behind
  reading, and a visual is where the eye should go. Light theme takes deeper
  versions that hold their contrast on white;
- neutrals: `--text-strong`, `--text`, `--muted`, `--border`, `--panel`,
  `--bg`;
- tints: `color-mix(in srgb, var(--vis-output) 40%, transparent)`, mixing
  house colours with each other or with transparent;
- and `none`, `transparent`, `currentColor`, `url(#marker)`.

**Glow** (v9.108.0): `vis-glow-input`, `-output`, `-highlight` and
`-warning` give a shape a soft light in its role's colour. It is for the one
or two things the eye should follow (the MDP's car, the convolution's
window and the cell it fills); on everything it would be noise. The card
itself carries the rest of the house's light: a faint wash of the roles
from its corners, a thin bar of them along the top, a glow under the card,
lit buttons on hover and when chosen, a filled gradient Play, the readout's
lit edge and the legend's glowing dots.

**Narrow** (v9.109.0): in a card under 540px wide, as in a Knowledge
Graph lesson, each control row stacks (its name and value above, the input
full width under them) and rows of pills wrap, by container query, so a
visual needs nothing of its own to fit the lesson panel.

Text in the card runs through MathText, so `$…$` is math. The sandbox
refuses math that doesn't parse, and TeX that lost its backslashes to a
plain JS string (`"\frac"` arrives as a form feed and `rac`): the tutor
writes TeX in ``String.raw`…` ``.

Motion comes from `motion/react` (`motion.circle`, `motion.g`,
`motion.path`), shapes and paths from D3 where they help; a visual honours
`useReducedMotion`.

## Imported as `house`

A visual imports the kit as `house` (`index.ts`), the hand-written examples
and the tutor's code alike: an alias in `vite.config.ts` and
`tsconfig.app.json` resolves it in the app, and the sandbox's compiler hands
it over by that name. It holds the components below, `usePlayback` and
`shown`.

## Files

```
index.ts     — the `house` module: everything a visual imports from the kit
House.tsx    — Visual, Stage, Legend, Readout, Controls, Slider, Choice, Player, TryThis
playback.ts  — usePlayback: Play on a timer, Step, Reset, seek; can open on the last step
house.css    — the stage, SVG text classes, the segmented choice
```

## Verified by

`test/visuals/house/playback.test.tsx` (play to the end, start over, step,
seek, reset), and the examples' tests, which drive every control.
