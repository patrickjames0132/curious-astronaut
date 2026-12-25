"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Skylab's kernel routes over the real app: the notebooks' Python status and
build, a new notebook, a kernel that refuses until that Python is built, and
(with a real kernel in the app's own Python) a cell run and streamed back as
SSE, then the kernel shut down. Plus the 503 an install without the lab extra
gets.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

from curious_astronaut.config import config
from curious_astronaut.optional import MissingExtra
from curious_astronaut.routes import skylab_kernels
from curious_astronaut.services.skylab import environment, kernels, workspace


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


def test_python_status_starts_missing(client):
    status = client.get("/api/skylab/python").json
    assert status["state"] == "missing"
    assert status["lab"] is True
    assert "ipykernel" in status["packages"]


def test_a_build_without_the_lab_extra_is_a_503_naming_it(client, monkeypatch):
    def missing():
        raise MissingExtra("This install doesn't include running code.")

    monkeypatch.setattr(environment, "build", missing)
    response = client.post("/api/skylab/python")
    assert response.status_code == 503
    assert response.json["extra"] == "lab"


def test_a_new_notebook(client):
    made = client.post("/api/skylab/notebooks", json={"name": "Atari"}).json
    assert made["path"] == "Atari.ipynb"
    assert json.loads(made["content"])["cells"] == []
    assert isinstance(made["version"], str)


def test_a_kernel_waits_for_the_notebooks_python(client):
    client.post("/api/skylab/notebooks", json={})
    response = client.post("/api/skylab/kernels", json={"path": "Untitled.ipynb"})
    assert response.status_code == 409
    assert response.json["notReady"] is True


def test_run_a_cell_and_stream_it_back(client, monkeypatch):
    pytest.importorskip("ipykernel")
    pool = kernels.KernelPool(python=Path(sys.executable))
    monkeypatch.setattr(kernels, "pool", pool)
    try:
        client.post("/api/skylab/notebooks", json={})
        kernel = client.post("/api/skylab/kernels", json={"path": "Untitled.ipynb"}).json["kernel"]
        cell = client.post(f"/api/skylab/kernels/{kernel}/execute", json={"code": "print('hi')"}).json["cell"]
        streamed = client.get(f"/api/skylab/kernels/{kernel}/cells/{cell}")
        assert streamed.mimetype == "text/event-stream"
        assert events(streamed.get_data(as_text=True)) == [
            ("count", {"execution_count": 1}),
            ("output", {"output": {"output_type": "stream", "name": "stdout", "text": "hi\n"}}),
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


def test_where_gives_real_paths_and_no_python_until_it_is_built(client, tmp_path):
    client.post("/api/skylab/notebooks", json={})
    where = client.get("/api/skylab/where", query_string={"path": "Untitled.ipynb"}).json
    assert where["file"].endswith("Untitled.ipynb")
    assert Path(where["file"]).is_absolute()
    assert where["python"] is None
    assert client.get("/api/skylab/where", query_string={"path": "gone.ipynb"}).status_code == 404


def test_reveal_opens_the_file_manager_on_the_file(client, monkeypatch):
    from curious_astronaut.services.skylab import workspace

    opened = []
    monkeypatch.setattr(workspace.subprocess, "Popen", lambda command, **kwargs: opened.append(command))
    # macOS's command, whatever runs the test: Linux opens the folder instead
    # (its file managers can't select one file), so CI's Ubuntu failed this.
    # (sys.platform alone: changing os.name would make Python build the wrong
    # kind of path on Windows.)
    monkeypatch.setattr(workspace.sys, "platform", "darwin")
    client.post("/api/skylab/notebooks", json={})
    assert client.post("/api/skylab/reveal", json={"path": "Untitled.ipynb"}).json == {"ok": True}
    assert len(opened) == 1
    assert any("Untitled.ipynb" in str(part) for part in opened[0])
    assert client.post("/api/skylab/reveal", json={"path": "gone.ipynb"}).status_code == 404
    assert client.post("/api/skylab/reveal", json={"path": "../x"}).status_code == 400


def test_completion_routes_need_a_running_kernel_and_a_cursor_inside_the_code(client):
    assert client.post("/api/skylab/kernels/nope/complete", json={"code": "ab", "cursor": 2}).status_code == 404
    assert client.post("/api/skylab/kernels/nope/complete", json={"code": "ab", "cursor": 9}).status_code == 400
    assert client.post("/api/skylab/kernels/nope/inspect", json={"code": "ab"}).status_code == 400


def test_apps_route_and_opening_by_id_only(client, monkeypatch):
    from curious_astronaut.services.skylab import apps

    monkeypatch.setattr(apps, "available", lambda: [{"id": "pycharm", "name": "PyCharm"}])
    listed = client.get("/api/skylab/apps").json
    assert listed["apps"] == [{"id": "pycharm", "name": "PyCharm"}]
    assert listed["fileManager"] in {"Finder", "Explorer", "file manager"}

    opened = []
    monkeypatch.setattr(apps, "open_in", lambda app_id, file: opened.append((app_id, file)))
    client.post("/api/skylab/notebooks", json={})
    assert client.post("/api/skylab/open", json={"path": "Untitled.ipynb", "app": "pycharm"}).json == {"ok": True}
    assert opened[0][0] == "pycharm" and opened[0][1].name == "Untitled.ipynb"
    assert client.post("/api/skylab/open", json={"path": "Untitled.ipynb"}).status_code == 400
    assert client.post("/api/skylab/open", json={"path": "gone.ipynb", "app": "pycharm"}).status_code == 404


def test_found_apps_route_lists_them_hidden_or_not(client, monkeypatch):
    """GET /api/skylab/apps/found (v9.21.0): Settings' defaults, to remove and restore."""
    from curious_astronaut.services.skylab import apps

    found = [{"id": "vscode", "name": "VS Code", "where": "/Applications/Visual Studio Code.app", "hidden": True}]
    monkeypatch.setattr(apps, "found_apps", lambda: found)
    assert client.get("/api/skylab/apps/found").json == {"found": found}


# --- a Jupyter server (v10.18.0) ---


def test_with_a_server_set_the_python_is_ready_and_named(client, monkeypatch):
    assert client.get("/api/skylab/python").json["server"] is None
    monkeypatch.setattr(config.skylab.kernel_server, "url", "http://127.0.0.1:8888/lab?token=abc")
    built = []
    monkeypatch.setattr(environment, "build", lambda: built.append(True))
    status = client.get("/api/skylab/python").json
    assert (status["state"], status["server"]) == ("ready", "127.0.0.1:8888")
    assert client.post("/api/skylab/python", json={}).json["state"] == "ready"
    assert built == []  # nothing to build here


def test_checking_a_server_before_saving_it(client, jupyter_server):
    url, token, _root = jupyter_server
    found = client.post("/api/skylab/kernel-server/check", json={"url": url, "token": token})
    assert found.status_code == 200
    assert found.json == {"kernel": "python3", "host": url.split("://")[1], "warning": None}
    # A pasted address carries its own token.
    assert client.post("/api/skylab/kernel-server/check", json={"url": f"{url}/lab?token={token}"}).status_code == 200

    refused = client.post("/api/skylab/kernel-server/check", json={"url": url, "token": "wrong"})
    assert refused.status_code == 502
    assert "refused the token" in refused.json["error"]
    assert client.post("/api/skylab/kernel-server/check", json={"url": "not a url"}).status_code == 400


def test_a_kernel_on_an_unreachable_server_is_a_502(client, monkeypatch):
    notebook = workspace.create_notebook("")
    monkeypatch.setattr(config.skylab.kernel_server, "url", "http://127.0.0.1:9")
    started = client.post("/api/skylab/kernels", json={"path": notebook.path})
    assert started.status_code == 502
    assert "Couldn't reach" in started.json["error"]
