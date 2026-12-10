"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Local text embeddings for semantic search, via sentence-transformers.

The model is loaded lazily and cached process-wide the first time an embedding is
actually needed, so importing this module never pays the (large) torch import +
model-load cost. Everything degrades gracefully: if sentence-transformers isn't
installed or the model can't load, ``available()`` returns False and callers
report that instead of crashing.

Embeddings are L2-normalized, so a dot product equals cosine similarity — the
distance metric configured on the sqlite-vec table (see ``store``).

The model runs on whatever ``config.sources.embedding.device`` selects — by
default "auto", i.e. sentence-transformers' own detection, which lands on the
GPU when torch has a CUDA build. Ingest is where that matters: it embeds
thousands of chunks in batches, while a single query embedding is dominated by
overhead either way.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging

from ... import optional
from ...config import config

log = logging.getLogger(__name__)

# Cached singletons. `_model` is the loaded SentenceTransformer; `_load_failed`
# flips True after a failed attempt so we don't retry (and re-log) every query.
# Both are tagged with the config that produced them (`_loaded_for`): the
# settings modal applies a saved config live, and a changed model id or device
# has to drop the cached model — or a failed attempt — rather than pin the
# process to whatever config.json said at first use.
_model = None
_load_failed = False
_loaded_for: tuple[str, str] | None = None


def _config_key() -> tuple[str, str]:
    """The config facts that decide which model is loaded, as a cache key.

    Returns:
        The embedding model id and device string.
    """
    return (config.sources.embedding.model, config.sources.embedding.device)


def _resolve_device() -> str | None:
    """Turn ``config.sources.embedding.device`` into a device for sentence-transformers.

    "auto" (the default) deliberately resolves to None — which tells
    sentence-transformers to run its own detection. That's better than a
    hand-rolled ``torch.cuda.is_available()`` ladder here: it already knows
    about cuda, mps, xpu and npu, and it stays right as torch grows new
    backends. We only override when the config names a device explicitly.

    Returns:
        The configured torch device string, or None to let sentence-transformers
        choose.
    """
    configured = config.sources.embedding.device.strip()
    if not configured or configured.lower() == "auto":
        return None
    return configured


def _load_model():
    """Load (or return the cached) sentence-transformers model.

    The first call pays the torch import + model download/load; afterwards the
    singleton is returned. A failed load is remembered so subsequent calls don't
    retry (and re-log) on every query.

    An explicitly configured device that won't load (a CUDA build without a GPU,
    a typo, a busy device) falls back to CPU rather than taking semantic search
    down with it — slow beats unavailable.

    Returns:
        The loaded ``SentenceTransformer``, or None when semantic search is
        disabled, the package is missing, or the model failed to load.
    """
    global _model, _load_failed, _loaded_for
    # Off is a config state, not a failure: nothing is loaded and nothing is
    # remembered, so flipping the switch back on in settings works at once.
    if not config.sources.semantic_enabled:
        return None
    if _loaded_for != _config_key():
        _model, _load_failed, _loaded_for = None, False, _config_key()
    if _model is not None or _load_failed:
        return _model
    # Asked before doing, so a lean install reports a *configuration* rather
    # than logging a traceback: the caller already treats None as "no semantic
    # search", and an exception dump here would read like a crash for what is
    # a supported way to install Curious Astronaut.
    if not optional.available("sources"):
        log.info(
            "Semantic search over uploaded sources is not installed "
            "(the 'sources' extra); falling back to lexical search only."
        )
        _load_failed = True
        return None
    model_id = config.sources.embedding.model
    try:
        from sentence_transformers import SentenceTransformer

        device = _resolve_device()
        log.info("Loading embedding model %s (device=%s) …", model_id, device or "auto")
        try:
            _model = SentenceTransformer(model_id, device=device)
        except Exception:
            if device is None:
                raise
            log.exception(
                "Could not load embedding model %s on configured device %r; "
                "falling back to CPU. Set config.sources.embedding.device to a "
                "valid torch device (or 'auto') to silence this.",
                model_id, device,
            )
            _model = SentenceTransformer(model_id, device="cpu")
        log.info("Embedding model %s ready on device %s", model_id, _model.device)
        return _model
    except Exception:
        log.exception("Could not load embedding model %s", model_id)
        _load_failed = True
        return None


def available() -> bool:
    """Report whether the embedding model is usable.

    Note the first call may be slow — it triggers the lazy model load.

    Returns:
        True when the model loaded (so semantic search can run); False when
        disabled or the load failed.
    """
    return _load_model() is not None


def embed_texts(texts: list[str], *, batch_size: int = 64) -> list[list[float]] | None:
    """Embed a batch of documents.

    Args:
        texts: The passages to embed (stored chunks — no query prefix).
        batch_size: Encoder batch size.

    Returns:
        One L2-normalized vector per input text (so dot product = cosine
        similarity), or None when the model is unavailable or ``texts`` is empty.
    """
    model = _load_model()
    if model is None or not texts:
        return None
    vectors = model.encode(
        texts,
        normalize_embeddings=True,
        convert_to_numpy=True,
        batch_size=batch_size,
        show_progress_bar=False,
    )
    return [vector.tolist() for vector in vectors]


def count_tokens(texts: list[str]) -> list[int] | None:
    """Count each text's word-pieces, the way the embedder will read it.

    What chunking measures when its unit is tokens. Counted without the
    model's special tokens (``[CLS]``/``[SEP]``); :func:`max_tokens` already
    leaves room for those.

    Args:
        texts: The texts to measure.

    Returns:
        One count per text, or None when the model is unavailable.
    """
    model = _load_model()
    if model is None:
        return None
    if not texts:
        return []
    encoded = model.tokenizer(texts, add_special_tokens=False)["input_ids"]
    return [len(ids) for ids in encoded]


def dimension() -> int | None:
    """How many numbers the model's vectors hold — 384 for MiniLM.

    Read from the model rather than configured: the library's vector table is
    made this wide on its first ingest, and a library made by another model
    is re-embedded rather than reconfigured (``store.embedded_with``).

    Returns:
        The vector size, or None when the model is unavailable.
    """
    model = _load_model()
    if model is None:
        return None
    return int(model.get_embedding_dimension())


def model_id() -> str:
    """The configured embedding model — what new vectors are made with.

    Returns:
        The sentence-transformers model id from ``config.sources.embedding``.
    """
    return config.sources.embedding.model


def max_tokens() -> int | None:
    """How many word-pieces of a passage the embedder actually reads.

    The model's input limit (``max_seq_length`` — 256 for MiniLM) less its
    two special tokens. Anything past it is truncated: embedded into nothing.

    Returns:
        The passage budget in tokens, or None when the model is unavailable.
    """
    model = _load_model()
    if model is None:
        return None
    return int(model.max_seq_length) - 2


def embed_query(text: str) -> list[float] | None:
    """Embed a single search query.

    Prepends ``config.sources.embedding.query_prefix`` (empty by default) so
    asymmetric-retrieval models like bge-small get their expected query
    instruction, while stored passages (``embed_texts``) stay un-prefixed.

    Args:
        text: The query text.

    Returns:
        The L2-normalized query vector, or None when the model is unavailable.
    """
    result = embed_texts([config.sources.embedding.query_prefix + text])
    return result[0] if result else None
