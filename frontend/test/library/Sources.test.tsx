// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Library modal's Open (v9.31.0) — a PDF attached to a paper opens that paper's
 *   Reader, any other PDF the library's viewer, a web page a new tab — and the attached tag.
 *   And (v9.37.0) the notice for a library embedded by another model, and its Re-embed.
 *   And (v9.57.4) no "No sources yet." under files still on their way in.
 *   And (v9.64.0) a whole-book figure scan's progress on its row, kept moving while it runs.
 *   And (v9.66.0) Cancel on an arriving file: it goes, or says it came too late.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { Source } from '../../src/api'
import Sources from '../../src/library/Sources'
import { SOURCE_OPEN_EVENT, type SourceOpen } from '../../src/library/viewerRequest'
import explorations from '../../src/store/explorations'
import highlight from '../../src/store/highlight'
import library from '../../src/store/library'
import transcript from '../../src/store/transcript'
import workspace from '../../src/store/workspace'

const BASE = { origin: null, pages: 10, n_chunks: 20, created_at: '2026-12-04', paper: null }
const BOOK: Source = { ...BASE, id: 'book1', title: 'Deep Learning', kind: 'pdf' }
const ATTACHED: Source = {
  ...BASE,
  id: 'att1',
  title: 'paywalled',
  kind: 'pdf',
  paper: { ref: 'W42', title: 'The Paywalled Paper' },
}
const PAGE: Source = {
  ...BASE,
  id: 'web1',
  title: 'A blog post',
  kind: 'url',
  origin: 'https://example.com/post',
  pages: null,
}

