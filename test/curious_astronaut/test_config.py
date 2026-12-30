"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Config sanity: the example template, validation strictness, derived paths.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json

import pytest
from pydantic import ValidationError

from curious_astronaut.config import EXAMPLE_CONFIG_PATH, PROJECT_ROOT, Config, config


def example_config() -> dict:
    """A fresh, fully-valid config dict to mutate per test."""
    return json.loads((PROJECT_ROOT / "config.example.json").read_text())


def set_nested(cfg: dict, path: tuple, value: object) -> dict:
    """Set cfg[path[0]][path[1]]...[path[-1]] = value; returns cfg for chaining.

    Path elements can be dict keys or list indices (e.g. ("llm", "agents", 0, "model")).
    """
    node = cfg
    for key in path[:-1]:
        node = node[key]
    node[path[-1]] = value
    return cfg


def test_example_config_is_valid():
    """config.example.json must always parse — it's the template users copy."""
    Config.model_validate(example_config())


def test_db_paths_follow_data_dir(tmp_path, monkeypatch):
    """All three databases live under data_dir — one override moves them all."""
    monkeypatch.setattr(config.storage, "data_dir", tmp_path)
    assert config.storage.cache_db == tmp_path / "cache.db"
    assert config.storage.sources_db == tmp_path / "sources.db"
    assert config.storage.sessions_db == tmp_path / "sessions.db"


def test_ensure_dirs_creates_data_dir(tmp_path, monkeypatch):
    """A fresh checkout gets its data directory made on demand."""
    target = tmp_path / "nested" / "data"
    monkeypatch.setattr(config.storage, "data_dir", target)
    config.storage.ensure_dirs()
    assert target.is_dir()


def test_relative_data_dir_is_anchored_to_repo_root():
    """"data" in config.json means <repo>/data regardless of the cwd."""
    cfg = set_nested(example_config(), ("storage", "data_dir"), "data")
    loaded = Config.model_validate(cfg)
    assert loaded.storage.data_dir == PROJECT_ROOT / "data"


def test_unknown_keys_are_rejected():
    """A typo'd (or deleted — e.g. the retired count caps) key fails loudly
    instead of being silently ignored."""
    cfg = set_nested(example_config(), ("graph", "cache_ttll"), 10)
    with pytest.raises(ValidationError, match="cache_ttll"):
        Config.model_validate(cfg)


def test_legacy_budget_fields_must_go_through_extras():
    """Retired per-tool budgets (max_steps, etc.) aren't Agent fields anymore —
    extras is the only place unstructured settings can live."""
    cfg = set_nested(example_config(), ("llm", "agents", 0, "max_steps"), 12)
    with pytest.raises(ValidationError, match="max_steps"):
        Config.model_validate(cfg)


def test_agent_extras_are_typed_not_free_form():
    """extras stopped being a free-form escape hatch (v6.0.0): each agent's
    knobs are validated against its registered model, so junk is rejected at
    load instead of reaching the agent. See TestAgentExtras below."""
    cfg = set_nested(
        example_config(), ("llm", "agents", 0, "extras"), {"max_steps": 12, "nested": [1, 2]}
    )
    with pytest.raises(ValidationError):
        Config.model_validate(cfg)


def test_agents_list_cannot_be_empty():
    """An app with zero configured agents can't do anything — reject it."""
    cfg = example_config()
    cfg["llm"]["agents"] = []
    with pytest.raises(ValidationError, match="agents"):
        Config.model_validate(cfg)


def test_duplicate_agent_ids_are_rejected():
    """Other code looks agents up by id — a duplicate would be ambiguous."""
    cfg = example_config()
    cfg["llm"]["agents"].append(dict(cfg["llm"]["agents"][0]))
    with pytest.raises(ValidationError, match="duplicate agent id"):
        Config.model_validate(cfg)


def test_agent_model_requires_provider_prefix():
    """A bare model name (no '<provider>:' prefix) isn't a valid PydanticAI id."""
    cfg = set_nested(example_config(), ("llm", "agents", 0, "model"), "claude-sonnet-4-6")
    with pytest.raises(ValidationError, match="provider"):
        Config.model_validate(cfg)


def test_agent_provider_property_parses_the_prefix():
    """AgentConfig.provider is the vendor name before the colon in `model`."""
    loaded = Config.model_validate(example_config())
    assert loaded.llm.agents[0].provider == "anthropic"


