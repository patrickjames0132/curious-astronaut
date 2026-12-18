// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Navigation and persistence contracts formerly tested against useAutosave.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { act, cleanup, renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import workspace, {
  viewFiltersSet,
  loadGraph,
  deleteThread,
  newGeneralChat,
} from '../../src/store/workspace'
import explorations, { threadEdited, threadRenamed } from '../../src/store/explorations'
import transcript, {
  backgroundDiscovery,
  tokenAppended,
  turnStarted,
  turnCompleted,
  streamStarted,
  streamEnded,
} from '../../src/store/transcript'
import { useExplorations } from '../../src/shell/useExplorations'
import type { SaveSessionBody, SavedSession } from '../../src/api'

function makeStore() {
  return configureStore({ reducer: { workspace, transcript, explorations } })
}
function setup(store = makeStore()) {
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(Provider, { store }, children)
  return { ...renderHook(() => useExplorations(), { wrapper }), store }
}
async function tick() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1800)
  })
}
let saved: SaveSessionBody[]
beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  saved = []
  vi.spyOn(api, 'listSessions').mockResolvedValue([])
  vi.spyOn(api, 'saveSession').mockImplementation(async (body) => {
    saved.push(body)
    return { id: body.id, name: body.name } as never
  })
  vi.spyOn(api, 'titleForConversation').mockResolvedValue(null)
  vi.spyOn(api, 'deleteSession').mockResolvedValue(true)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => ({ summary: null }) })),
  )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('exploration persistence', () => {
  it('does not save an untouched landing page', async () => {
    setup()
    await tick()
    expect(saved).toEqual([])
  })
  it('debounces tokens, saves completed prose, and keeps one row id', async () => {
    const { store } = setup()
    act(() => {
      store.dispatch(streamStarted('run'))
      store.dispatch(turnStarted('Why attention?'))
    })
    for (const text of ['Because ', 'it ', 'scales.']) {
      act(() => {
        store.dispatch(tokenAppended(text))
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200)
      })
    }
    expect(saved).toHaveLength(0)
    act(() => {
      store.dispatch(turnCompleted())
      store.dispatch(streamEnded('run'))
    })
    await tick()
    await tick()
    expect(saved.at(-1)?.exploration?.threads[0].data.chat[1].text).toBe('Because it scales.')
    const id = saved[0].id
    act(() => {
      store.dispatch(turnStarted('Follow up'))
      store.dispatch(tokenAppended('Answer'))
      store.dispatch(turnCompleted())
    })
    await tick()
    expect(saved.every((body) => body.id === id)).toBe(true)
    // Twice: the exploration's name, and (v8.31.0) its first chat's.
    expect(api.titleForConversation).toHaveBeenCalledTimes(2)
  })
  it('re-summarizes a title from every question asked, and keeps the name on a null', async () => {
    vi.spyOn(api, 'renameSession').mockResolvedValue(true as never)
    const { result, store } = setup()
    act(() => {
      store.dispatch(turnStarted('Why attention?'))
      store.dispatch(turnCompleted())
      store.dispatch(turnStarted('And why multiple heads?'))
      store.dispatch(turnCompleted())
    })
    await tick()
    const id = store.getState().explorations.activeId
    vi.mocked(api.titleForConversation).mockResolvedValueOnce('Attention heads')
    await act(async () => {
      await result.current.resummarize(id)
    })
    expect(api.titleForConversation).toHaveBeenLastCalledWith([
      'Why attention?',
      'And why multiple heads?',
    ])
    expect(store.getState().explorations.byId[id].title).toBe('Attention heads')
    expect(api.renameSession).toHaveBeenCalledWith(id, 'Attention heads')

    vi.mocked(api.titleForConversation).mockResolvedValueOnce(null)
    await act(async () => {
      await result.current.resummarize(id)
    })
    expect(store.getState().explorations.byId[id].title).toBe('Attention heads')
  })
  it('saves without awaiting a stalled titler, including at pagehide', async () => {
    vi.mocked(api.titleForConversation).mockImplementation(() => new Promise(() => {}))
    const { store } = setup()
    act(() => {
      store.dispatch(turnStarted('Keep these words'))
    })
    await tick()
    expect(saved[0].name).toBe('Keep these words')
    act(() => {
      store.dispatch(tokenAppended('Partial answer'))
    })
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(saved.at(-1)?.exploration?.threads[0].data.chat[1].text).toBe('Partial answer')
  })
  it('writes the exploration being left, gives the next one its own id, and retains background updates', async () => {
    const { result, store } = setup()
    const first = store.getState().transcript.activeKey
    act(() => {
      store.dispatch(streamStarted('run'))
      store.dispatch(turnStarted('First'))
      result.current.create()
    })
    act(() => {
      store.dispatch(turnStarted('Second'))
      store.dispatch(tokenAppended('Late first answer', first))
      store.dispatch(streamEnded('run', first))
    })
    await tick()
    await tick()
    const firstSaved = saved.findLast(
      (body) => body.exploration?.threads[0].data.chat[0]?.text === 'First',
    )!
    const secondSaved = saved.findLast(
      (body) => body.exploration?.threads[0].data.chat[0]?.text === 'Second',
    )!
    expect(firstSaved.id).not.toBe(secondSaved.id)
    expect(firstSaved.exploration?.threads[0].data.chat[1].text).toBe('Late first answer')
  })
  it('does not rewrite a legacy save merely by opening it, but saves a subsequent reply in place', async () => {
    vi.spyOn(api, 'getSession').mockResolvedValue({
      id: 'old',
      name: 'My name',
      data: {
        layout: 'timeline',
        chat: [
          { role: 'user', text: 'Old question' },
          { role: 'assistant', text: 'Old answer' },
        ],
      },
    } as SavedSession)
    const { result, store } = setup()
    await act(async () => {
      await result.current.open('old')
    })
    await tick()
    expect(saved).toEqual([])
    act(() => {
      store.dispatch(turnStarted('New question'))
    })
    await tick()
    expect(saved.at(-1)?.id).toBe('old')
    expect(saved.at(-1)?.name).toBe('My name')
    expect(api.titleForConversation).not.toHaveBeenCalled()
  })
  it('saves an explicit filter edit without requiring another message', async () => {
    const { store } = setup()
    act(() => {
      store.dispatch(turnStarted('A question'))
    })
    await tick()
    const count = saved.length
    act(() => {
      store.dispatch(threadEdited())
      store.dispatch(
        viewFiltersSet({
          enabled: ['seed'],
          yearLo: 2000,
          yearHi: 2026,
          citeLo: 0,
          citeHi: 100,
          relCaps: {},
        }),
      )
    })
    await tick()
    expect(saved.length).toBeGreaterThan(count)
    expect(saved.at(-1)?.exploration?.threads[0].data.viewFilters?.yearLo).toBe(2000)
  })
  it('restores discoveries received while another exploration is active', async () => {
    vi.spyOn(api, 'fetchGraphStream').mockResolvedValue({
      seed: { id: 'seed', title: 'Seed' },
      nodes: [],
      edges: [],
    } as never)
    const { store, result } = setup()
    await act(async () => {
      await store.dispatch(loadGraph({ seed: 'seed' }))
    })
    const id = store.getState().explorations.activeId
    const key = store.getState().transcript.activeKey
    act(() => {
      result.current.create()
      store.dispatch(
        backgroundDiscovery(
          { nodes: [{ id: 'new-paper', title: 'New paper' } as never], edges: [] },
          key,
        ),
      )
    })
    await act(async () => {
      await result.current.open(id)
    })
    expect(store.getState().workspace.discoveredNodes.map((node) => node.id)).toContain('new-paper')
    expect(store.getState().transcript.byKey[key].pendingDiscoveries.nodes).toEqual([])
  })
  it('persists deletion of the last graph even when the chat is empty', async () => {
    vi.spyOn(api, 'fetchGraphStream').mockResolvedValue({
      seed: { id: 'only', title: 'Only graph' },
      nodes: [],
      edges: [],
    } as never)
    const { store } = setup()
    await act(async () => {
      await store.dispatch(loadGraph({ seed: 'only' }))
    })
    await tick()
    const key = store.getState().transcript.activeKey
    await act(async () => {
      await store.dispatch(deleteThread(key))
    })
    await tick()
    expect(saved.at(-1)?.exploration?.threads).toHaveLength(1)
    expect(saved.at(-1)?.exploration?.threads[0].title).toBe('New chat')
  })
  it('drops all owned conversations on deletion so late tokens cannot resurrect them', async () => {
    const { result, store } = setup()
    const id = store.getState().explorations.activeId
    const key = store.getState().transcript.activeKey
    act(() => {
      store.dispatch(turnStarted('Delete me'))
    })
    await tick()
    await act(async () => {
      await result.current.remove(id)
    })
    const count = saved.length
    act(() => {
      store.dispatch(tokenAppended('Late', key))
    })
    await tick()
    expect(saved).toHaveLength(count)
    expect(store.getState().transcript.byKey[key]).toBeUndefined()
  })
})

