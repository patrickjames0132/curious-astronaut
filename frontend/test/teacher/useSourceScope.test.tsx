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
 * Hold a scope over a library of three, in an exploration holding none,
 * for its chat (or another chat added beside it).
 *
 * @param second Hold the scope for a second chat instead.
 * @returns The hook's result, a remount, the store and the chat's id.
 */
function setup(second = false) {
  const store = configureStore({ reducer: { explorations, library } })
  store.dispatch({
    type: loadLibrary.fulfilled.type,
    payload: { available: true, sources: [pdf('vol1'), pdf('vol2'), pdf('sutton')] },
  })
  const record = newExploration()
  const other = { ...record.threads[0], id: 'second chat' }
  store.dispatch(explorationOpened({ ...record, threads: [...record.threads, other] }))
  const chatId = second ? other.id : record.activeThreadId
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(Provider, { store }, children)
  const mount = (id = chatId) => renderHook(() => useSourceScope(id), { wrapper }).result
  return { result: mount(), mount, store, chatId, firstId: record.activeThreadId }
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

it('saves each chat’s unchecked sources with it, apart from other chats’ (2026-12-24)', () => {
  const { result, mount, store, chatId } = setup()
  act(() => {
    store.dispatch(
      sourcesAdded({
        sources: [
          { id: 'vol1', title: 'vol1' },
          { id: 'vol2', title: 'vol2' },
        ],
      }),
    )
  })
  act(() => result.current.toggle('vol1'))
  expect(result.current.scope).toEqual(['vol2'])
  // Saved on the chat's thread, so a reload brings it back.
  const { byId, activeId } = store.getState().explorations
  const thread = byId[activeId].threads.find((each) => each.id === chatId)!
  expect(thread.choices).toEqual({ excludedSources: ['vol1'] })
  // The view remounts (a view switch, another exploration and back).
  expect(mount().current.scope).toEqual(['vol2'])
  expect(mount('second chat').current.scope).toEqual(['vol1', 'vol2'])
  // Everything checked again is no choice at all.
  act(() => result.current.selectAll())
  expect(
    store.getState().explorations.byId[activeId].threads.find((each) => each.id === chatId)!
      .choices,
  ).toBeUndefined()
})
