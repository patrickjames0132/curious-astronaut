"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The package's first import quiets pydantic-ai (2026-12-22): no banner, and no
daily PyPI check the user never asked for, unless the environment already
says otherwise.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import importlib
import os

import pytest

import curious_astronaut


def test_importing_the_package_turns_off_the_banner_and_version_check(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("PYDANTIC_AI_NO_BANNER", raising=False)
    monkeypatch.delenv("PYDANTIC_AI_NO_VERSION_CHECK", raising=False)
    importlib.reload(curious_astronaut)
    assert os.environ["PYDANTIC_AI_NO_BANNER"] == "1"
    assert os.environ["PYDANTIC_AI_NO_VERSION_CHECK"] == "1"


def test_a_setting_already_made_stands(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PYDANTIC_AI_NO_VERSION_CHECK", "0")
    importlib.reload(curious_astronaut)
    assert os.environ["PYDANTIC_AI_NO_VERSION_CHECK"] == "0"
