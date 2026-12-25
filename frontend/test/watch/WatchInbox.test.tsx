// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Nova keeps watch's inbox (src/watch): findings grouped by exploration
 * with their why or summary, Check now and its progress, read, dismiss,
 * opening a finding in its exploration, the keyless note, the rail
 * item's count, and the modal it opens. The API is mocked; no server.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { WatchInbox as Inbox, WatchItem } from '../../src/api'
import { agoText, untilText } from '../../src/watch/ago'
import { WATCH_OPEN_EVENT, type FindingAsked } from '../../src/watch/openFinding'
import {
  DUE_POLL_MS,
  forgetWatch,
  IDLE_POLL_MS,
  nextPollMs,
  refresh,
} from '../../src/watch/useWatch'
import WatchInbox from '../../src/watch/WatchInbox'
import WatchRailItem from '../../src/watch/WatchRailItem'

/** A finding. */
function item(id: string, fields: Partial<WatchItem> = {}): WatchItem {
  return {
    id,
    exploration_id: 'exp',
    exploration_name: 'Quantum',
    paper: {
      id: `P${id}`,
      detail_id: `P${id}`,
      arxiv_id: null,
      title: `Paper ${id}`,
      pub_date: '2026-12-20',
      venue: 'arXiv',
      citation_count: 0,
      url: null,
      relation: 'citer',
      provider: 's2',
      tldr: `TL;DR ${id}`,
    },
    ties: ['Comp-BP'],
    why: `Why ${id}.`,
    found_at: 1797990000,
    read: false,
    ...fields,
  }
}

/** An inbox. */
function inbox(fields: Partial<Inbox> = {}): Inbox {
  const items = fields.items ?? [
    item('1'),
    item('2', { why: null, read: true }),
    item('3', { exploration_id: 'rl', exploration_name: 'Deep RL', ties: ['DQN', 'PPO'] }),
  ]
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
    last_checked: Date.now() / 1000 - 3 * 3600,
    sentinel_ready: true,
    recent_days: 30,
    every_days: 7,
    next_check: null,
    pins: [],
    ...fields,
  }
}

beforeEach(() => forgetWatch())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  forgetWatch()
})

it('says when, in words', () => {
  const now = 1_800_000_000_000
  expect(agoText(now / 1000 - 20, now)).toBe('just now')
  expect(agoText(now / 1000 - 60, now)).toBe('1 minute ago')
  expect(agoText(now / 1000 - 3 * 3600, now)).toBe('3 hours ago')
  expect(agoText(now / 1000 - 2 * 86400, now)).toBe('2 days ago')
  expect(untilText(now / 1000 - 600, now)).toBe('soon')
  expect(untilText(now / 1000 + 40 * 60, now)).toBe('in 40 minutes')
  expect(untilText(now / 1000 + 6 * 86400, now)).toBe('in 6 days')
})

it('says when the schedule checks next, and nothing with it off', async () => {
  const fetch = vi
    .spyOn(api, 'fetchWatch')
    .mockResolvedValue(inbox({ next_check: Date.now() / 1000 + 4 * 86400 }))
  render(<WatchInbox onClose={() => {}} />)
  expect(await screen.findByText(/next check in 4 days/)).toBeTruthy()
  cleanup()
  forgetWatch()
  fetch.mockResolvedValue(inbox({ every_days: 0, next_check: null }))
  render(<WatchInbox onClose={() => {}} />)
  expect(await screen.findByText(/Last checked 3 hours ago/)).toBeTruthy()
  expect(screen.queryByText(/next check/)).toBeNull()
})

it('groups findings by exploration, each with its why or summary and its ties', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox())
  render(<WatchInbox onClose={() => {}} />)
  const quantum = await screen.findByRole('region', { name: 'Quantum' })
  expect(within(quantum).getByText('Why 1.')).toBeTruthy()
  // Unpicked (no why): its summary instead.
  expect(within(quantum).getByText('TL;DR 2')).toBeTruthy()
  const rl = screen.getByRole('region', { name: 'Deep RL' })
  expect(within(rl).getByText('Cites DQN; PPO')).toBeTruthy()
  expect(screen.getByText('Last checked 3 hours ago')).toBeTruthy()
  expect(screen.getAllByRole('img', { name: 'New' })).toHaveLength(2)
})

it('checks now and shows the progress', async () => {
  vi.spyOn(api, 'fetchWatch')
    .mockResolvedValueOnce(inbox({ items: [], last_checked: null }))
    .mockResolvedValue(
      inbox({
        items: [],
        checking: {
          running: true,
          done: 0,
          total: 2,
          current: 'Quantum',
          error: null,
          nothing_to_watch: false,
          stopping: false,
        },
      }),
    )
  const start = vi.spyOn(api, 'startWatchCheck').mockResolvedValue(null)
  render(<WatchInbox onClose={() => {}} />)
  expect(await screen.findByText(/Nothing yet. Check now has Sentinel look/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Check now' }))
  // The pill says Checking in its working ring, Stop under the pointer
  // (both labels always there; CSS swaps which shows); the progress is in
  // its name.
  const pill = await screen.findByRole('button', { name: 'Stop: Checking Quantum, 1 of 2' })
  expect(pill.className).toContain('working-ring')
  expect(pill.textContent).toBe('Checking...Stop')
  expect(start).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('button', { name: 'Check now' })).toBeNull()
})

it('stops a check from its pill, saying Stopping until it ends', async () => {
  const running = inbox({ items: [] })
  const checking = { ...running.checking, running: true, total: 1, current: 'Quantum' }
  const stopping = { ...running, checking: { ...checking, stopping: true } }
  vi.spyOn(api, 'fetchWatch')
    .mockResolvedValueOnce({ ...running, checking })
    .mockResolvedValue(stopping)
  const stop = vi.spyOn(api, 'stopWatchCheck').mockResolvedValue(stopping)
  render(<WatchInbox onClose={() => {}} />)
  fireEvent.click(await screen.findByRole('button', { name: /^Stop: Checking Quantum/ }))
  expect(await screen.findByRole('status', { name: 'Stopping' })).toBeTruthy()
  expect(stop).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('button', { name: /^Stop/ })).toBeNull()
})

