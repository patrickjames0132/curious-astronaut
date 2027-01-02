// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The button over a scrolling tool's page — the ↑ at the top, Back to top scrolled
 *   down; over a Reader a Skylab link opened, Back to Skylab in the ↑'s place, where the link
 *   landed it until the reader scrolls away, then Back to top.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { act, cleanup, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, expect, it } from 'vitest'
import explorations, { type ThreadRecord } from '../../src/store/explorations'
import ScrollNav from '../../src/tools/ScrollNav'
import { setSkylabTrip, tripScrolledAway } from '../../src/skylab/readerTrip'

afterEach(() => {
  cleanup()
  setSkylabTrip(null)
})

const THREAD = { id: 't1', title: 'DQN', data: {} } as unknown as ThreadRecord

/**
 * The nav's buttons, by name.
 *
 * @param atTop Whether the page is at its top.
 * @param thread The thread.
 * @param scrolledAway Whether the reader has scrolled by hand since the way back was set.
 * @returns Their accessible names.
 */
function buttons(atTop: boolean, thread: ThreadRecord = THREAD, scrolledAway?: boolean) {
  const store = configureStore({ reducer: { explorations } })
  render(
    <Provider store={store}>
      <ScrollNav
        atTop={atTop}
        thread={thread}
        tool="reader"
        paperTitle="DQN"
        topTitle="Back to the top of the paper"
        scrolledAway={scrolledAway}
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

it('shows Back to top over a library source too, scrolled down (2027-01-01)', () => {
  const source = { ...THREAD, id: 'source:book1', identity: 'source:book1' }
  expect(buttons(true, source)).toEqual(['Back to this source’s cards'])
  cleanup()
  expect(buttons(false, source)).toEqual(['Back to top'])
})

it('shows Back to Skylab where a Skylab link landed the Reader, until scrolled away', () => {
  act(() => setSkylabTrip({ path: 'RL/dqn.ipynb', exploration: 'x', threadId: 't1' }))
  // Landed mid-paper: still the way back.
  expect(buttons(false)).toEqual(['Back to Skylab'])
  cleanup()
  // Scrolled away by the reader: Back to top; at the top again, the way back.
  act(() => tripScrolledAway('t1'))
  expect(buttons(false)).toEqual(['Back to top'])
  cleanup()
  expect(buttons(true)).toEqual(['Back to Skylab'])
  // Another Reader's scrolling leaves this trip alone.
  act(() => setSkylabTrip({ path: 'RL/dqn.ipynb', exploration: 'x', threadId: 't1' }))
  act(() => tripScrolledAway('t2'))
  cleanup()
  expect(buttons(false)).toEqual(['Back to Skylab'])
})

it("shows a tool's way back where its link landed the Reader, until scrolled away", () => {
  const opened = { ...THREAD, tool: 'reader', returnTo: { tool: 'knowledge', from: 'reader' } }
  const thread = opened as ThreadRecord
  // A lesson's section opened mid-paper: Back to Knowledge Graph, not Back to top.
  expect(buttons(false, thread, false)).toEqual(['Back to Knowledge Graph'])
  cleanup()
  // Scrolled away by hand: Back to top; at the top again, the way back.
  expect(buttons(false, thread, true)).toEqual(['Back to top'])
  cleanup()
  expect(buttons(true, thread, true)).toEqual(['Back to Knowledge Graph'])
})
