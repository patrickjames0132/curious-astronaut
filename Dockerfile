# syntax=docker/dockerfile:1
#
# The Curious Astronaut app as a container image: local runs with
# `docker run`, and the image ECR/ECS deploys. See docs/docker.md.
#
# Three stages, so the shipped image carries neither Node nor uv nor the
# source tree (a fourth, `kernel`, is a separate image: see below):
#   1. frontend  builds frontend/dist with Node.
#   2. build     installs the package into /app/.venv with uv, NOT editable,
#                so hatch_build.py bundles the frontend into it exactly as it
#                does for the PyPI wheel. The bundle must exist before this
#                step, the same ordering release.yml enforces, or the image
#                quietly serves "Frontend not built yet".
#   3. runtime   the venv on a slim Python, run as an unprivileged user.
#
# Extras: pdf, corpus and lab (Skylab's notebooks). Not `sources`: torch and,
# on Linux, its CUDA packages would grow the image by about a gigabyte. Build
# with `--build-arg EXTRAS="pdf corpus lab sources"` to include it anyway.

ARG PYTHON_VERSION=3.14
ARG NODE_VERSION=24

# --- 1. the frontend ---------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS frontend
WORKDIR /src/frontend
# The lockfile alone first, so a source change doesn't reinstall node_modules.
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# --- 2. the Python package ---------------------------------------------------
FROM python:${PYTHON_VERSION}-slim AS build
# Pinned to .tool-versions' uv.
COPY --from=ghcr.io/astral-sh/uv:0.11.25 /uv /bin/uv
ARG EXTRAS="pdf corpus lab"
# Use the base image's Python (never download one), put the venv where the
# runtime stage expects it, and copy rather than hardlink out of the cache
# mount so the venv is self-contained.
ENV UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/app/.venv \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy
WORKDIR /src
# Dependencies first, from the lockfile alone: the slow layer only rebuilds
# when uv.lock does.
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-install-project \
      $(for extra in $EXTRAS; do printf -- '--extra %s ' "$extra"; done)
COPY . .
COPY --from=frontend /src/frontend/dist frontend/dist
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-editable \
      $(for extra in $EXTRAS; do printf -- '--extra %s ' "$extra"; done) \
 && test -f /app/.venv/lib/python*/site-packages/curious_astronaut/_frontend/index.html

# --- the kernel image (a target of its own, v10.18.0) -------------------------
# The Jupyter server Skylab works on (the Lab's stage 7): its notebooks run
# here, and since v10.25.0 its files live here too, read and written over the
# server's contents API, so nothing is mounted unless the reader wants the
# files on their own machine as well.
# `docker build --target kernel -t curious-astronaut-kernel .`.
# Not part of the app image, and never given its keys: the point is that the
# code Nova runs can't reach config.json. The packages are the kernel and the
# usual science stack. Hidden files are allowed, because Skylab marks the
# folders explorations and papers own with a hidden .skylab.json
# (test_packaging.py keeps the flag). The token comes from JUPYTER_TOKEN; with
# none, the server makes one and prints it in its log.
# Kept before the runtime stage, so a plain `docker build` still builds the app.
FROM python:${PYTHON_VERSION}-slim AS kernel
RUN useradd --create-home --uid 1000 astronaut \
 && pip install --no-cache-dir jupyter-server ipykernel numpy matplotlib pandas
USER astronaut
WORKDIR /home/astronaut/skylab
EXPOSE 8888
CMD ["jupyter", "server", "--no-browser", "--ip=0.0.0.0", "--port=8888", \
     "--ServerApp.root_dir=/home/astronaut/skylab", \
     "--ContentsManager.allow_hidden=True"]

# --- 3. the runtime ----------------------------------------------------------
FROM python:${PYTHON_VERSION}-slim AS runtime
RUN useradd --create-home --uid 1000 astronaut
COPY --from=build /app/.venv /app/.venv
ENV PATH=/app/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1
USER astronaut
WORKDIR /home/astronaut
# Everything the app writes lives under the home folder, so one volume keeps
# it across restarts: config.json and data/ (the installed layout's per-user
# folder, ~/.local/share/curious-astronaut). Skylab's files aren't here: they
# live on its Jupyter server (v10.25.0).
VOLUME ["/home/astronaut"]
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5000/api/health', timeout=4)"]
# 0.0.0.0, not config.json's 127.0.0.1: inside a container, loopback is
# unreachable from the host. Publish the port to the host's loopback
# (-p 127.0.0.1:5000:5000) to keep it off the network.
CMD ["astronaut", "serve", "--host", "0.0.0.0", "--port", "5000"]
