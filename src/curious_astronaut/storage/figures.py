"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Pinned figures (v9.56.0): the pixels of every PDF figure a lesson or an
answer **cites**, kept in ``data_dir/figures`` under the SHA-256 of their
bytes and served from ``/api/figures/<digest>``.

**Why.** A mined figure's link names its *place in a list*:
``/api/sources/<id>/figure/<n>`` or ``/api/pdf_figure/<token>/<n>``.
Remove a book from the Library, or remove and add it again (a new random
id), and every saved lesson's and answer's figure from it breaks; re-mining
a manifest with better heuristics can renumber it and show the **wrong**
figure with no error at all. A pinned figure is the picture as it was cited,
whatever happens to its source afterwards.

**A carve-out, not a reversal, of ``docs/pdf-mining.md``** (pixels are
never stored server-side). That rule is against *eager* caching: every mined
figure, used or not, frozen at today's dpi. Pinning stores only what was
placed, one to three images a lesson, and the figure routes still render
everything else on demand. See the doc's "Pinned figures" section.

**Content-addressed**, so one figure cited by ten lessons is stored once,
and a link can never come to mean another picture. Files are written
atomically (a temporary file, then a rename), so a reader never sees half a
figure.

**Swept, not leaked.** ``sweep`` deletes the files nothing references any
more: no saved exploration and no cached lesson names them. It spares files
younger than a day, which a lesson still being written (and not yet saved)
may be about to name. ``app.main`` runs it once when the server starts.

Pinning is a nicety: a figure that can't be pinned keeps its live link
(``pinned_or``), so a placement never fails over it.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import hashlib
import logging
import os
import re
import tempfile
import time
from collections.abc import Callable, Iterable
from pathlib import Path

from ..config import config
from . import cache, sessions

log = logging.getLogger(__name__)

#: The URL prefix a pinned figure is served from.
URL_PREFIX = "/api/figures/"

#: A digest as it appears in a link: 64 lowercase hex digits.
DIGEST = re.compile(r"[0-9a-f]{64}")

#: A pinned figure's link, wherever it sits in a stored JSON blob.
_LINK = re.compile(re.escape(URL_PREFIX) + r"([0-9a-f]{64})")

#: How long a file nothing references yet is spared by the sweep: a lesson
#: being written pins its figures before its exploration is saved.
GRACE_SECONDS = 24 * 60 * 60


def figure_dir() -> Path:
    """The folder keeping pinned figures (created on demand).

    Returns:
        ``data_dir/figures``, inside the gitignored data directory.
    """
    directory = config.storage.data_dir / "figures"
    directory.mkdir(parents=True, exist_ok=True)
    return directory


def path_of(digest: str) -> Path | None:
    """Where a pinned figure's file is, for a well-formed digest.

    Args:
        digest: The figure's SHA-256, as its link carries it.

    Returns:
        The file's path, or None for anything that isn't a digest, so a link
        can't name any other file.
    """
    if not DIGEST.fullmatch(digest):
        return None
    return figure_dir() / f"{digest}.png"


def url_of(digest: str) -> str:
    """A pinned figure's link.

    Args:
        digest: Its SHA-256.

    Returns:
        ``/api/figures/<digest>``.
    """
    return URL_PREFIX + digest


def pin(png: bytes) -> str:
    """Keep a figure's pixels, once, under their own hash.

    Args:
        png: The rendered PNG.

    Returns:
        Its link.
    """
    digest = hashlib.sha256(png).hexdigest()
    target = figure_dir() / f"{digest}.png"
    if target.exists():
        # Cited again: touch it, so the sweep's grace counts from now.
        target.touch()
        return url_of(digest)
    handle, temporary = tempfile.mkstemp(dir=target.parent, suffix=".part")
    try:
        with os.fdopen(handle, "wb") as out:
            out.write(png)
        os.replace(temporary, target)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)
        raise
    return url_of(digest)


def pinned_or(render: Callable[[], bytes], live: str) -> str:
    """Pin a figure about to be cited, keeping its live link if that fails.

    Args:
        render: Renders the figure's PNG (the same render its live link
            serves).
        live: Its live link, kept when the render or the write fails.

    Returns:
        The pinned link, or ``live``.
    """
    try:
        return pin(render())
    except Exception:
        log.warning("couldn't pin the figure at %s; keeping its live link", live, exc_info=True)
        return live


def referenced(texts: Iterable[str]) -> set[str]:
    """The digests of every pinned figure linked from some stored text.

    Args:
        texts: Stored JSON blobs (or any text).

    Returns:
        The digests found.
    """
    found: set[str] = set()
    for text in texts:
        found.update(_LINK.findall(text))
    return found


def sweep(keep: set[str], now: float | None = None) -> int:
    """Delete pinned figures nothing references any more.

    Args:
        keep: The digests still linked from somewhere.
        now: The time to judge the grace period by (tests pass one).

    Returns:
        How many files were deleted.
    """
    now = time.time() if now is None else now
    removed = 0
    for file in figure_dir().iterdir():
        if file.suffix == ".part":
            # A write that died midway: always safe to drop once it's old.
            if now - file.stat().st_mtime > GRACE_SECONDS:
                file.unlink(missing_ok=True)
            continue
        if file.suffix != ".png" or file.stem in keep:
            continue
        if now - file.stat().st_mtime <= GRACE_SECONDS:
            continue
        file.unlink(missing_ok=True)
        removed += 1
    return removed


def sweep_unreferenced() -> int:
    """Delete the pinned figures no saved exploration or cached lesson links.

    Runs once as the server starts (``app.main``), off the request path.

    Returns:
        How many files were deleted.
    """
    keep = referenced(sessions.texts_mentioning(URL_PREFIX))
    keep |= referenced(cache.texts_mentioning(URL_PREFIX))
    removed = sweep(keep)
    if removed:
        log.info("pinned figures: removed %d nothing links any more", removed)
    return removed
