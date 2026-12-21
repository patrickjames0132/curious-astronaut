/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Frontier table's arithmetic — sorting by a column, the search and chips, pages, and date sections.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import type { FrontierPaper } from '../../src/api'
import {
  DEFAULT_SORT,
  NO_FILTER,
  dateKey,
  filterPapers,
  inWindow,
  nextSort,
  pageOf,
  sectionOf,
  sectionsOf,
  sortPapers,
} from '../../src/frontier/table'

/** A paper with just what the table reads.
 * @param title Its title.
 * @param fields The rest.
 * @returns The paper.
 */
function paper(title: string, fields: Partial<FrontierPaper> = {}): FrontierPaper {
  return {
    id: title,
    detail_id: title,
    arxiv_id: null,
    title,
    authors: null,
    year: 2026,
    pub_date: '2026-12-01',
    venue: null,
    citation_count: 0,
    url: null,
    oa_pdf: null,
    is_survey: null,
    relation: 'citer',
    ...fields,
  }
}

const TODAY = '2026-12-20'

it('flips a column and starts a new one its own way', () => {
  expect(nextSort(DEFAULT_SORT, 'date')).toEqual({ key: 'date', dir: 'asc' })
  expect(nextSort(DEFAULT_SORT, 'cites')).toEqual({ key: 'cites', dir: 'desc' })
  expect(nextSort(DEFAULT_SORT, 'venue')).toEqual({ key: 'venue', dir: 'asc' })
})

it('reads month-only and year-only dates at their first day', () => {
  expect(dateKey(paper('a', { pub_date: '2026-12' }))).toBe('2026-12-01')
  expect(dateKey(paper('a', { pub_date: null, year: 2025 }))).toBe('2025-01-01')
  expect(dateKey(paper('a', { pub_date: null, year: null }))).toBe('')
})

it('sorts with missing values last either way, ties newest first', () => {
  const papers = [
    paper('old', { venue: 'ICML', pub_date: '2026-10-01' }),
    paper('none', { venue: null }),
    paper('new', { venue: 'ICML', pub_date: '2026-12-10' }),
    paper('a', { venue: 'AAAI' }),
  ]
  const titles = (list: FrontierPaper[]) => list.map((item) => item.title)
  expect(titles(sortPapers(papers, { key: 'venue', dir: 'asc' }))).toEqual([
    'a',
    'new',
    'old',
    'none',
  ])
  expect(titles(sortPapers(papers, { key: 'venue', dir: 'desc' }))).toEqual([
    'new',
    'old',
    'a',
    'none',
  ])
  const cited = [paper('one', { citation_count: 1 }), paper('nil', { citation_count: null })]
  expect(titles(sortPapers(cited, { key: 'cites', dir: 'asc' }))).toEqual(['one', 'nil'])
})

it('searches every word across title, authors and venue, and applies the chips', () => {
  const papers = [
    paper('Deep Q-learning', { authors: 'Ada Lovelace', venue: 'NeurIPS', arxiv_id: '1' }),
    paper('A survey of RL', { is_survey: true }),
  ]
  expect(filterPapers(papers, { ...NO_FILTER, query: 'lovelace neurips' })).toHaveLength(1)
  expect(filterPapers(papers, { ...NO_FILTER, query: 'lovelace survey' })).toHaveLength(0)
  expect(filterPapers(papers, { ...NO_FILTER, arxivOnly: true })[0].title).toBe('Deep Q-learning')
  expect(filterPapers(papers, { ...NO_FILTER, surveysOnly: true })[0].title).toBe('A survey of RL')
})

it('reads a window as the server does', () => {
  const since = '2026-11-01'
  const until = '2026-12-19'
  expect(inWindow(paper('x', { pub_date: '2026-12-19' }), since, until)).toBe(true)
  expect(inWindow(paper('x', { pub_date: '2026-10-31' }), since, until)).toBe(false)
  // A month-only date counts from the month's first day.
  expect(inWindow(paper('x', { pub_date: '2026-11' }), since, until)).toBe(true)
  // A year-only one only when the whole year is inside.
  expect(inWindow(paper('x', { pub_date: null, year: 2026 }), since, until)).toBe(false)
  expect(inWindow(paper('x', { pub_date: null, year: 2025 }), '2025-01-01', until)).toBe(true)
  expect(inWindow(paper('x', { pub_date: null, year: null }), since, until)).toBe(false)
})

it('narrows to the citers or the related papers', () => {
  const papers = [paper('Cites it'), paper('Beside it', { relation: 'related' })]
  expect(filterPapers(papers, NO_FILTER)).toHaveLength(2)
  expect(filterPapers(papers, { ...NO_FILTER, relation: 'citer' })[0].title).toBe('Cites it')
  expect(filterPapers(papers, { ...NO_FILTER, relation: 'related' })[0].title).toBe('Beside it')
})

it('cuts pages and clamps a page past the end', () => {
  const papers = Array.from({ length: 23 }, (_, index) => paper(`p${index}`))
  expect(pageOf(papers, 3, 10)).toMatchObject({ page: 3, pages: 3, first: 20 })
  expect(pageOf(papers, 9, 10).page).toBe(3)
  expect(pageOf([], 1, 10)).toMatchObject({ page: 1, pages: 1, rows: [] })
})

it('names sections from today: this week, last week, this month, then months', () => {
  const at = (pubDate: string | null, year = 2026) =>
    sectionOf(paper('x', { pub_date: pubDate, year }), TODAY)[1]
  expect(at('2026-12-14')).toBe('This week')
  expect(at('2026-12-13')).toBe('Last week')
  expect(at('2026-12-02')).toBe('Earlier in December')
  expect(at('2026-11-30')).toBe('November')
  expect(at('2025-11-30')).toBe('November 2025')
  expect(at(null, 2025)).toBe('Sometime in 2025')
})

it('splits a page into sections, counting the whole list and marking a continuation', () => {
  const papers = [
    paper('a', { pub_date: '2026-12-19' }),
    paper('b', { pub_date: '2026-12-18' }),
    paper('c', { pub_date: '2026-12-17' }),
    paper('d', { pub_date: '2026-11-02' }),
  ]
  const sections = sectionsOf(pageOf(papers, 2, 2), papers, TODAY)
  expect(sections.map((section) => [section.label, section.total, section.continued])).toEqual([
    ['This week', 3, true],
    ['November', 1, false],
  ])
})
