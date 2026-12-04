/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Asking the shell to open Skylab at a file, from anywhere (v9.21.0): a
 * question's tag in Nova's chat names the note or notebook it was asked
 * beside, and a click on it should go there. Whether Skylab is open, and at
 * what, is the shell's own state (`App.tsx`), so the ask travels as a window
 * event, the way `assistant/keepChatInView` asks the shell to open the dock.
 * So does a follow: another exploration opened with Skylab kept at the file.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** The event the shell listens for; its `detail` is the file's path. */
export const SKYLAB_OPEN_EVENT = 'curious-astronaut:skylab-open'

import type { SkylabTrip } from './readerTrip'

/**
 * Ask the shell to open Skylab at a note or notebook.
 *
 * @param path The file's workspace-relative path.
 */
export function requestSkylabOpen(path: string): void {
  window.dispatchEvent(new CustomEvent<string>(SKYLAB_OPEN_EVENT, { detail: path }))
}

/** The event the shell listens for to open another exploration and Skylab
 *  at a file in it; its `detail` says which (v9.21.0). */
export const SKYLAB_FOLLOW_EVENT = 'curious-astronaut:skylab-follow'

/** What a follow names: the exploration, and the file to stay on. */
export interface SkylabFollow {
  exploration: string
  path: string
  /** The chat to show in Nova's panel there: the one that asked about it. */
  chat?: string | null
  /** The exploration's name, for Skylab's header meanwhile. */
  name?: string
}

/**
 * Ask the shell to open another exploration, keeping Skylab open at a file:
 * where that file's earlier chats with Nova are.
 *
 * @param exploration The exploration's id.
 * @param path The file's workspace-relative path.
 * @param extra The chat to show there, and the exploration's name.
 * @param extra.chat The chat that asked about the file.
 * @param extra.name The exploration's name.
 */
export function requestSkylabFollow(
  exploration: string,
  path: string,
  extra: { chat?: string | null; name?: string } = {},
): void {
  window.dispatchEvent(
    new CustomEvent<SkylabFollow>(SKYLAB_FOLLOW_EVENT, {
      detail: { exploration, path, ...extra },
    }),
  )
}

/** The event the shell listens for to close Skylab (v9.21.0). */
export const SKYLAB_CLOSE_EVENT = 'curious-astronaut:skylab-close'

/**
 * Ask the shell to close Skylab: a place link showing its paper's Reader.
 * The shell closes Skylab on its own when the thread or tool changes, but
 * not when the Reader it opens is already the one behind Skylab (back to
 * Skylab, then the link again).
 */
export function requestSkylabClose(): void {
  window.dispatchEvent(new Event(SKYLAB_CLOSE_EVENT))
}

/** The event the shell listens for to go back to Skylab from a Reader a
 *  place link opened; its `detail` is the trip (v9.21.0). */
export const SKYLAB_RETURN_EVENT = 'curious-astronaut:skylab-return'

/**
 * Ask the shell to go back to Skylab: to the exploration and the thread and
 * tool that were under it when the link was clicked, then Skylab at the
 * file. The shell's, since each step would otherwise close Skylab.
 *
 * @param trip Where to go back to.
 */
export function requestSkylabReturn(trip: SkylabTrip): void {
  window.dispatchEvent(new CustomEvent<SkylabTrip>(SKYLAB_RETURN_EVENT, { detail: trip }))
}
