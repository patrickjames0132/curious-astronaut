"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
What a model costs, for Settings to show beside it (Patrick, 2026-12-31).

No vendor's listing says, so the prices are ``genai-prices``', the table
PydanticAI already ships with. It comes with the package and is refreshed
from its own site at most once a day, so a price that moved shows without an
upgrade here; offline, the shipped ones stand. Nothing about the reader is
sent, only the request for the table.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import time
from typing import TypedDict

log = logging.getLogger(__name__)

#: How long a fetched table is good for, in seconds.
REFRESH_SECONDS = 86_400

#: How long Settings may wait for a fresh table, in seconds.
WAIT_SECONDS = 3.0

#: When the table was last asked for, by the monotonic clock; None for never.
_asked: float | None = None


class LongPrice(TypedDict):
    """Dollars per million tokens for a request of more than ``over`` tokens."""

    over: int
    input: float
    output: float


class Price(TypedDict):
    """Dollars per million tokens, and for long requests when they cost more."""

    input: float
    output: float
    long: LongPrice | None


def refresh() -> None:
    """Fetch the price table again, at most once a day. Never raises.

    A failed fetch counts as asked, so an offline machine waits once.
    """
    global _asked
    now = time.monotonic()
    if _asked is not None and now - _asked < REFRESH_SECONDS:
        return
    _asked = now
    try:
        from genai_prices import UpdatePrices

        with UpdatePrices() as updater:
            updater.wait(WAIT_SECONDS)
    except Exception:
        log.warning("couldn't refresh model prices; using the shipped ones", exc_info=True)


def price_of(vendor: str, model: str) -> Price | None:
    """One model's list price.

    Args:
        vendor: The vendor key.
        model: The model id.

    Returns:
        Its price, or None when the table doesn't have it.
    """
    from genai_prices import Usage, calc_price
    from genai_prices.types import TieredPrices

    try:
        found = calc_price(Usage(), model, provider_id=vendor).model_price
    except LookupError:
        return None
    sides = [side for side in (found.input_mtok, found.output_mtok) if side is not None]
    if len(sides) < 2:
        return None
    usual = [float(side.base if isinstance(side, TieredPrices) else side) for side in sides]
    # The first step up; no vendor here has a second.
    steps = [side.tiers[0] if isinstance(side, TieredPrices) else None for side in sides]
    start = next((step.start for step in steps if step), None)
    long: LongPrice | None = None
    if start is not None:
        dear = [float(step.price) if step else usual[at] for at, step in enumerate(steps)]
        long = {"over": start, "input": dear[0], "output": dear[1]}
    return {"input": usual[0], "output": usual[1], "long": long}


def prices_for(vendor: str, models: list[str]) -> dict[str, Price]:
    """The list prices of a vendor's models.

    Args:
        vendor: The vendor key.
        models: The model ids.

    Returns:
        ``{model id: price}``, without the ones that have none.
    """
    return {name: price for name in models if (price := price_of(vendor, name))}
