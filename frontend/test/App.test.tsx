// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Shell reconciliation across repeated graph and General thread navigation,
 * where the assistant docks, and a library source's home and Reader in front of the shell
 * (2026-12-22).
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../src/App'
import workspace, { activateThread, loadGraph, goBackTo, openTool } from '../src/store/workspace'
import transcript from '../src/store/transcript'
import explorations, {
  explorationSourceIds,
  sourceThreadOf,
  threadReturnSet,
} from '../src/store/explorations'
import library, { loadLibrary } from '../src/store/library'
import { requestSourceOpen, requestSourceHome } from '../src/library/sourceRequest'
import { DEFAULT_SHAPE, setBuildShape } from '../src/graph/buildShape'
import { fetchGraphStream } from '../src/api'

vi.mock('../src/graph/GraphExplorer', () => ({
  default: ({ children }: { children: ReactNode }) => (
    <main data-testid="explorer">{children}</main>
  ),
}))
vi.mock('../src/teacher/Teacher', () => ({
  default: ({
    collapsed,
    onClose,
    dock,
    onDockChange,
    floating,
    onFloatChange,
  }: {
    collapsed?: boolean
    onClose?: () => void
    dock?: 'right' | 'bottom'
    onDockChange?: (dock: 'right' | 'bottom') => void
    floating?: boolean
    onFloatChange?: (floating: boolean) => void
  }) => (
    <aside
      data-testid="teacher"
      data-collapsed={String(!!collapsed)}
      data-dock={dock}
      data-floating={String(!!floating)}
    >
      {onClose && (
        <button type="button" onClick={onClose}>
          Close assistant
        </button>
      )}
      {onDockChange && (
        <button type="button" onClick={() => onDockChange(dock === 'right' ? 'bottom' : 'right')}>
          Flip dock
        </button>
      )}
      {onFloatChange && (
        <button type="button" onClick={() => onFloatChange(!floating)}>
          Toggle float
        </button>
      )}
    </aside>
  ),
}))
vi.mock('../src/tools/ToolCards', () => ({
  default: ({
    children,
    onOpen,
    onClose,
  }: {
    children: ReactNode
    onOpen: (tool: 'reader') => void
    onClose?: () => void
  }) => (
    <main data-testid="cards">
      <button type="button" onClick={() => onOpen('reader')}>
        Open the reader
      </button>
      {onClose && (
        <button type="button" onClick={onClose}>
          Close the home
        </button>
      )}
      {children}
    </main>
  ),
}))
vi.mock('../src/knowledge/KnowledgeNetwork', () => ({
  default: ({ children }: { children: ReactNode }) => (
    <main data-testid="knowledge">{children}</main>
  ),
}))
vi.mock('../src/reader/Reader', () => ({
  default: ({
    children,
    thread,
    goTo,
    onEscape,
  }: {
    children: ReactNode
    thread: { id: string }
    goTo?: { page: number } | null
    onEscape?: () => void
  }) => (
    <main data-testid="reader" data-thread={thread.id} data-page={goTo?.page ?? ''}>
      {onEscape && (
        <button type="button" onClick={onEscape}>
          Escape the reader
        </button>
      )}
      {children}
    </main>
  ),
}))
vi.mock('../src/criticisms/Criticisms', () => ({
  default: ({ children }: { children: ReactNode }) => (
    <main data-testid="criticisms">{children}</main>
  ),
}))
vi.mock('../src/shell/SideBar', () => ({ default: () => null }))
vi.mock('../src/library/Sources', () => ({ default: () => null }))
vi.mock('../src/settings/SettingsModal', () => ({ default: () => null }))
vi.mock('../src/tour/Tour', () => ({ default: () => null }))
vi.mock('../src/shell/useExplorations', () => ({
  useExplorations: () => ({ sessions: [], working: [], dropSource: async () => {} }),
}))
vi.mock('../src/api', async (original) => ({
  ...(await original<typeof import('../src/api')>()),
  getSettings: vi.fn().mockRejectedValue(new Error('Offline test')),
  listSources: vi.fn(async () => ({
    available: true,
    sources: [
      {
        id: 'book1',
        title: 'Sutton & Barto',
        kind: 'pdf',
        origin: 'sutton.pdf',
        pages: 548,
        n_chunks: 1200,
        created_at: '2026-12-04',
        paper: null,
        chunking: null,
      },
    ],
    default_chunking: null,
    max_tokens: 254,
  })),
  fetchGraphStream: vi.fn(async (seed: string) => ({
    seed: { id: seed, title: seed },
    nodes: [{ id: seed, rels: [], is_seed: true }],
    edges: [],
    counts: {},
  })),
}))
afterEach(() => {
  cleanup()
  localStorage.clear()
})
it('replaces the explorer rather than accumulating sibling panels when threads change', async () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  const general = store.getState().transcript.activeKey
  await act(async () => {
    await store.dispatch(loadGraph({ seed: 'first' }))
  })
  const first = store.getState().transcript.activeKey
  await act(async () => {
    await store.dispatch(loadGraph({ seed: 'second' }))
  })
  const second = store.getState().transcript.activeKey
  for (const key of [general, first, general, second, first, second, general, first]) {
    await act(async () => {
      await store.dispatch(activateThread(key))
    })
    expect(screen.queryAllByTestId('explorer')).toHaveLength(key === general ? 0 : 1)
    expect(screen.getAllByTestId('teacher')).toHaveLength(1)
  }
})

