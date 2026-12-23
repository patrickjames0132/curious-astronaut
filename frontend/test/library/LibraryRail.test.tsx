// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The rail's Library section (v10.0.0): its rows open a source, its ⋮
 * re-chunks or removes one, its ＋ adds files and pages that arrive as rows
 * with their progress and a ✕, and it says when the library is stale. Most
 * of these were the Library modal's tests, moved with what they test.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { Source } from '../../src/api'
import LibraryRail from '../../src/library/LibraryRail'
import { SOURCE_OPEN_EVENT, type SourceOpen } from '../../src/library/sourceRequest'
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
const STALE = {
  model: 'sentence-transformers/all-MiniLM-L6-v2',
  dim: 384,
  current: 'BAAI/bge-small-en-v1.5',
  stale: true,
  passages: 4695,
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
  localStorage.removeItem('ca.railSection.library')
})

/**
 * Render the section in a fresh store, once its list has loaded.
 *
 * @param props What the shell passes it.
 * @param props.onRemoving Called before a source is removed.
 * @param props.onOpenSettings Open Settings at the Library.
 * @param props.answeringSources Sources Nova is answering about.
 * @param waitFor What to wait for on screen first.
 * @returns The rendered container.
 */
async function mount(
  props: {
    onRemoving?: (sourceId: string) => Promise<void>
    onOpenSettings?: () => void
    answeringSources?: string[]
  } = {},
  waitFor: string | RegExp = 'Deep Learning',
) {
  const store = configureStore({
    reducer: { workspace, transcript, highlight, library, explorations },
  })
  const view = render(
    <Provider store={store}>
      <LibraryRail {...props} />
    </Provider>,
  )
  await screen.findByText(waitFor)
  return view.container
}

/**
 * Open a row's ⋮ menu.
 *
 * @param title The source's title.
 */
function openMenu(title: string) {
  fireEvent.click(screen.getByRole('button', { name: `Options for ${title}` }))
}

it('opens a PDF on its home with Nova in its chats', async () => {
  await mount()
  const opened = vi.fn()
  window.addEventListener(SOURCE_OPEN_EVENT, opened)
  fireEvent.click(screen.getByText('Deep Learning'))
  window.removeEventListener(SOURCE_OPEN_EVENT, opened)
  const detail = (opened.mock.calls[0][0] as CustomEvent<SourceOpen>).detail
  expect(detail).toMatchObject({ sourceId: 'book1', intoSpace: true })
})

