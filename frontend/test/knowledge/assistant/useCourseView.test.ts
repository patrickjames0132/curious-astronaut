// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The course's view on a library source's thread (2026-12-22): its questions
 *   carry the source's tag marked as its Knowledge Graph (labelled so), are never placed
 *   elsewhere, and light concepts only for this source's course answers, not its Reader's.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { Provider } from 'react-redux'
import { expect, it } from 'vitest'
import workspace from '../../../src/store/workspace'
import transcript from '../../../src/store/transcript'
import explorations, {
  explorationOpened,
  newExploration,
  newSourceThread,
  sourceThreadOf,
  type ExplorationRecord,
} from '../../../src/store/explorations'
import highlight from '../../../src/store/highlight'
import { placePhrase, tagLabel } from '../../../src/store/chats'
import { useCourseView } from '../../../src/knowledge/assistant/useCourseView'
import type { ChatMsg, TurnTag } from '../../../src/api'
import { conversationStarted, selectChatKey } from '../../../src/store/transcript'

const BOOK = { id: 'book1', title: 'Deep Learning' }

/**
 * An exploration holding a source (v10.7.0, in place of its own space).
 *
 * @param source The source.
 * @returns The exploration.
 */
function holding(source: { id: string; title: string }): ExplorationRecord {
  const record = newExploration()
  return { ...record, threads: [...record.threads, newSourceThread(source)] }
}

/**
 * The course's view on the book's thread, over a chat holding the given turns.
 *
 * @param chat The dock's chat.
 * @returns The view.
 */
function viewOver(chat: ChatMsg[] = []) {
  const reducer = { workspace, transcript, explorations, highlight }
  const seed = configureStore({ reducer })
  const space = holding(BOOK)
  seed.dispatch(explorationOpened(space))
  const key = selectChatKey(seed.getState())
  seed.dispatch(conversationStarted(key))
  const state = seed.getState()
  const store = configureStore({
    reducer,
    preloadedState: {
      ...state,
      transcript: {
        ...state.transcript,
        byKey: { [key]: { ...state.transcript.byKey[key], chat } },
      },
    },
  })
  const thread = sourceThreadOf(space, BOOK.id)!
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(Provider, { store, children })
  return renderHook(() => useCourseView(thread), { wrapper }).result.current!
}

it('tags a source course’s questions with the source, as its Knowledge Graph, kept beside it', () => {
  const view = viewOver()
  expect(view.tag).toEqual({
    threadId: '',
    title: 'Deep Learning',
    tool: 'library',
    sourceId: 'book1',
    sourceTool: 'knowledge',
  })
  expect(view.placeable).toBe(false)
  expect(tagLabel(undefined, view.tag)).toBe('Deep Learning › Knowledge Graph')
  expect(placePhrase(undefined, view.tag)).toBe(
    'the Knowledge Graph of Deep Learning, in your library',
  )
})

it('owns only the source course’s answers, not its Reader’s', () => {
  const course = viewOver().tag
  const reader: TurnTag = {
    threadId: '',
    title: 'Deep Learning',
    tool: 'library',
    sourceId: 'book1',
  }
  const view = viewOver([
    { role: 'user', content: 'from the course', tag: course },
    { role: 'assistant', content: 'a', concepts: ['mdp'] },
    { role: 'user', content: 'from the Reader', tag: reader },
    { role: 'assistant', content: 'b' },
  ])
  expect(view.passages?.owns(1)).toBe(true)
  expect(view.passages?.owns(3)).toBe(false)
})
