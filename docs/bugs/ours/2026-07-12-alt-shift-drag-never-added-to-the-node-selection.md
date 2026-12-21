[← Notable bugs](../README.md) · Ours

# Alt+Shift+drag never added to the node selection (Windows)

*Found & fixed on the `node-selector` branch (2026-07-12).*

- **Symptom.** The node selector's other gestures worked — alt-drag picked a
  cluster, shift-click toggled one, alt-click cleared — but the **Alt+Shift+drag
  "add this rectangle to the pick"** gesture did nothing (or panned/replaced
  instead). Only that one modifier combo was dead, and only on Windows.
- **Root cause.** **Alt+Shift is the OS keyboard-layout switch on Windows.** The
  moment both were held, Windows grabbed the combo: the browser never saw a
  clean `event.shiftKey` mid-drag, and the layout-switch focus change fired a
  window `blur` — which our `useMarquee` used to **disarm** the capture overlay,
  so the mousedown fell through to react-force-graph and panned instead of
  marqueeing. Nothing wrong with the code's logic (the reducer + a jsdom test of
  the shift branch both passed) — the gesture was simply un-triggerable on the
  target OS.
- **Fix.** Dropped the "replace vs. add" modifier split entirely and made the
  marquee **additive**: every alt-drag unions its rectangle onto the pick (reset
  is alt-click empty / Clear). No second modifier, so no OS collision. The
  `shiftKey` branch and its test are gone; a new test drives two sweeps and
  asserts they accumulate.
- **Lesson / guard.** **Don't build gestures on OS-reserved modifier combos** —
  Alt+Shift (layout switch) and Ctrl+Alt (AltGr on international keyboards) are
  claimed by the platform before the browser sees them, and a passing unit test
  proves nothing about whether a human can actually *fire* the gesture.
  Single-modifier drags (Alt alone here) are safe; anything richer needs an
  in-app affordance (a mode toggle, a button), not a chord.
