// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Criticisms card — its states, its problem → ways pairs, its briefing, its filters, the full view, and the ways to a citing paper.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Criticisms, {
  emptyReason,
  forgetGathered,
  provenance,
} from '../../src/criticisms/Criticisms'
import { forgetCriticismsBriefings } from '../../src/criticisms/Briefing'
import { focusCriticism } from '../../src/criticisms/focus'
import { forgetTimeline } from '../../src/criticisms/Chart'
import workspace from '../../src/store/workspace'
import transcript from '../../src/store/transcript'
import explorations, {
  explorationOpened,
  newExploration,
  type ThreadRecord,
} from '../../src/store/explorations'
import * as api from '../../src/api'
import type { CitingPaper, CriticismsCard } from '../../src/api'

beforeEach(() => {
  forgetGathered()
  forgetCriticismsBriefings()
  forgetTimeline()
  // No briefing kept on the server unless a test says so.
  vi.spyOn(api, 'peekCriticismsBriefing').mockResolvedValue(null)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const THREAD: ThreadRecord = {
  id: 'attn',
  title: 'Attention',
  identity: 's2:attn',
  tool: 'reviews',
  paper: {
    id: 'CorpusId:1',
    arxiv_id: '1706.03762',
    title: 'Attention Is All You Need',
    authors: 'Vaswani, Shazeer',
    year: 2017,
    citation_count: 1,
    url: 'https://arxiv.org/abs/1706.03762',
  },
  data: {
    chat: [],
    layout: 'timeline',
    provider: 's2',
    graph_ref: { seed: { id: 'CorpusId:1', title: 'Attention' }, seed_ref: '1706.03762' },
  },
}

/** A citing paper.
 * @param id Its id.
 * @param title Its title.
 * @param arxivId Its arXiv id, if any.
 * @returns The paper.
 */
function citer(id: string, title: string, arxivId: string | null = null, year = 2020): CitingPaper {
  return { id, arxiv_id: arxivId, title, year, authors: 'A', citation_count: 1200, url: null }
}

const CARD: CriticismsCard = {
  source: 'corpus',
  citers: 200,
  sentences: 310,
  critiques: 14,
  themes: [
    {
      name: 'Cost grows quadratically with length',
      summary: 'Self-attention is expensive on long inputs.',
      papers: 4,
      quotes: [
        {
          text: 'Self-attention is quadratic [1].',
          paper: citer('CorpusId:2', 'Linformer', '2006.04768'),
        },
        { text: 'It is memory-bound [1].', paper: citer('CorpusId:3', 'FlashAttention') },
        { text: 'Long inputs are costly [1].', paper: citer('CorpusId:4', 'Longformer') },
        { text: 'Quadratic again [1].', paper: citer('CorpusId:5', 'Reformer', null, 2023) },
      ],
      ways: [],
    },
  ],
}

/** The card with its one criticism addressed two ways, and a second not at all. */
const ADDRESSED: CriticismsCard = {
  ...CARD,
  themes: [
    {
      ...CARD.themes[0],
      ways: [
        {
          approach: 'Exact attention in on-chip tiles',
          how: 'Never writes the full matrix.',
          tradeoff: 'Tied to particular GPUs.',
          quote: 'We compute exact attention in tiles that fit on-chip.',
          paper: citer('CorpusId:3', 'FlashAttention'),
        },
        {
          approach: 'A low-rank projection',
          how: 'Projects keys and values down.',
          tradeoff: null,
          quote: null,
          paper: citer('CorpusId:2', 'Linformer', '2006.04768'),
        },
      ],
    },
    {
      name: 'Positional encodings don’t extrapolate',
      summary: 'Lengths unseen in training break it.',
      papers: 1,
      quotes: [{ text: 'It breaks past 512 [1].', paper: citer('CorpusId:6', 'ALiBi') }],
      ways: [],
    },
  ],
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
      <Criticisms thread={THREAD} />
    </Provider>,
  )
  return store
}

it('keeps the card’s parts on screen while it gathers, shimmering where data goes (v10.5.0)', async () => {
  let finish: (card: CriticismsCard) => void = () => {}
  vi.spyOn(api, 'fetchCriticisms').mockImplementation(
    () => new Promise((resolve) => (finish = resolve)),
  )
  mount()
  // What it's doing, the briefing bar waiting, the filters greyed, and three
  // pairs in their frames.
  expect(screen.getByRole('status').textContent).toMatch(
    /Reading what later papers said about Attention Is All You Need… this takes about half a minute/,
  )
  expect(document.querySelector('.criticisms-briefing.is-waiting')).toBeTruthy()
  expect(document.querySelector('.criticisms-timeline.is-waiting')).toBeTruthy()
  expect(document.querySelector('.criticisms-bar.is-waiting')?.textContent).toMatch(
    /All.*Addressed.*Not yet addressed/,
  )
  expect(document.querySelectorAll('.criticism-skeleton')).toHaveLength(3)
  // Gather again's place says so, in the working ring (v10.6.0).
  expect(document.querySelector('.criticisms-again.working-ring')?.textContent).toMatch(/Gathering/)
  // None of it takes a click: the filters aren't buttons yet.
  expect(screen.queryByRole('button', { name: /^All/ })).toBeNull()
  finish(CARD)
  await screen.findByText('Linformer')
  expect(document.querySelector('.criticism-skeleton')).toBeNull()
  expect(document.querySelector('.is-waiting')).toBeNull()
})

it('gathers the card for the thread’s paper and shows its themes and first quotes', async () => {
  const fetch = vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(CARD)
  mount()
  expect(screen.getByText(/Reading what later papers said/)).toBeTruthy()
  await screen.findByRole('heading', { name: '1Cost grows quadratically with length' })
  expect(fetch).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'CorpusId:1', arxiv_id: '1706.03762', year: 2017 }),
    false,
  )
  expect(screen.getByText('Raised by 4 papers, 2020–2023 · 4 quotes')).toBeTruthy()
  // Every quote is on the page, scrolling inside its same-sized card.
  const quotes = screen.getByRole('generic', { name: 'Quotes raising criticism 1' })
  expect(quotes.querySelectorAll('blockquote')).toHaveLength(4)
  expect(screen.queryByRole('button', { name: /^Show \d+ more$/ })).toBeNull()
  expect(
    screen.getByText(
      'Read from 310 sentences that cite this paper. They come from the 200 most-cited papers to do so.',
    ),
  ).toBeTruthy()
})

