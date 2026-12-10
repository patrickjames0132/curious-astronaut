// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The library's viewer (v9.31.0) — a source's PDF read through the Reader's routes
 *   as `source:<id>` (pdf.js stubbed), its contents, a highlight's Explain asked about the page in
 *   Nova's chat and Chat attaching it, a box drawn with ⌥-drag asked about by its place
 *   (v9.40.0), and Esc or ✕ closing it.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect, type RefObject } from 'react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { Source } from '../../src/api'
import SourceViewer from '../../src/library/SourceViewer'
import workspace from '../../src/store/workspace'
import transcript from '../../src/store/transcript'
import explorations from '../../src/store/explorations'
import highlightReducer, { passagesLit } from '../../src/store/highlight'

const viewStub = vi.hoisted(() => ({ urls: [] as string[], lit: [] as unknown[] }))

// pdf.js needs a real browser; the view is stubbed with two marked pages.
vi.mock('../../src/reader/PdfView', () => ({
  default: function PdfViewStub({
    url,
    textRef,
    onLoaded,
    lit,
  }: {
    url: string
    textRef: RefObject<HTMLDivElement | null>
    onLoaded: (info: { pages: number; outline: [] }) => void
    lit?: unknown[]
  }) {
    viewStub.lit = lit ?? []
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
  const store = configureStore({
    reducer: { workspace, transcript, explorations, highlight: highlightReducer },
  })
  const onClose = vi.fn()
  const onAssistant = vi.fn()
  render(
    <Provider store={store}>
      <SourceViewer source={BOOK} provider="s2" onClose={onClose} onAssistant={onAssistant} />
    </Provider>,
  )
  return { onClose, onAssistant, store }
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

/**
 * Drag over page 2, from (10, 20) to a point, with ⌥ held or not.
 *
 * @param altKey Whether ⌥ is held.
 * @param to Where the drag ends, in client pixels.
 */
function drag(altKey: boolean, to: [number, number]) {
  const page = document.getElementById('reader-page:2')!
  fireEvent.mouseDown(page.firstChild!, { altKey, button: 0, clientX: 10, clientY: 20 })
  fireEvent.mouseMove(window, { clientX: to[0], clientY: to[1] })
  fireEvent.mouseUp(window, { clientX: to[0], clientY: to[1] })
}

it('asks about a box drawn over a page with ⌥-drag, by its place (v9.40.0)', async () => {
  const stream = vi.spyOn(api, 'streamAskReader').mockResolvedValue()
  const read = vi
    .spyOn(api, 'fetchPdfPassage')
    .mockResolvedValue({ text: 'J(θ) = E[r]', places: [], labels: [] })
  // jsdom lays nothing out: page 2 sits at the top left, at scale 1.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return this.id === 'reader-page:2' ? new DOMRect(0, 0, 600, 800) : new DOMRect(0, 0, 0, 0)
  })
  const { onAssistant, onClose } = mount()
  await screen.findByTestId('pdf-view')
  // A plain drag is a text selection's, not a box.
  drag(false, [110, 70])
  expect(screen.queryByRole('toolbar', { name: 'Boxed area' })).toBeNull()
  drag(true, [110, 70])
  const box = [{ page: 2, rects: [[10, 20, 110, 70]] }]
  await screen.findByRole('toolbar', { name: 'Boxed area' })
  expect(read).toHaveBeenCalledWith('source:book1', 's2', { places: box })
  // Esc lets the box go, and leaves the viewer open.
  // Esc lets the box go first, and leaves the viewer open; only the next
  // one closes it (Patrick: the first fix closed both at once).
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Boxed area' })).toBeNull())
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(1)
  drag(true, [110, 70])
  const menu = await screen.findByRole('toolbar', { name: 'Boxed area' })
  fireEvent.mouseDown(within(menu).getByRole('button', { name: 'Explain' }))
  await waitFor(() => expect(stream).toHaveBeenCalled())
  expect(onAssistant).toHaveBeenCalledWith()
  expect(stream.mock.calls[0][0]).toMatchObject({
    paper: 'source:book1',
    question: 'Explain this passage from page 2 of Deep Learning:\n\n“J(θ) = E[r]”',
    places: box,
  })
  expect(screen.queryByRole('toolbar', { name: 'Boxed area' })).toBeNull()
})

it('quotes a box with no words as the boxed area, pictured, with Chat', async () => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return this.id === 'reader-page:2' ? new DOMRect(0, 0, 600, 800) : new DOMRect(0, 0, 0, 0)
  })
  const { onAssistant } = mount()
  await screen.findByTestId('pdf-view')
  drag(true, [110, 70])
  const menu = await screen.findByRole('toolbar', { name: 'Boxed area' })
  fireEvent.mouseDown(within(menu).getByRole('button', { name: 'Chat' }))
  await waitFor(() =>
    expect(onAssistant).toHaveBeenCalledWith({
      text: 'the boxed area, pictured',
      from: 'page 2 of Deep Learning',
      places: [{ page: 2, rects: [[10, 20, 110, 70]] }],
    }),
  )
})

it('draws an answer’s lit place on the page, and Esc puts it out before closing', async () => {
  const { onClose, store } = mount()
  await screen.findByTestId('pdf-view')
  const places = [{ page: 2, rects: [[10, 20, 110, 70]] }]
  act(() => {
    store.dispatch(
      passagesLit({
        threadId: 'source:book1',
        answer: 1,
        passage: 'J(θ)',
        places,
        labels: [],
        quotes: [],
        scroll: false,
      }),
    )
  })
  await waitFor(() => expect(viewStub.lit).toEqual(places))
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(store.getState().highlight.passages).toBeNull()
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('leaves another source’s lit passage alone', async () => {
  const { store } = mount()
  await screen.findByTestId('pdf-view')
  act(() => {
    store.dispatch(
      passagesLit({
        threadId: 'source:book2',
        answer: 1,
        passage: null,
        places: [{ page: 1, rects: [[0, 0, 5, 5]] }],
        labels: [],
        quotes: [],
        scroll: false,
      }),
    )
  })
  expect(viewStub.lit).toEqual([])
})

it('says how to draw a box in the controls’ ⓘ', async () => {
  mount()
  fireEvent.click(await screen.findByRole('button', { name: 'How to use the viewer' }))
  expect(screen.getByText(/Hold ⌥ \(Alt\) and drag to draw a box/)).toBeTruthy()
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
