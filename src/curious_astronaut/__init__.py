"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Curious Astronaut — an interactive citation/similarity graph explorer with an AI
teacher that narrates a field's history over the graph.

The package name predates the "Curious Astronaut" rename: the repo began life as a daily
arXiv digest app, and that era is retired. The single source of truth for the
version is ``pyproject.toml``.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

import os

# pydantic-ai (2.83+) prints a banner when imported and asks PyPI once a day
# whether it is out of date. The app makes no network call its user didn't
# ask for, and the banner is noise in the server's log (Patrick, 2026-12-22), so
# both are off unless the environment already says otherwise. Set here, the
# package's first import, so they're in place before anything loads it.
os.environ.setdefault("PYDANTIC_AI_NO_BANNER", "1")
os.environ.setdefault("PYDANTIC_AI_NO_VERSION_CHECK", "1")