it('says why there are no themes, and offers a retry on failure', async () => {
  const fetch = vi
    .spyOn(api, 'fetchCriticisms')
    .mockRejectedValueOnce(new Error('Semantic Scholar didn’t answer.'))
    .mockResolvedValueOnce({ ...CARD, themes: [], critiques: 0 })
  mount()
  await screen.findByText(/Semantic Scholar didn’t answer/)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findByText(/None of the 310 sentences from 200 citing papers criticises/)
  expect(fetch).toHaveBeenLastCalledWith(expect.anything(), true)
})

it('opens a citing paper in a new Exploration by its title, by arXiv id when it has one', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(CARD)
  const seed = vi.spyOn(api, 'fetchPaperDetail').mockRejectedValue(new Error('offline'))
  mount()
  fireEvent.click(await screen.findByRole('button', { name: 'Linformer' }))
  await waitFor(() => expect(seed).toHaveBeenCalledWith('2006.04768', 's2'))
})

it('describes each source and each empty card honestly', () => {
  expect(provenance({ ...CARD, source: 'live' })).toMatch(
    /the 200 most recent papers to do so: the recent conversation.*isn’t in the offline corpus/,
  )
  expect(emptyReason({ ...CARD, source: null, themes: [] })).toMatch(/doesn’t know this paper/)
  expect(emptyReason({ ...CARD, citers: 0, themes: [] })).toMatch(/No paper cited widely enough/)
})

