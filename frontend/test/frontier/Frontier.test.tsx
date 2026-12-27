// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Frontier card — its window, its table (sort, search, chips, pages, sections, summaries a page at a time), its states and caveats, and opening a citing paper.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import Frontier, {
  caveats,
  emptyReason,
  forgetFrontier,
  summaryLine,
} from '../../src/frontier/Frontier'
import workspace from '../../src/store/workspace'
import transcript from '../../src/store/transcript'
import explorations, {
  explorationOpened,
  newExploration,
  type ThreadRecord,
} from '../../src/store/explorations'
import { inWindow } from '../../src/frontier/table'
import { windowDates } from '../../src/frontier/window'
import { setRelatedFrom } from '../../src/frontier/relatedFrom'
import * as api from '../../src/api'
import { forgetBusy, isBusy } from '../../src/tools/busy'
import type { FrontierCard, FrontierPaper } from '../../src/api'

beforeEach(() => {
  forgetFrontier()
  forgetBusy()
  localStorage.clear()
  // No briefing kept on the server unless a test says so.
  vi.spyOn(api, 'peekFrontierBriefing').mockResolvedValue(null)
  vi.spyOn(api, 'peekFrontierOpen').mockResolvedValue(null)
  vi.spyOn(api, 'peekFrontierNews').mockResolvedValue(null)
  // What's still open finds by itself once the papers land (v10.20.0):
  // nothing open, unless a test says otherwise.
  vi.spyOn(api, 'fetchFrontierOpen').mockResolvedValue({
    questions: [],
    read: 0,
    tried: 0,
    arxiv: 0,
    total: 0,
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const THREAD: ThreadRecord = {
  id: 'dqn',
  title: 'DQN',
  identity: 's2:dqn',
  tool: 'frontier',
  paper: {
    id: 'CorpusId:1',
    arxiv_id: '1312.5602',
    title: 'Playing Atari with Deep Reinforcement Learning',
    authors: 'Mnih',
    year: 2013,
    citation_count: 1,
    url: 'https://arxiv.org/abs/1312.5602',
  },
  data: {
    chat: [],
    layout: 'timeline',
    provider: 's2',
    graph_ref: { seed: { id: 'CorpusId:1', title: 'DQN' }, seed_ref: '1312.5602' },
  },
}

/** A citing paper.
 * @param index Which one.
 * @param arxivId Its arXiv id, if any.
 * @returns The paper.
 */
function citer(index: number, arxivId: string | null = null): FrontierPaper {
  return {
    id: `CorpusId:${100 + index}`,
    detail_id: `CorpusId:${100 + index}`,
    arxiv_id: arxivId,
    title: `Citer ${index}`,
    authors: 'Ada, Grace, Alan, Edsger',
    year: 2026,
    pub_date: `2026-12-${String(19 - (index % 19)).padStart(2, '0')}`,
    venue: index % 2 ? 'NeurIPS' : 'ICML',
    citation_count: index,
    url: null,
    oa_pdf: null,
    is_survey: index === 3,
    relation: 'citer',
  }
}

const CARD: FrontierCard = {
  source: 's2',
  since: '2026-11-19',
  until: '2026-12-19',
  total: 30,
  capped: false,
  related_total: 0,
  papers: Array.from({ length: 30 }, (_, index) => citer(index, index === 0 ? '2612.00001' : null)),
}

/** Every row's summaries, as the server would send them: Citer 0 has S2's
 * own TL;DR, the rest only an abstract until one is written.
 * @param source The provider.
 * @param ids The detail ids asked.
 * @param write Whether to write the missing TL;DRs.
 * @returns Their summaries.
 */
async function summaries(source: string, ids: string[], write: boolean) {
  return Object.fromEntries(
    ids.map((id) => [
      id,
      {
        tldr: id === 'CorpusId:100' ? 'A one-line summary.' : write ? `Written for ${id}.` : null,
        abstract: `Abstract of ${id}.`,
        written: id !== 'CorpusId:100' && write,
      },
    ]),
  )
}

/** The calls that only read summaries, not wrote them.
 * @param details The spied fetch.
 * @returns Those calls' arguments.
 */
function reads(details: { mock: { calls: unknown[][] } }) {
  return details.mock.calls.filter((call) => call[2] === false)
}

/** The calls that wrote TL;DRs.
 * @param details The spied fetch.
 * @returns Those calls' arguments.
 */
function writes(details: { mock: { calls: unknown[][] } }) {
  return details.mock.calls.filter((call) => call[2] === true)
}

/** Mount the card over a store holding the thread.
 * @returns The store.
 */
function mount() {
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  const record = newExploration('saved')
  record.threads.push(THREAD)
  record.activeThreadId = THREAD.id
  store.dispatch(explorationOpened(record))
  render(
    <Provider store={store}>
      <Frontier thread={THREAD} />
    </Provider>,
  )
  return store
}

/** The box that says which page is shown, and takes a page to go to.
 * @returns The input.
 */
function pageBox(): HTMLInputElement {
  return screen.getByRole('textbox', { name: 'Page' }) as HTMLInputElement
}

/** The titles of the rows on screen, top to bottom.
 * @returns The titles.
 */
function titles(): string[] {
  return screen
    .getAllByRole('button', { name: /^Citer \d+$/ })
    .map((button) => button.textContent ?? '')
}

it('looks over the past month and shows the first page, newest first', async () => {
  const fetch = vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  const details = vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  expect(document.querySelector('.frontier-loading')?.textContent).toMatch(
    /Looking for papers that cite Playing Atari.*about a minute.*keeps going without you/,
  )
  await screen.findByText('Citer 0')
  expect(fetch).toHaveBeenCalledWith(
    expect.objectContaining({
      paper: expect.objectContaining({ id: 'CorpusId:1', arxiv_id: '1312.5602' }),
      provider: 's2',
      related_from: 20,
    }),
    false,
  )
  expect(
    screen.getByText('30 papers cited it in the past month · from Semantic Scholar'),
  ).toBeTruthy()
  expect(screen.getByText('Showing 1–20 of 30')).toBeTruthy()
  expect(pageBox().value).toBe('1')
  expect(screen.getByText('of 2', { exact: false })).toBeTruthy()
  expect(titles().length).toBe(20)
  expect(titles()[0]).toBe('Citer 0')
  // The summaries come for this page only, once.
  await screen.findAllByText('A one-line summary.')
  expect(reads(details)).toHaveLength(1)
  expect(details.mock.calls[0][0]).toBe('s2')
  expect(details.mock.calls[0][1]).toHaveLength(20)
  // Auto-summarize then writes only the 19 without S2's own.
  await waitFor(() => expect(writes(details)).toHaveLength(1))
  expect(writes(details)[0][1]).toHaveLength(19)
  expect(writes(details)[0][1]).not.toContain('CorpusId:100')
  expect(await screen.findAllByText('Written for CorpusId:101.')).toBeTruthy()
  expect(screen.getAllByText('Ada, Grace, Alan et al.').length).toBe(20)
})

it('shows a TL;DR, never the abstract, and the paper’s links under its title', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue({
    ...CARD,
    papers: [{ ...citer(0, '2612.00001'), url: 'https://arxiv.org/abs/2612.00001' }, citer(1)],
  })
  localStorage.setItem('curious_astronaut.frontier.autoSummarize', 'off')
  const details = vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findAllByText('A one-line summary.')
  // Auto-summarize off: Citer 1 has an abstract but no TL;DR, and a button.
  expect(writes(details)).toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: 'Summarize' }))
  expect(await screen.findByText('Written for CorpusId:101.')).toBeTruthy()
  expect(writes(details)).toEqual([['s2', ['CorpusId:101'], true]])
  expect(screen.getByLabelText('Written from the abstract:')).toBeTruthy()
  expect(screen.queryByText(/Abstract of/)).toBeNull()
  expect(screen.queryByText(/Show abstract/)).toBeNull()
  expect(screen.getByRole('link', { name: 'Abstract ↗' }).getAttribute('href')).toBe(
    'https://arxiv.org/abs/2612.00001',
  )
  expect(screen.getByRole('link', { name: 'PDF ↗' }).getAttribute('href')).toBe(
    'https://arxiv.org/pdf/2612.00001',
  )
  expect(screen.getAllByRole('link')).toHaveLength(2)
})