it('docks one assistant beside every view of a paper, behind one launcher when closed (v9.0.0)', async () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  const teacher = () => screen.getByTestId('teacher')
  const opener = () => screen.queryByRole('button', { name: 'Open Nova' })
  // A chat: the assistant is the landing surface, never collapsed.
  expect(teacher().dataset.collapsed).toBe('false')
  expect(opener()).toBeNull()

  await act(async () => {
    await store.dispatch(loadGraph({ seed: 'paper' }))
  })
  // Beside a paper it starts tucked away, with the astronaut to open it.
  expect(teacher().dataset.collapsed).toBe('true')
  fireEvent.click(opener()!)
  expect(teacher().dataset.collapsed).toBe('false')

  // Open beside every view, one panel throughout, no astronaut while it is.
  for (const tool of ['cards', 'knowledge', 'reader', 'reviews', 'graph'] as const) {
    await act(async () => {
      await store.dispatch(openTool(tool))
    })
    expect(teacher().dataset.collapsed).toBe('false')
    expect(opener()).toBeNull()
    expect(screen.getAllByTestId('teacher')).toHaveLength(1)
  }
  // Closed, the astronaut is back, over whichever view.
  fireEvent.click(screen.getByRole('button', { name: 'Close assistant' }))
  expect(teacher().dataset.collapsed).toBe('true')
  await act(async () => {
    await store.dispatch(openTool('reader'))
  })
  expect(opener()).toBeTruthy()
})

it('docks on the right or along the bottom, and remembers which (v9.0.0)', async () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  const { container } = render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  await act(async () => {
    await store.dispatch(loadGraph({ seed: 'paper' }))
  })
  const body = () => container.querySelector('.shell-body')!
  expect(screen.getByTestId('teacher').dataset.dock).toBe('right')
  expect(body().classList.contains('dock-bottom')).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Flip dock' }))
  expect(screen.getByTestId('teacher').dataset.dock).toBe('bottom')
  expect(body().classList.contains('dock-bottom')).toBe(true)
  expect(localStorage.getItem('ca.assistantDock')).toBe('bottom')
})

it('floats over the view, keeping the edge it goes back to (v9.15.0)', async () => {
  localStorage.setItem('ca.assistantDock', 'bottom')
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  const { container } = render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  await act(async () => {
    await store.dispatch(loadGraph({ seed: 'paper' }))
  })
  const body = () => container.querySelector('.shell-body')!
  expect(body().classList.contains('dock-bottom')).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Toggle float' }))
  // Out of the layout: the view gets the whole body back.
  expect(screen.getByTestId('teacher').dataset.floating).toBe('true')
  expect(body().classList.contains('dock-bottom')).toBe(false)
  expect(localStorage.getItem('ca.assistantFloat')).toBe('1')
  expect(screen.getByTestId('teacher').dataset.dock).toBe('bottom')
  fireEvent.click(screen.getByRole('button', { name: 'Toggle float' }))
  expect(body().classList.contains('dock-bottom')).toBe(true)
  expect(localStorage.getItem('ca.assistantFloat')).toBe('0')
})

