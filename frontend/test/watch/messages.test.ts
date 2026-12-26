/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The inbox's messages (src/watch/messages): a message per exploration per
 * period, sectioned newest first, and the periods' titles and rows' times
 * in words.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { expect, it } from 'vitest'
import type { WatchItem } from '../../src/api'
import { periodTitle, rowTime, sectioned, shortDay } from '../../src/watch/messages'

const NOW = new Date(2026, 11, 26, 12)

/** A finding, with only what the messages read. */
function item(id: string, explorationId: string, period: string, foundAt: number): WatchItem {
  return {
    id,
    exploration_id: explorationId,
    exploration_name: explorationId.toUpperCase(),
    period,
    found_at: foundAt,
    read: false,
    why: null,
    ties: [],
    paper: { id, title: id } as WatchItem['paper'],
  }
}

it('names a period by its dates, the month once when they share it', () => {
  const period = { start: 'x', since: '2026-12-12', glance: null }
  expect(periodTitle({ ...period, until: null }, NOW)).toBe('Dec 12 – today')
  expect(periodTitle({ ...period, until: '2026-12-18' }, NOW)).toBe('Dec 12 – 18')
  expect(periodTitle({ ...period, since: '2026-11-28', until: '2026-12-04' }, NOW)).toBe(
    'Nov 28 – Dec 4',
  )
  expect(shortDay('2025-12-30', NOW)).toBe('Dec 30, 2025')
})

it('sections the messages by period, newest first, each by exploration', () => {
  const sections = sectioned(
    [
      item('a', 'q', '2026-12-19', 300),
      item('b', 'q', '2026-12-12', 100),
      item('c', 'r', '2026-12-19', 200),
      item('d', 'q', '2026-12-19', 250),
    ],
    [],
    [{ start: '2026-12-19', since: '2026-12-13', until: null, glance: null }],
  )
  // A period the server didn't list still gets a section (findings kept before any).
  expect(sections.map((section) => section.period.start)).toEqual(['2026-12-19', '2026-12-12'])
  const [first] = sections
  expect(first.messages.map((message) => message.key)).toEqual(['q|2026-12-19', 'r|2026-12-19'])
  expect(first.messages[0].items.map((entry) => entry.id)).toEqual(['a', 'd'])
  const message = first.messages[0]
  expect(rowTime(message, true, NOW.getTime())).toMatch(/ago|just now/)
  expect(
    rowTime(
      { ...message, items: [item('e', 'q', 'p', NOW.getTime() / 1000 - 9 * 86400)] },
      false,
      NOW.getTime(),
    ),
  ).toBe('Dec 17')
})
