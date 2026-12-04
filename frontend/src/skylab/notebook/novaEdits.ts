/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Nova's code, as edits to the notebook on screen (v9.21.0). Nova labels each
 * code block's fence with where it goes: ```` ```python cell=3 ```` replaces
 * cell 3, ```` ```python new ```` is a new cell (the Skylab framing in the
 * researcher asks for it). `fenceTarget` reads that label for the buttons
 * under one block (`CodeActions`); `codeEdits` reads a whole answer, and
 * `applyEdits` makes its changes at once, for the "Automatic" setting
 * (`skylab.nova_edits`), keeping an Undo for each.
 *
 * What was applied is remembered here, by file and code, so the block's
 * buttons can say so and offer the Undo. In memory only: an Undo means
 * something only while the notebook is as Nova left it, this session.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'
import type { SkylabCells } from '../onScreen'

/** Where a code block goes: over a numbered cell, or in as a new one. */
export type FenceTarget = { kind: 'replace'; number: number } | { kind: 'insert' }

/** One code block of an answer, as an edit. */
export interface CellEdit {
  /** Where it goes; null when the fence doesn't say. */
  target: FenceTarget | null
  /** The cell's whole source. */
  code: string
}

/** An edit made to the notebook, and how to take it back. */
export interface AppliedEdit {
  /** What it did, for the block's status: "Inserted as cell 4." */
  label: string
  /** Puts the notebook back as it was. */
  undo: () => void
}

/**
 * Where a fence's label sends its code.
 *
 * @param meta The fence's words after the language (`cell=3`, `new`).
 * @returns The target, or null when the label names none.
 */
export function fenceTarget(meta: string | undefined): FenceTarget | null {
  if (!meta) return null
  const cell = /\bcell\s*=\s*(\d+)\b/i.exec(meta)
  if (cell) return { kind: 'replace', number: Number(cell[1]) }
  return /\bnew\b/i.test(meta) ? { kind: 'insert' } : null
}

/** A fence's opening line: its backticks, language and label. */
const OPENING = /^(`{3,})[ \t]*([\w+-]*)[ \t]*(.*)$/
/** The languages a block is Python in. */
const PYTHON = /^(python3?|py|ipython)$/i

/**
 * The code blocks of an answer, in order. Read line by line, as Markdown
 * does, so one block's closing fence is never taken for the next one's
 * opening. Only closed fences count, so an answer cut off mid-block never
 * applies half a cell.
 *
 * @param markdown The answer's text.
 * @returns Its Python blocks as edits.
 */
export function codeEdits(markdown: string): CellEdit[] {
  const edits: CellEdit[] = []
  let open: { ticks: string; language: string; meta: string; lines: string[] } | null = null
  for (const line of markdown.split('\n')) {
    if (open) {
      if (line.trim().startsWith(open.ticks) && /^`+$/.test(line.trim())) {
        const target = fenceTarget(open.meta)
        // An unlabelled block (no language) is Python only when it names a cell.
        if (PYTHON.test(open.language) || (!open.language && target))
          edits.push({ target, code: open.lines.join('\n') })
        open = null
      } else open.lines.push(line)
      continue
    }
    const opening = OPENING.exec(line.trim())
    if (opening) open = { ticks: opening[1], language: opening[2], meta: opening[3], lines: [] }
  }
  return edits
}

/**
 * Make an answer's edits to the notebook at once: every replacement, then
 * the new cells after the cell in focus, in order. Cells are found by number
 * before anything moves, so a new cell never shifts a later "cell=5". A
 * block whose fence names no place is left to its buttons.
 *
 * @param cells The notebook's cells.
 * @param edits The answer's edits.
 * @param focusId The cell the question was asked from, if any.
 * @returns What was applied, one per edit made, in order.
 */
export function applyEdits(
  cells: SkylabCells,
  edits: CellEdit[],
  focusId: string | null,
): { code: string; applied: AppliedEdit }[] {
  const resolved = edits.map((edit) => ({
    ...edit,
    cellId: edit.target?.kind === 'replace' ? cells.idAt(edit.target.number) : undefined,
  }))
  const made: { code: string; applied: AppliedEdit }[] = []
  for (const edit of resolved) {
    if (edit.target?.kind !== 'replace' || !edit.cellId) continue
    const before = cells.source(edit.cellId)
    if (before === undefined || before === edit.code) continue
    made.push({ code: edit.code, applied: replaceCell(cells, edit.cellId, edit.code) })
  }
  let after = focusId && cells.number(focusId) > 0 ? focusId : null
  for (const edit of resolved) {
    if (edit.target?.kind !== 'insert') continue
    const applied = insertCell(cells, after, edit.code)
    made.push({ code: edit.code, applied: applied.applied })
    after = applied.cellId
  }
  return made
}

/**
 * Replace a cell's source, keeping the old one for its Undo.
 *
 * @param cells The notebook's cells.
 * @param cellId The cell.
 * @param code Its new source.
 * @returns What was done.
 */
export function replaceCell(cells: SkylabCells, cellId: string, code: string): AppliedEdit {
  const before = cells.source(cellId) ?? ''
  const number = cells.number(cellId)
  cells.replace(cellId, code)
  return { label: `Cell ${number} replaced.`, undo: () => cells.replace(cellId, before) }
}

/**
 * Add a code cell, keeping its Undo (which removes it again).
 *
 * @param cells The notebook's cells.
 * @param afterId The cell it follows, or null for the end.
 * @param code Its source.
 * @returns What was done, and the new cell's id.
 */
export function insertCell(
  cells: SkylabCells,
  afterId: string | null,
  code: string,
): { applied: AppliedEdit; cellId: string } {
  const cellId = cells.insertAfter(afterId, code)
  return {
    cellId,
    applied: {
      label: `Inserted as cell ${cells.number(cellId)}.`,
      undo: () => cells.remove(cellId),
    },
  }
}

// --- What was applied, by file and code, for the blocks' buttons ---

const appliedEdits = new Map<string, AppliedEdit>()
const listeners = new Set<() => void>()
let version = 0

/**
 * The registry's key for one block of code in one file.
 *
 * @param path The notebook's path.
 * @param code The block's code.
 * @returns The key.
 */
const keyOf = (path: string, code: string) => `${path}\u0000${code}`

/** Tell the blocks something was applied or undone. */
function changed() {
  version++
  listeners.forEach((listener) => listener())
}

/**
 * Remember an edit made to a file, so its block shows it and its Undo.
 *
 * @param path The notebook's path.
 * @param code The block's code.
 * @param applied What was done.
 */
export function rememberApplied(path: string, code: string, applied: AppliedEdit): void {
  appliedEdits.set(keyOf(path, code), applied)
  changed()
}

/**
 * The edit a block's code made to a file, if it's still standing.
 *
 * @param path The notebook's path.
 * @param code The block's code.
 * @returns It, or undefined.
 */
export function appliedFor(path: string, code: string): AppliedEdit | undefined {
  return appliedEdits.get(keyOf(path, code))
}

/**
 * Undo a block's edit, and forget it.
 *
 * @param path The notebook's path.
 * @param code The block's code.
 */
export function undoApplied(path: string, code: string): void {
  const applied = appliedEdits.get(keyOf(path, code))
  if (!applied) return
  applied.undo()
  appliedEdits.delete(keyOf(path, code))
  changed()
}

/**
 * Re-render when an edit is applied or undone.
 *
 * @returns A number that changes with every one.
 */
export function useAppliedVersion(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => version,
    () => version,
  )
}
