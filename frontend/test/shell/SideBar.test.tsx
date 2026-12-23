// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Shared row controls and exploration-owned collapsible thread navigation.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { setOpening } from '../../src/skylab/readerTrip'
import { configureStore } from '@reduxjs/toolkit'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider, useSelector } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import SideBar from '../../src/shell/SideBar'
import workspace, { loadGraph, openThread } from '../../src/store/workspace'
import transcript, { turnStarted } from '../../src/store/transcript'
import { takeDraft } from '../../src/teacher/composerDraft'
import explorations, { explorationOpened, newExploration } from '../../src/store/explorations'
import * as api from '../../src/api'
import { forgetBusy, markBusy } from '../../src/tools/busy'
import library, { arrivalDropped, arrivalsAdded } from '../../src/store/library'
import highlight from '../../src/store/highlight'
import { SOURCE_OPEN_EVENT } from '../../src/library/sourceRequest'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  forgetBusy()
  // The sections remember being folded, and jsdom's storage outlives a test.
  localStorage.removeItem('ca.railSection.explorations')
  localStorage.removeItem('ca.railSection.library')
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
})

/** Mount the actual sidebar with an exploration containing one graph.
 * @returns Store and parent record for navigation assertions.
 */
async function setup(open = true, working = false, libraryAnswering = false) {
  vi.spyOn(api, 'fetchGraphStream').mockResolvedValue({
    seed: { id: 'paper', title: 'Graph paper' },
    nodes: [],
    edges: [],
    counts: {},
  } as never)
  vi.spyOn(api, 'listSources').mockResolvedValue({
    available: true,
    sources: [
      {
        id: 'book1',
        title: 'Deep Learning',
        kind: 'pdf',
        origin: null,
        pages: 10,
        n_chunks: 20,
        created_at: '2026-12-04',
        paper: null,
      },
    ],
  })
  const store = configureStore({
    reducer: { workspace, transcript, explorations, library, highlight },
  })
  const record = newExploration('saved')
  record.title = 'Saved exploration'
  store.dispatch(explorationOpened(record))
  await store.dispatch(loadGraph({ seed: 'paper' }))
  function Harness() {
    const activeId = useSelector(
      (state: ReturnType<typeof store.getState>) => state.explorations.activeId,
    )
    return (
      <SideBar
        open={open}
        onToggle={() => {}}
        onToggleSkylab={() => {}}
        skylabOpen={false}
        onNewGraph={() => store.dispatch(explorationOpened(newExploration()))}
        sessions={[{ id: record.id, name: record.title } as api.SavedSessionMeta]}
        openSessionId={activeId}
        onOpenSession={() => {}}
        onRenameSession={() => {}}
        onResummarizeSession={() => {}}
        onDeleteSession={() => {}}
        onOpenSettings={() => {}}
        onStartTour={() => {}}
        theme="dark"
        onToggleTheme={() => {}}
        provider="s2"
        onProviderChange={() => {}}
        loadingGraph={false}
        workingSessionIds={working ? [record.id] : []}
        libraryAnswering={libraryAnswering}
        answeringSources={libraryAnswering ? ['book1'] : []}
      />
    )
  }
  render(
    <Provider store={store}>
      <Harness />
    </Provider>,
  )
  return { store, record }
}

it('collapses children under their own parent and hides them when starting a new exploration', async () => {
  await setup()
  // The open rail has no 🔭 button (its heading folds the list instead).
  expect(screen.queryByRole('button', { name: 'Explorations', expanded: false })).toBeNull()
  expect(screen.getByText('New chat')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Collapse Saved exploration' }))
  expect(screen.queryByText('New chat')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Expand Saved exploration' }))
  expect(screen.getByText('New chat')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'New Exploration' }))
  expect(screen.queryByText('New chat')).toBeNull()
  expect(screen.queryByText('Graph paper')).toBeNull()
  expect(
    screen.getByRole('button', { name: 'Expand Saved exploration' }).getAttribute('aria-expanded'),
  ).toBe('false')
})

