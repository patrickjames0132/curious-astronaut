/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Asking the shell to open the library's viewer at a source, from anywhere
 * (v9.28.0): the Library modal's Open, and a question's tag in Nova's chat
 * naming the source it was asked beside. Whether the viewer is open, and at
 * what, is the shell's own state (`App.tsx`), so the ask travels as a window
 * event, as Skylab's does (`skylab/openRequest`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** The event the shell listens for; its `detail` is the source's id. */
export const SOURCE_OPEN_EVENT = 'curious-astronaut:source-open'

/**
 * Ask the shell to open the library's viewer at a source.
 *
 * @param sourceId The source's id.
 */
export function requestSourceOpen(sourceId: string): void {
  window.dispatchEvent(new CustomEvent<string>(SOURCE_OPEN_EVENT, { detail: sourceId }))
}
