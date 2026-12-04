// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: What Skylab adds around Nova's chat — the other explorations whose chats asked about
 *   the file (never this one), each opening there with Skylab kept at the file; and Accept all /
 *   Reject all under the chat once more than one change waits.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import explorations from '../../src/store/explorations'
import { EarlierChats, EarlierChatsBanner, PendingBar } from '../../src/skylab/NovaAsides'
import { SKYLAB_FOLLOW_EVENT } from '../../src/skylab/openRequest'
import { showFile } from '../../src/skylab/onScreen'
import { clearProposals, pendingIn, propose } from '../../src/skylab/proposals'
import { fakeCells } from './notebook/fakeCells'

let hide: () => void = () => {}

afterEach(() => {
  cleanup()
  hide()
  clearProposals()
  vi.restoreAllMocks()
})

/**
 * Render inside a store whose open exploration is the one there.
 *
 * @param ui What to render.
 * @returns The store's open exploration id.
 */
function renderHere(ui: ReactElement) {
  const store = configureStore({ reducer: { explorations } })
  render(<Provider store={store}>{ui}</Provider>)
  return store.getState().explorations.activeId
}

it('points to the file’s chats in other explorations, and follows one there', async () => {
  const fetch = vi.spyOn(api, 'fetchSkylabChats')
  const follow = vi.fn()
  window.addEventListener(SKYLAB_FOLLOW_EVENT, (event) => follow((event as CustomEvent).detail))
  fetch.mockResolvedValue({ explorations: [], home: null })
  const here = renderHere(<EarlierChats path="RL/n.ipynb" name="n" />)
  fetch.mockResolvedValue({
    explorations: [
      { id: here, name: 'This one', questions: 4 },
      { id: 'other', name: 'Deep RL', questions: 2, chat: 'c7' },
    ],
    home: null,
  })
  cleanup()
  renderHere(<EarlierChats path="RL/n.ipynb" name="n" />)
  const link = await screen.findByRole('button', { name: 'Deep RL' })
  expect(screen.getByRole('note').textContent).toBe('Earlier chats about n are in Deep RL✕')
  expect(screen.queryByRole('button', { name: 'This one' })).toBeNull()
  fireEvent.click(link)
  expect(follow).toHaveBeenCalledWith({
    exploration: 'other',
    path: 'RL/n.ipynb',
    chat: 'c7',
    name: 'Deep RL',
  })
  expect(fetch).toHaveBeenCalledWith('RL/n.ipynb')
})

it('offers Accept all under the chat once more than one change waits', () => {
  const { cells, sources } = fakeCells('a = 1')
  hide = showFile({ path: 'n.ipynb', content: () => '{}', cells })
  const { container } = render(<PendingBar path="n.ipynb" />)
  act(() => {
    propose('n.ipynb', 'one', { kind: 'new-cell', afterId: null, cellType: 'code' })
  })
  expect(container.innerHTML).toBe('')
  act(() => {
    propose('n.ipynb', 'two', { kind: 'new-cell', afterId: null, cellType: 'code' })
  })
  fireEvent.click(screen.getByRole('button', { name: 'Accept all' }))
  expect(sources()).toEqual(['a = 1', 'one', 'two'])
  expect(pendingIn('n.ipynb')).toEqual([])
})

it('says over the file which exploration it was created in, and goes there', async () => {
  const follow = vi.fn()
  window.addEventListener(SKYLAB_FOLLOW_EVENT, (event) => follow((event as CustomEvent).detail))
  vi.spyOn(api, 'fetchSkylabChats').mockResolvedValue({
    explorations: [],
    home: { id: 'other', name: 'Deep RL', chat: 'c7' },
  })
  renderHere(<EarlierChatsBanner path="RL/dqn.ipynb" />)
  expect((await screen.findByRole('note')).textContent).toBe(
    'This notebook was created in Deep RL✕',
  )
  fireEvent.click(screen.getByRole('button', { name: 'Deep RL' }))
  expect(follow).toHaveBeenLastCalledWith({
    exploration: 'other',
    path: 'RL/dqn.ipynb',
    chat: 'c7',
    name: 'Deep RL',
  })
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByRole('note')).toBeNull()
  // Dismissed for the session: shown again, it stays away.
  cleanup()
  renderHere(<EarlierChatsBanner path="RL/dqn.ipynb" />)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(screen.queryByRole('note')).toBeNull()
})

it('says nothing over a file made in the open exploration, or in none', async () => {
  const fetch = vi.spyOn(api, 'fetchSkylabChats')
  fetch.mockResolvedValue({ explorations: [], home: null })
  renderHere(<EarlierChatsBanner path="loose.md" />)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(screen.queryByRole('note')).toBeNull()
  cleanup()
  const store = configureStore({ reducer: { explorations } })
  const here = store.getState().explorations.activeId
  fetch.mockResolvedValue({ explorations: [], home: { id: here, name: 'Here', chat: null } })
  render(
    <Provider store={store}>
      <EarlierChatsBanner path="RL/n.md" />
    </Provider>,
  )
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(screen.queryByRole('note')).toBeNull()
})

it('dismisses the line in Nova’s panel with its ✕, for the session', async () => {
  vi.spyOn(api, 'fetchSkylabChats').mockResolvedValue({
    explorations: [{ id: 'other', name: 'Deep RL', questions: 2, chat: null }],
    home: null,
  })
  renderHere(<EarlierChats path="RL/sac.md" name="sac" />)
  await screen.findByRole('note')
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByRole('note')).toBeNull()
  cleanup()
  renderHere(<EarlierChats path="RL/sac.md" name="sac" />)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(screen.queryByRole('note')).toBeNull()
})
