// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A paper thread's card home — header, its four tool cards and the Skylab doorway,
 *   and the one-time paper fetch — and a library source's (2026-12-22): its title and counts, its
 *   cards, and its ✕.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { setOpening } from '../../src/skylab/readerTrip'
import { configureStore } from '@reduxjs/toolkit'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import ToolCards from '../../src/tools/ToolCards'
import workspace from '../../src/store/workspace'
import transcript from '../../src/store/transcript'
import explorations, {
  explorationOpened,
  newExploration,
  newSourceThread,
  sourceThreadOf,
  type ExplorationRecord,
  type ThreadRecord,
} from '../../src/store/explorations'
import library, { loadLibrary } from '../../src/store/library'
import * as api from '../../src/api'
import { forgetBusy, markBusy } from '../../src/tools/busy'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  forgetBusy()
})

/** A paper thread, optionally already carrying its hydrated paper.
 * @param paper Whether the thread already holds its paper.
 * @returns The thread record.
 */
function paperThread(paper: boolean): ThreadRecord {
  return {
    id: 'dqn',
    title: 'DQN',
    identity: 's2:DQN',
    tool: 'cards',
    paper: paper
      ? {
          id: 'DQN',
          arxiv_id: '1312.5602',
          title: 'Playing Atari with Deep Reinforcement Learning',
          authors: 'Mnih, Kavukcuoglu, Silver',
          year: 2013,
          citation_count: 1,
          url: null,
          tldr: 'Q-learning from pixels.',
        }
      : undefined,
    data: {
      chat: [],
      layout: 'timeline',
      provider: 's2',
      graph_ref: { seed: { id: 'DQN', title: 'DQN' }, seed_ref: '1312.5602' },
    },
  }
}

/** Mount the card home over a store holding the thread.
 * @param thread The thread to show.
 * @returns The store and the onOpen spy.
 */
function mount(thread: ThreadRecord) {
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  const record = newExploration('saved')
  record.threads.push(thread)
  record.activeThreadId = thread.id
  store.dispatch(explorationOpened(record))
  const onOpen = vi.fn()
  render(
    <Provider store={store}>
      <ToolCards thread={thread} onOpen={onOpen} />
    </Provider>,
  )
  return { store, onOpen }
}

/**
 * An exploration holding a source (v10.7.0, in place of its own space).
 *
 * @param source The source.
 * @returns The exploration.
 */
function holding(source: { id: string; title: string }): ExplorationRecord {
  const record = newExploration()
  return { ...record, threads: [...record.threads, newSourceThread(source)] }
}

it('heads the page with the paper and opens the graph card', () => {
  const fetch = vi.spyOn(api, 'fetchPaperDetail')
  const { onOpen } = mount(paperThread(true))
  expect(screen.getByRole('heading', { name: /Playing Atari/ })).toBeTruthy()
  expect(screen.getByText('Mnih, Kavukcuoglu, Silver')).toBeTruthy()
  expect(screen.getByText(/· 2013/)).toBeTruthy()
  expect(screen.getByText('Q-learning from pixels.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Citation Graph/ }))
  expect(onOpen).toHaveBeenCalledWith('graph')
  expect(fetch).not.toHaveBeenCalled()
})

it('links the paper’s abstract and its arXiv PDF, as the detail panel does (v9.24.0)', () => {
  const thread = paperThread(true)
  thread.paper = { ...thread.paper!, url: 'https://arxiv.org/abs/1312.5602' }
  mount(thread)
  expect(screen.getByRole('link', { name: 'Abstract ↗' }).getAttribute('href')).toBe(
    'https://arxiv.org/abs/1312.5602',
  )
  expect(screen.getByRole('link', { name: 'PDF ↗' }).getAttribute('href')).toBe(
    'https://arxiv.org/pdf/1312.5602',
  )
})

it('links a non-arXiv paper’s free PDF, or only its abstract when it has none', () => {
  const thread = paperThread(true)
  thread.paper = {
    ...thread.paper!,
    arxiv_id: null,
    url: 'https://doi.org/10.1038/nature14236',
    oa_pdf: 'https://example.org/dqn.pdf',
  }
  mount(thread)
  expect(screen.getByRole('link', { name: 'PDF ↗' }).getAttribute('href')).toBe(
    'https://example.org/dqn.pdf',
  )
  cleanup()
  // A fresh record: the store froze the first one.
  mount({ ...thread, paper: { ...thread.paper, oa_pdf: null } })
  expect(screen.getByRole('link', { name: 'Abstract ↗' })).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'PDF ↗' })).toBeNull()
})