it('uses the existing menu and inline rename, then deletes a graph thread into General', async () => {
  const { store, record } = await setup()
  const graphId = store.getState().transcript.activeKey
  fireEvent.click(screen.getByRole('button', { name: 'Options for Graph paper' }))
  expect(screen.getByRole('menuitem', { name: /Delete/ })).toBeTruthy()
  fireEvent.click(screen.getByRole('menuitem', { name: /Rename/ }))
  const input = screen.getByRole('textbox', { name: 'Rename Graph paper' })
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  fireEvent.change(input, { target: { value: 'Renamed graph' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(screen.getByText('Renamed graph')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Options for Renamed graph' }))
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: /Delete/ })))
  await waitFor(() => expect(screen.queryByText('Renamed graph')).toBeNull())
  expect(store.getState().transcript.activeKey).toBe(record.activeThreadId)
  expect(store.getState().workspace.graph).toBeNull()
  expect(store.getState().transcript.byKey[graphId]).toBeUndefined()
})

it('groups chats and papers, each with its ＋, and lets even the last chat go beside a paper', async () => {
  const { store } = await setup()
  expect(screen.getByRole('button', { name: 'Collapse Chats' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Collapse Papers' })).toBeTruthy()
  // The only chat, still empty: beside a paper it can go too (2026-12-18),
  // leaving the exploration with no chats.
  fireEvent.click(screen.getByRole('button', { name: 'Options for New chat' }))
  expect(screen.getByRole('menuitem', { name: /Rename/ })).toBeTruthy()
  expect(screen.getByRole('menuitem', { name: /Delete/ })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Options for New chat' }))
  // The first chat is empty, so the ＋ reuses it rather than adding another.
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start a new chat' })))
  expect(screen.queryByText('New chat (2)')).toBeNull()
  // Once it holds a turn, the ＋ adds one.
  await act(async () => {
    await store.dispatch(openThread(chatId(store)))
  })
  act(() => {
    store.dispatch(turnStarted('what is superposition?'))
  })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start a new chat' })))
  await waitFor(() => expect(screen.getByText('New chat (2)')).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: 'Options for New chat (2)' }))
  expect(screen.getByRole('menuitem', { name: /Delete/ })).toBeTruthy()
  // Folding a group hides its rows only.
  fireEvent.click(screen.getByRole('button', { name: 'Collapse Papers' }))
  expect(screen.queryByText('Graph paper')).toBeNull()
  expect(screen.getByText('New chat (2)')).toBeTruthy()
})

it('the Papers ＋ opens a chat with @ typed, which stays a chat', async () => {
  const { store } = await setup()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Find a paper/ })))
  const state = store.getState()
  const record = state.explorations.byId[state.explorations.activeId]
  const active = record.threads.find((thread) => thread.id === record.activeThreadId)!
  expect(active.identity).toBeNull()
  // Addressed to the chat it opened, so the composer being left can't take it.
  expect(takeDraft('another-chat')).toBeNull()
  expect(takeDraft(active.id)).toBe('@')
})

/** The first chat's id.
 * @param store The test store.
 * @returns Its thread id.
 */
function chatId(store: { getState: () => { explorations: ReturnType<typeof explorations> } }) {
  const state = store.getState()
  const record = state.explorations.byId[state.explorations.activeId]
  return record.threads.find((thread) => !thread.identity)!.id
}

it('re-summarizes a chat from every question it holds; a paper has no Re-summarize', async () => {
  const { store } = await setup()
  await act(async () => {
    await store.dispatch(openThread(chatId(store)))
  })
  act(() => {
    store.dispatch(turnStarted('Attached: @Playing Atari\n\nwhat is a replay buffer?'))
    store.dispatch(turnStarted('and off-policy correction?'))
  })
  const titler = vi.spyOn(api, 'titleForConversation').mockResolvedValue('Off-policy learning')
  fireEvent.click(screen.getByRole('button', { name: 'Options for New chat' }))
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: /Re-summarize/ })))
  expect(titler).toHaveBeenCalledWith(['what is a replay buffer?', 'and off-policy correction?'])
  await waitFor(() => expect(screen.getByText('Off-policy learning')).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: 'Options for Graph paper' }))
  expect(screen.queryByRole('menuitem', { name: /Re-summarize/ })).toBeNull()
})

