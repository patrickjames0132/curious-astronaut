// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The knowledge network end to end over a real store, with the tutor's calls stubbed
 * and the force-graph canvas (which jsdom can't draw) replaced by a list of node buttons.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Provider, useSelector } from 'react-redux'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useState } from 'react'
import KnowledgeNetwork from '../../src/knowledge/KnowledgeNetwork'
import Teacher from '../../src/teacher/Teacher'
import { lessonSource } from '../../src/knowledge/assistant/askCourse'
import type { PassageQuote } from '../../src/assistant/askAssistant'
import highlightReducer, { conceptsLit } from '../../src/store/highlight'
import { requestLessonOpen } from '../../src/knowledge/openLesson'
import library from '../../src/store/library'
import type { KnowledgeGraphProps } from '../../src/knowledge/KnowledgeGraph'
import workspace from '../../src/store/workspace'
import { ToolNavContext, type OpenTool } from '../../src/tools/toolNav'
import transcript, { selectConversation } from '../../src/store/transcript'
import explorations, {
  explorationOpened,
  knowledgeLessonWritten,
  knowledgeOpened,
  newExploration,
  type ThreadRecord,
} from '../../src/store/explorations'
import { explorationBody, migrateExploration } from '../../src/store/threadPersistence'
import type { SavedSession } from '../../src/api'
import * as api from '../../src/api'
import * as knowledgeApi from '../../src/api/knowledge'
import VisualChecker from '../../src/visuals/VisualChecker'
import { forgetVisual } from '../../src/visuals/jobs'
import { isBusy } from '../../src/tools/busy'
import OpeningToasts from '../../src/ui/OpeningToasts'
import { createMap, withChildren, withContents } from '../../src/knowledge/model'
import { setAutoTutor } from '../../src/knowledge/autoTutor'

// The canvas stands in as one button per node: click opens, the "+" breaks down.
vi.mock('../../src/knowledge/KnowledgeGraph', () => ({
  default: ({
    map,
    expanding,
    selected,
    lit,
    onOpen,
    onExpand,
    onSelect,
    onHover,
    onPinned,
    engineRef,
  }: KnowledgeGraphProps) => (
    <div>
      <button
        type="button"
        onClick={() => {
          // Every node pinned; an unpin leaves the rest.
          const pinned = new Set(Object.keys(map.nodes))
          engineRef!.current = {
            togglePin: (id) => {
              if (!pinned.delete(id)) pinned.add(id)
              onPinned(new Set(pinned))
            },
            nodesIn: () => [],
            release: () => onPinned(new Set()),
            unpin: (ids) => {
              ids.forEach((id) => pinned.delete(id))
              onPinned(new Set(pinned))
            },
          }
          onPinned(new Set(pinned))
        }}
      >
        pin everything
      </button>
      <p>ringed: {[...expanding].join(', ')}</p>
      {Object.values(map.nodes).map((node) => (
        <span key={node.id}>
          <button type="button" onClick={() => onOpen(node.id)}>
            node: {node.title}
            {node.visited ? ' (visited)' : ''}
          </button>
          <button type="button" onClick={() => onExpand(node.id)}>
            expand: {node.title}
          </button>
          <button
            type="button"
            onMouseEnter={() => onHover?.(node.id)}
            onMouseLeave={() => onHover?.(null)}
          >
            hover: {node.title}
          </button>
          <button type="button" onClick={() => onSelect(node.id)}>
            select: {node.title}
            {selected.has(node.id) ? ' (selected)' : ''}
            {lit?.has(node.id) ? ' (lit)' : ''}
          </button>
        </span>
      ))}
    </div>
  ),
}))

// A visual's sandbox (v10.1.0): the checker's frame a button that passes
// it, the lesson's a plain mark of what it shows.
vi.mock('../../src/visuals/SandboxedWidget', () => ({
  default: ({ source, title, onShown }: { source: string; title: string; onShown?: () => void }) =>
    title === 'A visual being checked' ? (
      <button type="button" onClick={onShown}>
        check passes {source}
      </button>
    ) : (
      <p>visual shows {source}</p>
    ),
}))

// jsdom has no ResizeObserver; the canvas size doesn't matter to a list of buttons.
globalThis.ResizeObserver ??= class {
  /** No-op. */
  observe() {}
  /** No-op. */
  disconnect() {}
  /** No-op. */
  unobserve() {}
} as unknown as typeof ResizeObserver

afterEach(() => {
  cleanup()
  setAutoTutor(false)
  vi.restoreAllMocks()
})

// A course is ranked after each breakdown (2026-12-30): with no levels here,
// unless a test gives some.
beforeEach(() => {
  vi.spyOn(api, 'rankKnowledge').mockResolvedValue([])
})

const THREAD: ThreadRecord = {
  id: 'dqn',
  title: 'DQN',
  identity: 's2:DQN',
  tool: 'knowledge',
  paper: {
    id: 'DQN',
    arxiv_id: '1312.5602',
    title: 'Playing Atari',
    year: 2013,
    citation_count: 1,
    url: null,
    abstract: 'We present DQN.',
  },
  data: { chat: [], layout: 'timeline', provider: 's2' },
}

/** Mount the network on a live store whose active thread is THREAD.
 * @param knowledge A course the thread already holds, if any.
 * @param nav The thread's own move to its tools, as App provides a library
 *   source's (`ToolNavContext`); the workspace's when left out.
 * @param overrides The thread's own fields to change (its identity, for a
 *   library source's course).
 * @returns The store.
 */
function mount(knowledge?: unknown, nav?: OpenTool, overrides: Partial<ThreadRecord> = {}) {
  const store = configureStore({
    reducer: { workspace, transcript, explorations, highlight: highlightReducer },
  })
  const record = newExploration('saved')
  record.threads.push({
    ...structuredClone(THREAD),
    ...overrides,
    ...(knowledge ? { knowledge: knowledge as ThreadRecord['knowledge'] } : {}),
  })
  record.activeThreadId = THREAD.id
  store.dispatch(explorationOpened(record))
  /** Re-render from the store, as App does. */
  function Harness() {
    const thread = useSelector((state: ReturnType<typeof store.getState>) =>
      state.explorations.byId.saved.threads.find((item) => item.id === THREAD.id),
    )!
    return <KnowledgeNetwork thread={thread} />
  }
  render(
    <Provider store={store}>
      <ToolNavContext.Provider value={nav ?? null}>
        <Harness />
      </ToolNavContext.Provider>
    </Provider>,
  )
  return store
}

/** Open an item and take up the panel's offer to write its lesson (v10.38.0).
 * @param title The item's title, as its button has it.
 */
function openAndWrite(title: string) {
  fireEvent.click(screen.getByText(`node: ${title}`))
  fireEvent.click(screen.getByRole('button', { name: 'Write the lesson' }))
}

const ROOT_CHILDREN = [
  { name: 'Q-learning', why: 'DQN approximates Q.' },
  { name: 'TD learning', why: 'It bootstraps.' },
]

it('breaks the paper down on first open, grounding it in the paper id', async () => {
  const expand = vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  mount()
  expect(await screen.findByText('node: Q-learning')).toBeTruthy()
  expect(expand).toHaveBeenCalledTimes(1)
  expect(expand.mock.calls[0][0]).toMatchObject({
    item: { title: 'Playing Atari', kind: 'paper', paper_id: 'DQN' },
    path: [],
    provider: 's2',
  })
})

it('keeps measuring the canvas on screen once a new course arrives', async () => {
  // v10.30.0 to v10.36.0 the course's arrival built the canvas afresh, and
  // the observer reported the old one's 0×0: every new course came up blank.
  const observe = vi.spyOn(globalThis.ResizeObserver.prototype, 'observe')
  vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  mount()
  await screen.findByText('node: Q-learning')
  const canvas = document.querySelector('.knowledge-canvas')
  expect(canvas).toBeTruthy()
  const measured = observe.mock.calls
    .map(([element]) => element)
    .filter((element) => element.classList.contains('knowledge-canvas'))
  expect(measured).toEqual([canvas])
  expect(measured[0].isConnected).toBe(true)
})

it('unpins the picked nodes from the bar, and one with its lesson’s pin (v10.37.1)', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  // Finished, so it doesn't stream on into the next test (lessons outlive a mount).
  vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => {
    handlers.onToken('A lesson.')
    handlers.onDone()
  })
  mount()
  await screen.findByText('node: Q-learning')
  fireEvent.click(screen.getByText('select: TD learning'))
  expect(screen.queryByRole('button', { name: /^Unpin/ })).toBeNull()
  fireEvent.click(screen.getByText('pin everything'))
  fireEvent.click(screen.getByRole('button', { name: 'Unpin' }))
  expect(screen.queryByRole('button', { name: 'Unpin' })).toBeNull()

  // Q-learning wasn't picked, so it is still pinned.
  fireEvent.click(screen.getByText('node: Q-learning'))
  const pin = screen.getByRole('button', { name: 'Unpin' })
  expect(pin.getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(pin)
  fireEvent.click(screen.getByRole('button', { name: 'Pin' }))
  expect(screen.getByRole('button', { name: 'Unpin' })).toBeTruthy()
})

it('replaces a course saved in the old tree shape', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  mount({ rootId: 'root', nodes: { root: { id: 'root', title: 'Old' } }, known: [] })
  expect(await screen.findByText('node: Q-learning')).toBeTruthy()
  expect(screen.queryByText('node: Old')).toBeNull()
})

it('opens a lesson in the panel, marks it visited, and saves the course', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  const lesson = vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => {
    handlers.onToken('Q-learning learns ')
    handlers.onToken('action values.')
    handlers.onDone()
  })
  const store = mount()
  await screen.findByText('node: Q-learning')

  openAndWrite('Q-learning')
  expect(await screen.findByText('Q-learning learns action values.')).toBeTruthy()
  expect(screen.getByText('node: Q-learning (visited)')).toBeTruthy()
  expect(lesson.mock.calls[0][0]).toMatchObject({
    item: { title: 'Q-learning', kind: 'concept' },
    why: 'DQN approximates Q.',
    path: [{ title: 'Playing Atari', kind: 'paper' }],
    paper_id: 'DQN',
  })
  // The provider goes along only for the image tools, to find the paper's figures (v8.24.0).
  expect(lesson.mock.calls[0][0].provider).toBe('s2')
  // Connections (v8.23.0): what needs it, as a plain link; the reason goes
  // to the tutor (for the lesson's "How it fits in"), not the card.
  const requiredFor = screen.getByRole('list', { name: 'Builds toward' })
  expect(requiredFor.textContent).toContain('Playing Atari')
  expect(screen.queryByText('DQN approximates Q.')).toBeNull()
  expect(lesson.mock.calls[0][0].needed_by).toEqual([
    { title: 'Playing Atari', kind: 'paper', why: 'DQN approximates Q.' },
  ])
  // A row's name opens that item; the card folds away to its line of counts.
  const head = screen.getByRole('button', { name: 'Connections: Builds toward 1' })
  expect(head.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(head)
  expect(head.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(head)

  // Esc in two steps (v8.23.0): a selection goes first, then the panel.
  fireEvent.click(screen.getByText('select: TD learning'))
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByText('1 selected')).toBeNull()
  expect(store.getState().explorations.byId.saved.threads[1].knowledge!.openId).toBe('q learning')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(store.getState().explorations.byId.saved.threads[1].knowledge!.openId).toBeNull()
  fireEvent.click(screen.getByText('node: Q-learning (visited)'))

  fireEvent.click(screen.getByRole('button', { name: 'Known', pressed: false }))

  // Next skips the checked item and the order puts TD learning before the paper.
  fireEvent.click(screen.getAllByRole('button', { name: /Next lesson/ })[0])
  await waitFor(() => expect(lesson).toHaveBeenCalledTimes(2))
  expect(lesson.mock.calls[1][0].item.title).toBe('TD learning')

  // Back to Q-learning: the kept lesson, no second stream.
  await act(async () => {
    fireEvent.click(screen.getByText('node: Q-learning (visited)'))
  })
  expect(lesson).toHaveBeenCalledTimes(2)

  const state = store.getState()
  const body = explorationBody(state, state.explorations.byId.saved)
  const restored = migrateExploration({ id: 'saved', name: 'x', data: body } as SavedSession)
  const knowledge = restored.threads.find((thread) => thread.id === 'dqn')!.knowledge!
  expect(knowledge.known).toEqual(['q learning'])
  expect(knowledge.nodes['q learning'].lesson).toBe('Q-learning learns action values.')
  expect(knowledge.nodes['q learning'].refs).toBeUndefined()
  expect(knowledge.edges.map((edge) => edge.to)).toEqual(['q learning', 'td learning'])
})