it('pages with the arrows and the per-page choice', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  const details = vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findByText('Citer 0')
  const previous = screen.getByRole('button', { name: 'Previous page' }) as HTMLButtonElement
  expect(previous.disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  expect(screen.getByText('Showing 21–30 of 30')).toBeTruthy()
  expect(titles().length).toBe(10)
  await waitFor(() => expect(reads(details)).toHaveLength(2))
  fireEvent.change(screen.getByLabelText('Per page'), { target: { value: '50' } })
  expect(screen.getByText('Showing 1–30 of 30')).toBeTruthy()
  expect(pageBox().value).toBe('1')
  expect(screen.getByRole('button', { name: 'Last page' })).toHaveProperty('disabled', true)
})

it('jumps to a typed page, and to the first and last', async () => {
  const many = {
    ...CARD,
    total: 95,
    papers: Array.from({ length: 95 }, (_, index) => citer(index)),
  }
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(many)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('button', { name: 'Last page' }))
  expect(pageBox().value).toBe('5')
  expect(screen.getByText('Showing 81–95 of 95')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'First page' }))
  expect(pageBox().value).toBe('1')
  // A typed page goes on Enter; past the end clamps to the last.
  fireEvent.change(pageBox(), { target: { value: '3' } })
  fireEvent.keyDown(pageBox(), { key: 'Enter' })
  expect(screen.getByText('Showing 41–60 of 95')).toBeTruthy()
  fireEvent.change(pageBox(), { target: { value: '40' } })
  fireEvent.blur(pageBox())
  expect(pageBox().value).toBe('5')
  // Escape puts the page back without going anywhere.
  fireEvent.change(pageBox(), { target: { value: '2' } })
  fireEvent.keyDown(pageBox(), { key: 'Escape' })
  expect(pageBox().value).toBe('5')
})

it('sorts by a column header, and again the other way', async () => {
  // The date sections count back from today, and the fixture's papers end
  // on Dec 19: pinned, so "This week" holds on any day (it broke once the
  // real date passed Dec 26). Only Date is faked; timers stay real.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 20, 12))
  onTestFinished(() => vi.useRealTimers())
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('button', { name: 'Cites' }))
  expect(titles()[0]).toBe('Citer 29')
  expect(screen.queryByText('This week')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Cites/ }))
  expect(titles()[0]).toBe('Citer 0')
  fireEvent.click(screen.getByRole('button', { name: 'Date' }))
  expect(screen.getByText('This week')).toBeTruthy()
})

it('searches and narrows by the chips', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findByText('Citer 0')
  // The dots: Citer 0 is the one on arXiv, Citer 3 the one survey.
  expect(screen.getAllByRole('img', { name: 'On arXiv' })).toHaveLength(1)
  expect(screen.getAllByRole('img', { name: 'Survey' })).toHaveLength(1)
  expect(screen.queryByText('Survey')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Surveys' }))
  expect(titles()).toEqual(['Citer 3'])
  expect(screen.getByRole('img', { name: 'Survey' })).toBeTruthy()
  expect(screen.getByText('1 of 30')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Surveys' }))
  fireEvent.change(screen.getByLabelText('Search these papers'), {
    target: { value: 'neurips' },
  })
  expect(screen.getByText('15 of 30')).toBeTruthy()
  expect(titles().every((title) => Number(title.split(' ')[1]) % 2 === 1)).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'On arXiv' }))
  expect(screen.getByText('No paper in this window matches the search.')).toBeTruthy()
})

