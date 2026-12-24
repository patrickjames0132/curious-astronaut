"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Nova keeps watch (v10.10.0): the inbox's routes. ``services/watch`` does the
work; Sentinel's check runs on a background thread, and the inbox polls.

GET    /api/watch              -> the findings, the unread count and the check's progress
POST   /api/watch/check        -> start a check of every watched exploration; 409 if one runs
POST   /api/watch/check/stop   -> stop the running check (within one call); 409 if none runs
POST   /api/watch/read         -> mark findings read: ``{ids?}``, every unread one without
DELETE /api/watch/items/<id>   -> dismiss a finding for good
POST   /api/watch/seen         -> the app is open: ``{welcome}``, Welcome back or null

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from flask import Blueprint, jsonify, request
from flask.typing import ResponseReturnValue

from ..services import watch
from ..services.watch import welcome
from ..storage import watch as store

bp = Blueprint("watch", __name__)


@bp.get("/api/watch")
def inbox() -> ResponseReturnValue:
    """The inbox.

    Returns:
        ``services.watch.status()`` as JSON.
    """
    return jsonify(watch.status())


@bp.post("/api/watch/check")
def check() -> ResponseReturnValue:
    """Start a check of every watched exploration ("Check now").

    Returns:
        202 with the inbox when it started; 409 with ``{error}`` when one is
        already running.
    """
    if not watch.start_check():
        return jsonify({"error": "Sentinel is already checking."}), 409
    return jsonify(watch.status()), 202


@bp.post("/api/watch/check/stop")
def stop() -> ResponseReturnValue:
    """Stop the running check: it ends within one provider or model call.

    Returns:
        202 with the inbox (``checking.stopping`` set); 409 with ``{error}``
        when no check is running.
    """
    if not watch.stop_check():
        return jsonify({"error": "Sentinel isn't checking."}), 409
    return jsonify(watch.status()), 202


@bp.post("/api/watch/read")
def read() -> ResponseReturnValue:
    """Mark findings read.

    Returns:
        ``{marked}``; 400 when ``ids`` isn't a list of strings.
    """
    body = request.get_json(silent=True) or {}
    ids = body.get("ids") if isinstance(body, dict) else None
    if ids is not None and not (isinstance(ids, list)
                                and all(isinstance(item, str) for item in ids)):
        return jsonify({"error": "ids must be a list of finding ids."}), 400
    if ids == []:
        return jsonify({"marked": 0})
    return jsonify({"marked": store.mark_read(ids)})


@bp.delete("/api/watch/items/<item_id>")
def dismiss(item_id: str) -> ResponseReturnValue:
    """Dismiss a finding: hidden, and never found again in its exploration.

    Args:
        item_id: The finding.

    Returns:
        204; 404 when there's no such finding.
    """
    if not store.dismiss(item_id):
        return jsonify({"error": "No such finding."}), 404
    return "", 204


@bp.post("/api/watch/seen")
def seen() -> ResponseReturnValue:
    """Record that the app is open; welcome a return after time away.

    Returns:
        ``{welcome}``: ``services.watch.welcome.build``'s, or null (the first
        time on record, a recent return, or nothing to say). With Sentinel's
        model set up, its recap is a model call, so this can take a few
        seconds.
    """
    return jsonify({"welcome": welcome.seen()})
