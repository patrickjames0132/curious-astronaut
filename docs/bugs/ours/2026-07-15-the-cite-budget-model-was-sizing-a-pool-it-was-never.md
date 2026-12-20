[← Notable bugs](../README.md) · Ours

# The cite-budget model was sizing a pool it was never trained on

*Found & fixed on the `s2-fallback-density-budget` branch (2026-07-15).*

- **Symptom.** With `cite_limit: null` (unbounded) the s2 live path still shipped
  exactly 63 landmarks for DQN — and they piled into two years rather than reading
  as a map of the field.
- **Root cause.** `adaptive_cite_limit` predicts the landmark budget from the seed's
  **age + citation count**, and its label was collected over **OpenAlex** pools —
  where a seed's citers are ranked across its *whole* history. It reads DQN's
  age=13 and infers "old classic, landmarks spread over decades, afford ~63". The
  live S2 pool is truncated at the offset ceiling (2019+, not 2013+), so 63 lands
  three times denser than the label ever meant. The features transferred; the
  *label* didn't. `cite_limit: null` was a red herring — with the adaptive toggle on,
  config is only the ceiling the model clamps against, so a `null` can only ever
  raise a cap the model is already far under.
- **Fix.** The live path stops predicting and reads the pool it already holds
  (`budget.select_landmarks`) — the model's own rationale (don't fetch a pool just
  to size a trim) doesn't apply where the pool is in memory. The model still serves
  the ranked paths (OpenAlex, the offline corpus), where its premise holds.
- **Lesson / guard.** **A model's training distribution is part of its contract, and
  identical features don't make two sources interchangeable.** The skew was invisible
  because the inputs were legal and the output was plausible. It surfaced only by
  running the model's own label rule against the served pool: 63 predicted, 29
  admitted. `test_live_s2_fallback_selects_instead_of_predicting` pins which path
  gets which rule.
