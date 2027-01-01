"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Memory's routes (routes/known.py; renamed from "What You Know" 2026-12-31):
listing, syncing a course's check-offs, adding a manual item, and removing
one.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations


def test_listing_syncing_adding_and_removing(client):
    assert client.get("/api/known").get_json() == {"items": [], "courses": 0}

    synced = client.put(
        "/api/known/course/course1",
        json={"course_title": "Attention", "items": [{"id": "n1", "title": "Self-attention"}]},
    )
    assert synced.status_code == 200
    assert synced.get_json()["courses"] == 1

    added = client.post("/api/known", json={"title": "Linear algebra"})
    assert added.status_code == 200
    assert added.get_json()["kind"] == "manual"

    listed = client.get("/api/known").get_json()
    assert listed["courses"] == 1
    titles = {item["title"] for item in listed["items"]}
    assert titles == {"Self-attention", "Linear algebra"}

    # Un-checking in the course drops it from the shared list too.
    client.put("/api/known/course/course1", json={"course_title": "Attention", "items": []})
    assert client.get("/api/known").get_json()["courses"] == 0

    item_id = added.get_json()["id"]
    assert client.delete(f"/api/known/{item_id}").status_code == 204
    assert client.delete(f"/api/known/{item_id}").status_code == 404
    assert client.get("/api/known").get_json()["items"] == []


def test_malformed_requests_are_rejected(client):
    assert client.put("/api/known/course/course1", json={"items": []}).status_code == 400
    assert (
        client.put(
            "/api/known/course/course1",
            json={"course_title": "Attention", "items": [{"id": "n1"}]},
        ).status_code
        == 400
    )
    assert client.post("/api/known", json={}).status_code == 400
    assert client.post("/api/known", json={"title": "   "}).status_code == 400
