// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Reader's view on a library source's thread (2026-12-22, the library
 *   viewer's `useSourceView` before it): the source read as the Reader reads a PDF
 *   (`source:<id>`, the page in view), its questions tagged with the source and never placed
 *   elsewhere; the tag's label and filter key; and an answer to a box lighting it on the page,
 *   only for this source's own questions.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import workspace from '../../src/store/workspace'
import transcript from '../../src/store/transcript'
import explorations, {
  explorationOpened,
  newExploration,
  newSourceThread,
  sourceIdentity,
  type ExplorationRecord,
  type ThreadRecord,
} from '../../src/store/explorations'
import highlight from '../../src/store/highlight'
import { libraryTag, placePhrase, tagLabel } from '../../src/store/chats'
import { tagKey } from '../../src/assistant/TagFilter'
import { askReader, setReadingSection } from '../../src/reader/askReader'
import { useReaderView } from '../../src/reader/useReaderView'

const BOOK = { id: 'book1', title: 'Deep Learning' }

/**
 * An exploration holding a source (v10.7.0), its thread's id fixed as a
 * pre-v10.7.0 space's was, so the reading section can be cleared by it.
 *
 * @param source The source.
 * @returns The exploration.
 */
function holding(source: { id: string; title: string }): ExplorationRecord {
  const record = newExploration()
  return {
    ...record,
    threads: [...record.threads, newSourceThread(source, sourceIdentity(source.id))],
  }
}

afterEach(() => {
  setReadingSection(sourceIdentity(BOOK.id), null)
  vi.restoreAllMocks()
})

/**
 * A store holding the book's space, and the book's thread in it.
 *
 * @returns The store and the thread.
 */
function withSpace() {
  const store = configureStore({ reducer: { workspace, transcript, explorations, highlight } })
  const space = holding(BOOK)
  store.dispatch(explorationOpened(space))
  const thread = space.threads.find((item) => item.id === sourceIdentity(BOOK.id))!
  return { store, thread }
}

/**
 * The view for a thread, rendered in the store.
 *
 * @param store The store.
 * @param thread The thread.
 * @returns The hook's result.
 */
function viewOf(store: ReturnType<typeof withSpace>['store'], thread: ThreadRecord) {
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(Provider, { store, children })
  return renderHook(() => useReaderView(thread), { wrapper }).result
}

it('reads the source as the Reader reads a PDF, at the page in view, tagged with it', async () => {
  const stream = vi.spyOn(api, 'streamAskReader').mockResolvedValue()
  const { store, thread } = withSpace()
  setReadingSection(thread.id, 'page:212')
  await store.dispatch(askReader({ threadId: thread.id, question: 'why?', provider: 's2' }))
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

it('is the library’s view: its words, and no placing a question elsewhere', () => {
  const { store, thread } = withSpace()
  const view = viewOf(store, thread).current!
  expect(view.tool).toBe('library')
  expect(view.placeable).toBe(false)
  expect(view.tag).toEqual(libraryTag(BOOK))
  expect(view.copy.placeholder).toBe('Ask Nova about Deep Learning…')
})

it('labels a library question with its source, and filters by source', () => {
  const tag = libraryTag(BOOK)
  expect(tagLabel(undefined, tag)).toBe('Deep Learning › Library')
  expect(placePhrase(undefined, tag)).toBe('Deep Learning in your library')
  expect(tagKey(tag)).toBe('library:book1')
  expect(tagKey(libraryTag({ id: 'other', title: 'Deep Learning' }))).not.toBe(tagKey(tag))
})

it('lights a box’s place in the source when its answer finishes, and again when clicked', async () => {
  vi.spyOn(api, 'streamAskReader').mockImplementation(async (_body, handlers) => {
    handlers.onToken('It is the policy gradient.')
  })
  const { store, thread } = withSpace()
  const result = viewOf(store, thread)
  const places = [{ page: 3, rects: [[10, 20, 110, 70]] }]
  await act(() =>
    store.dispatch(
      askReader({
        threadId: thread.id,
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

it('lights nothing for another source’s question', async () => {
  vi.spyOn(api, 'streamAskReader').mockImplementation(async (_body, handlers) => {
    handlers.onToken('Elsewhere.')
  })
  const { store, thread } = withSpace()
  const other = holding({ id: 'book2', title: 'Other' })
  const { result } = renderHook(
    () => useReaderView(other.threads.find((item) => item.id === sourceIdentity('book2'))),
    {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(Provider, { store, children }),
    },
  )
  await act(() =>
    store.dispatch(askReader({ threadId: thread.id, question: 'why?', provider: 's2' })),
  )
  expect(result.current!.passages!.owns(1)).toBe(false)
})
