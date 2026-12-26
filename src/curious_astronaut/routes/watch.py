"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Nova keeps watch (v10.10.0): the inbox's routes. ``services/watch`` does the
work; Sentinel's check runs on a background thread, and the inbox polls.

GET    /api/watch              -> the findings, the unread count and the check's progress
POST   /api/watch/check        -> start a check of every watched exploration; 409 if one runs
POST   /api/watch/check/stop   -> stop the running check (within one call); 409 if none runs
POST   /api/watch/read         -> mark read: ``{ids?, briefings?}`` (findings, and issues as
                                  ``{exploration_id, period}``); neither, every one
POST   /api/watch/unread       -> mark unread again: ``{ids?, briefings?}`` (v10.23.0)
DELETE /api/watch/items/<id>   -> dismiss a finding for good
DELETE /api/watch/messages     -> delete messages ``{messages: [{exploration_id, period}]}``:
                                  hidden, findings and issue, not dismissed (v10.23.0)
POST   /api/watch/messages/restore -> bring deleted messages back (Undo), as above
POST   /api/watch/seen         -> the app is open: ``{welcome}``, Welcome back or null
GET    /api/watch/watching     -> the Watching tab: what's watched, pinned or not (v10.19.0)
POST   /api/watch/pins         -> pin ``{exploration_id, kind, ref?}`` for Sentinel: ``{pin, pins}``
DELETE /api/watch/pins         -> unpin the same: ``{pins}``; ``{all: true}`` takes every pin

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from flask import Blueprint, jsonify, request
from flask.typing import ResponseReturnValue

from ..services import watch
from ..services.watch import pins, welcome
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


def _strings(body: dict, key: str) -> tuple[bool, list[str] | None]:
    """A body's list of strings.

    Args:
        body: The request body.
        key: Its key.

    Returns:
        ``(ok, the list or None when absent)``; not ok when it isn't one.
    """
    value = body.get(key)
    if value is None:
        return True, None
    ok = isinstance(value, list) and all(isinstance(item, str) for item in value)
    return ok, value if ok else None


def _refs(body: dict, key: str) -> tuple[bool, list[tuple[str, str]] | None]:
    """A body's list of messages, each ``{exploration_id, period}``.

    Args:
        body: The request body.
        key: Its key.

    Returns:
        ``(ok, [(exploration_id, period)] or None when absent)``.
    """
    value = body.get(key)
    if value is None:
        return True, None
    if not isinstance(value, list):
        return False, None
    refs = []
    for each in value:
        if not (isinstance(each, dict) and isinstance(each.get("exploration_id"), str)
                and isinstance(each.get("period"), str)):
            return False, None
        refs.append((each["exploration_id"], each["period"]))
    return True, refs


def _marks() -> tuple[list[str] | None, list[tuple[str, str]] | None] | None:
    """A read or unread body: its findings and its issues.

    Returns:
        ``(ids, refs)``, either None when absent; None when malformed.
    """
    body = request.get_json(silent=True)
    body = body if isinstance(body, dict) else {}
    ids_ok, ids = _strings(body, "ids")
    refs_ok, refs = _refs(body, "briefings")
    return (ids, refs) if ids_ok and refs_ok else None


@bp.post("/api/watch/read")
def read() -> ResponseReturnValue:
    """Mark findings and issues read (an issue is unread until opened).

    Returns:
        ``{marked}``, the findings and issues that changed; 400 when ``ids``
        isn't a list of strings or ``briefings`` of ``{exploration_id, period}``.
    """
    asked = _marks()
    if asked is None:
        return jsonify({"error": "ids must be finding ids, briefings "
                                 "{exploration_id, period} each."}), 400
    ids, refs = asked
    if ids is None and refs is None:
        return jsonify({"marked": store.mark_read() + store.mark_issues(None)})
    return jsonify({"marked": (store.mark_read(ids) if ids else 0)
                    + (store.mark_issues(refs) if refs else 0)})


