/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A notebook's Undo and Redo: one history for the whole notebook, so the
 * toolbar's Undo and Redo buttons, Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z (or Ctrl+Y) take back
 * whatever was done last, wherever it was done: typing in any cell, adding,
 * deleting or moving a cell, changing its type, clearing outputs, or a change
 * of Nova's accepted.
 *
 * **Each step is the cells before and after.** The cells are immutable, so a
 * step costs two arrays of references, not copies of the notebook. Typing in
 * one cell joins the step before it while it keeps coming
 * ({@link TYPING_GROUP_MS}), so Undo takes back a burst of typing, not a
 * letter.
 *
 * **Running isn't a step.** Outputs stream in outside the history, and Undo
 * leaves them as they are: a cell's outputs only go back with a step when
 * they are still the ones that step left (a Clear outputs undone right away,
 * a code cell turned to Markdown and back). A cell run since keeps its new
 * outputs.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { NotebookCell } from './model'

/** How long a pause in typing in one cell starts a new step, in ms. */
export const TYPING_GROUP_MS = 800

/** How many steps back a notebook remembers. */
export const HISTORY_LIMIT = 200

/** One change to the notebook, as the cells before and after it. */
export interface HistoryStep {
  before: NotebookCell[]
  after: NotebookCell[]
  /** The cell typed in, for a step of typing (it joins the next keystrokes). */
  typedIn?: string
  /** When it last changed, in ms. */
  at: number
}

/** The steps to undo (oldest first) and to redo (most recently undone last). */
export interface NotebookHistory {
  past: HistoryStep[]
  future: HistoryStep[]
}

/** A notebook's history before anything is done. */
export const EMPTY_HISTORY: NotebookHistory = { past: [], future: [] }

/**
 * Remember a change. A new change forgets what could be redone.
 *
 * @param history The history so far.
 * @param step The change.
 * @returns The history with it.
 */
export function record(history: NotebookHistory, step: HistoryStep): NotebookHistory {
  const last = history.past[history.past.length - 1]
  if (
    last &&
    step.typedIn !== undefined &&
    last.typedIn === step.typedIn &&
    step.at - last.at < TYPING_GROUP_MS &&
    history.future.length === 0
  ) {
    const joined = { ...last, after: step.after, at: step.at }
    return { past: [...history.past.slice(0, -1), joined], future: [] }
  }
  return { past: [...history.past, step].slice(-HISTORY_LIMIT), future: [] }
}

/**
 * The cells a step goes back (or forward) to, with what happened outside the
 * history kept: a cell's outputs and run count go with the step only while
 * they are still the ones the step left.
 *
 * @param current The cells now.
 * @param target The step's cells to go to.
 * @param left The step's other side, which the cells now came from.
 * @returns The cells to show.
 */
export function restoreCells(
  current: NotebookCell[],
  target: NotebookCell[],
  left: NotebookCell[],
): NotebookCell[] {
  const live = new Map(current.map((cell) => [cell.id, cell]))
  const was = new Map(left.map((cell) => [cell.id, cell]))
  return target.map((cell) => {
    const now = live.get(cell.id)
    if (!now) return cell
    const then = was.get(cell.id)
    const untouched =
      then !== undefined &&
      now.outputs === then.outputs &&
      now.executionCount === then.executionCount
    return untouched ? cell : { ...cell, outputs: now.outputs, executionCount: now.executionCount }
  })
}

/**
 * The cell a step changed, to select once it is undone or redone: the first
 * one whose place, text or type differs between the two sides.
 *
 * @param from The cells before the step is undone (or redone).
 * @param to The cells after.
 * @returns The cell's id in `to` (the last cell when only a removal differs),
 *   or null when there are no cells.
 */
export function changedCell(from: NotebookCell[], to: NotebookCell[]): string | null {
  const index = to.findIndex(
    (cell, at) =>
      from[at]?.id !== cell.id || from[at].source !== cell.source || from[at].type !== cell.type,
  )
  if (index >= 0) return to[index].id
  return to[Math.min(from.length, to.length) - 1]?.id ?? null
}

/** What undoing or redoing a step gives: the cells, the cell to select, the history. */
export interface Travelled {
  cells: NotebookCell[]
  select: string | null
  history: NotebookHistory
}

/**
 * Undo the last step.
 *
 * @param history The history.
 * @param current The cells now.
 * @returns The cells it goes back to, or null with nothing to undo.
 */
export function undo(history: NotebookHistory, current: NotebookCell[]): Travelled | null {
  const step = history.past[history.past.length - 1]
  if (!step) return null
  const cells = restoreCells(current, step.before, step.after)
  return {
    cells,
    select: changedCell(current, cells),
    history: { past: history.past.slice(0, -1), future: [...history.future, step] },
  }
}

/**
 * Redo the last step undone.
 *
 * @param history The history.
 * @param current The cells now.
 * @returns The cells it goes forward to, or null with nothing to redo.
 */
export function redo(history: NotebookHistory, current: NotebookCell[]): Travelled | null {
  const step = history.future[history.future.length - 1]
  if (!step) return null
  const cells = restoreCells(current, step.after, step.before)
  return {
    cells,
    select: changedCell(current, cells),
    // Redone, it no longer joins typing that follows.
    history: {
      past: [...history.past, { ...step, typedIn: undefined }],
      future: history.future.slice(0, -1),
    },
  }
}

/**
 * Whether a key press is Undo (Cmd/Ctrl+Z) or Redo (Cmd/Ctrl+Shift+Z, Ctrl+Y).
 *
 * @param event The key press.
 * @returns Which, or null for neither.
 */
export function historyKey(event: {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
}): 'undo' | 'redo' | null {
  if (event.altKey || !(event.metaKey || event.ctrlKey)) return null
  const key = event.key.toLowerCase()
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo'
  if (key === 'y' && !event.shiftKey) return 'redo'
  return null
}

/**
 * The smallest change that turns one text into another: what differs between
 * their common start and common end.
 *
 * @param from The text now.
 * @param to The text wanted.
 * @returns The range of `from` to replace and what to put there.
 */
export function textChange(from: string, to: string): { from: number; to: number; insert: string } {
  let start = 0
  const shortest = Math.min(from.length, to.length)
  while (start < shortest && from[start] === to[start]) start += 1
  let end = 0
  while (end < shortest - start && from[from.length - 1 - end] === to[to.length - 1 - end]) end += 1
  return { from: start, to: from.length - end, insert: to.slice(start, to.length - end) }
}
