// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Opening a paper's figure in its Reader lights the figure there by its label
 *   (v9.67.0), and leaves the light alone when the figure has no label to find it by.
 *   And (v9.68.0) a figure whose paper has no thread here opens one of its own, in the same
 *   exploration, on its Reader.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { describe, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import { openFigureInReader, openFigurePaper, openPaperAt } from '../../src/figures/openFigure'
import explorations, { threadTool } from '../../src/store/explorations'
import highlight, { passagesLit } from '../../src/store/highlight'
import transcript from '../../src/store/transcript'
import workspace from '../../src/store/workspace'

vi.mock('../../src/api', async (original) => ({
  ...(await original<typeof import('../../src/api')>()),
  fetchPaperDetail: vi.fn(async (seed: string) => ({
    id: seed,
    title: `Paper ${seed}`,
    arxiv_id: null,
    year: 2013,
    citation_count: 1,
    url: null,
  })),
}))

/**
 * Run the thunk with a dispatch that only records what it's given.
 *
 * @param label The figure's label, if any.
 * @returns What was dispatched.
 */
async function run(label: string | null): Promise<unknown[]> {
  const dispatched: unknown[] = []
  const dispatch = vi.fn((action: unknown) => {
    dispatched.push(action)
    return Promise.resolve()
  })
  await openFigureInReader('thread-1', 'p1', 'figure:3', label)(dispatch as never)
  return dispatched
}

describe('openFigureInReader', () => {
  it('lights the figure by its label on the paper’s thread', async () => {
    const dispatched = await run('Figure 3')
    expect(dispatched.at(-1)).toEqual(
      passagesLit({
        threadId: 'thread-1',
        answer: null,
        passage: null,
        places: [],
        labels: ['Figure 3'],
        quotes: [],
        scroll: false,
      }),
    )
  })

  it('lights nothing without a label', async () => {
    const dispatched = await run(null)
    expect(dispatched.some((action) => passagesLit.match(action as never))).toBe(false)
  })
})

describe('openFigurePaper', () => {
  it('opens the paper in a thread of its own, here, on its Reader, the figure lit', async () => {
    const store = configureStore({ reducer: { workspace, transcript, explorations, highlight } })
    const before = store.getState().explorations
    await store.dispatch(openFigurePaper('PPO', 'openalex', 'figure:2', 'Figure 2'))
    const state = store.getState()
    // The same exploration, never a new one.
    expect(state.explorations.activeId).toBe(before.activeId)
    expect(Object.keys(state.explorations.byId)).toEqual(Object.keys(before.byId))
    const record = state.explorations.byId[state.explorations.activeId]
    const thread = record.threads.find((each) => each.id === record.activeThreadId)!
    expect(thread.identity).toBe('openalex:PPO')
    expect(vi.mocked(api.fetchPaperDetail)).toHaveBeenCalledWith('PPO', 'openalex')
    expect(threadTool(thread)).toBe('reader')
    expect(state.highlight.passages).toMatchObject({ threadId: thread.id, labels: ['Figure 2'] })
  })
})

describe('openPaperAt', () => {
  /**
   * The thread on screen, and how it shows.
   *
   * @param store The store.
   * @returns Its thread.
   */
  const shown = (store: { getState: () => { explorations: RootExplorations } }) => {
    const state = store.getState()
    const record = state.explorations.byId[state.explorations.activeId]
    return record.threads.find((each) => each.id === record.activeThreadId)!
  }
  type RootExplorations = ReturnType<typeof explorations>

  it('opens the paper already on screen in its Reader, and on its cards (v9.91.0)', async () => {
    const store = configureStore({ reducer: { workspace, transcript, explorations, highlight } })
    await store.dispatch(openFigurePaper('DQN', 's2', null, null))
    const thread = shown(store).id
    await store.dispatch(openPaperAt('DQN', 's2', 'cards'))
    expect(shown(store).id).toBe(thread)
    expect(threadTool(shown(store))).toBe('cards')
    await store.dispatch(openPaperAt('DQN', 's2', 'reader'))
    expect(shown(store).id).toBe(thread)
    expect(threadTool(shown(store))).toBe('reader')
  })

  it('opens a paper with no thread here in one of its own, on its cards', async () => {
    const store = configureStore({ reducer: { workspace, transcript, explorations, highlight } })
    const before = store.getState().explorations.activeId
    await store.dispatch(openPaperAt('PPO', 'openalex', 'cards'))
    expect(store.getState().explorations.activeId).toBe(before)
    expect(shown(store).identity).toBe('openalex:PPO')
    expect(threadTool(shown(store))).toBe('cards')
  })
})