it('puts “Back to reading” in the ↑’s place after a lesson opened from the Reader (v8.44.0)', async () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  await act(async () => {
    await store.dispatch(loadGraph({ seed: 'paper' }))
    await store.dispatch(openTool('reader'))
  })
  const state = store.getState().explorations
  const id = state.byId[state.activeId].activeThreadId
  await act(async () => {
    store.dispatch(threadReturnSet({ id, returnTo: { tool: 'reader', from: 'knowledge' } }))
    await store.dispatch(openTool('knowledge'))
  })
  // One way out, not two look-alike buttons side by side (Patrick).
  expect(screen.queryByRole('button', { name: 'Back to this paper’s cards' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Back to reading' }))
  await screen.findByTestId('reader')
  // Back in the Reader, the way back is spent; its ↑ is its own now, at
  // the top of the paper (the Reader is mocked here), never floating over it.
  expect(screen.queryByRole('button', { name: 'Back to reading' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Back to this paper’s cards' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Back to reading' })).toBeNull()
})

it('puts “Back to Criticisms” in the ↑’s place after a citing paper shown from them', async () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  await act(async () => {
    await store.dispatch(loadGraph({ seed: 'paper' }))
    await store.dispatch(openTool('reviews'))
  })
  const state = store.getState().explorations
  const id = state.byId[state.activeId].activeThreadId
  await act(async () => {
    store.dispatch(threadReturnSet({ id, returnTo: { tool: 'reviews', from: 'graph' } }))
    await store.dispatch(openTool('graph'))
  })
  expect(screen.queryByRole('button', { name: 'Back to this paper’s cards' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Back to reading' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Back to Criticisms' }))
  await screen.findByTestId('criticisms')
  // Back on Criticisms the way back is spent, and the app draws no ↑ of its
  // own: the card draws it (with Back to top), as the Reader does.
  expect(screen.queryByRole('button', { name: 'Back to Criticisms' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Back to this paper’s cards' })).toBeNull()
})

it('opens the dock when the full-screen chat takes the reader to a paper (v9.0.0)', async () => {
  const { KEEP_CHAT_EVENT } = await import('../src/assistant/keepChatInView')
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  await act(async () => {
    await store.dispatch(loadGraph({ seed: 'paper' }))
  })
  expect(screen.getByTestId('teacher').dataset.collapsed).toBe('true')
  act(() => {
    window.dispatchEvent(new Event(KEEP_CHAT_EVENT))
  })
  expect(screen.getByTestId('teacher').dataset.collapsed).toBe('false')
})

it('keeps the ↑ live over a build, and leaves the build off the cards', async () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  await act(async () => {
    await store.dispatch(loadGraph({ seed: 'paper' }))
    await store.dispatch(openTool('graph'))
  })
  // A build under way (a rebuild, say): its card and scrim over the graph.
  act(() => {
    store.dispatch({ type: 'workspace/loadGraph/pending', meta: { requestId: 'r', arg: {} } })
  })
  expect(screen.getByText('Building graph…')).toBeTruthy()
  const back = screen.getByRole('button', { name: 'Back to this paper’s cards' })
  // Above the scrim, so it can be clicked (it sat under it, looking disabled).
  expect(back.closest('.tool-nav')?.classList.contains('over-scrim')).toBe(true)
  fireEvent.click(back)
  await screen.findByTestId('cards')
  // On the cards, the build is its card's ring, not a card over them.
  expect(screen.queryByText('Building graph…')).toBeNull()
  expect(document.querySelector('.canvas-scrim')).toBeNull()
})

it('keeps a background build off the other tools opened from the cards', async () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  await act(async () => {
    await store.dispatch(loadGraph({ seed: 'paper' }))
    await store.dispatch(openTool('graph'))
  })
  act(() => {
    store.dispatch({ type: 'workspace/loadGraph/pending', meta: { requestId: 'r', arg: {} } })
  })
  expect(screen.getByText('Building graph…')).toBeTruthy()
  // Backed out mid-build, then on to a tool that never needed the graph:
  // the build card used to come back over it.
  await act(async () => {
    await store.dispatch(openTool('cards'))
    await store.dispatch(openTool('knowledge'))
  })
  expect(store.getState().workspace.loading).toBe(true)
  expect(screen.queryByText('Building graph…')).toBeNull()
  expect(document.querySelector('.canvas-scrim')).toBeNull()
  const back = screen.getByRole('button', { name: 'Back to this paper’s cards' })
  expect(back.closest('.tool-nav')?.classList.contains('over-scrim')).toBe(false)
  // Back on the graph it's waiting on, the build covers it again.
  await act(async () => {
    await store.dispatch(openTool('graph'))
  })
  expect(screen.getByText('Building graph…')).toBeTruthy()
})

it('opens a library source on its home, a citation in its Reader at the page (2026-12-22)', async () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  await act(async () => {
    await store.dispatch(loadLibrary())
  })
  const active = store.getState().explorations.activeId
  // A Sources row: the source's home, its thread added to the exploration
  // Nova is in (v10.7.0) rather than a space of its own.
  act(() => requestSourceHome('book1'))
  await screen.findByTestId('cards')
  expect(store.getState().explorations.activeId).toBe(active)
  const record = store.getState().explorations.byId[active]
  expect(explorationSourceIds(record)).toEqual(['book1'])
  const threadId = sourceThreadOf(record, 'book1')!.id
  // Its Reader card, then the ↑'s move back: the source's thread, by id.
  fireEvent.click(screen.getByRole('button', { name: 'Open the reader' }))
  const reader = await screen.findByTestId('reader')
  expect(reader.dataset.thread).toBe(threadId)
  fireEvent.click(screen.getByRole('button', { name: 'Escape the reader' }))
  await screen.findByTestId('cards')
  // A citation: straight into the Reader at its page.
  act(() => requestSourceOpen('book1', 12))
  expect((await screen.findByTestId('reader')).dataset.page).toBe('12')
  fireEvent.click(screen.getByRole('button', { name: 'Escape the reader' }))
  await screen.findByTestId('cards')
  // Esc on the home closes the source, as it closed the viewer.
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByTestId('cards')).toBeNull()
})

