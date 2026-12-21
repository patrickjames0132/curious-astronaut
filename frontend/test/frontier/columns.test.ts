// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Frontier table's columns — hiding and showing, the saved setup and what it forgives, and the drag's limits.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { beforeEach, expect, it } from 'vitest'
import {
  COLUMNS_KEY,
  COLUMN_MIN,
  DEFAULT_COLUMNS,
  PAPER_MIN,
  SUMMARIZE_KEY,
  clampWidth,
  fills,
  layoutColumns,
  loadAutoSummarize,
  saveAutoSummarize,
  loadColumns,
  saveColumns,
  toggleColumn,
} from '../../src/frontier/columns'

beforeEach(() => localStorage.clear())

it('hides and shows a column, but never Paper', () => {
  const hidden = toggleColumn(DEFAULT_COLUMNS, 'venue')
  expect(hidden.hidden).toEqual(['venue'])
  expect(toggleColumn(hidden, 'venue').hidden).toEqual([])
  expect(toggleColumn(DEFAULT_COLUMNS, 'paper')).toBe(DEFAULT_COLUMNS)
})

it('keeps the setup, and forgives a saved one it does not understand', () => {
  expect(loadColumns()).toEqual(DEFAULT_COLUMNS)
  saveColumns({ widths: { venue: 200.4 }, hidden: ['cites'] })
  expect(loadColumns()).toEqual({ widths: { venue: 200 }, hidden: ['cites'] })
  localStorage.setItem(
    COLUMNS_KEY,
    JSON.stringify({
      widths: { paper: 300, links: 90, date: 3, cites: 'wide' },
      hidden: ['paper', 'links', 'nope'],
    }),
  )
  // Paper can be sized (not hidden); Links is gone.
  expect(loadColumns()).toEqual({ widths: { paper: 300 }, hidden: [] })
  localStorage.setItem(COLUMNS_KEY, '{not json')
  expect(loadColumns()).toEqual(DEFAULT_COLUMNS)
})

it('holds a dragged width between its least and the room left', () => {
  expect(clampWidth(30, COLUMN_MIN, 500)).toBe(COLUMN_MIN)
  expect(clampWidth(200.6, COLUMN_MIN, 500)).toBe(201)
  expect(clampWidth(900, COLUMN_MIN, 500)).toBe(500)
  // No room at all: the least still holds.
  expect(clampWidth(300, PAPER_MIN, 100)).toBe(PAPER_MIN)
})

it('lays out only the columns it draws, folding while they don’t fit', () => {
  const noSummary = { widths: {}, hidden: ['summary' as const] }
  expect(layoutColumns(noSummary, null)).toEqual({
    shown: ['date', 'paper', 'venue', 'cites'],
    folded: [],
    widths: {},
  })
  // Everything: 96 + 320 + 150 + 72 + 240 = 878.
  expect(layoutColumns(DEFAULT_COLUMNS, 900).folded).toEqual([])
  expect(layoutColumns(DEFAULT_COLUMNS, 800)).toMatchObject({
    shown: ['date', 'paper', 'cites', 'summary'],
    folded: ['venue'],
  })
  expect(layoutColumns(DEFAULT_COLUMNS, 700).folded).toEqual(['venue', 'summary'])
  expect(layoutColumns(DEFAULT_COLUMNS, 450).folded).toEqual(['venue', 'cites', 'summary'])
  expect(layoutColumns(DEFAULT_COLUMNS, 300)).toMatchObject({ shown: ['paper'] })
  // A hidden column doesn't fold in, and doesn't count.
  expect(layoutColumns(noSummary, 600)).toMatchObject({
    shown: ['date', 'paper', 'cites'],
    folded: ['venue'],
  })
})

it('folds before a dragged width runs the table past the card, and drops it last', () => {
  const wide = { widths: { paper: 500, date: 140 }, hidden: [] }
  // 140 + 500 + 72 = 712 once Venue and the TL;DR fold.
  expect(layoutColumns(wide, 720)).toMatchObject({
    shown: ['date', 'paper', 'cites'],
    widths: { paper: 500, date: 140 },
  })
  // Not even Paper alone fits at 500: the widths give way.
  expect(layoutColumns(wide, 400)).toMatchObject({ shown: ['paper'], widths: {} })
})

it('lets Paper and the TL;DR fill until dragged', () => {
  expect(fills({}, 'paper')).toBe(true)
  expect(fills({}, 'summary')).toBe(true)
  expect(fills({}, 'venue')).toBe(false)
  expect(fills({ paper: 300 }, 'paper')).toBe(false)
})

it('keeps the Auto-summarize switch, on by default', () => {
  expect(loadAutoSummarize()).toBe(true)
  saveAutoSummarize(false)
  expect(localStorage.getItem(SUMMARIZE_KEY)).toBe('off')
  expect(loadAutoSummarize()).toBe(false)
})