it('checks off a selection at once, takes it back, and Esc clears it', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  const store = mount()
  await screen.findByText('node: Q-learning')
  const known = () => store.getState().explorations.byId.saved.threads[1].knowledge!.known

  fireEvent.click(screen.getByText('select: Q-learning'))
  fireEvent.click(screen.getByText('select: TD learning'))
  expect(screen.getByText('2 selected')).toBeTruthy()
  // Selecting never opens a lesson.
  expect(screen.queryByText(/node: Q-learning \(visited\)/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '✓ I know these' }))
  expect(known()).toEqual(['q learning', 'td learning'])
  // The bar stays (v9.78.0), its action now taking them back.
  expect(screen.getByText('2 selected')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Not known' }))
  expect(known()).toEqual([])
  fireEvent.keyDown(window, { key: 'Escape' })

  // Shift-click toggles; Esc drops the lot.
  fireEvent.click(screen.getByText('select: Q-learning'))
  fireEvent.click(screen.getByText('select: Q-learning (selected)'))
  expect(screen.queryByText(/selected$/)).toBeNull()
  fireEvent.click(screen.getByText('select: TD learning'))
  expect(screen.getByText('1 selected')).toBeTruthy()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByText('1 selected')).toBeNull()

  // The controls' Clear does the same; Release waits for a pinned node.
  fireEvent.click(screen.getByLabelText('Open the course controls'))
  const clear = screen.getByRole('button', { name: 'Clear' }) as HTMLButtonElement
  expect(clear.disabled).toBe(true)
  expect((screen.getByRole('button', { name: /Release/ }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByText('select: TD learning'))
  expect(clear.disabled).toBe(false)
  fireEvent.click(clear)
  expect(screen.queryByText('1 selected')).toBeNull()
})

it('finds items by name, and Enter selects every match and clears the find', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  mount()
  await screen.findByText('node: Q-learning')
  fireEvent.click(screen.getByLabelText('Find a concept on the graph'))
  const input = screen.getByLabelText('Find a concept on the graph by name')
  fireEvent.change(input, { target: { value: 'learn' } })
  expect(screen.getByText('select: Q-learning (lit)')).toBeTruthy()
  expect(screen.getByText('select: TD learning (lit)')).toBeTruthy()
  expect(screen.getByText('select: Playing Atari')).toBeTruthy()
  expect(screen.getByText('2 hits', { exact: false })).toBeTruthy()

  fireEvent.keyDown(input, { key: 'Enter' })
  expect(screen.getByText('2 selected')).toBeTruthy()
  expect(screen.getByText('select: Q-learning (selected)')).toBeTruthy()
  expect(screen.queryByText(/\(lit\)/)).toBeNull()
})

it('synthesizes two concepts into a synthesis that opens, joins the plan, and checks off', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  const synthesize = vi.spyOn(api, 'synthesizeKnowledge').mockResolvedValue({
    name: 'Bootstrapped value learning',
    why: 'DQN combines them.',
  })
  vi.spyOn(api, 'streamSynthesisLesson').mockImplementation(async (_body, handlers) => {
    handlers.onToken('They combine.')
    handlers.onDone()
  })
  const store = mount()
  await screen.findByText('node: Q-learning')
  fireEvent.click(screen.getByText('select: Q-learning'))
  // One concept can't be synthesized.
  expect(screen.queryByRole('button', { name: '◆ Synthesize' })).toBeNull()
  fireEvent.click(screen.getByText('select: TD learning'))
  fireEvent.click(screen.getByRole('button', { name: '◆ Synthesize' }))

  await screen.findByText('node: Bootstrapped value learning (visited)')
  expect(synthesize).toHaveBeenCalledWith(
    expect.objectContaining({
      members: [
        { title: 'Q-learning', kind: 'concept' },
        { title: 'TD learning', kind: 'concept' },
      ],
      toward: { title: 'Playing Atari', kind: 'paper' },
    }),
  )
  const map = store.getState().explorations.byId.saved.threads[1].knowledge!
  expect(map.openId).toBe('synthesis:bootstrapped value learning')
  fireEvent.click(screen.getByRole('button', { name: 'Write the lesson' }))
  await waitFor(() =>
    expect(
      store.getState().explorations.byId.saved.threads[1].knowledge!.nodes[
        'synthesis:bootstrapped value learning'
      ].lesson,
    ).toBe('They combine.'),
  )
  // Its Connections: what it builds toward, and what it combines.
  expect(screen.getByRole('list', { name: 'Builds toward' }).textContent).toContain('Playing Atari')
  const combines = screen.getByRole('list', { name: 'Combines' }).textContent
  expect(combines).toContain('Q-learning')
  expect(combines).toContain('TD learning')
  // No breakdown, but it checks off like a concept.
  expect(document.querySelector('.lesson-kicker.synthesis')?.textContent).toContain('Synthesis')
  expect(screen.queryByRole('button', { name: '+ Break it down' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Known', pressed: false }))
  const knownNow = store.getState().explorations.byId.saved.threads[1].knowledge!
  expect(knownNow.known).toContain('synthesis:bootstrapped value learning')
  expect(document.querySelector('.lesson-kicker.known')?.textContent).toContain('Known')
  const knownButton = screen.getByRole('button', { name: 'Known' })
  expect(knownButton.getAttribute('aria-pressed')).toBe('true')
  // Its bulb pops in on the click itself.
  expect(knownButton.classList.contains('pop')).toBe(true)
  expect(knownButton.textContent).toContain('💡')
  // Taken back, it shows its 🤔, which animates in too.
  fireEvent.click(knownButton)
  const unknownButton = screen.getByRole('button', { name: 'Known', pressed: false })
  expect(unknownButton.textContent).toContain('🤔')
  expect(unknownButton.classList.contains('pop')).toBe(true)
  fireEvent.click(unknownButton)
  expect(document.querySelector('.lesson-kicker.known')?.textContent).toContain('Synthesis')

  // Synthesizing the same two again opens it rather than asking the tutor twice.
  // (Both are lit now: the open synthesis holds its members' focus.)
  fireEvent.click(screen.getByText(/^select: TD learning/))
  fireEvent.click(screen.getByText(/^select: Q-learning/))
  fireEvent.click(screen.getByRole('button', { name: '◆ Synthesize' }))
  expect(synthesize).toHaveBeenCalledTimes(1)

  // Deleting it, from the ⋮ menu, takes it off the course and closes its panel.
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete…' }))
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  const after = store.getState().explorations.byId.saved.threads[1].knowledge!
  expect(after.nodes['synthesis:bootstrapped value learning']).toBeUndefined()
  expect(after.openId).toBeNull()
})

it('deletes several at once, never the paper, and brings them back without a call', async () => {
  const expand = vi
    .spyOn(api, 'expandKnowledge')
    .mockResolvedValueOnce({ children: ROOT_CHILDREN })
    .mockResolvedValueOnce({
      children: [{ name: 'Bellman equations', why: 'Q-learning solves them.' }],
    })
    .mockResolvedValueOnce({ children: [{ name: 'Value iteration', why: 'A fresh take.' }] })
  const lesson = vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => {
    handlers.onToken('A lesson.')
    handlers.onDone()
  })
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  await screen.findByText('node: Q-learning')
  fireEvent.click(screen.getByText('expand: Q-learning'))
  await screen.findByText('node: Bellman equations')

  // The paper alone can't be deleted.
  fireEvent.click(screen.getByText('select: Playing Atari'))
  expect(screen.getByRole('button', { name: 'Hide' }).hasAttribute('disabled')).toBe(true)
  // With it, the rest go (Delete key), and what only Q-learning needed with them.
  fireEvent.click(screen.getByText(/^select: Q-learning/))
  fireEvent.click(screen.getByText(/^select: TD learning/))
  fireEvent.keyDown(window, { key: 'Delete' })
  expect(Object.keys(course().nodes)).toEqual(['playing atari'])
  // The bar stays, the selection now hidden (v9.78.0), offering Unhide.
  expect(screen.getByRole('toolbar', { name: 'Selected items' }).textContent).toContain('2 hidden')
  expect(screen.getByRole('button', { name: 'Unhide' })).toBeTruthy()

  // The paper's "Unhide" says how many return, and brings them back from
  // what it remembers; Q-learning's own breakdown waits behind its count.
  // Brought back that way, the hidden selection ends.
  openAndWrite('Playing Atari')
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Unhide 2 children' }))
  expect(Object.keys(course().nodes).sort()).toEqual(['playing atari', 'q learning', 'td learning'])
  expect(course().nodes['q learning'].expanded).toBe(true)
  expect(expand).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('toolbar', { name: 'Selected items' })).toBeNull()

  // "Break it down again" asks for a fresh one, past the server's cache; it
  // asks first, and Cancel leaves the course alone.
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Break it down again…' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(expand).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Break it down again…' }))
  fireEvent.click(screen.getByRole('button', { name: 'Break it down again' }))
  await screen.findByText('node: Value iteration')
  expect(expand).toHaveBeenLastCalledWith(
    expect.objectContaining({ fresh: true }),
    expect.any(AbortSignal),
  )
  expect(course().nodes['q learning']).toBeUndefined()
  // The lesson on screen is written again at once, past the cache; its new
  // prerequisite's waits to be asked for.
  await waitFor(() =>
    expect(lesson).toHaveBeenLastCalledWith(
      expect.objectContaining({ item: { title: 'Playing Atari', kind: 'paper' }, fresh: true }),
      expect.anything(),
    ),
  )
  expect(course().nodes['value iteration'].freshLesson).toBe(true)
  await waitFor(() => expect(course().nodes['playing atari'].freshLesson).toBeUndefined())
})

it('shows a lesson\'s "How it fits in" in its own card, rewritten alone when a parent joins', async () => {
  vi.spyOn(api, 'expandKnowledge')
    .mockResolvedValueOnce({ children: ROOT_CHILDREN })
    .mockResolvedValueOnce({ children: [{ name: 'Q-learning', why: 'TD needs Q targets.' }] })
  vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => {
    handlers.onToken('Q-learning learns values.\n\n### How it fits in\n\nDQN fits Q.')
    handlers.onDone()
  })
  const fit = vi.spyOn(api, 'fitLesson').mockResolvedValue('DQN fits Q; TD bootstraps on it.')
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  await screen.findByText('node: Q-learning')
  openAndWrite('Q-learning')
  const card = await screen.findByRole('complementary', { name: 'How it fits in' })
  expect(card.textContent).toContain('DQN fits Q.')
  expect(course().nodes['q learning'].fitFor).toEqual(['playing atari'])
  expect(fit).not.toHaveBeenCalled()

  // TD learning's breakdown makes Q-learning a shared prerequisite: only the
  // closing section is asked for again, the rest of the lesson kept.
  fireEvent.click(screen.getByText('expand: TD learning'))
  await waitFor(() => expect(fit).toHaveBeenCalledTimes(1))
  expect(fit.mock.calls[0][0]).toMatchObject({
    lesson: 'Q-learning learns values.',
    needed_by: [
      { title: 'Playing Atari', kind: 'paper', why: 'DQN approximates Q.' },
      { title: 'TD learning', kind: 'concept', why: 'TD needs Q targets.' },
    ],
  })
  await waitFor(() =>
    expect(course().nodes['q learning'].lesson).toBe(
      'Q-learning learns values.\n\n### How it fits in\n\nDQN fits Q; TD bootstraps on it.',
    ),
  )
  expect(course().nodes['q learning'].fitFor).toEqual(['playing atari', 'td learning'])
})

const PLACED = {
  slot: 1,
  image: '/api/web_image/abc',
  caption: 'The Q table',
  label: 'Image',
  title: 'RL notes',
  link: 'https://notes.example/q',
  description: 'Each cell holds a value.',
}

