"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The known-items store (storage/known): Memory's rows (renamed from "What
You Know" 2026-12-31) — a course's synced check-offs, free-text statements
from chat or the page. ``known_titles()`` (stage 2, 2026-12-31) is the
titles alone, lower-cased, which the tutor's matches are checked against.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from curious_astronaut.storage import known


def test_a_course_syncs_its_whole_checked_off_set():
    known.replace_course("course1", "Attention", [("n1", "Self-attention"), ("n2", "MDPs")])
    titles = {item["title"] for item in known.list_items()}
    assert titles == {"Self-attention", "MDPs"}
    assert known.courses() == 1


def test_unchecking_an_item_removes_it_from_the_shared_list():
    known.replace_course("course1", "Attention", [("n1", "Self-attention"), ("n2", "MDPs")])
    known.replace_course("course1", "Attention", [("n1", "Self-attention")])
    titles = {item["title"] for item in known.list_items()}
    assert titles == {"Self-attention"}


def test_unchecking_everything_clears_the_course():
    known.replace_course("course1", "Attention", [("n1", "Self-attention")])
    known.replace_course("course1", "Attention", [])
    assert known.list_items() == []
    assert known.courses() == 0


def test_two_courses_checking_off_the_same_title_stay_separate():
    known.replace_course("course1", "Attention", [("n1", "MDPs")])
    known.replace_course("course2", "Sutton & Barto", [("m1", "MDPs")])
    assert known.courses() == 2
    assert len([item for item in known.list_items() if item["title"] == "MDPs"]) == 2


def test_a_resync_updates_the_title_in_place_rather_than_duplicating():
    known.replace_course("course1", "Attention", [("n1", "Self attention")])
    known.replace_course("course1", "Attention", [("n1", "Self-attention")])
    items = known.list_items()
    assert len(items) == 1
    assert items[0]["title"] == "Self-attention"


def test_chat_items_dedupe_case_insensitively_but_manual_items_dont_merge_with_them():
    first = known.add_chat("Linear Algebra")
    second = known.add_chat("linear algebra")
    assert first["id"] == second["id"]
    manual = known.add_manual("Linear Algebra")
    assert manual["id"] != first["id"]
    assert len(known.list_items()) == 2


def test_removing_an_item():
    item = known.add_manual("Backpropagation")
    assert known.remove(item["id"])
    assert known.list_items() == []
    assert not known.remove("nope")


def test_known_titles_is_lower_cased():
    known.replace_course("course1", "Attention", [("n1", "Self-Attention")])
    known.add_manual("Linear Algebra")
    assert known.known_titles() == {"self-attention", "linear algebra"}


def test_known_titles_is_empty_with_nothing_recorded():
    assert known.known_titles() == set()
