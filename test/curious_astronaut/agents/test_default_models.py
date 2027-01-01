"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Apply Default Models' table: every agent in it, and the newest of each line picked.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

import json

import pytest

from curious_astronaut.agents.default_models import AGENT_TIERS, default_models, newest
from curious_astronaut.config import EXAMPLE_CONFIG_PATH


def test_every_agent_has_a_tier():
    template = json.loads(EXAMPLE_CONFIG_PATH.read_text(encoding="utf-8"))
    assert set(AGENT_TIERS) == {entry["id"] for entry in template["llm"]["agents"]}


def test_the_template_starts_on_the_same_picks():
    """A fresh install matches what the button would give it."""
    agents = json.loads(EXAMPLE_CONFIG_PATH.read_text(encoding="utf-8"))["llm"]["agents"]
    models = {entry["id"]: entry["model"].removeprefix("anthropic:") for entry in agents}
    assert models == default_models("anthropic", sorted(set(models.values())))


@pytest.mark.parametrize(
    ("prefix", "line", "ids", "expected"),
    [
        # Skips the variants, and never counts on the listing's order.
        ("gpt", "sol", ["gpt-6.2-sol-healthcare", "gpt-6-sol", "gpt-6.2-sol"], "gpt-6.2-sol"),
        ("gpt", "sol", ["gpt-6.9-sol", "gpt-6.10-sol"], "gpt-6.10-sol"),
        ("claude", "opus", ["claude-opus-4-5-20251101", "claude-opus-5", "claude-opus-5-6"],
         "claude-opus-5-6"),
        # A snapshot's date isn't a version, and its undated id is preferred.
        ("claude", "opus", ["claude-opus-4-20250514", "claude-opus-4-1"], "claude-opus-4-1"),
        ("claude", "haiku", ["claude-haiku-5-5-20260901", "claude-haiku-5-5"], "claude-haiku-5-5"),
        # No version: the vendor's own pointer to the newest.
        ("gemini", "helium", ["gemini-4-helium", "gemini-helium"], "gemini-helium"),
        ("gemini", "flash", ["gemini-3.5-flash-lite", "gemini-3.8-flash"], "gemini-3.8-flash"),
        ("gemini", "flash", ["gemini-omni-flash-preview", "gemini-omni-1.2-flash"], None),
    ],
)
def test_newest_of_a_line(prefix, line, ids, expected):
    assert newest(prefix, line, ids) == expected


def test_the_three_tiers():
    ids = ["claude-fable-5-2", "claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6"]
    picks = default_models("anthropic", ids)
    assert picks["researcher"] == picks["visualizer"] == "claude-opus-5-6"
    assert {picks[agent] for agent in ("tutor", "lecturer", "ranker", "sentinel", "briefer")} == {
        "claude-sonnet-5-6"
    }
    assert picks["summarizer"] == picks["figure_scout"] == "claude-haiku-5-5"


def test_a_missing_line_steps_down_then_up():
    picks = default_models("openai", ["gpt-6.1-terra"])
    assert set(picks.values()) == {"gpt-6.1-terra"}
    picks = default_models("openai", ["gpt-6.2-sol", "gpt-6-luna"])
    assert picks["tutor"] == "gpt-6-luna"


def test_ollama_goes_by_size_and_an_unknown_listing_by_its_first():
    picks = default_models("ollama", ["qwen3:8b", "llama3.2:1b", "qwen3:32b"])
    assert (picks["researcher"], picks["tutor"], picks["summarizer"]) == (
        "qwen3:32b", "qwen3:32b", "llama3.2:1b",
    )
    assert set(default_models("openai", ["gpt-oss-big", "gpt-oss-small"]).values()) == {"gpt-oss-big"}
    assert default_models("anthropic", []) == {}
