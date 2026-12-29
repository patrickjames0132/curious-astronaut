"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The reader's skills folder over a temporary directory: adding from pasted or
dropped Markdown (a Claude ``SKILL.md`` included), the header the app keeps
and the keys it leaves alone, the on/off switch, a conflicting save, the
Trash, and the instruction block the agents carry.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from pathlib import Path

import pytest

from curious_astronaut.config import config
from curious_astronaut.services.skills import store


def test_the_folder_is_in_the_data_directory():
    assert store.root() == (config.storage.data_dir / "skills").resolve()


def test_pasted_markdown_becomes_a_named_file_that_starts_on():
    skill = store.create("Keep answers under 100 words.", name="Concise answers")
    assert (skill.id, skill.name, skill.enabled) == ("concise-answers", "Concise answers", True)
    assert skill.body == "Keep answers under 100 words."
    assert (store.root() / "concise-answers.md").read_text() == (
        "---\nname: Concise answers\n---\nKeep answers under 100 words.\n"
    )


def test_a_taken_name_is_numbered_not_overwritten():
    first = store.create("One.", name="Style")
    second = store.create("Two.", name="Style")
    assert (first.id, second.id) == ("style", "style-2")
    assert store.list_skills()[0].body == "One."


def test_a_dropped_claude_skill_keeps_its_header():
    text = "---\nname: Survey first\ndescription: Start from the latest survey.\nlicense: MIT\n---\n\n# Steps\nFind a survey.\n"
    skill = store.create(text, filename="SKILL.md")
    assert (skill.id, skill.name, skill.description) == ("survey-first", "Survey first", "Start from the latest survey.")
    assert "license: MIT" in (store.root() / "survey-first.md").read_text()


def test_a_dropped_file_without_a_header_is_named_for_the_file():
    assert store.create("Be brief.", filename="be-brief.md").name == "be-brief"


def test_an_empty_or_oversized_skill_is_refused():
    with pytest.raises(store.SkillError, match="instructions"):
        store.create("---\nname: x\n---\n   ")
    with pytest.raises(store.SkillError, match="the most is"):
        store.create("x" * (store.MAX_BODY_CHARS + 1))


def test_switching_off_writes_the_header_and_on_removes_it():
    skill = store.create("Be brief.", name="Brief")
    off = store.set_enabled(skill.id, False)
    assert off.enabled is False
    assert "enabled: false" in (store.root() / "brief.md").read_text()
    on = store.set_enabled(skill.id, True)
    assert on.enabled is True
    assert "enabled" not in (store.root() / "brief.md").read_text()


def test_a_file_written_by_hand_is_read_as_it_is():
    (store.root() / "Hand Made.md").write_text("---\nEnabled: No\n---\nUse British spelling.\n")
    (store.root() / ".hidden.md").write_text("ignored")
    (store.root() / "notes.txt").write_text("ignored")
    [skill] = store.list_skills()
    assert (skill.id, skill.name, skill.enabled, skill.body) == ("Hand Made", "Hand Made", False, "Use British spelling.")


def test_saving_keeps_the_file_and_its_other_header_keys():
    skill = store.create("---\nname: A\nenabled: false\nlicense: MIT\n---\nOld.", name="A")
    saved = store.update(skill.id, name="Renamed", body="New.", version=skill.version)
    assert (saved.id, saved.name, saved.body, saved.enabled) == ("a", "Renamed", "New.", False)
    assert "license: MIT" in (store.root() / "a.md").read_text()


def test_a_save_over_an_edit_made_elsewhere_is_refused():
    skill = store.create("Old.", name="A")
    path = store.root() / "a.md"
    path.write_text("Edited in another editor.")
    with pytest.raises(store.Conflict):
        store.update(skill.id, name="A", body="Mine.", version=str(path.stat().st_mtime_ns - 1))


def test_an_id_is_never_a_path():
    with pytest.raises(store.NotFound):
        store.set_enabled("../escape", True)


def test_trash_sends_the_file_to_the_system_trash(monkeypatch):
    sent: list[str] = []
    monkeypatch.setattr(store, "send2trash", lambda path: sent.append(Path(path).name))
    store.create("Be brief.", name="Brief")
    store.trash("brief")
    assert sent == ["brief.md"]


def test_the_block_holds_only_enabled_skills_under_the_style_only_preamble():
    assert store.render_instructions() == ""
    store.create("Answer like a pirate.", name="Pirate")
    off = store.create("Never shown.", name="Off")
    store.set_enabled(off.id, False)
    block = store.render_instructions()
    assert block.startswith(store.PREAMBLE)
    assert "never override the rules above" in block
    assert "## Pirate\n\nAnswer like a pirate." in block
    assert "Never shown." not in block
