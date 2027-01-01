// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Back to Skylab — only over the Reader a place link opened; handing the shell the
 *   whole trip back (exploration, what was under Skylab, the file); gone once used.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import explorations from '../../src/store/explorations'
import SkylabReturnPill from '../../src/skylab/SkylabReturnPill'
import { SKYLAB_RETURN_EVENT } from '../../src/skylab/openRequest'
import { setSkylabTrip } from '../../src/skylab/readerTrip'

afterEach(() => {
  cleanup()
  setSkylabTrip(null)
})

/**
 * Render the pill for a thread, in a store.
 *
 * @param threadId The Reader's thread.
 * @returns The open exploration's id.
 */
function renderPill(threadId: string) {
  const store = configureStore({ reducer: { explorations } })
  render(
    <Provider store={store}>
      <SkylabReturnPill
        thread={{
          id: threadId,
          title: 'DQN',
          identity: 'p1',
          tool: 'reader',
          data: { chat: [], layout: 'timeline' },
        }}
      />
    </Provider>,
  )
  return store.getState().explorations.activeId
}

it('shows over the Reader the link opened, and hands the shell the way back', () => {
  const returned = vi.fn()
  window.addEventListener(SKYLAB_RETURN_EVENT, (event) => returned((event as CustomEvent).detail))
  renderPill('t1')
  expect(screen.queryByRole('button')).toBeNull()
  const trip = {
    path: 'RL/dqn.ipynb',
    exploration: 'x',
    threadId: 't1',
    returnThreadId: 't1',
    returnTool: 'cards' as const,
  }
  act(() => setSkylabTrip(trip))
  fireEvent.click(screen.getByRole('button', { name: 'Back to Skylab' }))
  expect(returned).toHaveBeenCalledWith(trip)
  expect(screen.queryByRole('button')).toBeNull()
})

it('shows over no other Reader', () => {
  renderPill('t2')
  act(() => setSkylabTrip({ path: 'RL/dqn.ipynb', exploration: 'x', threadId: 't1' }))
  expect(screen.queryByRole('button')).toBeNull()
})
