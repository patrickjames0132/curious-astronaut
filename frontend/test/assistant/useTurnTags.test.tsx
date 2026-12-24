// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A question's tag (v9.0.0): on every question, and a click
 * on it leaves the question as an anchor for the panel to keep in view, once.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { configureStore } from '@reduxjs/toolkit'
import { renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChatMsg } from '../../src/api'
import { takeTurnAnchor, useTurnTags } from '../../src/assistant/useTurnTags'
import explorations, {
  explorationOpened,
  newExploration,
  sourcesAdded,
  type ThreadRecord,
} from '../../src/store/explorations'
import librarySlice, { loadLibrary } from '../../src/store/library'
import transcript from '../../src/store/transcript'
import workspace from '../../src/store/workspace'

afterEach(() => {
  vi.useRealTimers()
})

/** Tags for a chat's turns, over a store with one paper.
 * @param fullScreen The chat is shown full screen.
 * @returns The hook's tag props for each turn.
 */
function tagsFor(fullScreen = false) {
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  const record = newExploration('x')
  record.threads.push({
    id: 'paper',
    title: 'Attention',
    identity: 's2:paper',
    data: { chat: [], layout: 'force' },
  })
  store.dispatch(explorationOpened(record))
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(Provider, { store }, children)
  return renderHook(() => useTurnTags('chat', fullScreen), { wrapper }).result.current
}

const asked: ChatMsg = {
  role: 'user',
  text: 'What is attention?',
  tag: { threadId: 'paper', title: 'Attention', tool: 'reader' },
}

describe('a question’s tag', () => {
  // Every question wears its tag, from a chat's first (Patrick, 2026-10-30):
  // they used to wait for the chat to cross views. An answer wears none.
  it('tags every question, an all-General chat’s too, and no answer', () => {
    const tags = tagsFor()
    expect(tags({ role: 'user', text: 'hello' }, 0).tagLabel).toBe('General')
    expect(tags({ role: 'assistant', text: 'Hi.' }, 1)).toEqual({})
  })

  it('leaves the clicked question as an anchor, taken once and only for its chat', () => {
    const tags = tagsFor()
    expect(tags({ role: 'user', text: 'hello' }, 0).tagLabel).toBe('General')
    tags(asked, 3).onTagOpen?.()
    expect(takeTurnAnchor('another chat')).toBeNull()
    expect(takeTurnAnchor('chat')).toBe(3)
    expect(takeTurnAnchor('chat')).toBeNull()
  })

  it('tags a bridge question General, linked to the chat, not its papers', () => {
    const bridge: ChatMsg = {
      role: 'user',
      text: 'How do they differ?',
      tag: {
        threadId: 'paper',
        title: 'Attention',
        tool: 'across',
        papers: [
          { threadId: 'paper', title: 'Attention' },
          { threadId: 'gone', title: 'Soft Actor-Critic' },
        ],
      },
    }
    const props = tagsFor()(bridge, 1)
    expect(props.tagLabel).toBe('General')
    props.onTagOpen?.()
    expect(takeTurnAnchor('chat')).toBe(1)
  })

  // Said in words, where it was asked and where a click goes (Patrick,
  // 2026-10-30): it was "Asked from General: go there".
  it('says where each was asked, and where a click goes', () => {
    const general: ChatMsg = { role: 'user', text: 'hello' }
    expect(tagsFor()(general, 0).tagHint).toBe(
      'Asked as a general question. Click to open this chat full screen.',
    )
    expect(tagsFor()(asked, 0).tagHint).toBe(
      'Asked about Attention in the Reader. Click to go there.',
    )
    const gone: ChatMsg = {
      role: 'user',
      text: 'What is it?',
      tag: { threadId: 'gone', title: 'Soft Actor-Critic', tool: 'graph' },
    }
    // A tag from before keys names no paper to bring back.
    expect(tagsFor()(gone, 0)).toEqual({
      tagLabel: 'Soft Actor-Critic › Citation Graph',
      tagHint:
        'Asked about the Citation Graph of Soft Actor-Critic. That paper has since been deleted.',
    })
    // One with keys offers to open it here again (v10.12.0).
    const keyed = { ...gone, tag: { ...gone.tag!, paperKeys: ['s2:sac'] } }
    const offered = tagsFor()(keyed, 0)
    expect(offered.tagHint).toMatch(/no longer in this exploration: click to open it here again/)
    expect(offered.onTagOpen).toBeTypeOf('function')
  })

  // Full screen, the chat is where a General tag leads already.
  it('full screen, a General tag goes nowhere and says only where it was asked', () => {
    const props = tagsFor(true)({ role: 'user', text: 'hello' }, 0)
    expect(props).toEqual({ tagLabel: 'General', tagHint: 'Asked as a general question.' })
    expect(tagsFor(true)(asked, 0).onTagOpen).toBeDefined()
  })

  it('lets a stale anchor go, so it never moves the chat later', () => {
    vi.useFakeTimers()
    const tags = tagsFor()
    tags(asked, 1).onTagOpen?.()
    vi.advanceTimersByTime(5000)
    expect(takeTurnAnchor('chat')).toBeNull()
  })
})