it('shows a citing paper in the Citation Graph with a way back here, and keeps its place', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchGraph').mockRejectedValue(new Error('offline'))
  vi.spyOn(api, 'fetchGraphStream').mockRejectedValue(new Error('offline'))
  const store = mount()
  await screen.findByText('Linformer')
  const page = document.querySelector<HTMLElement>('.criticisms-page')!
  page.scrollTop = 320
  fireEvent.scroll(page)
  fireEvent.click(screen.getAllByRole('button', { name: 'Show in Citation Graph' })[0])
  const record = store.getState().explorations
  const thread = record.byId[record.activeId].threads.find((item) => item.id === 'attn')!
  expect(thread.returnTo).toEqual({ tool: 'reviews', from: 'graph' })
  expect(thread.tool).toBe('graph')

  // Back again: at the same place.
  cleanup()
  mount()
  await screen.findByText('Linformer')
  expect(document.querySelector<HTMLElement>('.criticisms-page')!.scrollTop).toBe(320)
})

it('trades the ↑ to the cards for Back to top once scrolled down', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(CARD)
  const store = mount()
  await screen.findByText('Linformer')
  expect(screen.queryByRole('button', { name: 'Back to top' })).toBeNull()
  const page = document.querySelector<HTMLElement>('.criticisms-page')!
  page.scrollTop = 600
  fireEvent.scroll(page)
  fireEvent.click(await screen.findByRole('button', { name: 'Back to top' }))
  expect(page.scrollTop).toBe(0)
  fireEvent.scroll(page)
  fireEvent.click(await screen.findByRole('button', { name: 'Back to this paper’s cards' }))
  const record = store.getState().explorations
  expect(record.byId[record.activeId].threads.find((item) => item.id === 'attn')!.tool).toBe(
    'cards',
  )
})

it('gives every paper its title, Abstract and PDF links, and the Citation Graph', async () => {
  const linformer = {
    ...citer('CorpusId:2', 'Linformer', '2006.04768'),
    url: 'https://arxiv.org/abs/2006.04768',
  }
  const [theme] = CARD.themes
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue({
    ...CARD,
    themes: [
      { ...theme, quotes: [{ ...theme.quotes[0], paper: linformer }, ...theme.quotes.slice(1)] },
    ],
  })
  mount()
  await screen.findByRole('button', { name: 'Linformer' })
  // Linformer is on arXiv: its links are arXiv's.
  expect(screen.getByRole('link', { name: /Abstract/ }).getAttribute('href')).toBe(
    'https://arxiv.org/abs/2006.04768',
  )
  expect(screen.getByRole('link', { name: /PDF/ }).getAttribute('href')).toBe(
    'https://arxiv.org/pdf/2006.04768',
  )
  // One per paper: all four quotes are on the page, each with the Reader too.
  expect(screen.getAllByRole('button', { name: 'Show in Citation Graph' })).toHaveLength(4)
  expect(screen.getAllByRole('button', { name: 'Open in Reader' })).toHaveLength(4)
})

it('opens a quoting paper’s Reader at its quote, here (v9.106.0)', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(CARD)
  vi.spyOn(api, 'fetchPaperDetail').mockImplementation(async (seed: string) => ({
    id: `s2-${seed}`,
    title: 'Linformer',
    arxiv_id: seed,
    year: 2020,
    citation_count: 1,
    url: null,
  }))
  const store = mount()
  await screen.findByText('Linformer')
  const [first] = screen.getAllByRole('button', { name: 'Open in Reader' })
  expect(first.getAttribute('title')).toBe('Open this paper in the Reader, at this quote, lit')
  fireEvent.click(first)
  // Linformer's own thread, in this exploration, on its Reader (by its
  // arXiv id, which opens under any provider).
  await waitFor(() => {
    const record = store.getState().explorations
    const active = record.byId[record.activeId]
    const opened = active.threads.find((item) => item.id === active.activeThreadId)!
    expect(opened.identity).toBe('s2:s2-2006.04768')
    expect(opened.tool).toBe('reader')
  })
})

