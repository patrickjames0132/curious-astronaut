"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The reader's skills for Nova: Markdown files in their own folder, each
saying how the reader wants Nova to work with them. ``services/skills/store``
does the work; these routes back the Skills modal.

GET    /api/skills                -> the folder and every skill in it
POST   /api/skills                -> add one from pasted or dropped Markdown
PUT    /api/skills/<id>           -> save a name and instructions; 409 if it changed on disk
POST   /api/skills/<id>/enabled   -> switch one on or off
DELETE /api/skills/<id>           -> move one to the system Trash

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from typing import Any

from flask import Blueprint, jsonify, request
from flask.typing import ResponseReturnValue

from ..services.skills import store
from ..services.skills.store import SkillError

bp = Blueprint("skills", __name__)


def _refusal(error: SkillError) -> ResponseReturnValue:
    """Map a refusal onto its status, with a message for the reader.

    Args:
        error: What the store refused.

    Returns:
        ``{error}`` with 404 (no such skill), 409 (changed on disk) or 400.
    """
    status = 404 if isinstance(error, store.NotFound) else 409 if isinstance(error, store.Conflict) else 400
    return jsonify({"error": str(error)}), status


def _body() -> dict[str, Any]:
    """The request's JSON object, or an empty one.

    Returns:
        The parsed body when it is a JSON object, else ``{}``.
    """
    payload = request.get_json(silent=True)
    return payload if isinstance(payload, dict) else {}


def _optional_text(payload: dict[str, Any], key: str) -> str | None:
    """A string field from the body, or None.

    Args:
        payload: The request body.
        key: The field.

    Returns:
        The value when it is a string, else None.
    """
    value = payload.get(key)
    return value if isinstance(value, str) else None


@bp.get("/api/skills")
def list_skills() -> ResponseReturnValue:
    """Every skill, and where they live.

    Returns:
        ``{folder, folder_path, max_chars, skills}``.
    """
    return jsonify(
        {
            "folder": store.display_root(),
            "folder_path": str(store.root()),
            "max_chars": store.MAX_BODY_CHARS,
            "skills": [skill.to_json() for skill in store.list_skills()],
        }
    )


@bp.post("/api/skills")
def create_skill() -> ResponseReturnValue:
    """Add a skill from Markdown the reader pasted or dropped in.

    Returns:
        The new skill with 201, or a refusal.
    """
    payload = _body()
    text = _optional_text(payload, "text")
    if text is None:
        return jsonify({"error": "Send the skill's Markdown as `text`."}), 400
    try:
        skill = store.create(text, name=_optional_text(payload, "name"), filename=_optional_text(payload, "filename"))
    except SkillError as error:
        return _refusal(error)
    return jsonify(skill.to_json()), 201


@bp.put("/api/skills/<skill_id>")
def update_skill(skill_id: str) -> ResponseReturnValue:
    """Save a skill's name and instructions.

    Args:
        skill_id: The skill's id.

    Returns:
        The saved skill, or a refusal.
    """
    payload = _body()
    name, body, version = (_optional_text(payload, key) for key in ("name", "body", "version"))
    if name is None or body is None or version is None:
        return jsonify({"error": "Send `name`, `body` and `version` as strings."}), 400
    try:
        return jsonify(store.update(skill_id, name=name, body=body, version=version).to_json())
    except SkillError as error:
        return _refusal(error)


@bp.post("/api/skills/<skill_id>/enabled")
def set_enabled(skill_id: str) -> ResponseReturnValue:
    """Switch a skill on or off.

    Args:
        skill_id: The skill's id.

    Returns:
        The skill, or a refusal.
    """
    enabled = _body().get("enabled")
    if not isinstance(enabled, bool):
        return jsonify({"error": "Send `enabled` as true or false."}), 400
    try:
        return jsonify(store.set_enabled(skill_id, enabled).to_json())
    except SkillError as error:
        return _refusal(error)


@bp.delete("/api/skills/<skill_id>")
def trash_skill(skill_id: str) -> ResponseReturnValue:
    """Move a skill to the system Trash.

    Args:
        skill_id: The skill's id.

    Returns:
        ``{ok: true}``, or a refusal.
    """
    try:
        store.trash(skill_id)
    except SkillError as error:
        return _refusal(error)
    return jsonify({"ok": True})
