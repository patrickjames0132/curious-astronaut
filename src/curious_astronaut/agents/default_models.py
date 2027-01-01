"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Which model each agent gets from Settings' Apply Default Models and the
first-run setup (Patrick's list, 2026-12-31).

An agent has a **tier** and a vendor has a **line** of models for each tier
("sonnet", "helium", "terra"). What is stored is the line, never a version:
the newest one the key lists is picked when the button is pressed, so a new
release needs no change here. Until this table the picks were guessed from
the listing's order, which put a whole crew on ``gpt-6.3-astra-healthcare``.

Ollama has no lines, only what the reader has pulled, so it goes by size.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import re
from typing import Literal

Tier = Literal["top", "middle", "light"]

#: Each agent's tier. The tutor stays in the middle though lessons are long
#: (Patrick): a course has far more of them than a chat has questions. A test
#: holds this to the agents the config template names.
AGENT_TIERS: dict[str, Tier] = {
    "researcher": "top",
    "visualizer": "top",
    "tutor": "middle",
    "lecturer": "middle",
    "ranker": "middle",
    "sentinel": "middle",
    "briefer": "middle",
    "summarizer": "light",
    "paper_scout": "light",
    "web_scout": "light",
    "figure_scout": "light",
}

#: Each vendor's id prefix and its lines per tier, the first one listed
#: winning. "flash" is what Helium replaced, for a key without it.
VENDOR_LINES: dict[str, tuple[str, dict[Tier, tuple[str, ...]]]] = {
    "anthropic": ("claude", {"top": ("opus",), "middle": ("sonnet",), "light": ("haiku",)}),
    "google": (
        "gemini",
        {"top": ("neon",), "middle": ("helium", "flash"), "light": ("flash-lite",)},
    ),
    "openai": ("gpt", {"top": ("sol",), "middle": ("terra",), "light": ("luna",)}),
}

#: Where a tier looks when the key lists none of its own line: down first,
#: then up, so a missing model costs less rather than more where it can.
_FALLBACK: dict[Tier, tuple[Tier, ...]] = {
    "top": ("top", "middle", "light"),
    "middle": ("middle", "light", "top"),
    "light": ("light", "middle", "top"),
}

#: Ollama tags carry their parameter count (``qwen3:8b``, ``llama3.2:1b``),
#: the only size a local listing offers.
_OLLAMA_PARAMS = re.compile(r":(\d+(?:\.\d+)?)b\b")

#: A dated snapshot's suffix (``-20251101``, ``-2026-03-17``).
_SNAPSHOT = r"(?:-\d{8}|-\d{4}-\d{2}-\d{2})?"


def newest(prefix: str, line: str, ids: list[str]) -> str | None:
    """The newest model of one line in a listing.

    The version is read as numbers, on either side of the line's name
    (``gpt-6.2-sol``, ``claude-opus-5-6``), so 6.10 beats 6.9. An id without
    one (``gemini-helium``, ``gemini-flash-latest``) is the vendor's own
    pointer to the newest, so it wins. Anything else after the name makes it
    another model (``gpt-6.2-sol-healthcare``, ``-preview``) and is skipped.

    Args:
        prefix: The vendor's id prefix, e.g. ``"gpt"``.
        line: The line's name, e.g. ``"sol"``.
        ids: The vendor's model ids, in any order.

    Returns:
        The id, or None when the line isn't listed.
    """
    version = r"\d+(?:[.-]\d+)?"
    shape = re.compile(
        rf"{prefix}-(?:(?P<before>{version})-)?{re.escape(line)}"
        rf"(?:-(?P<after>\d{{1,3}}(?:[.-]\d{{1,3}})?))?{_SNAPSHOT}(?:-latest)?"
    )
    found: list[tuple[tuple[float, ...], int, str]] = []
    for name in ids:
        if match := shape.fullmatch(name):
            number = match["before"] or match["after"]
            parts = tuple(float(part) for part in re.split(r"[.-]", number)) if number else ()
            # The undated id over its own snapshot: the shorter of the two.
            found.append((parts or (float("inf"),), -len(name), name))
    return max(found)[2] if found else None


def default_models(
    vendor: str, ids: list[str], refused: frozenset[str] = frozenset()
) -> dict[str, str]:
    """The model each agent gets on one vendor.

    Args:
        vendor: The vendor key.
        ids: The model ids its key lists.
        refused: Ids the key lists but can't call, to pick around.

    Returns:
        ``{agent id: model id}`` for every agent, or an empty dict when there
        is nothing to pick from.
    """
    usable = [name for name in ids if name not in refused]
    if not usable:
        return {}
    picks: dict[Tier, str] = {}
    if vendor == "ollama":
        sized = [
            (float(found.group(1)), name)
            for name in usable
            if (found := _OLLAMA_PARAMS.search(name))
        ]
        if sized:
            largest, smallest = max(sized)[1], min(sized)[1]
            picks = {"top": largest, "middle": largest, "light": smallest}
    elif vendor in VENDOR_LINES:
        prefix, lines = VENDOR_LINES[vendor]
        for tier, names in lines.items():
            for line in names:
                if name := newest(prefix, line, usable):
                    picks[tier] = name
                    break
    # An OpenAI-compatible server lists none of OpenAI's lines: its first.
    return {
        agent: next((picks[near] for near in _FALLBACK[tier] if near in picks), usable[0])
        for agent, tier in AGENT_TIERS.items()
    }