it('pairs a criticism with every way it was addressed', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(ADDRESSED)
  mount()
  await screen.findByText('2 ways it was addressed')
  expect(screen.getByRole('heading', { name: 'Exact attention in on-chip tiles' })).toBeTruthy()
  expect(screen.getByText('Tied to particular GPUs.')).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'A low-rank projection' })).toBeTruthy()
  // A way with no trade-off a source states shows none.
  expect(screen.getAllByText('Trade-off:')).toHaveLength(1)
  // The second criticism nobody addressed.
  expect(document.querySelector('#criticism-2 .criticism-open')!.textContent).toMatch(
    /^Not yet addressed/,
  )
})

it('quotes the abstract under a way, as a quote sits on the problem’s side (v10.20.0)', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(ADDRESSED)
  mount()
  await screen.findByText('2 ways it was addressed')
  const [flash, linformer] = document.querySelectorAll('#criticism-1 .criticism-way')
  // Its words under the bar, its paper beneath them, Open in Reader at them.
  const quote = flash.querySelector('.criticism-way-quote')!
  expect(quote.querySelector('blockquote')!.textContent).toBe(
    '“We compute exact attention in tiles that fit on-chip.”',
  )
  expect(within(quote as HTMLElement).getByText('FlashAttention')).toBeTruthy()
  expect(
    within(quote as HTMLElement)
      .getByRole('button', { name: 'Open in Reader' })
      .getAttribute('title'),
  ).toBe('Open this paper in the Reader, at this quote, lit')
  // A way whose quote didn't check out keeps its paper line alone.
  expect(linformer.querySelector('.criticism-way-quote')).toBeNull()
  expect(within(linformer as HTMLElement).getByText('Linformer')).toBeTruthy()
})

it('folds the timeline under the briefing, its rows opening a criticism in full (v10.20.0)', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(ADDRESSED)
  mount()
  await screen.findByText('2 ways it was addressed')
  const panel = document.querySelector<HTMLElement>('[data-tour="criticisms-timeline"]')!
  // Folded at first: its bar says what it holds.
  const toggle = within(panel).getByRole('button', { name: /Timeline/ })
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(panel.textContent).toMatch(/When each of the 2 criticisms were raised and addressed/)
  expect(panel.querySelector('.criticisms-chart')).toBeNull()
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  const lanes = panel.querySelectorAll('.chart-lane')
  expect(lanes).toHaveLength(2)
  expect(lanes[0].textContent).toMatch(/2 ways addressed/)
  expect(lanes[1].textContent).toMatch(/not yet addressed/)
  // A row opens its criticism in full, as a briefing's citation does.
  fireEvent.click(lanes[1])
  expect(screen.getByRole('dialog', { name: /Criticism 2:/ })).toBeTruthy()
})

it('opens a criticism in the full view from a click on its cards, and closes it', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(ADDRESSED)
  mount()
  await screen.findAllByText('Linformer')
  const pair = document.getElementById('criticism-1')!
  // A link or button on a card does its own thing, not the view.
  fireEvent.click(within(pair).getAllByRole('button', { name: 'Show in Citation Graph' })[0])
  expect(screen.queryByRole('dialog')).toBeNull()
  // Anywhere else on either card opens it, the pair left as a gap.
  fireEvent.click(pair.querySelector('.criticism-ways .criticism-way-how')!)
  const view = screen.getByRole('dialog', { name: /Criticism 1:/ })
  expect(pair.classList.contains('away')).toBe(true)
  // Everything shows: the summary and every quote and way.
  expect(within(view).getByText(ADDRESSED.themes[0].summary)).toBeTruthy()
  expect(view.querySelectorAll('.criticism-way')).toHaveLength(ADDRESSED.themes[0].ways.length)
  // Esc closes it (nothing to fly back in jsdom, so at once).
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(pair.classList.contains('away')).toBe(false)
  // So does the corner mark's way in and a click on the dark around it.
  fireEvent.click(within(pair).getByRole('button', { name: 'Open criticism 1 in full' }))
  fireEvent.click(document.querySelector('.full-view-stage')!)
  expect(screen.queryByRole('dialog')).toBeNull()
  // And the ×.
  fireEvent.click(within(pair).getByRole('button', { name: 'Open criticism 1 in full' }))
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('writes a briefing on the word, its citations opening their criticism in full', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(ADDRESSED)
  const brief = vi.spyOn(api, 'fetchCriticismsBriefing').mockResolvedValue({
    summary: 'Cost leads the critique [1].\n\nLength stays open [2].',
    cited: [1, 2],
    read: 2,
  })
  mount()
  await screen.findAllByText('Linformer')
  // Nothing is written until asked.
  expect(brief).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Write briefing' }))
  expect(await screen.findByText(/Cost leads the critique/)).toBeTruthy()
  expect(brief).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'CorpusId:1' }),
    false,
    expect.any(Function),
    expect.any(AbortSignal),
  )
  expect(screen.getByText('from 2 criticisms')).toBeTruthy()
  expect(screen.getByText(/Length stays open/)).toBeTruthy()
  // A citation opens its criticism in full.
  const cite = screen.getByRole('button', { name: '2' })
  expect(cite.getAttribute('title')).toBe(
    '2. Positional encodings don’t extrapolate: open it in full',
  )
  fireEvent.click(cite)
  expect(screen.getByRole('dialog', { name: /Criticism 2:/ })).toBeTruthy()
  fireEvent.keyDown(window, { key: 'Escape' })
  // The fold hides the body; Write again stays.
  fireEvent.click(screen.getByRole('button', { name: 'Fold the briefing' }))
  expect(screen.queryByText(/Cost leads the critique/)).toBeNull()
  expect(screen.getByRole('button', { name: 'Write again' })).toBeTruthy()
})

