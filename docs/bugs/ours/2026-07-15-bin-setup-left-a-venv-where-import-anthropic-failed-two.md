[← Notable bugs](../README.md) · Ours

# `bin/setup` left a venv where `import anthropic` failed — two dists, one import package

*Found & fixed on the `s2-fallback-density-budget` branch (2026-07-15).*

- **Symptom.** After a routine session-start `bin/setup.bat`, the **entire backend
  suite failed to collect** — 14 collection errors, all from `import anthropic`
  raising `ModuleNotFoundError: No module named 'docstring_parser'`. Nothing in the
  working tree had touched either package.
- **Root cause.** `1609833` correctly removed **pydoclint** from the project env
  (it pins `docstring-parser-fork`, which collides with the mainline
  `docstring-parser` that `anthropic` requires). But both distributions install the
  **same `docstring_parser/` import package**, so uv's uninstall of the fork
  **deleted the directory the mainline dist owns** — leaving `docstring_parser-0.18.0.dist-info`
  behind with no code beside it. uv therefore believed the package was installed
  and `uv sync` was a no-op: a broken env that reports itself as current.
- **Fix.** `uv sync --reinstall-package docstring-parser`. Only bites machines whose
  env still had the fork when they pull `1609833`; a fresh checkout is unaffected —
  which is exactly why it survived CI and landed on `main`.
- **Lesson / guard.** **Uninstalling one of two distributions that share an import
  package can silently maim the survivor, and `uv sync` won't detect it** — its
  metadata says installed. If an import breaks for a package nothing changed, check
  whether the *directory* still exists before trusting the resolver. The trailhead
  is the pinned comment in `pyproject.toml`'s dev group explaining the collision.