it('streams a lesson once the tutor writes, its images already in place', async () => {
  vi.spyOn(api, 'expandKnowledge')
    .mockResolvedValueOnce({ children: ROOT_CHILDREN })
    .mockResolvedValueOnce({ children: [{ name: 'Q-learning', why: 'TD needs Q targets.' }] })
  let write: () => void = () => undefined
  let finish: () => void = () => undefined
  const lesson = vi.spyOn(api, 'streamLesson').mockImplementation(
    (_body, handlers) =>
      new Promise<void>((resolve) => {
        handlers.onStep?.('Searching the web for a Q table…')
        // The image is placed before the text is written.
        write = () => {
          handlers.onImage?.(PLACED)
          handlers.onToken('Q-learning learns values.\n\n<<FIG 1>>\n\nIt updates a table.')
        }
        finish = () => {
          handlers.onToken('\n\n### How it fits in\n\nDQN fits Q.')
          handlers.onDone()
          resolve()
        }
      }),
  )
  const fit = vi.spyOn(api, 'fitLesson').mockResolvedValue('DQN fits Q; TD bootstraps on it.')
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  await screen.findByText('node: Q-learning')
  openAndWrite('Q-learning')

  // One status line while the tutor works, with the quick way out beside it.
  await screen.findByText('Searching the web for a Q table…')
  expect(screen.getByRole('button', { name: 'Quick response' })).toBeTruthy()
  // Written with images: told where the course paper's figures are.
  expect(lesson.mock.calls[0][0]).toMatchObject({
    item: { title: 'Q-learning', kind: 'concept' },
    paper: { id: 'DQN', arxiv_id: '1312.5602', title: 'Playing Atari' },
    provider: 's2',
  })
  expect(lesson.mock.calls[0][0].quick).toBeUndefined()
  expect(screen.queryByText('It updates a table.')).toBeNull()

  // Then it streams, the image already where it goes, before the lesson ends.
  act(() => write())
  expect(await screen.findByText('It updates a table.')).toBeTruthy()
  expect(screen.getByRole('figure')).toBeTruthy()
  expect(course().nodes['q learning'].lesson).toBeUndefined()
  act(() => finish())

  // Inline, after the paragraph it shows: described, with its credit linked.
  await waitFor(() => expect(course().nodes['q learning'].lesson).toBeDefined())
  const figure = screen.getByRole('figure')
  expect(figure.textContent).toContain('Each cell holds a value.')
  const credit = screen.getByRole('link', { name: 'RL notes' })
  expect(credit.getAttribute('href')).toBe('https://notes.example/q')
  const body = figure.closest('.lesson-body')!
  const order = Array.from(body.querySelectorAll('p, figure')).map((element) =>
    element.tagName === 'FIGURE' ? 'figure' : element.textContent,
  )
  expect(order.indexOf('figure')).toBe(order.indexOf('Q-learning learns values.') + 1)
  expect(screen.queryByText('Searching the web for a Q table…')).toBeNull()
  expect(course().nodes['q learning'].images).toEqual([PLACED])

  // A rewrite of the closing section reads the lesson without its markers,
  // and keeps them where they were.
  fireEvent.click(screen.getByText('expand: TD learning'))
  await waitFor(() => expect(fit).toHaveBeenCalledTimes(1))
  expect(fit.mock.calls[0][0].lesson).toBe('Q-learning learns values.\n\nIt updates a table.')
  await waitFor(() =>
    expect(course().nodes['q learning'].lesson).toContain('DQN fits Q; TD bootstraps on it.'),
  )
  expect(course().nodes['q learning'].lesson).toContain('<<FIG 1>>')
  expect(course().nodes['q learning'].images).toEqual([PLACED])
})

it('opens a lesson on its lead image, wherever the tutor put its marker (v8.32.0)', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValueOnce({ children: ROOT_CHILDREN })
  const LEAD = { ...PLACED, slot: 2, caption: 'The Q-learning loop', lead: true }
  vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => {
    handlers.onImage?.(PLACED)
    handlers.onImage?.(LEAD)
    // The lead's marker lands mid-lesson; it still opens the lesson.
    handlers.onToken('Q-learning learns values.\n\n<<FIG 1>>\n\nIt updates a table.\n\n<<FIG 2>>')
    handlers.onDone()
  })
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  await screen.findByText('node: Q-learning')
  openAndWrite('Q-learning')
  await waitFor(() => expect(course().nodes['q learning'].lesson).toBeDefined())
  const body = (await screen.findByText('It updates a table.')).closest('.lesson-body')!
  const order = Array.from(body.querySelectorAll('p, figure')).map((element) =>
    element.tagName === 'FIGURE'
      ? element.textContent?.includes('loop')
        ? 'lead'
        : 'figure'
      : element.textContent,
  )
  expect(order).toEqual(['lead', 'Q-learning learns values.', 'figure', 'It updates a table.'])
})

it('a lesson built on the library says so under it, and opens its passages (v9.76.0)', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValueOnce({ children: ROOT_CHILDREN })
  vi.spyOn(api, 'streamLesson').mockImplementationOnce(async (_body, handlers) => {
    handlers.onToken('Q-learning learns values.')
    handlers.onSources?.({
      sources: [
        {
          source: 1,
          title: 'Sutton & Barto',
          passages: 1,
          pages: [131],
          hits: [{ page: 131, text: 'Q-learning is off-policy TD control.' }],
        },
      ],
      refs: { '1': { source_id: 'sutton', title: 'Sutton & Barto', pdf: true } },
    })
    handlers.onDone()
  })
  const opened = vi.fn()
  window.addEventListener('curious-astronaut:source-open', opened)
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  await screen.findByText('node: Q-learning')
  openAndWrite('Q-learning')
  await waitFor(() => expect(course().nodes['q learning'].grounding?.sources).toHaveLength(1))
  fireEvent.click(screen.getByRole('button', { name: /grounded in 1 of your sources/ }))
  fireEvent.click(screen.getByText(/Q-learning is off-policy TD control/))
  window.removeEventListener('curious-astronaut:source-open', opened)
  expect(opened).toHaveBeenCalledOnce()
  // A rewrite that builds on nothing drops what the old one was built on.
  vi.spyOn(api, 'streamLesson').mockImplementationOnce(async (_body, handlers) => {
    handlers.onToken('Rewritten.')
    handlers.onDone()
  })
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Rewrite this lesson' }))
  await waitFor(() => expect(course().nodes['q learning'].lesson).toBe('Rewritten.'))
  expect(course().nodes['q learning'].grounding).toBeUndefined()
  expect(screen.queryByRole('button', { name: /of your sources/ })).toBeNull()
})

it('a quick response stops the image search and writes the lesson now', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValueOnce({ children: ROOT_CHILDREN })
  const signals: (AbortSignal | undefined)[] = []
  const lesson = vi.spyOn(api, 'streamLesson').mockImplementation((body, handlers) => {
    signals.push(handlers.signal)
    if (body.quick) {
      handlers.onToken('Quick lesson.')
      handlers.onDone()
      return Promise.resolve()
    }
    handlers.onStep?.('Looking at 4 images…')
    // The slow run, until it is stopped; a stopped fetch rejects.
    return new Promise<void>((_resolve, reject) =>
      handlers.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
    )
  })
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  await screen.findByText('node: Q-learning')
  openAndWrite('Q-learning')
  fireEvent.click(await screen.findByRole('button', { name: 'Quick response' }))

  expect(await screen.findByText('Quick lesson.')).toBeTruthy()
  expect(lesson).toHaveBeenCalledTimes(2)
  expect(lesson.mock.calls[1][0].quick).toBe(true)
  expect(signals[0]?.aborted).toBe(true)
  // The stopped run's failure isn't shown, and no image search is offered again.
  expect(screen.queryByText('aborted')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Quick response' })).toBeNull()
  expect(course().nodes['q learning'].images).toEqual([])
})

it('keeps the whole bar on a hidden selection, works on it unseen, and Unhide brings it all back (v9.78.0)', async () => {
  vi.spyOn(api, 'expandKnowledge')
    .mockResolvedValueOnce({ children: ROOT_CHILDREN })
    .mockResolvedValueOnce({
      children: [{ name: 'Bellman equations', why: 'Q-learning solves them.' }],
    })
  vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => {
    handlers.onToken('A lesson.')
    handlers.onDone()
  })
  vi.spyOn(api, 'synthesizeKnowledge').mockResolvedValue({
    name: 'Bootstrapped value learning',
    why: 'Together they learn Q.',
  })
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  const bar = () => screen.getByRole('toolbar', { name: 'Selected items' })
  await screen.findByText('node: Q-learning')
  fireEvent.click(screen.getByText('expand: Q-learning'))
  await screen.findByText('node: Bellman equations')
  const before = course()

  fireEvent.click(screen.getByText(/^select: Q-learning/))
  fireEvent.click(screen.getByText(/^select: TD learning/))
  fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
  expect(course().nodes['q learning']).toBeUndefined()
  expect(course().nodes['bellman equations']).toBeUndefined()
  // The whole bar stays, Hide now Unhide, and no timed note.
  expect(bar().textContent).toContain('2 hidden')
  expect(screen.getByRole('button', { name: '✓ I know these' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Hide' })).toBeNull()
  expect(screen.queryByRole('status')).toBeNull()

  // Checked off and synthesized unseen: still hidden.
  fireEvent.click(screen.getByRole('button', { name: '✓ I know these' }))
  expect(course().nodes['q learning']).toBeUndefined()
  expect(bar().textContent).toContain('2 hidden')
  expect(screen.getByRole('button', { name: 'Not known' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '◆ Synthesize' }))
  await waitFor(() => expect(screen.queryByText('Synthesizing…')).toBeNull())
  expect(course().nodes['synthesis:bootstrapped value learning']).toBeUndefined()

  // Unhide: all of it back, the changes included, and the bar stays.
  fireEvent.click(screen.getByRole('button', { name: 'Unhide' }))
  for (const nodeId of Object.keys(before.nodes)) expect(course().nodes[nodeId]).toBeTruthy()
  expect(course().known).toEqual(expect.arrayContaining(['q learning', 'td learning']))
  expect(course().nodes['synthesis:bootstrapped value learning']).toBeTruthy()
  expect(course().archive?.['q learning']).toBeUndefined()
  expect(bar().textContent).toContain('2 selected')
  expect(screen.getByRole('button', { name: 'Hide' })).toBeTruthy()

  // Hidden again, a click on another node ends it, leaving them hidden.
  fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
  fireEvent.click(screen.getByText('node: Playing Atari'))
  expect(screen.queryByRole('toolbar', { name: 'Selected items' })).toBeNull()
  expect(course().nodes['q learning']).toBeUndefined()

  // And Esc ends one too.
  fireEvent.click(screen.getByText(/^select: Playing Atari/))
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('toolbar', { name: 'Selected items' })).toBeNull()
})

/**
 * Lessons that never finish on their own, each run's abort signal kept.
 *
 * @returns The spy and the signals, in order of the runs.
 */
function endlessLessons() {
  const signals: (AbortSignal | undefined)[] = []
  const lesson = vi.spyOn(api, 'streamLesson').mockImplementation((_body, handlers) => {
    signals.push(handlers.signal)
    handlers.onStep?.('Looking at 4 images…')
    return new Promise<void>((_resolve, reject) =>
      handlers.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
    )
  })
  return { lesson, signals }
}

it('stops the open lesson while it is written, keeps nothing, and writes it on asking (v9.78.0)', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValueOnce({ children: ROOT_CHILDREN })
  const { lesson, signals } = endlessLessons()
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  await screen.findByText('node: Q-learning')
  openAndWrite('Q-learning')
  fireEvent.click(await screen.findByRole('button', { name: 'Stop writing' }))

  expect(signals[0]?.aborted).toBe(true)
  expect(await screen.findByText('Lesson stopped')).toBeTruthy()
  expect(screen.queryByText('aborted')).toBeNull()
  expect(screen.queryByText('Looking at 4 images…')).toBeNull()
  expect(course().nodes['q learning'].lesson).toBeUndefined()
  fireEvent.click(screen.getByRole('button', { name: '↻ Write the lesson' }))
  expect(lesson).toHaveBeenCalledTimes(2)
  expect(screen.queryByText('Lesson stopped')).toBeNull()
  // Lessons in flight are kept app-wide: stopped, this one leaves no trace for the next test.
  fireEvent.click(await screen.findByRole('button', { name: 'Stop writing' }))
  expect(signals[1]?.aborted).toBe(true)
})

it('stops every selected lesson being written at once (v9.78.0)', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValueOnce({ children: ROOT_CHILDREN })
  const { signals } = endlessLessons()
  mount()
  await screen.findByText('node: Q-learning')
  // Opening the next lesson leaves the first one writing.
  openAndWrite('Q-learning')
  openAndWrite('TD learning')
  await waitFor(() => expect(signals).toHaveLength(2))
  fireEvent.click(screen.getByText('select: Q-learning'))
  expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
  fireEvent.click(screen.getByText(/^select: TD learning/))
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }))

  expect(signals.every((signal) => signal?.aborted)).toBe(true)
  expect(screen.queryByRole('button', { name: /^Stop/ })).toBeNull()
  expect(await screen.findByText('Lesson stopped')).toBeTruthy()
})

