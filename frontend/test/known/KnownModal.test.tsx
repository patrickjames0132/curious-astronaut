// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Memory modal (named "What You Know" until 2026-12-31) — listing items
 *   with their source, removing one, and adding one straight from the page.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { KnownItem } from '../../src/api'
import KnownModal from '../../src/known/KnownModal'

const ITEMS: KnownItem[] = [
  {
    id: 'a',
    title: 'Self-attention',
    kind: 'course',
    course_title: 'Attention Is All You Need',
    added_at: 1,
  },
  { id: 'b', title: 'Linear algebra', kind: 'manual', course_title: null, added_at: 2 },
]

beforeEach(() => {
  vi.spyOn(api, 'fetchKnownItems').mockResolvedValue({ items: ITEMS, courses: 1 })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('lists every item with its source, and a course count in the subtitle', async () => {
  render(<KnownModal open onClose={vi.fn()} />)
  await screen.findByText('Self-attention')
  expect(screen.getByText('Linear algebra')).toBeTruthy()
  expect(screen.getByText(/from “Attention Is All You Need”/)).toBeTruthy()
  expect(screen.getByText(/2 items, from 1 course/)).toBeTruthy()
})

it('removes an item', async () => {
  const remove = vi.spyOn(api, 'removeKnownItem').mockResolvedValue(undefined)
  render(<KnownModal open onClose={vi.fn()} />)
  await screen.findByText('Linear algebra')
  fireEvent.click(screen.getByLabelText('Remove Linear algebra'))
  expect(remove).toHaveBeenCalledWith('b')
  await waitFor(() => expect(screen.queryByText('Linear algebra')).toBeNull())
})

it('has no Nova by the ✕ while the list loads, nor once it is empty', async () => {
  let answer: (list: api.KnownList) => void = () => {}
  vi.spyOn(api, 'fetchKnownItems').mockReturnValue(
    new Promise((resolve) => {
      answer = resolve
    }),
  )
  render(<KnownModal open onClose={vi.fn()} />)
  expect(document.querySelector('.dialog-art')).toBeNull()
  answer({ items: [], courses: 0 })
  await screen.findByText(/Check off a concept/)
  expect(document.querySelector('.dialog-art')).toBeNull()
})

it('teleports Nova to the ✕ once the list has something in it', async () => {
  render(<KnownModal open onClose={vi.fn()} />)
  await screen.findByText('Self-attention')
  expect(document.querySelector('.dialog-art')).toBeTruthy()
})

it('keeps the list and Nova up while a reopen quietly refetches (no flash)', async () => {
  let answer: (list: api.KnownList) => void = () => {}
  const fetchSpy = vi.spyOn(api, 'fetchKnownItems').mockResolvedValue({ items: ITEMS, courses: 1 })
  const { rerender } = render(<KnownModal open onClose={vi.fn()} />)
  await screen.findByText('Self-attention')
  expect(document.querySelector('.dialog-art')).toBeTruthy()

  rerender(<KnownModal open={false} onClose={vi.fn()} />)
  fetchSpy.mockReturnValue(
    new Promise((resolve) => {
      answer = resolve
    }),
  )
  rerender(<KnownModal open onClose={vi.fn()} />)

  // Still the old list, Nova included — not blanked while the fetch is in flight.
  expect(screen.getByText('Self-attention')).toBeTruthy()
  expect(document.querySelector('.dialog-art')).toBeTruthy()

  answer({ items: ITEMS, courses: 1 })
  await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2))
})

it('adds a manual item from the page', async () => {
  const add = vi.spyOn(api, 'addKnownItem').mockResolvedValue({
    id: 'c',
    title: 'Backpropagation',
    kind: 'manual',
    course_title: null,
    added_at: 3,
  })
  render(<KnownModal open onClose={vi.fn()} />)
  await screen.findByText('Self-attention')
  fireEvent.change(screen.getByPlaceholderText(/Add what you know/), {
    target: { value: 'Backpropagation' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(add).toHaveBeenCalledWith('Backpropagation')
  await screen.findByText('Backpropagation')
})
