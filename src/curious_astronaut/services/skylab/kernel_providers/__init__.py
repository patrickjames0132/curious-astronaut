"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Where Skylab's kernels run (v9.91.1, the Lab's stage 7, step 1): the seam
(``base``: a provider starts a kernel and returns a connection) and, since
v10.25.0, its one provider: ``remote``, a kernel on the Jupyter server that
holds Skylab's folder (v10.18.0). See this package's README.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from .base import KernelConnection, KernelProvider
from .remote import RemoteConnection, RemoteProvider

__all__ = ["KernelConnection", "KernelProvider", "RemoteConnection", "RemoteProvider"]