it('rewrites the selected lessons a few at a time, and Stop takes back those waiting (v9.83.0)', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValueOnce({ children: ROOT_CHILDREN })
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  await screen.findByText('node: Q-learning')
  // The paper and its two concepts, each with a lesson.
  const written = Object.keys(course().nodes)
  act(() => {
    for (const nodeId of written)
      store.dispatch(knowledgeLessonWritten({ threadId: 'dqn', nodeId, text: `Old ${nodeId}.` }))
  })
  // Each run waits to be finished by hand, or stopped.
  const runs: { finish: () => void; signal?: AbortSignal }[] = []
  const lesson = vi.spyOn(api, 'streamLesson').mockImplementation(
    (_body, handlers) =>
      new Promise<void>((resolve, reject) => {
        runs.push({
          finish: () => {
            handlers.onToken('New.')
            handlers.onDone()
            resolve()
          },
          signal: handlers.signal,
        })
        handlers.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      }),
  )
  fireEvent.click(screen.getByText(/^select: Playing Atari/))
  fireEvent.click(screen.getByText(/^select: Q-learning/))
  fireEvent.click(screen.getByText(/^select: TD learning/))
  fireEvent.click(screen.getByRole('button', { name: 'Rewrite' }))

  // All three cleared at once; two written at a time, past the cache.
  for (const nodeId of written) expect(course().nodes[nodeId].lesson).toBeUndefined()
  await waitFor(() => expect(lesson).toHaveBeenCalledTimes(2))
  expect(lesson.mock.calls.every(([body]) => body.fresh === true)).toBe(true)
  // The third counts as being written: Stop takes it back too, all three
  // (no badge: it acts on the whole selection).
  expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()

  // One lands; the one waiting starts, and Stop's badge says 2 of the 3.
  act(() => runs[0].finish())
  await waitFor(() => expect(lesson).toHaveBeenCalledTimes(3))
  expect(Object.values(course().nodes).filter((node) => node.lesson === 'New.')).toHaveLength(1)

  // Stop ends the rest, and nothing more starts.
  fireEvent.click(screen.getByRole('button', { name: 'Stop, 2 of 3' }))
  expect(runs.slice(1).every((run) => run.signal?.aborted)).toBe(true)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(lesson).toHaveBeenCalledTimes(3)
})

it('stops a rewrite still waiting its turn before it starts (v9.83.0)', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValueOnce({ children: ROOT_CHILDREN })
  const { lesson } = endlessLessons()
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  await screen.findByText('node: Q-learning')
  const ids = Object.keys(course().nodes)
  act(() => {
    for (const nodeId of ids)
      store.dispatch(knowledgeLessonWritten({ threadId: 'dqn', nodeId, text: 'Old.' }))
  })
  for (const title of ['Playing Atari', 'Q-learning', 'TD learning'])
    fireEvent.click(screen.getByText(new RegExp(`^select: ${title}`)))
  fireEvent.click(screen.getByRole('button', { name: 'Rewrite' }))
  await waitFor(() => expect(lesson).toHaveBeenCalledTimes(2))
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
  await new Promise((resolve) => setTimeout(resolve, 0))
  // The waiting one never started; all three stay cleared, to write on asking.
  expect(lesson).toHaveBeenCalledTimes(2)
  for (const nodeId of ids) expect(course().nodes[nodeId].lesson).toBeUndefined()
  // Rewrite offers them all again, to write them on asking.
  expect(screen.getByRole('button', { name: 'Rewrite' })).toBeTruthy()
})

it('writes unwritten lessons for the first time from Rewrite, beside written ones (v9.83.0)', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValueOnce({ children: ROOT_CHILDREN })
  const { lesson } = endlessLessons()
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  await screen.findByText('node: Q-learning')
  const written = Object.keys(course().nodes).find((nodeId) => nodeId !== course().rootId)!
  act(() => {
    store.dispatch(knowledgeLessonWritten({ threadId: 'dqn', nodeId: written, text: 'Old.' }))
  })
  fireEvent.click(screen.getByText(/^select: Q-learning/))
  fireEvent.click(screen.getByText(/^select: TD learning/))
  // One written, one never: Rewrite takes both.
  fireEvent.click(screen.getByRole('button', { name: 'Rewrite' }))
  await waitFor(() => expect(lesson).toHaveBeenCalledTimes(2))
  // Only the written one goes past the cache; the other is a first write.
  const fresh = lesson.mock.calls.map(([body]) => !!body.fresh).sort()
  expect(fresh).toEqual([false, true])
  // Both writing now: nothing left for Rewrite.
  expect(screen.queryByRole('button', { name: /^Rewrite/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
})

it('shows the tutor working as one line that unfolds into every step so far', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValueOnce({ children: ROOT_CHILDREN })
  let finish: () => void = () => undefined
  vi.spyOn(api, 'streamLesson').mockImplementation(
    (_body, handlers) =>
      new Promise<void>((resolve) => {
        handlers.onStep?.('Searching your library, papers and the web for a Q table…')
        handlers.onStep?.('Looking at 6 images…')
        finish = () => {
          handlers.onToken('Done.')
          handlers.onDone()
          resolve()
        }
      }),
  )
  mount()
  await screen.findByText('node: Q-learning')
  openAndWrite('Q-learning')
  // One line: the step now; the earlier ones folded away behind it.
  const line = await screen.findByRole('button', { name: /Looking at 6 images…/ })
  expect(screen.queryByRole('list', { name: 'Steps so far' })).toBeNull()
  fireEvent.click(line)
  const steps = screen.getByRole('list', { name: 'Steps so far' })
  expect(steps.textContent).toContain('Searching your library, papers and the web for a Q table…')
  expect(line.getAttribute('aria-expanded')).toBe('true')
  // Lessons in flight are tracked app-wide: finish this one so the next test starts clean.
  act(() => finish())
  await screen.findByText('Done.')
})

it('unfolds from the first step, before a second arrives (v8.32.1)', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValueOnce({ children: ROOT_CHILDREN })
  let finish: () => void = () => undefined
  vi.spyOn(api, 'streamLesson').mockImplementation(
    (_body, handlers) =>
      new Promise<void>((resolve) => {
        // The opening image search: one step, held for the whole search.
        handlers.onStep?.('Searching your library, papers and the web for a Q table…')
        finish = () => {
          handlers.onToken('Done.')
          handlers.onDone()
          resolve()
        }
      }),
  )
  mount()
  await screen.findByText('node: Q-learning')
  openAndWrite('Q-learning')
  const line = await screen.findByRole('button', { name: /Searching your library/ })
  expect((line as HTMLButtonElement).disabled).toBe(false)
  fireEvent.click(line)
  const steps = screen.getByRole('list', { name: 'Steps so far' })
  expect(steps.textContent).toContain('Searching your library, papers and the web for a Q table…')
  act(() => finish())
  await screen.findByText('Done.')
})

it('folds a long author list behind the shared disclosure (v8.32.1)', async () => {
  vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => {
    handlers.onToken('A lesson.')
    handlers.onDone()
  })
  const authors = Array.from({ length: 40 }, (_, index) => `Author ${index}`).join(', ')
  const map = createMap({ ...THREAD.paper!, authors })
  map.nodes[map.rootId].expanded = true
  mount(map)
  fireEvent.click(await screen.findByText('node: Playing Atari'))
  const toggle = await screen.findByRole('button', { name: /Show all authors/ })
  expect(screen.queryByText(/Author 39/)).toBeNull()
  fireEvent.click(toggle)
  expect(screen.getByText(/Author 39/)).toBeTruthy()
  expect(screen.getByText(/· 2013/)).toBeTruthy()
})

it('asks before breaking a concept down again, as on the paper (v8.26.0)', async () => {
  const expand = vi
    .spyOn(api, 'expandKnowledge')
    .mockResolvedValueOnce({ children: ROOT_CHILDREN })
    .mockResolvedValueOnce({
      children: [{ name: 'Bellman equations', why: 'Q-learning solves them.' }],
    })
    .mockResolvedValueOnce({ children: [{ name: 'Value iteration', why: 'A fresh take.' }] })
  vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => {
    handlers.onToken('A lesson.')
    handlers.onDone()
  })
  mount()
  await screen.findByText('node: Q-learning')
  fireEvent.click(screen.getByText('expand: Q-learning'))
  await screen.findByText('node: Bellman equations')
  fireEvent.click(screen.getByText('node: Q-learning'))

  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Break it down again…' }))
  expect(screen.getByRole('alertdialog', { name: 'Break this down again?' })).toBeTruthy()
  expect(expand).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole('button', { name: 'Break it down again' }))
  await screen.findByText('node: Value iteration')
  expect(expand).toHaveBeenLastCalledWith(
    expect.objectContaining({ fresh: true }),
    expect.any(AbortSignal),
  )
})

it('hides undoably, and deletes for good only after asking (v8.26.0)', async () => {
  vi.spyOn(api, 'expandKnowledge')
    .mockResolvedValueOnce({ children: ROOT_CHILDREN })
    .mockResolvedValueOnce({
      children: [{ name: 'Bellman equations', why: 'Q-learning solves them.' }],
    })
  vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => {
    handlers.onToken('A lesson.')
    handlers.onDone()
  })
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  await screen.findByText('node: Q-learning')
  fireEvent.click(screen.getByText('expand: Q-learning'))
  await screen.findByText('node: Bellman equations')
  /** Pick one of the open item's ⋮ entries.
   * @param name The entry's name.
   */
  const fromMenu = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name }))
  }

  // Hide asks nothing, and Unhide on what needed it brings it back.
  fireEvent.click(screen.getByText('node: Bellman equations'))
  fromMenu('Hide this node')
  expect(course().nodes['bellman equations']).toBeUndefined()
  expect(screen.getByRole('status').textContent).toContain('Hid it')
  fireEvent.click(screen.getByText(/^node: Q-learning/))
  fromMenu('Unhide 1 child')
  expect(course().nodes['bellman equations']).toBeTruthy()

  // Delete permanently asks first; Cancel keeps it. (Back as it was: visited.)
  fireEvent.click(screen.getByText('node: Bellman equations (visited)'))
  fromMenu('Delete permanently…')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(course().nodes['bellman equations']).toBeTruthy()
  fromMenu('Delete permanently…')
  fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }))
  expect(course().nodes['bellman equations']).toBeUndefined()
  expect(screen.getByRole('status').textContent).toContain('Deleted it for good')
  // Nothing to unhide now.
  fireEvent.click(screen.getByText(/^node: Q-learning/))
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  expect(screen.queryByRole('menuitem', { name: /Unhide/ })).toBeNull()
})

it('rewrites a finished lesson from the ⋮ menu, past the cache', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValueOnce({ children: ROOT_CHILDREN })
  const written = ['First lesson.', 'Second lesson.']
  const lesson = vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => {
    handlers.onImage?.(PLACED)
    handlers.onToken(`${written.shift()}\n\n<<FIG 1>>`)
    handlers.onDone()
  })
  const store = mount()
  const course = () => store.getState().explorations.byId.saved.threads[1].knowledge!
  await screen.findByText('node: Q-learning')
  openAndWrite('Q-learning')
  expect(await screen.findByText('First lesson.')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Rewrite this lesson' }))
  expect(await screen.findByText('Second lesson.')).toBeTruthy()
  expect(lesson).toHaveBeenCalledTimes(2)
  expect(lesson.mock.calls[1][0].fresh).toBe(true)
  // The new lesson brings its own images; nothing stays marked for a rewrite.
  expect(course().nodes['q learning'].images).toEqual([PLACED])
  expect(course().nodes['q learning'].freshLesson).toBeUndefined()
})

it('lights the concepts a Nova answer drew on beside the open item, until Esc', async () => {
  vi.spyOn(api, 'expandKnowledge')
    .mockResolvedValueOnce({ children: ROOT_CHILDREN })
    .mockResolvedValueOnce({
      children: [{ name: 'Bellman equations', why: 'Q-learning solves them.' }],
    })
  vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => handlers.onDone())
  const store = mount()
  await screen.findByText('node: Q-learning')
  fireEvent.click(screen.getByText('expand: Q-learning'))
  await screen.findByText('node: Bellman equations')
  const isLit = (title: string) => !!screen.queryByText(`select: ${title} (lit)`)
  fireEvent.click(screen.getByText('node: Q-learning'))
  expect(isLit('Bellman equations')).toBe(true)

  // Another thread's answer lights nothing here.
  act(() => {
    store.dispatch(conceptsLit({ threadId: 'other', answer: 1, ids: ['td learning'] }))
  })
  expect(isLit('TD learning')).toBe(false)

  // This course's: what it drew on and the open item, over the open item's
  // own neighbourhood. An id the course no longer holds is skipped.
  act(() => {
    store.dispatch(conceptsLit({ threadId: 'dqn', answer: 1, ids: ['td learning', 'gone'] }))
  })
  expect([
    isLit('TD learning'),
    isLit('Q-learning'),
    isLit('Bellman equations'),
    isLit('Playing Atari'),
  ]).toEqual([true, true, false, false])

  // Esc puts them out first, and the open item's focus comes back.
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(store.getState().highlight.concepts).toBeNull()
  expect([isLit('TD learning'), isLit('Bellman equations')]).toEqual([false, true])
  expect(store.getState().explorations.byId.saved.threads[1].knowledge!.openId).toBe('q learning')
})