it('marks related papers with a pink dot, and narrows to either kind', async () => {
  const related: FrontierPaper = {
    ...citer(40),
    id: 'CorpusId:900',
    detail_id: 'CorpusId:900',
    title: 'Citer 40',
    relation: 'related',
    recommended_by: 3,
  }
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue({
    ...CARD,
    total: 2,
    related_total: 1,
    papers: [citer(0), citer(1), related],
  })
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findByText('Citer 40')
  expect(
    screen.getByText(
      '2 papers cited it, and 1 related paper came out in the past month · from Semantic Scholar',
    ),
  ).toBeTruthy()
  expect(screen.getAllByRole('img', { name: 'Citer' })).toHaveLength(2)
  const dot = screen.getByRole('img', { name: 'Related paper' })
  expect(dot.getAttribute('title')).toMatch(/for 3 of its newest citers/)
  fireEvent.click(screen.getByRole('button', { name: 'Related' }))
  expect(titles()).toEqual(['Citer 40'])
  fireEvent.click(screen.getByRole('button', { name: 'Citers' }))
  expect(titles()).toEqual(['Citer 0', 'Citer 1'])
  fireEvent.click(screen.getByRole('button', { name: 'Citers' }))
  expect(titles()).toHaveLength(3)
})

it('shows no Citers or Related chips without related papers', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findByText('Citer 0')
  expect(screen.queryByRole('button', { name: 'Related' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Citers' })).toBeNull()
})

it('hides a column from the Columns menu, remembers it, and resets widths', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  const details = vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findByText('Citer 0')
  const heads = () => screen.getAllByRole('columnheader').map((cell) => cell.dataset.column)
  expect(heads()).toEqual(['date', 'paper', 'venue', 'cites', 'summary'])
  fireEvent.click(screen.getByRole('button', { name: /Columns/ }))
  expect((screen.getByRole('button', { name: 'Reset widths' }) as HTMLButtonElement).disabled).toBe(
    true,
  )
  fireEvent.click(screen.getByLabelText('Venue'))
  // Gone from the table, not just from sight: no phantom column left over.
  expect(heads()).toEqual(['date', 'paper', 'cites', 'summary'])
  expect(
    JSON.parse(localStorage.getItem('curious_astronaut.frontier.columns') ?? '{}').hidden,
  ).toEqual(['venue'])
  // Every column can be resized, Paper too.
  expect(screen.getByRole('separator', { name: 'Resize Paper' })).toBeTruthy()
  // A hidden TL;DR column asks for no summaries.
  await waitFor(() => expect(reads(details)).toHaveLength(1))
  fireEvent.click(screen.getByLabelText('TL;DR'))
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  expect(reads(details)).toHaveLength(1)
  fireEvent.doubleClick(screen.getByRole('separator', { name: 'Resize Cites' }))
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('button', { name: 'Reset widths' })).toBeNull()
})

it('folds the columns into Paper, the TL;DR under its own heading, on a narrow card', async () => {
  // A measured card: jsdom's width is 0, the narrowest there is.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  localStorage.setItem('curious_astronaut.frontier.autoSummarize', 'off')
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findByText('Citer 0')
  const heads = screen.getAllByRole('columnheader').map((cell) => cell.dataset.column)
  expect(heads).toEqual(['paper'])
  // Date, Venue and Cites on one line under the authors.
  expect(screen.getByText('Dec 19, 2026 · ICML · 0 citations')).toBeTruthy()
  // Each row's TL;DR under a heading: a short one whole, no Show more; a
  // missing one, just its Summarize button.
  expect(await screen.findByText('A one-line summary.')).toBeTruthy()
  expect(screen.getAllByText('TL;DR', { selector: '.frontier-subhead' })).toHaveLength(20)
  expect(screen.getAllByRole('button', { name: 'Summarize' })).toHaveLength(19)
  expect(screen.queryByRole('button', { name: /Show more/ })).toBeNull()
  vi.unstubAllGlobals()
})

it('cuts a long folded TL;DR to three lines, with Show more and Show fewer', async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  // Lines of 20px, and a TL;DR 100px tall: five lines.
  const computed = window.getComputedStyle
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
    const style = computed(element)
    Object.defineProperty(style, 'lineHeight', { value: '20px' })
    return style
  })
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(100)
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue({ ...CARD, papers: [citer(0)] })
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  const text = (await screen.findByText('A one-line summary.')) as HTMLElement
  expect(text.style.maxHeight).toBe('60px')
  fireEvent.click(screen.getByRole('button', { name: /Show more/ }))
  expect(text.style.maxHeight).toBe('100px')
  fireEvent.click(screen.getByRole('button', { name: /Show fewer/ }))
  expect(text.style.maxHeight).toBe('60px')
  vi.unstubAllGlobals()
})

it('writes TL;DRs only while Auto-summarize is on', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  const details = vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await waitFor(() => expect(writes(details)).toHaveLength(1))
  const toggle = screen.getByRole('switch', { name: /Auto-summarize/ }) as HTMLInputElement
  // It lives in the TL;DR column's header, the column it fills.
  expect(toggle.closest('th')?.getAttribute('data-column')).toBe('summary')
  expect(toggle.checked).toBe(true)
  fireEvent.click(toggle)
  expect(localStorage.getItem('curious_astronaut.frontier.autoSummarize')).toBe('off')
  // The next page is read, not written: its rows offer Summarize instead.
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  await waitFor(() => expect(reads(details)).toHaveLength(2))
  expect(writes(details)).toHaveLength(1)
  expect((await screen.findAllByRole('button', { name: 'Summarize' })).length).toBe(10)
})

it('asks again for another window, and for custom dates', async () => {
  const fetch = vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('button', { name: 'Past year' }))
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  // Custom starts on the year's dates: the same window, so no new look.
  fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
  const search = screen.getByRole('button', { name: 'Search' }) as HTMLButtonElement
  expect(search.disabled).toBe(true)
  // Dates are a draft until Search.
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-01-01' } })
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-06-30' } })
  expect(fetch).toHaveBeenCalledTimes(2)
  fireEvent.click(search)
  await waitFor(() =>
    expect(fetch).toHaveBeenLastCalledWith(
      expect.objectContaining({ since: '2026-01-01', until: '2026-06-30' }),
      false,
    ),
  )
  expect(fetch).toHaveBeenCalledTimes(3)
  // A start after the end can't be searched.
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-08-01' } })
  expect(search.disabled).toBe(true)
  expect(screen.getByText('Pick a start before the end.')).toBeTruthy()
})