def test_agent_provider_must_be_configured():
    """An agent naming a vendor with no `providers` entry fails at load, not at
    its first request."""
    # 'mistral' is deliberately a vendor Curious Astronaut has no block for — 'openai' used
    # to play this role and became real in v7.13.0.
    cfg = set_nested(
        example_config(), ("llm", "agents", 0, "model"), "mistral:mistral-large"
    )
    with pytest.raises(ValidationError, match="mistral"):
        Config.model_validate(cfg)


@pytest.mark.parametrize(
    ("path", "bad_value"),
    [
        (("server", "port"), 70000),  # not a TCP port
        (("providers", "s2", "timeout"), -5),  # negative timeout is nonsense
        (("llm", "agents", 0, "model"), ""),  # a blank model name can't be called
        (("llm", "agents", 0, "id"), ""),  # a blank id can't be looked up
    ],
)
def test_bad_values_are_rejected(path, bad_value):
    cfg = set_nested(example_config(), path, bad_value)
    with pytest.raises(ValidationError):
        Config.model_validate(cfg)


def test_overlap_must_be_smaller_than_chunk():
    """An overlap as big as the chunk would make chunking loop forever."""
    cfg = example_config()
    cfg["sources"]["chunking"]["overlap"] = cfg["sources"]["chunking"]["size"]
    with pytest.raises(ValidationError, match="overlap"):
        Config.model_validate(cfg)


def test_a_pre_strategies_chunking_block_still_loads():
    """A config.json from before chunking strategies says ``chars`` and has no
    strategy or unit: it loads as ``size`` with the old fixed-window defaults,
    rather than failing startup on an unknown key."""
    cfg = example_config()
    cfg["sources"]["chunking"] = {"chars": 700, "overlap": 100}
    chunking = Config.model_validate(cfg).sources.chunking
    assert (chunking.strategy, chunking.unit, chunking.size, chunking.overlap) == (
        "fixed", "characters", 700, 100,
    )


def test_an_old_embedding_dim_still_loads():
    """``embedding.dim`` was a setting until the vector size was read from the
    model; a config.json that still says it loads rather than failing startup."""
    cfg = example_config()
    cfg["sources"]["embedding"]["dim"] = 384
    embedding = Config.model_validate(cfg).sources.embedding
    assert not hasattr(embedding, "dim")


def test_a_config_from_before_figure_settings_still_loads():
    """v9.64.0 added ``sources.figures`` and the ``figure_scout`` agent; a
    config.json without either loads with the defaults instead of failing."""
    cfg = example_config()
    del cfg["sources"]["figures"]
    cfg["llm"]["agents"] = [agent for agent in cfg["llm"]["agents"] if agent["id"] != "figure_scout"]
    loaded = Config.model_validate(cfg)
    figures = loaded.sources.figures
    assert (figures.finder, figures.scan, figures.neighbor_pages) == ("vision", "lazy", 2)
    (finder,) = [agent for agent in loaded.llm.agents if agent.id == "figure_scout"]
    assert finder.model == "anthropic:claude-haiku-5-5"


def test_a_config_from_before_sentinel_watches_on_the_summarizers_model():
    """v10.10.0 added Sentinel; a config.json without its entry gets one on the
    summarizer's model, the cheap one it already trusts."""
    cfg = example_config()
    cfg["llm"]["agents"] = [agent for agent in cfg["llm"]["agents"] if agent["id"] != "sentinel"]
    for agent in cfg["llm"]["agents"]:
        if agent["id"] == "summarizer":
            agent["model"] = "openai:gpt-5.4-mini"
    loaded = Config.model_validate(cfg)
    (watcher,) = [agent for agent in loaded.llm.agents if agent.id == "sentinel"]
    assert watcher.model == "openai:gpt-5.4-mini"
    assert watcher.extras == {}


def test_a_config_from_before_the_briefer_writes_on_the_researchers_model():
    """v10.39.0 gave the briefer its own entry; it wrote on the researcher's."""
    cfg = example_config()
    cfg["llm"]["agents"] = [agent for agent in cfg["llm"]["agents"] if agent["id"] != "briefer"]
    for agent in cfg["llm"]["agents"]:
        if agent["id"] == "researcher":
            agent["model"] = "openai:gpt-5.4"
    (writer,) = [agent for agent in Config.model_validate(cfg).llm.agents if agent.id == "briefer"]
    assert writer.model == "openai:gpt-5.4" and writer.extras == {}