it('opens the lesson a Nova step asks for, in its own thread only', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValueOnce({ children: ROOT_CHILDREN })
  vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => handlers.onDone())
  const store = mount()
  await screen.findByText('node: TD learning')
  const openId = () => store.getState().explorations.byId.saved.threads[1].knowledge!.openId
  const before = openId()
  act(() => requestLessonOpen('other', 'td learning'))
  expect(openId()).toBe(before)
  act(() => requestLessonOpen('dqn', 'td learning'))
  expect(openId()).toBe('td learning')
})

it('focuses like the citation graph: the open item holds, a lit neighbour hovers', async () => {
  vi.spyOn(api, 'expandKnowledge')
    .mockResolvedValueOnce({ children: ROOT_CHILDREN })
    .mockResolvedValueOnce({
      children: [{ name: 'Bellman equations', why: 'Q-learning solves them.' }],
    })
  vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => handlers.onDone())
  mount()
  await screen.findByText('node: Q-learning')
  fireEvent.click(screen.getByText('expand: Q-learning'))
  await screen.findByText('node: Bellman equations')
  const isLit = (title: string) => !!screen.queryByText(`select: ${title} (lit)`)

  // Hover with nothing open lights the hovered item's links.
  fireEvent.mouseEnter(screen.getByText('hover: TD learning'))
  expect([isLit('TD learning'), isLit('Playing Atari'), isLit('Q-learning')]).toEqual([
    true,
    true,
    false,
  ])
  fireEvent.mouseLeave(screen.getByText('hover: TD learning'))
  expect(isLit('TD learning')).toBe(false)

  // Opening Q-learning holds its links lit.
  fireEvent.click(screen.getByText('node: Q-learning'))
  expect([isLit('Q-learning'), isLit('Bellman equations'), isLit('TD learning')]).toEqual([
    true,
    true,
    false,
  ])
  // Hovering a dimmed item changes nothing; hovering a lit one shows its links.
  fireEvent.mouseEnter(screen.getByText('hover: TD learning'))
  expect(isLit('TD learning')).toBe(false)
  fireEvent.mouseLeave(screen.getByText('hover: TD learning'))
  fireEvent.mouseEnter(screen.getByText('hover: Playing Atari'))
  expect(isLit('TD learning')).toBe(true)
  fireEvent.mouseLeave(screen.getByText('hover: Playing Atari'))

  // A Connections row lights its node like a hover, but alone with the open
  // item: not Playing Atari's neighbourhood (TD learning), and not the rest
  // of Q-learning's (Bellman equations).
  const row = screen.getByRole('button', { name: 'Playing Atari' }).closest('li')!
  fireEvent.mouseEnter(row)
  expect([
    isLit('Playing Atari'),
    isLit('Q-learning'),
    isLit('TD learning'),
    isLit('Bellman equations'),
  ]).toEqual([true, true, false, false])
  fireEvent.mouseLeave(row)
  expect(isLit('Bellman equations')).toBe(true)
})

it('a shared prerequisite becomes one node with two arrows into it', async () => {
  vi.spyOn(api, 'expandKnowledge')
    .mockResolvedValueOnce({ children: ROOT_CHILDREN })
    .mockResolvedValueOnce({ children: [{ name: 'Bootstrapping', why: 'Q-learning bootstraps.' }] })
    .mockResolvedValueOnce({ children: [{ name: 'bootstrapping', why: 'TD bootstraps too.' }] })
  const store = mount()
  await screen.findByText('node: Q-learning')
  fireEvent.click(screen.getByText('expand: Q-learning'))
  await screen.findByText('node: Bootstrapping')
  fireEvent.click(screen.getByText('expand: TD learning'))
  await waitFor(() => {
    const map = store.getState().explorations.byId.saved.threads[1].knowledge!
    expect(map.edges.filter((edge) => edge.to === 'bootstrapping')).toHaveLength(2)
  })
  expect(screen.getAllByText('node: Bootstrapping')).toHaveLength(1)
})

it("lays out the paper's contents at once, and a section breaks down grounded in its text", async () => {
  const expand = vi
    .spyOn(api, 'expandKnowledge')
    .mockResolvedValueOnce({
      children: [],
      sections: [
        { ref: 'S3', title: '3 Model Architecture', level: 1, parent: null },
        { ref: 'S3.SS2', title: '3.2 Attention', level: 2, parent: 'S3' },
        { ref: 'S4', title: '4 Why Self-Attention', level: 1, parent: null },
      ],
    })
    .mockResolvedValueOnce({
      children: [{ name: 'Dot products', why: 'Attention scores are dot products.' }],
    })
  const store = mount()
  // The whole tree, nested, from one breakdown.
  expect(await screen.findByText('node: 3.2 Attention')).toBeTruthy()
  expect(screen.getByText('node: 4 Why Self-Attention')).toBeTruthy()
  expect(expand).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('expand: 3.2 Attention'))
  expect(await screen.findByText('node: Dot products')).toBeTruthy()
  expect(expand.mock.calls[1][0]).toMatchObject({
    item: {
      title: '3.2 Attention',
      kind: 'section',
      paper_id: 'DQN',
      arxiv_id: '1312.5602',
      section: 'S3.SS2',
    },
  })
  const map = store.getState().explorations.byId.saved.threads[1].knowledge!
  expect(map.edges.some((edge) => edge.from === 'section:S3' && edge.to === 'section:S3.SS2')).toBe(
    true,
  )
})

it('switches the paper to its contents and back from the controls, losing nothing', async () => {
  const sections = [
    { ref: 'S3', title: '3 Model Architecture', level: 1, parent: null },
    { ref: 'S4', title: '4 Why Self-Attention', level: 1, parent: null },
  ]
  const expand = vi
    .spyOn(api, 'expandKnowledge')
    .mockResolvedValueOnce({ children: ROOT_CHILDREN })
    .mockResolvedValueOnce({ children: [], sections })
  const store = mount()
  // A paper breaks down into its concepts at first.
  expect(await screen.findByText('node: Q-learning')).toBeTruthy()
  expect(expand.mock.calls[0][0]).toMatchObject({ by: 'concepts' })
  fireEvent.click(screen.getByRole('button', { name: 'Open the course controls' }))
  fireEvent.click(screen.getByRole('button', { name: 'Contents' }))
  expect(await screen.findByText('node: 3 Model Architecture')).toBeTruthy()
  expect(screen.queryByText('node: Q-learning')).toBeNull()
  expect(expand.mock.calls[1][0]).toMatchObject({
    item: { kind: 'paper', paper_id: 'DQN' },
    path: [],
    by: 'contents',
  })
  // Back: the concepts as they were, with no call.
  fireEvent.click(screen.getByRole('button', { name: 'Concepts' }))
  expect(await screen.findByText('node: Q-learning')).toBeTruthy()
  expect(screen.queryByText('node: 3 Model Architecture')).toBeNull()
  expect(expand).toHaveBeenCalledTimes(2)
  const map = store.getState().explorations.byId.saved.threads[1].knowledge!
  expect(map.by).toBe('concepts')
  expect(map.other?.by).toBe('contents')
})

it('shows a card over the canvas while the paper breaks down, and while it switches', async () => {
  let finish: (found: api.Breakdown) => void = () => {}
  const pending = () =>
    new Promise<api.Breakdown>((resolve) => {
      finish = resolve
    })
  vi.spyOn(api, 'expandKnowledge').mockImplementation(pending)
  mount()
  expect((await screen.findByRole('status')).textContent).toMatch(/Breaking down Playing Atari…/)
  // Nothing drawn yet to dim.
  expect(document.querySelector('.knowledge-canvas .canvas-scrim')).toBeNull()
  act(() => finish({ children: ROOT_CHILDREN }))
  expect(await screen.findByText('node: Q-learning')).toBeTruthy()
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open the course controls' }))
  fireEvent.click(screen.getByRole('button', { name: 'Contents' }))
  expect(screen.getByRole('status').textContent).toMatch(/Laying out the contents…/)
  expect(document.querySelector('.knowledge-canvas .canvas-scrim')).toBeTruthy()
  act(() =>
    finish({ children: [], sections: [{ ref: 'S1', title: '1 Intro', level: 1, parent: null }] }),
  )
  expect(await screen.findByText('node: 1 Intro')).toBeTruthy()
  expect(screen.queryByRole('status')).toBeNull()
})

it("stops the paper's breakdown or a switch from the card's ✕, the course left as it was", async () => {
  let finish: (found: api.Breakdown) => void = () => {}
  vi.spyOn(api, 'expandKnowledge').mockImplementation(
    (_body, signal) =>
      new Promise<api.Breakdown>((resolve, reject) => {
        finish = resolve
        signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      }),
  )
  mount()
  await screen.findByRole('status')
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
  // Waits to be asked again, rather than starting over on its own.
  expect(await screen.findByText(/Stopped before it was broken down/)).toBeTruthy()
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  act(() => finish({ children: ROOT_CHILDREN }))
  expect(await screen.findByText('node: Q-learning')).toBeTruthy()
  // A switch stopped: the concepts stay, and nothing says it failed.
  fireEvent.click(screen.getByRole('button', { name: 'Open the course controls' }))
  fireEvent.click(screen.getByRole('button', { name: 'Contents' }))
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
  await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
  expect(screen.getByText('node: Q-learning')).toBeTruthy()
  expect(document.querySelector('.ctrl-note')).toBeNull()
})

it('breaks a library source down by its contents at first, and drops the switch when it has none', async () => {
  const expand = vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  const store = mount(undefined, undefined, { identity: 'source:book1' })
  expect(await screen.findByText('node: Q-learning')).toBeTruthy()
  expect(expand.mock.calls[0][0]).toMatchObject({ by: 'contents' })
  // It had no contents to read: concepts, and no switch.
  expect(store.getState().explorations.byId.saved.threads[1].knowledge!.hasContents).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Open the course controls' }))
  expect(screen.queryByRole('button', { name: 'Contents' })).toBeNull()
})

it("a section's grounded line opens the Reader at that section", async () => {
  const course = {
    ...withContents(createMap(THREAD.paper!), 'playing atari', [
      { ref: 'S3', title: '3 Model Architecture', level: 1, parent: null },
      { ref: 'pdf:4', title: 'Results', level: 1, parent: null, first_page: 7, last_page: 9 },
    ]),
  }
  const lesson = (id: string, place: string) => ({
    ...course.nodes[id],
    lesson: 'It stacks layers.',
    grounding: { sources: [], refs: {}, paper: 'Playing Atari', place },
  })
  course.nodes['section:S3'] = lesson('section:S3', '§3')
  course.nodes['section:pdf:4'] = lesson('section:pdf:4', 'pp. 7–9')
  const store = mount({ ...course, openId: 'section:S3' })
  const link = await screen.findByRole('button', { name: 'Playing Atari, §3' })
  // Headed as a section, in its amber, not as a concept.
  expect(document.querySelector('.lesson-kicker')?.className).toMatch(/\bsection\b/)
  expect(document.querySelector('.lesson-kicker')?.textContent).toMatch(/Section$/)
  fireEvent.click(link)
  const thread = () => store.getState().explorations.byId.saved.threads[1]
  expect(thread().readerView).toBe('text')
  expect(thread().readerPlace).toEqual({ view: 'text', at: 'S3', fraction: 0 })
  // A PDF part opens the PDF at its first page.
  act(() => {
    store.dispatch(knowledgeOpened({ threadId: THREAD.id, nodeId: 'section:pdf:4' }))
  })
  fireEvent.click(await screen.findByRole('button', { name: 'Playing Atari, pp. 7–9' }))
  expect(thread().readerView).toBe('pdf')
  expect(thread().readerPlace).toEqual({ view: 'pdf', at: 'page:7', fraction: 0 })
})

it("a library source's grounded line moves the source's own thread to its Reader", async () => {
  const course = withContents(createMap(THREAD.paper!), 'playing atari', [
    { ref: 'pdf:4', title: 'Results', level: 1, parent: null, first_page: 7, last_page: 9 },
  ])
  course.nodes['section:pdf:4'] = {
    ...course.nodes['section:pdf:4'],
    lesson: 'It stacks layers.',
    grounding: { sources: [], refs: {}, paper: 'Playing Atari', place: 'pp. 7–9' },
  }
  const nav = vi.fn()
  const store = mount({ ...course, openId: 'section:pdf:4' }, nav)
  fireEvent.click(await screen.findByRole('button', { name: 'Playing Atari, pp. 7–9' }))
  // Not the workspace's move, which opened the exploration's Reader instead.
  expect(nav).toHaveBeenCalledWith('reader')
  const thread = store.getState().explorations.byId.saved.threads[1]
  expect(thread.returnTo).toEqual({ tool: 'knowledge', from: 'reader' })
  expect(thread.readerPlace).toEqual({ view: 'pdf', at: 'page:7', fraction: 0 })
})

