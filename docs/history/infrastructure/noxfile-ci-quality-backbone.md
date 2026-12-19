[← Shipped history](../README.md) · Infrastructure, quality & tooling

- [x] **`noxfile` + CI quality backbone** *(2026-07-03)* — **`uv run nox`** runs
      four sessions from `noxfile.py` (all reusing the uv env): **`precommit`**
      (pre-commit hooks + **ruff** lint), **`mypy`** (types), **`tests`**
      (**pytest** over a new `test/`, offline smoke tests), and **`security`** (a
      **Trivy** fs scan that skips cleanly when trivy isn't on PATH, so the gate
      stays green without it). Config lives in `pyproject.toml`; `CLAUDE.md`
      documents the gate. mypy runs on a **lenient baseline** (see next item).
      *(From the `todos.md` inbox, 2026-07-03.)*
