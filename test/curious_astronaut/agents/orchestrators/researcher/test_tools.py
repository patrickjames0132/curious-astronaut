"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Tool functions tested directly, without a full agent run: remember_known
(Memory, 2026-12-30; renamed from "What You Know" 2026-12-31), which is
plain Python over storage/known and needs no model or run context.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from curious_astronaut.agents.orchestrators.researcher.tools import remember_known
from curious_astronaut.storage import known


def test_remember_known_records_what_the_reader_said():
    reply = remember_known(None, "  Linear algebra  ")
    assert "Linear algebra" in reply
    assert [item["title"] for item in known.list_items()] == ["Linear algebra"]


def test_remember_known_refuses_a_blank_title():
    reply = remember_known(None, "   ")
    assert known.list_items() == []
    assert "No title" in reply
