// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Asking Nova from the library's viewer (v9.31.0) — the source read as the Reader
 *   reads a paper's PDF (`source:<id>`, the page in view), a tag naming the source; nothing asked
 *   with no source on screen; the tag's label and filter key; and (v9.40.0) an answer to a
 *   highlight or a box lighting it on the page, only for this source's own questions.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { Source } from '../../src/api'
import workspace from '../../src/store/workspace'
import transcript from '../../src/store/transcript'
import explorations from '../../src/store/explorations'
import highlight from '../../src/store/highlight'
import { libraryTag, placePhrase, tagLabel } from '../../src/store/chats'
import { tagKey } from '../../src/assistant/TagFilter'
import { askSource, setSourceOnScreen, useSourceView } from '../../src/library/useSourceView'

const BOOK: Source = {
  id: 'book1',
  title: 'Deep Learning',
  kind: 'pdf',
  origin: 'goodfellow.pdf',
  pages: 800,
  n_chunks: 2000,
  created_at: '2026-12-04',
  paper: null,
}

afterEach(() => {
  setSourceOnScreen(null)
  vi.restoreAllMocks()
})

it('reads the source as the Reader reads a PDF, at the page in view, tagged with it', async () => {
  const stream = vi.spyOn(api, 'streamAskReader').mockResolvedValue()
  setSourceOnScreen(BOOK, 212)
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  await store.dispatch(askSource({ threadId: '', question: 'why?', provider: 's2' }))
  expect(stream.mock.calls[0][0]).toMatchObject({
    question: 'why?',
    paper: 'source:book1',
    section: 'page:212',
    title: 'Deep Learning',
  })
  const turns = Object.values(store.getState().transcript.byKey).flatMap(
    (conversation) => conversation.chat,
  )
  expect(turns[0].tag).toEqual({
    threadId: '',
    title: 'Deep Learning',
    tool: 'library',
    sourceId: 'book1',
  })
})

it('asks nothing with no source on screen', async () => {
  const stream = vi.spyOn(api, 'streamAskReader').mockResolvedValue()
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  await store.dispatch(askSource({ threadId: '', question: 'why?', provider: 's2' }))
  expect(stream).not.toHaveBeenCalled()
})

it('labels a library question with its source, and filters by source', () => {
  const tag = libraryTag(BOOK)
  expect(tagLabel(undefined, tag)).toBe('Deep Learning › Library')
  expect(placePhrase(undefined, tag)).toBe('Deep Learning in your library')
  expect(tagKey(tag)).toBe('library:book1')
  expect(tagKey(libraryTag({ id: 'other', title: 'Deep Learning' }))).not.toBe(tagKey(tag))
})

it('lights a box’s place in the book when its answer finishes, and again when clicked', async () => {
  vi.spyOn(api, 'streamAskReader').mockImplementation(async (_body, handlers) => {
    handlers.onToken('It is the policy gradient.')
  })
  setSourceOnScreen(BOOK, 3)
  const store = configureStore({ reducer: { workspace, transcript, explorations, highlight } })
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(Provider, { store, children })
  const { result } = renderHook(() => useSourceView(BOOK, 's2'), { wrapper })
  const places = [{ page: 3, rects: [[10, 20, 110, 70]] }]
  await act(() =>
    store.dispatch(
      askSource({
        threadId: '',
        question: 'Explain this passage from page 3 of Deep Learning:\n\n“J(θ)”',
        provider: 's2',
        places,
      }),
    ),
  )
  // Finished: lit in place, not gone to.
  await waitFor(() =>
    expect(store.getState().highlight.passages).toMatchObject({
      threadId: 'source:book1',
      answer: 1,
      places,
      scroll: 0,
    }),
  )
  const passages = result.current!.passages!
  expect(passages.owns(1)).toBe(true)
  // Clicked again: unlit; clicked once more: lit and gone to.
  act(() => passages.onActivate(1))
  expect(store.getState().highlight.passages).toBeNull()
  act(() => result.current!.passages!.onActivate(1))
  expect(store.getState().highlight.passages).toMatchObject({ answer: 1, places, scroll: 1 })
})

it('lights nothing for a question asked beside another view', () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations, highlight } })
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(Provider, { store, children })
  const { result } = renderHook(() => useSourceView(BOOK, 's2'), { wrapper })
  const other = { ...BOOK, id: 'book2' }
  const passages = result.current!.passages!
  expect(passages.owns(1)).toBe(false)
  // A turn tagged with another source isn't this viewer's either.
  const { result: second } = renderHook(() => useSourceView(other, 's2'), { wrapper })
  expect(second.current!.passages!.owns(1)).toBe(false)
})
