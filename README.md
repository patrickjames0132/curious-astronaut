# Curious Astronaut

**Explore how research papers connect, and have an AI assistant teach you how a
field got here.**

[![PyPI](https://img.shields.io/pypi/v/curious-astronaut)](https://pypi.org/project/curious-astronaut/)
[![CI](https://github.com/patrickjames0132/curious-astronaut/actions/workflows/ci.yml/badge.svg)](https://github.com/patrickjames0132/curious-astronaut/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25640055.svg)](https://doi.org/10.5281/zenodo.25640055)

Drop in a paper and Curious Astronaut draws an interactive graph of the
literature around it: what it cites, what cites it, and its nearest neighbors.
Then dig in:

- **Citation Graph**: filter by year and citation count, expand any paper, and
  re-center on whatever catches your eye.
- **Knowledge Graph**: a short course on the concepts a paper rests on, with a
  lesson for each one. A paper or book with a table of contents can be laid
  out by its own chapters and sections instead, each section summarized
  from its own pages with its own figures, or taught in full if you ask.
- **Reader**: the paper itself, with hoverable citations and an assistant that
  explains any passage, equation or figure you highlight. A paywalled paper
  reads from your own copy of its PDF, once you upload it.
- **Criticisms**: the weaknesses later papers found, quoted from the papers that
  raised them.
- **Skylab**: your notes and Python notebooks, on a Jupyter server of your
  own (the repo's kernel image in Docker, or any `jupyter server` started
  with `--ContentsManager.allow_hidden=True`), one folder per exploration
  and paper. Nova works beside them:
  it reads the paper, explains it in code, fixes a failing cell, and proposes
  its changes inline for you to accept or reject.
- **Nova**: a chat assistant that answers from the papers, your own uploaded
  PDFs and the web, and cites its sources. Highlight part of an answer to have
  it explained or simplified, or to ask about it.
- **Lookout**: Nova keeps watch over the explorations you've opened lately.
  It looks for new papers around yours on its own, weekly by default, or
  when you press Check now, keeping the few that matter, each with a line on
  why. Each check also writes a briefing, so the inbox reads like mail: a
  section per week with the week at a glance, and a message per exploration
  with what came out, the picks and why, the themes and the news. New
  picks pop the rail's count and pile notices in the corner until you
  dismiss them, with a soft chime if you turn it on.
  Pin the explorations or papers you care about most and it watches only
  those. Come back after a few days away and it welcomes you with
  where you left off and what's new, and one place to start.
- **Skills**: tell Nova how to work with you, in Markdown files of your own
  (shorter answers, a way into the literature, a house coding style). Switch
  each on or off; Nova still searches and cites whatever they say.

It runs on your own machine and pulls papers live from
[Semantic Scholar](https://www.semanticscholar.org) and
[OpenAlex](https://openalex.org), so there's no corpus to download.

## Install

Requires Python 3.11+.

```bash
pip install curious-astronaut
```

(or `uv tool install curious-astronaut` / `pipx install curious-astronaut`)

A few heavier features are optional extras:

| Extra | Adds | Size |
| --- | --- | --- |
| *(none)* | the graphs, the Reader, and Nova | ~93 MB |
| `pdf` | figures and tables mined from PDFs, and the Reader's PDF view | +54 MB |
| `corpus` | an offline Semantic Scholar citations corpus | +44 MB |
| `sources` | search over your own uploaded books and PDFs | +778 MB |
| `lab` | Skylab, a client of your Jupyter server: its files and kernels over HTTP, with squiggles (ruff) and completion | +24 MB |

```bash
pip install 'curious-astronaut[pdf,sources]'
```

**Or with Docker**, with nothing else installed: build the image from a
clone and run it. Details, including deploying to AWS, are in
[docs/docker.md](docs/docker.md).

```bash
docker build -t curious-astronaut .
docker run -d -p 127.0.0.1:5000:5000 -v curious-astronaut-home:/home/astronaut curious-astronaut
```

## Run

```bash
astronaut serve
```

Then open <http://127.0.0.1:5000>. Use `--port` to pick another port.

On first launch a short setup asks for your keys. Every one is optional, and
you can skip it and add them later in **Settings**.

Without any keys, search, the Citation Graph, the Reader and Skylab all work.
To use **Nova** (and the Knowledge Graph and Criticisms Nova writes), add a
model provider during setup or under **Settings ▸ Agents ▸ Model Providers**.
Any of these will do:

- **[Ollama](https://ollama.com)**: free, runs locally, nothing leaves your
  machine
- **[Google AI Studio](https://aistudio.google.com/apikey)**: free-tier key
- **Anthropic** or **OpenAI** (or any OpenAI-compatible server such as Groq,
  OpenRouter or LM Studio)

A free [Semantic Scholar API key](https://www.semanticscholar.org/product/api)
is optional but recommended, since the keyless rate limits are tight. So is a
free [OpenAlex key](https://openalex.org/settings/api-key), which raises
OpenAlex's daily usage cap.

A free [YouTube Data API key](https://console.cloud.google.com/apis/library/youtube.googleapis.com)
adds videos to the Knowledge Graph's lessons (Settings → Graphs → Knowledge
Graph).

New to the app? Click **?** at the bottom of the sidebar for a guided tour.

## Learn more

- [User guide](docs/user-guide.md): every feature, view by view
- [Configuration](docs/configuration.md): every setting and its default
- [Development](docs/development.md): running from source, architecture, tests and CI

## License

[MIT](LICENSE). Curious Astronaut is free software, built to put research and
self-teaching within reach of anyone who wants to learn.

If it helps your research or teaching, please cite it: GitHub's **Cite this
repository** button gives the reference, from [CITATION.cff](CITATION.cff).

## Name

"Curious Astronaut" is the project's name and a trademark of Charles Patrick
James. The MIT License covers the code, not the name. You're welcome to fork,
change and redistribute the software, but please give your version its own
name and don't present it as the official project. Saying it's "based on
Curious Astronaut" is fine, and appreciated.
