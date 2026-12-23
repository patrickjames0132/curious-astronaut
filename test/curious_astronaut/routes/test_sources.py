"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Sources routes: the list + availability flag, progress-streaming
ingestion with its two-tier error contract, temp-file hygiene, and
idempotent delete.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import io
import json
import os

import pytest

from curious_astronaut.routes import sources as sources_routes
from curious_astronaut.services.sources import SourceError


def frames(response) -> list[tuple[str, dict]]:
    parsed = []
    for chunk in response.data.decode().strip().split("\n\n"):
        event_line, data_line = chunk.split("\n")
        parsed.append(
            (event_line.removeprefix("event: "), json.loads(data_line.removeprefix("data: ")))
        )
    return parsed

RECORD = {"id": "src01", "title": "Deep Learning", "kind": "pdf", "pages": 800}


def test_list_reports_availability_and_degrades(client, monkeypatch):
    monkeypatch.setattr(sources_routes.sources_service, "unavailable_reason", lambda: None)
    monkeypatch.setattr(sources_routes.sources_service, "list_sources", lambda: [RECORD])
    monkeypatch.setattr(sources_routes.sources_service, "max_tokens", lambda: 254)
    status = {"model": "m", "dim": 384, "current": "m", "stale": False, "passages": 3}
    monkeypatch.setattr(sources_routes.sources_service, "embedding_status", lambda: status)
    assert client.get("/api/sources").json == {
        "available": True,
        "unavailable": None,
        "sources": [RECORD],
        "default_chunking": sources_routes.sources_service.ChunkSpec.from_config().to_dict(),
        "max_tokens": 254,
        "embedding": status,
        "figure_scans": {},
    }

    def boom():
        raise RuntimeError("torch exploded")

    monkeypatch.setattr(sources_routes.sources_service, "unavailable_reason", boom)
    response = client.get("/api/sources")
    assert response.status_code == 200
    assert response.json["available"] is False  # degrade, don't error
    assert response.json["unavailable"] == "model"
    assert response.json["max_tokens"] is None  # no model, no token budget to report
    assert response.json["embedding"] is None


def test_pdf_upload_streams_progress_from_a_cleaned_up_temp_file(client, monkeypatch):
    seen = {}

    def fake_ingest_pdf(path, title=None, on_progress=None, should_stop=None):
        seen["path"], seen["title"] = str(path), title
        seen["existed_during_ingest"] = os.path.exists(path)
        if on_progress:
            on_progress(0, 2)
            on_progress(2, 2)
        return RECORD

    monkeypatch.setattr(sources_routes.sources_service, "ingest_pdf", fake_ingest_pdf)
    response = client.post(
        "/api/sources",
        data={"file": (io.BytesIO(b"%PDF-1.4 fake"), "goodfellow.pdf")},
        content_type="multipart/form-data",
    )
    assert frames(response) == [
        ("progress", {"done": 0, "total": 2}),
        ("progress", {"done": 2, "total": 2}),
        ("done", RECORD),
    ]
    assert seen["title"] == "goodfellow"  # falls back to the filename stem
    assert seen["path"].endswith(".pdf")
    assert seen["existed_during_ingest"] is True
    assert not os.path.exists(seen["path"])  # temp file removed afterwards



def test_a_pdf_upload_starts_a_whole_book_figure_scan_only_when_set(client, monkeypatch):
    """Settings → Library → Figures → "Whole book, after upload" (v9.64.0)."""
    from curious_astronaut.config import config

    started: list[str] = []
    monkeypatch.setattr(sources_routes.sources_service, "ingest_pdf", lambda path, title=None, on_progress=None, should_stop=None: RECORD)
    monkeypatch.setattr(sources_routes.sources_service, "start_book_scan", started.append)

    def upload():
        return frames(
            client.post(
                "/api/sources",
                data={"file": (io.BytesIO(b"%PDF-1.4 fake"), "book.pdf")},
                content_type="multipart/form-data",
            )
        )

    assert upload() == [("done", RECORD)]
    assert started == []  # lazy, the default
    monkeypatch.setattr(config.sources.figures, "scan", "upload")
    assert upload() == [("done", RECORD)]
    assert started == [RECORD["id"]]


def test_list_reports_running_figure_scans(client, monkeypatch):
    monkeypatch.setattr(sources_routes.sources_service, "list_sources", lambda: [])
    monkeypatch.setattr(
        sources_routes.sources_service, "running_scans", lambda: {"s1": {"done": 8, "total": 40}}
    )
    assert client.get("/api/sources").json["figure_scans"] == {"s1": {"done": 8, "total": 40}}


def test_url_ingestion_and_the_no_input_400(client, monkeypatch):
    seen = {}

    def fake_ingest_url(url, title=None, on_progress=None, should_stop=None):
        seen["url"], seen["title"] = url, title
        return RECORD

    monkeypatch.setattr(sources_routes.sources_service, "ingest_url", fake_ingest_url)
    response = client.post("/api/sources", json={"url": " https://example.org/notes ", "title": " Notes "})
    assert frames(response) == [("done", RECORD)]
    assert seen == {"url": "https://example.org/notes", "title": "Notes"}

    assert client.post("/api/sources", json={}).status_code == 400  # pre-stream JSON 400


