// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The button over a scrolling tool's page — the ↑ at the top, Back to top scrolled
 *   down; and over a Reader a Skylab link opened, Back to Skylab in the ↑'s place, one pill only.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { act, cleanup, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, expect, it } from 'vitest'
import explorations, { type ThreadRecord } from '../../src/store/explorations'
import ScrollNav from '../../src/tools/ScrollNav'
import { setSkylabTrip } from '../../src/skylab/readerTrip'

afterEach(() => {
  cleanup()
  setSkylabTrip(null)
})

const THREAD = { id: 't1', title: 'DQN', data: {} } as unknown as ThreadRecord

/**
 * The nav's buttons, by name.
 *
 * @param atTop Whether the page is at its top.
 * @returns Their accessible names.
 */
function buttons(atTop: boolean) {
  const store = configureStore({ reducer: { explorations } })
  render(
    <Provider store={store}>
      <ScrollNav
        atTop={atTop}
        thread={THREAD}
        tool="reader"
        paperTitle="DQN"
        topTitle="Back to the top of the paper"
        onTop={() => {}}
      />
    </Provider>,
  )
  return screen
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label') ?? button.textContent)
}

it('shows the ↑ at the top and Back to top scrolled down', () => {
  expect(buttons(true)).toEqual(['Back to this paper’s cards'])
  cleanup()
  expect(buttons(false)).toEqual(['Back to top'])
})

it('shows Back to Skylab in the ↑’s place over a Reader a Skylab link opened', () => {
  act(() => setSkylabTrip({ path: 'RL/dqn.ipynb', exploration: 'x', threadId: 't1' }))
  expect(buttons(true)).toEqual(['Back to Skylab'])
  cleanup()
  expect(buttons(false)).toEqual(['Back to top'])
})
