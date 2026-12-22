# `visuals/examples`

Hand-written visuals in the **free-form format** (v9.107.0): React with D3
and motion, inside the house kit (`../house/`). They are the bar the format
is judged by on the `#visuals` page, and **the tutor's worked examples**: the
build copies these files, as they are, into the bundle's `nova-examples/`,
where the tutor's prompt reads them. So they import only what the tutor's
code may (`react`, `d3`, `motion/react`, `house`), and a change here changes
what the tutor learns from.

Both were picked because the template failed them: neither concept is a plot.

- **`MarkovDecision.tsx`**: the racing car of Berkeley's CS188 (Cool, Warm,
  Overheated; Slow or Fast) as its state diagram. The policy is chosen on the
  diagram's decision dots or the controls; its values are the two Bellman
  equations **solved exactly** (`policyWorth`), not iterated; the readout runs
  one step of policy improvement (`actionWorth`) and says which state should
  switch. A drive, sampled with a seeded generator (`drive`) so New drive is
  the only thing that changes it, plays along the arrows with its discounted
  rewards adding up.
- **`Convolution.tsx`**: an 8 × 8 image, a 3 × 3 filter and the 6 × 6
  feature map. The window glides across the image with its nine products
  inside it, beams joining patch, filter and cell; the map fills in per step.
  The image takes drawing, a weight takes a click (−1 → 0 → 1, making the
  filter "Your own"), ReLU drops the negatives, and hovering a finished cell
  moves the window back over its patch. It computes cross-correlation, as CNN
  layers do.

Each keeps its math in exported pure functions, so the tests check the
numbers and not just the drawing.

## Verified by

`test/visuals/compile.test.tsx` compiles each from its file the way the
sandbox does, draws it, presses every Try this, and holds it to the
sandbox's checks.

`test/visuals/examples/`: the textbook values (10, 15.5, 14.5 at γ = 0.9),
improvement advice, seeded and terminating drives; each position's products
and sum, the shift that moves the response; and every control changing the
readout.
