"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
A PDF attached to a paper (v9.30.0), kept outside the library: stored for
good by the paper's ref, replaced by a new one, served by ``fetch_pdf`` as
``attached:<id>``, first in ``paper_pdf_url``, and never embedded.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest

from curious_astronaut.services.pdf import attached, resolve
from curious_astronaut.services.pdf.errors import PdfError
from curious_astronaut.services.pdf.fetch import fetch_pdf


def _upload(tmp_path, body=b"%PDF-1.4 a paper", name="upload.pdf"):
    path = tmp_path / name
    path.write_bytes(body)
    return path


def test_an_attachment_is_kept_by_its_papers_ref(tmp_path):
    record = attached.attach(_upload(tmp_path), "10.1/x", "A Paper", "paper.pdf")
    assert record["paper"] == {"ref": "10.1/x", "title": "A Paper"}
    assert record["filename"] == "paper.pdf"
    assert attached.get("10.1/x") == record
    assert attached.get("10.1/y") is None
    assert fetch_pdf(f"attached:{record['id']}").read_bytes() == b"%PDF-1.4 a paper"


def test_a_new_attachment_replaces_the_old_and_its_file(tmp_path):
    old = attached.attach(_upload(tmp_path), "W1", "Paper", "old.pdf")
    new = attached.attach(_upload(tmp_path, b"%PDF-1.4 better"), "W1", "Paper", "new.pdf")
    assert new["id"] != old["id"]  # a new key for every PDF-keyed cache
    assert attached.get("W1")["id"] == new["id"]
    assert attached.pdf_path(old["id"]) is None


def test_only_a_pdf_is_attached(tmp_path):
    with pytest.raises(PdfError):
        attached.attach(_upload(tmp_path, b"<html>login</html>"), "W1", "Paper", "x.pdf")
    assert attached.get("W1") is None


def test_removing_it_deletes_the_file(tmp_path):
    record = attached.attach(_upload(tmp_path), "W1", "Paper", "paper.pdf")
    assert attached.remove("W1") is True
    assert attached.get("W1") is None
    assert attached.pdf_path(record["id"]) is None
    assert attached.remove("W1") is False
    with pytest.raises(PdfError):
        fetch_pdf(f"attached:{record['id']}")


def test_an_address_names_only_an_attachment(tmp_path):
    with pytest.raises(PdfError):
        fetch_pdf("attached:../../etc/passwd")
    assert attached.pdf_path("../x") is None


def test_it_comes_first_in_the_papers_pdf_and_isnt_in_the_library(tmp_path, monkeypatch):
    from curious_astronaut.services.sources import store

    library_lookup = store.attached_source
    monkeypatch.setattr(store, "attached_source", lambda ref: pytest.fail("found first"))
    record = attached.attach(_upload(tmp_path), "1412.6980", "Adam", "adam.pdf")
    assert resolve.paper_pdf_url("1412.6980", "s2") == f"attached:{record['id']}"
    # Not monkeypatch.undo(): that would also undo the test's isolated data dir.
    monkeypatch.setattr(store, "attached_source", library_lookup)
    assert store.list_sources() == []  # nothing was embedded


def test_the_library_copy_is_noted(tmp_path):
    attached.attach(_upload(tmp_path), "W1", "Paper", "paper.pdf")
    assert attached.mark_in_library("W1", "src9")["source_id"] == "src9"
    assert attached.get("W1")["source_id"] == "src9"
    assert attached.mark_in_library("W2", "src9") is None
