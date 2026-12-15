"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Pinned figures (storage/figures.py): content-addressed, stored once, a live
link kept when pinning fails, and swept once nothing links them, sparing
the young.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import hashlib
import os
import time

from curious_astronaut.storage import cache, figures, sessions

PNG = b"\x89PNG\r\n\x1a\nfigure one"
OTHER = b"\x89PNG\r\n\x1a\nfigure two"


def _digest(data: bytes) -> str:
    """The SHA-256 a pinned figure is named by."""
    return hashlib.sha256(data).hexdigest()


def _age(digest: str, seconds: float) -> None:
    """Make a pinned file look as old as given."""
    path = figures.path_of(digest)
    assert path is not None
    then = time.time() - seconds
    os.utime(path, (then, then))


def test_a_figure_is_kept_once_under_its_own_hash():
    link = figures.pin(PNG)
    assert link == f"/api/figures/{_digest(PNG)}"
    assert figures.pin(PNG) == link
    assert [file.name for file in figures.figure_dir().iterdir()] == [f"{_digest(PNG)}.png"]
    path = figures.path_of(_digest(PNG))
    assert path is not None and path.read_bytes() == PNG


def test_only_a_digest_names_a_file():
    assert figures.path_of("../../config.json") is None
    assert figures.path_of("A" * 64) is None
    assert figures.path_of("a" * 64) is not None


def test_a_figure_that_cant_be_pinned_keeps_its_live_link():
    def explode() -> bytes:
        raise RuntimeError("source gone")

    assert figures.pinned_or(explode, "/api/sources/s1/figure/3") == "/api/sources/s1/figure/3"
    assert figures.pinned_or(lambda: PNG, "/live") == f"/api/figures/{_digest(PNG)}"


def test_the_sweep_drops_only_old_figures_nothing_links():
    figures.pin(PNG)
    figures.pin(OTHER)
    _age(_digest(PNG), figures.GRACE_SECONDS + 60)
    _age(_digest(OTHER), figures.GRACE_SECONDS + 60)
    assert figures.sweep({_digest(OTHER)}) == 1
    assert figures.path_of(_digest(PNG)).exists() is False  # type: ignore[union-attr]
    assert figures.path_of(_digest(OTHER)).exists() is True  # type: ignore[union-attr]


def test_the_sweep_spares_a_figure_a_lesson_may_be_about_to_save():
    figures.pin(PNG)
    assert figures.sweep(set()) == 0


def test_citing_again_restarts_the_grace():
    figures.pin(PNG)
    _age(_digest(PNG), figures.GRACE_SECONDS + 60)
    figures.pin(PNG)
    assert figures.sweep(set()) == 0


def test_the_sweep_keeps_what_a_saved_exploration_or_a_cached_lesson_links():
    saved, cached, orphan = PNG, OTHER, b"\x89PNG\r\n\x1a\nnobody's"
    for data in (saved, cached, orphan):
        figures.pin(data)
        _age(_digest(data), figures.GRACE_SECONDS + 60)
    sessions.save_session(
        {
            "name": "Q-learning",
            "knowledge": {"nodes": {"mdps": {"images": [{"image": figures.pin(saved)}]}}},
        }
    )
    _age(_digest(saved), figures.GRACE_SECONDS + 60)
    cache.set("tutor:lesson:v4:x", {"text": "…", "images": [{"image": figures.url_of(_digest(cached))}]})
    assert figures.sweep_unreferenced() == 1
    assert figures.path_of(_digest(orphan)).exists() is False  # type: ignore[union-attr]
    assert figures.path_of(_digest(saved)).exists() is True  # type: ignore[union-attr]
    assert figures.path_of(_digest(cached)).exists() is True  # type: ignore[union-attr]
