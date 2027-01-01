"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The Flask API surface, split into one blueprint per concern.

``app.py`` calls :func:`register_blueprints` to wire them all onto the app.
Each route module owns its endpoints and any small per-concern helpers (SSE
framing, arXiv-id normalization) so the app factory stays thin.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from flask import Flask

from .agents import bp as agents_bp
from .attachments import bp as attachments_bp
from .frontier import bp as frontier_bp
from .graph import bp as graph_bp
from .knowledge import bp as knowledge_bp
from .known import bp as known_bp
from .reviews import bp as reviews_bp
from .search import bp as search_bp
from .sessions import bp as sessions_bp
from .settings import bp as settings_bp
from .skills import bp as skills_bp
from .skylab import bp as skylab_bp
from .skylab_kernels import bp as skylab_kernels_bp
from .sources import bp as sources_bp
from .watch import bp as watch_bp

# Order is cosmetic — every route carries its own full /api/... path, so
# there's no prefix overlap between blueprints.
ALL_BLUEPRINTS = [
    graph_bp,
    search_bp,
    agents_bp,
    knowledge_bp,
    known_bp,
    reviews_bp,
    frontier_bp,
    sessions_bp,
    sources_bp,
    attachments_bp,
    settings_bp,
    skills_bp,
    skylab_bp,
    skylab_kernels_bp,
    watch_bp,
]


def register_blueprints(app: Flask) -> None:
    """Register every route blueprint onto the app.

    Args:
        app: The Flask app under construction.
    """
    for bp in ALL_BLUEPRINTS:
        app.register_blueprint(bp)