def test_rechunk_fills_the_spec_from_the_default_and_streams(client, monkeypatch):
    seen = {}

    def fake_rechunk(source_id, spec, on_progress=None):
        seen["id"], seen["spec"] = source_id, spec
        on_progress(3, 3)
        return RECORD

    monkeypatch.setattr(sources_routes.sources_service, "get_source", lambda source_id: RECORD)
    monkeypatch.setattr(sources_routes.sources_service, "rechunk_source", fake_rechunk)
    response = client.post(
        "/api/sources/src01/rechunk", json={"strategy": "section", "unit": "tokens", "size": 200}
    )
    assert frames(response) == [("progress", {"done": 3, "total": 3}), ("done", RECORD)]
    default = sources_routes.sources_service.ChunkSpec.from_config()
    assert seen == {
        "id": "src01",
        "spec": sources_routes.sources_service.ChunkSpec("section", "tokens", 200, default.overlap),
    }


def test_reembed_streams_progress_then_the_new_status(client, monkeypatch):
    status = {"model": "new", "dim": 8, "current": "new", "stale": False, "passages": 2}

    def fake_reembed(on_progress=None):
        on_progress(2, 2)
        return status

    monkeypatch.setattr(sources_routes.sources_service, "reembed_library", fake_reembed)
    response = client.post("/api/sources/reembed")
    assert frames(response) == [("progress", {"done": 2, "total": 2}), ("done", status)]


def test_reembed_reports_a_source_error_verbatim(client, monkeypatch):
    def failing(on_progress=None):
        raise sources_routes.sources_service.SourceError("Embedding model unavailable.")

    monkeypatch.setattr(sources_routes.sources_service, "reembed_library", failing)
    assert frames(client.post("/api/sources/reembed")) == [
        ("error", {"message": "Embedding model unavailable."})
    ]


def test_reembed_cancel_asks_the_running_one_to_stop(client, monkeypatch):
    asked = []
    monkeypatch.setattr(sources_routes.sources_service, "cancel_reembed", lambda: asked.append(1))
    assert client.post("/api/sources/reembed/cancel").json == {"cancelled": True}
    assert asked == [1]


def test_rechunk_rejects_a_bad_spec_and_an_unknown_source(client, monkeypatch):
    monkeypatch.setattr(sources_routes.sources_service, "get_source", lambda source_id: None)
    bad = client.post("/api/sources/src01/rechunk", json={"strategy": "chapters"})
    assert bad.status_code == 400 and "error" in bad.json
    overlapping = client.post("/api/sources/src01/rechunk", json={"size": 100, "overlap": 100})
    assert overlapping.status_code == 400 and "overlap" in overlapping.json["error"]
    assert client.post("/api/sources/ghost/rechunk", json={}).status_code == 404


def test_two_tier_error_contract(client, monkeypatch):
    def scanned(url, title=None, on_progress=None, should_stop=None):
        raise SourceError("This PDF has no extractable text — is it scanned?")

    monkeypatch.setattr(sources_routes.sources_service, "ingest_url", scanned)
    ((kind, data),) = frames(client.post("/api/sources", json={"url": "https://example.org/x"}))
    assert kind == "error"
    assert "is it scanned?" in data["message"]  # user-facing by design

    def unexpected(url, title=None, on_progress=None, should_stop=None):
        raise RuntimeError("sqlite disk I/O error at /private/path")

    monkeypatch.setattr(sources_routes.sources_service, "ingest_url", unexpected)
    ((kind, data),) = frames(client.post("/api/sources", json={"url": "https://example.org/x"}))
    assert kind == "error"
    assert "/private/path" not in data["message"]  # canned; details in the log


def test_delete_is_idempotent(client, monkeypatch):
    monkeypatch.setattr(
        sources_routes.sources_service, "delete_source", lambda source_id: False
    )
    assert client.delete("/api/sources/nope").json == {"deleted": False}


def test_removing_a_source_takes_it_out_of_its_explorations(client, monkeypatch):
    """A removed source leaves every exploration holding it (v10.7.0); they stay."""
    from curious_astronaut.storage import sessions

    thread = {"id": "source:book1", "identity": "source:book1", "data": {"chat": []}}
    saved = sessions.save_session({"name": "Deep RL", "chat": [], "exploration": {"threads": [thread]}})
    monkeypatch.setattr(sources_routes.sources_service, "delete_source", lambda source_id: True)
    assert client.delete("/api/sources/book1").json == {"deleted": True}
    assert sessions.get_session(saved["id"])["data"]["exploration"]["threads"] == []


def test_source_figure_route_serves_png_and_404s(client, monkeypatch):
    """The library figure route: PNG on success; 404 (never 500) for unknown
    sources/indices or sources without a stored PDF."""
    from curious_astronaut.routes import sources as sources_routes

    monkeypatch.setattr(
        sources_routes.sources_service,
        "render_source_figure",
        lambda source_id, index: b"\x89PNG library",
    )
    response = client.get("/api/sources/src1/figure/0")
    assert response.status_code == 200
    assert response.mimetype == "image/png"
    assert response.data == b"\x89PNG library"

    def refuse(source_id, index):
        raise RuntimeError("no such source")

    monkeypatch.setattr(sources_routes.sources_service, "render_source_figure", refuse)
    assert client.get("/api/sources/ghost/figure/0").status_code == 404


