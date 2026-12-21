[← Notable bugs](../README.md) · Upstream

# OpenAlex misdates "Attention Is All You Need" to 2025 — nearly broke the cite-budget model

*Found & handled during the v4.5.0 adaptive-budget build (2026-07-10).*

- **Symptom.** While fitting the landmark-budget model (`ml_pipelines/cite_budget`),
  a **sqrt-age** variant that scored *better* on cross-validation (CV R² 0.73 vs
  0.68) predicted a budget of **~2 landmarks** for "Attention Is All You Need" —
  absurd for one of the most-cited ML papers.
- **Root cause.** OpenAlex's canonical record for that paper reports
  `publication_year: 2025` (it resolves to a low-citation duplicate work,
  `W2626778328`, not the 2017 original), so the model saw **age ≈ 1**. The
  sqrt-age transform is steep near zero, so a wrong age of 1 collapsed the
  prediction; plain-age is linear and far more forgiving there (~30, the right
  ballpark).
- **Fix.** Chose the **plain-age linear model** over the higher-CV sqrt variant
  precisely *because* it survives this dating noise (documented in
  `ml_pipelines/cite_budget/train.py` and the notebook). `compute_features` also
  floors age at 0 so a future-dated seed can't go negative. A test pins the
  misdated anchor (`year=2025 → 30`) so a future "improvement" that reintroduces
  the fragility fails loudly.
- **Lesson / guard.** OpenAlex publication years are **not trustworthy** for
  individual works — anything age-based (this model, and the queued
  landmark→latest date-distribution work) must degrade gracefully on a wildly
  wrong year, and CV score alone can hide a catastrophic failure on a single
  important point. Always eyeball the anchors, not just the aggregate metric.
