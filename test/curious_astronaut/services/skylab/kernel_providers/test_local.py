"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The local kernel provider's own concerns: the private kernel spec it writes,
and refusing to start before the notebooks' Python is built. Its kernels'
behaviour (output, interrupt, restart, shutdown) is tested through the pool
in ``test_kernels.py``, against a real ipykernel.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from curious_astronaut.services.skylab.kernel_providers import LocalProvider, NotReady

pytest.importorskip("jupyter_client")


def test_its_kernel_spec_is_private_and_names_the_python(tmp_path):
    python = Path("/some/python")
    folder = LocalProvider(python)._spec_folder(python)
    spec = json.loads((folder / "skylab" / "kernel.json").read_text())
    # Compared as a path: Windows writes it with backslashes.
    assert Path(spec["argv"][0]) == python
    assert folder.is_relative_to(tmp_path)  # under the test's data folder, never ~/.jupyter


def test_it_refuses_until_the_notebooks_python_is_built(tmp_path):
    with pytest.raises(NotReady):
        LocalProvider().start(tmp_path, timeout=1)
