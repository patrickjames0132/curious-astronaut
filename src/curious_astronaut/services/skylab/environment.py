"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Python Skylab's notebooks run in (v9.19.0): a virtual environment of its
own, built by uv in the app's data folder the first time a notebook needs it,
**never the app's own venv**, so a ``%pip install`` in a cell can't break the
app.

It holds :data:`PACKAGES` (the kernel and the usual science stack, about
160 MB). It is made with pip in it (``uv venv --seed``): a bare uv venv has
none, and IPython's ``%pip`` would fail. It is made from the app's own
interpreter (``--python sys.executable``), so uv never downloads a Python.

Building takes about a minute the first time (the download) and seconds after
(uv's cache), so it runs in a background thread and the route reports its
state: ``missing``, ``building``, ``ready`` or ``failed``. A marker file
written only after a successful install is what makes it ``ready``: a build
killed halfway leaves no marker, and the next one starts over.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import os
import shutil
import subprocess
import sys
import threading
from pathlib import Path
from typing import Literal, TypedDict

from ...config import config
from ...optional import require

logger = logging.getLogger(__name__)

#: What a notebook can import out of the box. ipykernel is the kernel itself;
#: the rest is what a first notebook about a paper reaches for. Anything else
#: is a ``%pip install`` away.
PACKAGES = ("ipykernel", "numpy", "matplotlib", "pandas")

#: Written into the environment once every package installed.
READY_MARKER = ".skylab-ready"

State = Literal["missing", "building", "ready", "failed"]


class Status(TypedDict):
    """Where the notebooks' Python stands, for the route."""

    state: State
    #: What went wrong, for ``failed``; otherwise empty.
    detail: str
    packages: list[str]


_lock = threading.Lock()
_building = False
_failure = ""


def folder() -> Path:
    """Where the notebooks' environment lives: the app's data folder.

    Returns:
        The environment's directory (it may not exist yet).
    """
    return config.storage.data_dir / "skylab-python"


def python() -> Path:
    """The environment's interpreter.

    Returns:
        Its path (``bin/python``, or ``Scripts/python.exe`` on Windows).
    """
    if os.name == "nt":
        return folder() / "Scripts" / "python.exe"
    return folder() / "bin" / "python"


def status() -> Status:
    """Where the notebooks' Python stands.

    Returns:
        Its state, a failure's detail, and the packages it holds.
    """
    with _lock:
        if _building:
            state: State = "building"
        elif (folder() / READY_MARKER).is_file() and python().is_file():
            state = "ready"
        else:
            state = "failed" if _failure else "missing"
        return {"state": state, "detail": _failure if state == "failed" else "", "packages": list(PACKAGES)}


def _uv() -> str:
    """The uv binary: the ``lab`` extra's, else one on the PATH.

    Returns:
        Its path.
    """
    uv_package = require("uv", "lab")
    try:
        return str(uv_package.find_uv_bin())
    except (FileNotFoundError, AttributeError):
        found = shutil.which("uv")
        if not found:
            raise
        return found


def _build() -> None:
    """Make the environment from scratch, then mark it ready. Runs in a thread."""
    global _building, _failure
    target = folder()
    try:
        uv = _uv()
        # Start clean: a half-built environment from a killed build is worse
        # than none, and uv's cache makes a rebuild cheap.
        shutil.rmtree(target, ignore_errors=True)
        steps = [
            [uv, "venv", "--seed", "--python", sys.executable, str(target)],
            [uv, "pip", "install", "--python", str(python()), *PACKAGES],
        ]
        for step in steps:
            done = subprocess.run(step, capture_output=True, text=True, check=False)
            if done.returncode != 0:
                lines = (done.stderr or done.stdout).strip().splitlines()
                raise RuntimeError("\n".join(lines[-6:]) or f"{step[1]} failed")
        (target / READY_MARKER).write_text("ok", encoding="utf-8")
        failure = ""
    except Exception as error:
        logger.warning("Skylab's notebook environment failed to build: %s", error)
        failure = str(error) or type(error).__name__
    with _lock:
        _building = False
        _failure = failure


def build() -> Status:
    """Start building the environment, unless it's ready or already building.

    Returns:
        The status right after the call (``building``, normally).

    Raises:
        MissingExtra: The ``lab`` extra isn't installed, so there's no uv.
    """
    global _building, _failure
    require("uv", "lab")
    with _lock:
        ready = (folder() / READY_MARKER).is_file() and python().is_file()
        if not (_building or ready):
            _building = True
            _failure = ""
            threading.Thread(target=_build, name="skylab-python", daemon=True).start()
    return status()
