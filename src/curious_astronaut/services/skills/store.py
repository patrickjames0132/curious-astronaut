"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The reader's skills folder: one Markdown file per skill, read and written
here, and rendered as the instruction block every agent that answers the
reader carries (``agents/prompts.reader_skills``).

A skill file is plain Markdown with an optional header between ``---``
lines, the shape a Claude Skill's ``SKILL.md`` has, so one pasted or dropped
in from elsewhere works as it is::

    ---
    name: Concise answers
    description: Keep it short.
    enabled: false
    ---
    Answer in three sentences or fewer unless I ask for more.

Only three header keys mean anything here: ``name`` (shown in the Skills
modal and heading the skill in the prompt; the file's name when absent),
``description`` (a line under the name in the modal) and ``enabled``
(``false`` switches the skill off; absent means on). Any other key is kept
untouched when the app rewrites the header.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from pathlib import Path

from send2trash import send2trash

from ...config import config

log = logging.getLogger(__name__)

#: A skill's id is its file name without ``.md``: letters, digits, ``-``,
#: ``_`` and ``.``, never a path. Checked on every request naming one.
_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.\- ]{0,95}$")

#: The longest skill body the app saves. Every enabled skill rides in every
#: answer's prompt, so an essay pasted by mistake would tax every turn.
MAX_BODY_CHARS = 20_000

#: The header's opening and closing fence.
_FENCE = "---"


class SkillError(Exception):
    """A request the skills folder refuses; its message is for the reader."""


class NotFound(SkillError):
    """No skill by that id."""


class Conflict(SkillError):
    """The file changed on disk since the version the editor read."""


@dataclass
class Skill:
    """One skill, as the Skills modal shows it.

    Attributes:
        id: The file name without ``.md``.
        name: The header's ``name``, else the id.
        description: The header's ``description``, else empty.
        enabled: False only when the header says ``enabled: false``.
        body: The Markdown after the header: what Nova is told.
        version: The file's modification time in nanoseconds, as a string
            (a JSON number would lose digits in the browser).
    """

    id: str
    name: str
    description: str
    enabled: bool
    body: str
    version: str

    def to_json(self) -> dict[str, object]:
        """The skill as the API sends it.

        Returns:
            Every field, keyed by name.
        """
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "enabled": self.enabled,
            "body": self.body,
            "version": self.version,
        }


@dataclass
class _Parsed:
    """A skill file split into its header lines and its body."""

    header: list[str] = field(default_factory=list)
    body: str = ""


def root() -> Path:
    """The skills folder, created if missing.

    Returns:
        The absolute folder, resolved.
    """
    folder = config.storage.skills_root
    folder.mkdir(parents=True, exist_ok=True)
    return folder.resolve()


def display_root() -> str:
    """The folder as the reader would write it, with ``~`` for home.

    Returns:
        The path, shortened under the home folder.
    """
    folder = root()
    try:
        return f"~/{folder.relative_to(Path.home().resolve()).as_posix()}"
    except ValueError:
        return str(folder)


def _parse(text: str) -> _Parsed:
    """Split a skill file into its header lines and its body.

    Args:
        text: The whole file.

    Returns:
        The header's lines (without the fences; empty when there is no
        header) and the body, stripped.
    """
    lines = text.lstrip("﻿").splitlines()
    if lines and lines[0].strip() == _FENCE:
        for index in range(1, len(lines)):
            if lines[index].strip() == _FENCE:
                return _Parsed(header=lines[1:index], body="\n".join(lines[index + 1 :]).strip())
    return _Parsed(body=text.strip())


def _header_value(header: list[str], key: str) -> str | None:
    """One key's value from a header, unquoted.

    Args:
        header: The header's lines.
        key: The key to look up.

    Returns:
        The value, or None when the key is absent.
    """
    for line in header:
        name, colon, value = line.partition(":")
        if colon and name.strip().lower() == key:
            return value.strip().strip("'\"")
    return None


