# Development

Running Curious Astronaut from a source checkout, the full configuration
reference, and how the codebase and its quality gates are laid out. To just
*use* the app, the [README](../README.md) is all you need.

## Architecture

```
┌──────────┐  find seed   ┌─────────┐   whole graph      ┌──────────────────┐
│  search  │ ───────────▶ │ backend │ ─── seed/refs/ ──▶ │  Semantic Scholar│
│  (S2+LLM)│  (title/id)  │ (Flask) │     citations      │       — or —      │
└──────────┘              └────┬────┘  (one provider)    │     OpenAlex     │
                               │ /api/graph (thin cache)  └──────────────────┘
                               ▼
                     ┌───────────────────────┐
                     │  React + force graph  │  ← the interactive map you explore
                     └───────────────────────┘
```

**Stack:** Python/Flask + uv · [PydanticAI](https://ai.pydantic.dev) agents on
Claude · React + TypeScript (strict) + Vite + Redux Toolkit ·
[`react-force-graph-2d`](https://github.com/vasturiano/react-force-graph) ·
[OpenAlex](https://openalex.org) (citations) +
[Semantic Scholar Academic Graph API](https://api.semanticscholar.org/api-docs/) ·
[ar5iv](https://ar5iv.org) + pymupdf-mined open-access PDFs for figures/full text ·
[Hugging Face Papers](https://huggingface.co/papers) for code & artifacts ·
sentence-transformers + sqlite-vec for the local library. Runs locally.


## Setup from source

The toolchain (python, uv, nodejs, trivy, gh) is pinned in `.tool-versions` —
[mise](https://mise.jdx.dev) installs it all with `mise install` (mise reads
the asdf-format file and works on Windows and macOS alike). With mise in
place, `bin/setup.bat` (Windows) or `bin/setup.sh` (macOS/Linux) does the full
bootstrap: pinned tools, a full `uv sync` (dev tooling, the notebook
`research` group, and every optional extra), and the frontend install + build.
Without mise, `uv` and `Node.js` installed any other way work fine too.

> **Three capabilities are optional extras**, because they are most of the
> install and a reader who only wants the graph and the teacher needs none of
> them — core is **93 MB** against **1.0 GB** with everything (measured on macOS
> 2026-09-27, fresh installs from PyPI; running the app adds ~30 MB of bytecode
> caches on top):
>
> | Extra | Gives you | Cost |
> | --- | --- | --- |
> | *(core)* | the graph explorer and the AI teacher | 93 MB |
> | `pdf` | figures, tables and algorithm boxes mined from PDFs; the Reader's PDF contents and assistant | +54 MB |
> | `corpus` | the offline Semantic Scholar citations corpus | +44 MB |
> | `sources` | search over your own uploaded books and PDFs | +778 MB |
>
> `bin/setup` installs all of them. To pick: `uv sync --extra pdf`, or
> `pip install 'curious-astronaut[pdf,corpus]'`. Nothing breaks without one — the feature
> says it isn't installed and names the command. See
> [docs/first-run.md](first-run.md).

> **Windows pulls a CUDA build of torch** (~1.8GB, from PyTorch's `cu130`
> index) with the `sources` extra, so the local embedder can use a GPU if you
> have one — PyPI's Windows wheel is CPU-only, and that's the whole difference
> between ~80 and ~1500 chunks/s at ingest. It falls back to CPU on a machine
> without a GPU, and macOS/Linux resolve torch from PyPI as usual. See
> [`sources.embedding.device`](configuration.md).

### 1. Configure

```bash
cp config.example.json config.json
```

All configuration lives in `config.json` (gitignored — it holds your keys; no
environment variables, ever). Every field must be *present* and is validated at
startup by Pydantic, so a malformed value fails fast with a clear message — but
the API-key values may be left blank. For the **full value-by-value reference**
(every tunable, its default, and *why* it's there), see
**[docs/configuration.md](configuration.md)**.

The two **data-source keys are completely optional** — Curious Astronaut explores the graph
fully without them, just on tighter public rate limits. The **Anthropic key is
the one that unlocks the AI teacher** (lectures, research Q&A, library chat); the
graph explorer runs fine without it, but Nova needs it.

- **`providers.s2.api_key`** — **optional.** A free
  [Semantic Scholar API key](https://www.semanticscholar.org/product/api) is
  recommended (the keyless pool is tight), but keyless works.
- **`providers.openalex.api_key`** — **optional.** OpenAlex (the citation
  source) runs keyless on its `mailto` polite pool ($0.10/day of metered search
  — plenty for browsing); a free key at
  [openalex.org/settings/api](https://openalex.org/settings/api) lifts it to
  $1/day. Set `providers.openalex.mailto` to your email either way.
- **`llm.providers`** — **one block per LLM vendor; fill in at least one to
  power the agents.** Four are wired, and two of them cost nothing:
  - **`ollama.base_url`** — **free and local.** Point it at a running
    [Ollama](https://ollama.com) server (normally `http://localhost:11434/v1`,
    keep the `/v1`). No key, no signup, no quota, and the conversation never
    leaves your machine. The one trade: a local model can't search the web, so
    that scout goes quiet rather than inventing sources.
  - **`google.api_key`** — **free tier.** A key from
    [Google AI Studio](https://aistudio.google.com/apikey), quota-limited.
    The free quota covers the **flash** models; the pro ones answer
    `429 RESOURCE_EXHAUSTED`, so pick a `gemini-*-flash*` for each agent.
    A key on a *paid* project with its credits spent fails the same way even
    on flash — if everything 429s, check billing rather than the model name.
  - **`anthropic.api_key`** — paid. A
    [Claude API key](https://console.anthropic.com/settings/keys).
  - **`openai.api_key`** / **`openai.base_url`** — paid at OpenAI, but the
    `base_url` points the same vendor block at **any OpenAI-compatible
    server** (Groq, OpenRouter, Together, LM Studio), several with free tiers.

  Which vendor each agent uses is set per agent in `llm.agents`
  (`"model": "ollama:qwen3:8b"`), so mixing them is normal — and each vendor
  in Settings ▸ Agents ▸ Model Providers has a **"Use for all agents"** button
  that puts the lecturer and researcher on its advanced model and the
  summarizer and scouts on its light one, in one click.

  Settings ▸ Agents ▸ Agent Settings has a tab for each agent, with its
  description, model and tuning controls together. Search reaches across all
  tabs. The lecturer's lecture length uses a minimum/maximum beat slider;
  the Tutor's lesson length is a word-count number field, while its images
  per lesson keep a minimum/maximum slider. The pane's title and tour/close
  controls stay above the scrolling fields.

### 2. Build the frontend & run

**Single-server** (serves the built frontend + API together):

```bash
cd frontend && npm install && npm run build && cd ..
uv run astronaut serve                      # http://127.0.0.1:5000
uv run astronaut serve --port 5050          # ...or another port (--host to expose it)
uv run astronaut --version                  # the installed version
```

**Development** (two terminals, hot-reloading frontend):

```bash
uv run astronaut serve                      # Terminal 1 — API
cd frontend && npm run dev                    # Terminal 2 — http://localhost:5173
```

The Vite dev server proxies `/api/*` to Flask.

---

## The codebase

The rewrite's first principle: **every package documents itself**. Start at
any folder's `README.md` — e.g. `src/curious_astronaut/agents/` (the two tiers —
orchestrators that own an outcome, workers that own one source each — plus
the event protocol and the streaming bridge), `services/sources/` (hybrid retrieval:
FTS5 + vectors + RRF), `frontend/src/README.md` (the render-tree map), or
`frontend/src/store/` (what earns a Redux slice and what stays local).

Quality gates: `uv run nox` runs the whole repo's — pre-commit hooks (file
hygiene; ruff incl. Google-style docstring rules; a repo-local
no-single-letter-identifiers AST check, notebooks included; pydoclint for
Args/Returns completeness; the frontend's prettier + oxlint incl. JSDoc
completeness and `id-length`, the frontend half of that same naming rule),
strict mypy, pytest (`test/`, offline), and Vitest
(`frontend/test/`, offline too) — plus `cd frontend && npm run build`
(strict tsc + Vite) for the type/build check.

All of that also runs in CI (`.github/workflows/ci.yml`) on every push to
`main`, across `ubuntu-latest` and `windows-latest`. CI installs the pinned
toolchain from `.tool-versions` with mise, so it runs the *same* python / uv /
node / trivy the developer machines do — and because Trivy is genuinely on
PATH there, the security scan actually runs rather than skipping. It reuses
`bin/setup.sh` rather than restating it, with `CA_SKIP_TORCH=1`, which
drops the `sources` extra: nothing in the gate needs torch, and skipping it
avoids dragging the 37 Linux CUDA packages into every run (1.0 GB → 304 MB).
The `pdf` and `corpus` extras *are* installed there — those tests build real
PDFs and query real Parquet. A separate `docker` job builds the repo's
`Dockerfile`, starts the image and waits for `/api/health`, because nothing
else ever builds it ([docs/docker.md](docker.md)). A second workflow (`release.yml`) fires on
`v*` tags: it fails if the tag and `pyproject.toml`'s version disagree, then
builds the frontend, builds the sdist and wheel, verifies the artifacts carry
the bundled SPA and no local state, and publishes to TestPyPI and then PyPI via
trusted publishing (no stored token). The release runbook — including how to
rehearse without publishing — is [docs/releasing.md](releasing.md).

For the project's direction and past, two living docs sit beside the code:
**[OnePager.md](../OnePager.md)** (the vision, the full feature stack, and the
open backlog) and **[docs/history/](history/README.md)** (the complete shipped
record, version by version).
