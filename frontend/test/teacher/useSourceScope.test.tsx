// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Nova's Sources filter offers only the sources its exploration holds
 * (v10.7.0, Patrick), and always sends its scope as a list: the checked
 * ones, or none at all.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { act, renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { Provider } from 'react-redux'
import { expect, it } from 'vitest'
import type { Source } from '../../src/api'
import explorations, {
  explorationOpened,
  newExploration,
  sourceLeft,
  sourcesAdded,
} from '../../src/store/explorations'
import library, { loadLibrary } from '../../src/store/library'
import { useSourceScope } from '../../src/teacher/useSourceScope'

/**
 * A PDF in the library.
 *
 * @param id Its id.
 * @returns The source.
 */
const pdf = (id: string) => ({ id, title: id, kind: 'pdf' }) as Source

/**
 * Hold a scope over a library of three, in an exploration holding none.
 *
 * @returns The hook's result and the store.
 */
function setup(chatId = `chat-${Math.random()}`) {
  const store = configureStore({ reducer: { explorations, library } })
  store.dispatch({
    type: loadLibrary.fulfilled.type,
    payload: { available: true, sources: [pdf('vol1'), pdf('vol2'), pdf('sutton')] },
  })
  store.dispatch(explorationOpened(newExploration()))
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(Provider, { store }, children)
  return { result: renderHook(() => useSourceScope(chatId), { wrapper }).result, store }
}

it('offers nothing and searches nothing in an exploration holding no source', () => {
  const { result } = setup()
  expect(result.current.items).toEqual([])
  expect(result.current.scope).toEqual([])
})

it('offers the exploration’s sources in the order they joined, all checked', () => {
  const { result, store } = setup()
  act(() => {
    store.dispatch(sourcesAdded({ sources: [pdf('sutton'), pdf('vol1')] }))
  })
  expect(result.current.items.map((item) => item.id)).toEqual(['sutton', 'vol1'])
  expect(result.current.scope).toEqual(['sutton', 'vol1'])
  act(() => result.current.toggle('sutton'))
  expect(result.current.scope).toEqual(['vol1'])
  act(() => result.current.deselectAll())
  expect(result.current.scope).toEqual([])
  act(() => result.current.selectAll())
  expect(result.current.scope).toEqual(['sutton', 'vol1'])
})

it('checks a source that joins later, and drops one that leaves', () => {
  const { result, store } = setup()
  act(() => {
    store.dispatch(sourcesAdded({ sources: [pdf('vol1')] }))
  })
  act(() => result.current.toggle('vol1'))
  act(() => {
    store.dispatch(sourcesAdded({ sources: [pdf('vol2')] }))
  })
  expect(result.current.scope).toEqual(['vol2'])
  act(() => {
    const { activeId } = store.getState().explorations
    store.dispatch(sourceLeft({ explorationId: activeId, sourceId: 'vol2' }))
  })
  expect(result.current.items.map((item) => item.id)).toEqual(['vol1'])
  expect(result.current.scope).toEqual([])
})

it('keeps each chat’s unchecked sources across a remount, apart from other chats’ (2026-12-24)', () => {
  const first = setup('kept')
  act(() => {
    first.store.dispatch(
      sourcesAdded({
        sources: [
          { id: 'vol1', title: 'vol1' },
          { id: 'vol2', title: 'vol2' },
        ],
      }),
    )
  })
  act(() => first.result.current.toggle('vol1'))
  expect(first.result.current.scope).toEqual(['vol2'])
  // The view remounts (a view switch, another exploration and back).
  const again = setup('kept')
  act(() => {
    again.store.dispatch(
      sourcesAdded({
        sources: [
          { id: 'vol1', title: 'vol1' },
          { id: 'vol2', title: 'vol2' },
        ],
      }),
    )
  })
  expect(again.result.current.scope).toEqual(['vol2'])
  const other = setup('other')
  act(() => {
    other.store.dispatch(sourcesAdded({ sources: [{ id: 'vol1', title: 'vol1' }] }))
  })
  expect(other.result.current.scope).toEqual(['vol1'])
})
