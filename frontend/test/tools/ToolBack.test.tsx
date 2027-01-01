// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The way back up from a tool that doesn't scroll (`ToolBack`, 2026-12-22): on a
 *   library source's Knowledge Graph its ↑ is named for the source and moves the source's
 *   thread through `toolNav`, and a way back to the Reader takes the ↑'s place.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import explorations, { type ThreadRecord } from '../../src/store/explorations'
import ToolBack from '../../src/tools/ToolBack'
import { ToolNavContext } from '../../src/tools/toolNav'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const SOURCE: ThreadRecord = {
  id: 'source:book1',
  title: 'Sutton & Barto',
  identity: 'source:book1',
  tool: 'knowledge',
  data: { chat: [], layout: 'timeline' },
}

/**
 * The nav over a thread, its moves going to `move`.
 *
 * @param thread The thread.
 * @param move What the source's surface does with a move.
 */
function show(thread: ThreadRecord, move: (tool: string) => void) {
  render(
    <Provider store={configureStore({ reducer: { explorations } })}>
      <ToolNavContext.Provider value={move}>
        <ToolBack thread={thread} />
      </ToolNavContext.Provider>
    </Provider>,
  )
}

it('takes a source’s Knowledge Graph up to the source’s cards', () => {
  const move = vi.fn()
  show(SOURCE, move)
  fireEvent.click(screen.getByRole('button', { name: 'Back to this source’s cards' }))
  expect(move).toHaveBeenCalledWith('cards')
})

it('offers the way back to the Reader in the ↑’s place', () => {
  const move = vi.fn()
  show({ ...SOURCE, returnTo: { tool: 'reader', from: 'knowledge' } }, move)
  expect(screen.queryByRole('button', { name: 'Back to this source’s cards' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Back to reading/ }))
  expect(move).toHaveBeenCalledWith('reader')
})

it('turns into the ↑ while Shift is held, straight up to the cards', () => {
  const move = vi.fn()
  show({ ...SOURCE, returnTo: { tool: 'reader', from: 'knowledge' } }, move)
  expect(screen.getByText('Hold ⇧ for the cards')).toBeTruthy()
  expect(screen.getByRole('button').title).not.toContain('Shift')
  fireEvent.keyDown(document.body, { key: 'Shift' })
  const up = screen.getByRole('button', { name: 'Back to this source’s cards' })
  fireEvent.click(up, { shiftKey: true })
  expect(move).toHaveBeenCalledWith('cards')
  fireEvent.keyUp(document.body, { key: 'Shift' })
  // Used once, the hint is gone for good and the tooltip has it.
  expect(screen.queryByText('Hold ⇧ for the cards')).toBeNull()
  expect(screen.getByRole('button', { name: 'Back to reading' }).title).toContain('Shift-click')
  cleanup()
  show({ ...SOURCE, returnTo: { tool: 'reader', from: 'knowledge' } }, move)
  expect(screen.queryByText('Hold ⇧ for the cards')).toBeNull()
})

it('lets go of Shift with the window, and ignores it while typing', () => {
  show({ ...SOURCE, returnTo: { tool: 'reader', from: 'knowledge' } }, vi.fn())
  fireEvent.keyDown(document.body, { key: 'Shift' })
  fireEvent.blur(window)
  expect(screen.getByRole('button', { name: 'Back to reading' })).toBeTruthy()
  const field = document.body.appendChild(document.createElement('textarea'))
  fireEvent.keyDown(field, { key: 'Shift' })
  expect(screen.getByRole('button', { name: 'Back to reading' })).toBeTruthy()
  field.remove()
})
