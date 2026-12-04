/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Nova's code as notebook edits — a fence's label read as a cell to replace or a new
 *   cell; only closed Python fences taken from an answer; an answer's edits made at once (cells
 *   found by number before anything moves, new cells in order after the focus) and each undone.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import {
  appliedFor,
  applyEdits,
  codeEdits,
  fenceTarget,
  rememberApplied,
  undoApplied,
} from '../../../src/skylab/notebook/novaEdits'
import { fakeCells } from './fakeCells'

it('reads where a fence sends its code', () => {
  expect(fenceTarget('cell=3')).toEqual({ kind: 'replace', number: 3 })
  expect(fenceTarget('cell = 12 ')).toEqual({ kind: 'replace', number: 12 })
  expect(fenceTarget('new')).toEqual({ kind: 'insert' })
  expect(fenceTarget('title="x"')).toBeNull()
  expect(fenceTarget(undefined)).toBeNull()
})

it('takes the closed Python blocks of an answer, with their labels', () => {
  const answer = [
    'Cell 2 becomes:',
    '```python cell=2',
    'q = np.zeros(10)',
    '```',
    'In a shell:',
    '```bash',
    'pip install numpy',
    '```',
    'And a new cell:',
    '```python new',
    'print(q)',
    '```',
    'Unlabelled:',
    '```python',
    'x = 1',
    '```',
    '```python new',
    'cut off mid-blo',
  ].join('\n')
  expect(codeEdits(answer)).toEqual([
    { target: { kind: 'replace', number: 2 }, code: 'q = np.zeros(10)' },
    { target: { kind: 'insert' }, code: 'print(q)' },
    { target: null, code: 'x = 1' },
  ])
})

it('makes an answer’s edits at once, finding cells before new ones shift them', () => {
  const { cells, sources } = fakeCells('a = 1', 'b = 2', 'c = 3')
  const made = applyEdits(
    cells,
    [
      { target: { kind: 'insert' }, code: 'first new' },
      { target: { kind: 'insert' }, code: 'second new' },
      { target: { kind: 'replace', number: 3 }, code: 'c = 30' },
      { target: null, code: 'left to its buttons' },
      { target: { kind: 'replace', number: 9 }, code: 'past the end' },
    ],
    'c1',
  )
  expect(sources()).toEqual(['a = 1', 'first new', 'second new', 'b = 2', 'c = 30'])
  expect(made.map((each) => each.applied.label)).toEqual([
    'Cell 3 replaced.',
    'Inserted as cell 2.',
    'Inserted as cell 3.',
  ])
  // Each undoes on its own.
  made[1].applied.undo()
  made[0].applied.undo()
  expect(sources()).toEqual(['a = 1', 'second new', 'b = 2', 'c = 3'])
})

it('puts new cells at the end with no cell in focus', () => {
  const { cells, sources } = fakeCells('a = 1')
  applyEdits(cells, [{ target: { kind: 'insert' }, code: 'z' }], null)
  expect(sources()).toEqual(['a = 1', 'z'])
})

it('remembers an applied edit by file and code until it is undone', () => {
  const { cells, sources } = fakeCells('a = 1')
  const [{ applied }] = applyEdits(
    cells,
    [{ target: { kind: 'replace', number: 1 }, code: 'a = 2' }],
    null,
  )
  rememberApplied('n.ipynb', 'a = 2', applied)
  expect(appliedFor('n.ipynb', 'a = 2')?.label).toBe('Cell 1 replaced.')
  expect(appliedFor('other.ipynb', 'a = 2')).toBeUndefined()
  undoApplied('n.ipynb', 'a = 2')
  expect(sources()).toEqual(['a = 1'])
  expect(appliedFor('n.ipynb', 'a = 2')).toBeUndefined()
})