it('offers a retry when breaking the paper down fails', async () => {
  const expand = vi
    .spyOn(api, 'expandKnowledge')
    .mockRejectedValueOnce(new Error('Nova couldn’t break this down — try again.'))
    .mockResolvedValue({ children: [] })
  mount()
  expect(await screen.findByText(/couldn’t break this down/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(expand).toHaveBeenCalledTimes(2))
})

/** A course with the paper broken down and Q-learning's lesson open.
 * @returns The course.
 */
function openLessonCourse() {
  const course = withChildren(
    createMap({ id: 'DQN', title: 'Playing Atari' }),
    'playing atari',
    ROOT_CHILDREN,
  )
  return {
    ...course,
    openId: 'q learning',
    nodes: {
      ...course.nodes,
      'q learning': {
        ...course.nodes['q learning'],
        visited: true,
        lesson: 'Q-learning updates values with the Bellman backup.',
        fitFor: ['playing atari'],
      },
    },
  }
}

/** Highlight a phrase in the open lesson, as a reader's drag would, and let go.
 * @param phrase Text inside the lesson.
 */
async function highlight(phrase: string) {
  // jsdom lays nothing out; the pill only needs a box to sit by.
  Range.prototype.getBoundingClientRect ??= () => new DOMRect(100, 200, 80, 16)
  const paragraph = screen.getByText(/Q-learning updates values/)
  const textNode = paragraph.firstChild!
  const start = textNode.textContent!.indexOf(phrase)
  const range = document.createRange()
  range.setStart(textNode, start)
  range.setEnd(textNode, start + phrase.length)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  fireEvent.mouseUp(paragraph)
  await screen.findByRole('toolbar', { name: 'Highlighted text' })
}

it('expands a highlighted passage into a concept the lesson needs (v8.25.0)', async () => {
  let named: (child: { name: string; why: string }) => void = () => {}
  const phrase = vi.spyOn(api, 'expandPhrase').mockImplementation(
    () =>
      new Promise((resolve) => {
        named = resolve
      }),
  )
  const store = mount(openLessonCourse())
  await highlight('Bellman backup')
  fireEvent.mouseDown(screen.getByRole('button', { name: 'Expand' }))
  // While the tutor names it, the item wears the breakdown's ring (v8.26.0).
  expect(screen.getByText('ringed: q learning')).toBeTruthy()
  await act(async () => named({ name: 'Bellman equations', why: 'Its update rule.' }))
  expect(screen.getByText(/^ringed:\s*$/)).toBeTruthy()
  expect(phrase.mock.calls[0][0]).toMatchObject({
    phrase: 'Bellman backup',
    item: { title: 'Q-learning', kind: 'concept' },
    path: [{ title: 'Playing Atari', kind: 'paper' }],
  })
  expect(await screen.findByText('node: Bellman equations')).toBeTruthy()
  const map = store.getState().explorations.byId.saved.threads[1].knowledge!
  expect(map.edges).toContainEqual({
    from: 'q learning',
    to: 'bellman equations',
    why: 'Its update rule.',
  })
  // The note names it, as a way to open it.
  const note = screen.getByText(/as something this needs/)
  fireEvent.click(within(note).getByRole('button', { name: 'Bellman equations' }))
  expect(store.getState().explorations.byId.saved.threads[1].knowledge!.openId).toBe(
    'bellman equations',
  )
})

it('grows nothing from a highlight Nova declines, and says why on the graph (v10.4.0)', async () => {
  vi.spyOn(api, 'expandPhrase').mockResolvedValue({
    declined: '“Bellman backup” is already this lesson’s own step: highlight a term it leans on.',
  })
  const store = mount(openLessonCourse())
  const before = store.getState().explorations.byId.saved.threads[1].knowledge!
  await highlight('Bellman backup')
  fireEvent.mouseDown(screen.getByRole('button', { name: 'Expand' }))
  const card = await screen.findByText('Nova didn’t add “Bellman backup” to the graph.')
  expect(
    screen.getByText(
      '“Bellman backup” is already this lesson’s own step: highlight a term it leans on.',
    ),
  ).toBeTruthy()
  // The lesson's footer only points at it; the course is untouched.
  expect(
    screen.getByText('Not added: “Bellman backup”. Nova says why above the graph.'),
  ).toBeTruthy()
  expect(store.getState().explorations.byId.saved.threads[1].knowledge!.nodes).toEqual(before.nodes)
  fireEvent.click(
    within(card.closest('.knowledge-verdict') as HTMLElement).getByRole('button', {
      name: 'Dismiss',
    }),
  )
  expect(screen.queryByText('Nova didn’t add “Bellman backup” to the graph.')).toBeNull()
})

it('keeps the lesson’s tools in a header the lesson scrolls under (v10.4.0)', () => {
  mount(openLessonCourse())
  const head = document.querySelector('.lesson-head')!
  expect(head.querySelector('.lesson-tools')).toBeTruthy()
  expect(head.querySelector('.lesson-kicker')).toBeTruthy()
  const scroller = document.querySelector('.knowledge-panel-scroll') as HTMLElement
  expect(scroller.contains(head)).toBe(false)
  expect(head.classList.contains('scrolled')).toBe(false)
  scroller.scrollTop = 120
  fireEvent.scroll(scroller)
  expect(head.classList.contains('scrolled')).toBe(true)
})

it('chats about a highlighted passage: attached to the bar, sent with the question (v8.26.0)', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({ available: false, sources: [] })
  const ask = vi.spyOn(api, 'streamAskCourse').mockImplementation(async (_body, handlers) => {
    handlers.onToken('Because it bootstraps.')
  })
  const store = configureStore({
    reducer: { workspace, transcript, explorations, library, highlight: highlightReducer },
  })
  const record = newExploration('saved')
  record.threads.push({ ...structuredClone(THREAD), knowledge: openLessonCourse() })
  record.activeThreadId = THREAD.id
  store.dispatch(explorationOpened(record))
  /** The lesson and the assistant side by side, the quote between them, as App has them. */
  function Harness() {
    const thread = useSelector((state: ReturnType<typeof store.getState>) =>
      state.explorations.byId.saved.threads.find((item) => item.id === THREAD.id),
    )!
    const [quote, setQuote] = useState<(PassageQuote & { seq: number }) | null>(null)
    return (
      <>
        <KnowledgeNetwork
          thread={thread}
          onAssistant={(next) =>
            next && setQuote({ text: next.text, from: lessonSource(next.lesson), seq: Date.now() })
          }
        />
        <Teacher quote={quote} onQuoteClear={() => setQuote(null)} />
      </>
    )
  }
  render(
    <Provider store={store}>
      <Harness />
    </Provider>,
  )
  await highlight('Bellman backup')
  fireEvent.mouseDown(screen.getByRole('button', { name: 'Chat' }))
  // Attached, not asked: the bar holds the passage and waits.
  const attached = screen.getByRole('group', { name: 'Attached passage' })
  expect(attached.textContent).toContain('“Bellman backup”')
  expect(attached.textContent).toContain('From the lesson on Q-learning')
  expect(ask).not.toHaveBeenCalled()
  const bar = screen.getByRole('textbox', { name: 'Ask Nova a question' })
  expect(document.activeElement).toBe(bar)
  // Backspace in the empty bar lets it go; Chat again brings it back.
  fireEvent.keyDown(bar, { key: 'Backspace' })
  expect(screen.queryByRole('group', { name: 'Attached passage' })).toBeNull()
  act(() => bar.blur())
  await highlight('Bellman backup')
  fireEvent.mouseDown(screen.getByRole('button', { name: 'Chat' }))
  // The question goes with the passage, and the bar lets go of it.
  fireEvent.change(bar, { target: { value: 'Why is it called a backup?' } })
  fireEvent.keyDown(bar, { key: 'Enter' })
  await waitFor(() =>
    expect(selectConversation(store.getState()).chat.map((turn) => turn.text)).toEqual([
      'About this passage from the lesson on Q-learning:\n\n“Bellman backup”\n\nWhy is it called a backup?',
      'Because it bootstraps.',
    ]),
  )
  expect(screen.queryByRole('group', { name: 'Attached passage' })).toBeNull()
})

it('an answer lights the concepts it drew on, and its lesson step opens the lesson (v9.71.0)', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({ available: false, sources: [] })
  const ask = vi.spyOn(api, 'streamAskCourse').mockImplementation(async (_body, handlers) => {
    handlers.onTrace?.({ action: 'lesson', ok: true, concept: 'td learning', title: 'TD learning' })
    handlers.onToken('It bootstraps from its own estimates.')
    handlers.onCited([], ['td learning'])
    handlers.onProvenance?.({
      kind: 'answered',
      had_library: false,
      searches: 0,
      passages: 0,
      paper_searches: 0,
      cited_sources: 0,
      cited_papers: 0,
      lessons: [{ id: 'td learning', title: 'TD learning' }],
    })
  })
  const store = configureStore({
    reducer: { workspace, transcript, explorations, library, highlight: highlightReducer },
  })
  const record = newExploration('saved')
  record.threads.push({ ...structuredClone(THREAD), knowledge: openLessonCourse() })
  record.activeThreadId = THREAD.id
  store.dispatch(explorationOpened(record))
  /** The course and the assistant side by side, as App has them. */
  function Harness() {
    const thread = useSelector((state: ReturnType<typeof store.getState>) =>
      state.explorations.byId.saved.threads.find((item) => item.id === THREAD.id),
    )!
    return (
      <>
        <KnowledgeNetwork thread={thread} />
        <Teacher />
      </>
    )
  }
  render(
    <Provider store={store}>
      <Harness />
    </Provider>,
  )
  const bar = screen.getByRole('textbox', { name: 'Ask Nova a question' })
  fireEvent.change(bar, { target: { value: 'How does TD learning work?' } })
  fireEvent.keyDown(bar, { key: 'Enter' })
  // The course goes with its ids, for read_lesson and the answer to name.
  await waitFor(() => expect(ask).toHaveBeenCalledOnce())
  expect(ask.mock.calls[0][0].course.items.map((item) => item.id)).toContain('td learning')

  // Finished, it lights what it drew on, beside the open lesson.
  const isLit = (title: string) => !!screen.queryByText(`select: ${title} (lit)`)
  await waitFor(() => expect(isLit('TD learning')).toBe(true))
  expect(store.getState().highlight.concepts).toEqual({
    threadId: 'dqn',
    answer: 1,
    ids: ['td learning'],
  })
  expect(selectConversation(store.getState()).chat[1].concepts).toEqual(['td learning'])

  // A click on the answer puts them out, and another lights them again.
  const answer = screen.getByText('It bootstraps from its own estimates.').closest('.chat')!
  fireEvent.click(answer)
  expect(store.getState().highlight.concepts).toBeNull()
  fireEvent.click(answer)
  expect(store.getState().highlight.concepts?.ids).toEqual(['td learning'])

  // The step names the lesson read, and its link opens it here.
  fireEvent.click(screen.getByRole('button', { name: /1 step/ }))
  expect(screen.getByText(/Read the lesson on/).textContent).toContain('TD learning')
  fireEvent.click(screen.getByRole('button', { name: 'lesson' }))
  expect(store.getState().explorations.byId.saved.threads[1].knowledge!.openId).toBe('td learning')

  // The grounding line counts it, and folds open to name it.
  act(() => {
    store.dispatch(knowledgeOpened({ threadId: 'dqn', nodeId: 'q learning' }))
  })
  fireEvent.click(screen.getByRole('button', { name: /grounded in 1 course lesson/ }))
  fireEvent.click(screen.getByRole('button', { name: 'TD learning' }))
  expect(store.getState().explorations.byId.saved.threads[1].knowledge!.openId).toBe('td learning')
})

