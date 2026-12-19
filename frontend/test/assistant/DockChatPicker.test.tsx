// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The docked panel's chat picker (v9.0.0): it names the dock's chat, switches
 * to another without leaving the view, starts a new one (reusing an empty
 * one), and never docks a paper.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { configureStore } from '@reduxjs/toolkit'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import DockChatPicker from '../../src/assistant/DockChatPicker'
import explorations, {
  dockChatSet,
  explorationOpened,
  newExploration,
} from '../../src/store/explorations'
import { useAppSelector } from '../../src/store'
import highlight from '../../src/store/highlight'
import library from '../../src/store/library'
import transcript, { selectChatKey, turnStarted } from '../../src/store/transcript'
import workspace from '../../src/store/workspace'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** A store with two chats beside a paper, the paper on screen and the first chat docked.
 * @returns The store.
 */
function setUp() {
  const store = configureStore({
    reducer: { workspace, transcript, explorations, highlight, library },
  })
  const record = newExploration('x')
  record.threads[0].title = 'RL basics'
  record.threads.push(
    { id: 'second', title: 'Transformers', identity: null, data: { chat: [], layout: 'timeline' } },
    { id: 'paper', title: 'Attention', identity: 's2:paper', data: { chat: [], layout: 'force' } },
  )
  record.activeThreadId = 'paper'
  store.dispatch(explorationOpened(record))
  return store
}

/** The picker as a docked panel renders it: for whatever chat is docked.
 * @returns The picker.
 */
function Docked() {
  return <DockChatPicker chatId={useAppSelector(selectChatKey)} />
}

/** Render the picker for the dock's chat.
 * @param store The store.
 */
function mount(store: ReturnType<typeof setUp>) {
  render(
    <Provider store={store}>
      <Docked />
    </Provider>,
  )
}

describe('the dock’s chat picker', () => {
  it('switches the dock to another chat, and the paper stays on screen', () => {
    const store = setUp()
    mount(store)
    fireEvent.click(screen.getByRole('button', { name: /^In RL basics/ }))
    // A paper is never offered.
    expect(screen.queryByLabelText('Attention')).toBeNull()
    fireEvent.click(screen.getByLabelText('Transformers'))
    expect(selectChatKey(store.getState())).toBe('second')
    expect(store.getState().explorations.byId.x.activeThreadId).toBe('paper')
  })

  it('starts a new chat in the dock, reusing an empty one', () => {
    const store = setUp()
    mount(store)
    fireEvent.click(screen.getByRole('button', { name: /^In RL basics/ }))
    fireEvent.click(screen.getByRole('button', { name: '＋ New chat' }))
    const docked = selectChatKey(store.getState())
    const chat = store.getState().explorations.byId.x.threads.find((item) => item.id === docked)
    expect(chat?.title).toBe('New chat')
    expect(store.getState().explorations.byId.x.activeThreadId).toBe('paper')
    // Asked again, the empty one is reused rather than joined by another.
    fireEvent.click(screen.getByRole('button', { name: /^In New chat/ }))
    fireEvent.click(screen.getByRole('button', { name: '＋ New chat' }))
    expect(selectChatKey(store.getState())).toBe(docked)
  })

  it('deletes the docked chat from its ⋮, even the last beside a paper, then offers a new one', async () => {
    const store = setUp()
    mount(store)
    fireEvent.click(screen.getByRole('button', { name: 'Options for RL basics' }))
    // Opened, not done.
    expect(store.getState().explorations.byId.x.threads).toHaveLength(3)
    fireEvent.click(screen.getByRole('menuitem', { name: '🗑 Delete' }))
    const left = store.getState().explorations.byId.x.threads
    expect(left.map((thread) => thread.title)).toEqual(['Transformers', 'Attention'])
    // The dock falls back to the chat left. Empty and the last, it can go
    // too beside a paper (2026-12-18), leaving no chat: the line reads
    // `No chat`, and its menu is an empty list with ＋ New chat.
    expect(selectChatKey(store.getState())).toBe('second')
    fireEvent.click(screen.getByRole('button', { name: 'Options for Transformers' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: '🗑 Delete' }))
    })
    const chats = () =>
      store.getState().explorations.byId.x.threads.filter((thread) => !thread.identity)
    expect(chats()).toEqual([])
    expect(selectChatKey(store.getState())).toBe('')
    expect(screen.queryByRole('button', { name: /^Options for/ })).toBeNull()
    fireEvent.click(screen.getByText('No chat'))
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '＋ New chat' }))
    })
    expect(chats().map((thread) => thread.title)).toEqual(['New chat'])
    expect(selectChatKey(store.getState())).toBe(chats()[0].id)
  })

  it('puts its ⋮ menu away on Esc, and only the menu', () => {
    const store = setUp()
    mount(store)
    const behind = vi.fn()
    window.addEventListener('keydown', behind)
    fireEvent.click(screen.getByRole('button', { name: 'Options for RL basics' }))
    fireEvent.keyDown(document.body, { key: 'Escape' })
    window.removeEventListener('keydown', behind)
    expect(behind).not.toHaveBeenCalled()
    expect(
      screen.getByRole('button', { name: 'Options for RL basics' }).getAttribute('aria-expanded'),
    ).toBe('false')
  })

  it('never docks a paper', () => {
    const store = setUp()
    const before = selectChatKey(store.getState())
    store.dispatch(dockChatSet('paper'))
    expect(selectChatKey(store.getState())).toBe(before)
  })
})

