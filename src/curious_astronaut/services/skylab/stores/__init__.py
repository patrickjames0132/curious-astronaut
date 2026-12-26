"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Where Skylab's files are (v10.25.0, the Lab's stage 7, step 3): the seam
(``base``: a store lists, reads and writes the Skylab folder by
workspace-relative path) and its one store: ``jupyter``, the folder on a
Jupyter server, over its contents API.
See this package's README.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from .base import Entry, Store, is_within, join, parent
from .jupyter import HiddenRefused, JupyterStore

__all__ = ["Entry", "HiddenRefused", "JupyterStore", "Store", "is_within", "join", "parent"]
