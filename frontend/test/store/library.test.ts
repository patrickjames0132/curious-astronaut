/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The library slice: one shared copy of the uploaded sources, written by the
 * Sources drawer's reloads and read live by the teacher's source-scope picker
 * — the staleness fix's contract is simply that a fulfilled load lands in the
 * state both surfaces watch.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { describe, expect, it } from 'vitest'
import type { Source } from '../../src/api'
import reducer, { loadLibrary } from '../../src/store/library'

const A_SOURCE: Source = {
  id: 'src-1',
  title: 'Deep Learning',
  kind: 'pdf',
  origin: 'deep-learning.pdf',
  pages: 800,
  n_chunks: 1234,
  paper: null,
  created_at: '2026-07-17T00:00:00Z',
  chunking: { strategy: 'section', unit: 'tokens', size: 200, overlap: 30 },
}

const DEFAULT_CHUNKING = { strategy: 'fixed', unit: 'characters', size: 900, overlap: 150 } as const

const EMBEDDING = {
  model: 'sentence-transformers/all-MiniLM-L6-v2',
  dim: 384,
  current: 'sentence-transformers/all-MiniLM-L6-v2',
  stale: false,
  passages: 12,
}

describe('library slice', () => {
  it('starts empty, un-loaded, and assumed-available', () => {
    const state = reducer(undefined, { type: 'noop' })
    expect(state).toEqual({
      available: true,
      unavailable: null,
      sources: [],
      defaultChunking: null,
      maxTokens: null,
      embedding: null,
      figureScans: {},
      loaded: false,
      loading: false,
      work: {
        arrivals: [],
        rechunking: null,
        rechunkError: null,
        reembedding: null,
        reembedError: null,
      },
    })
  })

  it('marks loading while a fetch is in flight', () => {
    const state = reducer(undefined, loadLibrary.pending('req-1', undefined))
    expect(state.loading).toBe(true)
    expect(state.loaded).toBe(false)
  })

  it('lands a fulfilled load for every reader at once', () => {
    const pending = reducer(undefined, loadLibrary.pending('req-1', undefined))
    const state = reducer(
      pending,
      loadLibrary.fulfilled(
        {
          available: true,
          sources: [A_SOURCE],
          default_chunking: DEFAULT_CHUNKING,
          max_tokens: 254,
          embedding: EMBEDDING,
          figure_scans: { a: { done: 8, total: 40 } },
        },
        'req-1',
        undefined,
      ),
    )
    expect(state).toEqual({
      available: true,
      unavailable: null,
      sources: [A_SOURCE],
      defaultChunking: DEFAULT_CHUNKING,
      maxTokens: 254,
      embedding: EMBEDDING,
      figureScans: { a: { done: 8, total: 40 } },
      loaded: true,
      loading: false,
      work: {
        arrivals: [],
        rechunking: null,
        rechunkError: null,
        reembedding: null,
        reembedError: null,
      },
    })
  })

  it('a failed backend degrades to the disabled shape, still marked loaded', () => {
    // listSources never rejects — failures arrive as this payload.
    const state = reducer(
      undefined,
      loadLibrary.fulfilled(
        {
          available: false,
          sources: [],
          default_chunking: null,
          max_tokens: null,
          embedding: null,
        },
        'req-1',
        undefined,
      ),
    )
    expect(state.available).toBe(false)
    // No reason given (a failed fetch, or a server older than v9.48.0): the
    // Library's message falls back to the model's.
    expect(state.unavailable).toBe('model')
    expect(state.loaded).toBe(true)
  })

  it('keeps why the library is unavailable', () => {
    const state = reducer(
      undefined,
      loadLibrary.fulfilled(
        {
          available: false,
          unavailable: 'extra',
          sources: [],
          default_chunking: null,
          max_tokens: null,
          embedding: null,
        },
        'req-1',
        undefined,
      ),
    )
    expect(state.unavailable).toBe('extra')
  })
})
