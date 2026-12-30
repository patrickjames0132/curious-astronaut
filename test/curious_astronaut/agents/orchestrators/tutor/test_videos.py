"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The tutor's choice of a lesson's videos: picked by number from a real search,
never an invented one, and never without searching.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json

from pydantic_ai.models.function import DeltaToolCall, FunctionModel

from curious_astronaut.agents.orchestrators import tutor
from curious_astronaut.agents.orchestrators.tutor import videos
from curious_astronaut.integrations import youtube

CONCEPT = tutor.Step(title="Bellman equations", kind="concept")
PAPER = tutor.Step(title="Playing Atari", kind="paper")


def _video(number: int) -> youtube.Video:
    """A search result.

    Args:
        number: Which one.

    Returns:
        The video.
    """
    return youtube.Video(id=f"video-{number:05d}", title=f"Bellman {number}", channel="A teacher",
                         description="", published="2020-01-01", seconds=600, views=None)


def _script(*answers):
    """A model that gives these calls in turn, keeping every prompt it saw.

    Args:
        *answers: ``(tool, args)`` pairs; tool None is the final answer.

    Returns:
        The model, and the list its messages land in.
    """
    seen: list = []
    turns = iter(answers)

    async def respond(messages, info):
        seen.append(messages)
        tool, args = next(turns)
        name = tool or info.output_tools[0].name
        yield {0: DeltaToolCall(name=name, json_args=json.dumps(args))}

    return FunctionModel(stream_function=respond), seen


def _find(model, path=()):
    """Run the search with a scripted model.

    Args:
        model: The model.
        path: The course path above the lesson.

    Returns:
        The videos chosen, and the steps said on the way.
    """
    chosen: list[videos.LessonVideo] = []
    with videos.videos_agent.override(model=model):
        steps = list(videos.find_videos(CONCEPT, list(path), "The lesson.", chosen))
    return chosen, [step.text for step in steps]


def test_videos_are_picked_by_number_and_an_invented_one_is_dropped(monkeypatch):
    monkeypatch.setattr(videos.youtube, "search", lambda query: [_video(1), _video(2), _video(3)])
    picks = [{"number": number, "why": f"why  {number}"} for number in (9, 2, 2, 1, 3)]
    model, seen = _script(("search_videos", {"query": "bellman"}), (None, {"picks": picks}))
    chosen, steps = _find(model, [PAPER])
    assert steps == ["Rereading the lesson to decide what to search for…",
                     "Searching YouTube for “bellman”…", "Comparing 3 videos…"]
    assert [(pick.id, pick.why) for pick in chosen] == [("video-00002", "why 2"),
                                                       ("video-00001", "why 1")]
    prompt = str(seen[0])
    assert "Bellman equations" in prompt and "Playing Atari" in prompt and "The lesson." in prompt


def test_an_answer_without_a_search_is_sent_back(monkeypatch):
    searched = []
    monkeypatch.setattr(videos.youtube, "search", lambda query: searched.append(query) or [])
    model, _seen = _script((None, {"picks": []}), ("search_videos", {"query": "bellman"}),
                           (None, {"picks": []}))
    chosen, steps = _find(model)
    assert chosen == [] and steps[-1] == "That search found nothing new."
    assert searched == ["bellman"]


def test_searches_are_capped(monkeypatch):
    searched = []
    monkeypatch.setattr(videos.youtube, "search", lambda query: searched.append(query) or [])
    calls = [("search_videos", {"query": f"try {number}"}) for number in range(videos.SEARCHES + 1)]
    model, _seen = _script(*calls, (None, {"picks": []}))
    _chosen, steps = _find(model)
    assert len(searched) == videos.SEARCHES
    # A search past the cap isn't made, so it isn't said.
    assert sum(step.startswith("Searching") for step in steps) == videos.SEARCHES
