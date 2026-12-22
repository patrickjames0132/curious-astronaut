"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The reviewer: the Criticisms card's themes — what later papers objected to
in a paper, quoted from the sentences in which they cite it.

* ``main``   — the judge, group, address and place ``Agent``s, their
  output models, the id, way and quote verification, and the ``review``,
  ``address`` and ``place`` entry points.
* ``config`` — the borrowed agent ids, the system prompts, and the batch
  sizes.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from .main import (
    Candidate,
    Criticism,
    Pin,
    Pins,
    Review,
    Sentence,
    Target,
    Theme,
    Way,
    Ways,
    address,
    address_agent,
    group_agent,
    judge_agent,
    place,
    place_agent,
    review,
    verify,
    verify_pins,
    verify_ways,
)

__all__ = [
    "Candidate",
    "Criticism",
    "Pin",
    "Pins",
    "Review",
    "Sentence",
    "Target",
    "Theme",
    "Way",
    "Ways",
    "address",
    "address_agent",
    "group_agent",
    "judge_agent",
    "place",
    "place_agent",
    "review",
    "verify",
    "verify_pins",
    "verify_ways",
]
