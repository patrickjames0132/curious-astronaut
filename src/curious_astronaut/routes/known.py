"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Memory (2026-12-30, renamed from "What You Know" 2026-12-31): the shared
knowledge base's routes. Thin over ``storage/known.py``, which does the work.

GET    /api/known                 -> {items, courses}
PUT    /api/known/course/<id>     -> replace one course's synced check-offs: {course_title, items: [{id, title}]}
POST   /api/known                 -> add a manual item from the page: {title}
DELETE /api/known/<item_id>       -> remove one item, whatever its kind

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from flask import Blueprint, jsonify, request
from flask.typing import ResponseReturnValue

from ..storage import known as store

bp = Blueprint("known", __name__)


@bp.get("/api/known")
def list_known() -> ResponseReturnValue:
    """The shared knowledge base.

    Returns:
        ``{items, courses}``.
    """
    return jsonify({"items": store.list_items(), "courses": store.courses()})


def _course_items(raw: object) -> list[tuple[str, str]] | None:
    """A sync request's items, validated.

    Args:
        raw: The body's ``items``.

    Returns:
        ``(node_id, title)`` pairs, or None when ``raw`` isn't a well-formed list.
    """
    if not isinstance(raw, list):
        return None
    items: list[tuple[str, str]] = []
    for entry in raw:
        if (
            not isinstance(entry, dict)
            or not isinstance(entry.get("id"), str)
            or not entry["id"]
            or not isinstance(entry.get("title"), str)
            or not entry["title"]
        ):
            return None
        items.append((entry["id"][:200], entry["title"][:300]))
    return items


@bp.put("/api/known/course/<course_id>")
def sync_course(course_id: str) -> ResponseReturnValue:
    """Replace one course's synced check-offs wholesale.

    Args:
        course_id: The course's thread id.

    Returns:
        ``{items, courses}``; 400 when the body is malformed.
    """
    body = request.get_json(silent=True) or {}
    items = _course_items(body.get("items"))
    course_title = body.get("course_title")
    if items is None or not isinstance(course_title, str) or not course_title:
        return jsonify({"error": "Give course_title and items: [{id, title}]."}), 400
    store.replace_course(course_id, course_title[:300], items)
    return jsonify({"items": store.list_items(), "courses": store.courses()})


@bp.post("/api/known")
def add_known() -> ResponseReturnValue:
    """Add an item straight from the Memory page.

    Returns:
        The item as stored; 400 when no title is given.
    """
    body = request.get_json(silent=True) or {}
    title = body.get("title")
    if not isinstance(title, str) or not title.strip():
        return jsonify({"error": "Give a title."}), 400
    return jsonify(store.add_manual(title.strip()[:300]))


@bp.delete("/api/known/<item_id>")
def remove_known(item_id: str) -> ResponseReturnValue:
    """Remove one item, whatever its kind.

    Args:
        item_id: The item's id.

    Returns:
        204; 404 when no such item exists.
    """
    if not store.remove(item_id):
        return jsonify({"error": "No such item."}), 404
    return "", 204
