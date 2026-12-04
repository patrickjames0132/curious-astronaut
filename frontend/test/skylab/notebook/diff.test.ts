/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The line diff behind "Replace cell n"'s preview — kept, removed and added lines in order.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import { lineDiff } from '../../../src/skylab/notebook/diff'

it('marks what stays, goes and arrives, in order', () => {
  expect(
    lineDiff(
      'import numpy as np\nq = np.zeros(4)\nq[9]',
      'import numpy as np\nq = np.zeros(10)\nq[9]',
    ),
  ).toEqual([
    { kind: 'same', text: 'import numpy as np' },
    { kind: 'removed', text: 'q = np.zeros(4)' },
    { kind: 'added', text: 'q = np.zeros(10)' },
    { kind: 'same', text: 'q[9]' },
  ])
})

it('handles lines only added or only removed', () => {
  expect(lineDiff('a', 'a\nb')).toEqual([
    { kind: 'same', text: 'a' },
    { kind: 'added', text: 'b' },
  ])
  expect(lineDiff('a\nb', 'b')).toEqual([
    { kind: 'removed', text: 'a' },
    { kind: 'same', text: 'b' },
  ])
})
