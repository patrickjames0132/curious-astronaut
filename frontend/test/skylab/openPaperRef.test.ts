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
import { SKYLAB_CLOSE_EVENT } from '../../src/skylab/openRequest'
import { SOURCE_OPEN_EVENT, type SourceOpen } from '../../src/library/sourceRequest'
import { openPaperRef, samePaper } from '../../src/skylab/openPaperRef'
import {
  lendExplorationOpener,
  setSkylabTrip,
  useOpening,
  useSkylabTrip,
} from '../../src/skylab/readerTrip'
import { renderHook } from '@testing-library/react'

afterEach(() => {
  vi.restoreAllMocks()
  lendExplorationOpener(null)
  setSkylabTrip(null)
})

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

it('says it’s opening meanwhile, and leaves the way back to Skylab', async () => {
  let release: () => void = () => {}
  vi.spyOn(api, 'fetchSkylabPaper').mockResolvedValue({ id: 'P', ref: '1312.5602', title: 'DQN' })
  vi.spyOn(api, 'fetchPaperDetail').mockImplementation(
    () =>
      new Promise((resolve) => {
        release = () =>
          resolve({ id: 'P', arxiv_id: '1312.5602', title: 'DQN' } as Awaited<
            ReturnType<typeof api.fetchPaperDetail>
          >)
      }),
  )
  const opening = renderHook(() => useOpening())
  const trip = renderHook(() => useSkylabTrip())
  const store = makeStore()
  const from = store.getState().explorations.activeId
  const underId = active(store).thread.id
  const done = store.dispatch(openPaperRef('RL/Trip/dqn.ipynb', 'section:2'))
  await vi.waitFor(() => expect(opening.result.current).toBe('DQN'))
  release()
  await done
  opening.rerender()
  expect(opening.result.current).toBeNull()
  trip.rerender()
  expect(trip.result.current).toEqual({
    path: 'RL/Trip/dqn.ipynb',
    exploration: from,
    threadId: active(store).thread.id,
    // What was under Skylab: the exploration's chat, which has no tool.
    returnThreadId: underId,
    returnTool: null,
  })
})

it('goes to the exploration whose folder the file is in, not a new paper here', async () => {
  vi.spyOn(api, 'fetchSkylabPaper').mockResolvedValue({
    id: 'P',
    ref: '1312.5602',
    title: 'DQN',
    exploration: 'theirs',
  })
  const detail = vi.spyOn(api, 'fetchPaperDetail').mockResolvedValue({
    id: 'P',
    arxiv_id: '1312.5602',
    title: 'DQN',
  } as Awaited<ReturnType<typeof api.fetchPaperDetail>>)
  const switched: string[] = []
  // Stands in for the shell: "theirs" already has the paper's thread.
  const store = makeStore()
  await store.dispatch(openPaperRef('RL/Theirs/dqn.ipynb', 'section:1'))
  const theirThread = active(store).thread.id
  detail.mockClear()
  lendExplorationOpener(async (id) => {
    switched.push(id)
    return true
  })
  await store.dispatch(openPaperRef('RL/Theirs/dqn.ipynb', 'section:2'))
  expect(switched).toEqual(['theirs'])
  expect(detail).not.toHaveBeenCalled()
  expect(active(store).thread.id).toBe(theirThread)
})

it('closes Skylab even when its Reader is already the one behind it', async () => {
  vi.spyOn(api, 'fetchSkylabPaper').mockResolvedValue({ id: 'Q', ref: '1509.06461', title: 'DDQN' })
  vi.spyOn(api, 'fetchPaperDetail').mockResolvedValue({
    id: 'Q',
    arxiv_id: '1509.06461',
    title: 'DDQN',
  } as Awaited<ReturnType<typeof api.fetchPaperDetail>>)
  const store = makeStore()
  await store.dispatch(openPaperRef('RL/Again/ddqn.ipynb', 'section:1'))
  takeReaderJump('Q')
  // Back to Skylab, then the link again: the thread and its tool are as they were.
  const order: string[] = []
  const closed = () => order.push(takeReaderJump('Q') ? 'jump already left' : 'closed first')
  window.addEventListener(SKYLAB_CLOSE_EVENT, closed)
  await store.dispatch(openPaperRef('RL/Again/ddqn.ipynb', 'section:2'))
  window.removeEventListener(SKYLAB_CLOSE_EVENT, closed)
  expect(order).toEqual(['closed first'])
  expect(takeReaderJump('Q')).toBe('section:2')
})

it('opens a library source’s Reader for a file in its folder, leaving the way back', async () => {
  vi.spyOn(api, 'fetchSkylabPaper').mockResolvedValue({
    id: 'source:book1',
    ref: 'source:book1',
    title: 'Sutton & Barto',
    source: 'book1',
  })
  const detail = vi.spyOn(api, 'fetchPaperDetail')
  const opened: SourceOpen[] = []
  const listen = (event: Event) => opened.push((event as CustomEvent<SourceOpen>).detail)
  window.addEventListener(SOURCE_OPEN_EVENT, listen)
  const trip = renderHook(() => useSkylabTrip())
  const store = makeStore()
  const before = active(store)
  await store.dispatch(openPaperRef('Library/Sutton & Barto/bandits.ipynb', 'section:2'))
  window.removeEventListener(SOURCE_OPEN_EVENT, listen)
  // No paper looked up, no thread made here: the source's own Reader.
  expect(detail).not.toHaveBeenCalled()
  expect(active(store)).toEqual(before)
  expect(opened).toEqual([{ sourceId: 'book1', reader: true }])
  trip.rerender()
  expect(trip.result.current).toEqual({
    path: 'Library/Sutton & Barto/bandits.ipynb',
    exploration: store.getState().explorations.activeId,
    threadId: 'source:book1',
    // Its space isn't loaded here: back to its home.
    returnSourceTool: 'cards',
  })
})
