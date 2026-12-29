// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Nova keeps watch's inbox (src/watch): a section per period, a message per
 * exploration in it, the opened one in the reading pane with its briefing
 * and its findings (their why or summary), selecting several, Check now and
 * its progress, read and unread, dismiss, delete, opening a finding in its
 * exploration, the keyless note, the rail item's count, and the modal it
 * opens. The API is mocked; no server. Only `Date` is faked (to
 * 2026-12-26), so the periods' titles hold whenever this runs.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { WatchBriefing, WatchInbox as Inbox, WatchItem, WatchPeriod } from '../../src/api'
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

/** The current period's start, and the one before. */
const CURRENT = '2026-12-19'
const EARLIER = '2026-12-12'

/** The current period. */
const PERIOD: WatchPeriod = { start: CURRENT, since: '2026-12-13', until: null, glance: null }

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
    found_at: Date.now() / 1000 - 3600,
    read: false,
    period: CURRENT,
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
    sound: false,
    next_check: null,
    pins: [],
    periods: [PERIOD],
    briefings: [],
    ...fields,
  }
}

/** A weekly briefing for Quantum. */
function briefing(fields: Partial<WatchBriefing> = {}): WatchBriefing {
  return {
    exploration_id: 'exp',
    exploration_name: 'Quantum',
    period: CURRENT,
    since: '2026-12-13',
    until: '2026-12-22',
    created_at: Date.now() / 1000 - 600,
    written_at: Date.now() / 1000 - 600,
    summary: 'Gates got **faster** [1], and codes grew [2][3].',
    sources: { '1': 'P1', '2': 'PX' },
    themes: [{ label: 'Faster gates', summary: 'On speed.', paper_ids: ['P1', 'PX'] }],
    papers: {
      P1: { id: 'P1', arxiv_id: '2412.1', title: 'Paper 1', provider: 's2' },
      PX: {
        id: 'PX',
        arxiv_id: null,
        title: 'Paper X',
        provider: 'openalex',
        pub_date: '2026-12-19',
        venue: 'NeurIPS',
        tldr: 'X is faster.',
      },
    },
    picked: ['P1'],
    read: 12,
    news: [
      {
        title: 'A lab’s new chip',
        url: 'https://example.org/chip',
        published: '2026-12-18',
        source: 'Lab blog',
        note: 'It is faster.',
        topic: 'Faster gates',
      },
    ],
    news_summary: 'Labs shipped faster chips.',
    picks_summary: 'Both extend your gate work.',
    seen: true,
    ...fields,
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 26, 12))
  forgetWatch()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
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

it('lists a message per exploration and reads the picked one in the pane', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox())
  const read = vi.spyOn(api, 'markWatchRead').mockResolvedValue()
  render(<WatchInbox onClose={() => {}} />)
  const list = await screen.findByRole('list', { name: /^Messages/ })
  expect(within(list).getByRole('button', { name: 'Quantum, unread' })).toBeTruthy()
  expect(within(list).getByText('2 picked for you')).toBeTruthy()
  // Nothing opens on its own (Patrick: reading is the reader's to do).
  expect(screen.queryByRole('article')).toBeNull()
  expect(screen.getByText('Pick a message to read it.')).toBeTruthy()
  expect(read).not.toHaveBeenCalled()
  fireEvent.click(within(list).getByRole('button', { name: 'Quantum, unread' }))
  const quantum = screen.getByRole('article', { name: 'Quantum' })
  expect(within(quantum).getByText('Why 1.')).toBeTruthy()
  // Unpicked (no why): its summary instead.
  expect(within(quantum).getByText('TL;DR 2')).toBeTruthy()
  expect(within(quantum).getAllByRole('img', { name: 'New' })).toHaveLength(1)
  expect(screen.getByText('Last checked 3 hours ago')).toBeTruthy()
  // Shown a moment, its papers count as read, as mail does.
  await waitFor(() => expect(read).toHaveBeenCalledWith(['1'], []), { timeout: 3000 })
  fireEvent.click(within(list).getByRole('button', { name: /^Deep RL/ }))
  const rl = screen.getByRole('article', { name: 'Deep RL' })
  expect(within(rl).getByText('Cites DQN; PPO')).toBeTruthy()
  expect(screen.queryByRole('article', { name: 'Quantum' })).toBeNull()
})

