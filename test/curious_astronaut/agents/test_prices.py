"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Model prices: read off the shipped table, refreshed once a day, never in the way.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

import genai_prices

from curious_astronaut.agents import prices


def test_prices_are_dollars_per_million_tokens():
    assert prices.price_of("anthropic", "claude-opus-5-6") == {
        "input": 4.0, "output": 20.0, "long": None,
    }
    assert prices.price_of("openai", "gpt-6.2-sol") == {
        "input": 2.0, "output": 10.0, "long": {"over": 272_000, "input": 4.0, "output": 15.0},
    }
    assert prices.prices_for("google", ["no-such-model"]) == {}


def test_the_table_is_asked_for_once_a_day_and_a_failure_is_quiet(monkeypatch):
    asked = []

    class Offline:
        def __enter__(self):
            asked.append(True)
            raise OSError("offline")

        def __exit__(self, *_):
            return None

    monkeypatch.setattr(genai_prices, "UpdatePrices", Offline)
    monkeypatch.setattr(prices, "_asked", None)
    prices.refresh()
    prices.refresh()
    assert len(asked) == 1
    monkeypatch.setattr(prices, "REFRESH_SECONDS", 0)
    prices.refresh()
    assert len(asked) == 2
