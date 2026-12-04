// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Back to Skylab — only over the Reader a place link opened; back to the file, in the
 *   same exploration or by following to the one it was clicked in; gone once used.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import explorations from '../../src/store/explorations'
import SkylabReturnPill from '../../src/skylab/SkylabReturnPill'
import { SKYLAB_FOLLOW_EVENT, SKYLAB_OPEN_EVENT } from '../../src/skylab/openRequest'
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
      <SkylabReturnPill threadId={threadId} />
    </Provider>,
  )
  return store.getState().explorations.activeId
}

it('shows over the Reader the link opened, and takes you back to the file', () => {
  const opened = vi.fn()
  window.addEventListener(SKYLAB_OPEN_EVENT, (event) => opened((event as CustomEvent).detail))
  const here = renderPill('t1')
  expect(screen.queryByRole('button')).toBeNull()
  act(() => setSkylabTrip({ path: 'RL/dqn.ipynb', exploration: here, threadId: 't1' }))
  fireEvent.click(screen.getByRole('button', { name: 'Back to Skylab' }))
  expect(opened).toHaveBeenCalledWith('RL/dqn.ipynb')
  expect(screen.queryByRole('button')).toBeNull()
})

it('follows back to the exploration the link was clicked in', () => {
  const followed = vi.fn()
  window.addEventListener(SKYLAB_FOLLOW_EVENT, (event) => followed((event as CustomEvent).detail))
  renderPill('t1')
  act(() => setSkylabTrip({ path: 'RL/dqn.ipynb', exploration: 'elsewhere', threadId: 't1' }))
  fireEvent.click(screen.getByRole('button', { name: 'Back to Skylab' }))
  expect(followed).toHaveBeenCalledWith({ exploration: 'elsewhere', path: 'RL/dqn.ipynb' })
})

it('shows over no other Reader', () => {
  renderPill('t2')
  act(() => setSkylabTrip({ path: 'RL/dqn.ipynb', exploration: 'x', threadId: 't1' }))
  expect(screen.queryByRole('button')).toBeNull()
})
