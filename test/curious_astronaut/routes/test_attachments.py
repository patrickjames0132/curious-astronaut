"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Attachment routes (v9.30.0): attach a PDF to a paper by its normalized ref,
read it back, remove it, add it to the library on request, and show a
v9.27.0 attachment (a library source) as legacy.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import io
import json

from curious_astronaut.routes import attachments as attachment_routes
from curious_astronaut.services.pdf import attached


def _attach(client, ref="https://arxiv.org/abs/1706.03762v5", body=b"%PDF-1.4 fake"):
    return client.post(
        "/api/attachments",
        data={
            "file": (io.BytesIO(body), "attention.pdf"),
            "paper_ref": ref,
            "paper_title": "Attention Is All You Need",
        },
        content_type="multipart/form-data",
    )


def test_attach_read_back_and_remove(client):
    assert client.get("/api/attachments?paper=1706.03762").json == {"attachment": None}
    response = _attach(client)
    assert response.status_code == 200
    shown = response.json["attachment"]
    assert shown["paper"] == {"ref": "1706.03762", "title": "Attention Is All You Need"}
    assert shown["filename"] == "attention.pdf"
    assert shown["in_library"] is False and shown["legacy"] is False
    # Asked by any spelling of the arXiv id, as the Reader's routes are.
    assert client.get("/api/attachments?paper=1706.03762v2").json == {"attachment": shown}

    assert client.delete("/api/attachments?paper=1706.03762").json == {"removed": True}
    assert client.get("/api/attachments?paper=1706.03762").json == {"attachment": None}
    assert client.delete("/api/attachments?paper=1706.03762").json == {"removed": False}


def test_attach_refuses_a_non_pdf_or_a_missing_paper(client):
    assert _attach(client, body=b"<html>").status_code == 400
    assert _attach(client, ref="").status_code == 400


def test_a_legacy_attachment_shows_and_is_only_unlinked(client, monkeypatch):
    legacy = {
        "id": "src1",
        "title": "Attention",
        "origin": "attention.pdf",
        "pages": 15,
        "paper": {"ref": "1706.03762", "title": "Attention"},
    }
    linked = {"1706.03762": legacy}
    monkeypatch.setattr(
        attachment_routes.sources_store, "attached_source", lambda ref: linked.get(ref)
    )
    monkeypatch.setattr(
        attachment_routes.sources_store, "detach_paper", lambda ref: linked.pop(ref, None)
    )
    shown = client.get("/api/attachments?paper=1706.03762").json["attachment"]
    assert shown["legacy"] is True and shown["in_library"] is True
    assert shown["id"] == "src1" and shown["filename"] == "attention.pdf"
    assert client.delete("/api/attachments?paper=1706.03762").json == {"removed": True}
    assert linked == {}  # unlinked from the paper; the source itself stays


def test_a_new_attachment_unlinks_a_legacy_one(client, monkeypatch):
    unlinked = []
    monkeypatch.setattr(attachment_routes.sources_store, "detach_paper", unlinked.append)
    _attach(client)
    assert unlinked == ["1706.03762"]


def test_adding_to_the_library_ingests_a_copy_and_notes_it(client, monkeypatch):
    seen = {}

    def fake_ingest_pdf(path, title=None, on_progress=None):
        seen["name"], seen["title"] = path.name, title
        seen["body"] = path.read_bytes()
        on_progress(1, 1)
        return {"id": "src7"}

    monkeypatch.setattr(attachment_routes.sources_service, "ingest_pdf", fake_ingest_pdf)
    monkeypatch.setattr(attachment_routes.sources_service, "get_source", lambda sid: {"id": sid})
    _attach(client)
    response = client.post("/api/attachments/library?paper=1706.03762")
    events = [
        json.loads(chunk.split("\n")[1].removeprefix("data: "))
        for chunk in response.data.decode().strip().split("\n\n")
    ]
    assert events[-1]["in_library"] is True
    assert seen == {
        "name": "attention.pdf",  # the library shows the upload's own name
        "title": "Attention Is All You Need",
        "body": b"%PDF-1.4 fake",
    }
    assert attached.get("1706.03762")["source_id"] == "src7"

    assert client.post("/api/attachments/library?paper=W9").status_code == 404