it('goes back from a lesson’s book figure to the paper’s lesson (2027-01-01)', async () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  await act(async () => {
    await store.dispatch(loadLibrary())
    await store.dispatch(loadGraph({ seed: 'paper' }))
    await store.dispatch(openTool('knowledge'))
  })
  const record = () => {
    const { byId, activeId } = store.getState().explorations
    return byId[activeId]
  }
  const paper = record().activeThreadId
  const wayBack = { tool: 'knowledge' as const, from: 'reader' as const, threadId: paper }
  act(() => requestSourceOpen('book1', 12, undefined, undefined, undefined, wayBack))
  await screen.findByTestId('reader')
  expect(sourceThreadOf(record(), 'book1')!.returnTo).toEqual(wayBack)
  await act(async () => {
    await store.dispatch(goBackTo({ threadId: paper, tool: 'knowledge' }))
  })
  // The book is closed, and the paper's Knowledge Graph is there behind it.
  expect(screen.queryByTestId('reader')).toBeNull()
  expect(record().activeThreadId).toBe(paper)
  expect(record().threads.find((thread) => thread.id === paper)!.tool).toBe('knowledge')
  // The book opened again from elsewhere doesn't lead back to that lesson.
  act(() => requestSourceOpen('book1', 3))
  await screen.findByTestId('reader')
  expect(sourceThreadOf(record(), 'book1')!.returnTo).toBeUndefined()
})

it('rebuilds the graph on screen once when a saved build shape changes (2026-12-28)', async () => {
  const store = configureStore({ reducer: { workspace, transcript, explorations, library } })
  render(
    <Provider store={store}>
      <App />
    </Provider>,
  )
  await act(async () => {
    await store.dispatch(loadGraph({ seed: 'paper' }))
  })
  const builds = vi.mocked(fetchGraphStream)
  builds.mockClear()
  // What the settings modal's Save does: one write of the whole shape.
  await act(async () => {
    setBuildShape({ ...DEFAULT_SHAPE, adaptive: false, nodesPerBand: 30 })
  })
  await waitFor(() => expect(builds).toHaveBeenCalledTimes(1))
  // A shape that builds the same graph (adaptive ignores the bands) doesn't.
  await act(async () => {
    setBuildShape(DEFAULT_SHAPE)
  })
  await waitFor(() => expect(builds).toHaveBeenCalledTimes(2))
  await act(async () => {
    setBuildShape({ ...DEFAULT_SHAPE, nodesPerBand: 40 })
  })
  expect(builds).toHaveBeenCalledTimes(2)
})