it('closes the chat menu with its ✕', () => {
  const store = setUp()
  mount(store)
  fireEvent.click(screen.getByRole('button', { name: /^In RL basics/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Close the chat picker' }))
  expect(screen.getByRole('button', { name: /^In RL basics/ }).getAttribute('aria-expanded')).toBe(
    'false',
  )
})

/** Pick an item from the docked chat's ⋮ menu.
 * @param chat The docked chat's name.
 * @param item The item's name.
 */
function choose(chat: string, item: RegExp) {
  fireEvent.click(screen.getByRole('button', { name: `Options for ${chat}` }))
  fireEvent.click(screen.getByRole('menuitem', { name: item }))
}

describe('renaming the dock’s chat from its ⋮ (v9.31.0)', () => {
  it('renames it in place, and Esc puts the name back', () => {
    const store = setUp()
    mount(store)
    choose('RL basics', /Rename/)
    const box = screen.getByRole('textbox', { name: 'Chat name' })
    fireEvent.change(box, { target: { value: 'Policy gradients' } })
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(store.getState().explorations.byId.x.threads[0].title).toBe('RL basics')

    choose('RL basics', /Rename/)
    const again = screen.getByRole('textbox', { name: 'Chat name' })
    fireEvent.change(again, { target: { value: 'Policy gradients' } })
    fireEvent.blur(again)
    expect(store.getState().explorations.byId.x.threads[0].title).toBe('Policy gradients')
    expect(screen.getByText('Policy gradients')).toBeTruthy()
  })

  it('names it again from its questions, offered once it has some', async () => {
    const title = vi.spyOn(api, 'titleForConversation').mockResolvedValue('Value functions')
    const store = setUp()
    mount(store)
    fireEvent.click(screen.getByRole('button', { name: 'Options for RL basics' }))
    expect(screen.queryByRole('menuitem', { name: /Re-summarize/ })).toBeNull()
    const chat = store.getState().explorations.byId.x.threads[0].id
    act(() => {
      store.dispatch(turnStarted('What is a value function?', chat))
    })
    fireEvent.click(screen.getByRole('menuitem', { name: /Re-summarize/ }))
    await screen.findByText('Value functions')
    expect(title).toHaveBeenCalledWith(['What is a value function?'])
  })
})
