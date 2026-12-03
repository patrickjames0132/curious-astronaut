"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The notebooks' own Python: built by uv in the data folder in the background,
from the app's interpreter, with pip seeded, and only ``ready`` once every
package installed. uv itself is stubbed, so nothing here downloads anything.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import subprocess
import sys
import time

import pytest

from curious_astronaut.services.skylab import environment


@pytest.fixture(autouse=True)
def _fresh(monkeypatch):
    """Start each test with no build running and no failure remembered.

    Args:
        monkeypatch: pytest's monkeypatch.
    """
    monkeypatch.setattr(environment, "_building", False)
    monkeypatch.setattr(environment, "_failure", "")
    monkeypatch.setattr(environment, "_uv", lambda: "/fake/uv")


def settle():
    """Wait for a background build to finish.

    Returns:
        The final status.
    """
    deadline = time.monotonic() + 10
    while environment.status()["state"] == "building" and time.monotonic() < deadline:
        time.sleep(0.02)
    return environment.status()


def test_it_starts_missing_in_the_data_folder(tmp_path):
    assert environment.status() == {"state": "missing", "detail": "", "packages": list(environment.PACKAGES)}
    assert environment.folder() == tmp_path / "skylab-python"


def test_a_build_seeds_pip_uses_the_apps_python_and_ends_ready(monkeypatch):
    calls = []

    def fake_run(step, **kwargs):
        calls.append(step)
        if step[1] == "venv":
            environment.python().parent.mkdir(parents=True)
            environment.python().write_text("")
        return subprocess.CompletedProcess(step, 0, "", "")

    monkeypatch.setattr(environment.subprocess, "run", fake_run)
    assert environment.build()["state"] == "building"
    assert settle()["state"] == "ready"
    venv, install = calls
    assert venv[:5] == ["/fake/uv", "venv", "--seed", "--python", sys.executable]
    assert install[-len(environment.PACKAGES) :] == list(environment.PACKAGES)
    assert "ipykernel" in environment.PACKAGES
    # Ready means ready: asking again builds nothing.
    environment.build()
    assert len(calls) == 2


def test_a_failed_install_says_why_and_is_not_ready(monkeypatch):
    def fake_run(step, **kwargs):
        if step[1] == "venv":
            environment.python().parent.mkdir(parents=True)
            environment.python().write_text("")
            return subprocess.CompletedProcess(step, 0, "", "")
        return subprocess.CompletedProcess(step, 1, "", "error: no network\n")

    monkeypatch.setattr(environment.subprocess, "run", fake_run)
    environment.build()
    status = settle()
    assert status["state"] == "failed"
    assert "no network" in status["detail"]
    assert not (environment.folder() / environment.READY_MARKER).exists()


def test_a_half_built_environment_is_not_ready(tmp_path):
    environment.python().parent.mkdir(parents=True)
    environment.python().write_text("")
    assert environment.status()["state"] == "missing"
