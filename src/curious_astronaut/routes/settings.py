"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Read and write the app's settings — the settings modal's backend.

The modal is a **config-file editor**: it displays the active config file's
values and writes edits back to that same file, so the file stays the single
source of truth (hand-edits and modal edits are the same thing). Endpoints:

* ``GET  /api/settings`` — the active config file's path and parsed
  contents. A missing default ``config.json`` is created from the example on
  first load, so there is always a real, writable file.
* ``PUT  /api/settings`` — replace the file's contents. The body is validated
  as a complete ``Config`` **before** anything is written; on success the
  file is rewritten (keys in the template's canonical order, so saves are
  stable and diffs stay readable) and the running app's shared ``config``
  object is updated in place (``reload_config``) — no restart. On failure
  nothing changes and the 400 body carries a per-field error list
  (``{"error": <summary>, "fields": [{"path", "message"}]}``), so the modal
  can show exactly which setting is wrong without dumping raw Pydantic text.
* ``PUT  /api/settings/location`` — repoint the app at a different config
  file (the modal's "config file location" setting, persisted in the
  ``.config-location`` sidecar). The target must exist and validate before
  the sidecar is written; an empty path clears the sidecar, returning to
  the default ``config.json``.
* ``POST /api/settings/drop_cache`` — empty the derived-data cache (graph
  snapshots, search results, paper hydration). Safe by construction: every
  entry can be refetched, and saved sessions live in a different store
  entirely.
