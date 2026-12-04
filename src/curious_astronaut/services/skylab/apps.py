"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
"Open in…" for a notebook (v9.20.0): the IDEs on this machine that can open
it, and opening it in one. Heavy debugging belongs in a real IDE (the
OnePager's Skylab reorder), and the notebook is a plain ``.ipynb``, so any of
them opens it as it is.

**Only what's installed is offered** (Patrick, at review: a VS Code link on a
machine without VS Code did nothing). Known IDEs are **found automatically**
(:data:`KNOWN`: VS Code, Cursor, PyCharm in its editions): on macOS by their
app bundles in the usual folders, JetBrains Toolbox's included, then
Spotlight; on Windows and Linux by their launchers on the PATH, then where
their installers put them (PyCharm's Windows installer leaves the PATH
alone, so ``Program Files`` and ``%LOCALAPPDATA%/Programs`` are where it
is found). **Anything
else is the reader's own**: ``skylab.open_with`` in config.json (Settings →
General), each a name and a command.

**Commands never come from the browser.** The browser names an app by its id;
the command is a known IDE's or the reader's own config. A custom command is
split like a shell would (``shlex``) but **run without one**, with ``{file}``
replaced by the notebook's path as a single argument (appended when the
command has no ``{file}``).

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

import glob
import os
import shlex
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict

from ...config import config
from .workspace import SkylabError


@dataclass(frozen=True)
class KnownApp:
    """An IDE Skylab knows how to find."""

    id: str
    name: str
    #: The macOS app bundles it may be installed as.
    bundles: tuple[str, ...]
    #: Its Spotlight bundle identifiers, the fallback on macOS.
    bundle_ids: tuple[str, ...]
    #: Its launchers on the PATH (Windows, Linux).
    launchers: tuple[str, ...]
    #: Where its installers put it when the PATH doesn't say (Windows, Linux):
    #: glob patterns, with ``${VAR}`` environment variables. The newest match
    #: (by name, so ``PyCharm 2025.3`` over ``PyCharm 2024.1``) wins.
    installs: tuple[str, ...] = ()


#: The IDEs found without any setup.
KNOWN = (
    KnownApp(
        "vscode",
        "VS Code",
        ("Visual Studio Code.app",),
        ("com.microsoft.VSCode",),
        ("code",),
        (
            "${LOCALAPPDATA}/Programs/Microsoft VS Code/Code.exe",
            "${ProgramFiles}/Microsoft VS Code/Code.exe",
            "/snap/bin/code",
        ),
    ),
    KnownApp(
        "cursor",
        "Cursor",
        ("Cursor.app",),
        ("com.todesktop.230313mzl4w4u92",),
        ("cursor",),
        ("${LOCALAPPDATA}/Programs/cursor/Cursor.exe",),
    ),
    KnownApp(
        "pycharm",
        "PyCharm",
        ("PyCharm.app", "PyCharm Professional Edition.app", "PyCharm Professional.app"),
        ("com.jetbrains.pycharm",),
        ("pycharm", "pycharm64", "pycharm-professional"),
        (
            # The standalone installer (it leaves "add to PATH" unchecked).
            "${ProgramFiles}/JetBrains/PyCharm 20*/bin/pycharm64.exe",
            "${ProgramFiles}/JetBrains/PyCharm Professional*/bin/pycharm64.exe",
            # JetBrains Toolbox: its apps, then its launcher scripts.
            "${LOCALAPPDATA}/Programs/PyCharm Professional*/bin/pycharm64.exe",
            "${LOCALAPPDATA}/Programs/PyCharm 20*/bin/pycharm64.exe",
            "${LOCALAPPDATA}/JetBrains/Toolbox/scripts/pycharm.cmd",
            "~/.local/share/JetBrains/Toolbox/scripts/pycharm",
            "/snap/bin/pycharm-professional",
        ),
    ),
    KnownApp(
        "pycharm-ce",
        "PyCharm CE",
        ("PyCharm CE.app", "PyCharm Community Edition.app", "PyCharm Community.app"),
        ("com.jetbrains.pycharm.ce",),
        ("pycharm-community", "pycharm-ce"),
        (
            "${ProgramFiles}/JetBrains/PyCharm Community*/bin/pycharm64.exe",
            "${LOCALAPPDATA}/Programs/PyCharm Community*/bin/pycharm64.exe",
            "${LOCALAPPDATA}/JetBrains/Toolbox/scripts/pycharm-community.cmd",
            "~/.local/share/JetBrains/Toolbox/scripts/pycharm-community",
            "/snap/bin/pycharm-community",
        ),
    ),
)


class App(TypedDict):
    """One choice in "Open in…"."""

    id: str
    name: str


def file_manager() -> str:
    """The system file manager's name, for "Show in …".

    Returns:
        ``Finder``, ``Explorer``, or ``file manager``.
    """
    if sys.platform == "darwin":
        return "Finder"
    return "Explorer" if os.name == "nt" else "file manager"


def _app_folders() -> list[Path]:
    """Where macOS apps are installed, JetBrains Toolbox's folders included.

    Returns:
        The folders to look in.
    """
    home = Path.home() / "Applications"
    folders = [Path("/Applications"), home]
    for toolbox in (home / "JetBrains Toolbox", Path("/Applications/JetBrains Toolbox")):
        if toolbox.is_dir():
            folders.append(toolbox)
    return folders


