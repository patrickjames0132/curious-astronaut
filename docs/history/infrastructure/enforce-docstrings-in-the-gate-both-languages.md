[← Shipped history](../README.md) · Infrastructure, quality & tooling

- [x] **Enforce docstrings in the gate, both languages** *(2026-07-10, no
      version bump — quality tooling; the whole sweep is runtime-invisible,
      bundle hash unchanged)* —
      - **Backend:** ruff's pydocstyle **`D` rules on (Google convention)**
        — a missing module/class/function docstring now fails the gate
        (D205 deliberately ignored: the house style opens with flowing
        multi-sentence paragraphs). **pydoclint** evaluated and adopted for
        *completeness*: Args must match the signature, Returns must exist
        where a value comes back (new pre-commit hook + `[tool.pydoclint]`;
        type-matching and raises-checks off — types live in annotations,
        and the house style rightly documents *propagated* exceptions,
        which pydoclint's lexical raises-check would outlaw). Sweep fixed
        ~45 gaps: 20 auto-fixed quote placements, 7 undocumented params
        (incl. every researcher tool's `ctx` and ingest's `on_progress` —
        the exact complaint), 5 tool Returns sections, missing
        `__init__`/method docstrings, `_figure_pool`/`resolvable_id` Args.
      - **Frontend:** oxlint's **jsdoc plugin on** (`require-param` with
        `checkDestructured: false` — component props stay documented on
        their Props interfaces, not duplicated as tags — `require-returns`,
        description/name/tag rules; off for `test/**`, mirroring the
        backend's per-file-ignores). Fixed all 96 completeness findings and
        swept JSDoc onto the 17 still-undocumented functions (components,
        selectors, reducers, hooks), so every function is documented with
        backend-style structure. **Caveat:** oxlint has no `require-jsdoc`,
        so *presence* on brand-new functions stays a convention (CLAUDE.md);
        completeness of anything documented is machine-enforced.
      *(From the `todos.md` inbox, 2026-07-09.)*
