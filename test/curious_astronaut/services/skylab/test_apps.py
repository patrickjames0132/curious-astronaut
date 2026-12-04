"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
"Open in…": only installed IDEs are offered (macOS app folders; launchers on
the PATH elsewhere), the reader's own apps follow from config, commands are
built without a shell with the file as one argument, and the file manager is
named for the platform.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from pathlib import Path

import pytest

from curious_astronaut.config import OpenWithConfig, config
from curious_astronaut.services.skylab import apps
from curious_astronaut.services.skylab.workspace import SkylabError

FILE = Path("/notes/My Paper/try it.ipynb")


@pytest.fixture
def mac(monkeypatch, tmp_path):
    """A macOS with /Applications in a temp folder and Spotlight finding nothing.

    Args:
        monkeypatch: pytest's monkeypatch.
        tmp_path: The fake /Applications.

    Returns:
        The fake applications folder.
    """
    monkeypatch.setattr(apps.sys, "platform", "darwin")
    monkeypatch.setattr(apps, "_app_folders", lambda: [tmp_path])
    monkeypatch.setattr(apps, "_spotlight", lambda bundle_id: None)
    return tmp_path


def test_only_installed_ides_are_offered_on_macos(mac):
    (mac / "PyCharm.app").mkdir()
    assert apps.available() == [{"id": "pycharm", "name": "PyCharm"}]
    assert apps.command_for("pycharm", FILE) == ["open", "-a", str(mac / "PyCharm.app"), str(FILE)]
    with pytest.raises(SkylabError):
        apps.command_for("vscode", FILE)


def test_launchers_on_the_path_elsewhere(monkeypatch):
    monkeypatch.setattr(apps.sys, "platform", "win32")
    monkeypatch.setattr(apps.shutil, "which", lambda name: r"C:\\bin\\code.cmd" if name == "code" else None)
    assert apps.available() == [{"id": "vscode", "name": "VS Code"}]
    assert apps.command_for("vscode", FILE) == [r"C:\\bin\\code.cmd", str(FILE)]


def test_the_readers_own_apps_follow_with_the_file_as_one_argument(mac, monkeypatch):
    monkeypatch.setattr(
        config.skylab,
        "open_with",
        [
            OpenWithConfig(name="Spyder", command='open -a "Spyder" {file}'),
            OpenWithConfig(name="Editor", command="my-editor --new-window"),
        ],
    )
    assert apps.available() == [{"id": "custom:0", "name": "Spyder"}, {"id": "custom:1", "name": "Editor"}]
    assert apps.command_for("custom:0", FILE) == ["open", "-a", "Spyder", str(FILE)]
    assert apps.command_for("custom:1", FILE) == ["my-editor", "--new-window", str(FILE)]
    with pytest.raises(SkylabError):
        apps.command_for("custom:7", FILE)


def test_opening_runs_without_a_shell(mac, monkeypatch):
    (mac / "Visual Studio Code.app").mkdir()
    started = []
    monkeypatch.setattr(apps.subprocess, "Popen", lambda command, **kwargs: started.append((command, kwargs)))
    apps.open_in("vscode", FILE)
    command, kwargs = started[0]
    assert command[-1] == str(FILE)
    assert "shell" not in kwargs


def test_the_file_manager_is_named_for_the_platform(monkeypatch):
    monkeypatch.setattr(apps.sys, "platform", "darwin")
    assert apps.file_manager() == "Finder"
    monkeypatch.setattr(apps.sys, "platform", "win32")
    monkeypatch.setattr(apps.os, "name", "nt")
    assert apps.file_manager() == "Explorer"


def test_windows_finds_pycharm_where_its_installer_put_it_newest_first(monkeypatch, tmp_path):
    # PyCharm's Windows installer leaves the PATH alone; Program Files is where it is.
    monkeypatch.setattr(apps.sys, "platform", "win32")
    monkeypatch.setattr(apps.shutil, "which", lambda name: None)
    program_files = tmp_path / "Program Files"
    local = tmp_path / "Local"
    for version in ("PyCharm 2024.1", "PyCharm 2025.3"):
        launcher = program_files / "JetBrains" / version / "bin" / "pycharm64.exe"
        launcher.parent.mkdir(parents=True)
        launcher.write_text("")
    code = local / "Programs" / "Microsoft VS Code" / "Code.exe"
    code.parent.mkdir(parents=True)
    code.write_text("")
    monkeypatch.setenv("ProgramFiles", str(program_files))
    monkeypatch.setenv("LOCALAPPDATA", str(local))

    assert apps.available() == [{"id": "vscode", "name": "VS Code"}, {"id": "pycharm", "name": "PyCharm"}]
    # Compared as a path: Windows writes it with backslashes.
    assert Path(apps.command_for("pycharm", FILE)[0]).parent.parent.name == "PyCharm 2025.3"


def test_an_unset_environment_variable_finds_nothing(monkeypatch):
    monkeypatch.setattr(apps.sys, "platform", "linux")
    monkeypatch.setattr(apps.shutil, "which", lambda name: None)
    monkeypatch.delenv("LOCALAPPDATA", raising=False)
    monkeypatch.delenv("ProgramFiles", raising=False)
    monkeypatch.setattr(apps.os.path, "expanduser", lambda path: path.replace("~", "/nonexistent-home"))
    assert [app for app in apps.available() if not app["id"].startswith("custom:")] == []


def test_a_quoted_part_loses_its_quotes_and_keeps_its_backslashes_on_windows():
    # Windows' split kept the quotes on, so the program never started (CI, v9.20.1).
    assert apps.split_command(r'"C:\Program Files\Editor\edit.exe" --new {file}', windows=True) == [
        r"C:\Program Files\Editor\edit.exe",
        "--new",
        "{file}",
    ]
    assert apps.split_command('open -a "Sublime Text" {file}', windows=False) == [
        "open",
        "-a",
        "Sublime Text",
        "{file}",
    ]


def test_a_found_app_the_reader_removed_stays_out_of_open_in(mac, monkeypatch):
    """v9.21.0: found apps are defaults the reader can remove; removed, they're
    remembered (so the next start doesn't bring them back) and listed for
    Settings to restore. One installed later still appears."""
    (mac / "PyCharm.app").mkdir()
    (mac / "Visual Studio Code.app").mkdir()
    monkeypatch.setattr(config.skylab, "hidden_apps", ["pycharm"])
    assert apps.available() == [{"id": "vscode", "name": "VS Code"}]
    assert apps.found_apps() == [
        {"id": "vscode", "name": "VS Code", "where": str(mac / "Visual Studio Code.app"), "hidden": False},
        {"id": "pycharm", "name": "PyCharm", "where": str(mac / "PyCharm.app"), "hidden": True},
    ]
    (mac / "Cursor.app").mkdir()
    assert [app["id"] for app in apps.available()] == ["vscode", "cursor"]
