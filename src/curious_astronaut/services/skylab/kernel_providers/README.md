# `services/skylab/kernel_providers`

**Where Skylab's kernels run** (v9.91.1, the first step of the Lab's stage 7
in `OnePager.md`). The kernel pool (`../kernels.py`) owns everything about
*using* a kernel: one per open notebook, the reader thread, routing output to
the cell that caused it, the restart gate, the keep-alive pings. This package
owns only *where the kernel is*: a provider starts one and hands back a
connection, and the pool drives it through that connection alone.

```
kernel_providers/
  base.py   — the seam: KernelProvider (start) and KernelConnection (send,
              receive, interrupt, restart, shut down); NotReady
  local.py  — kernels as processes on this machine, through jupyter_client
              (everything v9.19.0–v9.91.0 did, moved here unchanged)
```

## Why a seam, and why this shape

Stage 7 lets the reader point Skylab at a **remote Jupyter server** (a local
Docker container, or their own AWS) by URL and token, and the
multi-language ticket needs other kernels again. Both are "start a kernel
somewhere else and talk Jupyter to it", so the seam is built once, as a pure
refactor, before either: nothing a reader sees changed in v9.91.1.

**The connection is shaped like `jupyter_client`'s blocking client**
(`execute`, `complete`, `inspect`, `get_iopub_msg`, `get_shell_msg`).
Jupyter's messages are the same dicts wherever the kernel runs; a remote
server only carries them over a websocket instead of ZeroMQ. So the local
connection is a thin wrapper, and a remote one only has to deliver those
dicts to the same two inboxes. The pool's routing (`_to_event`, the shell
replies by `parent_header.msg_id`) stays provider-agnostic.

Three choices worth knowing:

- **`start` returns a ready kernel.** Waiting until it answers is the
  provider's job, and so is cleaning up when it never does: a failed start
  leaves nothing running.
- **`restart` waits too, and reads iopub while it does**, which is why the
  pool stops its reader before calling it. The local one hung the first
  test run when two threads read iopub at once (ZeroMQ sockets aren't
  thread-safe); any provider may assume one reader at a time.
- **`NotReady` lives here**, since it is a provider that can't start yet
  (the notebooks' Python isn't built; later, no server configured).
  `kernels.NotReady` re-exports it, so the routes didn't change.

## The local provider (`local.py`)

Settled by stage 2's spike (2026-12-03) over `jupyter_server`: no second
server, port, token or websocket. It writes **the app's own kernel spec**
under the data folder and points a `KernelSpecManager` at that folder
alone, so the user's global Jupyter setup is never read or touched. Kernels
run in the notebooks' own Python (`../environment.py`), or, when a test
passes one, the given interpreter. A crash of the app takes its kernels with
it: ipykernel watches its parent process.

## Who uses it

Only `../kernels.py`: `KernelPool(provider=…)`, defaulting to
`LocalProvider(python)`. Nothing outside `services/skylab` imports this
package.

## Verified by

`test/curious_astronaut/services/skylab/kernel_providers/test_local.py`
checks the private kernel spec and the refusal before the Python is built.
The local kernels' behaviour is tested through the pool, against a real
ipykernel, in `test_kernels.py`, which also drives the pool through a
**scripted fake provider**: the proof that the pool needs nothing beyond
the seam.
