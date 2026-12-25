// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Pins (src/watch/WatchWatching, src/watch/useWatch): the Watching tab says
 * what's watched, dims the rest, pins or unpins on a click (reloading
 * after), greys what an exploration pin covers, and clears every pin.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { Watching } from '../../src/api'
import { forgetWatch, isPinned, setPin } from '../../src/watch/useWatch'
import WatchWatching from '../../src/watch/WatchWatching'

const PINNED: Watching = {
  mode: 'pins',
  recent_days: 30,
  explorations: [
    {
      id: 'rl',
      name: 'Deep RL',
      pinned: false,
      watched: true,
      papers: [
        {
          kind: 'paper',
          ref: 't-A',
          title: 'Atari',
          pinned: true,
          inherited: false,
          watched: true,
          matched: true,
        },
        { ref: 't-B', title: 'Rainbow', pinned: false, inherited: false, watched: false },
      ],
    },
  ],
}

beforeEach(() => forgetWatch())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  forgetWatch()
})

it('says only the pins are watched and dims the rest', async () => {
  vi.spyOn(api, 'fetchWatching').mockResolvedValue(PINNED)
  render(<WatchWatching />)
  expect(await screen.findByText(/Watching only what you’ve pinned/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Unpin Atari' }).getAttribute('aria-pressed')).toBe(
    'true',
  )
  expect(screen.getByText('Rainbow').closest('.watching-row')!.className).toContain('unwatched')
})

it('says every recent exploration is watched without pins', async () => {
  vi.spyOn(api, 'fetchWatching').mockResolvedValue({ ...PINNED, mode: 'recent' })
  render(<WatchWatching />)
  expect(await screen.findByText(/used in the last 30 days/)).toBeTruthy()
})

it('pins on a click and reloads the tab', async () => {
  const fetched = vi.spyOn(api, 'fetchWatching').mockResolvedValue(PINNED)
  const pinned = vi
    .spyOn(api, 'setWatchPin')
    .mockResolvedValue([{ exploration_id: 'rl', kind: 'paper', ref: 't-B' }])
  render(<WatchWatching />)
  fireEvent.click(await screen.findByRole('button', { name: 'Pin Rainbow' }))
  expect(pinned).toHaveBeenCalledWith({ exploration_id: 'rl', kind: 'paper', ref: 't-B' }, true)
  await waitFor(() => expect(fetched).toHaveBeenCalledTimes(2))
})

it('greys the pins an exploration pin covers, and unpins one on a click', async () => {
  const whole = PINNED.explorations[0]
  vi.spyOn(api, 'fetchWatching').mockResolvedValue({
    ...PINNED,
    explorations: [
      {
        ...whole,
        pinned: true,
        papers: whole.papers.map((paper) => ({ ...paper, pinned: false, inherited: true })),
      },
    ],
  })
  const unpinned = vi.spyOn(api, 'setWatchPin').mockResolvedValue([])
  render(<WatchWatching />)
  const covered = await screen.findByRole('button', { name: 'Unpin Rainbow' })
  expect(covered.className).toContain('inherited')
  fireEvent.click(covered)
  expect(unpinned).toHaveBeenCalledWith({ exploration_id: 'rl', kind: 'paper', ref: 't-B' }, false)
})

it('clears every pin with Clear all', async () => {
  vi.spyOn(api, 'fetchWatching').mockResolvedValue(PINNED)
  const cleared = vi.spyOn(api, 'clearWatchPins').mockResolvedValue()
  vi.spyOn(api, 'fetchWatch').mockRejectedValue(new Error('offline'))
  render(<WatchWatching />)
  fireEvent.click(await screen.findByRole('button', { name: 'Clear all' }))
  await waitFor(() => expect(cleared).toHaveBeenCalledTimes(1))
})

it('tells whether something is pinned', async () => {
  vi.spyOn(api, 'setWatchPin').mockResolvedValue([])
  const pin = { exploration_id: 'rl', kind: 'exploration' as const, ref: '' }
  expect(isPinned([pin], pin)).toBe(true)
  expect(isPinned([pin], { ...pin, kind: 'paper', ref: 't-A' })).toBe(false)
  await setPin(pin, false)
})
