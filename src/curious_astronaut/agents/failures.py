"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Why a model call failed, in words a reader can act on (v9.109.0). A route
that catches an agent's failure used to answer "Nova couldn't draw this —
try again" whatever happened, which says nothing about whether trying again
could help. ``failure_reason`` sorts the failure into what the reader can do
something about: a key the provider refused, a model it doesn't have, a rate limit,
the provider down or unreachable, a model that took too long, an answer cut
off or blocked. Anything else is named by its type and message, so it is
never silent. (No model set up at all is the caller's to check first, with
``factory.agent_ready``, rather than a failure to sort.)

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import httpx
from pydantic_ai.exceptions import (
    ContentFilterError,
    ModelAPIError,
    ModelHTTPError,
    UnexpectedModelBehavior,
    UsageLimitExceeded,
)

#: The most of a provider's own message, or an unknown error's, quoted.
QUOTE_LIMIT = 200


def _provider_message(body: object) -> str:
    """The provider's own explanation from an error body, when it gave one.

    Args:
        body: The HTTP error's body, as pydantic-ai kept it.

    Returns:
        Its message, trimmed, or empty.
    """
    if isinstance(body, dict):
        inner = body.get("error", body)
        if isinstance(inner, dict) and isinstance(inner.get("message"), str):
            return inner["message"].strip()[:QUOTE_LIMIT]
        if isinstance(inner, str):
            return inner.strip()[:QUOTE_LIMIT]
    if isinstance(body, str):
        return body.strip()[:QUOTE_LIMIT]
    return ""


def failure_reason(error: BaseException) -> str:
    """Say why a model call failed, and what might fix it.

    Args:
        error: What the call raised.

    Returns:
        One sentence, without a closing full stop, e.g. "the model provider's
        rate limit was reached: wait a minute and try again".
    """
    if isinstance(error, ModelHTTPError):
        said = _provider_message(error.body)
        suffix = f" ({said})" if said else ""
        status = error.status_code
        if status in (401, 403):
            return f"the model provider refused the API key{suffix}: check it in Settings ▸ Model Providers"
        if status == 404:
            return f"the provider has no model called “{error.model_name}”{suffix}: pick another in Settings ▸ Agents"
        if status == 429:
            return f"the model provider's rate limit was reached{suffix}: wait a minute and try again"
        if status >= 500:
            return f"the model provider had an error (HTTP {status}){suffix}: try again shortly"
        return f"the model provider turned the request down (HTTP {status}){suffix}"
    if isinstance(error, httpx.TimeoutException | TimeoutError):
        return "the model took too long to answer: try again, or pick a faster model in Settings ▸ Agents"
    if isinstance(error, httpx.TransportError | ConnectionError):
        return "couldn't reach the model provider: check the internet connection, or that a local model is running"
    if isinstance(error, ModelAPIError):
        return f"couldn't reach the model provider ({str(error.message)[:QUOTE_LIMIT]})"
    if isinstance(error, ContentFilterError):
        return "the model provider's content filter blocked the answer"
    if isinstance(error, UsageLimitExceeded):
        return f"the answer ran past its limit ({error})"
    if isinstance(error, UnexpectedModelBehavior):
        return f"the model's answer came back broken ({str(error)[:QUOTE_LIMIT]}): try again"
    message = str(error).strip()
    return f"{type(error).__name__}: {message[:QUOTE_LIMIT]}" if message else type(error).__name__