beforeEach(() => {
  vi.spyOn(api, 'listSources').mockResolvedValue({
    available: true,
    sources: [BOOK, ATTACHED, PAGE],
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/**
 * Render the open modal over a store.
 *
 * @returns Its close callback.
 */
async function mount() {
  const store = configureStore({
    reducer: { workspace, transcript, highlight, library, explorations },
  })
  const onClose = vi.fn()
  render(
    <Provider store={store}>
      <Sources open onClose={onClose} />
    </Provider>,
  )
  await screen.findByText(/Deep Learning/)
  return onClose
}

it('opens a standalone PDF in the library’s viewer, closing the modal', async () => {
  const onClose = await mount()
  const opened = vi.fn()
  window.addEventListener(SOURCE_OPEN_EVENT, opened)
  fireEvent.click(screen.getByRole('button', { name: 'Open Deep Learning' }))
  window.removeEventListener(SOURCE_OPEN_EVENT, opened)
  expect(onClose).toHaveBeenCalled()
  expect((opened.mock.calls[0][0] as CustomEvent<SourceOpen>).detail.sourceId).toBe('book1')
})

it('opens a PDF attached to a paper in the viewer too', async () => {
  await mount()
  expect(screen.getByText(/for “The Paywalled Paper”/)).toBeTruthy()
  const opened = vi.fn()
  window.addEventListener(SOURCE_OPEN_EVENT, opened)
  fireEvent.click(screen.getByRole('button', { name: 'Open paywalled' }))
  window.removeEventListener(SOURCE_OPEN_EVENT, opened)
  expect((opened.mock.calls[0][0] as CustomEvent<SourceOpen>).detail.sourceId).toBe('att1')
})

it('opens a web page in a new tab', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const onClose = await mount()
  fireEvent.click(screen.getByRole('button', { name: 'Open A blog post' }))
  expect(open).toHaveBeenCalledWith('https://example.com/post', '_blank', 'noreferrer')
  expect(onClose).not.toHaveBeenCalled()
})

const STALE = {
  model: 'sentence-transformers/all-MiniLM-L6-v2',
  dim: 384,
  current: 'BAAI/bge-small-en-v1.5',
  stale: true,
  passages: 4695,
}

it('says a library from another model needs re-embedding, and holds new uploads', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({
    available: true,
    sources: [BOOK],
    default_chunking: null,
    max_tokens: 254,
    embedding: STALE,
  })
  await mount()
  expect(screen.getByText(/search here goes by keywords only/)).toBeTruthy()
  expect(screen.getByText('BAAI/bge-small-en-v1.5')).toBeTruthy()
  // Nothing new goes in while the library holds another model's vectors.
  const upload = screen.getByRole('button', { name: /Upload/ }) as HTMLButtonElement
  expect(upload.disabled).toBe(true)
  expect((screen.getByRole('button', { name: 'Re-chunk' }) as HTMLButtonElement).disabled).toBe(
    true,
  )
})

it('re-embeds the library and reloads it', async () => {
  const listed = vi.spyOn(api, 'listSources').mockResolvedValue({
    available: true,
    sources: [BOOK],
    default_chunking: null,
    max_tokens: 254,
    embedding: STALE,
  })
  const reembed = vi.spyOn(api, 'reembedLibrary').mockImplementation(async (onProgress) => {
    onProgress?.({ done: 4695, total: 4695 })
    return { ...STALE, model: STALE.current, stale: false }
  })
  await mount()
  const calls = listed.mock.calls.length
  fireEvent.click(screen.getByRole('button', { name: 'Re-embed 4,695 passages' }))
  await waitFor(() => expect(listed.mock.calls.length).toBeGreaterThan(calls))
  expect(reembed).toHaveBeenCalledTimes(1)
})

it('shows a failed re-embed’s message under the notice', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({
    available: true,
    sources: [BOOK],
    default_chunking: null,
    max_tokens: 254,
    embedding: STALE,
  })
  vi.spyOn(api, 'reembedLibrary').mockRejectedValue(new Error('Embedding model unavailable.'))
  await mount()
  fireEvent.click(screen.getByRole('button', { name: 'Re-embed 4,695 passages' }))
  expect(await screen.findByText('Embedding model unavailable.')).toBeTruthy()
})

it('cancels a running re-embed without calling it a failure', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({
    available: true,
    sources: [BOOK],
    default_chunking: null,
    max_tokens: 254,
    embedding: STALE,
  })
  // The re-embed runs until cancelled, then its stream ends in an error.
  let stop: (error: Error) => void = () => {}
  vi.spyOn(api, 'reembedLibrary').mockImplementation(
    (onProgress) =>
      new Promise((_resolve, reject) => {
        onProgress?.({ done: 470, total: 4695 })
        stop = reject
      }),
  )
  const cancel = vi.spyOn(api, 'cancelReembed').mockImplementation(async () => {
    stop(new Error('Re-embedding cancelled — your library is as it was.'))
  })
  await mount()
  fireEvent.click(screen.getByRole('button', { name: 'Re-embed 4,695 passages' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
  expect(cancel).toHaveBeenCalledTimes(1)
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull())
  expect(screen.queryByText(/Re-embedding cancelled/)).toBeNull() // not shown as a failure
  // The notice stays, so it can be started again.
  expect(screen.getByRole('button', { name: 'Re-embed 4,695 passages' })).toBeTruthy()
})

it('names the missing add-on and how to install it', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({
    available: false,
    unavailable: 'extra',
    sources: [BOOK],
  } as never)
  await mount()
  expect(screen.getByText(/pip install 'curious-astronaut\[sources\]'/)).toBeTruthy()
  expect(screen.queryByText(/embedding model/)).toBeNull()
})

it('points at the Settings switch when semantic search is off', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({
    available: false,
    unavailable: 'disabled',
    sources: [BOOK],
  } as never)
  await mount()
  expect(screen.getByText(/Semantic search is off/)).toBeTruthy()
})

it('blames the model when it didn’t load, naming it', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({
    available: false,
    unavailable: 'model',
    sources: [BOOK],
    embedding: { model: null, dim: null, current: 'all-MiniLM-L6-v2', stale: false, passages: 0 },
  } as never)
  await mount()
  expect(screen.getByText('all-MiniLM-L6-v2')).toBeTruthy()
  expect(screen.getByText(/didn’t load/)).toBeTruthy()
})

it('says "No sources yet." only while nothing is on its way in', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({ available: true, sources: [] })
  // An upload that never finishes: the row stays "embedding".
  vi.spyOn(api, 'uploadSource').mockReturnValue(new Promise(() => {}))
  const store = configureStore({
    reducer: { workspace, transcript, highlight, library, explorations },
  })
  const { container } = render(
    <Provider store={store}>
      <Sources open onClose={vi.fn()} />
    </Provider>,
  )
  await screen.findByText('No sources yet.')
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  const book = new File(['%PDF'], 'bv_cvxbook.pdf', { type: 'application/pdf' })
  fireEvent.change(input, { target: { files: [book] } })
  await screen.findByText('bv_cvxbook.pdf')
  expect(screen.queryByText('No sources yet.')).toBeNull()
})