it('picks a window from the dropdown a narrow card shows instead of the pills', async () => {
  const fetch = vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findByText('Citer 0')
  const select = screen.getByLabelText('Window') as HTMLSelectElement
  expect(select.value).toBe('month')
  fireEvent.change(select, { target: { value: 'year' } })
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  expect(screen.getByRole('button', { name: 'Past year' }).getAttribute('aria-pressed')).toBe(
    'true',
  )
  expect(screen.getByRole('button', { name: 'Look again' })).toBeTruthy()
})

it('writes a briefing on the word, cites rows, and narrows the table by theme', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  const brief = vi.spyOn(api, 'fetchFrontierBriefing').mockResolvedValue({
    summary: 'Offline play took off [1][2].\n\nAnd surveys came [3].',
    sources: { '1': 'CorpusId:100', '2': 'CorpusId:101', '3': 'CorpusId:103' },
    themes: [
      { label: 'Offline play', summary: 'From logs.', paper_ids: ['CorpusId:100', 'CorpusId:101'] },
      { label: 'Surveys', summary: 'Taking stock.', paper_ids: ['CorpusId:103'] },
    ],
    read: 30,
    total: 30,
  })
  mount()
  await screen.findByText('Citer 0')
  // Nothing is written until asked.
  expect(brief).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Write briefing' }))
  expect(await screen.findByText(/Offline play took off/)).toBeTruthy()
  expect(brief).toHaveBeenCalledWith(
    expect.objectContaining({ provider: 's2', related_from: 20 }),
    false,
    expect.any(Function),
    expect.any(AbortSignal),
  )
  expect(screen.getByText('2 themes · from 30 papers')).toBeTruthy()
  // Citations are the rows', by number; two paragraphs.
  expect(screen.getByRole('button', { name: '1' }).getAttribute('title')).toMatch(/^Citer 0/)
  expect(screen.getByText(/And surveys came/)).toBeTruthy()
  // A theme narrows the table, and its chip in the filter row clears it.
  fireEvent.click(screen.getByRole('button', { name: /^Offline play ?2$/ }))
  expect(titles()).toEqual(['Citer 0', 'Citer 1'])
  fireEvent.click(screen.getByRole('button', { name: 'Clear theme: Offline play' }))
  expect(titles()).toHaveLength(20)
  // The fold at the bar's end hides the body; the meta line stays.
  fireEvent.click(screen.getByRole('button', { name: 'Fold the briefing' }))
  expect(screen.queryByText(/Offline play took off/)).toBeNull()
  expect(screen.getByRole('button', { name: 'Open the briefing' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Write again' })).toBeTruthy()
})

it('streams the briefing as it is written, numbers plain until it ends', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  let finish: (value: api.FrontierBriefing) => void = () => {}
  vi.spyOn(api, 'fetchFrontierBriefing').mockImplementation((_query, _fresh, onSummary) => {
    onSummary?.('Offline play took off [1]')
    return new Promise((resolve) => (finish = resolve))
  })
  mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('button', { name: 'Write briefing' }))
  expect(await screen.findByText(/Offline play took off/)).toBeTruthy()
  // Still writing: the number is plain text, not a button yet.
  expect(screen.queryByRole('button', { name: '1' })).toBeNull()
  expect(screen.getByText(/Writing/)).toBeTruthy()
  // A spinner on the tab, and on the card home's Frontier card (busy).
  expect(screen.getByRole('status', { name: 'Writing the briefing' })).toBeTruthy()
  expect(isBusy('frontier:CorpusId:1:briefing:')).toBe(true)
  finish({
    summary: 'Offline play took off [1].',
    sources: { '1': 'CorpusId:100' },
    themes: [],
    read: 30,
    total: 30,
  })
  expect(await screen.findByRole('button', { name: '1' })).toBeTruthy()
  expect(screen.queryByText(/Writing/)).toBeNull()
  expect(screen.queryByRole('status', { name: 'Writing the briefing' })).toBeNull()
  expect(isBusy('frontier:CorpusId:1:briefing:')).toBe(false)
})

it('shows a briefing the server kept, folded, and Write again writes anew', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  vi.spyOn(api, 'peekFrontierBriefing').mockResolvedValue({
    summary: 'Kept from earlier [1].',
    sources: { '1': 'CorpusId:100' },
    themes: [],
    read: 30,
    total: 30,
  })
  const write = vi.spyOn(api, 'fetchFrontierBriefing').mockResolvedValue({
    summary: 'Written anew.',
    sources: {},
    themes: [],
    read: 30,
    total: 30,
  })
  mount()
  // Folded, with the caret and Write again, without a click.
  expect(await screen.findByRole('button', { name: 'Open the briefing' })).toBeTruthy()
  expect(screen.queryByText(/Kept from earlier/)).toBeNull()
  expect(write).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Write again' }))
  expect(write).toHaveBeenCalledWith(
    expect.anything(),
    true,
    expect.any(Function),
    expect.any(AbortSignal),
  )
  expect(await screen.findByText('Written anew.')).toBeTruthy()
})

it('shows Write again still writing after leaving the card and coming back', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  vi.spyOn(api, 'peekFrontierBriefing').mockResolvedValue({
    summary: 'Kept from earlier [1].',
    sources: { '1': 'CorpusId:100' },
    themes: [],
    read: 30,
    total: 30,
  })
  let finish: (value: api.FrontierBriefing) => void = () => {}
  vi.spyOn(api, 'fetchFrontierBriefing').mockImplementation(
    () => new Promise((resolve) => (finish = resolve)),
  )
  mount()
  fireEvent.click(await screen.findByRole('button', { name: 'Write again' }))
  // Leave mid-write and come back: still writing, not the old briefing.
  cleanup()
  mount()
  expect(await screen.findByText(/Writing/)).toBeTruthy()
  expect(screen.queryByText(/Kept from earlier/)).toBeNull()
  expect(screen.getByRole('status', { name: 'Writing the briefing' })).toBeTruthy()
  finish({ summary: 'Written anew.', sources: {}, themes: [], read: 30, total: 30 })
  expect(await screen.findByText('Written anew.')).toBeTruthy()
})

