"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Nova taking a request to implement something into Skylab (the hand-off,
2026-12-27): ``skylab_notebooks`` and ``offer_skylab`` are offered only with
a Skylab home (a Jupyter server set, asked outside Skylab), the prompt says
when to use them, the offer goes out as a ``SkylabOffer`` once an answer,
and an offered notebook is told apart from a new name by what the listing
found. The listing itself runs against the test Jupyter server.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import json

from curious_astronaut.agents import events
from curious_astronaut.agents.orchestrators import researcher
from curious_astronaut.agents.orchestrators.researcher import handoff
from curious_astronaut.agents.orchestrators.researcher.tools import SkylabHome
from curious_astronaut.services.skylab import workspace

from .test_main import final, scripted


def ask(model, monkeypatch, **lent) -> list:
    """Ask the researcher graph-free, with no library.

    Args:
        model: The scripted model.
        monkeypatch: pytest's monkeypatch.
        **lent: What the view lends (``skylab_home``).

    Returns:
        The answer's events.
    """
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    with researcher.agent.override(model=model):
        return list(researcher.answer("implement it", **lent))


def test_the_tools_and_the_prompt_come_only_with_a_home(monkeypatch):
    for home, expected in [(None, False), (SkylabHome(exploration_id="exp-1"), True)]:
        seen: dict = {}
        model = scripted([final("ok", [], kind="conversational")], seen=seen)
        ask(model, monkeypatch, skylab_home=home)
        assert ("skylab_notebooks" in seen["tools"]) is expected
        assert ("offer_skylab" in seen["tools"]) is expected
        assert ("call skylab_notebooks" in str(seen["turns"][0])) is expected


def test_a_quick_response_offers_no_hand_off(monkeypatch):
    seen: dict = {}
    model = scripted([final("ok", [], kind="conversational")], seen=seen)
    monkeypatch.setattr(researcher.main.store, "list_sources", lambda: [])
    with researcher.agent.override(model=model):
        list(researcher.answer("implement it", quick=True, skylab_home=SkylabHome()))
    assert "offer_skylab" not in seen["tools"]
    assert "call skylab_notebooks" not in str(seen["turns"][0])


def test_the_offer_goes_out_once_and_knows_a_listed_notebook(monkeypatch):
    monkeypatch.setattr(handoff.workspace, "find_owned", lambda *ids: "Deep RL/DQN")
    monkeypatch.setattr(handoff.workspace, "notebooks_in", lambda folder: ["dqn.ipynb", "old/try.ipynb"])
    offer = json.dumps({"task": "Implement the DQN loss from Section 3.", "notebook": "DQN"})
    again = json.dumps({"task": "Again.", "notebook": "other.ipynb"})
    seen: dict = {}
    model = scripted(
        [("skylab_notebooks", ["{}"])],
        [("offer_skylab", [offer])],
        [("offer_skylab", [again])],
        [final("I'll build the loss there.", [], kind="conversational")],
        seen=seen,
    )
    out = ask(model, monkeypatch, skylab_home=SkylabHome(exploration_id="exp-1", paper_id="p1"))
    offers = [event for event in out if isinstance(event, events.SkylabOffer)]
    assert offers == [
        events.SkylabOffer(notebook="dqn.ipynb", task="Implement the DQN loss from Section 3.", existing=True)
    ]
    told = str(seen["turns"][-1])
    assert "old/try.ipynb" in told
    assert "already offered Skylab" in told


def test_a_new_name_takes_the_suffix_and_is_not_existing(monkeypatch):
    monkeypatch.setattr(handoff.workspace, "find_owned", lambda *ids: None)
    offer = json.dumps({"task": "Reproduce Figure 2.", "notebook": "figure-2"})
    seen: dict = {}
    model = scripted(
        [("skylab_notebooks", ["{}"])],
        [("offer_skylab", [offer])],
        [final("Figure 2, there.", [], kind="conversational")],
        seen=seen,
    )
    out = ask(model, monkeypatch, skylab_home=SkylabHome(exploration_id="exp-1", paper_id="p1"))
    assert [event for event in out if isinstance(event, events.SkylabOffer)] == [
        events.SkylabOffer(notebook="figure-2.ipynb", task="Reproduce Figure 2.", existing=False)
    ]
    assert "no notebooks in this folder yet" in str(seen["turns"][1])


def test_a_server_that_fails_comes_back_as_text(monkeypatch):
    def refuse(*ids):
        raise workspace.NoServer()

    monkeypatch.setattr(handoff.workspace, "find_owned", refuse)
    seen: dict = {}
    model = scripted(
        [("skylab_notebooks", ["{}"])],
        [final("ok", [], kind="conversational")],
        seen=seen,
    )
    ask(model, monkeypatch, skylab_home=SkylabHome())
    assert "Couldn't look in Skylab" in str(seen["turns"][1])


def test_the_listing_never_makes_a_folder(skylab):
    """Looking is not opening: a question must not make folders."""
    assert workspace.find_owned("exp-1", "p1") is None
    assert not any(skylab.iterdir())
    folder = workspace.locate("exp-1", "Deep RL", "p1", "DQN")
    workspace.create_notebook(folder, "dqn")
    assert workspace.find_owned("exp-1", "p1") == folder
    assert workspace.find_owned("exp-1") == "Deep RL"
    assert workspace.find_owned("exp-2", "p1") is None
    assert workspace.find_owned() is None
    assert workspace.notebooks_in(folder) == ["dqn.ipynb"]