def test_source_pdf_route_serves_only_a_stored_source(client, monkeypatch, tmp_path):
    stored = tmp_path / "book.pdf"
    stored.write_bytes(b"%PDF-1.4 fake")
    monkeypatch.setattr(
        sources_routes.sources_service,
        "get_source",
        lambda source_id: {"id": source_id} if source_id == "book" else None,
    )
    monkeypatch.setattr(sources_routes.sources_store, "pdf_path", lambda source_id: stored)
    # Closed before the file is deleted below: send_file holds it open until
    # the response is, and Windows refuses to delete an open file (WinError 32).
    with client.get("/api/sources/book/pdf") as response:
        assert response.status_code == 200
        assert response.mimetype == "application/pdf"
        assert response.data == b"%PDF-1.4 fake"
    # Not a source the library holds: nothing is served, whatever the path
    # would be (an id is never turned into one unless the library knows it).
    assert client.get("/api/sources/..config/pdf").status_code == 404
    stored.unlink()
    assert client.get("/api/sources/book/pdf").status_code == 404  # no stored file


def test_list_says_why_the_library_is_unavailable(client, monkeypatch):
    """The Library names the cause and its fix (v9.48.0), so the route says which."""
    monkeypatch.setattr(sources_routes.sources_service, "unavailable_reason", lambda: "extra")
    monkeypatch.setattr(sources_routes.sources_service, "list_sources", lambda: [])
    monkeypatch.setattr(sources_routes.sources_service, "embedding_status", lambda: None)
    body = client.get("/api/sources").json
    assert body["available"] is False
    assert body["unavailable"] == "extra"
    assert body["max_tokens"] is None



def test_page_figure_route_serves_png_and_404s(client, monkeypatch):
    """The page-addressed figure route (v9.64.0): PNG on success; 404 (never
    500) for an unknown source, page or figure."""
    seen = []

    def render(source_id, page, number):
        seen.append((source_id, page, number))
        return b"\x89PNG fake"

    monkeypatch.setattr(sources_routes.sources_service, "render_page_figure", render)
    response = client.get("/api/sources/src1/page/86/figure/2")
    assert response.status_code == 200
    assert response.mimetype == "image/png"
    assert seen == [("src1", 86, 2)]

    def refuse(source_id, page, number):
        raise sources_routes.sources_service.SourceError("no such figure")

    monkeypatch.setattr(sources_routes.sources_service, "render_page_figure", refuse)
    assert client.get("/api/sources/ghost/page/1/figure/1").status_code == 404



def test_an_upload_with_an_ingest_id_can_be_cancelled(client, monkeypatch):
    """v9.66.0: the id is registered before the stream starts, the cancel
    flips that ingest's check, the stream ends in an error saying nothing was
    added, and the id is forgotten afterwards."""
    from curious_astronaut.config import config

    started: list[str] = []
    monkeypatch.setattr(sources_routes.sources_service, "start_book_scan", started.append)
    monkeypatch.setattr(config.sources.figures, "scan", "upload")

    def fake_ingest_pdf(path, title=None, on_progress=None, should_stop=None):
        assert should_stop is not None and should_stop() is False
        assert client.post("/api/sources/ingest/up-1/cancel").json == {"cancelled": True}
        assert should_stop() is True
        raise sources_routes.sources_service.IngestCancelled()

    monkeypatch.setattr(sources_routes.sources_service, "ingest_pdf", fake_ingest_pdf)
    response = client.post(
        "/api/sources",
        data={"file": (io.BytesIO(b"%PDF-1.4 fake"), "book.pdf"), "ingest_id": "up-1"},
        content_type="multipart/form-data",
    )
    assert frames(response) == [("error", {"message": "Cancelled — nothing was added."})]
    assert started == []  # no figure scan for a book that never went in
    assert client.post("/api/sources/ingest/up-1/cancel").json == {"cancelled": False}


def test_a_url_ingest_takes_an_ingest_id_too(client, monkeypatch):
    seen = {}

    def fake_ingest_url(url, title=None, on_progress=None, should_stop=None):
        seen["stop"] = should_stop
        return RECORD

    monkeypatch.setattr(sources_routes.sources_service, "ingest_url", fake_ingest_url)
    response = client.post("/api/sources", json={"url": "https://example.org", "ingest_id": "u_2"})
    assert frames(response) == [("done", RECORD)]
    assert callable(seen["stop"])
    # Without an id there is nothing to cancel by.
    client.post("/api/sources", json={"url": "https://example.org"})
    assert seen["stop"] is None


@pytest.mark.parametrize("bad", ["../etc", "x" * 65, "a b", 7])
def test_a_malformed_ingest_id_is_refused(client, bad):
    response = client.post("/api/sources", json={"url": "https://example.org", "ingest_id": bad})
    assert response.status_code == 400
