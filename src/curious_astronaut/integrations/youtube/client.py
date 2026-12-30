"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Two calls of the YouTube Data API, for a lesson's videos: ``search`` finds
embeddable videos for a query, and ``details`` looks ids up, leaving out any
that are gone, private or no longer embeddable. That second call is how the
app knows a video it kept still exists.

* **The key travels in a header**, never the URL, so it can't reach a log
  line or an error message.
* **Details are kept a week** (``FRESH_SECONDS``) and thrown away once older,
  whoever asked for them: YouTube's developer policies let API data be stored
  30 days at most before it is refreshed or deleted.
* **No retries on a spent quota.** A project gets 100 searches a day; asking
  again can't help until it resets at midnight Pacific.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json
import logging
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from pydantic import BaseModel, ConfigDict

from ...config import config
from ...storage import cache

log = logging.getLogger(__name__)

#: What to do about a missing key.
NO_KEY = "Add a YouTube API key in Settings → Graphs → Knowledge Graph to see videos."

BASE_URL = "https://www.googleapis.com/youtube/v3"
TIMEOUT = 15

#: How many videos one search returns.
SEARCH_LIMIT = 10

#: How long a video's details are served before they're asked for again.
FRESH_SECONDS = 7 * 24 * 3600

#: The most of a video's description kept, for the tutor to judge it by.
DESCRIPTION_CHARS = 400

_CACHE_PREFIX = "youtube:video:"
_VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_DURATION = re.compile(r"^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$")

_QUOTA_REASONS = {"quotaExceeded", "dailyLimitExceeded"}


class YouTubeError(RuntimeError):
    """A YouTube request failed; its message is already in the reader's words."""


class Video(BaseModel):
    """A video, as YouTube describes it."""

    model_config = ConfigDict(extra="forbid")

    id: str
    title: str
    channel: str
    description: str
    published: str
    """The day it was published, ``YYYY-MM-DD``."""
    seconds: int
    """How long it runs; 0 when YouTube doesn't say."""
    views: int | None
    """None when its owner hides the count."""


def ready() -> bool:
    """Whether a key is set.

    Returns:
        True when videos can be searched for.
    """
    return bool(config.providers.youtube.api_key.strip())


def _failure(error: urllib.error.HTTPError) -> str:
    """What went wrong, from an error response, in the reader's words.

    Args:
        error: The HTTP error.

    Returns:
        The message.
    """
    reason = message = ""
    try:
        body = json.loads(error.read().decode())["error"]
        message = str(body.get("message") or "")
        reason = str((body.get("errors") or [{}])[0].get("reason") or "")
    except (ValueError, KeyError, TypeError, AttributeError, IndexError):
        pass
    log.warning("YouTube answered HTTP %s (%s)", error.code, reason or "no reason given")
    if reason in _QUOTA_REASONS:
        return "YouTube’s daily search limit is used up. It resets at midnight Pacific time."
    if "API key not valid" in message:
        return "YouTube refused the API key. Check it in Settings → Graphs → Knowledge Graph."
    if reason == "accessNotConfigured":
        return "The YouTube Data API isn’t turned on for this key’s Google Cloud project."
    if error.code == 403:
        return "YouTube refused the request. Check the key’s restrictions in Google Cloud."
    return f"YouTube couldn’t answer (HTTP {error.code})."


def _get(resource: str, params: dict[str, str]) -> dict[str, Any]:
    """One GET of the API.

    Args:
        resource: ``search`` or ``videos``.
        params: Its query params.

    Returns:
        The decoded response.

    Raises:
        YouTubeError: When there is no key, or the request failed.
    """
    if not ready():
        raise YouTubeError(NO_KEY)
    request = urllib.request.Request(
        f"{BASE_URL}/{resource}?{urllib.parse.urlencode(params)}",
        headers={"X-Goog-Api-Key": config.providers.youtube.api_key.strip()},
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            return json.loads(response.read().decode())
    except urllib.error.HTTPError as error:
        raise YouTubeError(_failure(error)) from None
    except (OSError, ValueError) as error:
        log.warning("YouTube unreachable: %s", error)
        raise YouTubeError("YouTube couldn’t be reached.") from None


def _seconds(duration: str) -> int:
    """An ISO 8601 duration (``PT1H2M3S``) in seconds.

    Args:
        duration: The duration.

    Returns:
        Its seconds, 0 when it can't be read.
    """
    match = _DURATION.match(duration)
    if not match:
        return 0
    days, hours, minutes, seconds = (int(part or 0) for part in match.groups())
    return ((days * 24 + hours) * 60 + minutes) * 60 + seconds


def _video(item: dict[str, Any]) -> Video | None:
    """A ``videos.list`` item as a ``Video``.

    Args:
        item: The item.

    Returns:
        The video, or None when it can't be shown: private, not embeddable,
        or a live stream still to come or under way.
    """
    snippet, status = item.get("snippet") or {}, item.get("status") or {}
    if not status.get("embeddable") or status.get("privacyStatus") == "private":
        return None
    if snippet.get("liveBroadcastContent") in ("live", "upcoming"):
        return None
    views = (item.get("statistics") or {}).get("viewCount")
    return Video(
        id=item["id"],
        title=snippet.get("title") or "Untitled video",
        channel=snippet.get("channelTitle") or "",
        description=" ".join((snippet.get("description") or "").split())[:DESCRIPTION_CHARS],
        published=(snippet.get("publishedAt") or "")[:10],
        seconds=_seconds((item.get("contentDetails") or {}).get("duration") or ""),
        views=int(views) if views is not None else None,
    )


def _drop_stale() -> None:
    """Delete every kept video older than ``FRESH_SECONDS``, viewed again or not."""
    oldest = time.time() - FRESH_SECONDS
    for key, _value, created_at in cache.scan(_CACHE_PREFIX):
        if created_at < oldest:
            cache.delete(key)


def details(ids: list[str]) -> list[Video]:
    """Look videos up by id.

    Args:
        ids: The video ids (at most 50, the API's own limit).

    Returns:
        Those that can still be shown, in the order given.

    Raises:
        YouTubeError: When YouTube had to be asked and couldn't answer.
    """
    ids = [video_id for video_id in dict.fromkeys(ids) if _VIDEO_ID.match(video_id)][:50]
    found: dict[str, Video] = {}
    for video_id in ids:
        kept = cache.get(_CACHE_PREFIX + video_id, max_age=FRESH_SECONDS)
        if isinstance(kept, dict):
            found[video_id] = Video.model_validate(kept)
    missing = [video_id for video_id in ids if video_id not in found]
    if missing:
        _drop_stale()
        answer = _get("videos", {"part": "snippet,contentDetails,statistics,status",
                                 "id": ",".join(missing)})
        for item in answer.get("items") or []:
            video = _video(item)
            if video:
                found[video.id] = video
                cache.set(_CACHE_PREFIX + video.id, video.model_dump())
    return [found[video_id] for video_id in ids if video_id in found]


def search(query: str) -> list[Video]:
    """Find videos for a query. Costs one of the day's 100 searches.

    Args:
        query: What to search for.

    Returns:
        Embeddable videos, most relevant first.

    Raises:
        YouTubeError: When YouTube couldn't answer.
    """
    answer = _get("search", {
        "part": "snippet", "type": "video", "videoEmbeddable": "true", "safeSearch": "strict",
        "maxResults": str(SEARCH_LIMIT), "q": query,
    })
    return details([(item.get("id") or {}).get("videoId") or "" for item in answer.get("items") or []])
