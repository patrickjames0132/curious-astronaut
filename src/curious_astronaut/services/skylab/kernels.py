"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The kernels behind Skylab's notebooks (v9.19.0): **one per open notebook**,
so the browser only ever talks to our Flask app (a cell runs on a POST, its
output comes back over SSE).

**Where a kernel runs is a provider's business** (``kernel_providers``,
v9.91.1): the pool asks its provider to start one and gets back a
connection, and drives it through that alone. Unless a test fixes one, the
provider is chosen **each time a kernel starts**, from Settings: a Jupyter
server when ``skylab.kernel_server.url`` is set (v10.18.0), else a process
here, in the notebooks' own Python. So a change in Settings applies to the
next notebook opened, and kernels already running stay where they are.

**One reader per kernel.** Each kernel's iopub messages (its output) come in
on one socket. A daemon thread reads it and puts each message on the queue of
the cell that caused it (its ``parent_header``'s ``msg_id``); ``stream`` drains
one cell's queue for the route's SSE. **Nothing else may read that socket
while the reader runs**: ZeroMQ sockets aren't thread-safe, and
a restart's wait for the new kernel reads iopub too, so a restart
stops the reader, waits, and starts a fresh one (a concurrent read hung the
first test run). The reader also drains the shell channel's replies, under
the kernel's lock (the only other user of that socket is ``execute``), so
they never pile up unread. A cell's queue exists from the moment it
is sent (registered under the kernel's lock in the same breath as the send),
so not even its first message can arrive before anyone is listening.

**Outputs travel in ``.ipynb`` form** (``output_type``, ``data``, ``text``…),
so the browser appends them to the cell as they are and saves them unchanged.

A kernel lives until its notebook closes (``shutdown``), or the app exits
(``shutdown_all``, registered at exit).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import atexit
import logging
import queue
import threading
import uuid
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from ...config import config
from .kernel_providers import (
    KernelConnection,
    KernelProvider,
    KernelServer,
    LocalProvider,
    RemoteProvider,
)
from .kernel_providers import NotReady as NotReady  # re-exported: the routes catch kernels.NotReady
from .workspace import SkylabError

logger = logging.getLogger(__name__)

#: How long a cell's stream waits for news before sending a keep-alive, in
#: seconds: long enough to be quiet, short enough that nothing between the
#: browser and the app gives up on an idle connection during a slow cell.
KEEPALIVE_SECONDS = 15.0

#: How long a completion or docs request waits for the kernel, in seconds. A
#: kernel busy running a cell answers only after it: better no suggestions
#: than a frozen editor.
ASK_TIMEOUT = 3.0

#: How long the reader waits on the output socket per loop, in seconds: also
#: how late a completion's reply can be noticed, so it stays short.
POLL_SECONDS = 0.1

#: How long a kernel may take to start answering, in seconds.
READY_TIMEOUT = 60.0

#: Put on every waiting cell's queue when its kernel restarts or stops, so
#: its stream ends instead of waiting for an idle that will never come.
_GONE: dict[str, Any] = {"type": "gone"}


class NoSuchKernel(SkylabError):
    """That kernel isn't running (closed, or the app restarted)."""


@dataclass
class _Kernel:
    """One running kernel and the plumbing around it."""

    connection: KernelConnection
    #: Each sent cell's inbox, by its message id.
    cells: dict[str, queue.Queue[dict[str, Any]]] = field(default_factory=dict)
    lock: threading.Lock = field(default_factory=threading.Lock)
    #: Held for the whole of a restart; a cell sent meanwhile waits at it, so
    #: it runs on the new kernel instead of vanishing into the old one.
    gate: threading.Lock = field(default_factory=threading.Lock)
    #: Stops the current reader thread (each reader gets its own).
    stop: threading.Event = field(default_factory=threading.Event)
    reader: threading.Thread | None = None
    #: Shell requests waiting for their reply (completion, docs), by message id.
    replies: dict[str, queue.Queue[dict[str, Any]]] = field(default_factory=dict)


def _to_event(message: dict[str, Any]) -> dict[str, Any] | None:
    """Turn one iopub message into what a cell's stream sends, or nothing.

    Args:
        message: The kernel's message.

    Returns:
        ``{"type": "count"|"output"|"clear"|"done", …}``, or None for a
        message a cell doesn't show (busy, comm traffic…).
    """
    kind = message["msg_type"]
    content = message["content"]
    if kind == "status":
        return {"type": "done"} if content.get("execution_state") == "idle" else None
    if kind == "execute_input":
        return {"type": "count", "execution_count": content.get("execution_count")}
    if kind == "stream":
        return {
            "type": "output",
            "output": {"output_type": "stream", "name": content["name"], "text": content["text"]},
        }
    if kind in ("display_data", "execute_result"):
        output = {"output_type": kind, "data": content.get("data", {}), "metadata": content.get("metadata", {})}
        if kind == "execute_result":
            output["execution_count"] = content.get("execution_count")
        return {"type": "output", "output": output}
    if kind == "error":
        return {
            "type": "output",
            "output": {
                "output_type": "error",
                "ename": content.get("ename", ""),
                "evalue": content.get("evalue", ""),
                "traceback": content.get("traceback", []),
            },
        }
    if kind == "clear_output":
        return {"type": "clear", "wait": bool(content.get("wait"))}
    return None


def configured_server() -> KernelServer | None:
    """The Jupyter server Settings names, if any.

    Returns:
        The server, or None when notebooks run on this computer.
    """
    settings = config.skylab.kernel_server
    return KernelServer.parse(settings.url, settings.token) if settings.url.strip() else None


def configured_provider() -> KernelProvider:
    """Where a kernel started now should run, as Settings say.

    Returns:
        A remote provider when a Jupyter server is set, else a local one.
    """
    server = configured_server()
    if server is None:
        return LocalProvider()
    return RemoteProvider(server, config.storage.skylab_root)


class KernelPool:
    """The running kernels, one per open notebook."""

    def __init__(self, python: Path | None = None, provider: KernelProvider | None = None) -> None:
        """Make an empty pool.

        Args:
            python: The interpreter local kernels run in (tests pass the
                app's own, which has ipykernel as a dev dependency): fixes
                the provider to a local one. Ignored with ``provider``.
            provider: Where kernels run, fixed. With neither, each start
                chooses from Settings (:func:`configured_provider`).
        """
        self._provider: KernelProvider | None = provider
        if provider is None and python is not None:
            self._provider = LocalProvider(python)
        self._kernels: dict[str, _Kernel] = {}
        self._lock = threading.Lock()

    def start(self, cwd: Path) -> str:
        """Start a kernel for a notebook.

        Args:
            cwd: Its working directory: the notebook's folder, so relative
                paths in its code mean what they look like.

        Returns:
            The kernel's id.
        """
        provider = self._provider if self._provider is not None else configured_provider()
        kernel = _Kernel(connection=provider.start(cwd, READY_TIMEOUT))
        kernel_id = uuid.uuid4().hex
        self._start_reader(kernel)
        with self._lock:
            self._kernels[kernel_id] = kernel
        return kernel_id

    def _start_reader(self, kernel: _Kernel) -> None:
        """Start a fresh reader thread for a kernel, with its own stop flag.

        Args:
            kernel: The kernel to read.
        """
        stop = threading.Event()
        kernel.stop = stop
        kernel.reader = threading.Thread(
            target=self._pump, args=(kernel, stop), name="skylab-iopub", daemon=True
        )
        kernel.reader.start()

    @staticmethod
    def _stop_reader(kernel: _Kernel) -> None:
        """Stop a kernel's reader and wait for it to let go of the sockets.

        Args:
            kernel: The kernel.
        """
        kernel.stop.set()
        if kernel.reader is not None and kernel.reader is not threading.current_thread():
            kernel.reader.join(timeout=5)
        kernel.reader = None

    def _pump(self, kernel: _Kernel, stop: threading.Event) -> None:
        """Read a kernel's output and hand each message to its cell. A thread.

        Args:
            kernel: The kernel to read.
            stop: This reader's own stop flag.
        """
        while not stop.is_set():
            try:
                self._drain_shell(kernel)
                message = kernel.connection.get_iopub_msg(POLL_SECONDS)
            except queue.Empty:
                continue
            except Exception:  # the channel closed under us: the kernel is going
                if not stop.is_set():
                    logger.exception("Skylab kernel output reader stopped")
                    self._lost(kernel)
                return
            event = _to_event(message)
            if event is None:
                continue
            with kernel.lock:
                inbox = kernel.cells.get(message["parent_header"].get("msg_id", ""))
            if inbox is not None:
                inbox.put(event)

    def _lost(self, kernel: _Kernel) -> None:
        """Forget a kernel whose connection died under its reader.

        Not a stop anyone asked for: a remote server stopped the kernel
        (culled as idle, say) or went away (v10.18.0). Its waiting cells end
        ``gone`` rather than ping forever, and the pool drops it, so the
        next request for it is :class:`NoSuchKernel`: the notebook takes
        that 404 as its cue to start a fresh kernel and say so, as after an
        app restart.

        Args:
            kernel: The kernel.
        """
        with self._lock:
            for kernel_id, held in list(self._kernels.items()):
                if held is kernel:
                    del self._kernels[kernel_id]
        self._abandon_cells(kernel)
        try:
            kernel.connection.shutdown()
        except Exception:
            logger.warning("A lost Skylab kernel didn't shut down cleanly", exc_info=True)

    @staticmethod
    def _drain_shell(kernel: _Kernel) -> None:
        """Route the shell channel's replies: to whoever asked, or away.

        A completion's or docs request's reply goes to the request waiting
        for it (v9.20.0). A cell's ``execute_reply`` is thrown away:
        everything a cell shows arrives on iopub, and its reply only says it
        finished, which iopub's ``idle`` already did. Unread, the replies
        would pile up for the life of the kernel.

        Args:
            kernel: The kernel.
        """
        with kernel.lock:
            while True:
                try:
                    reply = kernel.connection.get_shell_msg(0)
                except queue.Empty:
                    return
                waiting = kernel.replies.pop(reply["parent_header"].get("msg_id", ""), None)
                if waiting is not None:
                    waiting.put(reply["content"])

    def _ask(self, kernel_id: str, request: str, code: str, cursor: int) -> dict[str, Any] | None:
        """Send a shell request and wait (briefly) for its reply.

        Args:
            kernel_id: The kernel.
            request: ``complete`` or ``inspect``.
            code: The cell's source.
            cursor: The cursor's offset in it.

        Returns:
            The reply's content, or None when the kernel didn't answer within
            :data:`ASK_TIMEOUT` (busy running a cell, most likely).
        """
        kernel = self._get(kernel_id)
        inbox: queue.Queue[dict[str, Any]] = queue.Queue()
        with kernel.gate, kernel.lock:
            send = (
                kernel.connection.complete if request == "complete" else kernel.connection.inspect
            )
            message_id = send(code, cursor)
            kernel.replies[message_id] = inbox
        try:
            return inbox.get(timeout=ASK_TIMEOUT)
        except queue.Empty:
            with kernel.lock:
                kernel.replies.pop(message_id, None)
            return None

    def complete(self, kernel_id: str, code: str, cursor: int) -> dict[str, Any]:
        """What could be typed at the cursor, from the live kernel.

        Because it is the kernel answering, it knows the notebook's real
        variables: ``df.`` lists the DataFrame's actual columns.

        Args:
            kernel_id: The notebook's kernel.
            code: The cell's source.
            cursor: The cursor's offset in it.

        Returns:
            ``{matches, start, end, types}``: the suggestions, the span of
            ``code`` they replace, and each one's kind where the kernel says
            (``function``, ``class``…); no matches if it didn't answer.
        """
        reply = self._ask(kernel_id, "complete", code, cursor)
        if not reply or reply.get("status") != "ok":
            return {"matches": [], "start": cursor, "end": cursor, "types": {}}
        kinds = reply.get("metadata", {}).get("_jupyter_types_experimental", [])
        return {
            "matches": list(reply.get("matches", [])),
            "start": reply.get("cursor_start", cursor),
            "end": reply.get("cursor_end", cursor),
            "types": {kind["text"]: kind.get("type", "") for kind in kinds if "text" in kind},
        }

    def inspect(self, kernel_id: str, code: str, cursor: int) -> str | None:
        """The docs for the name at the cursor, from the live kernel.

        Args:
            kernel_id: The notebook's kernel.
            code: The cell's source.
            cursor: The cursor's offset in it.

        Returns:
            The signature and docstring as plain text (with IPython's ANSI
            colours), or None when there's nothing there or no answer.
        """
        reply = self._ask(kernel_id, "inspect", code, cursor)
        if not reply or reply.get("status") != "ok" or not reply.get("found"):
            return None
        text = reply.get("data", {}).get("text/plain")
        return text if isinstance(text, str) else None

    def _get(self, kernel_id: str) -> _Kernel:
        """A running kernel by id.

        Args:
            kernel_id: Its id.

        Returns:
            The kernel.

        Raises:
            NoSuchKernel: It isn't running.
        """
        with self._lock:
            kernel = self._kernels.get(kernel_id)
        if kernel is None:
            raise NoSuchKernel("That notebook's kernel isn't running any more.")
        return kernel

    def execute(self, kernel_id: str, code: str) -> str:
        """Send a cell's code to its kernel.

        Args:
            kernel_id: The kernel.
            code: The cell's source.

        Returns:
            The cell's id, to stream its output by.
        """
        kernel = self._get(kernel_id)
        with kernel.gate, kernel.lock:
            cell_id = kernel.connection.execute(code)
            kernel.cells[cell_id] = queue.Queue()
        return cell_id

    def stream(self, kernel_id: str, cell_id: str) -> Iterator[dict[str, Any]]:
        """A cell's output as it happens, until it finishes.

        Checks the kernel and the cell **now**, before handing back the
        events: a generator doesn't run until it's iterated, by which time
        the route has already started its streamed response.

        Args:
            kernel_id: The kernel.
            cell_id: The cell, as ``execute`` returned it.

        Returns:
            ``count``, ``output`` and ``clear`` events, a ``ping`` every
            :data:`KEEPALIVE_SECONDS` of quiet, and finally ``done`` (or
            ``gone``, if the kernel restarted or stopped first).

        Raises:
            NoSuchKernel: The kernel isn't running, or the cell isn't.
        """
        kernel = self._get(kernel_id)
        with kernel.lock:
            inbox = kernel.cells.get(cell_id)
        if inbox is None:
            raise NoSuchKernel("That cell isn't running.")
        return self._events(kernel, cell_id, inbox)

    @staticmethod
    def _events(
        kernel: _Kernel, cell_id: str, inbox: queue.Queue[dict[str, Any]]
    ) -> Iterator[dict[str, Any]]:
        """Drain one cell's inbox until it finishes.

        Args:
            kernel: Its kernel.
            cell_id: The cell.
            inbox: Its queue.

        Yields:
            Its events, as :meth:`stream` describes.
        """
        try:
            while True:
                try:
                    event = inbox.get(timeout=KEEPALIVE_SECONDS)
                except queue.Empty:
                    yield {"type": "ping"}
                    continue
                yield event
                if event["type"] in ("done", "gone"):
                    return
        finally:
            with kernel.lock:
                kernel.cells.pop(cell_id, None)

    def _abandon_cells(self, kernel: _Kernel) -> None:
        """End every waiting cell's stream: its kernel restarted or stopped.

        Args:
            kernel: The kernel.
        """
        with kernel.lock:
            inboxes = list(kernel.cells.values())
            kernel.cells.clear()
        for inbox in inboxes:
            inbox.put(_GONE)

    def interrupt(self, kernel_id: str) -> None:
        """Stop the running cell (a KeyboardInterrupt in it); the kernel lives on.

        Args:
            kernel_id: The kernel.
        """
        self._get(kernel_id).connection.interrupt()

    def restart(self, kernel_id: str) -> None:
        """Restart a kernel: every variable goes, the notebook stays.

        Args:
            kernel_id: The kernel.
        """
        kernel = self._get(kernel_id)
        with kernel.gate:
            self._stop_reader(kernel)
            self._abandon_cells(kernel)
            try:
                # Nobody else reads the channels now: waiting reads iopub too.
                kernel.connection.restart(READY_TIMEOUT)
            finally:
                self._start_reader(kernel)

    def shutdown(self, kernel_id: str) -> None:
        """Stop a kernel for good: its notebook closed.

        Args:
            kernel_id: The kernel; one already gone is fine.
        """
        with self._lock:
            kernel = self._kernels.pop(kernel_id, None)
        if kernel is None:
            return
        self._stop_reader(kernel)
        self._abandon_cells(kernel)
        try:
            kernel.connection.shutdown()
        except Exception:
            logger.exception("Skylab kernel didn't shut down cleanly")

    def shutdown_all(self) -> None:
        """Stop every kernel: the app is exiting."""
        with self._lock:
            ids = list(self._kernels)
        for kernel_id in ids:
            self.shutdown(kernel_id)

    def is_running(self, kernel_id: str) -> bool:
        """Whether a kernel is running.

        Args:
            kernel_id: Its id.

        Returns:
            True when it's in the pool.
        """
        with self._lock:
            return kernel_id in self._kernels

    def running(self) -> int:
        """How many kernels are running.

        Returns:
            The count.
        """
        with self._lock:
            return len(self._kernels)


#: The app's kernels.
pool = KernelPool()
atexit.register(pool.shutdown_all)
