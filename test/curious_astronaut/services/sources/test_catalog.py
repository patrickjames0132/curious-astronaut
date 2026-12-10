"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The embedding-model catalog (sources/catalog.py): the curated list's
guarantees, and the Hugging Face search's filters — embedders only, none that
need remote code or are GGUF builds — with the network stubbed, and its
offline fallback.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import pytest
import requests

from curious_astronaut.services.sources import catalog


class _Reply:
    """A stand-in ``requests`` response."""

    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        """A 200."""

    def json(self):
        """The payload."""
        return self.payload


HUB = [
    {"id": "sentence-transformers/all-MiniLM-L6-v2", "downloads": 90,
     "pipeline_tag": "sentence-similarity", "tags": [],
     # MiniLM's real counts: 22.7M 32-bit floats are its 90.9 MB.
     "safetensors": {"parameters": {"I64": 512, "F32": 22713216}, "total": 22713728}},
    {"id": "BAAI/bge-small-en-v1.5", "downloads": 50,
     "pipeline_tag": "feature-extraction", "tags": []},  # no safetensors: size unknown
    {"id": "cross-encoder/ms-marco-MiniLM-L6-v2", "downloads": 40,
     "pipeline_tag": "text-ranking", "tags": []},  # a reranker, not an embedder
    {"id": "nomic-ai/nomic-embed-text-v1.5", "downloads": 30,
     "pipeline_tag": "sentence-similarity", "tags": ["custom_code"]},
    {"id": "someone/embed-GGUF", "downloads": 20,
     "pipeline_tag": "sentence-similarity", "tags": ["gguf"]},
]


@pytest.fixture(autouse=True)
def _hub_cache(monkeypatch, tmp_path):
    """An empty Hugging Face cache, so nothing reads as downloaded by accident."""
    monkeypatch.setenv("HF_HUB_CACHE", str(tmp_path / "hub"))
    return tmp_path / "hub"


def _download(cache, model_id):
    """Put a model's snapshot in the cache, as a download leaves it."""
    (cache / f"models--{model_id.replace('/', '--')}" / "snapshots" / "abc123").mkdir(parents=True)


def test_the_search_keeps_only_embedders_that_load(monkeypatch):
    asked = {}

    def fake_get(url, params, timeout):
        asked.update(params)
        return _Reply(HUB)

    monkeypatch.setattr(requests, "get", fake_get)
    found = catalog.search_hub("mini", limit=5)
    assert found == [
        {"id": "sentence-transformers/all-MiniLM-L6-v2", "downloads": 90,
         "size_mb": 91, "downloaded": False},
        {"id": "BAAI/bge-small-en-v1.5", "downloads": 50, "size_mb": None, "downloaded": False},
    ]
    assert asked["filter"] == "sentence-transformers" and asked["search"] == "mini"
    assert "safetensors" in asked["expand[]"]  # what sizes are computed from
    assert asked["sort"] == "downloads"


def test_an_empty_query_lists_the_most_downloaded(monkeypatch):
    asked = {}
    monkeypatch.setattr(
        requests, "get", lambda url, params, timeout: asked.update(params) or _Reply(HUB)
    )
    catalog.search_hub("  ")
    assert "search" not in asked


@pytest.mark.parametrize("failure", [requests.ConnectionError("offline"), ValueError("bad json")])
def test_the_search_is_empty_when_the_hub_cant_be_reached(monkeypatch, failure):
    def broken(url, params, timeout):
        raise failure

    monkeypatch.setattr(requests, "get", broken)
    assert catalog.search_hub("mini") == []


def test_the_curated_list_is_well_formed():
    ids = [model.id for model in catalog.SUGGESTED]
    assert ids[0] == "sentence-transformers/all-MiniLM-L6-v2"  # the default, first
    assert len(set(ids)) == len(ids)
    for model in catalog.SUGGESTED:
        assert model.size_mb > 0 and model.note
        # Only the query side can be prefixed here, so no listed model wants
        # its passages prefixed — the e5 family's "passage: " is why e5 isn't listed.
        assert not model.id.startswith("intfloat/e5")
    prefixed = {model.id: model.query_prefix for model in catalog.SUGGESTED if model.query_prefix}
    assert set(prefixed) == {"BAAI/bge-small-en-v1.5", "BAAI/bge-base-en-v1.5"}


def test_a_downloaded_model_says_so(monkeypatch, _hub_cache):
    _download(_hub_cache, "BAAI/bge-small-en-v1.5")
    assert catalog.is_downloaded("BAAI/bge-small-en-v1.5")
    assert not catalog.is_downloaded("sentence-transformers/all-MiniLM-L6-v2")
    monkeypatch.setattr(requests, "get", lambda url, params, timeout: _Reply(HUB))
    downloaded = {model["id"]: model["downloaded"] for model in catalog.search_hub("")}
    assert downloaded["BAAI/bge-small-en-v1.5"] is True
    suggested = {model.id: model.to_dict()["downloaded"] for model in catalog.SUGGESTED}
    assert suggested["BAAI/bge-small-en-v1.5"] is True


def test_an_emptied_cache_folder_isnt_a_download(_hub_cache):
    """A folder with no snapshot is what a cancelled download leaves."""
    (_hub_cache / "models--a--b" / "snapshots").mkdir(parents=True)
    assert not catalog.is_downloaded("a/b")


def test_sizes_count_each_number_type_at_its_width():
    assert catalog._size_mb({"parameters": {"F16": 50_000_000, "F32": 1_000_000}}) == 104
    assert catalog._size_mb(None) is None
    assert catalog._size_mb({"total": 5}) is None  # no per-type counts
