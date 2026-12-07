// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Asking Nova from the library's viewer (v9.31.0) — the source read as the Reader
 *   reads a paper's PDF (`source:<id>`, the page in view), a tag naming the source; nothing asked
 *   with no source on screen; the tag's label and filter key.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { Source } from '../../src/api'
import workspace from '../../src/store/workspace'
import transcript from '../../src/store/transcript'
import explorations from '../../src/store/explorations'
import { libraryTag, placePhrase, tagLabel } from '../../src/store/chats'
import { tagKey } from '../../src/assistant/TagFilter'
import { askSource, setSourceOnScreen } from '../../src/library/useSourceView'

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
