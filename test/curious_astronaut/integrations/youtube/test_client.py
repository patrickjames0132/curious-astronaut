"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The YouTube client: the key in a header and never the URL, videos that can't
be shown left out, details kept and then dropped, and failures in the
reader's words.

urlopen is faked directly — no network.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import io
import json
import urllib.error
import urllib.parse

import pytest

from curious_astronaut.config import config
from curious_astronaut.integrations import youtube
from curious_astronaut.integrations.youtube import client
from curious_astronaut.storage import cache

FIRST, SECOND = "aircAruvnKk", "IHZwWFHWa-w"


def _item(video_id: str, **status) -> dict:
    """A ``videos.list`` item.

    Args:
        video_id: Its id.
        **status: Status fields to override.

    Returns:
        The item.
    """
    return {
        "id": video_id,
        "snippet": {"title": "Neural networks", "channelTitle": "3Blue1Brown",
                    "description": "What is\n a network?", "publishedAt": "2017-10-05T00:00:00Z",
                    "liveBroadcastContent": "none"},
        "contentDetails": {"duration": "PT18M40S"},
        "statistics": {"viewCount": "1000"},
        "status": {"embeddable": True, "privacyStatus": "public", **status},
    }


@pytest.fixture
def api(monkeypatch):
    """A keyed client over scripted answers; yields ``(answers, requests)``."""
    answers: list = []
    requests: list = []

    def urlopen(request, timeout):
        requests.append(request)
        answer = answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return io.BytesIO(json.dumps(answer).encode())

    monkeypatch.setattr(config.providers.youtube, "api_key", "SECRET")
    monkeypatch.setattr(client.urllib.request, "urlopen", urlopen)
    return answers, requests


def test_a_search_is_looked_up_and_keeps_its_order(api):
    answers, requests = api
    answers += [{"items": [{"id": {"videoId": FIRST}}, {"id": {"videoId": SECOND}}]},
                {"items": [_item(SECOND), _item(FIRST)]}]
    videos = youtube.search("neural networks explained")
    assert [video.id for video in videos] == [FIRST, SECOND]
    assert (videos[0].seconds, videos[0].views, videos[0].published) == (1120, 1000, "2017-10-05")
    assert videos[0].description == "What is a network?"
    query = urllib.parse.parse_qs(urllib.parse.urlparse(requests[0].full_url).query)
    assert query["videoEmbeddable"] == ["true"] and query["type"] == ["video"]
    assert all("SECRET" not in request.full_url for request in requests)
    assert requests[0].get_header("X-goog-api-key") == "SECRET"


def test_a_video_gone_or_not_embeddable_is_left_out(api):
    answers, _requests = api
    answers.append({"items": [_item(FIRST, embeddable=False)]})
    assert youtube.details([FIRST, SECOND, "not an id"]) == []


def test_details_are_kept_then_asked_for_again_and_stale_ones_deleted(api, monkeypatch):
    answers, requests = api
    answers += [{"items": [_item(FIRST), _item(SECOND)]}, {"items": [_item(FIRST)]}]
    youtube.details([FIRST, SECOND])
    youtube.details([FIRST])
    assert len(requests) == 1
    monkeypatch.setattr(client, "FRESH_SECONDS", -1)
    youtube.details([FIRST])
    assert len(requests) == 2
    # Nobody asked for the second again, and it still went.
    assert [key for key, *_rest in cache.scan("youtube:video:")] == [f"youtube:video:{FIRST}"]


@pytest.mark.parametrize(
    ("code", "error", "said"),
    [
        (403, {"message": "x", "errors": [{"reason": "quotaExceeded"}]}, "used up"),
        (400, {"message": "API key not valid. Please pass a valid API key."}, "refused the API key"),
        (403, {"message": "x", "errors": [{"reason": "accessNotConfigured"}]}, "turned on"),
        (500, "nonsense", "HTTP 500"),
    ],
)
def test_a_failure_says_what_to_do(api, code, error, said):
    answers, _requests = api
    body = io.BytesIO(json.dumps({"error": error}).encode())
    answers.append(urllib.error.HTTPError("https://x", code, "no", None, body))
    with pytest.raises(youtube.YouTubeError, match=said):
        youtube.search("anything")


def test_no_key_never_asks(api, monkeypatch):
    _answers, requests = api
    monkeypatch.setattr(config.providers.youtube, "api_key", " ")
    assert not youtube.ready()
    with pytest.raises(youtube.YouTubeError, match="Add a YouTube API key"):
        youtube.search("anything")
    assert requests == []