it('opens the exploration tree from the folded rail and closes after selecting a thread', async () => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true
    },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false
      this.dispatchEvent(new Event('close'))
    },
  })
  await setup(false)
  expect(screen.queryByText('Saved exploration')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Explorations' }))
  expect(screen.getByRole('dialog', { name: 'Explorations' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Collapse Saved exploration' }))
  expect(screen.queryByText('Graph paper')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Expand Saved exploration' }))
  await act(async () => fireEvent.click(screen.getByText('Graph paper')))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('button', { name: 'Explorations' }).getAttribute('aria-expanded')).toBe(
    'false',
  )
})

it('bubbles the beaker while a place link opens its paper, open or folded', async () => {
  await setup()
  const skylab = () => document.querySelector<HTMLElement>('.rail-skylab')!
  expect(skylab().querySelector('.spin')).toBeNull()
  act(() => setOpening('Playing Atari'))
  expect(screen.getByRole('status', { name: 'Opening the Reader' })).toBeTruthy()
  expect(skylab().title).toBe('Opening Playing Atari in the Reader…')
  // Open, the beaker bubbles too (v9.75.0), beside the spinner.
  expect(skylab().querySelector('.rail-glyph .skylab-bubbling')).toBeTruthy()
  cleanup()
  await setup(false)
  // Folded, the beaker bubbles.
  expect(skylab().querySelectorAll('.rail-glyph .skylab-bubbling .skylab-bubble')).toHaveLength(3)
  expect(skylab().querySelector('.spin')).toBeNull()
  act(() => setOpening(null))
  expect(skylab().querySelector('.skylab-bubbling')).toBeNull()
})

it('says Running… on Skylab while a notebook runs, naming it, open or folded', async () => {
  await setup()
  const skylab = () => document.querySelector<HTMLElement>('.rail-skylab')!
  let release = () => {}
  act(() => {
    release = markBusy('skylab:Deep RL/Playing Atari/dqn.ipynb')
  })
  const status = screen.getByRole('status', { name: 'Skylab: running dqn.ipynb' })
  expect(status.textContent).toBe('Running…')
  expect(skylab().title).toContain('Running: dqn.ipynb')
  expect(skylab().querySelector('.rail-glyph .skylab-bubbling')).toBeTruthy()
  cleanup()
  await setup(false)
  // Folded, the beaker bubbles alone.
  expect(skylab().querySelector('.rail-glyph .skylab-bubbling')).toBeTruthy()
  act(() => release())
  expect(skylab().querySelector('.skylab-bubbling')).toBeNull()
})

it('sparkles about the telescope while an exploration is still answering, open or folded', async () => {
  await setup(false)
  const idle = screen.getByRole('button', { name: 'Explorations' })
  expect(idle.querySelector('.telescope-sparkle')).toBeNull()
  expect(idle.textContent).toBe('🔭')
  cleanup()
  await setup(false, true)
  const working = screen.getByRole('button', { name: 'Explorations — an answer is still coming' })
  // The emoji itself stays; three sparkles twinkle about it.
  expect(working.textContent).toBe('🔭')
  expect(working.querySelectorAll('.telescope-sparkle')).toHaveLength(3)
  cleanup()
  // Open, the Explorations heading's telescope sparkles (v9.75.0).
  await setup(true, true)
  const heading = document.querySelector('.rail-sessions .rail-heading')!
  expect(heading.querySelectorAll('.telescope-sparkle')).toHaveLength(3)
})

it('says Embedding… on the Library while a source embeds, letters rising open or folded', async () => {
  const { store } = await setup()
  const heading = () => document.querySelector<HTMLElement>('.library-heading')!
  await screen.findByText('Deep Learning')
  expect(heading().querySelector('.rail-section-status')).toBeNull()
  const arriving = () =>
    arrivalsAdded([{ id: 'up1', name: 'book.pdf', kind: 'file', status: 'ingesting' }])
  act(() => {
    store.dispatch(arriving())
  })
  expect(screen.getByRole('status', { name: 'Library: embedding' }).textContent).toBe('Embedding…')
  expect(heading().querySelectorAll('.library-letter').length).toBeGreaterThan(0)
  cleanup()
  const folded = await setup(false)
  act(() => {
    folded.store.dispatch(arriving())
  })
  // Folded, the 📚 sits under the 🔭, with letters rising out of it.
  const button = () => document.querySelector<HTMLElement>('.rail-library-btn')!
  expect(button().querySelectorAll('.library-letter').length).toBeGreaterThan(0)
  act(() => {
    folded.store.dispatch(arrivalDropped('up1'))
  })
  expect(button().querySelector('.library-letter')).toBeNull()
  expect(button().textContent).toContain('📚')
})

it('says Answering… on the Library while Nova answers in a source’s space', async () => {
  await setup(true, false, true)
  expect(screen.getByRole('status', { name: 'Library: answering' }).textContent).toBe('Answering…')
  cleanup()
  await setup(false, false, true)
  expect(document.querySelector('.rail-library-btn .library-letters')).toBeTruthy()
  // The telescope doesn't sparkle for a space.
  expect(screen.getByRole('button', { name: 'Explorations' })).toBeTruthy()
})

it('lists the library under the explorations, and has no Library button below (v10.0.0)', async () => {
  await setup()
  expect(await screen.findByText('Deep Learning')).toBeTruthy()
  const scroll = document.querySelector('.rail-scroll')!
  const lists = Array.from(scroll.children).map((child) => child.getAttribute('data-tour'))
  expect(lists).toEqual(['rail-explorations', 'rail-library'])
  expect(document.querySelector('.rail-bottom')!.textContent).not.toContain('Library')
})

it('opens the library from the folded rail and closes once a source is picked', async () => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true
    },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false
      this.dispatchEvent(new Event('close'))
    },
  })
  await setup(false)
  expect(screen.queryByText('Deep Learning')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Library' }))
  expect(screen.getByRole('dialog', { name: 'Library' })).toBeTruthy()
  const opened = vi.fn()
  window.addEventListener(SOURCE_OPEN_EVENT, opened)
  await act(async () => fireEvent.click(await screen.findByText('Deep Learning')))
  window.removeEventListener(SOURCE_OPEN_EVENT, opened)
  expect(opened).toHaveBeenCalled()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('folds the Explorations and the Library away from their headings, and remembers', async () => {
  await setup()
  await screen.findByText('Deep Learning')
  const explorationsToggle = screen.getByRole('button', { name: 'Explorations' })
  expect(explorationsToggle.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(explorationsToggle)
  expect(explorationsToggle.getAttribute('aria-expanded')).toBe('false')
  expect(localStorage.getItem('ca.railSection.explorations')).toBe('closed')
  const libraryToggle = screen.getByRole('button', { name: 'Library' })
  fireEvent.click(libraryToggle)
  await waitFor(() => expect(screen.queryByText('Deep Learning')).toBeNull())
  // Opened again, it was left folded.
  cleanup()
  await setup()
  expect(screen.getByRole('button', { name: 'Explorations' }).getAttribute('aria-expanded')).toBe(
    'false',
  )
  fireEvent.click(screen.getByRole('button', { name: 'Library' }))
  expect(await screen.findByText('Deep Learning')).toBeTruthy()
  expect(localStorage.getItem('ca.railSection.library')).toBeNull()
})

it('opens Add from the folded rail’s popover on the page, the popover shut', async () => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true
    },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false
      this.dispatchEvent(new Event('close'))
    },
  })
  await setup(false)
  fireEvent.click(screen.getByRole('button', { name: 'Library' }))
  await screen.findByText('Deep Learning')
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'Add to your library' })),
  )
  // Not inside the popover's modal, where it opened within it (Patrick).
  const add = await screen.findByRole('dialog', { name: 'Add to your library' })
  expect(add.closest('dialog')).toBeNull()
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Library' })).toBeNull())
})

it('starts a new exploration from the Explorations heading’s ＋', async () => {
  const { store, record } = await setup()
  expect(store.getState().explorations.activeId).toBe(record.id)
  fireEvent.click(screen.getByRole('button', { name: 'New exploration' }))
  expect(store.getState().explorations.activeId).not.toBe(record.id)
})