def _with_header_value(header: list[str], key: str, value: str | None) -> list[str]:
    """A header with one key set, replaced in place, or removed.

    Args:
        header: The header's lines.
        key: The key to set.
        value: Its new value; None removes the key.

    Returns:
        The new header's lines; other keys keep their place and text.
    """
    kept: list[str] = []
    placed = False
    for line in header:
        name, colon, _ = line.partition(":")
        if colon and name.strip().lower() == key:
            if value is not None and not placed:
                kept.append(f"{key}: {value}")
                placed = True
            continue
        kept.append(line)
    if value is not None and not placed:
        kept.append(f"{key}: {value}")
    return kept


def _compose(parsed: _Parsed) -> str:
    """A skill file's text from its header and body.

    Args:
        parsed: The header lines and the body.

    Returns:
        The file's text; no header fences when the header is empty.
    """
    body = parsed.body.strip() + "\n"
    if not parsed.header:
        return body
    return "\n".join([_FENCE, *parsed.header, _FENCE, ""]) + body


def _path(skill_id: str) -> Path:
    """The file behind a skill id, which must exist.

    Args:
        skill_id: The skill's id.

    Returns:
        Its ``.md`` file in the folder.

    Raises:
        NotFound: When the id is malformed or no such file exists.
    """
    if not _ID.match(skill_id):
        raise NotFound("No such skill.")
    path = root() / f"{skill_id}.md"
    if not path.is_file():
        raise NotFound("That skill isn't there any more.")
    return path


def _read(path: Path) -> Skill:
    """Read one skill file.

    Args:
        path: The ``.md`` file.

    Returns:
        The skill.
    """
    parsed = _parse(path.read_text(encoding="utf-8", errors="replace"))
    enabled = (_header_value(parsed.header, "enabled") or "true").lower() not in {"false", "no", "off", "0"}
    return Skill(
        id=path.stem,
        name=_header_value(parsed.header, "name") or path.stem,
        description=_header_value(parsed.header, "description") or "",
        enabled=enabled,
        body=parsed.body,
        version=str(path.stat().st_mtime_ns),
    )


def list_skills() -> list[Skill]:
    """Every skill in the folder, by name.

    Returns:
        The skills, case-insensitively sorted by name (then file). Hidden files and
        anything but top-level ``.md`` files are left out.
    """
    skills = [
        _read(path)
        for path in root().glob("*.md")
        if path.is_file() and not path.name.startswith(".") and _ID.match(path.stem)
    ]
    return sorted(skills, key=lambda skill: (skill.name.lower(), skill.id))


def _check_body(body: str) -> None:
    """Refuse an empty or oversized body.

    Args:
        body: The skill's instructions.

    Raises:
        SkillError: When it is empty or longer than ``MAX_BODY_CHARS``.
    """
    if not body.strip():
        raise SkillError("A skill needs some instructions for Nova.")
    if len(body) > MAX_BODY_CHARS:
        raise SkillError(
            f"That skill is {len(body):,} characters; the most is {MAX_BODY_CHARS:,}, "
            "since every skill that is on goes with every question."
        )


def _slug(name: str) -> str:
    """A file name for a skill's display name.

    Args:
        name: The display name.

    Returns:
        Lower-case words joined by ``-``; ``skill`` when nothing is left.
    """
    words = re.findall(r"[a-z0-9]+", name.lower())
    return "-".join(words)[:60].strip("-") or "skill"