describe('naming a new General chat (v8.31.0)', () => {
  /** The active thread's title.
   * @param store The store.
   * @returns Its title.
   */
  const title = (store: ReturnType<typeof makeStore>) => {
    const state = store.getState()
    const record = state.explorations.byId[state.explorations.activeId]
    return record.threads.find((thread) => thread.id === record.activeThreadId)!.title
  }
  /** Ask and answer once in the active chat.
   * @param store The store.
   */
  const exchange = (store: ReturnType<typeof makeStore>) =>
    act(() => {
      store.dispatch(turnStarted('Attached: @Playing Atari\n\nwhat is a replay buffer?'))
      store.dispatch(tokenAppended('A store of past transitions.'))
      store.dispatch(turnCompleted())
    })

  it('names it from its first exchange, once answered', async () => {
    const { store } = setup()
    await act(async () => {
      await store.dispatch(newGeneralChat())
    })
    vi.mocked(api.titleForConversation).mockResolvedValue('Replay buffers')
    act(() => {
      store.dispatch(turnStarted('what is a replay buffer?'))
    })
    await tick()
    expect(title(store)).toBe('New chat')
    exchange(store)
    await tick()
    expect(title(store)).toBe('Replay buffers')
  })

  it('names an old exploration’s General chat after its next exchange, not on opening', async () => {
    vi.spyOn(api, 'getSession').mockResolvedValue({
      id: 'old',
      name: 'My name',
      data: {
        layout: 'timeline',
        chat: [
          { role: 'user', text: 'Old question' },
          { role: 'assistant', text: 'Old answer' },
        ],
      },
    } as SavedSession)
    vi.mocked(api.titleForConversation).mockResolvedValue('Replay buffers')
    const { result, store } = setup()
    await act(async () => {
      await result.current.open('old')
    })
    await tick()
    // Answered already, but opening it names nothing.
    expect(title(store)).toBe('General')
    expect(api.titleForConversation).not.toHaveBeenCalled()
    exchange(store)
    await tick()
    expect(title(store)).toBe('Replay buffers')
  })

  it('falls back to the question, without its attachments, when the titler has none', async () => {
    const { store } = setup()
    await act(async () => {
      await store.dispatch(newGeneralChat())
    })
    exchange(store)
    await tick()
    expect(title(store)).toBe('what is a replay buffer?')
  })

  it("never overwrites the reader's own name", async () => {
    const { store } = setup()
    await act(async () => {
      await store.dispatch(newGeneralChat())
    })
    let finish: (title: string) => void = () => {}
    vi.mocked(api.titleForConversation).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    )
    exchange(store)
    await tick()
    const state = store.getState()
    const id = state.explorations.byId[state.explorations.activeId].activeThreadId
    act(() => {
      store.dispatch(threadRenamed({ id, title: 'Mine' }))
    })
    await act(async () => finish('Replay buffers'))
    expect(title(store)).toBe('Mine')
  })
})

