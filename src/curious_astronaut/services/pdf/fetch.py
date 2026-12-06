"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Download an open-access PDF into the on-disk cache, once.

PDFs are orders of magnitude bigger than the JSON this app otherwise moves,
so they get their own cache: real files under ``data_dir/pdf/downloads`` (not rows
in the SQLite cache), named by a hash of their URL, pruned LRU beyond
``config.pdf.cache_files``. Everything downstream — text extraction, float
mining, on-demand figure rendering — works from the cached file, so a paper's
PDF is fetched at most once per prune cycle.

Downloads are defensive by design: the size cap aborts mid-stream (a
Content-Length header can lie or be absent), and the ``%PDF`` magic check
rejects the HTML login/consent pages some publishers serve where a PDF was
promised.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import hashlib
import logging
import urllib.error
import urllib.request
from pathlib import Path

from ...config import config
from ...storage import pdfs
from . import attached
from .errors import PdfError

log = logging.getLogger(__name__)

_USER_AGENT = {"User-Agent": "curious-astronaut/1.1 (https://github.com/patrickjames0132/curious-astronaut)"}
# Stream in 64 KiB chunks so the size cap can abort a huge download early.
_CHUNK_BYTES = 65536


def cache_dir() -> Path:
    """The directory holding downloaded PDFs (created on demand).

    Returns:
        ``data_dir/pdf/downloads`` (``storage/pdfs.py``, which says how it
        differs from the library's and the attached PDFs' folders).
    """
    return pdfs.pdf_dir("downloads")


def url_token(url: str) -> str:
    """The stable, filesystem- and URL-safe token for one PDF URL.

    The token names the cached file and appears in ``/api/pdf_figure/<token>``
    image URLs — the browser never sees (or supplies) the underlying PDF URL,
    which is what keeps the figure route from being an open proxy.

    Args:
        url: The PDF's absolute URL.

    Returns:
        A 24-hex-char SHA-256 prefix of the URL.
    """
    return hashlib.sha256(url.encode()).hexdigest()[:24]


def cached_path(url: str) -> Path | None:
    """The cached file for a URL, when it exists (touched to refresh LRU).

    Args:
        url: The PDF's absolute URL.

    Returns:
        The path, or None when the file was never fetched or has been pruned.
    """
    path = cache_dir() / f"{url_token(url)}.pdf"
    if not path.exists():
        return None
    path.touch()  # LRU freshness — pruning evicts by mtime
    return path


ATTACHED_SCHEME = "source:"
"""How a library source's stored PDF is addressed: ``source:<source id>``.
v9.27.0's attachments were library sources, and still read this way;
v9.30.0's are ``attached:<id>`` (``attached.py``). ``paper_pdf_url`` hands
either out like any URL, so every cache keyed by a PDF's URL keys them by
their id, and a new attachment is a new key."""


def _attached_path(url: str) -> Path:
    """The stored file behind a ``source:`` address.

    Args:
        url: ``source:<source id>``.

    Returns:
        The library's copy of the PDF.

    Raises:
        PdfError: When the source has no stored file (it was removed).
    """
    # Imported here, not at the top: the sources package imports this one.
    from ..sources import store as sources_store

    source_id = url[len(ATTACHED_SCHEME) :]
    path = sources_store.pdf_path(source_id) if source_id.isalnum() else None
    if path is None or not path.exists():
        raise PdfError(f"No stored PDF for {url!r}")
    return path


def fetch_pdf(url: str) -> Path:
    """Return the cached PDF for a URL, downloading it on first use.

    Args:
        url: The PDF's absolute URL (an ``http(s)`` URL a provider reported
            as this paper's open-access PDF — never a client-supplied value),
            or an address for a PDF already on disk: ``attached:`` for one
            the user attached to a paper (v9.30.0), ``source:`` for a
            library source's (v9.27.0's attachments were these).

    Returns:
        The path of the cached file.

    Raises:
        PdfError: When the URL isn't http(s), the download fails, the file
            exceeds ``config.pdf.max_bytes``, or the payload isn't a PDF.
    """
    if url.startswith(ATTACHED_SCHEME):
        return _attached_path(url)
    if url.startswith(attached.SCHEME):
        stored = attached.pdf_path(url[len(attached.SCHEME) :])
        if stored is None:
            raise PdfError(f"No attached PDF for {url!r}")
        return stored
    if not url.startswith(("https://", "http://")):
        raise PdfError(f"Not an http(s) URL: {url!r}")
    existing = cached_path(url)
    if existing is not None:
        return existing

    max_bytes = config.pdf.max_bytes
    request = urllib.request.Request(url, headers=_USER_AGENT)
    chunks: list[bytes] = []
    received = 0
    try:
        with urllib.request.urlopen(request, timeout=config.pdf.timeout) as response:
            while True:
                chunk = response.read(_CHUNK_BYTES)
                if not chunk:
                    break
                if not chunks and not chunk.startswith(b"%PDF"):
                    # A login or landing page: give up at its first bytes
                    # rather than download it all (v9.26.0, when DOIs and
                    # landing pages became candidates).
                    raise PdfError(f"Payload at {url} is not a PDF")
                received += len(chunk)
                if received > max_bytes:
                    raise PdfError(f"PDF at {url} exceeds the {max_bytes}-byte cap")
                chunks.append(chunk)
    except (urllib.error.URLError, urllib.error.HTTPError, OSError) as exc:
        raise PdfError(f"Couldn't download {url}: {exc}") from exc

    payload = b"".join(chunks)
    if not payload.startswith(b"%PDF"):
        # Publishers sometimes serve an HTML consent/login page on a "PDF" URL.
        raise PdfError(f"Payload at {url} is not a PDF")

    path = cache_dir() / f"{url_token(url)}.pdf"
    path.write_bytes(payload)
    log.info("cached OA PDF %s (%d bytes) from %s", path.name, received, url)
    _prune()
    return path


def _prune() -> None:
    """Evict least-recently-used PDFs beyond ``config.pdf.cache_files``."""
    files = sorted(cache_dir().glob("*.pdf"), key=lambda path: path.stat().st_mtime)
    excess = len(files) - config.pdf.cache_files
    for stale in files[:excess] if excess > 0 else []:
        try:
            stale.unlink()
        except OSError:  # a racing delete/open — pruning is best-effort
            log.warning("couldn't prune cached PDF %s", stale, exc_info=True)
