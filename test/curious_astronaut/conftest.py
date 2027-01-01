"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Shared fixtures for the Curious Astronaut test suite.

The suite is **fully offline** — no live arXiv / Semantic Scholar / Anthropic
calls, and no touching the real ``data/`` directory. The autouse ``_isolate``
fixture enforces that baseline for every test, and PydanticAI's
``ALLOW_MODEL_REQUESTS`` kill switch (flipped off below, process-wide) makes
any un-overridden agent run raise before it can touch the network — agent
tests swap in ``TestModel`` / ``FunctionModel`` via ``agent.override(...)``.
``stub_embeddings`` swaps the sentence-transformers model for a cheap
deterministic hash embedder so the sources pipeline can be tested without
loading torch. ``jupyter_server`` starts a real Jupyter server on a local port
(once per run): Skylab's files and kernels live on one since v10.25.0, and
``skylab`` gives a test its own folder there as Skylab's.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import hashlib
import math
import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest
from pydantic_ai import models as ai_models

from curious_astronaut.agents.orchestrators.researcher import config as researcher_config
from curious_astronaut.config import EXAMPLE_CONFIG_PATH, Config, LookoutConfig, config
from curious_astronaut.services.graph import surveys
from curious_astronaut.services.sources import embeddings

# Hard guard: no live LLM calls, ever. Any agent run that reaches a real model
# raises RuntimeError instead of making a request.
ai_models.ALLOW_MODEL_REQUESTS = False


#: The template's agent crew: what CI runs every test on, since CI's config
#: is a copy of the template.
_TEMPLATE_AGENTS = Config.model_validate_json(
    EXAMPLE_CONFIG_PATH.read_text(encoding="utf-8")
).llm.agents


