"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The sync event bridge: a single stream driven to its final result, and —
the regression — many streams driven concurrently over the one shared loop
without an ``Event loop is closed`` (the failure that hit when several lectures
played at once, each formerly on its own per-call loop over the shared client).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import threading

from pydantic import BaseModel, ConfigDict
from pydantic_ai import Agent
from pydantic_ai.messages import FinalResultEvent, PartStartEvent, TextPart
from pydantic_ai.models.function import DeltaToolCall, FunctionModel
from pydantic_ai.profiles import ModelProfile
from pydantic_ai.run import AgentRunResultEvent

from curious_astronaut.agents import streams


class _Out(BaseModel):
    """A tiny structured output so the run streams via the final_result tool."""

    model_config = ConfigDict(extra="forbid")

    value: str


def _agent(value: str) -> Agent[None, _Out]:
    """An agent whose model streams ``{"value": value}`` as final_result args,
    split across two chunks so the run produces several stream events."""

    async def stream(messages, info):
        payload = json.dumps({"value": value})
        half = len(payload) // 2
        yield {0: DeltaToolCall(name="final_result", json_args=payload[:half])}
        yield {0: DeltaToolCall(json_args=payload[half:])}

    return Agent(FunctionModel(stream_function=stream), output_type=_Out)


def _final_output(agent: Agent[None, _Out]) -> _Out | None:
    """Drive an agent to completion and return its final structured output."""
    result: _Out | None = None
    for event in streams.drive(agent, "go"):
        if isinstance(event, AgentRunResultEvent):
            result = event.result.output
    return result


def test_drive_runs_a_stream_to_its_final_result():
    assert _final_output(_agent("hello")) == _Out(value="hello")


def test_drive_handles_many_concurrent_streams():
    # Each thread drives its own stream; before the shared-loop bridge, running
    # several at once (separate per-call loops over the one client) tore the
    # loop out mid-run. They must now all finish, each with its own output.
    agents = {index: _agent(f"v{index}") for index in range(8)}
    results: dict[int, _Out | None] = {}
    errors: list[Exception] = []

    def worker(index: int, agent: Agent[None, _Out]) -> None:
        try:
            results[index] = _final_output(agent)
        except Exception as error:  # pragma: no cover - the regression path
            errors.append(error)

    threads = [
        threading.Thread(target=worker, args=(index, agent))
        for index, agent in agents.items()
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert not errors
    assert results == {index: _Out(value=f"v{index}") for index in range(8)}


def test_no_agent_runs_off_the_shared_loop():
    """Every agent call goes through the shared loop: ``drive`` for streams,
    ``run`` for one-shot results. ``Agent.run_sync`` spins its own event loop,
    and since the v8.14.1 SDK upgrade (anthropic 1.x) a connection the shared
    client opened on that loop can't be reused on the shared one: a TL;DR or a
    tutor expansion followed by any streamed answer died with "bound to a
    different event loop" (docs/bugs/)."""
    from pathlib import Path

    from curious_astronaut import agents

    offenders = [
        f"{source.relative_to(Path(agents.__file__).parents[1])}:{number}"
        for source in sorted(Path(agents.__file__).parents[1].rglob("*.py"))
        for number, line in enumerate(source.read_text(encoding="utf-8").splitlines(), 1)
        if ".run_sync(" in line
    ]
    assert offenders == [], f"use streams.run(agent.run(...)) instead: {offenders}"


class _Prose(BaseModel):
    """An output with prose in it, as ``streams.prose`` reads."""

    text: str


SENTENCE = "Q-learning learns the value of each action, one step at a time."


def _pieces(document: str) -> list[str]:
    """A document cut into the small chunks a model streams."""
    return [document[start : start + 8] for start in range(0, len(document), 8)]


def _streamed(model: FunctionModel) -> list[str]:
    """The pieces of prose an agent on this model streams."""
    outcome: list[_Prose] = []
    pieces = list(streams.prose(Agent(model, output_type=_Prose), "go", outcome))
    assert "".join(pieces) == outcome[0].text == SENTENCE
    return pieces


def test_output_written_as_text_streams():
    # PydanticAI 2.83 has Claude write its output as JSON text, not as the
    # output tool's arguments; reading only those, every answer landed at once
    # (v10.41.1, docs/bugs/).
    async def write(_messages, info):
        assert not info.output_tools
        for piece in _pieces(json.dumps({"text": SENTENCE})):
            yield piece

    native = ModelProfile(supports_json_schema_output=True, default_structured_output_mode="native")
    assert len(_streamed(FunctionModel(stream_function=write, profile=native))) > 3


def test_output_sent_as_a_tool_call_streams_and_narration_beside_it_does_not():
    async def write(_messages, _info):
        yield '{"text": "Narration, not the answer."}'
        pieces = _pieces(json.dumps({"text": SENTENCE}))
        yield {1: DeltaToolCall(name=streams.OUTPUT_TOOL, json_args=pieces[0])}
        for piece in pieces[1:]:
            yield {1: DeltaToolCall(json_args=piece)}

    assert len(_streamed(FunctionModel(stream_function=write))) > 3


def test_a_new_text_block_starts_the_output_over():
    # Anthropic's docs: read JSON from the last text block, as an earlier one
    # can hold unfinished JSON.
    reader = streams.OutputReader()
    reader.feed(PartStartEvent(index=0, part=TextPart(content='{"text": "Unfin')))
    assert reader.json == ""  # not yet known to be the output
    reader.feed(FinalResultEvent(tool_name=None, tool_call_id=None))
    reader.feed(PartStartEvent(index=1, part=TextPart(content='{"text": "Whole"}')))
    assert reader.json == '{"text": "Whole"}'