it('opens the Knowledge Graph card', () => {
  const { onOpen } = mount(paperThread(true))
  fireEvent.click(screen.getByRole('button', { name: /Knowledge Graph/ }))
  expect(onOpen).toHaveBeenCalledWith('knowledge')
  expect(screen.queryByText('Coming soon')).toBeNull()
})

it('opens the Reader card', () => {
  const { onOpen } = mount(paperThread(true))
  fireEvent.click(screen.getByRole('button', { name: /Reader/ }))
  expect(onOpen).toHaveBeenCalledWith('reader')
})

it('opens the Criticisms card', () => {
  const { onOpen } = mount(paperThread(true))
  fireEvent.click(screen.getByRole('button', { name: /Criticisms/ }))
  expect(onOpen).toHaveBeenCalledWith('reviews')
})

it('shows the Skylab card only with a way to open Skylab, and opens it', () => {
  mount(paperThread(true))
  expect(screen.queryByRole('button', { name: /Skylab/ })).toBeNull()
  cleanup()

  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  const record = newExploration('saved')
  const thread = paperThread(true)
  record.threads.push(thread)
  record.activeThreadId = thread.id
  store.dispatch(explorationOpened(record))
  const onOpen = vi.fn()
  const onOpenSkylab = vi.fn()
  render(
    <Provider store={store}>
      <ToolCards thread={thread} onOpen={onOpen} onOpenSkylab={onOpenSkylab} />
    </Provider>,
  )
  fireEvent.click(screen.getByRole('button', { name: /Skylab/ }))
  expect(onOpenSkylab).toHaveBeenCalledTimes(1)
  // A doorway, not a tool: the thread stays where it is.
  expect(onOpen).not.toHaveBeenCalled()
})

it('shows the Skylab card opening the Reader while a place link opens its paper', () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  const record = newExploration('saved')
  const thread = paperThread(true)
  record.threads.push(thread)
  record.activeThreadId = thread.id
  store.dispatch(explorationOpened(record))
  render(
    <Provider store={store}>
      <ToolCards thread={thread} onOpen={() => {}} onOpenSkylab={() => {}} />
    </Provider>,
  )
  act(() => setOpening('Playing Atari'))
  expect(
    screen.getByRole('status', { name: 'Skylab: opening Playing Atari in the Reader' }).textContent,
  ).toBe('Opening the Reader…')
  act(() => setOpening(null))
  expect(screen.queryByRole('status', { name: /Skylab: opening/ })).toBeNull()
})

it('fetches a missing paper once and keeps it on the thread', async () => {
  const fetch = vi.spyOn(api, 'fetchPaperDetail').mockResolvedValue({
    id: 'DQN',
    arxiv_id: '1312.5602',
    title: 'Playing Atari with Deep Reinforcement Learning',
    year: 2013,
    citation_count: 1,
    url: null,
  })
  const { store } = mount(paperThread(false))
  // The thread's own title heads the page until the lookup lands.
  expect(screen.getByRole('heading', { name: 'DQN' })).toBeTruthy()
  expect(fetch).toHaveBeenCalledWith('1312.5602', 's2')
  await waitFor(() => {
    const record = store.getState().explorations.byId.saved
    expect(record.threads.find((thread) => thread.id === 'dqn')?.paper?.year).toBe(2013)
  })
})

/** The cards' spinners, by card title. */
const spinning = () =>
  screen.queryAllByRole('status').map((spinner) => spinner.getAttribute('aria-label'))

it('spins a card while its tool works in the background, and stops when it ends', async () => {
  const { store } = mount(paperThread(true))
  expect(spinning()).toEqual([])
  // A lesson for this thread, and Criticisms gathering for this paper.
  const lesson = markBusy('knowledge:dqn:concept-1')
  const gather = markBusy('reviews:DQN:')
  const read = markBusy('reader:1312.5602:')
  await waitFor(() =>
    expect(spinning()).toEqual([
      'Knowledge Graph: still working',
      'Reader: still working',
      'Criticisms: still working',
    ]),
  )
  for (const word of ['Teaching', 'Reading', 'Reviewing'])
    expect(screen.getByText(word)).toBeTruthy()
  lesson()
  gather()
  read()
  await waitFor(() => expect(spinning()).toEqual([]))
  // The graph's build, left running.
  store.dispatch({ type: 'workspace/loadGraph/pending', meta: { requestId: 'build', arg: {} } })
  await waitFor(() => expect(spinning()).toEqual(['Citation Graph: still working']))
})

it("doesn't spin for another thread's or another paper's work", () => {
  mount(paperThread(true))
  markBusy('knowledge:dqn-2:concept-1')
  markBusy('reviews:DQN2:')
  expect(spinning()).toEqual([])
})

