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

from curious_astronaut.optional import MissingExtra
from curious_astronaut.routes import skylab_kernels
from curious_astronaut.services.skylab import environment, kernels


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