it('marks read, dismisses and opens a finding in its exploration', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox())
  const read = vi.spyOn(api, 'markWatchRead').mockResolvedValue()
  const gone = vi.spyOn(api, 'dismissWatchItem').mockResolvedValue()
  const opened: FindingAsked[] = []
  const listen = (event: Event) => opened.push((event as CustomEvent<FindingAsked>).detail)
  window.addEventListener(WATCH_OPEN_EVENT, listen)
  const close = vi.fn()
  render(<WatchInbox onClose={close} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Paper 3' }))
  expect(opened).toEqual([{ exploration: 'rl', seed: 'P3', provider: 's2' }])
  expect(read).toHaveBeenCalledWith(['3'])
  expect(close).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss Paper 2' }))
  expect(screen.queryByText('Paper 2')).toBeNull()
  expect(gone).toHaveBeenCalledWith('2')
  fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }))
  await waitFor(() => expect(read).toHaveBeenLastCalledWith(undefined))
  window.removeEventListener(WATCH_OPEN_EVENT, listen)
})

it('clears every finding with Clear all', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox())
  const cleared = vi.spyOn(api, 'dismissAllWatchItems').mockResolvedValue()
  render(<WatchInbox onClose={() => {}} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Clear all' }))
  expect(screen.queryByText('Paper 1')).toBeNull()
  await waitFor(() => expect(cleared).toHaveBeenCalledTimes(1))
})

it('says why there is no why without a model', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox({ sentinel_ready: false }))
  render(<WatchInbox onClose={() => {}} />)
  expect(await screen.findByText(/No model is set up for Sentinel/)).toBeTruthy()
})

it('shows the unread count on the rail item', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox())
  render(<WatchRailItem railOpen />)
  expect(await screen.findByRole('button', { name: 'Sentinel — 2 new papers' })).toBeTruthy()
  expect(screen.getByText('2')).toBeTruthy()
})

it('opens the inbox in a modal that the ✕ and Escape close', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox())
  render(<WatchRailItem railOpen />)
  fireEvent.click(await screen.findByRole('button', { name: 'Sentinel — 2 new papers' }))
  const dialog = await screen.findByRole('dialog', { name: 'Sentinel' })
  expect(within(dialog).getByText('Paper 1')).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

  fireEvent.click(screen.getByRole('button', { name: 'Sentinel — 2 new papers' }))
  await screen.findByRole('dialog', { name: 'Sentinel' })
  fireEvent.keyDown(window, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

it('says when a check had nothing to watch', async () => {
  const base = inbox({ items: [] })
  vi.spyOn(api, 'fetchWatch').mockResolvedValue({
    ...base,
    checking: { ...base.checking, nothing_to_watch: true },
  })
  render(<WatchInbox onClose={() => {}} />)
  expect(
    await screen.findByText(/Nothing to watch yet. Sentinel watches the papers you’ve opened/),
  ).toBeTruthy()
  expect(screen.getByText(/last 30 days/)).toBeTruthy()
})

it('asks when the schedule comes due, often while a due check starts', async () => {
  const now = Date.now()
  const fetch = vi.spyOn(api, 'fetchWatch')
  // Off: the idle wait.
  fetch.mockResolvedValue(inbox({ every_days: 0, next_check: null }))
  await refresh()
  expect(nextPollMs(now)).toBe(IDLE_POLL_MS)
  // Due in a minute: asked once it's due.
  fetch.mockResolvedValue(inbox({ next_check: now / 1000 + 60 }))
  await refresh()
  expect(nextPollMs(now)).toBe(60_000 + DUE_POLL_MS)
  // Due now: often, for two minutes, then idle (a check that never starts).
  fetch.mockResolvedValue(inbox({ next_check: now / 1000 - 1 }))
  await refresh()
  expect(nextPollMs(now)).toBe(DUE_POLL_MS)
  expect(nextPollMs(now + 60_000)).toBe(DUE_POLL_MS)
  expect(nextPollMs(now + 3 * 60_000)).toBe(IDLE_POLL_MS)
  forgetWatch()
})

it('transmits on the rail while a check runs, with a Checking pill when open', async () => {
  const base = inbox()
  vi.spyOn(api, 'fetchWatch').mockResolvedValue({
    ...base,
    checking: { ...base.checking, running: true, total: 1, current: 'Quantum' },
  })
  const { container } = render(<WatchRailItem railOpen />)
  expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Checking…')
  expect(container.querySelector('.sentinel-glyph.transmitting')).toBeTruthy()
  // The count and the old spinner on the mark give way to the waves.
  expect(container.querySelector('.watch-count')).toBeNull()
  expect(container.querySelector('.watch-glyph .spin')).toBeNull()
})

it('reads the inbox afresh each time the modal opens', async () => {
  const fetch = vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox())
  render(<WatchRailItem railOpen />)
  const item = await screen.findByRole('button', { name: 'Sentinel — 2 new papers' })
  const before = fetch.mock.calls.length
  fireEvent.click(item)
  await screen.findByRole('dialog', { name: 'Sentinel' })
  await waitFor(() => expect(fetch.mock.calls.length).toBe(before + 1))
})