def test_a_config_from_before_the_ranker_gets_its_own_quick_model():
    """The ranker's entry doesn't take the tutor's model, which may be a slow one."""
    cfg = example_config()
    cfg["llm"]["agents"] = [agent for agent in cfg["llm"]["agents"] if agent["id"] != "ranker"]
    for agent in cfg["llm"]["agents"]:
        if agent["id"] == "tutor":
            agent["model"] = "google:gemini-4-neon"
    (ranker,) = [agent for agent in Config.model_validate(cfg).llm.agents if agent.id == "ranker"]
    assert ranker.model == "anthropic:claude-sonnet-5-6" and ranker.extras == {}


def test_a_config_from_before_the_visualizer_draws_visuals_on_the_tutors_model():
    """v10.1.0 split the visualizer off the tutor; a config.json without its
    entry gets one carrying the tutor's model, so visuals keep the model they
    had until the reader picks another."""
    cfg = example_config()
    cfg["llm"]["agents"] = [agent for agent in cfg["llm"]["agents"] if agent["id"] != "visualizer"]
    for agent in cfg["llm"]["agents"]:
        if agent["id"] == "tutor":
            agent["model"] = "anthropic:claude-opus-5-5"
    loaded = Config.model_validate(cfg)
    (visualizer,) = [agent for agent in loaded.llm.agents if agent.id == "visualizer"]
    assert (visualizer.model, visualizer.extras) == ("anthropic:claude-opus-5-5", {})


@pytest.mark.parametrize(
    ("field", "bad_value"),
    [("finder", "ocr"), ("scan", "never"), ("neighbor_pages", -1), ("neighbor_pages", 6)],
)
def test_figure_settings_are_checked(field, bad_value):
    cfg = example_config()
    cfg["sources"]["figures"][field] = bad_value
    with pytest.raises(ValidationError, match=field):
        Config.model_validate(cfg)


def test_missing_user_chosen_config_file_errors(tmp_path):
    """A sidecar-named file that doesn't exist is an error (only the DEFAULT
    config.json is auto-created from the example — see load_settings)."""
    from curious_astronaut.config import load_settings

    with pytest.raises(FileNotFoundError, match="nope.json"):
        load_settings(tmp_path / "nope.json")


class TestAgentExtras:
    """Agent knobs are typed (config.AGENT_EXTRAS), not a free-form dict —
    so a nonsensical value fails at load rather than reaching the agent."""

    def _with_extras(self, agent_id: str, extras: dict):
        """The example config with one agent's extras replaced."""
        cfg = example_config()
        for entry in cfg["llm"]["agents"]:
            if entry["id"] == agent_id:
                entry["extras"] = extras
        return cfg

    def test_omitted_knobs_take_their_defaults(self):
        loaded = Config.model_validate(self._with_extras("lecturer", {}))
        lecturer = next(entry for entry in loaded.llm.agents if entry.id == "lecturer")
        assert lecturer.extras == {
            "min_beats": 7,
            "max_beats": 12,
        }

    def test_the_summarizer_has_its_own_length_and_figures(self):
        """v10.38.0: never the tutor's, which it borrowed at first."""
        loaded = Config.model_validate(self._with_extras("summarizer", {}))
        entry = next(entry for entry in loaded.llm.agents if entry.id == "summarizer")
        assert entry.extras == {"summary_words": 800, "figures": 3}
        with pytest.raises(ValidationError, match="figures"):
            Config.model_validate(self._with_extras("summarizer", {"figures": 7}))

    def test_negative_knob_is_rejected(self):
        with pytest.raises(ValidationError, match="min_beats"):
            Config.model_validate(self._with_extras("lecturer", {"min_beats": -1}))

    def test_zero_is_rejected_where_it_makes_no_sense(self):
        with pytest.raises(ValidationError, match="max_steps"):
            Config.model_validate(self._with_extras("researcher", {"max_steps": 0}))

    def test_disabling_a_budget_with_zero_is_allowed(self):
        """0 figures means "no inline figures" — legitimate, unlike 0 steps."""
        loaded = Config.model_validate(self._with_extras("researcher", {"figures": 0}))
        researcher = next(entry for entry in loaded.llm.agents if entry.id == "researcher")
        assert researcher.extras["figures"] == 0

    def test_beat_bounds_must_be_ordered(self):
        with pytest.raises(ValidationError, match="min_beats"):
            Config.model_validate(
                self._with_extras("lecturer", {"min_beats": 9, "max_beats": 4})
            )

    def test_unknown_knob_is_rejected(self):
        with pytest.raises(ValidationError, match="beat_count"):
            Config.model_validate(self._with_extras("lecturer", {"beat_count": 5}))

    def test_knobs_on_an_agent_that_has_none_are_rejected(self):
        with pytest.raises(ValidationError, match="no tunable knobs"):
            Config.model_validate(self._with_extras("visualizer", {"max_steps": 3}))