it('puts the open message away on its ✕, or its row picked again', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox())
  render(<WatchInbox onClose={() => {}} />)
  const list = await screen.findByRole('list', { name: /^Messages/ })
  const row = within(list).getByRole('button', { name: /^Quantum/ })
  fireEvent.click(row)
  fireEvent.click(screen.getByRole('button', { name: 'Close this message' }))
  expect(screen.queryByRole('article')).toBeNull()
  expect(screen.getByText('Pick a message to read it.')).toBeTruthy()
  fireEvent.click(row)
  // A double-click's second click leaves it open.
  fireEvent.click(row, { detail: 2 })
  expect(screen.getByRole('article', { name: 'Quantum' })).toBeTruthy()
  fireEvent.click(row)
  expect(screen.queryByRole('article')).toBeNull()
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
  expect(await screen.findByText(/Nothing yet. Check now has Lookout look/)).toBeTruthy()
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
  fireEvent.click(await screen.findByRole('button', { name: /^Deep RL/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Paper 3' }))
  expect(opened).toEqual([{ exploration: 'rl', seed: 'P3', provider: 's2' }])
  expect(read).toHaveBeenCalledWith(['3'], undefined)
  expect(close).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /^Quantum/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss Paper 2' }))
  expect(screen.queryByText('Paper 2')).toBeNull()
  expect(gone).toHaveBeenCalledWith('2')
  fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }))
  await waitFor(() => expect(read).toHaveBeenLastCalledWith(undefined, undefined))
  window.removeEventListener(WATCH_OPEN_EVENT, listen)
})

it('deletes a message from its ⋯ menu, or marks it read or unread', async () => {
  // Read once marked, so the refresh after keeps it so.
  const marked = inbox()
  vi.spyOn(api, 'fetchWatch')
    .mockResolvedValueOnce(inbox())
    .mockResolvedValue({
      ...marked,
      items: marked.items.map((entry) => (entry.id === '3' ? { ...entry, read: true } : entry)),
    })
  const read = vi.spyOn(api, 'markWatchRead').mockResolvedValue()
  const deleted = vi.spyOn(api, 'deleteWatchMessages').mockResolvedValue()
  render(<WatchInbox onClose={() => {}} />)
  // No Clear all any more: each message's ⋯ deletes it, as mail does.
  await screen.findByRole('list', { name: /^Messages/ })
  expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Options for Deep RL' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Mark as read' }))
  expect(read).toHaveBeenCalledWith(['3'], [])
  // Read now, so its menu offers unread again.
  const unread = vi.spyOn(api, 'markWatchUnread').mockResolvedValue()
  fireEvent.click(screen.getByRole('button', { name: 'Options for Deep RL' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Mark as unread' }))
  expect(unread).toHaveBeenCalledWith(['3'], [])
  fireEvent.click(screen.getByRole('button', { name: 'Options for Quantum' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
  expect(screen.queryByRole('button', { name: /^Quantum/ })).toBeNull()
  await waitFor(() =>
    expect(deleted).toHaveBeenCalledWith([{ exploration_id: 'exp', period: CURRENT }]),
  )
  // Soft, as mail's: Undo brings it back (Patrick, 2026-12-26).
  const restored = vi.spyOn(api, 'restoreWatchMessages').mockResolvedValue()
  expect(screen.getByRole('status').textContent).toContain('Message deleted')
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() =>
    expect(restored).toHaveBeenCalledWith([{ exploration_id: 'exp', period: CURRENT }]),
  )
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
})

it('says why there is no why without a model', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox({ sentinel_ready: false }))
  render(<WatchInbox onClose={() => {}} />)
  expect(await screen.findByText(/No model is set up for Sentinel/)).toBeTruthy()
})

it('shows the unread count on the rail item', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox())
  render(<WatchRailItem railOpen />)
  expect(await screen.findByRole('button', { name: 'Lookout — 2 unread' })).toBeTruthy()
  expect(screen.getByText('2')).toBeTruthy()
})

