"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Shared plumbing for consuming a PydanticAI run synchronously, one event
at a time.

``run_stream_events`` is async-only, but every workflow here is a sync
generator (Flask streams them as SSE). ``drive`` bridges the gap: it runs
the stream on a shared background event loop and yields each event as it
arrives — the caller stays a plain generator, and tool events / output deltas
flow out live.

This is the bridge the researcher was built on, promoted to a shared module when
the lecturer needed it too: the sync convenience wrapper
(``run_stream_sync().stream_output()``) turned out to deliver structured
output in one burst at the end against the live API — narration "streamed"
all at once. Driving the raw event stream is what actually streams.

**One persistent loop, not a fresh one per call.** The agents (and their one
shared Anthropic ``AsyncClient``) are module-level singletons, but an earlier
``drive`` opened a *new* event loop per call and closed it at the end. Under
concurrency — several lectures playing at once, each on its own Flask thread and
so its own loop — every call reused the single httpx connection pool, which
binds to the first loop that touches it; the first loop to close then tore the
pool out from under the still-running streams, surfacing as ``Event loop is
closed``. Running everything on one long-lived loop (reached from any request
thread via ``run_coroutine_threadsafe``) fixes it: httpx multiplexes concurrent
requests on a single loop safely.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import asyncio
import logging
import threading
from concurrent.futures import Future
from typing import Any, AsyncIterator, Coroutine, Iterator, Protocol, TypeVar

from pydantic_ai import Agent
from pydantic_ai.messages import (
    AgentStreamEvent,
    PartDeltaEvent,
    PartStartEvent,
    ToolCallPart,
    ToolCallPartDelta,
)
from pydantic_ai.run import AgentRunResultEvent
from pydantic_core import from_json

log = logging.getLogger(__name__)

OUTPUT_TOOL = "final_result"
"""PydanticAI's default output-tool name — structured final results stream
as this tool call's argument deltas."""


def partial_text(args_json: str, field: str = "text") -> str:
    """A string field's value out of a partially-streamed output-tool args JSON.

    ``allow_partial="trailing-strings"`` keeps the truncated tail of the
    in-flight string, so prose streams smoothly instead of buffering until
    the field closes. Shared by every agent that streams a structured
    result's prose (the researcher, and the lecturer's beats) — structured
    output is the house
    answer to tool-call narration: text a model emits *outside* its final
    result is ignored instead of streamed-then-disavowed.

    Args:
        args_json: The output tool call's JSON args accumulated so far.
        field: The string field to extract.

    Returns:
        The field's current value; ``""`` while it's undecodable or absent.
    """
    try:
        parsed = from_json(args_json, allow_partial="trailing-strings")
    except ValueError:
        return ""
    value = parsed.get(field) if isinstance(parsed, dict) else None
    return value if isinstance(value, str) else ""

_Result = TypeVar("_Result")


class HasText(Protocol):
    """An agent's output with prose in it, for :func:`prose`."""

    text: str


_Prose = TypeVar("_Prose", bound=HasText)


class _AsyncRunner:
    """A single long-lived asyncio loop on a daemon thread.

    All agent async work runs here so the Anthropic ``AsyncClient``'s httpx
    connection pool stays bound to one loop for the process's life. Request
    threads submit coroutines with ``run`` and block until each completes,
    while the loop keeps serving every other in-flight stream — the concurrency
    model asyncio is built for.
    """

    def __init__(self) -> None:
        self._loop = asyncio.new_event_loop()
        thread = threading.Thread(
            target=self._serve, name="atlas-agent-loop", daemon=True
        )
        thread.start()

    def _serve(self) -> None:
        asyncio.set_event_loop(self._loop)
        self._loop.run_forever()

    def submit(self, coro: Coroutine[Any, Any, _Result]) -> Future[_Result]:
        """Schedule a coroutine on the shared loop WITHOUT waiting for it.

        The half of ``run`` a streaming caller needs: it wants the agent
        working while it drains progress from the side and yields frames, so
        it cannot block on the result first.

        Args:
            coro: The coroutine to schedule.

        Returns:
            A ``concurrent.futures.Future`` for the result — poll it, or call
            ``result()`` once the progress side has run dry.
        """
        return asyncio.run_coroutine_threadsafe(coro, self._loop)

    def run(self, coro: Coroutine[Any, Any, _Result]) -> _Result:
        """Run a coroutine to completion on the shared loop.

        Args:
            coro: The coroutine to schedule on the background loop.

        Returns:
            The coroutine's result, once it completes. The calling (request)
            thread blocks until then; any exception the coroutine raises
            propagates here.
        """
        return asyncio.run_coroutine_threadsafe(coro, self._loop).result()


