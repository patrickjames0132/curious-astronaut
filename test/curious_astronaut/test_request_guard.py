"""Copyright (c) 2026 Charles Patrick James. MIT License — see LICENSE.

Description:
Other websites can't use the app's API (v10.32.2): through a real app, since
what matters is that no route runs and no header lets a page read an answer.

Authors:
Charles Patrick James
"""

from __future__ import annotations

import pytest

from curious_astronaut import app as app_module
from curious_astronaut.config import config

HERE = "localhost:8000"


@pytest.fixture
def web():
    return app_module.create_app().test_client()


def _get(web, path="/api/settings", host=HERE, origin=None, site=None):
    sent = {"Host": host, "Origin": origin, "Sec-Fetch-Site": site}
    return web.get(path, headers={name: value for name, value in sent.items() if value})


@pytest.mark.parametrize(
    ("origin", "site"),
    [
        ("https://evil.example", None),
        ("null", None),  # a sandboxed frame, or a local file
        ("http://localhost:3000", None),  # another server on this machine
        ("http://localhost:8000.evil.example", None),
        (None, "cross-site"),  # an <img> or <script>: no Origin
        (None, "same-site"),
    ],
)
def test_another_sites_request_is_refused_and_unreadable(web, origin, site):
    response = _get(web, origin=origin, site=site)
    assert response.status_code == 403
    assert set(response.json) == {"error"}
    assert "Access-Control-Allow-Origin" not in response.headers


def test_a_preflight_grants_nothing(web):
    response = web.options(
        "/api/settings",
        headers={
            "Host": HERE,
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "PUT",
        },
    )
    assert response.status_code == 403
    assert not [name for name, _ in response.headers if name.startswith("Access-Control")]


def test_a_foreign_post_never_reaches_its_route():
    """Hiding the answer isn't enough: a simple POST acts without being read."""
    app = app_module.create_app()
    ran = []

    @app.post("/api/probe")
    def probe():
        ran.append(True)
        return "ran"

    web = app.test_client()
    simple = {"Host": HERE, "Content-Type": "text/plain"}
    refused = web.post("/api/probe", headers={**simple, "Origin": "https://evil.example"})
    assert refused.status_code == 403
    assert ran == []
    assert web.post("/api/probe", headers={**simple, "Origin": f"http://{HERE}"}).data == b"ran"


@pytest.mark.parametrize(
    ("origin", "site"),
    [
        (None, None),  # curl, a script
        (f"http://{HERE}", "same-origin"),
        (None, "none"),  # typed into the address bar
        (f"https://{HERE}", None),  # behind a proxy that adds https
    ],
)
def test_the_apps_own_requests_pass(web, origin, site):
    assert _get(web, "/api/health", origin=origin, site=site).status_code == 200


@pytest.mark.parametrize(
    "host", ["localhost", "LOCALHOST:8000", "127.0.0.1:5000", "[::1]:5000", "192.168.1.20:5000"]
)
def test_localhost_and_ip_addresses_are_ours(web, host):
    assert _get(web, "/api/health", host=host, origin=f"http://{host}").status_code == 200


@pytest.mark.parametrize(
    "host",
    ["evil.example", "evil.example:8000", "localhost.evil.example", "127.0.0.1.evil.example"],
)
def test_a_rebound_domain_is_refused_even_as_same_origin(web, host):
    response = _get(web, host=host, origin=f"http://{host}", site="same-origin")
    assert response.status_code == 403
    page = _get(web, "/", host=host)
    assert page.status_code == 403
    assert page.mimetype == "text/plain"
    assert b"allowed_hosts" in page.data


def test_a_configured_name_is_ours(web, monkeypatch):
    monkeypatch.setattr(config.server, "allowed_hosts", ["Astronaut.example"])
    origin = "https://astronaut.example"
    assert _get(web, "/api/health", host="astronaut.example", origin=origin).status_code == 200
    assert _get(web, "/api/health", host="other.example").status_code == 403