it('says why a briefing failed, and tries again', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  const brief = vi
    .spyOn(api, 'fetchFrontierBriefing')
    .mockRejectedValueOnce(new Error('The model couldn’t write the briefing.'))
    .mockResolvedValue({
      summary: 'Fine [1].',
      sources: { '1': 'CorpusId:100' },
      themes: [],
      read: 30,
      total: 30,
    })
  mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('button', { name: 'Write briefing' }))
  expect(await screen.findByText(/couldn’t write the briefing/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(/Fine/)).toBeTruthy()
  expect(brief).toHaveBeenCalledTimes(2)
})

it('shows a narrower window at once from a wider card, and a wider one from a start', async () => {
  // The past week counts back from today, and the fixture's papers end on
  // Dec 19: pinned, as the sort's test is (this one broke once the real
  // date passed Dec 26). Only Date is faked; timers stay real.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 20, 12))
  onTestFinished(() => vi.useRealTimers())
  const fetch = vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findByText('Citer 0')
  // The week's own answer never comes here; the month's card holds it all.
  fetch.mockReturnValue(new Promise(() => {}))
  fireEvent.click(screen.getByRole('button', { name: 'Past week' }))
  const week = windowDates({ preset: 'week' })!
  const expected = CARD.papers.filter((paper) => inWindow(paper, week.since, week.until))
  expect(expected.length).toBeGreaterThan(0)
  expect([...titles()].sort()).toEqual(expected.map((paper) => paper.title).sort())
  expect(screen.queryByText(/looking for the rest/)).toBeNull()
  // The year starts from the month's rows, and says it's still looking.
  fireEvent.click(screen.getByRole('button', { name: 'Past year' }))
  expect(titles()).toHaveLength(20)
  expect(screen.getByText(/looking for the rest of the window/)).toBeTruthy()
  expect(fetch).toHaveBeenCalledTimes(3)
})

it('keeps the card’s parts on screen while it looks, shimmering where data goes (v10.5.0)', async () => {
  vi.spyOn(api, 'fetchFrontier').mockImplementation(() => new Promise(() => {}))
  mount()
  expect(document.querySelector('.frontier-loading')?.textContent).toMatch(
    /Looking for papers that cite Playing Atari with Deep Reinforcement Learning… this takes about a minute/,
  )
  // What's new's tab spins for its look, as the others do for theirs (v10.6.0).
  const newTab = screen.getByRole('tab', { name: /^What’s new/ })
  expect(
    within(newTab).getByRole('status', { name: 'Looking for papers that cite it' }),
  ).toBeTruthy()
  // Look again's place says so, in the working ring (v10.6.0).
  expect(document.querySelector('.frontier-again.working-ring')?.textContent).toMatch(/Looking/)
  // The window controls stay usable; the rest waits, greyed.
  expect(screen.getByRole('group', { name: 'Time window' })).toBeTruthy()
  const waiting = document.querySelector('.frontier-waiting')!
  expect(waiting.querySelector('.frontier-briefing.is-waiting')).toBeTruthy()
  expect((waiting.querySelector('input[type="search"]') as HTMLInputElement).disabled).toBe(true)
  // Every chip waits, the Citers and Related ones the related papers will
  // bring included (v10.20.0: missing, they popped in when the card came).
  const chips = [...waiting.querySelectorAll('.frontier-chip')].map((chip) => chip.textContent)
  expect(chips).toEqual(['On arXiv', 'Surveys', 'Citers', 'Related'])
  // The table's own header, over eight rows still to come.
  expect(within(waiting as HTMLElement).getByText('Paper')).toBeTruthy()
  expect(waiting.querySelectorAll('.frontier-row-skel')).toHaveLength(8)
  // What's still open waits the same way.
  fireEvent.click(screen.getByRole('tab', { name: /^What’s still open/ }))
  expect(document.querySelectorAll('.frontier-question-skel')).toHaveLength(3)
  // In the news doesn't wait on the papers (v10.20.0): Find news is there
  // at once, under the line that says the papers are still coming.
  fireEvent.click(screen.getByRole('tab', { name: 'In the news' }))
  expect(await screen.findByRole('button', { name: 'Find news' })).toBeTruthy()
  expect(document.querySelector('.frontier-loading')?.textContent).toMatch(/Looking for papers/)
  expect(document.querySelectorAll('.frontier-news-skel')).toHaveLength(0)
})

it('waits with no Citers or Related chips where no related papers can come', () => {
  vi.spyOn(api, 'fetchFrontier').mockImplementation(() => new Promise(() => {}))
  setRelatedFrom(0)
  mount()
  const chips = [...document.querySelectorAll('.frontier-waiting .frontier-chip')].map(
    (chip) => chip.textContent,
  )
  expect(chips).toEqual(['On arXiv', 'Surveys'])
  setRelatedFrom(20)
})