it('streams the briefing, numbers plain until it ends', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(ADDRESSED)
  let finish: (value: api.CriticismsBriefing) => void = () => {}
  vi.spyOn(api, 'fetchCriticismsBriefing').mockImplementation((_paper, _fresh, onSummary) => {
    onSummary?.('Cost leads [1]')
    return new Promise((resolve) => (finish = resolve))
  })
  mount()
  await screen.findAllByText('Linformer')
  fireEvent.click(screen.getByRole('button', { name: 'Write briefing' }))
  expect(await screen.findByText(/Cost leads/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: '1' })).toBeNull()
  expect(screen.getByText(/Writing/)).toBeTruthy()
  finish({ summary: 'Cost leads [1].', cited: [1], read: 2 })
  expect(await screen.findByRole('button', { name: '1' })).toBeTruthy()
  expect(screen.queryByText(/Writing/)).toBeNull()
})

it('shows a briefing the server kept, without writing one', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(ADDRESSED)
  vi.spyOn(api, 'peekCriticismsBriefing').mockResolvedValue({
    summary: 'Kept [1].',
    cited: [1],
    read: 2,
  })
  const write = vi.spyOn(api, 'fetchCriticismsBriefing')
  mount()
  expect(await screen.findByText(/Kept/)).toBeTruthy()
  expect(write).not.toHaveBeenCalled()
})

/** A card of seven criticisms, the odd ones addressed: two pages at five. */
const SEVEN: CriticismsCard = {
  ...CARD,
  themes: Array.from({ length: 7 }, (_, index) => ({
    name: `Criticism ${index + 1}`,
    summary: `Summary ${index + 1}.`,
    papers: 1,
    quotes: [
      { text: `Quote ${index + 1}.`, paper: citer(`CorpusId:${index + 10}`, `Paper ${index + 1}`) },
    ],
    ways:
      index % 2 === 0
        ? [
            {
              approach: `Way ${index + 1}`,
              how: 'How.',
              tradeoff: null,
              quote: null,
              paper: citer('CorpusId:9', 'W'),
            },
          ]
        : [],
  })),
}

/** The criticisms on the page, by name.
 * @returns Their names.
 */
function pairNames(): string[] {
  return Array.from(document.querySelectorAll('.criticisms-list .criticism-problem h2')).map(
    (heading) => heading.textContent!.replace(/^\d+/, ''),
  )
}

