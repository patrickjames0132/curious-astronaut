/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier table's arithmetic (v9.90.0): sorting by a column, the search
 * and chips, a page of rows, and the date sections ("This week", "Last
 * week", "November") a date-sorted page is split into. Pure, so the card
 * stays about layout and the tests about rules. The server sends the whole
 * window once; everything here runs on it in the browser.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { FrontierPaper } from '../api'

/** The columns a reader can sort by. */
export type SortKey = 'date' | 'title' | 'venue' | 'cites'

/** Which way a column sorts. */
export type SortDir = 'asc' | 'desc'

/** The table's order: a column and a direction. */
export interface FrontierSort {
  key: SortKey
  dir: SortDir
}

/** Newest first: how a card opens. */
export const DEFAULT_SORT: FrontierSort = { key: 'date', dir: 'desc' }

/** Each column's first direction when picked: newest and most cited first,
 *  titles and venues A to Z. */
export const FIRST_DIR: Record<SortKey, SortDir> = {
  date: 'desc',
  title: 'asc',
  venue: 'asc',
  cites: 'desc',
}

/** The rows-per-page choices. */
export const PER_PAGE_OPTIONS = [10, 20, 50, 100] as const

/** Rows per page when a card opens: v0's digest showed 20. */
export const DEFAULT_PER_PAGE = 20

/** What narrows the rows: the search box and the two chips. */
export interface FrontierFilter {
  query: string
  arxivOnly: boolean
  surveysOnly: boolean
  /** Only the citers, only the related papers, or both. */
  relation: 'all' | 'citer' | 'related'
  /** Only one of the briefing's themes: its label and rows, or none. */
  theme: { label: string; ids: string[] } | null
}

/** No search, no chips. */
export const NO_FILTER: FrontierFilter = {
  query: '',
  arxivOnly: false,
  surveysOnly: false,
  relation: 'all',
  theme: null,
}

/**
 * The order a click on a column header gives: the same column flips, a new
 * one starts in its own first direction.
 *
 * @param current The table's order now.
 * @param key The column clicked.
 * @returns The next order.
 */
export function nextSort(current: FrontierSort, key: SortKey): FrontierSort {
  if (current.key === key) return { key, dir: current.dir === 'desc' ? 'asc' : 'desc' }
  return { key, dir: FIRST_DIR[key] }
}

/**
 * A paper's publication date as a sortable `YYYY-MM-DD`: a month-only date
 * at the month's first day, a year-only one at January 1st (as the server
 * and the Citation Graph's timeline place them).
 *
 * @param paper The paper.
 * @returns The key; `''` when it has neither a date nor a year.
 */
export function dateKey(paper: FrontierPaper): string {
  const pubDate = paper.pub_date
  if (pubDate) return pubDate.length < 10 ? `${pubDate}-01-01`.slice(0, 10) : pubDate.slice(0, 10)
  return paper.year ? `${String(paper.year).padStart(4, '0')}-01-01` : ''
}

/**
 * A paper's value in a column, for comparing: null when it has none.
 *
 * @param paper The paper.
 * @param key The column.
 * @returns The value.
 */
function valueOf(paper: FrontierPaper, key: SortKey): string | number | null {
  if (key === 'date') return dateKey(paper) || null
  if (key === 'title') return paper.title.toLocaleLowerCase()
  if (key === 'venue') return paper.venue ? paper.venue.toLocaleLowerCase() : null
  return paper.citation_count
}

/**
 * The papers in the table's order. A paper with no value in the column
 * (no venue, no count) goes last whichever way it sorts, and ties go
 * newest first.
 *
 * @param papers The papers.
 * @param sort The order.
 * @returns A new, sorted list.
 */
export function sortPapers(papers: FrontierPaper[], sort: FrontierSort): FrontierPaper[] {
  const sign = sort.dir === 'desc' ? -1 : 1
  return papers
    .map((paper, index) => ({ paper, index }))
    .sort((left, right) => {
      const leftValue = valueOf(left.paper, sort.key)
      const rightValue = valueOf(right.paper, sort.key)
      if (leftValue === null && rightValue !== null) return 1
      if (rightValue === null && leftValue !== null) return -1
      if (leftValue !== null && rightValue !== null && leftValue !== rightValue)
        return (leftValue < rightValue ? -1 : 1) * sign
      const byDate = dateKey(right.paper).localeCompare(dateKey(left.paper))
      return byDate || left.index - right.index
    })
    .map(({ paper }) => paper)
}

/**
 * The papers the search and chips let through. The search matches the
 * title, the authors and the venue, every word somewhere, in any case.
 *
 * @param papers The papers.
 * @param filter The search and chips.
 * @returns The ones that pass, in the same order.
 */
/**
 * Whether a paper falls within a window: the server's own rule
 * (`services/frontier.in_window`), so a card cut down from a wider one
 * holds exactly what the server would send for the narrower window. A
 * dated paper is in when its date is (a month-only date at the month's
 * first day); a year-only one only when the whole year lies inside.
 *
 * @param paper The paper.
 * @param since The window's first day, `YYYY-MM-DD`.
 * @param until Its last day.
 * @returns Whether it's in.
 */
export function inWindow(paper: FrontierPaper, since: string, until: string): boolean {
  if (paper.pub_date && paper.pub_date.length >= 7) {
    const key = dateKey(paper)
    return since <= key && key <= until
  }
  if (!paper.year) return false
  const year = String(paper.year).padStart(4, '0')
  return since <= `${year}-01-01` && `${year}-12-31` <= until
}

export function filterPapers(papers: FrontierPaper[], filter: FrontierFilter): FrontierPaper[] {
  const words = filter.query.toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return papers.filter((paper) => {
    if (filter.arxivOnly && !paper.arxiv_id) return false
    if (filter.surveysOnly && !paper.is_survey) return false
    if (filter.relation !== 'all' && (paper.relation ?? 'citer') !== filter.relation) return false
    if (filter.theme && !filter.theme.ids.includes(paper.id)) return false
    if (!words.length) return true
    const haystack = [paper.title, paper.authors, paper.venue]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase()
    return words.every((word) => haystack.includes(word))
  })
}

/** One page of the table. */
export interface TablePage {
  rows: FrontierPaper[]
  /** The page shown, from 1, clamped to the pages there are. */
  page: number
  pages: number
  /** The index of its first row in the whole list. */
  first: number
}

/**
 * One page of rows.
 *
 * @param papers The whole sorted, filtered list.
 * @param page The page asked for, from 1.
 * @param perPage Rows per page.
 * @returns The page, clamped to the pages there are.
 */
export function pageOf(papers: FrontierPaper[], page: number, perPage: number): TablePage {
  const pages = Math.max(1, Math.ceil(papers.length / perPage))
  const shown = Math.min(Math.max(1, page), pages)
  const first = (shown - 1) * perPage
  return { rows: papers.slice(first, first + perPage), page: shown, pages, first }
}

/**
 * A calendar day `count` days before another.
 *
 * @param iso The day, `YYYY-MM-DD`.
 * @param count How many days back.
 * @returns That day, `YYYY-MM-DD`.
 */
function daysBefore(iso: string, count: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, month - 1, day - count)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * The section a paper's date falls in, counted back from today: this week
 * and last week (the past 7 days and the 7 before), the rest of this month,
 * then by month (with its year, when it isn't this one). A paper dated only
 * by its year gets that year's own section.
 *
 * @param paper The paper.
 * @param today Today, `YYYY-MM-DD`.
 * @returns `[id, label]`.
 */
export function sectionOf(paper: FrontierPaper, today: string): [string, string] {
  const key = dateKey(paper)
  if (!key) return ['undated', 'Undated']
  if (!paper.pub_date || paper.pub_date.length < 7)
    return [`year-${key.slice(0, 4)}`, `Sometime in ${key.slice(0, 4)}`]
  if (key > daysBefore(today, 7)) return ['this-week', 'This week']
  if (key > daysBefore(today, 14)) return ['last-week', 'Last week']
  const [year, month] = key.split('-').map(Number)
  const name = new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'long' })
  if (key.slice(0, 7) === today.slice(0, 7)) return ['this-month', `Earlier in ${name}`]
  return [key.slice(0, 7), key.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${year}`]
}

/** A run of rows under one date heading. */
export interface TableSection {
  id: string
  label: string
  /** How many papers the whole list holds in it, not just this page. */
  total: number
  /** Whether it began on an earlier page. */
  continued: boolean
  rows: FrontierPaper[]
}

/**
 * A date-sorted page split into its sections.
 *
 * @param page The page.
 * @param papers The whole sorted, filtered list it was cut from.
 * @param today Today, `YYYY-MM-DD`.
 * @returns The sections, in the page's order.
 */
export function sectionsOf(
  page: TablePage,
  papers: FrontierPaper[],
  today: string,
): TableSection[] {
  const totals = new Map<string, number>()
  const starts = new Map<string, number>()
  papers.forEach((paper, index) => {
    const [id] = sectionOf(paper, today)
    totals.set(id, (totals.get(id) ?? 0) + 1)
    if (!starts.has(id)) starts.set(id, index)
  })
  const sections: TableSection[] = []
  for (const paper of page.rows) {
    const [id, label] = sectionOf(paper, today)
    const last = sections[sections.length - 1]
    if (last && last.id === id) last.rows.push(paper)
    else
      sections.push({
        id,
        label,
        total: totals.get(id) ?? 0,
        continued: (starts.get(id) ?? 0) < page.first,
        rows: [paper],
      })
  }
  return sections
}
