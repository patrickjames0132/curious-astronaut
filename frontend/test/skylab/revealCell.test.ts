/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Opening a notebook at a cell from the chat: the cell waits for that
 * notebook's editor alone, is taken once, and the ask opens Skylab there.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { CELL_REVEAL_EVENT, requestCellReveal, takeCellReveal } from '../../src/skylab/revealCell'

it('opens Skylab at the notebook and leaves the cell for its editor to take, once', () => {
  const opened = vi.fn()
  const revealed = vi.fn()
  window.addEventListener('curious-astronaut:skylab-open', opened)
  window.addEventListener(CELL_REVEAL_EVENT, revealed)
  requestCellReveal('RL/dqn.ipynb', 7)
  window.removeEventListener('curious-astronaut:skylab-open', opened)
  window.removeEventListener(CELL_REVEAL_EVENT, revealed)
  expect((opened.mock.calls[0][0] as CustomEvent<string>).detail).toBe('RL/dqn.ipynb')
  expect(revealed).toHaveBeenCalledOnce()
  // Another notebook's editor doesn't take it; this one does, once.
  expect(takeCellReveal('RL/other.ipynb')).toBeNull()
  expect(takeCellReveal('RL/dqn.ipynb')).toEqual({ number: 7 })
  expect(takeCellReveal('RL/dqn.ipynb')).toBeNull()
})

it('carries the cell’s id when the chip has one', () => {
  requestCellReveal('RL/dqn.ipynb', 7, 'c42')
  expect(takeCellReveal('RL/dqn.ipynb')).toEqual({ id: 'c42', number: 7 })
})
