/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Frontier card's window — presets to dates, a custom range, and the words for both.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import { isoDay, publishedOn, windowDates, windowPhrase } from '../../src/frontier/window'

const TODAY = new Date(2026, 11, 19)

it('turns each preset into a window ending today', () => {
  expect(windowDates({ preset: 'week' }, TODAY)).toEqual({
    since: '2026-12-12',
    until: '2026-12-19',
  })
  expect(windowDates({ preset: 'month' }, TODAY)).toEqual({
    since: '2026-11-19',
    until: '2026-12-19',
  })
  expect(windowDates({ preset: 'quarter' }, TODAY)?.since).toBe('2026-09-19')
  expect(windowDates({ preset: 'year' }, TODAY)?.since).toBe('2025-12-19')
})

it('clamps a month back to the shorter month’s last day', () => {
  expect(windowDates({ preset: 'month' }, new Date(2026, 2, 31))?.since).toBe('2026-02-28')
  expect(windowDates({ preset: 'week' }, new Date(2026, 0, 3))?.since).toBe('2025-12-27')
})

it('takes a custom range only when it’s complete and runs forwards', () => {
  const range = { preset: 'custom' as const, since: '2026-11-01', until: '2026-12-01' }
  expect(windowDates(range, TODAY)).toEqual({ since: '2026-11-01', until: '2026-12-01' })
  expect(windowDates({ ...range, since: '2026-12-02' }, TODAY)).toBeNull()
  expect(windowDates({ preset: 'custom', since: '2026-11-01' }, TODAY)).toBeNull()
})

it('says the window and a paper’s date in words', () => {
  const dates = { since: '2026-11-01', until: '2026-12-03' }
  expect(windowPhrase({ preset: 'quarter' }, dates)).toBe('in the past three months')
  expect(windowPhrase({ preset: 'custom' }, dates)).toBe('from Nov 1, 2026 to Dec 3, 2026')
  expect(publishedOn('2026-12-16', 2026)).toBe('Dec 16, 2026')
  expect(publishedOn('2026-12', 2026)).toBe('Dec 2026')
  expect(publishedOn(null, 2026)).toBe('2026')
  expect(isoDay(new Date(2026, 0, 5))).toBe('2026-01-05')
})
