// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Library modal (v10.7.0; the rail's Library section in v10.0–v10.6,
 * whose tests most of these were): its rows re-chunk or remove a source,
 * its top adds files and pages that arrive as rows with their progress and
 * a ✕, it says when the library is stale, and picking for an exploration
 * its rows offer Add and what is uploaded joins the exploration.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider, useSelector } from 'react-redux'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { Source } from '../../src/api'
import LibraryModal, { type LibraryPick } from '../../src/library/LibraryModal'
import explorations, { explorationSourceIds } from '../../src/store/explorations'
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
const STALE = {
  model: 'sentence-transformers/all-MiniLM-L6-v2',
  dim: 384,
  current: 'BAAI/bge-small-en-v1.5',
  stale: true,
  passages: 4695,
}

beforeEach(() => {
  vi.spyOn(api, 'listSources').mockResolvedValue({ available: true, sources: [BOOK, ATTACHED] })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/**
 * Render the modal, open, in a fresh store, once its list has loaded.
 *
 * @param props What the shell passes it.
 * @param props.onRemoving Called before a source is removed.
 * @param props.onOpenSettings Open Settings at the Library.
 * @param props.pick Pick for the store's exploration.
 * @param waitFor What to wait for on screen first.
 * @returns The store.
 */
async function mount(
  props: {
    onRemoving?: (sourceId: string) => Promise<void>
    onOpenSettings?: () => void
    pick?: boolean
  } = {},
  waitFor: string | RegExp = 'Deep Learning',
) {
  const store = configureStore({
    reducer: { workspace, transcript, highlight, library, explorations },
  })
  /** The modal, picking for the store's exploration when asked. */
  function Shell() {
    // Subscribed, as App is, so a source added shows as held.
    const record = useSelector(
      (state: ReturnType<typeof store.getState>) =>
        state.explorations.byId[state.explorations.activeId],
    )
    const pickFor: LibraryPick | null = props.pick
      ? { id: record.id, title: 'Deep RL', held: explorationSourceIds(record) }
      : null
    return (
      <LibraryModal
        open
        pickFor={pickFor}
        onRemoving={props.onRemoving}
        onOpenSettings={props.onOpenSettings}
        onClose={() => {}}
      />
    )
  }
  const view = render(
    <Provider store={store}>
      <Shell />
    </Provider>,
  )
  await screen.findByText(waitFor, { exact: false })
  return { store, view }
}

it('lists each source with what it holds and which paper it’s for, and no Open', async () => {
  await mount()
  expect(screen.getByRole('dialog', { name: 'Your library' })).toBeTruthy()
  expect(screen.getAllByText(/10 pages · 20 passages/)).toHaveLength(2)
  expect(screen.getByText(/for “The Paywalled Paper”/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: /^Open/ })).toBeNull()
  expect(screen.queryByRole('button', { name: /^Add Deep Learning/ })).toBeNull()
})

it('removes a source, the shell told first', async () => {
  const order: string[] = []
  const removed = vi.spyOn(api, 'deleteSource').mockImplementation(async () => {
    order.push('delete')
    return true
  })
  const onRemoving = vi.fn(async () => {
    order.push('shell')
  })
  await mount({ onRemoving })
  fireEvent.click(screen.getByRole('button', { name: 'Remove Deep Learning' }))
  await waitFor(() => expect(removed).toHaveBeenCalledWith('book1'))
  expect(order).toEqual(['shell', 'delete'])
})

it('re-chunks a source in a form under its row, which closes once it’s done', async () => {
  const rechunk = vi.spyOn(api, 'rechunkSource').mockResolvedValue(BOOK)
  await mount()
  fireEvent.click(screen.getAllByRole('button', { name: 'Re-chunk' })[0])
  const form = document.querySelector('.source-row form') as HTMLFormElement
  fireEvent.click(form.querySelector('button[type="submit"]') as HTMLButtonElement)
  await waitFor(() => expect(rechunk).toHaveBeenCalled())
  await waitFor(() => expect(document.querySelector('.source-row form')).toBeNull())
})

it('a stale library points at Settings → Library, and holds Re-chunk and adding', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({
    available: true,
    sources: [BOOK],
    default_chunking: null,
    max_tokens: 254,
    embedding: STALE,
  })
  const onOpenSettings = vi.fn()
  await mount({ onOpenSettings })
  fireEvent.click(screen.getByRole('button', { name: 'Settings → Library' }))
  expect(onOpenSettings).toHaveBeenCalled()
  expect((screen.getByRole('button', { name: 'Re-chunk' }) as HTMLButtonElement).disabled).toBe(
    true,
  )
  expect((screen.getByRole('button', { name: /Choose PDFs/ }) as HTMLButtonElement).disabled).toBe(
    true,
  )
})

