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
 * The cell goes by its id when the chip has one (since stage 5's ids), so
 * cells added or deleted above it since don't move where it lands; a chat
 * saved before then goes by its number.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { requestSkylabOpen } from './openRequest'

/** The event an open notebook listens for: a cell of it was asked for. */
export const CELL_REVEAL_EVENT = 'curious-astronaut:skylab-cell-reveal'

/** A cell asked for: its id when known, and its 1-based number. */
export interface CellAsked {
  id?: string
  number: number
}

/** The cell asked for and not yet shown. */
let waiting: ({ path: string } & CellAsked) | null = null

/**
 * Open Skylab at a notebook, scrolled to one of its cells.
 *
 * @param path The notebook's workspace-relative path.
 * @param cell The cell's 1-based number, when it was asked for.
 * @param id Its nbformat id, which wins when the notebook still has it.
 */
export function requestCellReveal(path: string, cell: number, id?: string): void {
  waiting = { path, number: cell, ...(id && { id }) }
  requestSkylabOpen(path)
  window.dispatchEvent(new Event(CELL_REVEAL_EVENT))
}

/**
 * Take the cell waiting to be shown in a notebook, if one is.
 *
 * @param path The notebook the editor shows.
 * @returns The cell (its id when known, and its number), or null when none
 *   waits for it.
 */
export function takeCellReveal(path: string): CellAsked | null {
  if (waiting?.path !== path) return null
  const { id, number } = waiting
  waiting = null
  return { ...(id && { id }), number }
}
