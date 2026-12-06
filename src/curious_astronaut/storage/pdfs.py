"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Where PDFs live on disk: ``data_dir/pdf``, one folder per kind (v9.30.0).
The three kinds differ in where the file came from and how long it's kept:

* ``downloads`` — PDFs downloaded from arXiv, Semantic Scholar and OpenAlex
  for the Reader and Nova (``services/pdf/fetch.py``). A cache: pruned
  least-recently-used beyond ``config.pdf.cache_files``, since any of them
  can be fetched again.
* ``library``   — the original files of library sources, kept beside their
  embedded text so figures can be mined from them and the viewer can show
  them (``services/sources/store.py``). Kept until the source is removed.
* ``attached``  — the user's own copy of a paper, attached in its Reader
  and read instead of the paper's PDF, not embedded
  (``services/pdf/attached.py``). Kept until removed or replaced.

They were ``pdf_cache``, ``source_pdfs`` and ``attached_pdfs`` directly in
``data_dir`` before; each is moved here the first time it's asked for.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Literal

from ..config import config

log = logging.getLogger(__name__)

PdfKind = Literal["downloads", "library", "attached"]

# Each folder's name before v9.30.0, directly in data_dir.
_FORMER_NAMES: dict[PdfKind, str] = {
    "downloads": "pdf_cache",
    "library": "source_pdfs",
    "attached": "attached_pdfs",
}


def pdf_dir(kind: PdfKind) -> Path:
    """The folder keeping one kind of PDF (created on demand).

    Args:
        kind: ``downloads``, ``library`` or ``attached`` (see the module).

    Returns:
        ``data_dir/pdf/<kind>``, inside the gitignored data directory.
    """
    directory = config.storage.data_dir / "pdf" / kind
    former = config.storage.data_dir / _FORMER_NAMES[kind]
    if former.is_dir() and not directory.exists():
        directory.parent.mkdir(parents=True, exist_ok=True)
        try:
            former.rename(directory)
            log.info("moved %s to %s", former, directory)
        except OSError:
            log.warning("couldn't move %s to %s", former, directory, exc_info=True)
    directory.mkdir(parents=True, exist_ok=True)
    return directory
