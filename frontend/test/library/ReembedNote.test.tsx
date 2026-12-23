// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The re-embed notice (Settings → Library since v10.0.0, the Library modal's
 * before) and the Add dialog's word on why nothing can be added: the
 * modal's tests, moved with what they test.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { Source } from '../../src/api'
import AddSourceDialog from '../../src/library/AddSourceDialog'
import ReembedNote from '../../src/library/ReembedNote'
import library, { loadLibrary } from '../../src/store/library'

const BOOK: Source = {
  id: 'book1',
  title: 'Deep Learning',
  kind: 'pdf',
  origin: null,
  pages: 10,
  n_chunks: 20,
  created_at: '2026-12-04',
  paper: null,
}
const STALE = {
  model: 'sentence-transformers/all-MiniLM-L6-v2',
  dim: 384,
  current: 'BAAI/bge-small-en-v1.5',
  stale: true,
  passages: 4695,
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/**
 * Render inside a store whose library has loaded `response`.
 *
 * @param node What to render.
 * @param response The library's listing.
 * @returns The store.
 */
async function mount(node: ReactNode, response: api.SourcesResponse) {
  vi.spyOn(api, 'listSources').mockResolvedValue(response)
  const store = configureStore({ reducer: { library } })
  await store.dispatch(loadLibrary())
  render(<Provider store={store}>{node}</Provider>)
  return store
}

const STALE_LIBRARY = {
  available: true,
  sources: [BOOK],
  default_chunking: null,
  max_tokens: 254,
  embedding: STALE,
} as api.SourcesResponse

it('says a library from another model needs re-embedding', async () => {
  await mount(<ReembedNote />, STALE_LIBRARY)
  expect(screen.getByText(/search there goes by keywords only/)).toBeTruthy()
  expect(screen.getByText('BAAI/bge-small-en-v1.5')).toBeTruthy()
})

it('shows nothing while the library is current', async () => {
  await mount(<ReembedNote />, { available: true, sources: [BOOK] })
  expect(screen.queryByRole('button', { name: /Re-embed/ })).toBeNull()
})

it('re-embeds the library and reloads it', async () => {
  const reembed = vi.spyOn(api, 'reembedLibrary').mockImplementation(async (onProgress) => {
    onProgress?.({ done: 4695, total: 4695 })
    return { ...STALE, model: STALE.current, stale: false }
  })
  await mount(<ReembedNote />, STALE_LIBRARY)
  const calls = vi.mocked(api.listSources).mock.calls.length
  fireEvent.click(screen.getByRole('button', { name: 'Re-embed 4,695 passages' }))
  await waitFor(() => expect(vi.mocked(api.listSources).mock.calls.length).toBeGreaterThan(calls))
  expect(reembed).toHaveBeenCalledTimes(1)
})

it('shows a failed re-embed’s message under the notice', async () => {
  vi.spyOn(api, 'reembedLibrary').mockRejectedValue(new Error('Embedding model unavailable.'))
  await mount(<ReembedNote />, STALE_LIBRARY)
  fireEvent.click(screen.getByRole('button', { name: 'Re-embed 4,695 passages' }))
  expect(await screen.findByText('Embedding model unavailable.')).toBeTruthy()
})

it('cancels a running re-embed without calling it a failure', async () => {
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
  await mount(<ReembedNote />, STALE_LIBRARY)
  fireEvent.click(screen.getByRole('button', { name: 'Re-embed 4,695 passages' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
  expect(cancel).toHaveBeenCalledTimes(1)
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull())
  expect(screen.queryByText(/Re-embedding cancelled/)).toBeNull() // not shown as a failure
  // The notice stays, so it can be started again.
  expect(screen.getByRole('button', { name: 'Re-embed 4,695 passages' })).toBeTruthy()
})

it('the Add dialog names the missing add-on and how to install it', async () => {
  await mount(<AddSourceDialog open onClose={() => {}} />, {
    available: false,
    unavailable: 'extra',
    sources: [BOOK],
  } as never)
  expect(screen.getByText(/pip install 'curious-astronaut\[sources\]'/)).toBeTruthy()
  expect(screen.queryByText(/embedding model/)).toBeNull()
})

it('the Add dialog points at the Settings switch when semantic search is off', async () => {
  await mount(<AddSourceDialog open onClose={() => {}} />, {
    available: false,
    unavailable: 'disabled',
    sources: [BOOK],
  } as never)
  expect(screen.getByText(/Semantic search is off/)).toBeTruthy()
})

it('the Add dialog blames the model when it didn’t load, naming it', async () => {
  await mount(<AddSourceDialog open onClose={() => {}} />, {
    available: false,
    unavailable: 'model',
    sources: [BOOK],
    embedding: { model: null, dim: null, current: 'all-MiniLM-L6-v2', stale: false, passages: 0 },
  } as never)
  expect(screen.getByText('all-MiniLM-L6-v2')).toBeTruthy()
  expect(screen.getByText(/didn’t load/)).toBeTruthy()
})