class TestMissingAgentsFromTemplate:
    """An install's config.json predates agents added later (the tutor,
    v8.14.0): loading fills them in from the template, on the user's tier."""

    def _without_tutor(self, tmp_path, model: str):
        """Write a config lacking the tutor, its whole crew on ``model``."""
        cfg = example_config()
        cfg["llm"]["agents"] = [entry for entry in cfg["llm"]["agents"] if entry["id"] != "tutor"]
        for entry in cfg["llm"]["agents"]:
            if entry["id"] == "lecturer":
                entry["model"] = model
        path = tmp_path / "user-config.json"
        path.write_text(json.dumps(cfg))
        return path

    def test_tutor_is_added_on_the_lecturers_model(self, tmp_path):
        from curious_astronaut.config import load_settings

        loaded = load_settings(self._without_tutor(tmp_path, "anthropic:claude-opus-4-1"))
        tutor = next(entry for entry in loaded.llm.agents if entry.id == "tutor")
        # The template gives the tutor the lecturer's model, so it follows the
        # user's choice for that tier rather than the template's default.
        assert tutor.model == "anthropic:claude-opus-4-1"
        assert tutor.extras == {
            "children": 6,
            "lesson_words": 350,
            "images": 3,
            "min_images": 2,
            "image_searches": 4,
        }

    def test_the_file_itself_is_not_rewritten(self, tmp_path):
        from curious_astronaut.config import load_settings

        path = self._without_tutor(tmp_path, "anthropic:claude-sonnet-4-6")
        before = path.read_text()
        load_settings(path)
        assert path.read_text() == before

    def test_an_agent_already_present_is_left_alone(self, tmp_path):
        from curious_astronaut.config import load_settings

        cfg = example_config()
        for entry in cfg["llm"]["agents"]:
            if entry["id"] == "tutor":
                entry["extras"] = {"children": 3, "lesson_words": 200}
        path = tmp_path / "user-config.json"
        path.write_text(json.dumps(cfg))
        loaded = load_settings(path)
        tutors = [entry for entry in loaded.llm.agents if entry.id == "tutor"]
        assert len(tutors) == 1
        assert tutors[0].extras == {
            "children": 3,
            "lesson_words": 200,
            "images": 3,
            "min_images": 2,
            "image_searches": 4,
        }


@pytest.mark.parametrize(("key", "configured"), [("", False), ("sk-ant-...", False), ("sk-ant-real", True)])
def test_the_old_template_placeholder_is_not_an_anthropic_key(key, configured):
    """Every install before v9.45.0 copied ``"sk-ant-..."`` from the template,
    and counting it as a key told a fresh install Nova was set up."""
    from curious_astronaut.config import AnthropicConfig

    assert AnthropicConfig(api_key=key).configured is configured


def test_the_template_ships_no_ai_key():
    """A fresh install starts keyless, so its first run offers the setup."""
    template = json.loads(EXAMPLE_CONFIG_PATH.read_text(encoding="utf-8"))
    for block in template["llm"]["providers"].values():
        assert all(value == "" for value in block.values())


def test_lookout_checks_daily_weekly_fortnightly_or_never():
    """v10.14.0's schedule: every_days is one of four choices, 7 by default."""
    cfg = example_config()
    del cfg["lookout"]["every_days"]
    assert Config.model_validate(cfg).lookout.every_days == 7
    cfg["lookout"]["every_days"] = 3
    with pytest.raises(ValidationError):
        Config.model_validate(cfg)


def test_a_config_without_lookout_gets_its_defaults():
    """The section is new in v10.29.0; the template ships the same defaults."""
    cfg = example_config()
    template = Config.model_validate(cfg).lookout
    del cfg["lookout"]
    assert Config.model_validate(cfg).lookout == template
    assert template.sound is False


def test_lookouts_settings_are_refused_in_sentinels_extras():
    """They moved to their own section in v10.29.0, with no migration: a file
    still holding them says so at startup rather than ignoring them."""
    cfg = example_config()
    (entry,) = [agent for agent in cfg["llm"]["agents"] if agent["id"] == "sentinel"]
    entry["extras"] = {"every_days": 1}
    with pytest.raises(ValidationError, match="every_days"):
        Config.model_validate(cfg)
