// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Welcome back (src/watch/WelcomeModal): Nova's recap and the step to start
 * with on top, each exploration used last with what's new and where the
 * reader stopped, other explorations' new papers; each button taking them
 * there and closing the modal; the ✕ and Escape close it; nothing while
 * closed.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Welcome } from '../../src/api'
import WelcomeModal from '../../src/watch/WelcomeModal'

afterEach(cleanup)

const WELCOME: Welcome = {
  away_days: 5,
  recap: 'You left a question on reward shaping unanswered; ask it again.',
  next: {
    text: 'your question “Why?”, in “Deep RL”.',
    action: { kind: 'thread', exploration_id: 'exp', thread_id: 'c1' },
    by: 'nova',
  },
  explorations: [
    {
      exploration_id: 'exp',
      name: 'Deep RL',
      last_used: Date.now() / 1000 - 6 * 86400,
      summary: 'You were working through Atari.',
      facts: ['2 papers open: “Playing Atari”, “Rainbow”.'],
      new: { count: 2, titles: ['New A', 'New B'] },
      stopped: [
        {
          kind: 'reading',
          text: 'You were exploring “Playing Atari”, in the Reader.',
          action: { kind: 'thread', exploration_id: 'exp', thread_id: 'p1', tool: 'reader' },
        },
      ],
    },
  ],
  elsewhere: [{ exploration_id: 'old', name: 'Old one', count: 1 }],
}

it('shows the recap, each exploration and what is new elsewhere', () => {
  render(<WelcomeModal welcome={WELCOME} onGo={() => {}} onClose={() => {}} />)
  const dialog = screen.getByRole('dialog', { name: 'Welcome back' })
  expect(within(dialog).getByText('5 days away')).toBeTruthy()
  expect(within(dialog).getByText('Nova')).toBeTruthy()
  expect(within(dialog).getByText(/reward shaping unanswered/)).toBeTruthy()
  expect(within(dialog).getByText(/your question “Why\?”, in “Deep RL”/)).toBeTruthy()
  expect(within(dialog).getByRole('button', { name: 'Deep RL' })).toBeTruthy()
  expect(within(dialog).getByText(/Sentinel found 2 new papers/)).toBeTruthy()
  expect(within(dialog).getByText('New B')).toBeTruthy()
  expect(within(dialog).getByText(/You were exploring “Playing Atari”/)).toBeTruthy()
  expect(within(dialog).getByText('1 new paper for “Old one”.')).toBeTruthy()
  expect(within(dialog).getByText('You were working through Atari.')).toBeTruthy()
  expect(within(dialog).getByText(/used 6 days ago/)).toBeTruthy()
  // Nova's summary stands in for the plain facts.
  expect(within(dialog).queryByText(/2 papers open/)).toBeNull()
})

it('lists what the reader did when Nova wrote no summary', () => {
  const plain = { ...WELCOME.explorations[0], summary: null }
  render(
    <WelcomeModal
      welcome={{ ...WELCOME, explorations: [plain] }}
      onGo={() => {}}
      onClose={() => {}}
    />,
  )
  expect(screen.getByText('2 papers open: “Playing Atari”, “Rainbow”.')).toBeTruthy()
})

it('takes the reader where each button points, closing as it goes', () => {
  const onGo = vi.fn()
  const onClose = vi.fn()
  render(<WelcomeModal welcome={WELCOME} onGo={onGo} onClose={onClose} />)
  fireEvent.click(screen.getByRole('button', { name: 'Take me there' }))
  expect(onGo).toHaveBeenLastCalledWith(WELCOME.next!.action)
  fireEvent.click(screen.getByRole('button', { name: 'Deep RL' }))
  expect(onGo).toHaveBeenLastCalledWith({ kind: 'exploration', exploration_id: 'exp' })
  fireEvent.click(screen.getAllByRole('button', { name: 'Open the inbox' })[0])
  expect(onGo).toHaveBeenLastCalledWith({ kind: 'inbox' })
  fireEvent.click(screen.getByRole('button', { name: 'Go there' }))
  expect(onGo).toHaveBeenLastCalledWith(WELCOME.explorations[0].stopped[0].action)
  expect(onClose).toHaveBeenCalledTimes(4)
})

it('shows only the step when no recap was written', () => {
  render(<WelcomeModal welcome={{ ...WELCOME, recap: null }} onGo={() => {}} onClose={() => {}} />)
  expect(screen.queryByText('Nova')).toBeNull()
  expect(screen.getByRole('button', { name: 'Take me there' })).toBeTruthy()
})

it('closes on the ✕ and Escape, and shows nothing while closed', async () => {
  const onClose = vi.fn()
  const { rerender } = render(<WelcomeModal welcome={WELCOME} onGo={() => {}} onClose={onClose} />)
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(2)
  rerender(<WelcomeModal welcome={null} onGo={() => {}} onClose={onClose} />)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})