it('shows a whole-book figure scan on its row and keeps reloading until it ends', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    const list = vi
      .spyOn(api, 'listSources')
      .mockResolvedValueOnce({
        available: true,
        sources: [BOOK],
        figure_scans: { book1: { done: 8, total: 10 } },
      } as api.SourcesResponse)
      .mockResolvedValue({
        available: true,
        sources: [BOOK],
        figure_scans: {},
      } as api.SourcesResponse)
    await mount()
    expect(screen.getByText(/finding figures, 8 of 10 pages/)).toBeTruthy()
    await vi.advanceTimersByTimeAsync(3100)
    await waitFor(() => expect(screen.queryByText(/finding figures/)).toBeNull())
    const calls = list.mock.calls.length
    await vi.advanceTimersByTimeAsync(6500)
    expect(list.mock.calls.length).toBe(calls) // the scan ended: no more polling
  } finally {
    vi.useRealTimers()
  }
})

/**
 * Drop PDFs into an open, empty Library.
 *
 * @param names The files' names.
 */
async function dropFiles(names: string[]) {
  vi.spyOn(api, 'listSources').mockResolvedValue({ available: true, sources: [] })
  const store = configureStore({
    reducer: { workspace, transcript, highlight, library, explorations },
  })
  const { container } = render(
    <Provider store={store}>
      <Sources open onClose={vi.fn()} />
    </Provider>,
  )
  await screen.findByText('No sources yet.')
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  const files = names.map((name) => new File(['%PDF'], name, { type: 'application/pdf' }))
  fireEvent.change(input, { target: { files } })
  await screen.findByText(names[0])
}

it('cancels one arriving file by its id; the others go on', async () => {
  const cancel = vi.spyOn(api, 'cancelIngest').mockResolvedValue()
  const rejects: Record<string, (error: Error) => void> = {}
  const upload = vi.spyOn(api, 'uploadSource').mockImplementation(
    (file) =>
      new Promise((_resolve, reject) => {
        rejects[file.name] = reject
      }),
  )
  await dropFiles(['big.pdf', 'small.pdf'])
  fireEvent.click(screen.getByRole('button', { name: 'Cancel big.pdf' }))
  expect(await screen.findByText('cancelling…')).toBeTruthy()
  const bigId = upload.mock.calls.find((call) => call[0].name === 'big.pdf')?.[3]
  expect(bigId).toMatch(/^[a-z0-9]+$/)
  expect(cancel).toHaveBeenCalledWith(bigId)
  // Its stream ends in the server's "cancelled": the row goes, no failure shown.
  rejects['big.pdf'](new Error('Cancelled — nothing was added.'))
  await waitFor(() => expect(screen.queryByText('big.pdf')).toBeNull())
  expect(screen.queryByText(/failed/)).toBeNull()
  expect(screen.getByText('small.pdf')).toBeTruthy()
})

it('a file cancelled while it waits its turn never goes up', async () => {
  vi.spyOn(api, 'cancelIngest').mockResolvedValue()
  const upload = vi.spyOn(api, 'uploadSource').mockReturnValue(new Promise(() => {}))
  // Three go up at once; the fourth waits.
  await dropFiles(['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'])
  fireEvent.click(screen.getByRole('button', { name: 'Cancel d.pdf' }))
  expect(upload.mock.calls.map((call) => call[0].name)).toEqual(['a.pdf', 'b.pdf', 'c.pdf'])
})

it('says so when a cancel came too late and the file went in', async () => {
  vi.spyOn(api, 'cancelIngest').mockResolvedValue()
  let finish: (source: Source) => void = () => {}
  vi.spyOn(api, 'uploadSource').mockReturnValue(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  await dropFiles(['late.pdf'])
  fireEvent.click(screen.getByRole('button', { name: 'Cancel late.pdf' }))
  finish(BOOK)
  expect(await screen.findByText(/finished before it could stop/)).toBeTruthy()
  expect(screen.getByText('late.pdf')).toBeTruthy()
  // It stays until closed.
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss late.pdf' }))
  expect(screen.queryByText('late.pdf')).toBeNull()
})
