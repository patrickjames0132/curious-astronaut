// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Lookout's notices of new papers (src/watch/WatchNotice, useWatch's
 * tellNew): new unread picks raise a corner notice and pop the rail's
 * count, with the chime only when the sound is on; the first answer, a
 * restored finding and an unchanged inbox stay quiet; clicking the notice
 * opens the inbox, and none shows over it; notices stack and stay until
 * dismissed, at most MAX_NOTICES. The API is mocked.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import * as api from '../../src/api'
import type { WatchInbox, WatchItem } from '../../src/api'
import { chime } from '../../src/watch/chime'
import { forgetWatch, MAX_NOTICES, refresh } from '../../src/watch/useWatch'
import { noticeLines, noticeText } from '../../src/watch/WatchNotice'
import WatchRailItem from '../../src/watch/WatchRailItem'

// Web Audio isn't in jsdom: only whether the chime is asked for.
vi.mock('../../src/watch/chime', () => ({ chime: vi.fn() }))

/** A finding. */
function item(id: string, fields: Partial<WatchItem> = {}): WatchItem {
  return {
    id,
    exploration_id: 'exp',
    exploration_name: 'Quantum',
    paper: { id: `P${id}`, title: `Paper ${id}` } as WatchItem['paper'],
    ties: [],
    why: null,
    found_at: 1,
    read: false,
    period: '2026-12-26',
    ...fields,
  }
}

/** An inbox holding these findings. */
function inbox(items: WatchItem[], sound = false): WatchInbox {
  return {
    items,
    unread: items.filter((entry) => !entry.read).length,
    checking: {
      running: false,
      done: 0,
      total: 0,
      current: null,
      error: null,
      nothing_to_watch: false,
      stopping: false,
    },
    last_checked: null,
    sentinel_ready: true,
    recent_days: 30,
    every_days: 7,
    sound,
    next_check: null,
    pins: [],
    periods: [],
    briefings: [],
  }
}

beforeEach(() => {
  forgetWatch()
  vi.mocked(chime).mockClear()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  forgetWatch()
})

it('words a notice in two lines, how many and where', () => {
  expect(noticeLines({ id: 1, count: 1, names: ['Quantum'] })).toEqual({
    title: 'Lookout found 1 new paper',
    body: 'for Quantum',
  })
  expect(noticeText({ id: 2, count: 3, names: ['Quantum', 'Deep RL'] })).toBe(
    'Lookout found 3 new papers for Quantum and Deep RL',
  )
  expect(noticeLines({ id: 3, count: 5, names: ['Quantum', 'Deep RL', 'GANs', 'VAEs'] }).body).toBe(
    'for Quantum, Deep RL and 2 more',
  )
})

it('tells new picks in the corner and pops the count, opening the inbox on a click', async () => {
  const fetch = vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox([item('1')]))
  const { container } = render(<WatchRailItem railOpen />)
  await screen.findByRole('button', { name: 'Lookout — 1 unread' })
  // The first answer only seeds what's been seen: no notice, no pop.
  expect(screen.queryByText(/Lookout found/)).toBeNull()
  expect(container.querySelector('.watch-count.popping')).toBeNull()
  fetch.mockResolvedValue(
    inbox([item('1'), item('2'), item('3', { exploration_id: 'rl', exploration_name: 'Deep RL' })]),
  )
  await act(() => refresh())
  expect(
    screen.getByRole('button', { name: 'Lookout found 2 new papers for Quantum and Deep RL' }),
  ).toBeTruthy()
  expect(container.querySelector('.watch-count.popping')?.textContent).toBe('3')
  // The sound is off: no chime.
  expect(chime).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /Lookout found 2 new papers/ }))
  expect(await screen.findByRole('dialog', { name: 'Lookout' })).toBeTruthy()
  expect(screen.queryByText(/Lookout found/)).toBeNull()
})

it('chimes with the sound on, and stays quiet for what it has seen', async () => {
  const fetch = vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox([item('1')], true))
  render(<WatchRailItem railOpen />)
  await screen.findByRole('button', { name: 'Lookout — 1 unread' })
  fetch.mockResolvedValue(inbox([item('1'), item('2')], true))
  await act(() => refresh())
  expect(chime).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: 'Lookout found 1 new paper for Quantum' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByText(/Lookout found/)).toBeNull()
  // Deleted and restored (Undo), read again, or unchanged: nothing new.
  fetch.mockResolvedValue(inbox([item('2')], true))
  await act(() => refresh())
  fetch.mockResolvedValue(inbox([item('1'), item('2', { read: true })], true))
  await act(() => refresh())
  // A read finding new to the page isn't news either.
  fetch.mockResolvedValue(inbox([item('1'), item('4', { read: true })], true))
  await act(() => refresh())
  expect(chime).toHaveBeenCalledTimes(1)
  expect(screen.queryByText(/Lookout found/)).toBeNull()
})

it('never tells over the open inbox', async () => {
  const fetch = vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox([item('1')]))
  render(<WatchRailItem railOpen />)
  fireEvent.click(await screen.findByRole('button', { name: 'Lookout — 1 unread' }))
  await screen.findByRole('dialog', { name: 'Lookout' })
  fetch.mockResolvedValue(inbox([item('1'), item('2')]))
  await act(() => refresh())
  await screen.findByRole('button', { name: 'Lookout — 2 unread' })
  expect(screen.queryByText(/Lookout found/)).toBeNull()
})

it('stacks notices newest first, keeps each until its ✕, and holds at most MAX_NOTICES', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  onTestFinished(() => vi.useRealTimers())
  const fetch = vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox([item('1')]))
  const { container } = render(<WatchRailItem railOpen />)
  await act(() => refresh())
  const shown: WatchItem[] = [item('1')]
  for (const [id, name] of [
    ['2', 'Quantum'],
    ['3', 'Deep RL'],
  ] as const) {
    shown.push(item(id, { exploration_id: name, exploration_name: name }))
    fetch.mockResolvedValue(inbox([...shown]))
    await act(() => refresh())
  }
  const words = () =>
    [...container.ownerDocument.querySelectorAll('.watch-notice-open')].map((node) =>
      node.getAttribute('aria-label'),
    )
  expect(words()).toEqual([
    'Lookout found 1 new paper for Deep RL',
    'Lookout found 1 new paper for Quantum',
  ])
  // No timer puts them away.
  act(() => vi.advanceTimersByTime(60_000))
  expect(words()).toHaveLength(2)
  fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0])
  expect(words()).toEqual(['Lookout found 1 new paper for Quantum'])
  for (const id of ['4', '5', '6', '7', '8']) {
    shown.push(item(id))
    fetch.mockResolvedValue(inbox([...shown]))
    await act(() => refresh())
  }
  expect(words()).toHaveLength(MAX_NOTICES)
})
