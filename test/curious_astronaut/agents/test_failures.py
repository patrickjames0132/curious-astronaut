"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Why a model call failed, in words (v10.1.0): each kind the reader can act
on says what to do, the provider's own message is quoted, and anything else
is named by its type, never silent.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import httpx2
import pytest
from pydantic_ai.exceptions import ContentFilterError, ModelHTTPError, UnexpectedModelBehavior

from curious_astronaut.agents.failures import (
    VendorBlank,
    failure_message,
    failure_reason,
    known_reason,
)


@pytest.mark.parametrize(
    ("error", "expected"),
    [
        (
            ModelHTTPError(401, "gpt", {"error": {"message": "Incorrect API key"}}),
            "the model provider refused the API key (Incorrect API key): check it in Settings ▸ Model Providers",
        ),
        (ModelHTTPError(404, "gpt-9", None), "the provider has no model called “gpt-9”: pick another in Settings ▸ Agents"),
        (
            ModelHTTPError(429, "gpt", {"error": {"message": "Rate limit reached"}}),
            "the model provider's rate limit was reached (Rate limit reached): wait a minute and try again",
        ),
        (ModelHTTPError(529, "claude", "Overloaded"), "the model provider had an error (HTTP 529) (Overloaded): try again shortly"),
        (ModelHTTPError(400, "gpt", None), "the model provider turned the request down (HTTP 400)"),
        (httpx2.ReadTimeout("slow"), "the model took too long to answer: try again, or pick a faster model in Settings ▸ Agents"),
        (
            httpx2.ConnectError("refused"),
            "couldn't reach the model provider: check the internet connection, or that a local model is running",
        ),
        (ContentFilterError("blocked"), "the model provider's content filter blocked the answer"),
        (UnexpectedModelBehavior("cut off"), "the model's answer came back broken (cut off): try again"),
        (RuntimeError("model down."), "model down"),
        (KeyError("chunks"), "KeyError: 'chunks'"),
        (RuntimeError(), "RuntimeError"),
        (VendorBlank("dev words", "the tutor runs on Anthropic, which isn't set up"), "the tutor runs on Anthropic, which isn't set up"),
    ],
)
def test_each_failure_says_why(error, expected):
    assert failure_reason(error) == expected


def test_the_message_and_the_stream():
    assert failure_message("draw this", httpx2.ReadTimeout("slow")).startswith(
        "Nova couldn't draw this: the model took too long to answer"
    )
    assert failure_message("draw this", RuntimeError("model down")) == "Nova couldn't draw this: model down."
    # A stream keeps an error it doesn't know in its own words.
    assert known_reason(RuntimeError("Semantic Scholar is unavailable — try again.")) is None
