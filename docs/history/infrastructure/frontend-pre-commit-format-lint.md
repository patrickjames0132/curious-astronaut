[← Shipped history](../README.md) · Infrastructure, quality & tooling

- [x] **Frontend pre-commit (format + lint)** *(2026-07-09, no version
      bump — dev tooling, not the app)* — **prettier** (3.8.4, pinned exact)
      added as the formatter, configured to the existing house style
      (`semi: false`, single quotes, printWidth 100) so the one-time sweep
      stayed small (23 files, +166/−159, render-equivalent JSX whitespace
      reflows only); scoped to `src/**/*.{ts,tsx,css}` + `test/` +
      `vite.config.ts` — deliberately not the hand-formatted READMEs or the
      JSONC tsconfigs.
      Two **local pre-commit hooks** (prettier then oxlint, both running the
      frontend's own npm scripts) join the existing gate, so
      `uv run nox -s precommit` now enforces frontend hygiene the same way
      it does backend hygiene — prettier fixes in place like ruff `--fix`
      (verified with a negative test: a deliberately mangled file failed the
      run and came back formatted). New npm scripts `format` /
      `format:check`. *(From the `todos.md` inbox, 2026-07-07.)*
