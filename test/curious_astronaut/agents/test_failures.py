"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Why a model call failed, in words (v9.109.0): each kind the reader can act
on says what to do, the provider's own message is quoted, and anything else
is named by its type, never silent.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import httpx
import pytest
from pydantic_ai.exceptions import ContentFilterError, ModelHTTPError, UnexpectedModelBehavior

from curious_astronaut.agents.failures import failure_reason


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
        (httpx.ReadTimeout("slow"), "the model took too long to answer: try again, or pick a faster model in Settings ▸ Agents"),
        (
            httpx.ConnectError("refused"),
            "couldn't reach the model provider: check the internet connection, or that a local model is running",
        ),
        (ContentFilterError("blocked"), "the model provider's content filter blocked the answer"),
        (UnexpectedModelBehavior("cut off"), "the model's answer came back broken (cut off): try again"),
        (RuntimeError("model down"), "RuntimeError: model down"),
        (RuntimeError(), "RuntimeError"),
    ],
)
def test_each_failure_says_why(error, expected):
    assert failure_reason(error) == expected