it('spins the Skylab card while a notebook in this paper’s folder runs, not another paper’s', async () => {
  // The paper each running notebook's folder belongs to (`paperOfFile`).
  vi.spyOn(api, 'fetchSkylabPaper').mockImplementation(async (path) =>
    path.startsWith('RL/DQN/')
      ? { id: 'DQN', ref: '1312.5602', title: 'DQN' }
      : { id: 'PPO', ref: 'ppo', title: 'PPO' },
  )
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  const thread = paperThread(true)
  render(
    <Provider store={store}>
      <ToolCards thread={thread} onOpen={vi.fn()} onOpenSkylab={vi.fn()} />
    </Provider>,
  )
  const running = () =>
    screen.queryByRole('status', { name: 'Skylab: a notebook is still running' })
  let release = () => {}
  act(() => {
    release = markBusy('skylab:RL/PPO/try.ipynb')
  })
  await act(async () => {})
  expect(running()).toBeNull()
  let ours = () => {}
  act(() => {
    ours = markBusy('skylab:RL/DQN/dqn.ipynb')
  })
  await waitFor(() => expect(running()).toBeTruthy())
  act(() => ours())
  await waitFor(() => expect(running()).toBeNull())
  release()
})

it('greys the cards that need an AI model, and keeps the rest open (v9.45.0)', async () => {
  const readiness = await import('../../src/setup/readiness')
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        agents: { researcher: false, lecturer: false, summarizer: false, tutor: false },
        data: { s2: false, openalex: false },
      }),
    ),
  )
  await readiness.refreshReadiness()
  try {
    const { onOpen } = mount(paperThread(true))
    const knowledge = screen.getByRole('button', { name: /Knowledge Graph/ })
    expect(knowledge.getAttribute('aria-disabled')).toBe('true')
    expect(knowledge.title).toContain('Settings → Agents → Model Providers')
    fireEvent.click(knowledge)
    fireEvent.click(screen.getByRole('button', { name: /Criticisms/ }))
    expect(onOpen).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Reader/ }))
    expect(onOpen).toHaveBeenCalledWith('reader')
  } finally {
    vi.unstubAllGlobals()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 500 })),
    )
    await readiness.refreshReadiness() // back to unknown, which reads as ready
    vi.unstubAllGlobals()
  }
})

it('heads a library source’s home with its title and counts, and only its cards', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({
    available: true,
    sources: [
      {
        id: 'book1',
        title: 'Sutton & Barto',
        kind: 'pdf',
        origin: 'sutton.pdf',
        pages: 548,
        n_chunks: 1200,
        created_at: '2026-12-04',
        paper: { ref: '1312.5602', title: 'DQN' },
        chunking: null,
      },
    ],
    default_chunking: null,
    max_tokens: 254,
  })
  const fetch = vi.spyOn(api, 'fetchPaperDetail')
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  await store.dispatch(loadLibrary())
  const space = holding({ id: 'book1', title: 'Sutton & Barto' })
  store.dispatch(explorationOpened(space))
  const thread = sourceThreadOf(space, 'book1')!
  const onOpen = vi.fn()
  const onOpenSkylab = vi.fn()
  render(
    <Provider store={store}>
      <ToolCards thread={thread} onOpen={onOpen} onOpenSkylab={onOpenSkylab} />
    </Provider>,
  )
  expect(screen.getByRole('heading', { name: 'Sutton & Barto' })).toBeTruthy()
  expect(screen.getByText('548 pages · 1200 passages · for “DQN”')).toBeTruthy()
  // No paper to look up.
  expect(fetch).not.toHaveBeenCalled()
  const titles = Array.from(document.querySelectorAll('.tool-card-title')).map(
    (title) => title.textContent,
  )
  expect(titles).toEqual(['Knowledge Graph', 'Reader', 'Skylab'])
  // All three work on a source since 2026-12-22: Skylab at its folder.
  fireEvent.click(screen.getByRole('button', { name: /Skylab/ }))
  expect(onOpenSkylab).toHaveBeenCalledTimes(1)
  expect(screen.getByText(/notebooks on this source/)).toBeTruthy()
  expect(screen.getByText(/the ideas this source rests on/)).toBeTruthy()
  expect(screen.getByText(/The PDF itself, page by page/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Reader/ }))
  expect(onOpen).toHaveBeenCalledWith('reader')
  fireEvent.click(screen.getByRole('button', { name: /Knowledge Graph/ }))
  expect(onOpen).toHaveBeenCalledWith('knowledge')
  // A source is a place on the rail now (v10.0.0): no ✕ on its home.
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
})