def _spotlight(bundle_id: str) -> Path | None:
    """Find an app by its bundle id with Spotlight (macOS), if it's indexed.

    Args:
        bundle_id: The app's bundle identifier.

    Returns:
        Its path, or None.
    """
    try:
        found = subprocess.run(
            ["mdfind", f"kMDItemCFBundleIdentifier == '{bundle_id}'"],
            capture_output=True,
            text=True,
            timeout=2,
            check=False,
        ).stdout.split("\n")[0]
    except (OSError, subprocess.TimeoutExpired):
        return None
    return Path(found) if found else None


def _locate(app: KnownApp) -> str | None:
    """Where a known IDE is installed, if it is.

    Args:
        app: The IDE.

    Returns:
        Its app bundle (macOS) or launcher (elsewhere), or None.
    """
    if sys.platform == "darwin":
        for folder in _app_folders():
            for bundle in app.bundles:
                if (folder / bundle).is_dir():
                    return str(folder / bundle)
        for bundle_id in app.bundle_ids:
            found = _spotlight(bundle_id)
            if found:
                return str(found)
        return None
    for launcher in app.launchers:
        found = shutil.which(launcher)
        if found:
            return found
    # Not on the PATH: where its installers put it (PyCharm's leaves the PATH
    # alone by default, so on Windows this is the usual way it's found).
    for pattern in app.installs:
        expanded = os.path.expanduser(os.path.expandvars(pattern))
        if "${" in expanded:  # its environment variable isn't set here
            continue
        matches = sorted(match for match in glob.glob(expanded) if os.path.isfile(match))
        if matches:
            return matches[-1]
    return None


class FoundApp(TypedDict):
    """An IDE found on this machine, for Settings' list."""

    id: str
    name: str
    #: Where it is: its app bundle (macOS) or launcher.
    where: str
    #: The reader removed it from "Open in…" (``skylab.hidden_apps``).
    hidden: bool


def found_apps() -> list[FoundApp]:
    """The IDEs Skylab found here, hidden or not (v9.21.0): Settings lists
    them as defaults the reader can remove, and bring back.

    Returns:
        Each one, in Skylab's order.
    """
    hidden = set(config.skylab.hidden_apps)
    listed: list[FoundApp] = []
    for app in KNOWN:
        where = _locate(app)
        if where:
            listed.append({"id": app.id, "name": app.name, "where": where, "hidden": app.id in hidden})
    return listed


def available() -> list[App]:
    """The IDEs that can open a notebook here: found ones (but those the
    reader removed), then the reader's own.

    Returns:
        Each one's id and name, in menu order.
    """
    hidden = set(config.skylab.hidden_apps)
    found: list[App] = [
        {"id": app.id, "name": app.name} for app in KNOWN if app.id not in hidden and _locate(app)
    ]
    for index, custom in enumerate(config.skylab.open_with):
        found.append({"id": f"custom:{index}", "name": custom.name})
    return found


def split_command(command: str, windows: bool = os.name == "nt") -> list[str]:
    """Split a command into arguments the way its platform's shell would.

    On Windows, ``shlex``'s non-POSIX mode keeps backslashes (paths) but also
    keeps the quotes around a quoted part, so ``"C:/Program Files/x.exe"``
    would reach the program with its quotes on, and it wouldn't start. A
    matching pair of quotes around a part is taken off. (CI's Windows runner
    caught it, v9.20.1.)

    Args:
        command: The command as the reader wrote it.
        windows: Split the Windows way (by default, on Windows).

    Returns:
        Its arguments.
    """
    if not windows:
        return shlex.split(command)
    return [
        part[1:-1] if len(part) >= 2 and part[0] == part[-1] and part[0] in "\"'" else part
        for part in shlex.split(command, posix=False)
    ]


def command_for(app_id: str, file: Path) -> list[str]:
    """The command that opens a file in one of the apps.

    Args:
        app_id: The app's id, from :func:`available`.
        file: The file's absolute path.

    Returns:
        The command, as arguments (run without a shell).

    Raises:
        SkylabError: No such app here, or a custom command that is empty or
            unreadable.
    """
    if app_id.startswith("custom:"):
        apps = config.skylab.open_with
        try:
            custom = apps[int(app_id.removeprefix("custom:"))]
            parts = split_command(custom.command)
        except (ValueError, IndexError) as error:
            raise SkylabError("That app isn't in Settings any more.") from error
        if not parts:
            raise SkylabError(f"{custom.name} has no command in Settings.")
        if any("{file}" in part for part in parts):
            return [part.replace("{file}", str(file)) for part in parts]
        return [*parts, str(file)]
    app = next((known for known in KNOWN if known.id == app_id), None)
    where = _locate(app) if app else None
    if app is None or where is None:
        raise SkylabError("That app isn't installed here.")
    if sys.platform == "darwin":
        return ["open", "-a", where, str(file)]
    return [where, str(file)]


def open_in(app_id: str, file: Path) -> None:
    """Open a file in one of the apps, without waiting for it.

    Args:
        app_id: The app's id.
        file: The file's absolute path.

    Raises:
        SkylabError: No such app, or it wouldn't start.
    """
    command = command_for(app_id, file)
    try:
        subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError as error:
        raise SkylabError(f"Couldn't start it: {error}") from error