@pytest.fixture(autouse=True)
def _isolate(monkeypatch, tmp_path):
    """Point all storage at a per-test temp dir; disable the S2 throttle.

    The three DB paths derive from ``data_dir``, so one override relocates
    them all. Zeroing the ``min_interval`` throttles keeps tests from sleeping.

    The offline S2 citations corpus is forced **off** (``s2_corpus`` nulled). A
    real corpus in config.json would otherwise make citation tests query the
    machine's live one — in the two-root era this isolation once leaked when
    only one root was nulled and the corpus tests wrote their synthetic
    release into the real (mid-ingest) Parquet root. A corpus test opts back
    in by pointing the root at its own temp dir (see that package's conftest).

    Semantic search is forced **off** (``semantic_enabled``) for the same
    reason, and it is not theoretical: any test that reaches
    ``sources.retrieval.search`` — the researcher's ``search_sources`` tool,
    for one — would otherwise call the *real* embedder, download a
    sentence-transformers model, and run it. That silently made the suite
    non-offline on any machine with torch installed, and on Windows CI's CUDA
    build with no GPU it crashed the interpreter outright (access violation in
    ``torch/cuda/graphs.py``). Nothing here needs a real model: a test that
    wants embeddings takes ``stub_embeddings``, which patches
    ``available``/``embed_texts``/``embed_query`` directly and so is unaffected
    by this switch.
    """
    monkeypatch.setattr(config.storage, "data_dir", tmp_path)
    monkeypatch.setattr(config.storage, "s2_corpus", None)
    # Nor a Jupyter server set on the developer's machine: Skylab's files and
    # kernels live there, so a test wanting Skylab takes the ``skylab``
    # fixture, which points it at the test server.
    monkeypatch.setattr(config.skylab.kernel_server, "url", "")
    monkeypatch.setattr(config.skylab.kernel_server, "token", "")
    # Nor the developer's own schedule and chime: every test starts from
    # Lookout's defaults.
    monkeypatch.setattr(config, "lookout", LookoutConfig())
    monkeypatch.setattr(config.sources, "semantic_enabled", False)
    # The web scout is forced **off**, for the third time and the same reason:
    # a capability configured on the developer's machine must not silently
    # become part of every test. Here it also changes what the researcher's
    # coverage guard demands — with the web on, every scripted `answered` turn
    # gets bounced for not searching it, which is correct behavior and pure
    # noise in a test about something else. A web test opts back in (see the
    # researcher package's tests) and stubs the scout.
    monkeypatch.setitem(researcher_config.BUDGETS, "web_searches", 0)
    # The vision figure scout is forced **off** (layout rules) for the same
    # reason: with a key on the developer's machine, every test reaching a
    # library figure would try the model. A vision test opts back in and
    # scripts the finder (see services/sources/test_figures.py).
    monkeypatch.setattr(config.sources.figures, "finder", "layout")
    monkeypatch.setattr(config.providers.s2, "min_interval", 0.0)
    monkeypatch.setattr(config.providers.openalex, "min_interval", 0.0)
    # The machine's own key would let a test reach YouTube.
    monkeypatch.setattr(config.providers.youtube, "api_key", "")
    # The survey pass's S2 lookup answers "nothing known", for the same reason
    # again: every graph build and expansion now makes one S2 batch call for
    # the papers whose survey flag their provider left unknown, and the stubs
    # tests write for a provider's traversal never cover it. Unstubbed, a
    # build test would quietly reach the live API. A survey test opts back in
    # by patching it again (see test_surveys.py).
    monkeypatch.setattr(surveys, "lookup_review_flags", lambda node_ids: {})
    # The AI vendors are pinned to one shape on every machine: Anthropic
    # "configured" with a key that reaches nothing, the rest blank. Until
    # v9.45.0 the template's "sk-ant-..." placeholder did this by accident —
    # CI copies the template — so agents built their models and the scripted
    # `fake_claude` ran them. The template is keyless now, and a developer's
    # own keys mustn't decide which paths a test takes either. A keyless test
    # blanks this key itself (see test_app.py's `_blank_every_vendor`).
    vendors = config.llm.providers
    monkeypatch.setattr(vendors.anthropic, "api_key", "sk-ant-test")
    monkeypatch.setattr(vendors.openai, "api_key", "")
    monkeypatch.setattr(vendors.openai, "base_url", "")
    monkeypatch.setattr(vendors.google, "api_key", "")
    monkeypatch.setattr(vendors.ollama, "base_url", "")
    # ...and the crew on the template's models, so an agent the developer
    # moved to another vendor doesn't land on one just blanked above.
    monkeypatch.setattr(config.llm, "agents", [entry.model_copy() for entry in _TEMPLATE_AGENTS])


# --- deterministic offline embeddings -----------------------------------------

STUB_DIM = 384
"""The stub embedder's vector size — MiniLM's, read from the model in real use."""


def _hash_vector(text: str, dim: int) -> list[float]:
    """A cheap deterministic unit vector derived from the text's words.

    Not semantically meaningful — but identical texts embed identically and
    shared tokens overlap, which is enough to test storage, scoping, and ranking
    plumbing without loading a model.
    """
    vector = [0.0] * dim
    for word in text.lower().split():
        hashed = int.from_bytes(hashlib.md5(word.encode()).digest()[:4], "big")
        vector[hashed % dim] += 1.0
    norm = math.sqrt(sum(value * value for value in vector)) or 1.0
    return [value / norm for value in vector]


@pytest.fixture()
def stub_embeddings(monkeypatch):
    """Replace the sentence-transformers embedder with the hash embedder."""
    dim = STUB_DIM
    prefix = config.sources.embedding.query_prefix
    monkeypatch.setattr(embeddings, "available", lambda: True)
    monkeypatch.setattr(
        embeddings, "embed_texts",
        lambda texts, **kw: [_hash_vector(text, dim) for text in texts] or None,
    )
    monkeypatch.setattr(
        embeddings, "embed_query",
        lambda text: _hash_vector(prefix + text, dim),
    )
    # One token per whitespace word, and MiniLM's real passage budget (256
    # less [CLS]/[SEP]) — enough for chunking's token unit to run offline.
    monkeypatch.setattr(
        embeddings, "count_tokens", lambda texts: [len(text.split()) for text in texts]
    )
    monkeypatch.setattr(embeddings, "max_tokens", lambda: 254)
    monkeypatch.setattr(embeddings, "dimension", lambda: dim)


