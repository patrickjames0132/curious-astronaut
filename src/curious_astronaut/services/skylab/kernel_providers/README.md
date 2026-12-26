# `services/skylab/kernel_providers`

**Where Skylab's kernels run** (v9.91.1 and v10.18.0, the first two steps
of the Lab's stage 7 in `OnePager.md`): since v10.23.0, only on a Jupyter
server, when the local provider went with everything else Skylab did on
this machine. The kernel pool (`../kernels.py`) owns everything about
*using* a kernel: one per open notebook, the reader thread, routing output to
the cell that caused it, the restart gate, the keep-alive pings. This package
owns only *where the kernel is*: a provider starts one and hands back a
connection, and the pool drives it through that connection alone.

```
kernel_providers/
  base.py   — the seam: KernelProvider (start) and KernelConnection (send,
              receive, interrupt, restart, shut down)
  remote.py — kernels on a Jupyter server, over its REST API and websocket
              (v10.18.0): RemoteConnection, RemoteProvider; the server
              itself (address, token, requests) is `../server.py`'s
              JupyterServer since v10.23.0, shared with the file store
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
server only carries them over a websocket instead of ZeroMQ. So a
connection only has to deliver those dicts to the same two inboxes (the
local one, until v10.23.0, was a thin wrapper over `jupyter_client`). The pool's routing (`_to_event`, the shell
replies by `parent_header.msg_id`) stays provider-agnostic.

Three choices worth knowing:

- **`start` returns a ready kernel.** Waiting until it answers is the
  provider's job, and so is cleaning up when it never does: a failed start
  leaves nothing running.
- **`restart` waits too, and reads iopub while it does**, which is why the
  pool stops its reader before calling it. The local one hung the first
  test run when two threads read iopub at once (ZeroMQ sockets aren't
  thread-safe); any provider may assume one reader at a time.
- **No server is the pool's refusal, not a provider's**: `NoServer`
  (`../errors.py`) comes from `configured_provider()` before any provider
  exists. (`NotReady`, for a Python not built yet, went with the local
  provider in v10.23.0.)

## The remote provider (`remote.py`, v10.18.0)

A **Jupyter server by address and token** (`config.skylab.kernel_server`,
Settings → Skylab → Jupyter server), decided 2026-12-20 over driving the
docker CLI: one mechanism covers a container here (the `kernel` target of
the repo's `Dockerfile`, see `docs/docker.md`) and a machine of the
reader's own. It talks the standard kernel API: `POST /api/kernels` to
start, the `/api/kernels/<id>/channels` websocket for messages,
`interrupt`, `restart` and `DELETE` over REST. httpx and
`websockets.sync` are the `lab` extra's (both already come with
google-genai), imported through `optional.require`.

- **The server's root is Skylab's folder** (since v10.23.0 the files live
  there, `../stores/`). A kernel is started with `path`, the notebook's
  folder as the server names it (`workspace.server_folder`), which the
  server makes its working folder, so relative paths in a cell find the
  files beside the notebook.
- **The token never goes in a URL.** It rides in the `Authorization`
  header, on REST and on the websocket's handshake, so it stays out of
  the server's access log; a 401 or 403 is "refused the token".
  `JupyterServer.parse` takes a pasted `…/lab?token=…` link apart, and
  `plain_text_warning` flags plain http to any host that isn't this
  machine.
- **The reader thread sorts websocket frames into the two inboxes** the
  pool reads (iopub, shell), by each message's `channel`; binary frames
  (widget buffers) are dropped. The websocket survives a restart, so
  `restart` is the REST call, then the same wait for `kernel_info` as a
  start.
- **Ready means both channels answered** (v10.23.0). `wait_for_ready` sends
  `kernel_info` and waits for its shell reply *and* an iopub message
  parented by it, asking again until both come. After a restart the server
  could answer on shell before rejoining the new kernel's iopub, so the
  next cell's output, its idle included, never arrived and the cell hung;
  JupyterLab nudges the same way.
- **A kernel the server stops ends the connection.** After a `DELETE`
  (an idle cull, someone else's shutdown) the server keeps the websocket
  open and only broadcasts an iopub `shutdown_reply` with `restart:
  false`; found probing a real server, since without it a waiting cell
  hung forever. The connection closes on it and wakes both inboxes, the
  pool's reader fails, and `KernelPool._lost` forgets the kernel: its
  cells end `gone`, and the next request is the 404 the notebook already
  answers by starting a fresh kernel. `shutdown` ignores a 404, for a
  kernel already gone.

## Who uses it

Only `../kernels.py`: `KernelPool(provider=…)`; without one, each start
asks `configured_provider()`, which reads the Settings of that moment:
`RemoteProvider` with a server set, else `NoServer`. Settings' Check
(`POST /api/skylab/kernel-server/check`) uses `../server.py`'s
`JupyterServer` directly. Nothing else outside `services/skylab` imports
this package.

## Verified by

Kernels are tested through the pool, on a real Jupyter server, in
`test_kernels.py`, which also drives the pool through a **scripted fake
provider**: the proof that the pool needs nothing beyond the seam.
`test_remote.py` runs against a **real `jupyter_server`** (a dev
dependency; the `jupyter_server` fixture in the tests' `conftest.py`
starts one on a free port with a temporary root): the provider's settings,
shutdown removing the kernel there, a kernel the server drops ending its
cell `gone`, and a wrong token. The address parsing, the plain-http
warning, an unreachable server and the token kept in the header are
`test_server.py`'s, with `../server.py`.
CI's docker job also builds the `kernel` image and asks it for its
kernel specs.
