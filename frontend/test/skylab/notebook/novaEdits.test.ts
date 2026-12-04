/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Reading Nova's answer for the changes it proposes — a fence's label read as a cell to
 *   replace or a new cell, Python as code and Markdown as an explanation cell; only closed fences;
 *   a note's Markdown blocks, added or replacing it, four-backtick fences holding code.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import {
  appended,
  cellEdits,
  cellTypeOf,
  fenceTarget,
  noteEdits,
  noteTarget,
} from '../../../src/skylab/notebook/novaEdits'

it('reads where a notebook fence sends its block', () => {
  expect(fenceTarget('cell=3')).toEqual({ kind: 'replace', number: 3 })
  expect(fenceTarget('cell = 12 ')).toEqual({ kind: 'replace', number: 12 })
  expect(fenceTarget('new')).toEqual({ kind: 'insert' })
  expect(fenceTarget('new after=7')).toEqual({ kind: 'insert', after: 7 })
  expect(fenceTarget('title="x"')).toBeNull()
  expect(fenceTarget(undefined)).toBeNull()
})

it('makes Python a code cell, Markdown an explanation, and a shell command nothing', () => {
  expect(cellTypeOf('python', '')).toBe('code')
  expect(cellTypeOf('markdown', 'new')).toBe('markdown')
  expect(cellTypeOf('', 'cell=2')).toBe('code')
  expect(cellTypeOf('', '')).toBeNull()
  expect(cellTypeOf('bash', 'new')).toBeNull()
})

it('takes the closed cell blocks of an answer, with their labels and kinds', () => {
  const answer = [
    'What it does:',
    '```markdown new',
    '## The critic, Eq. (5)',
    '```',
    'Cell 2 becomes:',
    '```python cell=2',
    'q = np.zeros(10)',
    '```',
    'In a shell:',
    '```bash',
    'pip install numpy',
    '```',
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
  expect(cellEdits(answer)).toEqual([
    { target: { kind: 'insert' }, code: '## The critic, Eq. (5)', cellType: 'markdown' },
    { target: { kind: 'replace', number: 2 }, code: 'q = np.zeros(10)', cellType: 'code' },
    { target: { kind: 'insert' }, code: 'print(q)', cellType: 'code' },
    { target: null, code: 'x = 1', cellType: 'code' },
  ])
})

it('reads a note’s blocks: added to its end, or replacing it whole', () => {
  expect(noteTarget('append')).toBe('append')
  expect(noteTarget('note')).toBe('replace')
  expect(noteTarget(undefined)).toBeNull()
  const answer = [
    'Add this:',
    '````markdown append',
    '## SAC',
    '```python',
    'x = 1',
    '```',
    '````',
    '```python new',
    'print(1)',
    '```',
    '```md',
    'loose',
    '```',
  ].join('\n')
  expect(noteEdits(answer)).toEqual([
    { target: 'append', text: '## SAC\n```python\nx = 1\n```' },
    { target: null, text: 'loose' },
  ])
  expect(appended('# Notes\n\n', 'more')).toBe('# Notes\n\nmore\n')
  expect(appended('', 'only')).toBe('only\n')
})
