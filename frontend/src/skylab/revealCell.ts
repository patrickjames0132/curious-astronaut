/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Opening a notebook at one of its cells, from the chat (Skylab stage 5): a
 * "Ran cell 7" step in Nova's answer goes to that cell. Skylab is opened at
 * the file the usual way (`requestSkylabOpen`), and the cell waits here
 * until the notebook's editor has loaded and takes it; an editor already
 * showing the file hears about it at once through the window event.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { requestSkylabOpen } from './openRequest'

/** The event an open notebook listens for: a cell of it was asked for. */
export const CELL_REVEAL_EVENT = 'curious-astronaut:skylab-cell-reveal'

/** The cell asked for and not yet shown. */
let waiting: { path: string; cell: number } | null = null

/**
 * Open Skylab at a notebook, scrolled to one of its cells.
 *
 * @param path The notebook's workspace-relative path.
 * @param cell The cell's 1-based number.
 */
export function requestCellReveal(path: string, cell: number): void {
  waiting = { path, cell }
  requestSkylabOpen(path)
  window.dispatchEvent(new Event(CELL_REVEAL_EVENT))
}

/**
 * Take the cell waiting to be shown in a notebook, if one is.
 *
 * @param path The notebook the editor shows.
 * @returns The cell's 1-based number, or null when none waits for it.
 */
export function takeCellReveal(path: string): number | null {
  if (waiting?.path !== path) return null
  const { cell } = waiting
  waiting = null
  return cell
}