@pytest.fixture(scope="session")
def jupyter_server(tmp_path_factory):
    """A real Jupyter server on a free local port, its root a folder of its own.

    It's the one the kernel image runs (``jupyter-server``, a dev
    dependency), with a token, and Jupyter's config, data and runtime
    folders all temporary, so the developer's own Jupyter setup is never
    read. Its kernels are ipykernel from the app's own Python.

    Args:
        tmp_path_factory: pytest's session-wide temporary folders.

    It runs as Skylab needs a server to (v10.25.0): hidden files allowed,
    for the folder markers. Its trash is off, so a Delete in a test never
    reaches the developer's own Trash, and a folder with files in it can
    still be thrown away.

    Yields:
        ``(url, token, root)``: the server, and its root folder on disk.
    """
    pytest.importorskip("jupyter_server")
    pytest.importorskip("ipykernel")
    root = tmp_path_factory.mktemp("jupyter-root")
    home = tmp_path_factory.mktemp("jupyter-home")
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    token = "test-token"
    environment = {
        **os.environ,
        "JUPYTER_CONFIG_DIR": str(home / "config"),
        "JUPYTER_DATA_DIR": str(home / "data"),
        "JUPYTER_RUNTIME_DIR": str(home / "runtime"),
    }
    server = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "jupyter_server",
            "--no-browser",
            f"--port={port}",
            "--ServerApp.port_retries=0",
            "--ServerApp.ip=127.0.0.1",
            f"--ServerApp.root_dir={root}",
            f"--IdentityProvider.token={token}",
            "--ContentsManager.allow_hidden=True",
            "--FileContentsManager.delete_to_trash=False",
            "--FileContentsManager.always_delete_dir=True",
        ],
        env=environment,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    url = f"http://127.0.0.1:{port}"
    deadline = time.monotonic() + 60
    while True:
        try:
            urllib.request.urlopen(f"{url}/api/status?token={token}", timeout=2)
            break
        except OSError:
            if server.poll() is not None or time.monotonic() > deadline:
                server.kill()
                pytest.fail("the test Jupyter server didn't start")
            time.sleep(0.2)
    yield url, token, Path(root)
    server.terminate()
    try:
        server.wait(timeout=10)
    except subprocess.TimeoutExpired:
        server.kill()


@pytest.fixture
def skylab(jupyter_server, monkeypatch, request):
    """Skylab's folder for one test: a fresh folder of its own on the test
    Jupyter server, with Settings naming that server.

    Every Skylab call goes there over HTTP, as in the app; the test may look
    at (or plant) files on disk through the returned path, as the reader
    might in JupyterLab.

    Args:
        jupyter_server: The running server.
        monkeypatch: pytest's monkeypatch.
        request: The test, which names its folder.

    Returns:
        The folder on disk.
    """
    from curious_astronaut.services.skylab import workspace
    from curious_astronaut.services.skylab.server import JupyterServer
    from curious_astronaut.services.skylab.stores import JupyterStore

    url, token, root = jupyter_server
    name = f"test-{os.getpid()}-{hashlib.sha1(request.node.nodeid.encode()).hexdigest()[:12]}"
    folder = root / name
    folder.mkdir()
    monkeypatch.setattr(config.skylab.kernel_server, "url", url)
    monkeypatch.setattr(config.skylab.kernel_server, "token", token)
    server = JupyterServer.parse(url, token)
    monkeypatch.setattr(workspace, "store", lambda: JupyterStore(server, name))
    return folder


@pytest.fixture(autouse=True)
def _shipped_prices(monkeypatch):
    """Model prices stay the shipped table: never fetched in a test."""
    import time

    from curious_astronaut.agents import prices

    monkeypatch.setattr(prices, "_asked", time.monotonic())