it('asks over the picked concepts: the selection is Nova’s scope (v9.71.0)', async () => {
  vi.spyOn(api, 'listSources').mockResolvedValue({ available: false, sources: [] })
  const ask = vi.spyOn(api, 'streamAskCourse').mockImplementation(async (_body, handlers) => {
    handlers.onToken('From their lessons.')
  })
  const store = configureStore({
    reducer: { workspace, transcript, explorations, library, highlight: highlightReducer },
  })
  const record = newExploration('saved')
  record.threads.push({ ...structuredClone(THREAD), knowledge: openLessonCourse() })
  record.activeThreadId = THREAD.id
  store.dispatch(explorationOpened(record))
  /** The course and the assistant side by side, as App has them. */
  function Harness() {
    const thread = useSelector((state: ReturnType<typeof store.getState>) =>
      state.explorations.byId.saved.threads.find((item) => item.id === THREAD.id),
    )!
    return (
      <>
        <KnowledgeNetwork thread={thread} />
        <Teacher />
      </>
    )
  }
  render(
    <Provider store={store}>
      <Harness />
    </Provider>,
  )
  expect(screen.getByText('Asking about the course on DQN')).toBeTruthy()
  fireEvent.click(screen.getByText(/^select: TD learning/))
  fireEvent.click(screen.getByText(/^select: Q-learning/))
  expect(screen.getByText('Asking about your 2 selected concepts, from their lessons')).toBeTruthy()
  const bar = screen.getByRole('textbox', { name: 'Ask Nova a question' })
  fireEvent.change(bar, { target: { value: 'How do these relate?' } })
  fireEvent.keyDown(bar, { key: 'Enter' })
  await waitFor(() => expect(ask).toHaveBeenCalledOnce())
  const chosen = ask.mock.calls[0][0].course.items
    .filter((item) => item.chosen)
    .map((item) => item.id)
  expect(chosen.sort()).toEqual(['q learning', 'td learning'])
  // Dropping the selection drops the scope.
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.getByText('Asking about the course on DQN')).toBeTruthy()
})

it.each([
  ['Explain', 'Explain'],
  ['Simplify', 'Simplify, in plain words,'],
])(
  '%s asks the course assistant about a highlighted passage without touching the graph',
  async (action, verb) => {
    const ask = vi.spyOn(api, 'streamAskCourse').mockImplementation(async (_body, handlers) => {
      handlers.onToken('It is the update.')
    })
    const store = configureStore({ reducer: { workspace, transcript, explorations } })
    const record = newExploration('saved')
    record.threads.push({ ...structuredClone(THREAD), knowledge: openLessonCourse() })
    record.activeThreadId = THREAD.id
    store.dispatch(explorationOpened(record))
    const opened = vi.fn()
    /** As App renders it. */
    function Harness() {
      const thread = useSelector((state: ReturnType<typeof store.getState>) =>
        state.explorations.byId.saved.threads.find((item) => item.id === THREAD.id),
      )!
      return <KnowledgeNetwork thread={thread} onAssistant={opened} />
    }
    render(
      <Provider store={store}>
        <Harness />
      </Provider>,
    )
    const before = store.getState().explorations.byId.saved.threads[1].knowledge!.edges.length
    await highlight('Bellman backup')
    fireEvent.mouseDown(screen.getByRole('button', { name: action }))
    expect(opened).toHaveBeenCalled()
    await waitFor(() =>
      expect(selectConversation(store.getState()).chat.map((turn) => turn.text)).toEqual([
        `${verb} this passage from the lesson on Q-learning:\n\n“Bellman backup”`,
        'It is the update.',
      ]),
    )
    expect(ask.mock.calls[0][0].course.open).toBe('Q-learning')
    expect(store.getState().explorations.byId.saved.threads[1].knowledge!.edges.length).toBe(before)
  },
)

it('switches to the pyramid, whose legend adds Skipped, and remembers it', async () => {
  let course = createMap({ id: 'DQN', title: 'Playing Atari' })
  course = withChildren(course, course.rootId, ROOT_CHILDREN)
  mount({ ...course, known: [course.edges[0].to] })
  expect(screen.queryByText('Skipped')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open the course controls' }))
  fireEvent.click(screen.getByRole('button', { name: 'Pyramid' }))
  expect(await screen.findByText('Skipped')).toBeTruthy()
  expect(localStorage.getItem('ca.knowledge3d')).toBe('pyramid')
  fireEvent.click(screen.getByRole('button', { name: 'Graph' }))
  expect(screen.queryByText('Skipped')).toBeNull()
  expect(localStorage.getItem('ca.knowledge3d')).toBe('0')
  localStorage.removeItem('ca.knowledge3d')
})

it('offers the Graph’s Image bubbles row, remembered, and not on the Pyramid (v9.82.0)', () => {
  let course = createMap({ id: 'DQN', title: 'Playing Atari' })
  course = withChildren(course, course.rootId, ROOT_CHILDREN)
  mount(course)
  fireEvent.click(screen.getByRole('button', { name: 'Open the course controls' }))
  expect(screen.getByRole('button', { name: 'Auto' }).className).toBe('on')
  // Auto's count is fixed, for now: no field to set it.
  expect(screen.queryByRole('spinbutton')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'None' }))
  expect(screen.getByRole('button', { name: 'None' }).className).toBe('on')
  expect(localStorage.getItem('ca.knowledgeBubbles')).toBe('none')
  fireEvent.click(screen.getByRole('button', { name: 'Pyramid' }))
  expect(screen.queryByText('Image bubbles')).toBeNull()
  localStorage.removeItem('ca.knowledgeBubbles')
  localStorage.removeItem('ca.knowledge3d')
})

it('orders the pyramid by Foundations, with its arrow, or as a Tree, remembered (v9.94.0)', () => {
  let course = createMap({ id: 'DQN', title: 'Playing Atari' })
  course = withChildren(course, course.rootId, ROOT_CHILDREN)
  mount(course)
  const arrow = () => document.querySelector('.knowledge-depth')
  expect(arrow()).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open the course controls' }))
  fireEvent.click(screen.getByRole('button', { name: 'Pyramid' }))
  expect(screen.getByRole('button', { name: 'Foundations' }).className).toBe('on')
  expect(arrow()?.textContent).toBe('AdvancedFoundational')
  expect(screen.getByText('Not broken down yet')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Tree' }))
  expect(arrow()).toBeNull()
  expect(screen.queryByText('Not broken down yet')).toBeNull()
  expect(localStorage.getItem('ca.knowledgePyramidOrder')).toBe('tree')
  localStorage.removeItem('ca.knowledgePyramidOrder')
  localStorage.removeItem('ca.knowledge3d')
})

it('ranks a course once its breakdown lands, and again as concepts arrive (2026-12-30)', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  const rank = vi.spyOn(api, 'rankKnowledge').mockResolvedValue([3, 2])
  const store = mount()
  const levels = () =>
    Object.values(
      store.getState().explorations.byId.saved.threads.find((thread) => thread.id === THREAD.id)!
        .knowledge!.nodes,
    )
      .filter((node) => node.kind === 'concept')
      .map((node) => node.level)
  await waitFor(() => expect(levels()).toEqual([3, 2]))
  expect(rank).toHaveBeenCalledTimes(1)
  expect(rank).toHaveBeenCalledWith({
    title: 'Playing Atari',
    concepts: [
      { title: 'Q-learning', needs: [] },
      { title: 'TD learning', needs: [] },
    ],
  })
  // Q-learning's own breakdown: the levels before go along as a guide.
  vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: [{ name: 'MDPs', why: 'w' }] })
  rank.mockResolvedValue([4, 2, 1])
  fireEvent.click(screen.getByText('expand: Q-learning'))
  await waitFor(() => expect(levels()).toEqual([4, 2, 1]))
  expect(rank).toHaveBeenCalledTimes(2)
  expect(rank.mock.lastCall![0].concepts).toEqual([
    { title: 'Q-learning', needs: [2], level: 3 },
    { title: 'TD learning', needs: [], level: 2 },
    { title: 'MDPs', needs: [] },
  ])
})

it('says it is ranking while it is, in any view', async () => {
  let land: (levels: number[]) => void = () => {}
  vi.spyOn(api, 'rankKnowledge').mockReturnValue(
    new Promise((resolve) => {
      land = resolve
    }),
  )
  let course = createMap({ id: 'DQN', title: 'Playing Atari' })
  course = withChildren(course, course.rootId, ROOT_CHILDREN)
  render(<OpeningToasts />)
  mount(course)
  expect(await screen.findByText('Ranking concepts, foundational to advanced…')).toBeTruthy()
  await act(async () => land([2, 1]))
  expect(screen.queryByText('Ranking concepts, foundational to advanced…')).toBeNull()
})

it('asks for a failed ranking once, says so, and leaves the rows to the links', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const rank = vi.spyOn(api, 'rankKnowledge').mockRejectedValue(new Error('no model'))
  let course = createMap({ id: 'DQN', title: 'Playing Atari' })
  course = withChildren(course, course.rootId, ROOT_CHILDREN)
  mount(course)
  render(<OpeningToasts />)
  expect(await screen.findByText('Couldn’t rank the concepts. See logs for why.')).toBeTruthy()
  expect(rank).toHaveBeenCalledTimes(1)
})

it('always draws a contents as a Tree, with no arrow and no Order to pick (v10.40.2)', () => {
  mount(contentsCourse())
  fireEvent.click(screen.getByRole('button', { name: 'Open the course controls' }))
  fireEvent.click(screen.getByRole('button', { name: 'Pyramid' }))
  expect(document.querySelector('.knowledge-depth')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Foundations' })).toBeNull()
  expect(screen.queryByText('Not broken down yet')).toBeNull()
  // The order remembered for Concepts isn't touched.
  expect(localStorage.getItem('ca.knowledgePyramidOrder')).toBeNull()
  localStorage.removeItem('ca.knowledge3d')
})

it('offers Graph and Pyramid only, and opens a remembered 3D view as the Graph', async () => {
  // '1' is what the 3D view (removed in v9.68.0) left in the preference.
  localStorage.setItem('ca.knowledge3d', '1')
  let course = createMap({ id: 'DQN', title: 'Playing Atari' })
  course = withChildren(course, course.rootId, ROOT_CHILDREN)
  mount({ ...course, known: [course.edges[0].to] })
  fireEvent.click(screen.getByRole('button', { name: 'Open the course controls' }))
  expect(screen.getByRole('button', { name: 'Graph' }).className).toBe('on')
  expect(screen.queryByRole('button', { name: '3D' })).toBeNull()
  expect(screen.queryByText('Skipped')).toBeNull()
  localStorage.removeItem('ca.knowledge3d')
})

it('rings a node while its lesson is written, and keeps the ring after the panel closes', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  let finish: () => void = () => undefined
  vi.spyOn(api, 'streamLesson').mockImplementation(
    (_body, handlers) =>
      new Promise<void>((resolve) => {
        finish = () => {
          handlers.onToken('Q-learning learns values.')
          handlers.onDone()
          resolve()
        }
      }),
  )
  mount()
  await screen.findByText('node: Q-learning')
  openAndWrite('Q-learning')
  await waitFor(() => expect(screen.getByText(/^ringed:/).textContent).toContain('q learning'))
  // Closed with the lesson still streaming: the ring stays on the node.
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.getByText(/^ringed:/).textContent).toContain('q learning')
  act(() => finish())
  await waitFor(() => expect(screen.getByText(/^ringed:/).textContent).not.toContain('q learning'))
})

/** Mount the network with the tour's stage under the test's control.
 * @param knowledge The course the thread holds.
 * @returns The store, and a setter for the stage.
 */
function mountStaged(knowledge: unknown) {
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  const record = newExploration('saved')
  record.threads.push({
    ...structuredClone(THREAD),
    knowledge: knowledge as ThreadRecord['knowledge'],
  })
  record.activeThreadId = THREAD.id
  store.dispatch(explorationOpened(record))
  let setStage: (stage: string | undefined) => void = () => {}
  /** Re-render from the store, with the stage held here. */
  function Harness() {
    const [stage, set] = useState<string | undefined>(undefined)
    setStage = set
    const thread = useSelector((state: ReturnType<typeof store.getState>) =>
      state.explorations.byId.saved.threads.find((item) => item.id === THREAD.id),
    )!
    return <KnowledgeNetwork thread={thread} tourStage={stage} />
  }
  render(
    <Provider store={store}>
      <Harness />
    </Provider>,
  )
  const openId = () =>
    store.getState().explorations.byId.saved.threads.find((item) => item.id === THREAD.id)!
      .knowledge!.openId
  return { openId, stage: (next: string | undefined) => act(() => setStage(next)) }
}

it('opens an item with a written lesson for the tour’s panel stops, and closes it after', () => {
  const course = { ...openLessonCourse(), openId: null }
  const lesson = vi.spyOn(api, 'streamLesson')
  const staged = mountStaged(course)
  staged.stage('lesson')
  expect(staged.openId()).toBe('q learning')
  expect(document.querySelector('[data-tour="lesson-known"]')).toBeTruthy()
  expect(document.querySelector('[data-tour="lesson-more"]')).toBeTruthy()
  staged.stage(undefined)
  expect(staged.openId()).toBeNull()
  expect(lesson).not.toHaveBeenCalled()
})