it('pages the criticisms, five at a time, with the shared pager', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(SEVEN)
  mount()
  await screen.findByText('1–5 of 7 criticisms')
  expect(pairNames()).toEqual([
    'Criticism 1',
    'Criticism 2',
    'Criticism 3',
    'Criticism 4',
    'Criticism 5',
  ])
  expect(screen.getByRole('button', { name: 'Previous page' })).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  expect(pairNames()).toEqual(['Criticism 6', 'Criticism 7'])
  expect(screen.getByText('6–7 of 7 criticisms')).toBeTruthy()
  // Numbers stay the card's, whatever the page.
  expect(document.getElementById('criticism-7')).toBeTruthy()
  // A filter starts at its first page.
  fireEvent.click(screen.getByRole('button', { name: 'Addressed 4' }))
  expect(pairNames()).toEqual(['Criticism 1', 'Criticism 3', 'Criticism 5', 'Criticism 7'])
  expect(screen.getByText('1–4 of 4 criticisms')).toBeTruthy()
  // Per page.
  fireEvent.click(screen.getByRole('button', { name: 'All 7' }))
  fireEvent.change(screen.getByRole('combobox', { name: 'Per page' }), { target: { value: '3' } })
  expect(pairNames()).toEqual(['Criticism 1', 'Criticism 2', 'Criticism 3'])
  // The page box.
  const box = screen.getByRole('textbox', { name: 'Page' })
  fireEvent.change(box, { target: { value: '3' } })
  fireEvent.keyDown(box, { key: 'Enter' })
  expect(pairNames()).toEqual(['Criticism 7'])
})

it('goes to the page of a criticism the briefing cites, and opens it', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(SEVEN)
  vi.spyOn(api, 'peekCriticismsBriefing').mockResolvedValue({
    summary: 'The last stands open [7].',
    cited: [7],
    read: 7,
  })
  mount()
  fireEvent.click(await screen.findByRole('button', { name: '7' }))
  expect(pairNames()).toEqual(['Criticism 6', 'Criticism 7'])
  expect(screen.getByRole('dialog', { name: /Criticism 7:/ })).toBeTruthy()
})

it('filters to the criticisms addressed or not', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(ADDRESSED)
  mount()
  await screen.findByRole('heading', { name: '2Positional encodings don’t extrapolate' })
  fireEvent.click(screen.getByRole('button', { name: 'Addressed 1' }))
  expect(
    screen.queryByRole('heading', { name: '2Positional encodings don’t extrapolate' }),
  ).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Not yet addressed 1' }))
  expect(
    screen.queryByRole('heading', { name: '1Cost grows quadratically with length' }),
  ).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'All 2' }))
  expect(
    screen.getByRole('heading', { name: '1Cost grows quadratically with length' }),
  ).toBeTruthy()
})

it('draws no filters for an empty card', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue({ ...CARD, themes: [], critiques: 0 })
  mount()
  await screen.findByText(/None of the 310 sentences/)
  expect(screen.queryByRole('button', { name: /^All/ })).toBeNull()
})

it('opens at the criticism a Reader note asked for, with the way back to reading', async () => {
  vi.spyOn(api, 'fetchCriticisms').mockResolvedValue(CARD)
  const scrollTo = vi.fn()
  Element.prototype.scrollTo = scrollTo as unknown as typeof Element.prototype.scrollTo
  focusCriticism('CorpusId:1', 1)
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  const thread = { ...THREAD, returnTo: { tool: 'reader' as const, from: 'reviews' as const } }
  const record = newExploration('saved')
  record.threads.push(thread)
  record.activeThreadId = thread.id
  store.dispatch(explorationOpened(record))
  render(
    <Provider store={store}>
      <Criticisms thread={thread} />
    </Provider>,
  )
  await screen.findByRole('heading', { name: '1Cost grows quadratically with length' })
  await waitFor(() => expect(scrollTo).toHaveBeenCalled())
  expect(document.getElementById('criticism-1')!.classList.contains('lit')).toBe(true)
  // The way back takes the ↑'s place, and goes back to the paper.
  fireEvent.click(screen.getByRole('button', { name: 'Back to reading' }))
  const saved = store.getState().explorations
  await waitFor(() =>
    expect(saved.byId[saved.activeId].threads.find((item) => item.id === 'attn')!.tool).toBe(
      'reader',
    ),
  )
})
