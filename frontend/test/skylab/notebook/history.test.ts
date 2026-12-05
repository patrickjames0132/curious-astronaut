/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A notebook's Undo and Redo — typing joined into one step while it keeps coming, a
 *   new change forgetting the redo, a run's outputs kept through an undo, a Clear outputs undone,
 *   the cell to select, the keys, and the smallest text change.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import {
  EMPTY_HISTORY,
  HISTORY_LIMIT,
  TYPING_GROUP_MS,
  changedCell,
  historyKey,
  record,
  redo,
  restoreCells,
  textChange,
  undo,
} from '../../../src/skylab/notebook/history'
import type { NotebookCell } from '../../../src/skylab/notebook/model'
import type { NotebookOutput } from '../../../src/api'

/**
 * A code cell.
 *
 * @param id Its id.
 * @param source Its source.
 * @param outputs Its outputs.
 * @returns The cell.
 */
function cellOf(id: string, source: string, outputs: NotebookOutput[] = []): NotebookCell {
  return {
    id,
    type: 'code',
    source,
    outputs,
    executionCount: outputs.length ? 1 : null,
    extra: {},
  }
}

const printed: NotebookOutput[] = [{ output_type: 'stream', name: 'stdout', text: 'hi\n' }]

it('joins typing in one cell into one step while it keeps coming', () => {
  const zero = [cellOf('a', '')]
  const one = [cellOf('a', 'x')]
  const two = [cellOf('a', 'xy')]
  let history = record(EMPTY_HISTORY, { before: zero, after: one, typedIn: 'a', at: 0 })
  history = record(history, { before: one, after: two, typedIn: 'a', at: 100 })
  expect(history.past).toHaveLength(1)
  expect(history.past[0].before).toBe(zero)
  expect(history.past[0].after).toBe(two)
  // A pause starts a new step, and so does typing in another cell.
  history = record(history, { before: two, after: one, typedIn: 'a', at: 100 + TYPING_GROUP_MS })
  history = record(history, { before: one, after: two, typedIn: 'b', at: 101 + TYPING_GROUP_MS })
  expect(history.past).toHaveLength(3)
})

it('forgets what could be redone when something new is done, and keeps a bounded past', () => {
  const before = [cellOf('a', '1')]
  const after = [cellOf('a', '2')]
  const history = record(EMPTY_HISTORY, { before, after, at: 0 })
  const undone = undo(history, after)!
  expect(undone.history.future).toHaveLength(1)
  expect(record(undone.history, { before, after, at: 1 }).future).toEqual([])
  let long = EMPTY_HISTORY
  for (let step = 0; step < HISTORY_LIMIT + 5; step += 1)
    long = record(long, { before, after, at: step })
  expect(long.past).toHaveLength(HISTORY_LIMIT)
})

it('undoes and redoes a deleted cell, selecting it', () => {
  const both = [cellOf('a', '1'), cellOf('b', '2', printed)]
  const one = [both[0]]
  const history = record(EMPTY_HISTORY, { before: both, after: one, at: 0 })
  const undone = undo(history, one)!
  expect(undone.cells.map((cell) => cell.id)).toEqual(['a', 'b'])
  // The cell comes back with its outputs.
  expect(undone.cells[1].outputs).toBe(printed)
  expect(undone.select).toBe('b')
  const redone = redo(undone.history, undone.cells)!
  expect(redone.cells.map((cell) => cell.id)).toEqual(['a'])
  expect(redone.history.past).toHaveLength(1)
  expect(undo(EMPTY_HISTORY, one)).toBeNull()
  expect(redo(EMPTY_HISTORY, one)).toBeNull()
})

it('keeps outputs from a run since, but brings back outputs a Clear took', () => {
  const ran = [cellOf('a', 'x', printed)]
  const cleared = [cellOf('a', 'x')]
  // Clear outputs, undone straight away: the outputs come back.
  expect(restoreCells(cleared, ran, cleared)[0].outputs).toBe(printed)
  // Typing, then a run, then Undo: the text goes back, the new outputs stay.
  const typedBefore = [cellOf('a', 'x')]
  const typedAfter = [cellOf('a', 'xy')]
  const runSince = [{ ...typedAfter[0], outputs: printed, executionCount: 3 }]
  const restored = restoreCells(runSince, typedBefore, typedAfter)
  expect(restored[0].source).toBe('x')
  expect(restored[0].outputs).toBe(printed)
  expect(restored[0].executionCount).toBe(3)
})

it('picks the cell a step changed', () => {
  const one = cellOf('a', '1')
  const two = cellOf('b', '2')
  expect(changedCell([one, two], [one, { ...two, source: '3' }])).toBe('b')
  expect(changedCell([one, two], [two, one])).toBe('b')
  expect(changedCell([one, two], [one])).toBe('a')
  expect(changedCell([one], [])).toBeNull()
})

it('reads Undo and Redo from the keys, on a Mac or not', () => {
  const press = (key: string, mods: Partial<Record<'meta' | 'ctrl' | 'shift' | 'alt', boolean>>) =>
    historyKey({
      key,
      metaKey: !!mods.meta,
      ctrlKey: !!mods.ctrl,
      shiftKey: !!mods.shift,
      altKey: !!mods.alt,
    })
  expect(press('z', { meta: true })).toBe('undo')
  expect(press('z', { ctrl: true })).toBe('undo')
  expect(press('Z', { meta: true, shift: true })).toBe('redo')
  expect(press('y', { ctrl: true })).toBe('redo')
  expect(press('z', {})).toBeNull()
  expect(press('z', { meta: true, alt: true })).toBeNull()
  expect(press('a', { meta: true })).toBeNull()
})

it('finds the smallest text change', () => {
  expect(textChange('print(x)', 'print(xy)')).toEqual({ from: 7, to: 7, insert: 'y' })
  expect(textChange('abc', 'ac')).toEqual({ from: 1, to: 2, insert: '' })
  expect(textChange('aaa', 'aa')).toEqual({ from: 2, to: 3, insert: '' })
  expect(textChange('', 'new')).toEqual({ from: 0, to: 0, insert: 'new' })
  expect(textChange('same', 'same')).toEqual({ from: 4, to: 4, insert: '' })
})