@bp.post("/api/watch/unread")
def unread() -> ResponseReturnValue:
    """Mark findings and issues unread again (Mark as unread, v10.23.0).

    Returns:
        ``{marked}``; 400 when malformed, as ``/read``.
    """
    asked = _marks()
    if asked is None:
        return jsonify({"error": "ids must be finding ids, briefings "
                                 "{exploration_id, period} each."}), 400
    ids, refs = asked
    return jsonify({"marked": store.mark_unread(ids or [])
                    + (store.mark_issues(refs, seen=False) if refs else 0)})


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


@bp.delete("/api/watch/messages")
def delete_messages() -> ResponseReturnValue:
    """Delete messages (a row's ⋯, or a selection's Delete; in place of Clear
    all): hidden, not dismissed, so Undo brings them back.

    Returns:
        ``{deleted}``, how many findings went; 400 when ``messages`` isn't
        a list of ``{exploration_id, period}``.
    """
    refs = _messages()
    if refs is None:
        return jsonify({"error": "Give messages: [{exploration_id, period}]."}), 400
    return jsonify({"deleted": store.delete_messages(refs)})


@bp.post("/api/watch/messages/restore")
def restore_messages() -> ResponseReturnValue:
    """Bring deleted messages back (the inbox's Undo).

    Returns:
        ``{restored}``, how many findings came back; 400 as Delete's.
    """
    refs = _messages()
    if refs is None:
        return jsonify({"error": "Give messages: [{exploration_id, period}]."}), 400
    return jsonify({"restored": store.delete_messages(refs, deleted=False)})


def _messages() -> list[tuple[str, str]] | None:
    """A body's ``messages``.

    Returns:
        ``[(exploration_id, period)]``; None when absent or malformed.
    """
    body = request.get_json(silent=True)
    ok, refs = _refs(body if isinstance(body, dict) else {}, "messages")
    return refs if ok else None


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


@bp.get("/api/watch/watching")
def watching() -> ResponseReturnValue:
    """The Watching tab.

    Returns:
        ``services.watch.watching()`` as JSON.
    """
    return jsonify(watch.watching())


def _pin_body() -> tuple[str, str, str] | None:
    """A pin's ``{exploration_id, kind, ref?}`` from the request.

    Returns:
        ``(exploration_id, kind, ref)``, or None when it's malformed.
    """
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return None
    exploration_id, kind, ref = body.get("exploration_id"), body.get("kind"), body.get("ref", "")
    if not (isinstance(exploration_id, str) and exploration_id and kind in pins.KINDS
            and isinstance(ref, str) and (kind == "exploration" or ref)):
        return None
    return exploration_id, kind, "" if kind == "exploration" else ref


def _all_pins() -> list[dict]:
    """Every pin as the rail marks it.

    Returns:
        ``[{exploration_id, kind, ref}]``.
    """
    return [{key: each[key] for key in ("exploration_id", "kind", "ref")}
            for each in store.pins()]


@bp.post("/api/watch/pins")
def pin() -> ResponseReturnValue:
    """Pin an exploration or a paper for Sentinel.

    Returns:
        ``{pin, pins}``; 400 when the body is malformed, 404 when what's
        named isn't there.
    """
    asked = _pin_body()
    if not asked:
        return jsonify({"error": "Give exploration_id, kind (exploration or paper) "
                                 "and, for a paper, ref."}), 400
    try:
        made = pins.pin(*asked)
    except pins.PinError as error:
        return jsonify({"error": str(error)}), 404
    return jsonify({"pin": made, "pins": _all_pins()})


@bp.delete("/api/watch/pins")
def unpin() -> ResponseReturnValue:
    """Take a pin away; with ``{all: true}``, every pin (Clear all).

    Returns:
        ``{pins}``; 400 when the body is malformed.
    """
    body = request.get_json(silent=True)
    if isinstance(body, dict) and body.get("all") is True:
        pins.clear()
        return jsonify({"pins": []})
    asked = _pin_body()
    if not asked:
        return jsonify({"error": "Give exploration_id, kind and, for a paper, ref."}), 400
    pins.unpin(*asked)
    return jsonify({"pins": _all_pins()})
