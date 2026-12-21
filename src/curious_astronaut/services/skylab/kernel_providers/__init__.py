"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Where Skylab's kernels run (v9.91.1, the Lab's stage 7, step 1): the seam
(``base``: a provider starts a kernel and returns a connection) and its
providers. Today there is one, ``local``: a process on this machine through
``jupyter_client``. A remote Jupyter server is next. See this package's
README.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from .base import KernelConnection, KernelProvider, NotReady
from .local import LocalConnection, LocalProvider

__all__ = ["KernelConnection", "KernelProvider", "LocalConnection", "LocalProvider", "NotReady"]
