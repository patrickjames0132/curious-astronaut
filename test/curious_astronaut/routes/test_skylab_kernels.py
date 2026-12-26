"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Skylab's kernel routes over the real app and, since v10.25.0, the test Jupyter
server (the ``skylab`` fixture: Settings name it, and the test has a folder of
its own there): the server's status, a new notebook, a cell run and streamed
back as SSE then the kernel shut down, Check before saving a server, and the
refusals: no server set (409 ``noServer``), an unreachable one (502), an
unknown kernel (404) and an install without the lab extra (503).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json

from curious_astronaut.config import config
from curious_astronaut.optional import MissingExtra
from curious_astronaut.routes import skylab_kernels
from curious_astronaut.services.skylab import kernels, lint, workspace


def events(body: str):
    """Parse an SSE body into (event, data) pairs, pings left out.

    Args:
        body: The response text.

    Returns:
        The events in order.
    """
    pairs = []
    for frame in body.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in frame.splitlines())
        if lines["event"] != "ping":
            pairs.append((lines["event"], json.loads(lines["data"])))
    return pairs


def test_the_server_status_names_the_server_or_none(client, monkeypatch):
    assert client.get("/api/skylab/server").json == {"server": None, "lab": True}
    monkeypatch.setattr(config.skylab.kernel_server, "url", "http://127.0.0.1:8888/lab?token=abc")
    assert client.get("/api/skylab/server").json == {"server": "127.0.0.1:8888", "lab": True}
    monkeypatch.setattr(config.skylab.kernel_server, "url", "not a url")
    assert client.get("/api/skylab/server").json["server"] is None


def test_without_a_server_a_kernel_says_where_to_set_one(client):
    response = client.post("/api/skylab/kernels", json={"path": "Untitled.ipynb"})
    assert response.status_code == 409
    assert response.json["noServer"] is True
    assert client.post("/api/skylab/notebooks", json={}).json["noServer"] is True


def test_a_new_notebook(client, skylab):
    made = client.post("/api/skylab/notebooks", json={"name": "Atari"}).json
    assert made["path"] == "Atari.ipynb"
    assert json.loads(made["content"])["cells"] == []
    assert json.loads((skylab / "Atari.ipynb").read_text())["cells"] == []
    assert isinstance(made["version"], str)


def test_run_a_cell_in_the_notebooks_folder_and_stream_it_back(client, monkeypatch, skylab):
    pool = kernels.KernelPool()
    monkeypatch.setattr(kernels, "pool", pool)
    try:
        client.post("/api/skylab/folders", json={"name": "Deep RL"})
        client.post("/api/skylab/notebooks", json={"folder": "Deep RL"})
        kernel = client.post("/api/skylab/kernels", json={"path": "Deep RL/Untitled.ipynb"}).json["kernel"]
        code = "import os\nprint(os.path.basename(os.getcwd()))"
        cell = client.post(f"/api/skylab/kernels/{kernel}/execute", json={"code": code}).json["cell"]
        streamed = client.get(f"/api/skylab/kernels/{kernel}/cells/{cell}")
        assert streamed.mimetype == "text/event-stream"
        assert events(streamed.get_data(as_text=True)) == [
            ("count", {"execution_count": 1}),
            ("output", {"output": {"output_type": "stream", "name": "stdout", "text": "Deep RL\n"}}),
            ("done", {}),
        ]
        assert client.post(f"/api/skylab/kernels/{kernel}/shutdown").json == {"ok": True}
        assert pool.running() == 0
    finally:
        pool.shutdown_all()


def test_an_unknown_kernel_is_a_404(client):
    assert client.post("/api/skylab/kernels/nope/execute", json={"code": "1"}).status_code == 404
    assert client.get("/api/skylab/kernels/nope/cells/nope").status_code == 404
    assert client.post("/api/skylab/kernels/nope/interrupt").status_code == 404
    assert client.post("/api/skylab/kernels/nope/shutdown").json == {"ok": True}


def test_the_routes_module_is_registered():
    assert skylab_kernels.bp.name == "skylab_kernels"


def test_lint_route_places_problems_by_cell(client):
    content = json.dumps(
        {
            "cells": [
                {"cell_type": "markdown", "id": "m", "metadata": {}, "source": "# hi"},
                {"cell_type": "code", "id": "c", "metadata": {}, "source": "print(y)", "outputs": [], "execution_count": None},
            ],
            "metadata": {},
            "nbformat": 4,
            "nbformat_minor": 5,
        }
    )
    found = client.post("/api/skylab/lint", json={"content": content}).json["diagnostics"]
    assert [(item["cell"], item["code"]) for item in found] == [(1, "F821")]
    assert client.post("/api/skylab/lint", json={}).status_code == 400


def test_lint_without_the_lab_extra_is_a_503_naming_it(client, monkeypatch):
    def missing(content):
        raise MissingExtra("This install doesn't include running code.")

    monkeypatch.setattr(lint, "lint_notebook", missing)
    response = client.post("/api/skylab/lint", json={"content": "{}"})
    assert response.status_code == 503
    assert response.json["extra"] == "lab"


def test_completion_routes_need_a_running_kernel_and_a_cursor_inside_the_code(client):
    assert client.post("/api/skylab/kernels/nope/complete", json={"code": "ab", "cursor": 2}).status_code == 404
    assert client.post("/api/skylab/kernels/nope/complete", json={"code": "ab", "cursor": 9}).status_code == 400
    assert client.post("/api/skylab/kernels/nope/inspect", json={"code": "ab"}).status_code == 400


def test_checking_a_server_before_saving_it(client, jupyter_server):
    url, token, _root = jupyter_server
    found = client.post("/api/skylab/kernel-server/check", json={"url": url, "token": token})
    assert found.status_code == 200
    assert found.json == {"kernel": "python3", "host": url.split("://")[1], "hidden": True, "warning": None}
    # A pasted address carries its own token.
    assert client.post("/api/skylab/kernel-server/check", json={"url": f"{url}/lab?token={token}"}).status_code == 200

    refused = client.post("/api/skylab/kernel-server/check", json={"url": url, "token": "wrong"})
    assert refused.status_code == 502
    assert "refused the token" in refused.json["error"]
    assert client.post("/api/skylab/kernel-server/check", json={"url": "not a url"}).status_code == 400


def test_a_kernel_on_an_unreachable_server_is_a_502(client, monkeypatch, skylab):
    notebook = workspace.create_notebook("")
    monkeypatch.setattr(config.skylab.kernel_server, "url", "http://127.0.0.1:9")
    started = client.post("/api/skylab/kernels", json={"path": notebook.path})
    assert started.status_code == 502
    assert "Couldn't reach" in started.json["error"]
