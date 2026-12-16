"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Flask app factory for Curious Astronaut.

The API surface lives in ``routes/`` — one blueprint per concern (graph,
search, agents, sources, sessions). This module just builds the app, wires
those blueprints on, and (in production) serves the built React frontend.

See ``routes/README.md`` for the endpoint list.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging
import logging.handlers
import threading
from pathlib import Path

from flask import Flask, Response, jsonify, send_from_directory
from flask.json.provider import DefaultJSONProvider
from flask_cors import CORS

from .config import CHECKOUT_ROOT, config
from .routes import register_blueprints
from .storage import figures

# Where the built React app lives, which differs by how this package is running.
# Installed from a wheel it is bundled *inside* the package as `_frontend/`
# (see hatch_build.py); in a checkout it is `frontend/dist`, written by
# `npm run build` and gitignored. Prefer the bundled copy when present so an
# installed copy never depends on a checkout being nearby, and fall back to the
# checkout so `npm run build` keeps taking effect during development without a
# reinstall. Module-level so tests can point it elsewhere.
_BUNDLED_FRONTEND = Path(__file__).resolve().parent / "_frontend"
FRONTEND_DIST = (
    _BUNDLED_FRONTEND
    if _BUNDLED_FRONTEND.is_dir()
    else (CHECKOUT_ROOT or Path(__file__).resolve().parents[2]) / "frontend" / "dist"
)


def create_app() -> Flask:
    """Build the Flask app: logging, CORS, blueprints, health, SPA serving.

    A factory (not a module-level app) so each test builds a fresh,
    isolated instance.

    Returns:
        The configured Flask app.
    """
    # Emit tracebacks + client chatter to the console *and* a rotating file
    # (data/curious-astronaut.log — same dir as the SQLite caches) so failures survive
    # after the terminal scrolls away. DEBUG level when config.server.debug
    # is set, else INFO. force=True: create_app() can run more than once in
    # a process (tests build a fresh app per test), and each call should
    # retarget the file handler at that run's data_dir.
    config.storage.ensure_dirs()
    logging.basicConfig(
        level=logging.DEBUG if config.server.debug else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
        handlers=[
            logging.StreamHandler(),
            logging.handlers.RotatingFileHandler(
                config.storage.data_dir / "curious-astronaut.log", maxBytes=5_000_000, backupCount=3
            ),
        ],
        force=True,
    )
    app = Flask(__name__, static_folder=None)
    # Keep JSON keys in the order we put them — the settings modal round-trips
    # the config file through the API, and Flask's default alphabetical sort
    # was silently reordering the file on every save. (isinstance narrowing:
    # ``app.json`` is typed as the abstract provider, which has no sort_keys.)
    if isinstance(app.json, DefaultJSONProvider):
        app.json.sort_keys = False
    # Books can be large — allow generous uploads for source ingestion.
    app.config["MAX_CONTENT_LENGTH"] = 256 * 1024 * 1024  # 256 MB
    # Allow the Vite dev server (localhost:5173) to call the API during
    # development.
    CORS(app, resources={r"/api/*": {"origins": "*"}})
    register_blueprints(app)

    @app.get("/api/health")
    def health() -> Response:
        """Liveness check.

        Returns:
            JSON ``{status: "ok"}`` — config validity is already proven by
            the process being up (the config loads, fully validated, at
            import).
        """
        return jsonify({"status": "ok"})

    @app.get("/")
    @app.get("/<path:path>")
    def serve_frontend(path: str = "") -> Response:
        """Serve the built React frontend (SPA fallback to index.html).

        Args:
            path: The requested path; real files under ``frontend/dist`` are
                served directly, anything else falls back to ``index.html``.

        Returns:
            The static file or index.html — or a plain-text hint when the
            frontend hasn't been built yet.
        """
        if FRONTEND_DIST.exists():
            target = FRONTEND_DIST / path
            if path and target.is_file():
                return send_from_directory(FRONTEND_DIST, path)
            return send_from_directory(FRONTEND_DIST, "index.html")
        return Response(
            "Frontend not built yet. Run `npm run build` in the frontend/ folder, "
            "or use the Vite dev server (`npm run dev`) during development.",
            mimetype="text/plain",
        )

    return app


def _sweep_pinned_figures() -> None:
    """Run the pinned-figure sweep, logging instead of raising: it's housekeeping."""
    try:
        figures.sweep_unreferenced()
    except Exception:
        logging.getLogger(__name__).warning("pinned-figure sweep failed", exc_info=True)


def main(host: str | None = None, port: int | None = None) -> None:
    """Run the Flask dev server (the `serve` CLI command lands here).

    ``threaded=True`` lets the frontend stream SSE (lecture/ask) while other
    requests (graph, figures) are served concurrently. ``debug`` follows
    config — the old app hardcoded ``debug=True``, running the reloader and
    interactive debugger on every "production" serve.

    Args:
        host: Interface to bind; falls back to ``config.server.host`` when None
            (the `serve --host` override).
        port: Port to bind; falls back to ``config.server.port`` when None (the
            `serve --port` override).

    Returns:
        None (blocks until the server exits).
    """
    app = create_app()
    # Drop pinned figures nothing links any more (storage/figures.py), off
    # the request path: it reads every saved exploration that links one.
    threading.Thread(target=_sweep_pinned_figures, name="figure-sweep", daemon=True).start()
    app.run(
        host=config.server.host if host is None else host,
        port=config.server.port if port is None else port,
        debug=config.server.debug,
        threaded=True,
    )


if __name__ == "__main__":
    main()
