// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The dock's breadcrumb, `Exploration ▾ › Chat ▾` (v9.24.0): the exploration
 * half names the exploration on screen (a new, unsaved one by its record's
 * title), lists the rail's explorations, and opens one or starts one the way
 * the rail does; the chat half and its ⋮ stay as they were. Beside the
 * library's viewer (v9.63.0) it heads the list with the book's own space.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { configureStore } from '@reduxjs/toolkit'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SavedSessionMeta } from '../../src/api'
import DockChatPicker from '../../src/assistant/DockChatPicker'
import type { DockExplorations } from '../../src/assistant/DockExplorationPicker'
import explorations, { explorationOpened, newExploration } from '../../src/store/explorations'
import highlight from '../../src/store/highlight'
import library from '../../src/store/library'
import transcript from '../../src/store/transcript'
import workspace from '../../src/store/workspace'

afterEach(cleanup)

/**
 * A saved exploration's row, as the rail lists it.
 *
 * @param id   Its id.
 * @param name Its name.
 * @returns The row.
 */
function row(id: string, name: string): SavedSessionMeta {
  return { id, name, seed_id: null, seed_title: null, n_nodes: 0, created_at: 0, updated_at: 0 }
}

/**
 * Mount the dock's line on a paper of exploration `x`, with the given rail list.
 *
 * @param sessions The rail's explorations.
 * @param pinned   The viewer's source space, when the viewer is open.
 * @returns The handlers, to assert on.
 */
function mount(sessions: SavedSessionMeta[], pinned?: DockExplorations['pinned']) {
  const store = configureStore({
    reducer: { workspace, transcript, explorations, highlight, library },
  })
  const record = newExploration('x')
  record.title = 'Unsaved exploration'
  record.threads[0].title = 'RL basics'
  record.threads.push({
    id: 'paper',
    title: 'Attention',
    identity: 's2:paper',
    data: { chat: [], layout: 'force' },
  })
  record.activeThreadId = 'paper'
  store.dispatch(explorationOpened(record))
  const handlers: DockExplorations = {
    sessions,
    activeId: 'x',
    onOpen: vi.fn(),
    onNew: vi.fn(),
    pinned,
  }
  render(
    <Provider store={store}>
      <DockChatPicker chatId={record.threads[0].id} explorations={handlers} />
    </Provider>,
  )
  return handlers
}

describe('the dock’s exploration picker', () => {
  it('names the exploration, then the chat, as a breadcrumb', () => {
    mount([row('x', 'Deep RL'), row('y', 'Diffusion')])
    const exploration = screen.getByRole('button', { name: /Deep RL/ })
    const chat = screen.getByRole('button', { name: /^RL basics/ })
    // Exploration first, chat to its right; no "In" once the breadcrumb leads.
    expect(
      exploration.compareDocumentPosition(chat) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(chat.textContent).not.toMatch(/^In /)
  })

  it('opens another exploration the way the rail does', () => {
    const handlers = mount([row('x', 'Deep RL'), row('y', 'Diffusion')])
    fireEvent.click(screen.getByRole('button', { name: /Deep RL/ }))
    expect((screen.getByLabelText('Deep RL') as HTMLInputElement).checked).toBe(true)
    fireEvent.click(screen.getByLabelText('Diffusion'))
    expect(handlers.onOpen).toHaveBeenCalledWith('y')
    // The menu puts itself away.
    expect(screen.queryByLabelText('Diffusion')).toBeNull()
  })

  it('starts a new exploration', () => {
    const handlers = mount([row('x', 'Deep RL')])
    fireEvent.click(screen.getByRole('button', { name: /Deep RL/ }))
    fireEvent.click(screen.getByRole('button', { name: /New exploration/ }))
    expect(handlers.onNew).toHaveBeenCalled()
  })

  it('names a new exploration by its record before its first save, and lists it', () => {
    mount([row('y', 'Diffusion')])
    fireEvent.click(screen.getByRole('button', { name: /Unsaved exploration/ }))
    const current = screen.getByLabelText('Unsaved exploration') as HTMLInputElement
    expect(current.checked).toBe(true)
    expect(screen.getByLabelText('Diffusion')).toBeTruthy()
  })

  describe('beside the library’s viewer (v9.63.0)', () => {
    it('lists the book’s own space first, and moves Nova into it', () => {
      const pinned = { label: 'Sutton & Barto', active: false, onOpen: vi.fn() }
      const handlers = mount([row('x', 'Deep RL'), row('y', 'Diffusion')], pinned)
      fireEvent.click(screen.getByRole('button', { name: /Deep RL/ }))
      const book = screen.getByLabelText('📚 Sutton & Barto') as HTMLInputElement
      const explorationRow = screen.getByLabelText('Deep RL') as HTMLInputElement
      expect(
        book.compareDocumentPosition(explorationRow) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      expect(book.checked).toBe(false)
      expect(explorationRow.checked).toBe(true)
      fireEvent.click(book)
      expect(pinned.onOpen).toHaveBeenCalled()
      expect(handlers.onOpen).not.toHaveBeenCalled()
    })

    it('names the book in the breadcrumb while Nova talks in its space, not as an exploration', () => {
      const pinned = { label: 'Sutton & Barto', active: true, onOpen: vi.fn() }
      const handlers = mount([row('y', 'Diffusion')], pinned)
      fireEvent.click(screen.getByRole('button', { name: /📚 Sutton & Barto/ }))
      expect((screen.getByLabelText('📚 Sutton & Barto') as HTMLInputElement).checked).toBe(true)
      // The space isn't listed again among the explorations.
      expect(screen.queryByLabelText('Unsaved exploration')).toBeNull()
      fireEvent.click(screen.getByLabelText('Diffusion'))
      expect(handlers.onOpen).toHaveBeenCalledWith('y')
    })
  })
})
