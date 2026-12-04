/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Asking the shell to open Skylab at a file, from anywhere (v9.21.0): a
 * question's tag in Nova's chat names the note or notebook it was asked
 * beside, and a click on it should go there. Whether Skylab is open, and at
 * what, is the shell's own state (`App.tsx`), so the ask travels as a window
 * event, the way `assistant/keepChatInView` asks the shell to open the dock.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** The event the shell listens for; its `detail` is the file's path. */
export const SKYLAB_OPEN_EVENT = 'curious-astronaut:skylab-open'

/**
 * Ask the shell to open Skylab at a note or notebook.
 *
 * @param path The file's workspace-relative path.
 */
export function requestSkylabOpen(path: string): void {
  window.dispatchEvent(new CustomEvent<string>(SKYLAB_OPEN_EVENT, { detail: path }))
}
