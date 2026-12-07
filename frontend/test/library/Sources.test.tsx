// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Library modal's Open (v9.31.0) — a PDF attached to a paper opens that paper's
 *   Reader, any other PDF the library's viewer, a web page a new tab — and the attached tag.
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