describe('a library source’s space (v9.31.0)', () => {
  const BOOK = { id: 'book1', title: 'Deep Learning' }

  it('counts an answer running in a space as the library’s, not an exploration’s', async () => {
    vi.spyOn(api, 'fetchLibrarySpace').mockResolvedValue(null)
    const { result, store } = setup()
    await act(async () => {
      await result.current.openSpace(BOOK)
    })
    act(() => {
      store.dispatch(streamStarted('run'))
      store.dispatch(turnStarted('What is a tensor?'))
    })
    // Spaces are never listed, so the rail's dots and 🔭 leave it to the Library item.
    expect(result.current.working).toEqual([])
    expect(result.current.libraryAnswering).toBe(true)
    act(() => {
      store.dispatch(streamEnded('run'))
    })
    expect(result.current.libraryAnswering).toBe(false)
  })

  it('opens a new space, saves it with its first question, and goes back on closing', async () => {
    const lookup = vi.spyOn(api, 'fetchLibrarySpace').mockResolvedValue(null)
    const { result, store } = setup()
    const home = store.getState().explorations.activeId
    await act(async () => {
      await result.current.openSpace(BOOK)
    })
    expect(lookup).toHaveBeenCalledWith('book1')
    const space = store.getState().explorations.byId[store.getState().explorations.activeId]
    expect(space.library).toEqual({ sourceId: 'book1' })
    expect(space.title).toBe('Deep Learning')
    await tick()
    expect(saved).toEqual([]) // nothing asked yet: nothing saved

    act(() => {
      store.dispatch(turnStarted('What is a tensor?'))
    })
    await tick()
    const body = saved.findLast((each) => each.id === space.id)!
    expect(body.exploration?.library).toEqual({ sourceId: 'book1' })
    expect(body.name).toBe('Deep Learning')

    // Opening it again from inside is a no-op; from elsewhere it comes back.
    await act(async () => {
      await result.current.openSpace(BOOK)
    })
    await act(async () => {
      await result.current.closeSpace()
    })
    expect(store.getState().explorations.activeId).toBe(home)
    await act(async () => {
      await result.current.openSpace(BOOK)
    })
    expect(store.getState().explorations.activeId).toBe(space.id)
    expect(lookup).toHaveBeenCalledTimes(1) // the second time it was in memory
  })

  it('reopens a saved space', async () => {
    vi.spyOn(api, 'fetchLibrarySpace').mockResolvedValue('space1')
    vi.spyOn(api, 'getSession').mockResolvedValue({
      id: 'space1',
      name: 'Deep Learning',
      data: {
        layout: 'force',
        chat: [],
        exploration: {
          version: 1,
          activeThreadId: 'chat1',
          chatId: 'chat1',
          library: { sourceId: 'book1' },
          threads: [
            {
              id: 'chat1',
              title: 'Tensors',
              identity: null,
              data: { chat: [{ role: 'user', text: 'What is a tensor?' }], layout: 'force' },
            },
          ],
        },
      },
    } as SavedSession)
    const { result, store } = setup()
    await act(async () => {
      await result.current.openSpace(BOOK)
    })
    const state = store.getState()
    expect(state.explorations.activeId).toBe('space1')
    expect(state.explorations.byId.space1.library).toEqual({ sourceId: 'book1' })
    expect(state.transcript.byKey.chat1.chat[0].text).toBe('What is a tensor?')
  })

  it('drops a removed source’s space, leaving it first when it’s open', async () => {
    vi.spyOn(api, 'fetchLibrarySpace').mockResolvedValue(null)
    const { result, store } = setup()
    const home = store.getState().explorations.activeId
    await act(async () => {
      await result.current.openSpace(BOOK)
    })
    const space = store.getState().explorations.activeId
    await act(async () => {
      await result.current.dropSpace('book1')
    })
    expect(store.getState().explorations.activeId).toBe(home)
    expect(store.getState().explorations.byId[space]).toBeUndefined()
  })
})
