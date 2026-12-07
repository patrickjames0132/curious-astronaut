// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The library's viewer (v9.31.0) — a source's PDF read through the Reader's routes
 *   as `source:<id>` (pdf.js stubbed), its contents, a highlight's Explain asked about the page in
 *   Nova's chat and Chat attaching it, and Esc or ✕ closing it.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useEffect, type RefObject } from 'react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { Source } from '../../src/api'
import SourceViewer from '../../src/library/SourceViewer'
import workspace from '../../src/store/workspace'
import transcript from '../../src/store/transcript'
import explorations from '../../src/store/explorations'

const viewStub = vi.hoisted(() => ({ urls: [] as string[] }))

// pdf.js needs a real browser; the view is stubbed with two marked pages.
vi.mock('../../src/reader/PdfView', () => ({
  default: function PdfViewStub({
    url,
    textRef,
    onLoaded,
  }: {
    url: string
    textRef: RefObject<HTMLDivElement | null>
    onLoaded: (info: { pages: number; outline: [] }) => void
  }) {
    useEffect(() => {
      viewStub.urls.push(url)
      onLoaded({ pages: 2, outline: [] })
      // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, [url])
    return (
      <div ref={textRef} data-testid="pdf-view">
        {[1, 2].map((page) => (
          <div
            key={page}
            id={`reader-page:${page}`}
            className="reader-pdf-page"
            data-section-id={`page:${page}`}
            data-passage-from={`page ${page}`}
          >
            <span>{`Words on page ${page}.`}</span>
          </div>
        ))}
      </div>
    )
  },
}))

const BOOK: Source = {
  id: 'book1',
  title: 'Deep Learning',
  kind: 'pdf',
  origin: 'goodfellow.pdf',
  pages: 2,
  n_chunks: 10,
  created_at: '2026-12-04',
  paper: null,
}

beforeEach(() => {
  viewStub.urls = []
  vi.spyOn(api, 'fetchPdfContents').mockResolvedValue([
    { title: 'Introduction', level: 1, page: 1 },
    { title: 'Linear algebra', level: 1, page: 2 },
  ])
  vi.spyOn(api, 'fetchPdfPassage').mockResolvedValue({ text: '', places: [], labels: [] })
  Range.prototype.getBoundingClientRect ??= () => new DOMRect(100, 200, 80, 16)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/**
 * Render the viewer in a store.
 *
 * @returns The callbacks it was given.
 */
function mount() {
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  const onClose = vi.fn()
  const onAssistant = vi.fn()
  render(
    <Provider store={store}>
      <SourceViewer source={BOOK} provider="s2" onClose={onClose} onAssistant={onAssistant} />
    </Provider>,
  )
  return { onClose, onAssistant }
}

/** Select a phrase on page 1 and let go, as a reader's drag would.
 * @param phrase Text at the start of the page's words.
 */
async function highlight(phrase: string) {
  const element = await screen.findByText('Words on page 1.')
  const range = document.createRange()
  range.setStart(element.firstChild!, 0)
  range.setEnd(element.firstChild!, phrase.length)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  await waitFor(() => {
    fireEvent.mouseUp(element)
    expect(screen.getByRole('toolbar', { name: 'Highlighted text' })).toBeTruthy()
  })
}

it('reads the source’s PDF through the Reader’s routes, and lists its contents', async () => {
  mount()
  await screen.findByTestId('pdf-view')
  expect(viewStub.urls).toEqual(['/api/paper/source%3Abook1/pdf?provider=s2'])
  expect(api.fetchPdfContents).toHaveBeenCalledWith('source:book1', 's2', expect.anything())
  fireEvent.click(await screen.findByRole('button', { name: 'Contents ▾' }))
  expect(screen.getByRole('list', { name: 'Contents' }).textContent).toContain('Linear algebra')
})

it('asks Nova to explain a highlighted passage, from its page of the source', async () => {
  const stream = vi.spyOn(api, 'streamAskReader').mockResolvedValue()
  const { onAssistant } = mount()
  await highlight('Words')
  fireEvent.mouseDown(screen.getByRole('button', { name: 'Explain' }))
  await waitFor(() => expect(stream).toHaveBeenCalled())
  expect(onAssistant).toHaveBeenCalledWith()
  expect(stream.mock.calls[0][0]).toMatchObject({
    paper: 'source:book1',
    question: 'Explain this passage from page 1 of Deep Learning:\n\n“Words”',
  })
})

it('attaches a highlighted passage to Nova’s bar with Chat', async () => {
  const { onAssistant } = mount()
  await highlight('Words on')
  fireEvent.mouseDown(screen.getByRole('button', { name: 'Chat' }))
  await waitFor(() =>
    expect(onAssistant).toHaveBeenCalledWith({
      text: 'Words on',
      from: 'page 1 of Deep Learning',
      places: undefined,
    }),
  )
})

it('closes on ✕ and on Esc', async () => {
  const { onClose } = mount()
  fireEvent.click(screen.getByRole('button', { name: 'Close the viewer' }))
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(2)
})

it('goes to a citation’s page: at once while opening, smoothly once open (v9.31.0)', async () => {
  const scrolls: ScrollToOptions[] = []
  HTMLElement.prototype.scrollTo = function scrollTo(options?: ScrollToOptions | number) {
    if (typeof options === 'object') scrolls.push(options)
  } as typeof HTMLElement.prototype.scrollTo
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  const view = (goTo: { page: number; seq: number }) => (
    <Provider store={store}>
      <SourceViewer
        source={BOOK}
        provider="s2"
        goTo={goTo}
        onClose={vi.fn()}
        onAssistant={vi.fn()}
      />
    </Provider>
  )
  const { rerender } = render(view({ page: 2, seq: 1 }))
  await waitFor(() => expect(scrolls).toHaveLength(1))
  expect(scrolls[0].behavior).toBe('auto')
  rerender(view({ page: 1, seq: 2 }))
  await waitFor(() => expect(scrolls).toHaveLength(2))
  expect(scrolls[1].behavior).toBe('smooth')
})

it('goes straight to a typed page, and shows the page in view (v9.31.0)', async () => {
  const scrolls: ScrollToOptions[] = []
  HTMLElement.prototype.scrollTo = function scrollTo(options?: ScrollToOptions | number) {
    if (typeof options === 'object') scrolls.push(options)
  } as typeof HTMLElement.prototype.scrollTo
  const { onClose } = mount()
  const box = await screen.findByRole('textbox', { name: 'Page' })
  expect((box as HTMLInputElement).value).toBe('1')
  expect(screen.getByText('/ 2')).toBeTruthy()
  fireEvent.change(box, { target: { value: '9' } })
  fireEvent.keyDown(box, { key: 'Enter' })
  expect(scrolls.at(-1)?.behavior).toBe('auto') // clamped to the last page, no scroll animation
  expect((box as HTMLInputElement).value).toBe('2')
  fireEvent.change(box, { target: { value: '1' } })
  fireEvent.keyDown(box, { key: 'Escape' })
  expect(onClose).not.toHaveBeenCalled() // Esc puts the box back, not the viewer away
})