* ``GET  /api/settings/models`` — the model ids the configured credentials
  can see, fetched live from **every** vendor (each one's own listing API),
  filtered to the families that could actually run an agent, so the modal's
  agent-model fields can *suggest* rather than leave the reader guessing.
  Suggestions only: the field is a combobox, anything can be typed into it,
  and a listing is never treated as proof a model works — see
  ``KNOWN_MODELS`` for why neither is negotiable. Falls back to the curated
  names when a vendor can't be reached, which costs freshness and nothing
  else.
* ``POST /api/settings/default-models`` — every agent's model on one vendor,
  for Apply Default Models and the first-run setup: the newest of each line
  the vendor lists, with Google's top model tried before it's given out.
* ``GET  /api/settings/readiness`` — what can run right now, without the
  network: per agent, whether its vendor is filled in, and whether each data
  provider has a key. The frontend greys out what needs a model and the
  first-run setup decides what to say (v9.45.0). Cheap on purpose: the app
  asks on every load and after every save, where ``/models`` would call
  every vendor's listing API.
* ``GET  /api/settings/embedding-models?q=`` — the embedding models the
  Library's picker offers: a curated few, each with its size, a note and the
  query prefix it wants (``services/sources/catalog.py``), and a search over
  Hugging Face's sentence-transformers embedders (empty offline).
* ``POST /api/settings/pick`` — open the **native** file chooser on the
  machine running the server and return the chosen path. Exists because a
  browser's own file picker never reveals an absolute path (sandboxing), and
  the sidecar needs one; the server and the browser are the same machine in
  this app's model, so the OS dialog is the honest picker.

The raw file JSON (not ``model_dump``) is what GET returns and PUT accepts,
so values round-trip byte-for-byte and the modal never has to understand
Pydantic's serialized forms.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import logging
import subprocess
import sys
from pathlib import Path

from flask import Blueprint, current_app, request
from flask.typing import ResponseReturnValue
from pydantic import ValidationError

from .. import config as config_module
from .. import optional
from ..agents.default_models import VENDOR_LINES, default_models, newest
from ..agents.prices import prices_for, refresh
from ..config import DEFAULT_AGENTS, EXAMPLE_CONFIG_PATH, Chunking, Config, Figures
from ..services.sources import catalog
from ..storage import cache

bp = Blueprint("settings", __name__)

log = logging.getLogger(__name__)

#: How long the native file dialog may sit open before the request gives up.
_PICK_TIMEOUT_SECONDS = 300


def _ordered_like(reference: object, value: object) -> object:
    """The payload with its dict keys reordered to match the reference's.

    The canonical order is the example template's — "the template leads" —
    so every save writes the same stable structure regardless of what order
    the browser's JSON happened to carry. Keys the reference doesn't know
    are appended in the payload's own order; list items are each ordered
    like the reference list's first item (the agents list: same fields, many
    entries).

    Args:
        reference: The template value at this position (dict/list/leaf).
        value: The payload value to reorder.

    Returns:
        ``value`` with dicts recursively reordered; leaves unchanged.
    """
    if isinstance(reference, dict) and isinstance(value, dict):
        ordered = {
            key: _ordered_like(reference[key], value[key]) for key in reference if key in value
        }
        ordered.update({key: item for key, item in value.items() if key not in reference})
        return ordered
    if isinstance(reference, list) and isinstance(value, list) and reference:
        return [_ordered_like(reference[0], item) for item in value]
    return value


def _field_errors(error: ValidationError) -> dict:
    """A Pydantic error rendered for humans, not for a traceback.

    Pydantic's ``str(error)`` is one long blob — the header line, the dotted
    path, the message, a bracketed type/input dump, and a docs URL, per
    failure. In a modal footer that reads as noise. This keeps the two parts
    a person acts on: **where** (dotted path) and **what** (message).

    Args:
        error: The validation error raised while checking the posted config.

    Returns:
        ``{"error": <one-line summary>, "fields": [{"path", "message"}, ...]}``.
    """
    fields = [
        {
            "path": ".".join(str(part) for part in item["loc"]),
            "message": item["msg"],
        }
        for item in error.errors()
    ]
    count = len(fields)
    summary = f"{count} invalid setting{'' if count == 1 else 's'}"
    return {"error": summary, "fields": fields}


def _settings_payload() -> dict:
    """The GET shape: the active config file's path and parsed contents.

    Returns:
        ``{"path": <absolute path str>, "config": <parsed file JSON>}``.
    """
    path = config_module.active_config_path()
    if not path.exists():
        # A missing default config.json is created from the example (a fresh
        # checkout's first GET); load_settings owns that copy step.
        config_module.load_settings()
    raw = json.loads(path.read_text(encoding="utf-8"))
    _upgrade_chunking(raw)
    _add_figure_settings(raw)
    return {"path": str(path), "config": raw}


def _add_figure_settings(raw: dict) -> None:
    """Show a config from before v9.64.0 with the figure settings filled in.

    The modal edits the file's raw JSON, so a file without ``sources.figures``
    or the ``figure_scout`` agent would give it a draft missing the rows it
    renders on Library → Figures. The defaults are the model's own (the same
    ones ``load_settings`` applies), and the next save writes them out.

    Args:
        raw: The parsed config file; changed in place.
    """
    sources = raw.get("sources")
    if isinstance(sources, dict) and not isinstance(sources.get("figures"), dict):
        sources["figures"] = Figures().model_dump()
    llm = raw.get("llm")
    if isinstance(llm, dict) and isinstance(llm.get("agents"), list):
        present = {entry.get("id") for entry in llm["agents"] if isinstance(entry, dict)}
        llm["agents"].extend(
            dict(entry) for entry in DEFAULT_AGENTS if entry["id"] not in present
        )


def _upgrade_chunking(raw: dict) -> None:
    """Show a pre-strategies ``chunking`` block in its current shape.

    A config.json from before chunking strategies says ``chars`` and has no
    ``strategy`` or ``unit``. The modal edits the file's raw JSON, so it would
    otherwise get a draft without the fields it renders; running the block
    through the model renames ``chars`` and fills the defaults, and the next
    save writes the new shape out.

    The same goes for ``embedding.dim``, a setting until v9.37.0 read the
    vector size from the model: it's dropped from the draft, so the next save
    leaves it out of the file.

    Args:
        raw: The parsed config file; its chunking block is replaced in place.
    """
    sources = raw.get("sources")
    if not isinstance(sources, dict):
        return
    embedding = sources.get("embedding")
    if isinstance(embedding, dict):
        embedding.pop("dim", None)
    block = sources.get("chunking")
    if not isinstance(block, dict):
        return
    try:
        sources["chunking"] = Chunking.model_validate(block).model_dump()
    except ValidationError:
        pass  # an invalid block is the save's to report, field by field


@bp.get("/api/settings")
def get_settings() -> ResponseReturnValue:
    """The active config file's location and contents.

    Returns:
        The settings payload (see ``_settings_payload``).
    """
    return _settings_payload()


@bp.put("/api/settings")
def put_settings() -> ResponseReturnValue:
    """Replace the active config file's contents and apply them live.

    Returns:
        The fresh settings payload on success; ``({"error": ...}, 400)`` when
        the body isn't a valid complete config — nothing is written then.
    """
    body = request.get_json(silent=True) or {}
    payload = body.get("config")
    if not isinstance(payload, dict):
        return {"error": "body must be {\"config\": {...}}"}, 400
    path = config_module.active_config_path()
    try:
        Config.model_validate(payload)
    except ValidationError as error:
        return _field_errors(error), 400
    template = json.loads(EXAMPLE_CONFIG_PATH.read_text(encoding="utf-8"))
    ordered = _ordered_like(template, payload)
    path.write_text(json.dumps(ordered, indent=2) + "\n", encoding="utf-8")
    config_module.reload_config()
    return _settings_payload()


@bp.put("/api/settings/location")
def put_settings_location() -> ResponseReturnValue:
    """Repoint the app at a different config file (or back to the default chain).

    Returns:
        The fresh settings payload on success; ``({"error": ...}, 400)`` when
        the named file is missing or invalid — the sidecar is untouched then.
    """
    body = request.get_json(silent=True) or {}
    raw_path = body.get("path")
    if not isinstance(raw_path, str):
        return {"error": "body must be {\"path\": \"...\"}"}, 400
    if not raw_path.strip():
        config_module.CONFIG_LOCATION_FILE.unlink(missing_ok=True)
        config_module.reload_config()
        return _settings_payload()
    target = Path(raw_path).expanduser()
    try:
        config_module.load_settings(target)  # must exist and validate first
    except FileNotFoundError:
        return {"error": f"{target} not found"}, 400
    except ValidationError as error:
        return _field_errors(error), 400
    config_module.CONFIG_LOCATION_FILE.write_text(str(target) + "\n", encoding="utf-8")
    config_module.reload_config()
    return _settings_payload()


#: The **fallback** suggestions, used only when a vendor's own listing can't be
#: reached or comes back empty — every vendor is fetched live first.
#:
#: This used to be the primary source for Google and OpenAI, and that is
#: exactly how it failed: it shipped in v7.13.0 naming the 2.5-era Gemini
#: models, and by 2026-08-27 `gemini-2.5-flash` answered `404 ... no longer
#: available to new users`. A hand-written list of a thing the vendor controls
#: rots by construction, and back then the model field was a `<select>`, so a
#: rotted list was a wall with nothing but dead options behind it. Both halves
#: are fixed (live fetch, and a typeable combobox) — this list is now just the
#: offline safety net, which is why it prefers **non-versioned aliases**:
#: Google's `-latest` names cannot go stale even if nobody touches this again.
#:
#: Do not "improve" this by trusting a listing to be *correct*, either: Google's
#: `models.list` still returns `gemini-2.5-flash` to a key that gets a 404 when
#: calling it. Fresher, yes; validated, no. Nothing may treat either source as
#: proof a model works.
KNOWN_MODELS: dict[str, list[str]] = {
    "google": [
        "gemini-flash-latest",
        "gemini-pro-latest",
        "gemini-flash-lite-latest",
        "gemini-4-neon",
        "gemini-helium",
        "gemini-3.7-flash",
        "gemini-3.5-flash",
    ],
    "openai": ["gpt-6.2-sol", "gpt-6.1-terra", "gpt-6-luna", "gpt-5.5", "gpt-5.4", "gpt-5.4-mini", "gpt-5.4-nano", "o4-mini"],
}


def _fetch_ollama_models(base_url: str) -> list[str]:
    """The model names a local Ollama server has actually pulled.

    The one vendor whose listing is both free and exactly right: it reports
    what is on this machine, so the modal can only offer models that will
    really run. ``/api/tags`` lives at the server root while the chat surface
    is under ``/v1``, hence the trim.

    Args:
        base_url: The configured Ollama endpoint, normally ending in ``/v1``.

    Returns:
        The installed model names (``"qwen3:8b"``, ...), server order.
    """
    import requests

    root = base_url.rstrip("/").removesuffix("/v1")
    response = requests.get(f"{root}/api/tags", timeout=3)
    response.raise_for_status()
    return [model["name"] for model in response.json().get("models", [])]


def _fetch_anthropic_models(api_key: str) -> list[str]:
    """The model ids the key can see, via the Anthropic Models API.

    Factored out of the route so tests can stub it — the suite is fully
    offline. Auto-paginates (the SDK's list iterator); the lazy import keeps
    the SDK off the app's import path.

    Args:
        api_key: The configured Anthropic API key.

    Returns:
        The available model ids, newest first (the API's own order).
    """
    import anthropic

    client = anthropic.Anthropic(api_key=api_key)
    return [model.id for model in client.models.list()]


#: Which model families could plausibly run an agent, per vendor. An
#: **allowlist of prefixes**, not a blocklist of the rest: a vendor's listing
#: answers with everything the key can reach — `whisper-1`, `sora-2`,
#: `nano-banana-pro-preview`, embeddings, robotics, music — and that tail is
#: endless and unguessable, while the families that *can* hold a conversation
#: are few and stable. A new family we've never heard of is therefore hidden
#: rather than shown, which is the safe direction: the field is typeable, so
#: a missing suggestion costs a few keystrokes, while a suggestion that cannot
#: run an agent costs a failed lecture and a confusing error.
_CHAT_FAMILIES: dict[str, tuple[str, ...]] = {
    "anthropic": ("claude-",),
    "google": ("gemini-", "gemma-"),
    "openai": ("gpt-", "o1", "o3", "o4"),
}

#: Modality suffixes that appear *inside* an allowed family — Gemini ships
#: `-tts`, `-image` and `-transcribe` variants under the `gemini-` prefix, and
#: OpenAI ships `-audio`/`-realtime` under `gpt-`. The prefix allowlist can't
#: see these, so they're stripped second. `live` is the streaming voice line
#: on both sides (`gpt-live-1`, `gemini-live-2.5-flash`) — and on OpenAI it
#: also sorts above every numbered generation, which made it the modal's
#: "advanced" pick until it was named here (2026-09-18).
_NON_CHAT_MARKERS = (
    "audio",
    "embedding",
    "image",
    "live",
    "moderation",
    "realtime",
    "robotics",
    "transcribe",
    "tts",
)


def _chat_models(vendor: str, ids: list[str]) -> list[str]:
    """A vendor listing narrowed to ids that could plausibly run an agent.

    Args:
        vendor: The vendor key, selecting which families are allowed. An
            unknown vendor is not filtered at all — better a noisy list than
            an empty one for a server we know nothing about.
        ids: Every model id the vendor reported.

    Returns:
        The surviving ids, order preserved.
    """
    families = _CHAT_FAMILIES.get(vendor)
    if families is None:
        return ids
    kept = [
        name
        for name in ids
        if name.startswith(families) and not any(mark in name for mark in _NON_CHAT_MARKERS)
    ]
    # Order by family, so the flagship line leads: reverse-alphabetical alone
    # sorted OpenAI's `o1`/`o3` reasoning models above every `gpt-`, burying
    # the models most people want. The sort is stable, so whatever order the
    # caller established *within* a family survives (newest-first, and Google's
    # never-stale `-latest` aliases at the very top).
    def family_rank(name: str) -> int:
        return next(rank for rank, family in enumerate(families) if name.startswith(family))

    return sorted(kept, key=family_rank)


def _fetch_google_models(api_key: str) -> list[str]:
    """The model ids the key can see, via the Google GenAI Models API.

    **A fetched Google listing is fresher but not clean.** It reports models
    the same key cannot actually call — ``gemini-2.5-flash`` was listed and
    answered ``404 ... no longer available to new users`` (2026-08-27), which
    is why nothing downstream may treat this list as validated. It is
    autocomplete, and the model field stays typeable.

    Args:
        api_key: The configured Google AI Studio key.

    Returns:
        Chat-capable model ids, generation-capable ones only, newest-looking
        first (reverse-sorted, since the API's own order is arbitrary).
    """
    from google import genai

    client = genai.Client(api_key=api_key)
    names = []
    for model in client.models.list():
        actions = getattr(model, "supported_actions", None) or []
        if actions and "generateContent" not in actions:
            continue
        names.append(str(model.name).removeprefix("models/"))
    # The `-latest` aliases can't go stale, so they lead; the rest sort
    # newest-looking first, which for Gemini's naming is plain reverse order.
    aliases = sorted(name for name in names if name.endswith("-latest"))
    pinned = sorted((name for name in names if not name.endswith("-latest")), reverse=True)
    return _chat_models("google", aliases + pinned)


def _fetch_openai_models(api_key: str, base_url: str) -> list[str]:
    """The model ids the key can see, via the OpenAI Models API.

    Honours ``base_url``, so this also lists an OpenAI-*compatible* server
    (Groq, OpenRouter, Together, LM Studio) rather than assuming OpenAI
    proper.

    Args:
        api_key: The configured OpenAI key.
        base_url: The configured endpoint; blank means OpenAI itself.

    Returns:
        Chat-capable model ids, newest-looking first.
    """
    import openai

    client = openai.OpenAI(api_key=api_key or None, base_url=base_url or None)
    names = [model.id for model in client.models.list()]
    return _chat_models("openai", sorted(names, reverse=True))


#: What Google answers when a key lists a model its plan doesn't include:
#: 429 with a quota of zero on the free tier, or a refusal outright.
_REFUSALS = (403, 404, 429)

#: How long the one-word try of Google's top model may take, in milliseconds.
_TRY_TIMEOUT_MS = 15_000


def _google_refuses(api_key: str, model: str) -> bool:
    """Whether a key can't call a model Google lists for it.

    The listing doesn't say: the free tier has no Neon, and lists it all the
    same. So it's asked one word. Only a refusal counts; a busy server or a
    lost connection says nothing about the key, and keeps the pick.

    Args:
        api_key: The configured Google AI Studio key.
        model: The model to try.

    Returns:
        True when Google refused it.
    """
    from google import genai
    from google.genai import errors, types

    client = genai.Client(
        api_key=api_key, http_options=types.HttpOptions(timeout=_TRY_TIMEOUT_MS)
    )
    try:
        client.models.generate_content(
            model=model,
            contents="Hi",
            config=types.GenerateContentConfig(max_output_tokens=16),
        )
    except errors.APIError as error:
        log.info("trying %s: Google answered %s", model, error.code)
        return error.code in _REFUSALS
    except Exception:
        log.warning("trying %s failed", model, exc_info=True)
    return False


def _list_models(vendor: str) -> list[str]:
    """One configured vendor's model ids, from its own listing API.

    Args:
        vendor: The vendor key.

    Returns:
        The ids, empty when it can't be reached or lists nothing.
    """
    vendors = config_module.config.llm.providers
    try:
        match vendor:
            case "anthropic":
                return _fetch_anthropic_models(vendors.anthropic.api_key)
            case "ollama":
                return _fetch_ollama_models(vendors.ollama.base_url)
            case "google":
                return _fetch_google_models(vendors.google.api_key)
            case "openai":
                return _fetch_openai_models(vendors.openai.api_key, vendors.openai.base_url)
    except Exception:
        log.warning("model listing failed for %s", vendor, exc_info=True)
    return []


@bp.get("/api/settings/embedding-models")
def list_embedding_models() -> ResponseReturnValue:
    """Embedding models to offer: the curated few, and a Hugging Face search.

    Query:
        ``q`` — text to search model ids for; empty lists the most downloaded.

    Returns:
        ``{"suggested": [{id, size_mb, note, query_prefix}], "results":
        [{id, downloads}]}``. ``results`` is empty when Hugging Face can't be
        reached — the picker still takes a typed model id, like the agents'
        model fields when a vendor's listing fails.
    """
    query = request.args.get("q", "")
    return {
        "suggested": [model.to_dict() for model in catalog.SUGGESTED],
        "results": catalog.search_hub(query),
    }


@bp.get("/api/settings/readiness")
def get_readiness() -> ResponseReturnValue:
    """What can run right now, from the config alone — no network calls.

    Returns:
        ``{"agents": {"<agent id>": bool, ...}, "data": {"s2": bool,
        "openalex": bool, "youtube": bool}, "extras": {"<extra>": bool, ...}}``. An agent is
        ready when its vendor's block is filled in (``factory.agent_ready``);
        a data provider is ``true`` when it has a key. A keyless data provider
        still works, only rate-limited, so ``false`` there is advice, never a
        gate; ``youtube`` without one means no lesson videos. ``extras`` says which optional extras are installed
        (``optional.available``: a ``find_spec``, so torch is never loaded to
        answer); the Library greys out without ``sources`` (v9.48.0).
    """
    # Imported here: `routes.settings` does not otherwise touch the agent
    # layer, and the factory pulls in every vendor's SDK.
    from ..agents import factory

    settings = config_module.config
    return {
        "agents": {entry.id: factory.agent_ready(entry.id) for entry in settings.llm.agents},
        "data": {
            "s2": bool(settings.providers.s2.api_key.strip()),
            "openalex": bool(settings.providers.openalex.api_key.strip()),
            "youtube": bool(settings.providers.youtube.api_key.strip()),
        },
        "extras": {extra: optional.available(extra) for extra in optional.EXTRAS},
    }


@bp.get("/api/settings/models")
def list_agent_models() -> ResponseReturnValue:
    """The model ids available, per configured vendor.

    Every listing path degrades to an empty list rather than an error: the
    modal's model field is free text with suggestions, so a vendor that can't
    be reached costs the user autocomplete, never the ability to configure.

    Returns:
        ``{"models": {"<vendor>": [...]}, "vendors": [...], "known": [...],
        "defaults": {"<vendor>": {"<agent id>": id}}, "prices":
        {"<vendor>": {"<model id>": {input, output, long}}}}``.
        ``models`` holds one entry per *configured* vendor and ``vendors``
        names them; ``defaults`` is what Apply Default Models would pick per
        vendor (``agents/default_models.py``), present for every vendor with a
        non-empty list; ``prices`` is dollars per million tokens where known
        (``agents/prices.py``); ``known``
        names **every** vendor the factory can build, configured or not. That last one matters: the modal has to offer the
        free vendors to someone who has not set them up yet, so a list of only
        what is already working would hide exactly the options a newcomer
        needs to find.
    """
    vendors = config_module.config.llm.providers
    configured = vendors.configured_vendors()
    known = list(type(vendors).model_fields)
    # A fetch that failed or came back empty falls back to the curated list, so
    # an offline machine or a self-hosted endpoint with no /models route still
    # offers something to pick from.
    models = {vendor: _list_models(vendor) or KNOWN_MODELS.get(vendor, []) for vendor in configured}
    defaults = {
        vendor: picks for vendor in configured if (picks := default_models(vendor, models[vendor]))
    }
    refresh()
    # Another server behind OpenAI's API sets its own prices, and a local
    # model has none.
    priced = [
        vendor
        for vendor in configured
        if vendor != "ollama" and not (vendor == "openai" and vendors.openai.base_url.strip())
    ]
    return {
        "models": models,
        "vendors": configured,
        "known": known,
        "defaults": defaults,
        "prices": {vendor: prices_for(vendor, models[vendor]) for vendor in priced},
    }


@bp.post("/api/settings/default-models")
def pick_default_models() -> ResponseReturnValue:
    """Choose every agent's model on one vendor (Apply Default Models).

    Listed afresh, and only from the vendor itself: the curated names would
    call a wrong key set up. Nothing is saved; the caller puts the picks in
    its draft. On Google the top model is tried first, since a free key lists
    it without being able to call it.

    Body:
        ``{"vendor": "google"}``, by its saved credential.

    Returns:
        ``{"agents": {"<agent id>": "<model id>"}, "refused": id | null}``.
        ``agents`` is empty when nothing could be listed; ``refused`` names a
        model this key can't call, already picked around. 400 for a vendor
        with no credential saved.
    """
    body = request.get_json(silent=True)
    vendor = body.get("vendor") if isinstance(body, dict) else None
    vendors = config_module.config.llm.providers
    if vendor not in vendors.configured_vendors():
        return {"error": "That vendor has no key or server saved."}, 400
    ids = _list_models(vendor)
    agents = default_models(vendor, ids)
    refused = None
    if vendor == "google" and agents:
        top = agents["researcher"]
        # Nothing to step down to when one model does everything.
        if top != agents["tutor"] and _google_refuses(vendors.google.api_key, top):
            refused = top
            # Every version of the line: an older one is no freer.
            prefix, lines = VENDOR_LINES["google"]
            barred = {name for name in ids if newest(prefix, lines["top"][0], [name])}
            agents = default_models(vendor, ids, frozenset(barred))
    return {"agents": agents, "refused": refused}


def _native_pick() -> str | None:
    """Open the OS chooser and return the chosen path.

    One implementation per platform, each an external process so no GUI
    toolkit runs inside the server (tkinter on a Flask worker thread crashes
    on macOS): ``osascript`` on macOS, a Windows Forms dialog via PowerShell
    on Windows, ``zenity`` elsewhere. A cancelled dialog, a missing helper, or
    a timeout all mean "nothing chosen".

    Returns:
        The chosen absolute path, or None when nothing was chosen.
    """
    if sys.platform == "darwin":
        script = (
            'POSIX path of (choose file of type {"public.json"} '
            'with prompt "Choose an Curious Astronaut config file")'
        )
        command = ["osascript", "-e", script]
    elif sys.platform == "win32":
        dialog = (
            "$dialog = New-Object System.Windows.Forms.OpenFileDialog; "
            "$dialog.Filter = 'JSON files (*.json)|*.json'; "
            "if ($dialog.ShowDialog() -eq 'OK') { $dialog.FileName }"
        )
        command = [
            "powershell",
            "-NoProfile",
            "-Command",
            "Add-Type -AssemblyName System.Windows.Forms; " + dialog,
        ]
    else:
        command = ["zenity", "--file-selection", "--file-filter=*.json"]
    try:
        result = subprocess.run(
            command, capture_output=True, text=True, timeout=_PICK_TIMEOUT_SECONDS
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    if result.returncode != 0:
        return None
    return result.stdout.strip() or None


@bp.post("/api/settings/pick")
def pick_settings_file() -> ResponseReturnValue:
    """Open the native chooser and report what the user picked.

    Returns:
        ``{"path": <absolute path> | null}`` — null when the dialog was
        cancelled or no native chooser is available.
    """
    return {"path": _native_pick()}


@bp.post("/api/settings/drop_cache")
def drop_cache() -> ResponseReturnValue:
    """Empty the derived-data cache — graph snapshots, searches, hydration.

    Deliberately a settings action rather than a graph one, and deliberately
    separate from anything that deletes a *session*: everything in this table
    can be refetched, so the worst outcome is a slower next few minutes. A
    saved session is the only copy of something the reader made, and lives in
    its own store.

    The one thing it is genuinely for: a cache entry is keyed by what produced
    it, so a snapshot built under an older shape or a search cached before a
    prompt changed will sit there for its full day-long TTL. Dropping the
    cache is how you stop waiting for that.

    Returns:
        ``{"removed": <count>}`` — how many entries went, so the modal can
        report it rather than claiming success blankly.
    """
    removed = cache.clear()
    current_app.logger.info("cache dropped by request (%d entries)", removed)
    return {"removed": removed}