# Created once at import — the process-wide loop every ``drive`` call shares.
_runner = _AsyncRunner()


def submit(coro: Coroutine[Any, Any, _Result]) -> Future[_Result]:
    """Schedule one coroutine on the shared agent loop without waiting.

    For a route that streams its own progress while an agent runs (direct
    search): it drains a queue the agent's tools push into and yields SSE
    frames, then takes the result off this future at the end.

    Args:
        coro: The coroutine to run.

    Returns:
        A ``concurrent.futures.Future`` for its result.
    """
    return _runner.submit(coro)


def run(coro: Coroutine[Any, Any, _Result]) -> _Result:
    """Run one coroutine to completion on the shared agent loop.

    The plain-request counterpart to :func:`drive`: an agent that returns a
    value rather than a stream (the direct-search scout) still has to run on
    *this* loop, not a fresh ``asyncio.run`` — the Anthropic ``AsyncClient``'s
    connection pool is bound to it for the process's life, and a second loop
    gets a pool it cannot reuse.

    Args:
        coro: The coroutine to run.

    Returns:
        Its result. The calling request thread blocks until it completes, and
        any exception it raises propagates here.
    """
    return _runner.run(coro)


def prose(agent: Agent[Any, _Prose], prompt: str, outcome: list[_Prose], **kwargs: Any) -> Iterator[str]:
    """Run an agent with no tools of its own and stream its result's ``text``.

    Args:
        agent: The agent; its output model has a ``text`` field.
        prompt: The run's user prompt.
        outcome: Filled in with the finished output once the run ends.
        **kwargs: Passed to :func:`drive` (``model=…``).

    Yields:
        Each piece of ``text`` as it is written.

    Raises:
        RuntimeError: When the run ends without a result.
    """
    output_part: int | None = None
    args_buffer = ""
    emitted = ""
    for event in drive(agent, prompt, **kwargs):
        if isinstance(event, PartStartEvent) and isinstance(event.part, ToolCallPart):
            # A second start is a draft the model was sent back over (its
            # arguments didn't validate): read the new one.
            if event.part.tool_name != OUTPUT_TOOL:
                continue
            output_part = event.index
            args_buffer = event.part.args if isinstance(event.part.args, str) else ""
        elif (
            isinstance(event, PartDeltaEvent)
            and event.index == output_part
            and isinstance(event.delta, ToolCallPartDelta)
            and isinstance(event.delta.args_delta, str)
        ):
            args_buffer += event.delta.args_delta
        elif isinstance(event, AgentRunResultEvent):
            outcome.append(event.result.output)
            continue
        else:
            continue
        grown = partial_text(args_buffer)
        if len(grown) > len(emitted):
            yield grown[len(emitted) :]
            emitted = grown
    if not outcome:  # pragma: no cover — the run raises before this
        raise RuntimeError("the run ended without a result")
    remainder = outcome[-1].text[len(emitted) :]
    if remainder:
        yield remainder


_STREAM_DONE = object()
"""Sentinel for an exhausted stream — cleaner than threading a raw
``StopAsyncIteration`` back through a cross-thread future."""