it('tags a question about a library source with it, a click opening it (v10.7.0)', () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  store.dispatch(explorationOpened(newExploration()))
  store.dispatch(sourcesAdded({ sources: [{ id: 'book1', title: 'Deep Learning' }] }))
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(Provider, { store }, children)
  const tags = renderHook(() => useTurnTags('chat', false), { wrapper }).result.current
  const question: ChatMsg = {
    role: 'user',
    text: 'What is a tensor?',
    tag: { threadId: '', title: 'Deep Learning', tool: 'library', sourceId: 'book1' },
  }
  const shown = tags(question, 0)
  expect(shown.tagLabel).toMatch(/Deep Learning/)
  expect(shown.tagHint).toMatch(/Click to open it there/)
  expect(shown.onTagOpen).toBeTypeOf('function')
})

describe('a tag whose place has gone (v10.12.0)', () => {
  /**
   * Tags over a store whose library holds the given sources.
   *
   * @param library The library's sources.
   * @param threads Threads the exploration holds besides its chat.
   * @returns The store and a way to read the tags afresh.
   */
  function over(library: string[], threads: ThreadRecord[] = []) {
    const store = configureStore({
      reducer: { workspace, transcript, explorations, library: librarySlice },
    })
    store.dispatch({
      type: loadLibrary.fulfilled.type,
      payload: { available: true, sources: library.map((id) => ({ id, title: id, kind: 'pdf' })) },
    })
    const record = newExploration()
    store.dispatch(explorationOpened({ ...record, threads: [...record.threads, ...threads] }))
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(Provider, { store }, children)
    const tags = () => renderHook(() => useTurnTags('chat', false), { wrapper }).result.current
    return { store, tags }
  }
  const aboutBook: ChatMsg = {
    role: 'user',
    text: 'What is a tensor?',
    tag: { threadId: '', title: 'Deep Learning', tool: 'library', sourceId: 'book1' },
  }

  it('offers to add back a source taken out of the exploration, and just opens it once back', () => {
    const { store, tags } = over(['book1'])
    const dropped = tags()(aboutBook, 0)
    expect(dropped.onTagOpen).toBeTypeOf('function')
    expect(dropped.tagHint).toMatch(/no longer in this exploration: click to add it back/)
    store.dispatch(sourcesAdded({ sources: [{ id: 'book1', title: 'Deep Learning' }] }))
    expect(tags()(aboutBook, 0).tagHint).toMatch(/Click to open it there/)
  })

  it('says a source removed from the library has been deleted', () => {
    const { tags } = over([])
    const shown = tags()(aboutBook, 0)
    expect(shown.onTagOpen).toBeUndefined()
    expect(shown.tagHint).toMatch(/That source has since been deleted/)
  })

  it('links a paper’s tag to the paper opened here again, in a new thread', () => {
    const question: ChatMsg = {
      role: 'user',
      text: 'What is attention?',
      tag: {
        threadId: 'deleted',
        title: 'Attention',
        tool: 'reader',
        paperKeys: ['s2:abc', 'arxiv:1706.03762'],
      },
    }
    expect(over([]).tags()(question, 0).tagHint).toMatch(/click to open it here again/)
    const { tags } = over(
      [],
      [
        {
          id: 'reopened',
          title: 'Attention Is All You Need',
          identity: 'openalex:W1',
          paper: { arxiv_id: '1706.03762' },
          data: { chat: [], layout: 'force' },
        } as unknown as ThreadRecord,
      ],
    )
    const shown = tags()(question, 0)
    expect(shown.onTagOpen).toBeTypeOf('function')
    // The label follows the paper's thread as it is now.
    expect(shown.tagLabel).toBe('Attention Is All You Need › Reader')
  })
})
