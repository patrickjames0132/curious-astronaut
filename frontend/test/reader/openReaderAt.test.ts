// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A quoted paper's Reader, opened at its quote (v9.106.0): the paper's own
 *   thread in this exploration, on its Reader, the quote lit and scrolled to.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { expect, it, vi } from 'vitest'
import { openReaderAt } from '../../src/reader/openReaderAt'
import explorations, { threadTool } from '../../src/store/explorations'
import highlight from '../../src/store/highlight'
import transcript from '../../src/store/transcript'
import workspace from '../../src/store/workspace'

vi.mock('../../src/api', async (original) => ({
  ...(await original<typeof import('../../src/api')>()),
  fetchPaperDetail: vi.fn(async (seed: string) => ({
    id: seed,
    title: `Paper ${seed}`,
    arxiv_id: seed,
    year: 2021,
    citation_count: 1,
    url: null,
  })),
}))

/**
 * A store with the slices opening a paper touches.
 *
 * @returns The store.
 */
function storeOf() {
  return configureStore({ reducer: { workspace, transcript, explorations, highlight } })
}

it('opens the paper’s Reader here and lights the quote, scrolling to it', async () => {
  const store = storeOf()
  const before = store.getState().explorations
  await store.dispatch(
    openReaderAt({ seed: '2104.09864', provider: 's2', quote: 'Length remains open.' }),
  )
  const state = store.getState()
  // The same exploration, never a new one.
  expect(state.explorations.activeId).toBe(before.activeId)
  const record = state.explorations.byId[state.explorations.activeId]
  const thread = record.threads.find((each) => each.id === record.activeThreadId)!
  expect(thread.identity).toBe('s2:2104.09864')
  expect(threadTool(thread)).toBe('reader')
  expect(state.highlight.passages).toMatchObject({
    threadId: thread.id,
    quotes: ['Length remains open.'],
    passage: null,
  })
  expect(state.highlight.passages!.scroll).toBeGreaterThan(0)
})

it('opens at the top, lighting nothing, without a quote', async () => {
  const store = storeOf()
  await store.dispatch(openReaderAt({ seed: '2104.09864', provider: 's2', quote: null }))
  const state = store.getState()
  const record = state.explorations.byId[state.explorations.activeId]
  const thread = record.threads.find((each) => each.id === record.activeThreadId)!
  expect(threadTool(thread)).toBe('reader')
  expect(state.highlight.passages).toBeNull()
})
