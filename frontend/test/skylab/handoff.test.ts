/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Skylab hand-off (2026-12-27): the folder a question would continue in
 * (`skylabHomeOf`), named by its owner as the paper's Skylab card names it,
 * and the name its button shows.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { configureStore } from '@reduxjs/toolkit'
import { describe, expect, it } from 'vitest'
import { offerName, skylabHomeOf } from '../../src/skylab/handoff'
import explorations, {
  explorationOpened,
  newExploration,
  type ThreadRecord,
} from '../../src/store/explorations'
import type { RootState } from '../../src/store'

/** A store with an exploration holding a paper and a library source.
 * @returns The state.
 */
function state(): RootState {
  const store = configureStore({ reducer: { explorations } })
  const record = { ...newExploration('exp-1'), title: 'Deep RL' }
  const paper: ThreadRecord = {
    id: 'dqn',
    title: 'Playing Atari',
    identity: 's2:dqn',
    data: { chat: [], layout: 'force' },
    paper: { id: 'dqn', title: 'Playing Atari with Deep RL', arxiv_id: '1312.5602' },
  }
  const source: ThreadRecord = {
    id: 'book',
    title: 'Sutton & Barto',
    identity: 'source:book1',
    data: { chat: [], layout: 'force' },
  }
  record.threads.push(paper, source)
  store.dispatch(explorationOpened(record))
  return store.getState() as unknown as RootState
}

describe('skylabHomeOf', () => {
  it('names the paper a question was asked beside, by the ref Nova reads it by', () => {
    expect(
      skylabHomeOf(state(), { threadId: 'dqn', title: 'Playing Atari', tool: 'reader' }),
    ).toEqual({
      exploration: { id: 'exp-1', name: 'Deep RL' },
      paper: { id: 'dqn', title: 'Playing Atari with Deep RL', ref: '1312.5602' },
    })
  })

  it('names a library source’s thread, or a library tag, as the source', () => {
    const expected = { source: { id: 'book1', title: 'Sutton & Barto' } }
    expect(skylabHomeOf(state(), { threadId: 'book', title: 'x', tool: 'knowledge' })).toEqual(
      expected,
    )
    expect(
      skylabHomeOf(state(), {
        threadId: '',
        title: 'Sutton & Barto',
        tool: 'library',
        sourceId: 'book1',
      }),
    ).toEqual(expected)
  })

  it('falls back to the exploration’s own folder with no one paper', () => {
    const exploration = { exploration: { id: 'exp-1', name: 'Deep RL' } }
    expect(skylabHomeOf(state(), undefined)).toEqual(exploration)
    expect(skylabHomeOf(state(), { threadId: 'gone', title: 'x', tool: 'graph' })).toEqual(
      exploration,
    )
  })
})

describe('offerName', () => {
  it('shows the file’s name alone', () => {
    expect(offerName('old/dqn-loss.ipynb')).toBe('dqn-loss')
    expect(offerName('Figure 2.IPYNB')).toBe('Figure 2')
  })
})
