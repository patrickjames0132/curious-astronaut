"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Which embedding models to offer in Settings: a short curated list, and a
search over the sentence-transformers models on Hugging Face for the rest.

The curated list is the part that carries knowledge a search can't: each entry
is a model known to load with plain ``SentenceTransformer(model_id)`` (no
remote code) and to work with this library's one asymmetry knob — a prefix on
**queries only** (``config.sources.embedding.query_prefix``). So a model that
also wants its *passages* prefixed (the e5 family: ``passage: ``) is left out,
and picking a listed model sets the query prefix it needs. Sizes are the
weights' download, rounded.

The search is Hugging Face's public model API, sorted by downloads. Two
filters, both checked against the live API: ``filter=sentence-transformers``
(its ``library=`` parameter filters nothing — a time-series and a speech model
came back), then, here, only the embedders among those — pipeline
``sentence-similarity`` or ``feature-extraction`` (bge is the latter), not the
rerankers the library also hosts — and none tagged ``custom_code`` (they need
``trust_remote_code``) or ``gguf`` (llama.cpp builds), neither of which would
load. It degrades to an empty list offline, like the agents' model listing:
the picker still takes a typed model id.

Each model also says whether it's **already downloaded** (``is_downloaded``:
its folder in the local Hugging Face cache) and, for a search result, its
**download size** — computed from the parameter counts the API reports per
number type (``safetensors``; MiniLM's 22.7M 32-bit floats are its 90.9 MB).
A model published only as an older weights format reports none, and shows its
downloads alone.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import os
from dataclasses import asdict, dataclass
from pathlib import Path

log = logging.getLogger(__name__)

_HUB_MODELS = "https://huggingface.co/api/models"
_SEARCH_TIMEOUT_SECONDS = 5
# The pipelines an embedding model is listed under; rerankers are listed
# under the same library as text-ranking / text-classification.
_EMBEDDING_PIPELINES = {"sentence-similarity", "feature-extraction"}
# Bytes per parameter, by the number types the hub's safetensors counts name.
_DTYPE_BYTES = {
    "F64": 8, "I64": 8, "U64": 8,
    "F32": 4, "I32": 4, "U32": 4,
    "F16": 2, "BF16": 2, "I16": 2, "U16": 2,
    "F8_E4M3": 1, "F8_E5M2": 1, "I8": 1, "U8": 1, "BOOL": 1,
}

# Tags of models that won't load: remote code (no trust_remote_code is passed)
# and GGUF files (llama.cpp's format, listed under the same library).
_UNLOADABLE = {"custom_code", "gguf"}

_BGE_QUERY = "Represent this sentence for searching relevant passages: "


@dataclass(frozen=True)
class SuggestedModel:
    """One curated embedding model, as the Settings picker lists it."""

    id: str
    """The sentence-transformers model id."""
    size_mb: int
    """The weights' download, rounded."""
    note: str
    """What it's good for, in a few words."""
    query_prefix: str
    """The prefix its queries want; empty for a symmetric model."""

    def to_dict(self) -> dict:
        """The entry as JSON, with whether it's downloaded already.

        Returns:
            ``{id, size_mb, note, query_prefix, downloaded}``.
        """
        return {**asdict(self), "downloaded": is_downloaded(self.id)}


SUGGESTED: tuple[SuggestedModel, ...] = (
    SuggestedModel(
        "sentence-transformers/all-MiniLM-L6-v2", 90, "Fast and small. The default.", ""
    ),
    SuggestedModel(
        "sentence-transformers/multi-qa-MiniLM-L6-cos-v1",
        90,
        "As fast, trained on questions against passages.",
        "",
    ),
    SuggestedModel("BAAI/bge-small-en-v1.5", 130, "Better recall, still small.", _BGE_QUERY),
    SuggestedModel(
        "sentence-transformers/all-mpnet-base-v2", 420, "Slower, more accurate.", ""
    ),
    SuggestedModel("BAAI/bge-base-en-v1.5", 440, "Slower, best recall here.", _BGE_QUERY),
    SuggestedModel(
        "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
        470,
        "Fifty-plus languages.",
        "",
    ),
)


def _hub_cache() -> Path:
    """Where Hugging Face keeps downloaded models on this machine.

    The same resolution ``huggingface_hub`` uses (``HF_HUB_CACHE``, else
    ``HF_HOME``/hub, else ``~/.cache/huggingface/hub``), done here so listing
    models needs no optional package.

    Returns:
        The cache directory (it may not exist).
    """
    if os.environ.get("HF_HUB_CACHE"):
        return Path(os.environ["HF_HUB_CACHE"])
    home = os.environ.get("HF_HOME") or Path.home() / ".cache" / "huggingface"
    return Path(home) / "hub"


def is_downloaded(model_id: str) -> bool:
    """Whether a model is in the local Hugging Face cache already.

    Args:
        model_id: The model id, ``org/name``.

    Returns:
        True when its cache folder holds a snapshot — picking it then costs no
        download.
    """
    snapshots = _hub_cache() / f"models--{model_id.replace('/', '--')}" / "snapshots"
    return snapshots.is_dir() and any(snapshots.iterdir())


def _size_mb(safetensors: object) -> int | None:
    """A model's download size from the hub's per-number-type parameter counts.

    Args:
        safetensors: The listing's ``safetensors`` field, or None.

    Returns:
        Megabytes, rounded — or None when the model reports no counts.
    """
    if not isinstance(safetensors, dict) or not isinstance(safetensors.get("parameters"), dict):
        return None
    total = sum(
        int(count) * _DTYPE_BYTES.get(dtype, 4)
        for dtype, count in safetensors["parameters"].items()
    )
    return round(total / 1_000_000) or None


def search_hub(query: str, limit: int = 20) -> list[dict]:
    """Search Hugging Face's sentence-transformers models, most downloaded first.

    Args:
        query: Text to match in model ids; empty lists the most downloaded.
        limit: How many to return.

    Returns:
        ``[{id, downloads, size_mb, downloaded}]``, best first — ``size_mb``
        None when the hub doesn't know it — and empty when the hub can't be
        reached, so the picker falls back to its curated list and typed ids.
    """
    import requests

    params: dict[str, str | int | list[str]] = {
        "filter": "sentence-transformers",
        # Asking for one extra field means naming every field wanted.
        "expand[]": ["downloads", "pipeline_tag", "tags", "safetensors"],
        "sort": "downloads",
        "direction": -1,
        # Asked for extra, since rerankers and remote-code models are dropped after.
        "limit": limit * 3,
    }
    if query.strip():
        params["search"] = query.strip()
    try:
        response = requests.get(_HUB_MODELS, params=params, timeout=_SEARCH_TIMEOUT_SECONDS)
        response.raise_for_status()
        found = response.json()
    except Exception:
        log.warning("Hugging Face model search failed", exc_info=True)
        return []
    if not isinstance(found, list):
        return []
    models = [
        {
            "id": entry["id"],
            "downloads": int(entry.get("downloads") or 0),
            "size_mb": _size_mb(entry.get("safetensors")),
            "downloaded": is_downloaded(entry["id"]),
        }
        for entry in found
        if isinstance(entry, dict)
        and isinstance(entry.get("id"), str)
        and entry.get("pipeline_tag") in _EMBEDDING_PIPELINES
        # Neither loads in sentence-transformers as the embedder calls it.
        and not _UNLOADABLE.intersection(entry.get("tags") or [])
    ]
    return models[:limit]