it('opens the inbox in a modal that the ✕ and Escape close', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox())
  render(<WatchRailItem railOpen />)
  fireEvent.click(await screen.findByRole('button', { name: 'Lookout — 2 unread' }))
  const dialog = await screen.findByRole('dialog', { name: 'Lookout' })
  expect(within(dialog).getByRole('button', { name: 'Quantum, unread' })).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

  fireEvent.click(screen.getByRole('button', { name: 'Lookout — 2 unread' }))
  await screen.findByRole('dialog', { name: 'Lookout' })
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
    await screen.findByText(/Nothing to watch yet. Lookout watches the papers you’ve opened/),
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
  const item = await screen.findByRole('button', { name: 'Lookout — 2 unread' })
  const before = fetch.mock.calls.length
  fireEvent.click(item)
  await screen.findByRole('dialog', { name: 'Lookout' })
  await waitFor(() => expect(fetch.mock.calls.length).toBe(before + 1))
})

it('heads the period with At a glance and each message with its briefing', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(
    inbox({
      briefings: [briefing(), briefing({ exploration_id: 'old', exploration_name: 'Old' })],
      periods: [
        {
          ...PERIOD,
          glance: { summary: '**Quantum** moved fastest.', written_at: Date.now() / 1000 - 600 },
        },
      ],
    }),
  )
  const opened: FindingAsked[] = []
  const listen = (event: Event) => opened.push((event as CustomEvent<FindingAsked>).detail)
  window.addEventListener(WATCH_OPEN_EVENT, listen)
  const close = vi.fn()
  render(<WatchInbox onClose={close} />)
  // Bold renders as bold, never as asterisks (Patrick, 2026-12-25).
  const week = await screen.findByRole('region', { name: 'At a glance' })
  expect(within(week).getByText('Quantum').tagName).toBe('STRONG')
  expect(week.textContent).not.toContain('**')
  // Its head folds it.
  fireEvent.click(within(week).getByRole('button', { name: 'Fold At a glance' }))
  expect(within(week).getByRole('button', { name: 'Open At a glance' })).toBeTruthy()
  // The row previews the briefing as plain words.
  const list = screen.getByRole('list', { name: /^Messages/ })
  expect(within(list).getAllByText('Gates got faster, and codes grew.')).toHaveLength(2)
  fireEvent.click(within(list).getByRole('button', { name: /^Quantum/ }))
  const quantum = screen.getByRole('article', { name: 'Quantum' })
  const head = within(quantum).getByRole('region', { name: 'Briefing' })
  expect(within(head).getByText(/12 papers read/)).toBeTruthy()
  expect(within(head).getByText('faster').tagName).toBe('STRONG')
  // Its citations are numbered afresh as the text cites them, and listed by
  // title (Patrick: "I have no idea which papers"); one it doesn't know is
  // dropped.
  // Folded behind its count, as Nova's answers keep theirs.
  expect(within(head).queryByRole('list', { name: 'Papers cited' })).toBeNull()
  fireEvent.click(within(head).getByRole('button', { name: /grounded in 2 papers/ }))
  const cited = within(head).getByRole('list', { name: 'Papers cited' })
  expect(cited.textContent).toBe('1Paper 12Paper X')
  expect(within(head).queryByRole('button', { name: '3' })).toBeNull()
  fireEvent.click(within(head).getByRole('button', { name: '2' }))
  expect(opened).toEqual([{ exploration: 'exp', seed: 'PX', provider: 'openalex' }])
  expect(close).toHaveBeenCalled()
  // The card folds.
  fireEvent.click(within(head).getByRole('button', { name: 'Fold Briefing' }))
  expect(within(head).getByRole('button', { name: 'Open Briefing' })).toBeTruthy()
  // Under it, three tabs saying whose each list is; the picks open first.
  const tabs = within(quantum).getByRole('tablist', { name: 'Picks, themes and news' })
  expect(head.contains(tabs)).toBe(false)
  expect(
    within(tabs)
      .getAllByRole('tab')
      .map((tab) => tab.textContent),
  ).toEqual(['Picked for you2', 'Themes1', 'In the news1'])
  expect(within(quantum).getByRole('tabpanel').textContent).toContain('Why 1.')
  // A line over the picks on why they were picked (Patrick, 2026-12-26).
  expect(within(quantum).getByText('Both extend your gate work.')).toBeTruthy()
  fireEvent.click(within(tabs).getByRole('tab', { name: /Themes/ }))
  // Each theme a card: the first open, its papers as the picks' cards read.
  const theme = within(quantum).getByRole('region', { name: 'Faster gates' })
  expect(within(theme).getByText('On speed.')).toBeTruthy()
  expect(within(theme).getByRole('button', { name: 'Paper X' })).toBeTruthy()
  expect(within(theme).getByText('Dec 19, 2026 · NeurIPS')).toBeTruthy()
  expect(within(theme).getByText('X is faster.')).toBeTruthy()
  // The pick among the theme's papers says so, with Sentinel's why in place
  // of its TL;DR.
  expect(within(theme).getByText('Picked')).toBeTruthy()
  expect(within(theme).getByText('Why 1.')).toBeTruthy()
  fireEvent.click(within(theme).getByRole('button', { name: 'Fold Faster gates' }))
  expect(within(theme).getByRole('button', { name: 'Open Faster gates' })).toBeTruthy()
  fireEvent.click(within(tabs).getByRole('tab', { name: /In the news/ }))
  expect(within(quantum).queryByText('On speed.')).toBeNull()
  // A line over the news.
  expect(within(quantum).getByText('Labs shipped faster chips.')).toBeTruthy()
  expect(within(quantum).getByRole('link', { name: /A lab’s new chip/ })).toBeTruthy()
  // A briefing with no findings left is still a message.
  fireEvent.click(within(list).getByRole('button', { name: 'Old' }))
  const old = screen.getByRole('article', { name: 'Old' })
  // No picks: no tab for them, so the themes open.
  expect(within(old).queryByRole('tab', { name: /Picked for you/ })).toBeNull()
  expect(
    within(old)
      .getByRole('tab', { name: /Themes/ })
      .getAttribute('aria-selected'),
  ).toBe('true')
  window.removeEventListener(WATCH_OPEN_EVENT, listen)
})