/**
 * Send files from the modal's top.
 *
 * @param names The files' names.
 * @param props What to mount with.
 * @param props.pick Pick for the store's exploration.
 * @returns The store.
 */
async function addFiles(names: string[], props: { pick?: boolean } = {}) {
  vi.spyOn(api, 'listSources').mockResolvedValue({ available: true, sources: [] })
  const { store } = await mount(props, 'No sources yet.')
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  const files = names.map((name) => new File(['%PDF'], name, { type: 'application/pdf' }))
  fireEvent.change(input, { target: { files } })
  await screen.findByText(names[0])
  return store
}

it('has Nova over the empty note, not by the ✕ as well', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({ available: true, sources: [] })
  await mount({}, 'No sources yet.')
  expect(document.querySelector('.dialog-empty img')).toBeTruthy()
  // Not even fading out: it was never there while the list loaded.
  expect(document.querySelector('.dialog-art')).toBeNull()
})

it('files arrive as rows, and the empty note goes', async () => {
  vi.spyOn(api, 'uploadSource').mockReturnValue(new Promise(() => {}))
  await addFiles(['bv_cvxbook.pdf'])
  expect(screen.queryByText('No sources yet.')).toBeNull()
  expect(document.querySelector('.dialog-art:not(.away)')).toBeTruthy()
})

it('cancels one arriving file by its id; the others go on', async () => {
  const cancel = vi.spyOn(api, 'cancelIngest').mockResolvedValue()
  const rejects: Record<string, (error: Error) => void> = {}
  const upload = vi.spyOn(api, 'uploadSource').mockImplementation(
    (file) =>
      new Promise((_resolve, reject) => {
        rejects[file.name] = reject
      }),
  )
  await addFiles(['big.pdf', 'small.pdf'])
  fireEvent.click(screen.getByRole('button', { name: 'Cancel big.pdf' }))
  expect(await screen.findByText('cancelling…')).toBeTruthy()
  const bigId = upload.mock.calls.find((call) => call[0].name === 'big.pdf')?.[3]
  expect(cancel).toHaveBeenCalledWith(bigId)
  rejects['big.pdf'](new Error('Cancelled — nothing was added.'))
  await waitFor(() => expect(screen.queryByText('big.pdf')).toBeNull())
  expect(screen.queryByText(/failed/)).toBeNull()
  expect(screen.getByText('small.pdf')).toBeTruthy()
})

it('a failed file stays, saying why, until dismissed', async () => {
  vi.spyOn(api, 'uploadSource').mockRejectedValue(new Error('Not a PDF this app can read.'))
  await addFiles(['broken.pdf'])
  expect(await screen.findByText('Not a PDF this app can read.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss broken.pdf' }))
  expect(screen.queryByText('broken.pdf')).toBeNull()
})

it('a URL arrives as a row too', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({ available: true, sources: [] })
  const ingest = vi.spyOn(api, 'ingestUrl').mockReturnValue(new Promise(() => {}))
  await mount({}, 'No sources yet.')
  fireEvent.change(screen.getByRole('textbox', { name: 'Source URL' }), {
    target: { value: 'https://example.com/notes' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(await screen.findByText('https://example.com/notes')).toBeTruthy()
  expect(ingest.mock.calls[0][0]).toBe('https://example.com/notes')
})

it('picking for an exploration, Add puts a source in it, and then it says so', async () => {
  const { store } = await mount({ pick: true })
  expect(screen.getByRole('dialog', { name: 'Add sources to this exploration' })).toBeTruthy()
  // Add alone: Remove beside it read as leaving the exploration (Patrick).
  expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Re-chunk' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Add Deep Learning' }))
  expect(screen.getAllByText('✓ Added')).toHaveLength(1)
  const state = store.getState().explorations
  expect(explorationSourceIds(state.byId[state.activeId])).toEqual(['book1'])
  // Its ✕ takes it out again, the library keeping it.
  fireEvent.click(
    screen.getByRole('button', { name: 'Take Deep Learning out of this exploration' }),
  )
  const after = store.getState().explorations
  expect(explorationSourceIds(after.byId[after.activeId])).toEqual([])
  expect(screen.getByRole('button', { name: 'Add Deep Learning' })).toBeTruthy()
})

it('picking for an exploration, a file uploaded joins it as it lands', async () => {
  vi.spyOn(api, 'uploadSource').mockResolvedValue(BOOK)
  const store = await addFiles(['dl.pdf'], { pick: true })
  await waitFor(() => {
    const state = store.getState().explorations
    expect(explorationSourceIds(state.byId[state.activeId])).toEqual(['book1'])
  })
})
