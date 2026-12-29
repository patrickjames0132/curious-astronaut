"""Copyright (c) 2026 Charles Patrick James. MIT License — see LICENSE.

Description:
Keeps other websites out of the app (v10.32.2).

The app has no login: whoever reaches it can read its settings, API keys
included, and change them. Listening on ``127.0.0.1`` keeps other *machines*
out, but not other *websites*: a page open in the reader's browser can send
requests to ``localhost`` from there. Two checks, before any route runs:

- **The Host must be ours.** A site can point its own domain at 127.0.0.1
  (DNS rebinding), and the browser then takes the app for part of that site,
  so the second check alone would pass. That takes a domain name, so
  ``localhost`` and plain IP addresses are fine, and any other name must be
  listed in ``server.allowed_hosts``.
- **The API answers only the app's own pages.** A browser says where a
  request came from, in ``Origin`` or, on the plain GETs that carry none (an
  ``<img>``), in ``Sec-Fetch-Site``. Refusing it here, rather than only
  leaving out CORS headers, also stops a request that acts without its
  answer being read.

A request with neither header isn't a web page's (curl, a script) and is
allowed: something already running on the machine is out of scope.

Authors:
Charles Patrick James
"""

from __future__ import annotations

import ipaddress
import logging
from urllib.parse import urlsplit

from flask import Flask, Response, jsonify, request

from .config import config

logger = logging.getLogger(__name__)

#: ``Sec-Fetch-Site`` values for a request another origin's page made.
#: ``same-site`` is one of them: ports don't count towards a site, so any
#: other server on localhost is "same-site" with the app.
_FOREIGN_SITES = frozenset({"cross-site", "same-site"})

_HOST_REFUSED = (
    "Curious Astronaut doesn't recognise the address it was opened at. Open it at "
    'localhost or an IP address, or add this name to "allowed_hosts" under "server" '
    "in config.json and restart."
)
_ORIGIN_REFUSED = "Curious Astronaut's API only answers its own pages."


def host_allowed(host: str) -> bool:
    """Whether a ``Host`` header names this app.

    Args:
        host: The header, with or without a port.

    Returns:
        True for ``localhost``, any IP address, and the configured names.
    """
    try:
        name = urlsplit(f"//{host}").hostname
    except ValueError:
        return False
    if not name:
        return False
    if name in {"localhost", *(allowed.lower() for allowed in config.server.allowed_hosts)}:
        return True
    try:
        ipaddress.ip_address(name)
    except ValueError:
        return False
    return True


def from_another_origin(host: str, origin: str | None, fetch_site: str | None) -> bool:
    """Whether another origin's page made a request.

    The origin's scheme isn't compared: behind a proxy that adds https, the
    page's is ``https`` and the app only ever sees http.

    Args:
        host: The ``Host`` header.
        origin: The ``Origin`` header, if sent. ``null`` (a sandboxed frame,
            a local file) matches no host.
        fetch_site: The ``Sec-Fetch-Site`` header, if sent.

    Returns:
        True when either header says so.
    """
    if fetch_site in _FOREIGN_SITES:
        return True
    return origin is not None and origin.lower().partition("://")[2] != host.lower()


def _refusal(message: str, as_json: bool) -> Response:
    """A 403 saying why.

    Args:
        message: The reason.
        as_json: The API's ``{error}`` shape, rather than plain text for a page.

    Returns:
        The response.
    """
    response = jsonify({"error": message}) if as_json else Response(message, mimetype="text/plain")
    response.status_code = 403
    return response


def _refuse_strangers() -> Response | None:
    """Refuse a request under another name, or another site's to the API.

    Returns:
        The 403, or None to let the request through.
    """
    host = request.headers.get("Host", "")
    is_api = request.path == "/api" or request.path.startswith("/api/")
    if not host_allowed(host):
        logger.warning("Refused a request for host %r", host)
        return _refusal(_HOST_REFUSED, is_api)
    origin = request.headers.get("Origin")
    if is_api and from_another_origin(host, origin, request.headers.get("Sec-Fetch-Site")):
        logger.warning("Refused another site's request to %r (origin %r)", request.path, origin)
        return _refusal(_ORIGIN_REFUSED, True)
    return None


def install(app: Flask) -> None:
    """Put the checks ahead of every route.

    Args:
        app: The app to guard.
    """
    app.before_request(_refuse_strangers)