it('counts a new briefing unread until its message has shown', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(
    inbox({
      items: [item('1', { read: true })],
      briefings: [
        briefing({ seen: true }),
        briefing({ exploration_id: 'new', exploration_name: 'Fresh', seen: false }),
      ],
    }),
  )
  const read = vi.spyOn(api, 'markWatchRead').mockResolvedValue()
  render(<WatchInbox onClose={() => {}} />)
  const list = await screen.findByRole('list', { name: /^Messages/ })
  expect(within(list).getByRole('button', { name: 'Quantum' })).toBeTruthy()
  // Unread until opened, and read once it has shown.
  expect(read).not.toHaveBeenCalled()
  fireEvent.click(within(list).getByRole('button', { name: 'Fresh, unread' }))
  expect(screen.getByRole('article', { name: 'Fresh' })).toBeTruthy()
  await waitFor(
    () => expect(read).toHaveBeenCalledWith([], [{ exploration_id: 'new', period: CURRENT }]),
    { timeout: 3000 },
  )
})

it('keeps a section per period, the newest open, the older folded', async () => {
  const DEC_16 = new Date(2026, 11, 16, 12).getTime() / 1000
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(
    inbox({
      items: [item('1'), item('9', { period: EARLIER, read: true, found_at: DEC_16 })],
      periods: [
        { ...PERIOD, until: null },
        { start: EARLIER, since: '2026-12-06', until: '2026-12-18', glance: null },
      ],
      briefings: [
        // Written again by Check now inside the period: "updated".
        briefing({ created_at: Date.now() / 1000 - 7200, written_at: Date.now() / 1000 - 600 }),
        briefing({ period: EARLIER, written_at: DEC_16, created_at: DEC_16 }),
      ],
    }),
  )
  render(<WatchInbox onClose={() => {}} />)
  const now = await screen.findByRole('region', { name: 'Dec 13 – today' })
  const before = screen.getByRole('region', { name: 'Dec 6 – 18' })
  expect(within(now).getByRole('button', { name: 'Fold Dec 13 – today' })).toBeTruthy()
  expect(now.textContent).toContain('1 message · 1 unread')
  // The older is folded; opened, its rows give their day, not how long ago.
  const toggle = within(before).getByRole('button', { name: 'Open Dec 6 – 18' })
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(toggle)
  expect(within(before).getByRole('button', { name: 'Fold Dec 6 – 18' })).toBeTruthy()
  expect(within(before).getByText('Dec 16')).toBeTruthy()
  // Each period's Quantum is its own message.
  const current = within(now).getByRole('button', { name: 'Quantum, unread' })
  expect(current.textContent).toContain('Briefing · 1 picked for you · updated')
  fireEvent.click(current)
  expect(screen.getByRole('article', { name: 'Quantum' }).textContent).toContain(
    'Updated 10 minutes ago',
  )
  fireEvent.click(within(before).getByRole('button', { name: 'Quantum' }))
  expect(screen.getByRole('article', { name: 'Quantum' }).textContent).toContain('Paper 9')
})

