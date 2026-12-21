/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier card's time window: four presets that end today (the past
 * week, month, three months or year) and a custom range, turned into the
 * two ISO dates the server filters by, plus the words the card uses for
 * them. Pure, so the date arithmetic is tested on its own.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** A preset window, or the reader's own dates. */
export type WindowPreset = 'week' | 'month' | 'quarter' | 'year' | 'custom'

/** The window as the card holds it: a preset, and the custom dates if any. */
export interface FrontierWindow {
  preset: WindowPreset
  /** The custom range's first day, `YYYY-MM-DD` (custom only). */
  since?: string
  /** Its last day (custom only). */
  until?: string
}

/** The pills, in order, with their labels. */
export const PRESETS: { preset: WindowPreset; label: string }[] = [
  { preset: 'week', label: 'Past week' },
  { preset: 'month', label: 'Past month' },
  { preset: 'quarter', label: 'Past 3 months' },
  { preset: 'year', label: 'Past year' },
  { preset: 'custom', label: 'Custom' },
]

/** What a card opens on. */
export const DEFAULT_WINDOW: FrontierWindow = { preset: 'month' }

/**
 * A local date as `YYYY-MM-DD` (not `toISOString`, which is UTC and can be a
 * day off).
 *
 * @param date The date.
 * @returns Its ISO day.
 */
export function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/**
 * The day a number of months before another, clamped to the month's end
 * (a month before March 31st is February 28th or 29th, not March 3rd).
 *
 * @param date The day to count back from.
 * @param months How many months back.
 * @returns The earlier day.
 */
function monthsBefore(date: Date, months: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() - months, 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(date.getDate(), lastDay))
  return target
}

/**
 * The two dates a window covers, both inclusive.
 *
 * @param window The card's window.
 * @param today Today (a parameter so tests can fix it).
 * @returns `{ since, until }` as ISO days; null for a custom range that
 *          isn't complete or runs backwards.
 */
export function windowDates(
  window: FrontierWindow,
  today: Date = new Date(),
): { since: string; until: string } | null {
  const until = isoDay(today)
  switch (window.preset) {
    case 'week': {
      const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7)
      return { since: isoDay(since), until }
    }
    case 'month':
      return { since: isoDay(monthsBefore(today, 1)), until }
    case 'quarter':
      return { since: isoDay(monthsBefore(today, 3)), until }
    case 'year':
      return { since: isoDay(monthsBefore(today, 12)), until }
    case 'custom': {
      const { since, until: last } = window
      if (!since || !last || since > last) return null
      return { since, until: last }
    }
  }
}

/**
 * A day as the card writes it, e.g. "Dec 3, 2026".
 *
 * @param iso `YYYY-MM-DD`.
 * @returns The day in words.
 */
function spoken(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

/**
 * The window in words, to finish "N papers cited it …".
 *
 * @param window The card's window.
 * @param dates Its dates.
 * @returns E.g. "in the past month", or "from Nov 1, 2026 to Dec 3, 2026".
 */
export function windowPhrase(
  window: FrontierWindow,
  dates: { since: string; until: string },
): string {
  switch (window.preset) {
    case 'week':
      return 'in the past week'
    case 'month':
      return 'in the past month'
    case 'quarter':
      return 'in the past three months'
    case 'year':
      return 'in the past year'
    case 'custom':
      return `from ${spoken(dates.since)} to ${spoken(dates.until)}`
  }
}

/**
 * A citer's publication date as a row shows it: the day when known, else
 * the month, else the year.
 *
 * @param pubDate `YYYY-MM-DD`, `YYYY-MM`, or null.
 * @param year The year, for a paper with no date.
 * @returns E.g. "Dec 16, 2026", "Dec 2026" or "2026"; "" with neither.
 */
export function publishedOn(pubDate: string | null, year: number | null): string {
  if (pubDate && pubDate.length >= 10) return spoken(pubDate.slice(0, 10))
  if (pubDate && pubDate.length >= 7) {
    const [yearPart, monthPart] = pubDate.split('-').map(Number)
    return new Date(yearPart, monthPart - 1, 1).toLocaleDateString('en-US', {
      month: 'short',
      year: 'numeric',
    })
  }
  return year ? String(year) : ''
}
