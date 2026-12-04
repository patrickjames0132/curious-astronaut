// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A place Nova names beside a Skylab file, opened — the file's paper opened as a new
 *   paper thread when this exploration has none (Patrick's choice), resumed when it has one, shown
 *   on its Reader with the place left for it; nothing outside a paper's folder.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import explorations, { threadTool } from '../../src/store/explorations'
import transcript from '../../src/store/transcript'
import workspace from '../../src/store/workspace'
import { takeReaderJump } from '../../src/reader/paperRefs'
import { openPaperRef, samePaper } from '../../src/skylab/openPaperRef'

afterEach(() => vi.restoreAllMocks())

/**
 * The open exploration's active thread.
 *
 * @param store The store.
 * @returns The thread, and how many threads the exploration has.
 */
function active(store: ReturnType<typeof makeStore>) {
  const state = store.getState()
  const record = state.explorations.byId[state.explorations.activeId]
  return {
    thread: record.threads.find((thread) => thread.id === record.activeThreadId)!,
    count: record.threads.length,
  }
}

/** A store of the three slices the navigation reads. */
const makeStore = () => configureStore({ reducer: { workspace, transcript, explorations } })

it('opens the file’s paper in a new thread on its Reader, the place left for it', async () => {
  vi.spyOn(api, 'fetchSkylabPaper').mockResolvedValue({
    id: 'CorpusId:28202810',
    ref: '1801.01290',
    title: 'Soft Actor-Critic',
  })
  const detail = vi.spyOn(api, 'fetchPaperDetail').mockResolvedValue({
    id: 'CorpusId:28202810',
    arxiv_id: '1801.01290',
    title: 'Soft Actor-Critic',
  } as Awaited<ReturnType<typeof api.fetchPaperDetail>>)
  const store = makeStore()
  const before = active(store).count
  await store.dispatch(openPaperRef('RL/SAC/sac.ipynb', 'section:4.2'))
  expect(detail).toHaveBeenCalledWith('1801.01290', 's2')
  const { thread, count } = active(store)
  expect(count).toBe(before + 1)
  expect(thread.paper?.id).toBe('CorpusId:28202810')
  expect(threadTool(thread)).toBe('reader')
  expect(takeReaderJump('CorpusId:28202810')).toBe('section:4.2')

  // Again: the same thread, resumed, not a second one.
  await store.dispatch(openPaperRef('RL/SAC/sac.ipynb', 'figure:1'))
  expect(active(store).count).toBe(before + 1)
  expect(detail).toHaveBeenCalledTimes(1)
  expect(takeReaderJump('CorpusId:28202810')).toBe('figure:1')
})

it('opens nothing for a file outside a paper’s folder', async () => {
  vi.spyOn(api, 'fetchSkylabPaper').mockResolvedValue(null)
  const store = makeStore()
  const before = active(store)
  await store.dispatch(openPaperRef('loose/scratch.md', 'section:1'))
  expect(active(store)).toEqual(before)
})

it('opens a link to another paper in a new tab, not this one', async () => {
  vi.spyOn(api, 'fetchSkylabPaper').mockResolvedValue({
    id: 'CorpusId:1',
    ref: '1312.5602',
    title: 'Playing Atari',
  })
  const opened = vi.spyOn(window, 'open').mockReturnValue(null)
  const store = makeStore()
  const before = active(store)
  const elsewhere = { href: 'https://arxiv.org/abs/1509.06461', paper: '1509.06461' }
  await store.dispatch(openPaperRef('RL/Atari/dqn.ipynb', 'section:3', elsewhere))
  expect(opened).toHaveBeenCalledWith(elsewhere.href, '_blank', 'noreferrer')
  expect(active(store)).toEqual(before)
  expect(samePaper('arXiv:1312.5602v2', '1312.5602')).toBe(true)
})
