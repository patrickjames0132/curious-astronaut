"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
PDF folders (v9.30.0): one per kind under ``data_dir/pdf``, each moved there
from its old place in ``data_dir`` the first time it's asked for.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from curious_astronaut.config import config
from curious_astronaut.storage import pdfs


def test_each_kind_has_its_own_folder_under_pdf():
    root = config.storage.data_dir / "pdf"
    assert pdfs.pdf_dir("downloads") == root / "downloads"
    assert pdfs.pdf_dir("library") == root / "library"
    assert pdfs.pdf_dir("attached") == root / "attached"
    assert all((root / kind).is_dir() for kind in ("downloads", "library", "attached"))


def test_an_old_folder_is_moved_with_its_files():
    data = config.storage.data_dir
    (data / "source_pdfs").mkdir(parents=True)
    (data / "source_pdfs" / "book.pdf").write_bytes(b"%PDF-1.4 a book")
    library = pdfs.pdf_dir("library")
    assert (library / "book.pdf").read_bytes() == b"%PDF-1.4 a book"
    assert not (data / "source_pdfs").exists()


def test_an_old_folder_never_overwrites_the_new_one():
    data = config.storage.data_dir
    (data / "pdf" / "downloads").mkdir(parents=True)
    (data / "pdf" / "downloads" / "new.pdf").write_bytes(b"%PDF new")
    (data / "pdf_cache").mkdir()
    assert (pdfs.pdf_dir("downloads") / "new.pdf").exists()
    assert (data / "pdf_cache").exists()  # left alone