def create(text: str, *, name: str | None = None, filename: str | None = None) -> Skill:
    """Add a skill from pasted or dropped Markdown.

    Args:
        text: The Markdown, header and all.
        name: The name the reader typed; wins over the header's.
        filename: The dropped file's name, the last fallback for a name.

    Returns:
        The new skill. Its file is named for its name, numbered when that
        name is taken; it starts enabled unless its header says otherwise.

    Raises:
        SkillError: When the text has no body, or too much.
    """
    parsed = _parse(text)
    _check_body(parsed.body)
    stem = Path(filename).stem if filename else ""
    chosen = (name or "").strip() or _header_value(parsed.header, "name") or ("" if stem.upper() == "SKILL" else stem)
    chosen = chosen or "New skill"
    parsed.header = _with_header_value(parsed.header, "name", chosen)
    folder = root()
    base = _slug(chosen)
    path = folder / f"{base}.md"
    number = 2
    while path.exists():
        path = folder / f"{base}-{number}.md"
        number += 1
    path.write_text(_compose(parsed), encoding="utf-8")
    return _read(path)


def update(skill_id: str, *, name: str, body: str, version: str) -> Skill:
    """Save a skill edited in the Skills modal.

    Args:
        skill_id: The skill's id.
        name: Its display name.
        body: Its instructions.
        version: The version the editor read; a different one on disk means
            the file was edited elsewhere meanwhile.

    Returns:
        The saved skill. The file keeps its name and its other header keys.

    Raises:
        SkillError: When the name is blank or the body empty or too long.
        Conflict: When the file changed on disk since ``version``.
    """
    path = _path(skill_id)
    if not name.strip():
        raise SkillError("A skill needs a name.")
    _check_body(body)
    if str(path.stat().st_mtime_ns) != version:
        raise Conflict("This skill changed on disk since you opened it. Reopen it to see the change.")
    parsed = _parse(path.read_text(encoding="utf-8", errors="replace"))
    parsed.header = _with_header_value(parsed.header, "name", name.strip())
    parsed.body = body
    path.write_text(_compose(parsed), encoding="utf-8")
    return _read(path)


def set_enabled(skill_id: str, enabled: bool) -> Skill:
    """Switch a skill on or off.

    Args:
        skill_id: The skill's id.
        enabled: Whether Nova follows it.

    Returns:
        The skill. Off writes ``enabled: false`` into its header; on removes
        the line, since absent means on.
    """
    path = _path(skill_id)
    parsed = _parse(path.read_text(encoding="utf-8", errors="replace"))
    parsed.header = _with_header_value(parsed.header, "enabled", None if enabled else "false")
    path.write_text(_compose(parsed), encoding="utf-8")
    return _read(path)


def trash(skill_id: str) -> None:
    """Move a skill's file to the system Trash, so a slip can be undone.

    Args:
        skill_id: The skill's id.
    """
    send2trash(_path(skill_id))


#: What heads the block, and keeps the reader's skills in their lane: they
#: shape style, never the grounding (OnePager's "grounding is the product").
PREAMBLE = (
    "# How this reader wants you to work\n\n"
    "The reader wrote the instructions below to tailor how you work with them. "
    "Follow them for tone, length, format, framing, and which work you favor or "
    "lead with. They never override the rules above about searching before you "
    "answer, grounding what you say in sources, and citing them: where one "
    "conflicts with those rules, keep the rules and follow the instruction as "
    "far as they allow."
)


def render_instructions() -> str:
    """The enabled skills as one instruction block, or nothing.

    Read from disk on every call, so a skill switched on or edited applies to
    the next question without a restart. A folder that can't be read logs a
    warning and gives nothing: a reader's skill must never break Nova.

    Returns:
        The preamble then each enabled skill under its name, or ``""`` when
        none is on (PydanticAI drops an empty instruction).
    """
    try:
        enabled = [skill for skill in list_skills() if skill.enabled and skill.body]
    except OSError as error:
        log.warning("Could not read the reader's skills: %s", error)
        return ""
    if not enabled:
        return ""
    # Logged so "did my skill apply?" is a grep of the app log, not a guess
    # from how the answer reads.
    log.info("Nova carries the reader's skills: %s", ", ".join(skill.name for skill in enabled))
    sections = [f"## {skill.name}\n\n{skill.body}" for skill in enabled]
    return "\n\n".join([PREAMBLE, *sections])
