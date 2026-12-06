"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
PDFs the user attached to a paper for its Reader (v9.30.0): kept for good,
outside the download cache, and not in the library.

v9.27.0 sent an attachment through the library's ingest, so it was also
chunked, embedded and listed as a source. The PDFs downloaded from arXiv
and the providers aren't embedded: the Reader and Nova read them through
the PDF routes, and an attachment needs no more than that (Patrick,
2026-12-05). Adding one to the library is the user's choice, made later
(``routes/attachments.py``).

Why not the downloads' folder: that cache is pruned least-recently-used, which is
fine for a download that can be fetched again but would lose an upload.

On disk, under ``data_dir/pdf/attached`` (``storage/pdfs.py``), a paper's attachment is two
files: ``<id>.pdf``, the upload, and ``<paper key>.json``, a note naming
the paper, the file and its id. The id is new with each upload, so every
cache keyed by a PDF's URL (``attached:<id>``) keys a replaced attachment
afresh. A paper holds one attachment: a new one replaces the old.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import hashlib
import json
import logging
import secrets
import shutil
import time
from pathlib import Path
from typing import Any

from ...storage import pdfs
from .errors import PdfError

log = logging.getLogger(__name__)

SCHEME = "attached:"
"""How an attachment is addressed where a PDF URL goes: ``attached:<id>``."""

_PDF_MAGIC = b"%PDF-"


def attached_dir() -> Path:
    """The directory keeping attached PDFs (created on demand).

    Returns:
        ``data_dir/pdf/attached``.
    """
    return pdfs.pdf_dir("attached")


def _note_path(paper_ref: str) -> Path:
    """Where a paper's note lives: named by a hash of its ref, which can
    hold characters a filename can't (a DOI's slashes).

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.

    Returns:
        The note's path, whether or not it exists.
    """
    key = hashlib.sha256(paper_ref.encode()).hexdigest()[:24]
    return attached_dir() / f"{key}.json"


def pdf_path(attachment_id: str) -> Path | None:
    """The upload behind an attachment id.

    Args:
        attachment_id: The id. Only an alphanumeric id names a file, so an
            address can't reach anything outside the directory.

    Returns:
        The path, or None when the id is malformed or its file is gone.
    """
    if not attachment_id.isalnum():
        return None
    path = attached_dir() / f"{attachment_id}.pdf"
    return path if path.exists() else None


def get(paper_ref: str) -> dict[str, Any] | None:
    """A paper's attachment.

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.

    Returns:
        ``{id, paper: {ref, title}, filename, pages, created_at, source_id}``
        (``source_id`` once added to the library, else None), or None when
        nothing is attached or its file is gone.
    """
    note = _note_path(paper_ref)
    try:
        record: dict[str, Any] = json.loads(note.read_text())
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        log.warning("couldn't read the attachment note for %s", paper_ref, exc_info=True)
        return None
    if record.get("paper", {}).get("ref") != paper_ref or pdf_path(str(record.get("id"))) is None:
        return None
    return record


def _page_count(path: Path) -> int | None:
    """How many pages a PDF has, when the ``pdf`` extra can tell.

    Args:
        path: The PDF.

    Returns:
        The page count, or None without PyMuPDF or for a file it can't open
        (pdf.js may still render it; the Reader says so if not).
    """
    from ... import optional

    try:
        fitz = optional.require("fitz", "pdf")
        with fitz.open(path) as document:
            return int(document.page_count)
    except Exception:
        return None


def attach(upload: Path, paper_ref: str, paper_title: str, filename: str) -> dict[str, Any]:
    """Keep an uploaded PDF as a paper's attachment, replacing any before.

    Args:
        upload: The uploaded file (copied; the caller still owns it).
        paper_ref: The paper's arXiv id, or its provider node id.
        paper_title: The paper's title.
        filename: The upload's own filename, shown where it's read.

    Returns:
        The attachment's record (see ``get``).

    Raises:
        PdfError: When the file isn't a PDF.
    """
    with upload.open("rb") as handle:
        if handle.read(len(_PDF_MAGIC)) != _PDF_MAGIC:
            raise PdfError("That file isn’t a PDF.")
    before = get(paper_ref)
    attachment_id = secrets.token_hex(12)
    shutil.copyfile(upload, attached_dir() / f"{attachment_id}.pdf")
    record = {
        "id": attachment_id,
        "paper": {"ref": paper_ref, "title": paper_title},
        "filename": filename,
        "pages": _page_count(upload),
        "created_at": time.time(),
        "source_id": None,
    }
    _note_path(paper_ref).write_text(json.dumps(record))
    if before:
        _unlink(str(before["id"]))
    return record


def mark_in_library(paper_ref: str, source_id: str) -> dict[str, Any] | None:
    """Note that a paper's attachment was added to the library.

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.
        source_id: The library source made from it.

    Returns:
        The updated record, or None when nothing is attached.
    """
    record = get(paper_ref)
    if record is None:
        return None
    record["source_id"] = source_id
    _note_path(paper_ref).write_text(json.dumps(record))
    return record


def remove(paper_ref: str) -> bool:
    """Remove a paper's attachment (a library copy of it stays).

    Args:
        paper_ref: The paper's arXiv id, or its provider node id.

    Returns:
        True when there was one.
    """
    record = get(paper_ref)
    _note_path(paper_ref).unlink(missing_ok=True)
    if record is None:
        return False
    _unlink(str(record["id"]))
    return True


def _unlink(attachment_id: str) -> None:
    """Delete an upload, best-effort (its note is what makes it attached).

    Args:
        attachment_id: The attachment's id.
    """
    path = pdf_path(attachment_id)
    if path is None:
        return
    try:
        path.unlink()
    except OSError:
        log.warning("couldn't remove attached PDF %s", attachment_id, exc_info=True)