it('never writes a lesson for the tour, even when none is written yet', () => {
  const course = withChildren(
    createMap({ id: 'DQN', title: 'Playing Atari' }),
    'playing atari',
    ROOT_CHILDREN,
  )
  const lesson = vi.spyOn(api, 'streamLesson')
  const staged = mountStaged({
    ...course,
    nodes: {
      ...course.nodes,
      'playing atari': { ...course.nodes['playing atari'], expanded: true },
    },
  })
  staged.stage('lesson')
  // The first concept in the course, its panel open, nothing billed.
  expect(staged.openId()).not.toBe('playing atari')
  expect(staged.openId()).toBeTruthy()
  expect(lesson).not.toHaveBeenCalled()
  staged.stage(undefined)
  expect(staged.openId()).toBeNull()
  expect(lesson).not.toHaveBeenCalled()
})

it('leaves an item the reader opened alone', () => {
  const lesson = vi.spyOn(api, 'streamLesson')
  const staged = mountStaged(openLessonCourse())
  staged.stage('lesson')
  staged.stage(undefined)
  expect(staged.openId()).toBe('q learning')
  expect(lesson).not.toHaveBeenCalled()
})

it('draws a concept’s visual in its lesson, in the background, and keeps it on the node', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  vi.spyOn(api, 'streamLesson').mockImplementation(async (body, handlers) => {
    handlers.onToken(`${body.item.title} explained.\n\n<<FIG 1>>`)
    handlers.onDone()
  })
  const answers: Record<string, (source: string) => void> = {}
  const draw = vi
    .spyOn(knowledgeApi, 'writeWidget')
    .mockImplementation(
      (body) =>
        new Promise((resolve) => (answers[(body as { concept: string }).concept] = resolve)),
    )
  vi.spyOn(knowledgeApi, 'keepWidget').mockResolvedValue()
  // The page's checker, which main.tsx mounts beside the app.
  render(<VisualChecker />)
  const store = mount()
  await screen.findByText('node: Q-learning')
  openAndWrite('Q-learning')
  await screen.findByText('Q-learning explained.')

  // Show me: Nova draws it, grounded in the lesson without its image
  // markers, in the lesson; the node wears the busy ring meanwhile.
  fireEvent.click(screen.getByRole('button', { name: '✦ Show me' }))
  expect(draw.mock.calls[0][0]).toEqual({
    concept: 'Q-learning',
    lesson: 'Q-learning explained.',
    fresh: undefined,
  })
  // Under its own heading, after the lesson (v10.40.3).
  const heading = screen.getByRole('heading', { name: 'Interactive visual' })
  const text = screen.getByText('Q-learning explained.')
  expect(text.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  // The status line holds what Nova is doing and what it's drawing apart.
  await waitFor(() =>
    expect(document.querySelector('.vis-shell-status .vis-status-text')?.textContent).toMatch(
      /Nova is drawing “Q-learning”/,
    ),
  )
  expect(screen.queryByRole('button', { name: '✦ Show me' })).toBeNull()
  expect(screen.getByText(/ringed: .*q learning/)).toBeTruthy()
  // And the paper's Knowledge Graph card spins on the home page.
  expect(isBusy('knowledge:dqn:')).toBe(true)

  // Another lesson, another visual, both drawing at once.
  openAndWrite('TD learning')
  await screen.findByText('TD learning explained.')
  fireEvent.click(screen.getByRole('button', { name: '✦ Show me' }))
  expect(draw).toHaveBeenCalledTimes(2)
  expect(screen.getByText(/ringed: .*q learning/)).toBeTruthy()

  // Q-learning's lands while the reader is elsewhere, and is kept on its node.
  answers['Q-learning']('drawn')
  fireEvent.click(await screen.findByText('check passes drawn'))
  const nodes = () => store.getState().explorations.byId.saved.threads[1].knowledge!.nodes
  expect(nodes()['q learning'].visual).toBe('drawn')
  expect(screen.getByText(/ringed: /).textContent).not.toContain('q learning')

  // Back on Q-learning: the visual in its lesson, and full screen on request.
  fireEvent.click(screen.getByText('node: Q-learning (visited)'))
  expect(await screen.findByText('visual shows drawn')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Full screen' }))
  expect(screen.getByRole('dialog', { name: 'Interactive visual: Q-learning' })).toBeTruthy()
  expect(screen.getAllByText('visual shows drawn')).toHaveLength(2)
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('dialog', { name: 'Interactive visual: Q-learning' })).toBeNull()
  expect(store.getState().explorations.byId.saved.threads[1].knowledge!.openId).toBe('q learning')
  // Its ✕ sits on Nova's bar, full screen only.
  fireEvent.click(screen.getByRole('button', { name: 'Full screen' }))
  fireEvent.click(screen.getByRole('button', { name: 'Close full screen' }))
  expect(screen.queryByRole('dialog', { name: 'Interactive visual: Q-learning' })).toBeNull()
  expect(draw).toHaveBeenCalledTimes(2)
  forgetVisual('knowledge:dqn:visual:q learning')
  forgetVisual('knowledge:dqn:visual:td learning')
  expect(isBusy('knowledge:dqn:')).toBe(false)
})

it('offers a clicked item its lesson without starting it, and Next lesson writes one (v10.38.0)', async () => {
  vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
  const lesson = vi.spyOn(api, 'streamLesson').mockImplementation(async (body, handlers) => {
    handlers.onToken(`${body.item.title} explained.`)
    handlers.onDone()
  })
  mount()
  await screen.findByText('node: Q-learning')
  await act(async () => {
    fireEvent.click(screen.getByText('node: Q-learning'))
  })
  expect(screen.getByText('This lesson hasn’t been written yet.')).toBeTruthy()
  expect(lesson).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: /Next lesson/ }))
  expect(await screen.findByText('TD learning explained.')).toBeTruthy()
  expect(lesson).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('This lesson hasn’t been written yet.')).toBeNull()
})

/** A course broken down by its contents: two sections, neither written.
 * @returns The course.
 */
function contentsCourse() {
  return {
    ...withContents(createMap(THREAD.paper!), 'playing atari', [
      { ref: 'S1', title: '1 Introduction', level: 1, parent: null },
      { ref: 'S2', title: '2 Method', level: 1, parent: null },
    ]),
    by: 'contents' as const,
    hasContents: true,
  }
}

it('summarizes a section when asked, and the tutor’s lesson replaces it from the ⋮ menu (v10.38.0)', async () => {
  const lesson = vi.spyOn(api, 'streamLesson').mockImplementation(async (body, handlers) => {
    handlers.onToken(body.writer === 'tutor' ? 'Taught.' : 'Summarized.')
    handlers.onDone()
  })
  const store = mount(contentsCourse())
  await act(async () => {
    fireEvent.click(await screen.findByText('node: 1 Introduction'))
  })
  expect(lesson).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Summarize this section' }))
  expect(await screen.findByText('Summarized.')).toBeTruthy()
  expect(lesson.mock.calls[0][0]).toMatchObject({ item: { kind: 'section', section: 'S1' } })
  expect(lesson.mock.calls[0][0].writer).toBeUndefined()

  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Have the tutor teach it' }))
  expect(await screen.findByText('Taught.')).toBeTruthy()
  expect(screen.queryByText('Summarized.')).toBeNull()
  expect(lesson.mock.calls[1][0].writer).toBe('tutor')
  // Rewriting keeps the writer; it asks past the cache, the switch didn't.
  expect(lesson.mock.calls[1][0].fresh).toBeUndefined()
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Rewrite this lesson' }))
  await waitFor(() => expect(lesson).toHaveBeenCalledTimes(3))
  expect(lesson.mock.calls[2][0]).toMatchObject({ writer: 'tutor', fresh: true })

  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Summarize it instead' }))
  expect(await screen.findByText('Summarized.')).toBeTruthy()
  const map = store.getState().explorations.byId.saved.threads[1].knowledge!
  expect(map.nodes['section:S1'].writer).toBe('summarizer')
})

it('offers no quick response to a summary: it searches for nothing (v10.38.0)', async () => {
  let finish: () => void = () => undefined
  vi.spyOn(api, 'streamLesson').mockImplementation(
    (_body, handlers) =>
      new Promise<void>((resolve) => {
        finish = () => {
          handlers.onDone()
          resolve()
        }
      }),
  )
  mount(contentsCourse())
  fireEvent.click(await screen.findByText('node: 1 Introduction'))
  fireEvent.click(screen.getByRole('button', { name: 'Summarize this section' }))
  expect(screen.getByText('Summarizing the section…')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Quick response' })).toBeNull()
  act(() => finish())
})

it('with the setting on, writes a contents whole and warns of it until closed (v10.38.0)', async () => {
  const finishes: (() => void)[] = []
  const lesson = vi.spyOn(api, 'streamLesson').mockImplementation(
    (_body, handlers) =>
      new Promise<void>((resolve) => {
        finishes.push(() => {
          handlers.onToken('Written.')
          handlers.onDone()
          resolve()
        })
      }),
  )
  mount(contentsCourse())
  await screen.findByText('node: 1 Introduction')
  expect(screen.queryByText(/entire contents will have its lessons/)).toBeNull()
  act(() => setAutoTutor(true))
  expect(lesson).toHaveBeenCalledTimes(2)
  const warning = screen.getByText(/entire contents will have its lessons/)
  expect(warning.textContent).toContain('2 sections to go')
  expect(warning.closest('.caveat-cards')).toBeTruthy()
  // Turned off from the card: what is being written finishes, nothing starts.
  fireEvent.click(within(warning).getByRole('button', { name: 'Turn it off' }))
  expect(screen.queryByText(/entire contents will have its lessons/)).toBeNull()
  // On again, and closed.
  act(() => setAutoTutor(true))
  fireEvent.click(screen.getByRole('button', { name: 'Close this note' }))
  expect(screen.queryByText(/entire contents will have its lessons/)).toBeNull()
  // The paper's own lesson follows its sections'.
  await act(async () => finishes.splice(0).forEach((finish) => finish()))
  await act(async () => finishes.splice(0).forEach((finish) => finish()))
  expect(lesson.mock.calls.map(([body]) => body.item.title)).toEqual([
    '1 Introduction',
    '2 Method',
    'Playing Atari',
  ])
})

it('with the setting on, a clicked item’s lesson starts at once (v10.38.0)', async () => {
  const course = withChildren(createMap(THREAD.paper!), 'playing atari', [
    ...ROOT_CHILDREN,
    { name: 'Replay', why: 'It samples.' },
  ])
  const finishes: (() => void)[] = []
  const lesson = vi.spyOn(api, 'streamLesson').mockImplementation(
    (_body, handlers) =>
      new Promise<void>((resolve) => {
        finishes.push(() => {
          handlers.onDone()
          resolve()
        })
      }),
  )
  mount(course)
  act(() => setAutoTutor(true))
  expect(lesson).toHaveBeenCalledTimes(2)
  // Past the two at once: the reader is waiting on this one.
  fireEvent.click(screen.getByText('node: Replay'))
  expect(lesson.mock.calls[2][0].item.title).toBe('Replay')
  act(() => setAutoTutor(false))
  await act(async () => finishes.forEach((finish) => finish()))
})

it('brings a lesson that lands all at once out word by word (v10.42.0)', async () => {
  // jsdom has no animation engine, and without one nothing is paced.
  Element.prototype.getAnimations = () => []
  try {
    const whole = `${'Q-learning learns values one step at a time. '.repeat(20)}It ends here.`
    vi.spyOn(api, 'expandKnowledge').mockResolvedValue({ children: ROOT_CHILDREN })
    vi.spyOn(api, 'streamLesson').mockImplementation(async (_body, handlers) => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      // Opus after a tool call: the whole lesson and its end together. The
      // image has no marker in the text, so it goes at the end.
      handlers.onImage?.(PLACED)
      handlers.onToken(whole)
      handlers.onDone()
    })
    const store = mount()
    await screen.findByText('node: Q-learning')
    openAndWrite('Q-learning')
    // The course has it whole while the panel is still bringing it out.
    await waitFor(() => expect(document.querySelector('.lesson-body .word-in')).toBeTruthy())
    const saved = store.getState().explorations.byId.saved.threads[1].knowledge!
    expect(saved.nodes['q learning'].lesson).toBe(whole)
    const body = document.querySelector('.lesson-body')!
    expect(body.textContent).not.toContain('It ends here.')
    expect(screen.queryByRole('figure')).toBeNull()
    // Then all of it, with what waits under it, and the fade's spans gone.
    await waitFor(() => expect(body.textContent).toContain('It ends here.'), { timeout: 4000 })
    await waitFor(() => expect(screen.getByRole('figure')).toBeTruthy())
    await waitFor(() => expect(body.querySelector('.word-in')).toBeNull(), { timeout: 2000 })
  } finally {
    delete (Element.prototype as Partial<Element>).getAnimations
  }
}, 10_000)
