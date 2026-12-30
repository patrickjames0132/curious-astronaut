"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The YouTube Data API client: find embeddable videos, and look known ones up.
See this package's README.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from .client import NO_KEY, Video, YouTubeError, details, ready, search

__all__ = ["NO_KEY", "Video", "YouTubeError", "details", "ready", "search"]
