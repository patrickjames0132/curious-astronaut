"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Why the source library is unavailable: the reasons in the order they are
checked, so a missing extra is reported before anything tries to load the
embedding model (v9.48.0).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from curious_astronaut import optional
from curious_astronaut.config import config
from curious_astronaut.services.sources import embeddings, store


def test_a_missing_extra_is_reported_before_the_model_is_tried(monkeypatch):
    """No extra: no model load, and the reason that names the install."""
    tried = []
    monkeypatch.setattr(optional, "available", lambda extra: False)
    monkeypatch.setattr(embeddings, "available", lambda: tried.append("model") or True)
    assert store.unavailable_reason() == "extra"
    assert tried == []
    assert store.available() is False


def test_each_reason_in_turn(monkeypatch):
    """Switched off, then a model that won't load, then sqlite-vec, then none."""
    monkeypatch.setattr(optional, "available", lambda extra: True)
    monkeypatch.setattr(config.sources, "semantic_enabled", False)
    assert store.unavailable_reason() == "disabled"

    monkeypatch.setattr(config.sources, "semantic_enabled", True)
    monkeypatch.setattr(embeddings, "available", lambda: False)
    assert store.unavailable_reason() == "model"

    monkeypatch.setattr(embeddings, "available", lambda: True)
    monkeypatch.setattr(store, "HAS_VEC", False)
    monkeypatch.setattr(store, "connect", _no_connect)
    assert store.unavailable_reason() == "vec"

    monkeypatch.setattr(store, "HAS_VEC", True)
    assert store.unavailable_reason() is None
    assert store.available() is True


class _no_connect:
    """A stand-in for ``store.connect``: a context manager that opens nothing."""

    def __enter__(self) -> None:
        """Open nothing."""

    def __exit__(self, *exc_info: object) -> None:
        """Close nothing.

        Args:
            *exc_info: The exception, if any, ignored.
        """
