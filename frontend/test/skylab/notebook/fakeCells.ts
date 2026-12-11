/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: An in-memory notebook's cells (and note) for the tests of Nova's edits — what the
 *   editors register, over a plain list or string, so an edit and its Undo can be read back.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import type { SkylabCells, SkylabNote } from '../../../src/skylab/onScreen'

/**
 * Cells over a list of `{id, source}`, numbered from 1.
 *
 * @param sources Each cell's source; the ids are c1, c2, ….
 * @returns The cells, a reader of every source in order, and of every cell's type.
 */
export function fakeCells(...sources: string[]) {
  let list = sources.map((source, index) => ({ id: `c${index + 1}`, source, type: 'code' }))
  let made = 0
  const cells: SkylabCells = {
    source: (cellId) => list.find((cell) => cell.id === cellId)?.source,
    number: (cellId) => list.findIndex((cell) => cell.id === cellId) + 1,
    idAt: (number) => list[number - 1]?.id,
    replace: (cellId, source) => {
      list = list.map((cell) => (cell.id === cellId ? { ...cell, source } : cell))
    },
    insertAfter: (cellId, source, type = 'code') => {
      const cell = { id: `new${++made}`, source, type }
      const at = cellId === null ? -1 : list.findIndex((each) => each.id === cellId)
      list = at < 0 ? [...list, cell] : [...list.slice(0, at + 1), cell, ...list.slice(at + 1)]
      return cell.id
    },
    insertFirst: (source, type = 'code') => {
      const cell = { id: `new${++made}`, source, type }
      list = [cell, ...list]
      return cell.id
    },
    remove: (cellId) => {
      list = list.filter((cell) => cell.id !== cellId)
    },
    novaRun: () => {},
  }
  return {
    cells,
    sources: () => list.map((cell) => cell.source),
    types: () => list.map((cell) => cell.type),
  }
}

/**
 * A note's text over a string, as the note editor registers it.
 *
 * @param text Its text to begin with.
 * @returns The note, and a reader of its text.
 */
export function fakeNote(text: string) {
  let now = text
  const note: SkylabNote = { text: () => now, write: (next) => (now = next) }
  return { note, text: () => now }
}