it('selects several messages, as mail does, to mark or delete at once', async () => {
  const others = [
    item('4', { exploration_id: 'gen', exploration_name: 'Genomics', found_at: 1797900000 }),
  ]
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox({ items: [...inbox().items, ...others] }))
  vi.spyOn(api, 'markWatchRead').mockResolvedValue()
  const unread = vi.spyOn(api, 'markWatchUnread').mockResolvedValue()
  const deleted = vi.spyOn(api, 'deleteWatchMessages').mockResolvedValue()
  render(<WatchInbox onClose={() => {}} />)
  const list = await screen.findByRole('list', { name: /^Messages/ })
  expect(screen.queryByRole('toolbar')).toBeNull()
  // A row's checkbox selects it, without opening it.
  fireEvent.click(within(list).getByRole('checkbox', { name: 'Select Quantum' }))
  const bar = screen.getByRole('toolbar', { name: 'Selected messages' })
  expect(within(bar).getByText('1 selected')).toBeTruthy()
  expect(screen.queryByRole('article')).toBeNull()
  expect(screen.queryByText(/Last checked/)).toBeNull()
  // Shift-click selects the range to it; ⌘-click toggles one.
  fireEvent.click(within(list).getByRole('button', { name: /^Genomics/ }), { shiftKey: true })
  expect(within(bar).getByText('3 selected')).toBeTruthy()
  fireEvent.click(within(list).getByRole('button', { name: /^Deep RL/ }), { metaKey: true })
  expect(within(bar).getByText('2 selected')).toBeTruthy()
  // Mark as ▾ → unread.
  fireEvent.click(within(bar).getByRole('button', { name: /Mark as/ }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Mark as unread' }))
  expect(unread).toHaveBeenCalledWith(['1', '2'], [])
  expect(unread).toHaveBeenCalledWith(['4'], [])
  // The section's checkbox: every message in the period.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Dec 13 – today' }))
  expect(within(bar).getByText('3 selected')).toBeTruthy()
  fireEvent.click(within(bar).getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(deleted).toHaveBeenCalledTimes(1))
  expect(deleted.mock.calls[0][0]).toHaveLength(3)
  expect(screen.queryByRole('toolbar')).toBeNull()
  expect(screen.getByText('3 messages deleted')).toBeTruthy()
})

it('clears the selection with its ✕', async () => {
  vi.spyOn(api, 'fetchWatch').mockResolvedValue(inbox())
  render(<WatchInbox onClose={() => {}} />)
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Select Deep RL' }))
  fireEvent.click(screen.getByRole('button', { name: 'Clear the selection' }))
  expect(screen.queryByRole('toolbar')).toBeNull()
  expect(screen.getByText(/Last checked/)).toBeTruthy()
})