it('a PDF folds open to its chats; a web page has no caret and opens in the browser', async () => {
  const opened = vi.spyOn(window, 'open').mockReturnValue(null)
  await mount()
  expect(screen.getByRole('button', { name: 'Expand Deep Learning' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Expand A blog post' })).toBeNull()
  fireEvent.click(screen.getByText('A blog post'))
  expect(opened).toHaveBeenCalledWith('https://example.com/post', '_blank', 'noopener')
})

it('says on its tooltip what a source holds and which paper it’s for', async () => {
  await mount()
  const row = screen.getByText('paywalled').closest('button') as HTMLButtonElement
  expect(row.title).toMatch(/10 pages · 20 passages/)
  expect(row.title).toMatch(/for “The Paywalled Paper”/)
})

it('removes a source from its ⋮, its space dropped first', async () => {
  const removed = vi.spyOn(api, 'deleteSource').mockResolvedValue(true)
  const order: string[] = []
  removed.mockImplementation(async () => {
    order.push('delete')
    return true
  })
  const onRemoving = vi.fn(async () => {
    order.push('space')
  })
  await mount({ onRemoving })
  openMenu('Deep Learning')
  fireEvent.click(screen.getByRole('menuitem', { name: /Remove/ }))
  await waitFor(() => expect(removed).toHaveBeenCalledWith('book1'))
  expect(onRemoving).toHaveBeenCalledWith('book1')
  expect(order).toEqual(['space', 'delete'])
})

it('re-chunks a source from its ⋮ in a dialog, which closes once it’s done', async () => {
  const rechunk = vi.spyOn(api, 'rechunkSource').mockResolvedValue(BOOK)
  await mount()
  openMenu('Deep Learning')
  fireEvent.click(screen.getByRole('menuitem', { name: /Re-chunk/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Re-chunk a source' })
  expect(dialog.textContent).toMatch(/Re-chunk\s*Deep Learning/)
  fireEvent.click(screen.getByRole('button', { name: /^Re-chunk$/ }))
  await waitFor(() => expect(rechunk).toHaveBeenCalled())
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'Re-chunk a source' })).toBeNull(),
  )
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
  expect(screen.getByText(/needs re-embedding/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Settings → Library' }))
  expect(onOpenSettings).toHaveBeenCalled()
  openMenu('Deep Learning')
  expect((screen.getByRole('menuitem', { name: /Re-chunk/ }) as HTMLButtonElement).disabled).toBe(
    true,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Add to your library' }))
  expect(await screen.findByText(/Re-embed it in Settings → Library/)).toBeTruthy()
  expect((screen.getByRole('button', { name: /Choose PDFs/ }) as HTMLButtonElement).disabled).toBe(
    true,
  )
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
    const row = () => screen.getByText('Deep Learning').closest('button') as HTMLButtonElement
    expect(row().title).toMatch(/finding figures, 8 of 10 pages/)
    await vi.advanceTimersByTimeAsync(3100)
    await waitFor(() => expect(row().title).not.toMatch(/finding figures/))
    const calls = list.mock.calls.length
    await vi.advanceTimersByTimeAsync(6500)
    expect(list.mock.calls.length).toBe(calls) // the scan ended: no more polling
  } finally {
    vi.useRealTimers()
  }
})

it('says Answering… while Nova answers about a source, its row working', async () => {
  await mount({ answeringSources: ['book1'] })
  expect(screen.getByRole('status', { name: 'Library: answering' })).toBeTruthy()
})

/**
 * Add PDFs from the ＋ dialog to an empty library.
 *
 * @param names The files' names.
 */
async function addFiles(names: string[]) {
  vi.spyOn(api, 'listSources').mockResolvedValue({ available: true, sources: [] })
  await mount({}, /appear here/)
  fireEvent.click(screen.getByRole('button', { name: 'Add to your library' }))
  await screen.findByRole('dialog', { name: 'Add to your library' })
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  const files = names.map((name) => new File(['%PDF'], name, { type: 'application/pdf' }))
  fireEvent.change(input, { target: { files } })
  await screen.findByText(names[0])
}

it('files from ＋ arrive as rows, the dialog closed, and the empty note gone', async () => {
  vi.spyOn(api, 'uploadSource').mockReturnValue(new Promise(() => {}))
  await addFiles(['bv_cvxbook.pdf'])
  expect(screen.queryByText(/appear here/)).toBeNull()
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'Add to your library' })).toBeNull(),
  )
  expect(screen.getByRole('status', { name: 'Library: embedding' })).toBeTruthy()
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
  await addFiles(['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'])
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
  await addFiles(['late.pdf'])
  fireEvent.click(screen.getByRole('button', { name: 'Cancel late.pdf' }))
  finish(BOOK)
  expect(await screen.findByText(/finished before it could stop/)).toBeTruthy()
  expect(screen.getByText('late.pdf')).toBeTruthy()
  // It stays until dismissed.
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss late.pdf' }))
  expect(screen.queryByText('late.pdf')).toBeNull()
})

it('a failed file stays, saying why, until dismissed', async () => {
  vi.spyOn(api, 'uploadSource').mockRejectedValue(new Error('Not a PDF this app can read.'))
  await addFiles(['broken.pdf'])
  expect(await screen.findByText('Not a PDF this app can read.')).toBeTruthy()
  expect(screen.getByText('failed')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss broken.pdf' }))
  expect(screen.queryByText('broken.pdf')).toBeNull()
})

it('a URL from ＋ arrives as a row too', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({ available: true, sources: [] })
  const ingest = vi.spyOn(api, 'ingestUrl').mockReturnValue(new Promise(() => {}))
  await mount({}, /appear here/)
  fireEvent.click(screen.getByRole('button', { name: 'Add to your library' }))
  fireEvent.change(await screen.findByRole('textbox', { name: 'Source URL' }), {
    target: { value: 'https://example.com/notes' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(await screen.findByText('https://example.com/notes')).toBeTruthy()
  expect(ingest.mock.calls[0][0]).toBe('https://example.com/notes')
})

it('opens a folded section when ＋ sends something, so its row shows', async () => {
  await mount()
  fireEvent.click(screen.getByRole('button', { name: 'Library', expanded: true }))
  await waitFor(() => expect(screen.queryByText('Deep Learning')).toBeNull())
  fireEvent.click(screen.getByRole('button', { name: 'Add to your library' }))
  expect(screen.getByRole('button', { name: 'Library', expanded: true })).toBeTruthy()
  expect(await screen.findByText('Deep Learning')).toBeTruthy()
  expect(screen.getByRole('dialog', { name: 'Add to your library' })).toBeTruthy()
})
