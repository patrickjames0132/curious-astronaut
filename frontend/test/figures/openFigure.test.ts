// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Opening a paper's figure in its Reader lights the figure there by its label
 *   (v9.67.0), and leaves the light alone when the figure has no label to find it by.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { describe, expect, it, vi } from 'vitest'
import { openFigureInReader } from '../../src/figures/openFigure'
import { passagesLit } from '../../src/store/highlight'

/**
 * Run the thunk with a dispatch that only records what it's given.
 *
 * @param label The figure's label, if any.
 * @returns What was dispatched.
 */
async function run(label: string | null): Promise<unknown[]> {
  const dispatched: unknown[] = []
  const dispatch = vi.fn((action: unknown) => {
    dispatched.push(action)
    return Promise.resolve()
  })
  await openFigureInReader('thread-1', 'p1', 'figure:3', label)(dispatch as never)
  return dispatched
}

describe('openFigureInReader', () => {
  it('lights the figure by its label on the paper’s thread', async () => {
    const dispatched = await run('Figure 3')
    expect(dispatched.at(-1)).toEqual(
      passagesLit({
        threadId: 'thread-1',
        answer: null,
        passage: null,
        places: [],
        labels: ['Figure 3'],
        quotes: [],
        scroll: false,
      }),
    )
  })

  it('lights nothing without a label', async () => {
    const dispatched = await run(null)
    expect(dispatched.some((action) => passagesLit.match(action as never))).toBe(false)
  })
})
