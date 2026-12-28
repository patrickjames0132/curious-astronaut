"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Nova taking a request to implement something into Skylab (the hand-off,
2026-12-27): the ``skylab_notebooks`` and ``offer_skylab`` tools.

Asked to implement, code up or reproduce something anywhere but Skylab (a
chat, the Reader, a paper's graphs), Nova doesn't write the code into the
chat: it offers to continue in a notebook. ``skylab_notebooks`` lists the
notebooks already in the folder the question's paper owns (or its
exploration's, or its library source's), so Nova can pick one that is
clearly for this; ``offer_skylab`` names that notebook, or a new one, and the
task, and the frontend draws a **Continue in Skylab** button under the
answer. Patrick's three choices (2026-12-27): Nova **offers** and the reader
clicks, nothing opens by itself; the chat **moves** with the reader (the
same chat, its next question tagged with the notebook); and Nova **starts at
once** there, the task asked as the notebook opens.

Both tools come only where the hand-off can happen: a Jupyter server set
(Skylab works nowhere else since v10.25.0), not in Skylab itself, and not on
a quick response. Looking never makes a folder (``workspace.find_owned``):
the folder is made when the button is clicked, by ``/api/skylab/handoff``,
as the paper's Skylab card makes it.

Like every researcher tool, a failure comes back to the model as text, never
raised.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import logging

from pydantic_ai import RunContext

from ....services.skylab import workspace
from ....services.skylab.errors import SkylabError
from ... import events
from .tools import ResearcherDeps

log = logging.getLogger(__name__)

#: How many notebook names the model is shown; a folder holding more is
#: said to, and the rest are left out.
LISTED = 40

#: The longest task the button carries, in characters: it is asked as a
#: question, so a page of it would be a page in the chat.
TASK_LIMIT = 1_500


def skylab_notebooks(ctx: RunContext[ResearcherDeps]) -> str:
    """List the notebooks already in this paper's Skylab folder.

    Call this before offer_skylab, so the offer can name a notebook that is
    already for this work instead of starting another.

    Args:
        ctx: The run context (injected).

    Returns:
        The notebooks, by their paths below the folder, or that there are
        none yet.
    """
    home = ctx.deps.skylab_home
    if home is None:
        return "Skylab isn't available for this question."
    try:
        folder = workspace.find_owned(home.exploration_id, home.paper_id, home.source_id)
        names = workspace.notebooks_in(folder) if folder is not None else []
    except (SkylabError, OSError) as error:
        log.warning("skylab_notebooks failed: %s", error)
        return f"Couldn't look in Skylab ({error}). Offer a new notebook."
    ctx.deps.skylab_listed = names
    if not names:
        return "There are no notebooks in this folder yet. Offer a new one, with a short name for the task."
    shown = "\n".join(f"- {name}" for name in names[:LISTED])
    more = f"\n…and {len(names) - LISTED} more." if len(names) > LISTED else ""
    return (
        "The notebooks already in this folder:\n"
        f"{shown}{more}\n"
        "Offer one of these, by this exact path, only when it is clearly for this "
        "work; otherwise offer a new notebook with a short name for the task."
    )


def offer_skylab(ctx: RunContext[ResearcherDeps], task: str, notebook: str) -> str:
    """Offer to continue this request in a Skylab notebook, where you can write and run the code.

    Puts a "Continue in Skylab" button under your answer. Clicking it opens
    the notebook beside this chat and asks you the task there.

    Args:
        ctx: The run context (injected).
        task: What to do in the notebook, written as the student asking you
            (e.g. "Implement the DQN loss from Section 3, with a target
            network, and test it on a random batch"). Self-contained: name the
            paper's sections and equations it follows.
        notebook: An existing notebook's path exactly as skylab_notebooks
            listed it, or a short file name for a new one ("dqn-loss.ipynb").

    Returns:
        What to say in the answer now.
    """
    deps = ctx.deps
    if deps.skylab_home is None:
        return "Skylab isn't available for this question."
    if deps.skylab_offered:
        return "You already offered Skylab in this answer; finish the answer."
    task = task.strip()[:TASK_LIMIT]
    name = notebook.strip().strip("/")
    if not task or not name:
        return "Give both the task and the notebook."
    if not name.casefold().endswith(workspace.NOTEBOOK_SUFFIX):
        name += workspace.NOTEBOOK_SUFFIX
    existing = next((each for each in deps.skylab_listed if each.casefold() == name.casefold()), None)
    deps.skylab_offered = True
    deps.emit(events.SkylabOffer(notebook=existing or name, task=task, existing=existing is not None))
    return (
        f"The \"Continue in Skylab\" button for {existing or name} is under your answer. "
        "Don't write the implementation in this answer: in two or three sentences, say "
        "what you will build there and how it follows the paper, and that the button "
        "opens the notebook beside this chat, where you'll start on it straight away."
    )
