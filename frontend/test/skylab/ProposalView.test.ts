/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A proposal's diff, folded — long runs of unchanged lines left out but for a few
 *   either side of each change, so a one-line change to a long note shows as one.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import { lineDiff } from '../../src/skylab/notebook/diff'
import { folded } from '../../src/skylab/ProposalView'

it('folds unchanged runs, keeping context either side of a change', () => {
  const before = Array.from({ length: 20 }, (_line, index) => `line ${index + 1}`).join('\n')
  const after = before.replace('line 10', 'line ten')
  const shown = folded(lineDiff(before, after), 2)
  expect(shown).toEqual([
    { kind: 'fold', count: 7 },
    { kind: 'same', text: 'line 8' },
    { kind: 'same', text: 'line 9' },
    { kind: 'removed', text: 'line 10' },
    { kind: 'added', text: 'line ten' },
    { kind: 'same', text: 'line 11' },
    { kind: 'same', text: 'line 12' },
    { kind: 'fold', count: 8 },
  ])
})

it('folds nothing in a short change', () => {
  expect(folded(lineDiff('a\nb', 'a\nc'))).toHaveLength(3)
})