async def _anext_or_done(stream: AsyncIterator[Any]) -> Any:
    """Pull the next stream event, or the ``_STREAM_DONE`` sentinel at the end."""
    try:
        return await anext(stream)
    except StopAsyncIteration:
        return _STREAM_DONE


def terminated(events_in: Iterator[Any]) -> Iterator[Any]:
    """Wrap a workflow's events so the stream always ends with Done or Error.

    The one contract the frontend depends on: a stream that simply stops looks
    identical to one still working, and the panel waits forever. This used to
    live in an ``orchestrator.run`` that every workflow was funnelled through;
    with the routes calling agents directly (v7.0.0) it belongs here, as the
    shared plumbing it always was — a workflow is responsible for its events,
    not for how a transport learns it finished.

    Args:
        events_in: The workflow's own event stream.

    Yields:
        Every event the workflow produced, then exactly one ``Done`` on
        success or ``Error`` on failure — always last, whatever happens.
    """
    from . import events as events_mod
    from .failures import failure_message, known_reason

    try:
        yield from events_in
    except Exception as exc:
        log.exception("workflow failed")
        # A model's failure said in words (v10.2.0): raw, a provider's was
        # "status_code: 429, model_name: …, body: …". Any other error keeps
        # its own message: the workflows raise theirs already worded.
        known = known_reason(exc)
        message = f"Nova couldn't finish: {known}." if known else str(exc).strip()
        yield events_mod.Error(message=message or failure_message("finish", exc))
        return
    yield events_mod.Done()


class _Tick:
    """The type of :data:`TICK`."""

    def __repr__(self) -> str:
        """Name it in logs and test failures.

        Returns:
            ``TICK``.
        """
        return "TICK"


TICK = _Tick()
"""What :func:`drive` yields when its heartbeat passes with no event: a
chance for the caller to flush what a still-running tool has queued."""


def drive(
    agent: Agent[Any, Any], *args: Any, heartbeat: float | None = None, **kwargs: Any
) -> Iterator[AgentStreamEvent | AgentRunResultEvent[Any] | _Tick]:
    """Run an agent and yield its stream events synchronously.

    **The heartbeat** (Skylab stage 5): the model's stream says nothing while
    a tool runs, so whatever the tool queues for the reader waits for the
    tool to finish. That's fine for a search, but not for a notebook cell
    whose output should fill in as it prints. With a heartbeat, ``drive``
    also yields :data:`TICK` each time that many seconds pass with no event,
    and the caller drains its queue on it.

    Args:
        agent: The PydanticAI agent to run.
        *args: Positional arguments for ``run_stream_events`` (the prompt).
        heartbeat: Seconds of quiet before each :data:`TICK`, or
            None (the default) to wait for each event however long it takes.
        **kwargs: Keyword arguments for ``run_stream_events`` (deps,
            message_history, usage_limits, ...).

    Yields:
        Every ``AgentStreamEvent``, then the final ``AgentRunResultEvent``,
        with :data:`TICK` between them when a heartbeat is set.
        The async context manager is exited whether the consumer finishes,
        raises, or abandons the generator early. Each event is awaited on the
        shared background loop (see ``_AsyncRunner``).
    """
    stream_ctx = agent.run_stream_events(*args, **kwargs)
    stream = _runner.run(stream_ctx.__aenter__())
    pending: Future[Any] | None = None
    try:
        while True:
            pending = _runner.submit(_anext_or_done(stream))
            while True:
                try:
                    event = pending.result(timeout=heartbeat)
                    break
                except TimeoutError:
                    yield TICK
            if event is _STREAM_DONE:
                break
            yield event
    finally:
        # Abandoned between ticks: stop the read still in flight before
        # closing the stream it reads.
        if pending is not None and not pending.done():
            pending.cancel()
        _runner.run(stream_ctx.__aexit__(None, None, None))
