"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The settings routes: read the active config file, write it back validated,
and repoint the app at a different file — the settings modal's backend.

Every test runs against a temp config file (the module-level ``CONFIG_PATH`` /
``CONFIG_LOCATION_FILE`` are monkeypatched into ``tmp_path``), and the shared
``config`` object's fields are snapshotted and restored around each test —
``reload_config`` mutates it in place, which would otherwise bleed one test's
written values into the next (and clobber ``_isolate``'s temp ``data_dir``).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from curious_astronaut import config as config_module
from curious_astronaut.config import PROJECT_ROOT, Config, config
from curious_astronaut.storage import cache


def example_payload(tmp_path: Path) -> dict:
    """The tracked example config as a dict, storage isolated into ``tmp_path``.

    Args:
        tmp_path: The test's temp dir — ``data_dir`` is pointed inside it so a
            reload can't aim the app at the real ``data/``.

    Returns:
        A complete, valid config payload.
    """
    payload = json.loads((PROJECT_ROOT / "config.example.json").read_text())
    payload["storage"]["data_dir"] = str(tmp_path / "data")
    return payload


@pytest.fixture(autouse=True)
def _config_file(monkeypatch, tmp_path):
    """A temp active config file, and restoration of the shared ``config``.

    Yields:
        The temp config file's path (the active config for the test).
    """
    snapshot = {name: getattr(config, name) for name in Config.model_fields}
    config_path = tmp_path / "config.json"
    config_path.write_text(json.dumps(example_payload(tmp_path)) + "\n")
    monkeypatch.setattr(config_module, "CONFIG_PATH", config_path)
    monkeypatch.setattr(config_module, "CONFIG_LOCATION_FILE", tmp_path / ".config-location")
    yield config_path
    for name, value in snapshot.items():
        setattr(config, name, value)


def test_get_returns_path_and_raw_file(client, _config_file):
    response = client.get("/api/settings")
    assert response.status_code == 200
    assert response.json["path"] == str(_config_file)
    assert response.json["config"]["graph"] == {"cache_ttl": 86400}


def test_an_old_chunking_block_is_shown_and_saved_in_its_new_shape(client, _config_file):
    """A file from before chunking strategies (``chars``, no strategy/unit)
    reaches the modal upgraded, and a save of that draft writes the new shape."""
    payload = json.loads(_config_file.read_text())
    payload["sources"]["chunking"] = {"chars": 700, "overlap": 100}
    _config_file.write_text(json.dumps(payload))
    chunking = client.get("/api/settings").json["config"]["sources"]["chunking"]
    assert chunking == {"strategy": "fixed", "unit": "characters", "size": 700, "overlap": 100}

    payload["sources"]["chunking"] = {**chunking, "chars": 700, "strategy": "section"}
    assert client.put("/api/settings", json={"config": payload}).status_code == 200
    assert config.sources.chunking.strategy == "section"


def test_an_old_embedding_dim_is_dropped_from_the_draft(client, _config_file):
    """The vector size comes from the model now: a file that still says
    ``embedding.dim`` reaches the modal without it, so a save leaves it out."""
    payload = json.loads(_config_file.read_text())
    payload["sources"]["embedding"]["dim"] = 384
    _config_file.write_text(json.dumps(payload))
    draft = client.get("/api/settings").json["config"]
    assert "dim" not in draft["sources"]["embedding"]
    assert client.put("/api/settings", json={"config": draft}).status_code == 200
    assert "dim" not in json.loads(_config_file.read_text())["sources"]["embedding"]


def test_a_config_from_before_figure_settings_shows_them(client, _config_file):
    """A file without ``sources.figures`` or the ``figure_scout`` agent reaches
    the modal with both filled in (Library → Figures renders them), and saving
    that draft writes them out (v9.64.0)."""
    payload = json.loads(_config_file.read_text())
    del payload["sources"]["figures"]
    payload["llm"]["agents"] = [
        agent for agent in payload["llm"]["agents"] if agent["id"] != "figure_scout"
    ]
    _config_file.write_text(json.dumps(payload))
    draft = client.get("/api/settings").json["config"]
    assert draft["sources"]["figures"] == {"finder": "vision", "scan": "lazy", "neighbor_pages": 2}
    assert [agent for agent in draft["llm"]["agents"] if agent["id"] == "figure_scout"] == [
        {"id": "figure_scout", "model": "anthropic:claude-haiku-5-5", "extras": {}}
    ]
    assert client.put("/api/settings", json={"config": draft}).status_code == 200
    written = json.loads(_config_file.read_text())
    assert written["sources"]["figures"]["scan"] == "lazy"


def test_put_writes_the_file_and_applies_live(client, _config_file):
    payload = json.loads(_config_file.read_text())
    payload["graph"]["cache_ttl"] = 123
    payload["providers"]["default_provider"] = "openalex"
    response = client.put("/api/settings", json={"config": payload})
    assert response.status_code == 200
    # The file was rewritten...
    assert json.loads(_config_file.read_text())["graph"]["cache_ttl"] == 123
    # ...and the running app sees the new values without a restart.
    assert config.graph.cache_ttl == 123
    assert config.providers.default_provider == "openalex"


def test_put_invalid_config_writes_nothing(client, _config_file):
    """A rejected save reports the offending field by path, and touches nothing."""
    before = _config_file.read_text()
    payload = json.loads(before)
    payload["graph"]["cache_ttl"] = -5  # NonNegativeInt says no
    response = client.put("/api/settings", json={"config": payload})
    assert response.status_code == 400
    assert response.json["error"] == "1 invalid setting"
    assert response.json["fields"][0]["path"] == "graph.cache_ttl"
    assert "greater than or equal to 0" in response.json["fields"][0]["message"]
    assert _config_file.read_text() == before  # untouched
    assert config.graph.cache_ttl != -5


def test_put_reports_every_invalid_field(client, _config_file):
    """Several bad values come back as several entries, not one blob."""
    payload = json.loads(_config_file.read_text())
    payload["graph"]["cache_ttl"] = -5
    payload["providers"]["s2"]["timeout"] = 0  # PositiveInt says no
    response = client.put("/api/settings", json={"config": payload})
    assert response.status_code == 400
    assert response.json["error"] == "2 invalid settings"
    assert {field["path"] for field in response.json["fields"]} == {
        "graph.cache_ttl",
        "providers.s2.timeout",
    }


def test_put_unknown_key_is_rejected_with_its_name(client, _config_file):
    payload = json.loads(_config_file.read_text())
    payload["graph"]["cache_ttll"] = 1
    response = client.put("/api/settings", json={"config": payload})
    assert response.status_code == 400
    assert response.json["fields"][0]["path"] == "graph.cache_ttll"


def test_put_rejects_a_nonsensical_agent_knob(client, _config_file):
    """Agent extras are typed now: a negative beat count is caught at save,
    where it used to sail through (extras was a free-form dict)."""
    payload = json.loads(_config_file.read_text())
    lecturer = next(entry for entry in payload["llm"]["agents"] if entry["id"] == "lecturer")
    lecturer["extras"]["min_beats"] = -1
    response = client.put("/api/settings", json={"config": payload})
    assert response.status_code == 400
    field = response.json["fields"][0]
    assert field["path"].endswith(".extras")
    assert "min_beats" in field["message"]


def test_put_malformed_body_is_a_400(client, _config_file):
    assert client.put("/api/settings", json={"nope": 1}).status_code == 400
    assert client.put("/api/settings", data="not json").status_code == 400


def test_location_switch_and_clear(client, _config_file, tmp_path):
    other = tmp_path / "elsewhere" / "config.json"
    other.parent.mkdir()
    payload = example_payload(tmp_path)
    payload["graph"]["cache_ttl"] = 777
    other.write_text(json.dumps(payload) + "\n")

    response = client.put("/api/settings/location", json={"path": str(other)})
    assert response.status_code == 200
    assert response.json["path"] == str(other)
    assert config.graph.cache_ttl == 777  # switched live

    # Clearing the location returns to the default config file.
    response = client.put("/api/settings/location", json={"path": ""})
    assert response.status_code == 200
    assert response.json["path"] == str(_config_file)
    assert config.graph.cache_ttl == 86400


def test_write_uses_the_templates_key_order(client, _config_file):
    """Saves are structurally stable: whatever order the browser's JSON
    carries, the file is written in the example template's canonical order."""
    payload = json.loads(_config_file.read_text())
    scrambled = dict(reversed(list(payload.items())))  # e.g. llm first, storage last
    response = client.put("/api/settings", json={"config": scrambled})
    assert response.status_code == 200
    template_order = list(json.loads((PROJECT_ROOT / "config.example.json").read_text()))
    assert list(json.loads(_config_file.read_text())) == template_order


def test_missing_default_config_is_created_from_example(client, _config_file):
    """A fresh checkout: no config.json yet — the first GET creates it from
    the tracked example instead of erroring."""
    _config_file.unlink()
    response = client.get("/api/settings")
    assert response.status_code == 200
    assert _config_file.exists()
    example = json.loads((PROJECT_ROOT / "config.example.json").read_text())
    assert response.json["config"]["providers"]["default_provider"] == (
        example["providers"]["default_provider"]
    )


def test_pick_returns_the_native_choosers_answer(client, _config_file, monkeypatch):
    """The pick endpoint relays the OS dialog's choice (mocked — no real GUI)."""
    from curious_astronaut.routes import settings as settings_routes

    monkeypatch.setattr(settings_routes, "_native_pick", lambda: "/somewhere/config.json")
    assert client.post("/api/settings/pick").json == {"path": "/somewhere/config.json"}
    monkeypatch.setattr(settings_routes, "_native_pick", lambda: None)
    assert client.post("/api/settings/pick").json == {"path": None}


def test_location_rejects_missing_or_invalid_targets(client, _config_file, tmp_path):
    response = client.put("/api/settings/location", json={"path": str(tmp_path / "ghost.json")})
    assert response.status_code == 400 and "not found" in response.json["error"]

    broken = tmp_path / "broken.json"
    broken.write_text('{"graph": {}}')
    response = client.put("/api/settings/location", json={"path": str(broken)})
    assert response.status_code == 400
    # Neither attempt switched the app away from the test's config file.
    assert client.get("/api/settings").json["path"] == str(_config_file)


def _only_vendor(monkeypatch, vendor: str) -> None:
    """Blank every LLM vendor but one, so a listing assertion is unambiguous."""
    providers = config.llm.providers
    for name in ("anthropic", "openai", "google"):
        monkeypatch.setattr(getattr(providers, name), "api_key", "")
    monkeypatch.setattr(providers.ollama, "base_url", "")
    if vendor == "ollama":
        monkeypatch.setattr(providers.ollama, "base_url", "http://localhost:11434/v1")
    else:
        monkeypatch.setattr(getattr(providers, vendor), "api_key", "sk-test")


def test_models_endpoint_relays_the_sdk_listing(client, _config_file, monkeypatch):
    """With a key configured, the endpoint relays the (stubbed) Models API."""
    from curious_astronaut.routes import settings as settings_routes

    _only_vendor(monkeypatch, "anthropic")
    monkeypatch.setattr(
        settings_routes, "_fetch_anthropic_models",
        lambda api_key: ["claude-opus-4-8", "claude-sonnet-5"],
    )
    payload = client.get("/api/settings/models").json
    assert payload["models"] == {"anthropic": ["claude-opus-4-8", "claude-sonnet-5"]}
    assert payload["vendors"] == ["anthropic"]


def test_models_endpoint_empty_without_a_key(client, _config_file, monkeypatch):
    """Keyless: nothing configured, so nothing to list and nothing to offer."""
    providers = config.llm.providers
    for name in ("anthropic", "openai", "google"):
        monkeypatch.setattr(getattr(providers, name), "api_key", "")
    monkeypatch.setattr(providers.ollama, "base_url", "")
    payload = client.get("/api/settings/models").json
    assert payload["models"] == {}
    assert payload["vendors"] == []
    # `known` still lists everything — the modal has to offer the free vendors
    # to exactly this user, who has configured none of them.
    assert "ollama" in payload["known"]


def test_models_endpoint_degrades_on_failure(client, _config_file, monkeypatch):
    """A Models API failure degrades to empty rather than erroring the modal.

    The vendor still appears in `vendors` — it IS configured, it just could not
    be listed, and dropping it would wrongly tell the modal it is unusable.
    """
    from curious_astronaut.routes import settings as settings_routes

    def boom(api_key):
        raise RuntimeError("network down")

    _only_vendor(monkeypatch, "anthropic")
    monkeypatch.setattr(settings_routes, "_fetch_anthropic_models", boom)
    monkeypatch.setitem(settings_routes.KNOWN_MODELS, "anthropic", [])
    payload = client.get("/api/settings/models").json
    assert payload["models"] == {"anthropic": []}
    assert payload["vendors"] == ["anthropic"]


def test_models_endpoint_lists_a_local_ollama_server(client, _config_file, monkeypatch):
    """Ollama's listing is the honest one: what this machine has actually pulled."""
    from curious_astronaut.routes import settings as settings_routes

    _only_vendor(monkeypatch, "ollama")
    monkeypatch.setattr(
        settings_routes, "_fetch_ollama_models", lambda base_url: ["qwen3:8b"]
    )
    payload = client.get("/api/settings/models").json
    assert payload["models"] == {"ollama": ["qwen3:8b"]}
    assert payload["vendors"] == ["ollama"]


def test_models_endpoint_fetches_google_live(client, _config_file, monkeypatch):
    """Every vendor is listed live now — the curated list is only a fallback.

    It was the primary source for Google until v7.14.0, and that is how it
    failed: the shipped list named the 2.5-era Gemini models and went 404 when
    Google retired them.
    """
    from curious_astronaut.routes import settings as settings_routes

    _only_vendor(monkeypatch, "google")
    monkeypatch.setattr(
        settings_routes, "_fetch_google_models", lambda api_key: ["gemini-flash-latest"]
    )
    payload = client.get("/api/settings/models").json
    assert payload["models"]["google"] == ["gemini-flash-latest"]


def test_a_failed_listing_falls_back_to_the_curated_names(client, _config_file, monkeypatch):
    """An offline machine still gets something to pick from."""
    from curious_astronaut.routes import settings as settings_routes

    def boom(api_key):
        raise RuntimeError("no network")

    _only_vendor(monkeypatch, "google")
    monkeypatch.setattr(settings_routes, "_fetch_google_models", boom)
    payload = client.get("/api/settings/models").json
    assert payload["models"]["google"] == settings_routes.KNOWN_MODELS["google"]


def test_a_listing_is_filtered_to_models_that_could_run_an_agent():
    """The listing carries the whole key's reach, most of which cannot chat.

    An allowlist, so a family nobody here has heard of is hidden rather than
    offered — a missing suggestion costs keystrokes, a suggestion that cannot
    run an agent costs a failed lecture.
    """
    from curious_astronaut.routes import settings as settings_routes

    kept = settings_routes._chat_models(
        "openai",
        ["whisper-1", "sora-2", "gpt-5.5", "o3", "gpt-4o-audio-preview", "text-embedding-3"],
    )
    # gpt- leads o-, whatever order they arrived in: reverse-alphabetical alone
    # buried every gpt- model under the reasoning line.
    assert kept == ["gpt-5.5", "o3"]

    google = settings_routes._chat_models(
        "google", ["gemini-flash-latest", "nano-banana-pro-preview", "gemini-3.1-flash-tts-preview"]
    )
    assert google == ["gemini-flash-latest"]


def test_an_unknown_vendor_listing_is_left_alone():
    """A self-hosted OpenAI-compatible server names its models whatever it likes."""
    from curious_astronaut.routes import settings as settings_routes

    assert settings_routes._chat_models("mistral", ["anything-at-all"]) == ["anything-at-all"]


def test_drop_cache_empties_the_table_and_reports_the_count(client):
    """Everything in this table is derived, so dropping it costs nothing but a
    refetch — which is exactly what makes a one-click button safe to offer."""
    cache.set("graph:v2:s2:seed", {"nodes": []})
    cache.set("search:s2:dqn::10:", [])
    assert client.post("/api/settings/drop_cache").json == {"removed": 2}
    assert cache.get("graph:v2:s2:seed") is None
    # Idempotent: dropping an empty cache is a no-op, not an error.
    assert client.post("/api/settings/drop_cache").json == {"removed": 0}


def test_drop_cache_leaves_saved_sessions_alone(client):
    """The distinction the confirmation promises. A cache entry can be
    refetched; a saved session is the only copy of something the reader made,
    and it lives in a different store entirely."""
    from curious_astronaut.storage import sessions

    saved = sessions.save_session({"title": "A session", "data": {"nodes": []}})
    cache.set("graph:v2:s2:seed", {"nodes": []})
    client.post("/api/settings/drop_cache")
    assert sessions.get_session(saved["id"]) is not None


def test_models_endpoint_names_every_vendor_not_just_the_configured_ones(
    client, _config_file, monkeypatch
):
    """`known` is what makes the free vendors discoverable.

    A newcomer has configured nothing; offering only working vendors would hide
    precisely the two (Ollama, Google) that cost nothing to adopt.
    """
    _only_vendor(monkeypatch, "anthropic")
    payload = client.get("/api/settings/models").json
    assert payload["known"] == ["anthropic", "openai", "google", "ollama"]
    assert payload["vendors"] == ["anthropic"]


def test_models_endpoint_carries_each_vendors_defaults(client, _config_file, monkeypatch):
    """The modal's button says what it will pick before it's pressed."""
    from curious_astronaut.routes import settings as settings_routes

    _only_vendor(monkeypatch, "anthropic")
    monkeypatch.setattr(
        settings_routes, "_fetch_anthropic_models",
        lambda api_key: ["claude-sonnet-5", "claude-haiku-4-5"],
    )
    defaults = client.get("/api/settings/models").json["defaults"]
    assert defaults["anthropic"]["tutor"] == "claude-sonnet-5"
    assert defaults["anthropic"]["summarizer"] == "claude-haiku-4-5"


def test_models_endpoint_prices_what_it_lists(client, _config_file, monkeypatch):
    """Not another server behind OpenAI's API, whose prices are its own."""
    from curious_astronaut.routes import settings as settings_routes

    _only_vendor(monkeypatch, "openai")
    monkeypatch.setattr(config.llm.providers.openai, "base_url", "")
    monkeypatch.setattr(settings_routes, "_fetch_openai_models", lambda key, url: ["gpt-6.2-sol", "x"])
    prices = client.get("/api/settings/models").json["prices"]
    assert list(prices["openai"]) == ["gpt-6.2-sol"]
    assert prices["openai"]["gpt-6.2-sol"]["input"] == 2.0
    monkeypatch.setattr(config.llm.providers.openai, "base_url", "http://localhost:1234/v1")
    assert client.get("/api/settings/models").json["prices"] == {}


GOOGLE_IDS = ["gemini-4-neon", "gemini-3-neon", "gemini-helium", "gemini-3.5-flash-lite"]


def _google(monkeypatch, refuses: bool) -> list[str]:
    """A Google key listing ``GOOGLE_IDS``; returns the models it was asked to try."""
    from curious_astronaut.routes import settings as settings_routes

    tried: list[str] = []
    _only_vendor(monkeypatch, "google")
    monkeypatch.setattr(settings_routes, "_fetch_google_models", lambda api_key: GOOGLE_IDS)
    monkeypatch.setattr(
        settings_routes, "_google_refuses", lambda key, model: tried.append(model) or refuses
    )
    return tried


def test_default_models_give_a_paid_google_key_neon(client, _config_file, monkeypatch):
    tried = _google(monkeypatch, refuses=False)
    body = client.post("/api/settings/default-models", json={"vendor": "google"}).json
    assert tried == ["gemini-4-neon"]
    assert body["refused"] is None
    assert body["agents"]["researcher"] == "gemini-4-neon"


def test_default_models_give_a_free_google_key_helium(client, _config_file, monkeypatch):
    """The free tier lists Neon and can't call it, an older one included."""
    _google(monkeypatch, refuses=True)
    body = client.post("/api/settings/default-models", json={"vendor": "google"}).json
    assert body["refused"] == "gemini-4-neon"
    assert body["agents"]["researcher"] == body["agents"]["visualizer"] == "gemini-helium"
    assert body["agents"]["summarizer"] == "gemini-3.5-flash-lite"


def test_default_models_pick_nothing_from_a_listing_that_failed(client, _config_file, monkeypatch):
    """A wrong key must not look set up, so the curated names don't stand in."""
    from curious_astronaut.routes import settings as settings_routes

    def boom(api_key):
        raise RuntimeError("bad key")

    _only_vendor(monkeypatch, "google")
    monkeypatch.setattr(settings_routes, "_fetch_google_models", boom)
    body = client.post("/api/settings/default-models", json={"vendor": "google"}).json
    assert body == {"agents": {}, "refused": None}


@pytest.mark.parametrize("body", [{"vendor": "openai"}, {"vendor": ["google"]}, {}, []])
def test_default_models_need_a_configured_vendor(client, _config_file, monkeypatch, body):
    _only_vendor(monkeypatch, "anthropic")
    assert client.post("/api/settings/default-models", json=body).status_code == 400


@pytest.mark.parametrize(
    ("code", "refused"), [(429, True), (403, True), (404, True), (503, False), (None, False)]
)
def test_only_a_refusal_rules_googles_top_model_out(monkeypatch, code, refused):
    """Busy or offline says nothing about what the key may call."""
    from google import genai
    from google.genai import errors

    from curious_astronaut.routes import settings as settings_routes

    class Models:
        def generate_content(self, **kwargs):
            raise errors.APIError(code, {}) if code else ConnectionError("offline")

    class Client:
        def __init__(self, **kwargs):
            self.models = Models()

    monkeypatch.setattr(genai, "Client", Client)
    assert settings_routes._google_refuses("key", "gemini-4-neon") is refused


def test_chat_models_drop_the_live_voice_line():
    """`gpt-live-1` is the streaming voice API, not a chat model — and it sorts
    above every numbered generation, so it was the advanced pick until named."""
    from curious_astronaut.routes import settings as settings_routes

    ids = ["gpt-live-1", "gpt-6-astra", "gpt-5.5"]
    assert settings_routes._chat_models("openai", ids) == ["gpt-6-astra", "gpt-5.5"]
    google = ["gemini-live-2.5-flash", "gemini-flash-latest"]
    assert settings_routes._chat_models("google", google) == ["gemini-flash-latest"]


def test_embedding_models_offer_the_curated_list_and_a_search(client, monkeypatch, tmp_path):
    from curious_astronaut.services.sources import catalog

    monkeypatch.setenv("HF_HUB_CACHE", str(tmp_path))  # nothing downloaded

    searched = []
    monkeypatch.setattr(
        catalog, "search_hub", lambda query: searched.append(query) or [{"id": "a/b", "downloads": 1}]
    )
    body = client.get("/api/settings/embedding-models?q=bge").json
    assert searched == ["bge"]
    assert body["results"] == [{"id": "a/b", "downloads": 1}]
    assert body["suggested"][0] == {
        "id": "sentence-transformers/all-MiniLM-L6-v2",
        "size_mb": 90,
        "note": "Fast and small. The default.",
        "query_prefix": "",
        "downloaded": False,
    }


def test_readiness_reports_each_agent_and_data_key_without_any_network(client, monkeypatch):
    """The cheap probe the frontend greys features by (v9.45.0)."""
    providers = config.llm.providers
    for vendor_name in type(providers).model_fields:
        vendor = getattr(providers, vendor_name)
        for field_name, field in type(vendor).model_fields.items():
            if field.annotation is str:
                monkeypatch.setattr(vendor, field_name, "")
    monkeypatch.setattr(providers.google, "api_key", "a-real-key")
    for entry in config.llm.agents:
        model = "google:gemini-test" if entry.id == "tutor" else "anthropic:claude-test"
        monkeypatch.setattr(entry, "model", model)
    monkeypatch.setattr(config.providers.s2, "api_key", "")
    monkeypatch.setattr(config.providers.openalex, "api_key", "oa-key")
    monkeypatch.setattr(config.providers.youtube, "api_key", "yt-key")

    body = client.get("/api/settings/readiness").get_json()

    assert body["agents"]["tutor"] is True
    assert body["agents"]["researcher"] is False
    assert body["data"] == {"s2": False, "openalex": True, "youtube": True}


def test_readiness_reports_which_extras_are_installed(client, monkeypatch):
    """The Library greys out without the ``sources`` extra (v9.48.0)."""
    from curious_astronaut import optional

    monkeypatch.setattr(optional, "available", lambda extra: extra != "sources")
    body = client.get("/api/settings/readiness").get_json()
    assert body["extras"] == {"sources": False, "pdf": True, "corpus": True, "lab": True}