it('keeps In the news when the papers fail or the window has none', async () => {
  vi.spyOn(api, 'fetchFrontier').mockRejectedValue(new Error('Semantic Scholar is down'))
  mount()
  fireEvent.click(screen.getByRole('tab', { name: 'In the news' }))
  expect(await screen.findByText(/Semantic Scholar is down/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Find news' })).toBeTruthy()
})

it('says it’s looking in Look again’s place, in the working ring, on Look again (v10.6.0)', async () => {
  const fetch = vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  await screen.findByText('Citer 0')
  fetch.mockImplementation(() => new Promise(() => {}))
  fireEvent.click(screen.getByRole('button', { name: 'Look again' }))
  const pill = await waitFor(() => {
    const found = document.querySelector('.frontier-again.working-ring')
    if (!found) throw new Error('no working pill')
    return found
  })
  expect(pill.querySelector('.spin')).toBeTruthy()
  expect(pill.textContent).toMatch(/Looking/)
})

it('offers a retry on failure, and says why a card is empty', async () => {
  const fetch = vi
    .spyOn(api, 'fetchFrontier')
    .mockRejectedValueOnce(new Error('Semantic Scholar didn’t answer.'))
    .mockResolvedValueOnce({ ...CARD, total: 0, papers: [] })
  mount()
  await screen.findByText(/Semantic Scholar didn’t answer/)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findByText('No paper cited it in the past month. Try a longer window.')
  expect(fetch).toHaveBeenLastCalledWith(expect.anything(), true)
})

it('offers a retry when the summaries fail', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  const details = vi
    .spyOn(api, 'fetchFrontierDetails')
    .mockRejectedValueOnce(new Error('down'))
    .mockImplementation(summaries)
  mount()
  await screen.findByText('The summaries didn’t load.')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findAllByText('A one-line summary.')
  expect(reads(details)).toHaveLength(2)
})

const OPEN: api.FrontierOpen = {
  questions: [
    {
      question: 'Can long horizons be learned?',
      summary: 'Credit assignment stays hard.',
      raisers: [
        { paper_id: 'CorpusId:100', quote: 'Long horizons stay hard.', section: '6 Limitations' },
        { paper_id: 'CorpusId:101', quote: 'We leave horizons open.', section: 'Conclusion' },
      ],
    },
  ],
  read: 2,
  tried: 2,
  arxiv: 2,
  total: 30,
}

it('finds open questions by itself once the papers land, with progress and quotes', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  const seed = vi.spyOn(api, 'fetchPaperDetail').mockRejectedValue(new Error('offline'))
  let finish: (value: api.FrontierOpen) => void = () => {}
  const find = vi
    .spyOn(api, 'fetchFrontierOpen')
    .mockImplementation((_query, _fresh, onProgress) => {
      onProgress?.({ read: 1, total: 2 })
      return new Promise((resolve) => (finish = resolve))
    })
  mount()
  await screen.findByText('Citer 0')
  // Started on What's new, before its tab is ever opened (v10.20.0).
  await waitFor(() => expect(find).toHaveBeenCalledTimes(1))
  fireEvent.click(screen.getByRole('tab', { name: /What’s still open/ }))
  // The table and the briefing give way; the window controls stay.
  expect(screen.queryByText('Citer 0')).toBeNull()
  expect(screen.getByRole('heading', { level: 1, name: 'What’s still open' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Find open questions' })).toBeNull()
  expect(find).toHaveBeenCalledWith(
    expect.objectContaining({ provider: 's2' }),
    false,
    expect.any(Function),
  )
  expect(await screen.findByText(/Reading papers, 1 of 2/)).toBeTruthy()
  // Its list still to come, shimmering, as Look again's loading (v10.5.0).
  expect(document.querySelectorAll('.frontier-question-skel')).toHaveLength(3)
  // A spinner on the tab, and on the card home's Frontier card (busy).
  expect(screen.getByRole('status', { name: 'Finding open questions' })).toBeTruthy()
  expect(document.querySelector('.frontier-working')?.classList.contains('working-ring')).toBe(true)
  expect(isBusy('frontier:CorpusId:1:open:')).toBe(true)
  finish(OPEN)
  expect(await screen.findByText('Can long horizons be learned?')).toBeTruthy()
  expect(document.querySelector('.frontier-question-skel')).toBeNull()
  expect(screen.getByText(/Raised by 2 papers · latest Dec 19, 2026/)).toBeTruthy()
  expect(screen.getByText('Long horizons stay hard.')).toBeTruthy()
  await waitFor(() => expect(isBusy('frontier:CorpusId:1:open:')).toBe(false))
  expect(screen.queryByRole('status', { name: 'Finding open questions' })).toBeNull()
  // Every quote is on the card, scrolling beneath its head.
  expect(screen.getByText(/· 2 quotes/)).toBeTruthy()
  const quotes = screen.getByRole('generic', { name: 'Quotes raising open question 1' })
  expect(within(quotes).getByText('We leave horizons open.')).toBeTruthy()
  fireEvent.click(screen.getByText('Long horizons stay hard.'))
  const full = screen.getByRole('dialog', { name: /Can long horizons be learned/ })
  expect(within(full).getByText('We leave horizons open.')).toBeTruthy()
  expect(
    screen.getByRole('listitem', { name: /Open question 1 in full/ }).classList.contains('away'),
  ).toBe(true)
  // Esc puts it back; Enter on the question opens it again, Close shuts it.
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.keyDown(screen.getByRole('listitem', { name: /Open question 1 in full/ }), {
    key: 'Enter',
  })
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  // A quoted paper opens as its own thread, without opening the question.
  fireEvent.click(screen.getByRole('button', { name: 'Citer 0' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  await waitFor(() => expect(seed).toHaveBeenCalledWith('2612.00001', 's2'))
  // Back to the table.
  fireEvent.click(screen.getByRole('tab', { name: 'What’s new' }))
  expect(await screen.findByText('Citer 1')).toBeTruthy()
})

it('holds Look again’s place while it asks for a kept answer, and finds none then (v10.5.0)', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  let answer: (value: api.FrontierOpen | null) => void = () => {}
  vi.spyOn(api, 'peekFrontierOpen').mockImplementation(
    () => new Promise((resolve) => (answer = resolve)),
  )
  mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('tab', { name: /^What’s still open/ }))
  expect(document.querySelector('.frontier-checking')).toBeTruthy()
  answer(OPEN)
  expect(await screen.findByRole('button', { name: 'Look again' })).toBeTruthy()
  expect(document.querySelector('.frontier-checking')).toBeNull()
  // A kept answer: no find of its own.
  expect(api.fetchFrontierOpen).not.toHaveBeenCalled()
})

it('pages the open questions, five to a page, and opens one on the second page', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  vi.spyOn(api, 'peekFrontierOpen').mockResolvedValue({
    ...OPEN,
    questions: Array.from({ length: 6 }, (_, index) => ({
      question: `Question ${index + 1}?`,
      summary: `Summary ${index + 1}.`,
      raisers: [{ paper_id: 'CorpusId:100', quote: `Quote ${index + 1}.`, section: 'Conclusion' }],
    })),
  })
  mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('tab', { name: /^What’s still open/ }))
  expect(await screen.findByText('1–5 of 6 open questions')).toBeTruthy()
  expect(screen.getByText('Question 5?')).toBeTruthy()
  expect(screen.queryByText('Question 6?')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  expect(screen.getByText('6–6 of 6 open questions')).toBeTruthy()
  expect(screen.queryByText('Question 1?')).toBeNull()
  // Numbered across the pages, and it opens in full from there.
  fireEvent.click(screen.getByText('Summary 6.'))
  expect(screen.getByRole('dialog', { name: 'Open question 6: Question 6?' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  // Per page: three, back to the first page.
  fireEvent.change(screen.getByRole('combobox', { name: 'Per page' }), { target: { value: '3' } })
  expect(screen.getByText('1–3 of 6 open questions')).toBeTruthy()
})

it('shows open questions the server kept, and says why when there are none', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  vi.spyOn(api, 'peekFrontierOpen').mockResolvedValue({
    ...OPEN,
    questions: [],
    read: 0,
    tried: 0,
    arxiv: 0,
  })
  mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('tab', { name: /^What’s still open/ }))
  expect(await screen.findByText(/None of this window’s papers is on arXiv/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Look again' })).toBeTruthy()
})

it('finds the news on the word, with a spinner, dated items and what each is about', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  let finish: (value: api.FrontierNews) => void = () => {}
  const find = vi
    .spyOn(api, 'fetchFrontierNews')
    .mockImplementation(() => new Promise((resolve) => (finish = resolve)))
  mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('tab', { name: 'In the news' }))
  expect(screen.getByRole('heading', { level: 1, name: 'In the news' })).toBeTruthy()
  fireEvent.click(await screen.findByRole('button', { name: 'Find news' }))
  expect(find).toHaveBeenCalledWith(expect.objectContaining({ provider: 's2' }), false)
  expect(screen.getByText('Searching the web for news inside the window…')).toBeTruthy()
  expect(document.querySelectorAll('.frontier-news-skel')).toHaveLength(3)
  // No Look again on this tab: its Find button stands in that place.
  expect(screen.queryByRole('button', { name: 'Look again' })).toBeNull()
  expect(screen.getByRole('status', { name: 'Searching the web for news' })).toBeTruthy()
  expect(isBusy('frontier:CorpusId:1:news:')).toBe(true)
  finish({
    items: [
      {
        title: 'A lab’s post on it',
        url: 'https://www.lab.ai/post',
        published: '2026-12-10',
        source: 'The Lab',
        note: 'They announced a follow-up.',
        topic: 'paper',
      },
      {
        title: 'Coverage of a theme',
        url: 'https://news.site/story',
        published: '2026-12-02',
        source: 'news.site',
        note: 'A claimed record, not yet confirmed.',
        topic: 'Offline play',
      },
    ],
    themes: ['Offline play'],
    searches: 4,
  })
  expect(await screen.findByText('1–2 of 2 items')).toBeTruthy()
  const link = screen.getByRole('link', { name: /A lab’s post on it/ })
  expect(link.getAttribute('href')).toBe('https://www.lab.ai/post')
  expect(screen.getByText('Dec 10, 2026')).toBeTruthy()
  expect(screen.getByText('The Lab · lab.ai')).toBeTruthy()
  // The site isn't repeated when it's the source's own name.
  expect(screen.getByText('news.site')).toBeTruthy()
  expect(screen.getByText('This paper and its field')).toBeTruthy()
  expect(screen.getByText('Offline play')).toBeTruthy()
  await waitFor(() => expect(isBusy('frontier:CorpusId:1:news:')).toBe(false))
  // Look again searches anew.
  fireEvent.click(screen.getByRole('button', { name: 'Look again' }))
  expect(find).toHaveBeenLastCalledWith(expect.anything(), true)
})

it('pages the news as the open questions are, with a mark on every tab', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  const items = Array.from({ length: 7 }, (_, index) => ({
    title: `Story ${index + 1}`,
    url: `https://news.site/${index + 1}`,
    published: '2026-12-10',
    source: 'news.site',
    note: 'Something happened.',
    topic: 'paper',
  }))
  vi.spyOn(api, 'fetchFrontierNews').mockResolvedValue({ items, themes: [], searches: 4 })
  mount()
  await screen.findByText('Citer 0')
  for (const tab of screen.getAllByRole('tab')) expect(tab.querySelector('svg')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: 'In the news' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Find news' }))
  expect(await screen.findByText('1–5 of 7 items')).toBeTruthy()
  expect(screen.getByText('Story 5')).toBeTruthy()
  expect(screen.queryByText('Story 6')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  expect(screen.getByText('6–7 of 7 items')).toBeTruthy()
  expect(screen.getByText('Story 7')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Per page'), { target: { value: '10' } })
  expect(screen.getByText('1–7 of 7 items')).toBeTruthy()
  expect(document.querySelectorAll('.frontier-news-item')).toHaveLength(7)
})

it('says why news failed, and why there is none', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  const find = vi
    .spyOn(api, 'fetchFrontierNews')
    .mockRejectedValueOnce(new Error('Set up a model for the web scout.'))
    .mockResolvedValueOnce({ items: [], themes: [], searches: 4 })
  mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('tab', { name: 'In the news' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Find news' }))
  expect(await screen.findByText(/Set up a model for the web scout/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(/no dated news about this paper/)).toBeTruthy()
  expect(screen.getByText(/a briefing lets the search take its themes too/)).toBeTruthy()
  expect(find).toHaveBeenCalledTimes(2)
})

it('gives each open question’s quote the Criticisms card’s buttons (v9.106.0)', async () => {
  // Citer 1 is a related paper the graph doesn't draw: it can't be shown
  // there (an edge would say it cites the paper).
  const papers = CARD.papers.map((paper, index) =>
    index === 1 ? { ...paper, relation: 'related' as const } : paper,
  )
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue({ ...CARD, papers })
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  vi.spyOn(api, 'peekFrontierOpen').mockResolvedValue(OPEN)
  vi.spyOn(api, 'fetchGraph').mockRejectedValue(new Error('offline'))
  vi.spyOn(api, 'fetchGraphStream').mockRejectedValue(new Error('offline'))
  const store = mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('tab', { name: /^What’s still open/ }))
  await screen.findByText('Long horizons stay hard.')
  const quotes = screen.getByRole('generic', { name: 'Quotes raising open question 1' })
  const graphButtons = within(quotes).getAllByRole('button', { name: 'Show in Citation Graph' })
  expect(within(quotes).getAllByRole('button', { name: 'Open in Reader' })).toHaveLength(2)
  expect((graphButtons[1] as HTMLButtonElement).disabled).toBe(true)
  expect(graphButtons[1].getAttribute('title')).toMatch(/a related paper, which doesn’t cite it/)
  // A citer goes to the graph, with the way back to Frontier, and the
  // question stays shut.
  fireEvent.click(graphButtons[0])
  expect(screen.queryByRole('dialog')).toBeNull()
  const record = store.getState().explorations
  const thread = record.byId[record.activeId].threads.find((item) => item.id === THREAD.id)!
  expect(thread.returnTo).toEqual({ tool: 'frontier', from: 'graph' })
  expect(thread.tool).toBe('graph')
})

it('says why open questions failed, and tries again', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  const find = vi
    .spyOn(api, 'fetchFrontierOpen')
    .mockRejectedValueOnce(new Error('The model couldn’t find the open questions.'))
    .mockResolvedValueOnce(OPEN)
  mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('tab', { name: /^What’s still open/ }))
  expect(await screen.findByText(/couldn’t find the open questions/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('Can long horizons be learned?')).toBeTruthy()
  expect(find).toHaveBeenCalledTimes(2)
})

it('joins What’s still open to What’s new in the tabs, waiting on its papers (v10.20.0)', async () => {
  let land: (card: FrontierCard) => void = () => {}
  vi.spyOn(api, 'fetchFrontier').mockImplementation(
    () => new Promise((resolve) => (land = resolve)),
  )
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  const tabs = document.querySelector('.frontier-tabs')!
  // What's new › What's still open, then In the news past a divider.
  expect([...tabs.children].map((child) => child.className.split(' ')[0])).toEqual([
    'frontier-tab',
    'frontier-tab-follows',
    'frontier-tab',
    'frontier-tab-divider',
    'frontier-tab',
  ])
  const open = screen.getByRole('tab', { name: /What’s still open/ })
  expect(open.classList.contains('waiting')).toBe(true)
  expect(within(open).getByRole('status', { name: 'Waiting for What’s new’s papers' })).toBeTruthy()
  expect(api.fetchFrontierOpen).not.toHaveBeenCalled()
  land(CARD)
  await screen.findByText('Citer 0')
  expect(open.classList.contains('waiting')).toBe(false)
  await waitFor(() => expect(api.fetchFrontierOpen).toHaveBeenCalledTimes(1))
})

it('says when the open questions were cut from a wider window’s', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  vi.spyOn(api, 'peekFrontierOpen').mockResolvedValue({
    ...OPEN,
    narrowed_from: { since: '2026-09-25', until: '2026-12-24' },
  })
  mount()
  await screen.findByText('Citer 0')
  fireEvent.click(screen.getByRole('tab', { name: /^What’s still open/ }))
  expect(
    await screen.findByText(/Cut down from the open questions found for the papers from/),
  ).toBeTruthy()
  expect(api.fetchFrontierOpen).not.toHaveBeenCalled()
})

it('opens a citing paper as its own thread, by arXiv id when it has one', async () => {
  vi.spyOn(api, 'fetchFrontier').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  const seed = vi.spyOn(api, 'fetchPaperDetail').mockRejectedValue(new Error('offline'))
  mount()
  fireEvent.click(await screen.findByRole('button', { name: 'Citer 0' }))
  await waitFor(() => expect(seed).toHaveBeenCalledWith('2612.00001', 's2'))
})

it('floats each caveat as a closable warning card, back on Look again (v10.5.0)', async () => {
  localStorage.clear()
  const fetch = vi.spyOn(api, 'fetchFrontier').mockResolvedValue({ ...CARD, capped: true })
  vi.spyOn(api, 'fetchFrontierDetails').mockImplementation(summaries)
  mount()
  const note = await screen.findByRole('note')
  expect(note.closest('.frontier-caveats')).toBeTruthy()
  expect(note.textContent).toMatch(/~9,000 most recently added citers/)
  expect(note.querySelector('.frontier-caveat-icon')).toBeTruthy()
  fireEvent.click(within(note).getByRole('button', { name: 'Close this note' }))
  expect(screen.queryByRole('note')).toBeNull()
  // Closed for this paper and provider, across visits.
  cleanup()
  mount()
  await screen.findByText('Citer 0')
  expect(screen.queryByRole('note')).toBeNull()
  // Look again brings it back.
  fireEvent.click(screen.getByRole('button', { name: 'Look again' }))
  expect(await screen.findByRole('note')).toBeTruthy()
  expect(fetch).toHaveBeenLastCalledWith(expect.anything(), true)
})

it('words the count and its caveats honestly', () => {
  const month = { preset: 'month' as const }
  expect(summaryLine({ ...CARD, capped: true, total: 1 }, month)).toBe(
    'At least 1 paper cited it in the past month · from Semantic Scholar',
  )
  expect(caveats({ ...CARD, capped: true }, true)[0].text).toMatch(/~9,000/)
  expect(caveats({ ...CARD, total: 4000 }, false)).toEqual([
    {
      id: 'listing',
      text: 'Listing the newest 30; sorting and search cover those. A shorter window lists them all.',
    },
  ])
  expect(caveats({ ...CARD, source: 'openalex' }, true)[0].text).toMatch(/OpenAlex links citations/)
  expect(caveats({ ...CARD, source: 'openalex' }, false)).toEqual([])
  expect(emptyReason({ ...CARD, source: null, papers: [] }, month, 'openalex')).toMatch(
    /OpenAlex doesn’t know this paper/,
  )
})
