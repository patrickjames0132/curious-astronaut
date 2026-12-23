"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Why a model call failed, in words a reader can act on (v10.1.0). A route
that catches an agent's failure used to answer "Nova couldn't draw this —
try again" whatever happened, which says nothing about whether trying again
could help. ``failure_reason`` sorts the failure into what the reader can do
something about: a key the provider refused, a model it doesn't have, a rate limit,
the provider down or unreachable, a model that took too long, an answer cut
off or blocked. Anything else is named by its type and message, so it is
never silent (a generic error, often one of ours already in words, by its
message alone). Every Nova route that catches a failure answers with
``failure_message`` (v10.2.0); a streamed run's ``Error`` event uses
``known_reason`` (``streams.terminated``), keeping any other error's own
message, since the workflows raise theirs already worded.

A model that isn't set up at all is a failure too: ``factory`` raises
``NotSetUp`` (a missing agent entry, a vendor with no key), which carries
its own reader-facing reason alongside the developer's message.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

# The model SDKs' HTTP client since pydantic-ai 2.83 (anthropic 2.25, openai):
# their timeouts and dropped connections are raised as httpx2's, and plain
# httpx is no longer installed.
import httpx2
from pydantic_ai.exceptions import (
    ContentFilterError,
    ModelAPIError,
    ModelHTTPError,
    UnexpectedModelBehavior,
    UsageLimitExceeded,
)

#: The most of a provider's own message, or an unknown error's, quoted.
QUOTE_LIMIT = 200


class NotSetUp(Exception):
    """An agent can't run because its model isn't set up (v10.2.0).

    The factory's own failures, raised before any call: no entry for the
    agent, or a vendor with nothing filled in. The message is the
    developer's (what config.json lacks); ``reason`` is the reader's.
    """

    def __init__(self, message: str, reason: str) -> None:
        """Hold both wordings.

        Args:
            message: What config.json lacks, for the log.
            reason: What the reader can do about it, for the screen.
        """
        super().__init__(message)
        self.reason = reason


class NoAgentEntry(NotSetUp, LookupError):
    """No ``config.llm.agents`` entry for the agent asked for."""


class VendorBlank(NotSetUp, ValueError):
    """The agent's vendor has nothing filled in (no key, no address)."""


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


def known_reason(error: BaseException) -> str | None:
    """Say why a model call failed, when it is a failure this module knows.

    Args:
        error: What the call raised.

    Returns:
        One sentence, without a closing full stop, e.g. "the model provider's
        rate limit was reached: wait a minute and try again"; None for any
        other error, whose own message is the best account of it.
    """
    if isinstance(error, NotSetUp):
        return error.reason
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
    if isinstance(error, httpx2.TimeoutException | TimeoutError):
        return "the model took too long to answer: try again, or pick a faster model in Settings ▸ Agents"
    if isinstance(error, httpx2.TransportError | ConnectionError):
        return "couldn't reach the model provider: check the internet connection, or that a local model is running"
    if isinstance(error, ModelAPIError):
        return f"couldn't reach the model provider ({str(error.message)[:QUOTE_LIMIT]})"
    if isinstance(error, ContentFilterError):
        return "the model provider's content filter blocked the answer"
    if isinstance(error, UsageLimitExceeded):
        return f"the answer ran past its limit ({error})"
    if isinstance(error, UnexpectedModelBehavior):
        return f"the model's answer came back broken ({str(error)[:QUOTE_LIMIT]}): try again"
    return None


#: Errors too generic for their name to tell the reader anything: their
#: message is the whole account (often one of ours, already in words).
GENERIC = (RuntimeError, ValueError)


def failure_reason(error: BaseException) -> str:
    """Say why a call failed, and what might fix it: always something.

    Args:
        error: What the call raised.

    Returns:
        ``known_reason``'s sentence, else the error's own message (with its
        type, unless that is a generic one), else its type alone.
    """
    known = known_reason(error)
    if known is not None:
        return known
    message = str(error).strip()[:QUOTE_LIMIT].rstrip(".")
    if not message:
        return type(error).__name__
    return message if type(error) in GENERIC else f"{type(error).__name__}: {message}"




def failure_message(doing: str, error: BaseException) -> str:
    """The whole sentence a Nova route answers with when a call fails.

    Args:
        doing: What Nova was doing, as a verb phrase ("draw this").
        error: What the call raised.

    Returns:
        E.g. "Nova couldn't draw this: the model provider's rate limit was
        reached: wait a minute and try again."
    """
    return f"Nova couldn't {doing}: {failure_reason(error)}."
