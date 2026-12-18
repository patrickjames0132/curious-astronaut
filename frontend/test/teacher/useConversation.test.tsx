// @vitest-environment jsdom
import { configureStore } from '@reduxjs/toolkit'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import workspace, {
  activateThread,
  loadGraph,
  nodeSelectionSet,
  nodeSelectionToggled,
  visibleNodesSet,
} from '../../src/store/workspace'
import transcript, { selectConversation } from '../../src/store/transcript'
import explorations, { FIRST_CHAT_KEY } from '../../src/store/explorations'
import highlight, { highlightSet, selectMarkedUnlit } from '../../src/store/highlight'
import library from '../../src/store/library'
import { useConversation } from '../../src/teacher/useConversation'

const graph = {
  seed: { id: 'seed', title: 'Seed', arxiv_id: null },
  nodes: [
    { id: 'seed', title: 'Seed', is_seed: true, year: 2020, citation_count: 1, url: '', rels: [] },
  ],
  edges: [],
  counts: {},
} as api.GraphResponse
const beat = {
  heading: 'Early methods',
  text: 'They abandoned the earlier approach.',
  node_ids: ['seed'],
} as api.Beat

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('lecture follow-up history', () => {
  it('sends actual completed lecture prose to an ordinary researcher request', async () => {
    vi.spyOn(api, 'fetchGraphStream').mockResolvedValue(graph)
    vi.spyOn(api, 'routeMessage').mockResolvedValue({
      target: 'answer',
      framing: 'summary',
      scope: 'screen',
      year_from: null,
      year_to: null,
    })
    vi.spyOn(api, 'streamLecture').mockImplementation(async (_body, options) => {
      options.onBeat?.(beat)
    })
    const ask = vi.spyOn(api, 'streamAsk').mockImplementation(async (_body, options) => {
      options.onToken?.('Because it was inefficient.')
    })
    const store = configureStore({
      reducer: { workspace, transcript, explorations, highlight, library },
    })
    await store.dispatch(loadGraph({ seed: 'seed' }))
    store.dispatch(visibleNodesSet(['seed']))
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(Provider, { store }, children)
    const { result } = renderHook(() => useConversation(), { wrapper })
    await act(async () => {
      await result.current.lectureInChat('lecture me on these', 'summary', false)
    })
    await act(async () => {
      await result.current.send('Why did they abandon it?', undefined)
    })
    expect(ask.mock.calls[0][0].history).toEqual([
      { role: 'user', content: 'lecture me on these' },
      { role: 'assistant', content: 'Early methods\nThey abandoned the earlier approach.' },
    ])
  })
})

describe('the scope priority list, resolved once per turn', () => {
  // A seed, two of its references (one hidden by the view filter), one citer.
  const node = (id: string, rels: string[], extra: object = {}) => ({
    id,
    title: `Paper ${id}`,
    is_seed: false,
    year: 2015,
    citation_count: 1,
    url: '',
    arxiv_id: null,
    authors: `Author ${id}`,
    rels,
    ...extra,
  })
  const scopedGraph = {
    ...graph,
    nodes: [
      graph.nodes[0],
      node('r1', ['reference']),
      node('r2', ['reference']),
      node('c1', ['citation']),
    ],
  } as api.GraphResponse

  const anyTime = { year_from: null, year_to: null }
  type Route = Omit<api.MessageRoute, 'year_from' | 'year_to'> & Partial<api.MessageRoute>
  const lecture = (scope: api.LectureScope, extra: Partial<api.MessageRoute> = {}): Route => ({
    target: 'lecture',
    framing: 'summary',
    scope,
    ...extra,
  })
  const answer = (scope: api.LectureScope, extra: Partial<api.MessageRoute> = {}): Route => ({
    target: 'answer',
    framing: 'summary',
    scope,
    ...extra,
  })

  const setUp = async (route: Route, resolved: string[] = []) => {
    vi.spyOn(api, 'fetchGraphStream').mockResolvedValue(scopedGraph)
    vi.spyOn(api, 'routeMessage').mockResolvedValue({ ...anyTime, ...route })
    const resolve = vi.spyOn(api, 'resolveRoutedPapers').mockResolvedValue(resolved)
    const streamLecture = vi
      .spyOn(api, 'streamLecture')
      .mockImplementation(async (_body, options) => {
        options.onBeat?.(beat)
      })
    const streamAsk = vi.spyOn(api, 'streamAsk').mockImplementation(async (_body, options) => {
      options.onToken?.('An answer.')
    })
    const store = configureStore({
      reducer: { workspace, transcript, explorations, highlight, library },
    })
    await store.dispatch(loadGraph({ seed: 'seed' }))
    // r2 is filtered out of the view; everything else passes.
    store.dispatch(visibleNodesSet(['seed', 'r1', 'c1']))
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(Provider, { store }, children)
    const { result } = renderHook(() => useConversation(), { wrapper })
    const lastTurn = () => {
      const chat = selectConversation(store.getState()).chat
      return chat[chat.length - 1]
    }
    return { store, result, streamLecture, streamAsk, resolve, lastTurn }
  }

  it('defaults to what passes the filters, and says nothing about it', async () => {
    const { store, result, streamLecture, resolve, lastTurn } = await setUp(lecture('screen'))
    await act(async () => {
      await result.current.send('lecture me on these', undefined)
    })
    expect(streamLecture.mock.calls[0][0].nodes.map((item) => item.id)).toEqual([
      'seed',
      'r1',
      'c1',
    ])
    expect(store.getState().workspace.selectedNodeIds).toEqual([])
    expect(lastTurn().scope).toEqual({ source: 'visible', nodes: 3 })
    // No paper list crossed the wire: the resolver is the named scope's call.
    expect(resolve).not.toHaveBeenCalled()
    // And the whole lecture stays lit once it ends, bubble active.
    expect(store.getState().highlight.ids).toEqual(['seed'])
    expect(result.current.activeChat).toBe(1)
  })

  it('makes a message scope the selection for the turn, then releases it to nothing', async () => {
    const { store, result, streamLecture, lastTurn } = await setUp(
      lecture('references', { framing: 'history' }),
    )
    let selectedWhileStreaming: string[] = []
    streamLecture.mockImplementation(async (_body, options) => {
      selectedWhileStreaming = store.getState().workspace.selectedNodeIds
      options.onBeat?.({ ...beat, node_ids: ['r1'] })
      options.onBeat?.({ ...beat, node_ids: ['r2', 'r1'] })
    })
    await act(async () => {
      await result.current.send('lecture me on the references', undefined)
    })
    const body = streamLecture.mock.calls[0][0]
    // r2 is hidden by the filters and in scope anyway: the message outranks them.
    expect(body.nodes.map((item) => item.id)).toEqual(['r1', 'r2'])
    expect(body.framing).toBe('history')
    expect(selectedWhileStreaming).toEqual(['r1', 'r2'])
    // The rings were for the turn: they showed what the lecture was asked to
    // cover, and go once it is over. Not back to a prior selection — to
    // nothing. What the lecture narrated stays lit.
    expect(store.getState().workspace.selectedNodeIds).toEqual([])
    expect(store.getState().highlight.ids).toEqual(['r1', 'r2'])
    expect(lastTurn().scope).toEqual({
      source: 'message',
      nodes: 2,
      kind: 'references',
      years: { from: null, to: null },
      ids: [],
    })
    expect(lastTurn().graph?.nodes).toBe(2)
  })

  it('replaces a prior hand-picked selection with the message scope; the end clears it, edits included', async () => {
    const { store, result, streamAsk } = await setUp(answer('citations'))
    store.dispatch(nodeSelectionSet(['r1']))
    let selectedWhileStreaming: string[] = []
    streamAsk.mockImplementation(async (_body, options) => {
      selectedWhileStreaming = store.getState().workspace.selectedNodeIds
      // The reader edits the selection while the agent runs.
      store.dispatch(nodeSelectionToggled('r2'))
      options.onToken?.('An answer.')
    })
    await act(async () => {
      await result.current.send('what do the citations say?', undefined)
    })
    // The question grounded in the message's scope, not the old selection.
    expect(streamAsk.mock.calls[0][0].nodes.map((item) => item.id)).toEqual(['c1'])
    expect(selectedWhileStreaming).toEqual(['c1'])
    // The end clears the selection outright — the message's scope and the
    // reader's mid-turn edit alike. There is one selection, and the turn is
    // what it was for.
    expect(store.getState().workspace.selectedNodeIds).toEqual([])
  })

  it('stamps a router-chosen answer, so the transcript can offer the lecture instead', async () => {
    // The mirror of the lecture side, which has carried its stamp since the
    // router shipped: a misroute in EITHER direction is one click, not a
    // wrong answer to work around.
    const { result, lastTurn } = await setUp(answer('screen'))
    await act(async () => {
      await result.current.send('what do these have in common?', undefined)
    })
    expect(lastTurn().routedTo).toBe('answer')
  })

  it('stamps a correction too, so the reader can switch back at any point', async () => {
    const { store, result, lastTurn } = await setUp(lecture('screen'))
    await act(async () => {
      await result.current.send('lecture me on these', undefined)
    })
    expect(lastTurn().routedTo).toBe('lecture')
    const chat = selectConversation(store.getState()).chat
    await act(async () => {
      result.current.reroute(chat.length - 1)
      await Promise.resolve()
    })
    // The corrected turn is appended, answered by the researcher, and offers
    // the lecture back (Patrick, 2026-12-17): switching is always one click.
    expect(lastTurn().text).toBe('An answer.')
    expect(lastTurn().routedTo).toBe('answer')
  })

  it('offers the reroute mid-answer, and taking it stops and replaces the exchange', async () => {
    // Patrick, 2026-12-17: the offer shows the moment the route is known, and
    // a click restarts rather than leaving a half-written answer above.
    const { store, result, streamAsk, streamLecture, lastTurn } = await setUp(answer('screen'))
    let aborted = false
    streamAsk.mockImplementation(async (_body, options) => {
      options.onToken?.('Half an ans')
      await new Promise<void>((resolve) =>
        options.signal?.addEventListener('abort', () => {
          aborted = true
          resolve()
        }),
      )
    })
    let sending: Promise<void> = Promise.resolve()
    await act(async () => {
      sending = result.current.send('what do these have in common?', undefined)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    // Still being written, and already stamped with its route.
    expect(lastTurn().unfinished).toBe(true)
    expect(lastTurn().routedTo).toBe('answer')
    const before = selectConversation(store.getState()).chat.length
    await act(async () => {
      result.current.reroute(before - 1)
      await sending
    })
    expect(aborted).toBe(true)
    expect(streamLecture).toHaveBeenCalledOnce()
    // One exchange, now the lecture: the half-written answer went with it.
    const chat = selectConversation(store.getState()).chat
    expect(chat).toHaveLength(before)
    expect(chat.some((turn) => turn.text === 'Half an ans')).toBe(false)
    // …and offers the way back.
    expect(lastTurn().routedTo).toBe('lecture')
    expect(result.current.asking).toBe(false)
  })

  it('grounds a question in the selection even where the filters hide part of it', async () => {
    const { store, result, streamAsk, lastTurn } = await setUp(answer('screen'))
    store.dispatch(nodeSelectionSet(['r1', 'r2']))
    await act(async () => {
      await result.current.send('compare these', undefined)
    })
    expect(streamAsk.mock.calls[0][0].nodes.map((item) => item.id)).toEqual(['r1', 'r2'])
    expect(lastTurn().scope).toEqual({ source: 'selection', nodes: 2 })
  })

  it('puts @-named graph papers first, in scope or not, each numbered once', async () => {
    // v8.29.0: the docked `@` names papers already on the graph. Naming one
    // must change what the agent sees — it leads the numbered list (the low
    // [n]s), as the graph's own node, and is never numbered twice.
    const { store, result, streamAsk } = await setUp(answer('screen'))
    store.dispatch(nodeSelectionSet(['r1', 'c1']))
    const named = (id: string): api.MentionPaper => ({ id, arxiv_id: null, title: `Paper ${id}` })
    await act(async () => {
      await result.current.send('how do @Paper r2 and @Paper c1 differ?', undefined, undefined, [
        named('r2'),
        named('c1'),
      ])
    })
    const nodes = streamAsk.mock.calls[0][0].nodes
    expect(nodes.map((item) => item.id)).toEqual(['r2', 'c1', 'r1'])
    // r2 is outside the selection, but it is on the graph: its full node goes.
    expect(nodes[0].authors).toBe('Author r2')
  })

  it('resolves named papers against a thin list and scopes to the ones it found', async () => {
    const { result, streamLecture, resolve } = await setUp(lecture('named'), ['c1'])
    await act(async () => {
      await result.current.send('lecture me on Paper c1', undefined)
    })
    // The whole graph, titles and authors only — no abstracts, no baggage.
    expect(resolve.mock.calls[0][1]).toEqual([
      { id: 'seed', title: 'Seed', year: 2020, authors: undefined },
      { id: 'r1', title: 'Paper r1', year: 2015, authors: 'Author r1' },
      { id: 'r2', title: 'Paper r2', year: 2015, authors: 'Author r2' },
      { id: 'c1', title: 'Paper c1', year: 2015, authors: 'Author c1' },
    ])
    expect(streamLecture.mock.calls[0][0].nodes.map((item) => item.id)).toEqual(['c1'])
  })

  it('narrows a bare period within the current context, and scopes a question by it', async () => {
    const { result, streamAsk, lastTurn } = await setUp(
      answer('screen', { year_from: 2015, year_to: 2015 }),
    )
    await act(async () => {
      await result.current.send('summarize the papers from 2015', undefined)
    })
    // r2 (2015) is hidden by the filters and stays hidden: a bare period
    // narrows what the reader was looking at, it does not reach past it.
    expect(streamAsk.mock.calls[0][0].nodes.map((item) => item.id)).toEqual(['r1', 'c1'])
    expect(lastTurn().scope).toMatchObject({ source: 'message', years: { from: 2015, to: 2015 } })
  })

  it('binds the researcher\u2019s discovery to the turn\u2019s period, tightened by the bar\u2019s filters', async () => {
    const { result, streamAsk } = await setUp(
      answer('citations', { year_from: 2013, year_to: 2017 }),
    )
    await act(async () => {
      await result.current.send('what did the citations from 2013 to 2017 find?', undefined, {
        yearFrom: 2015,
        yearTo: null,
        fields: [],
      })
    })
    const body = streamAsk.mock.calls[0][0]
    expect(body.nodes.map((item) => item.id)).toEqual(['c1'])
    // The stricter floor (the bar's 2015) and the period's ceiling.
    expect(body.year_from).toBe(2015)
    expect(body.year_to).toBe(2017)
  })

  it('scopes "the whole graph" to everything, whatever the filters and selection', async () => {
    const { store, result, streamLecture, lastTurn } = await setUp(lecture('graph'))
    store.dispatch(nodeSelectionSet(['r1']))
    let selectedWhileStreaming: string[] = []
    streamLecture.mockImplementation(async (_body, options) => {
      selectedWhileStreaming = store.getState().workspace.selectedNodeIds
      options.onBeat?.(beat)
    })
    await act(async () => {
      await result.current.send('lecture me on the whole graph', undefined)
    })
    expect(streamLecture.mock.calls[0][0].nodes.map((item) => item.id)).toEqual([
      'seed',
      'r1',
      'r2',
      'c1',
    ])
    expect(selectedWhileStreaming).toEqual(['seed', 'r1', 'r2', 'c1'])
    expect(store.getState().workspace.selectedNodeIds).toEqual([])
    expect(lastTurn().scope).toMatchObject({ source: 'message', kind: 'graph', nodes: 4 })
  })

  it('fails the turn in words when an explicit scope matches nothing, for either agent', async () => {
    for (const [route, pattern] of [
      [lecture('named'), /None of the papers you named are on this graph/],
      [answer('references', { year_from: 1990, year_to: 1999 }), /no references from 1990–1999/],
    ] as const) {
      const { store, result, streamLecture, streamAsk, lastTurn } = await setUp(route, [])
      store.dispatch(nodeSelectionSet(['r1']))
      await act(async () => {
        await result.current.send('lecture me on BERT', undefined)
      })
      // Never falls through to the selection or the visible papers.
      expect(streamLecture).not.toHaveBeenCalled()
      expect(streamAsk).not.toHaveBeenCalled()
      expect(lastTurn().failed).toMatch(pattern)
      expect(lastTurn().routedTo).toBe(route.target)
      // The selection is left as it was: a scope that matched nothing
      // replaces nothing.
      expect(store.getState().workspace.selectedNodeIds).toEqual(['r1'])
      expect(result.current.asking).toBe(false)
      cleanup()
      vi.restoreAllMocks()
    }
  })

  it('releases the scope when the turn fails, too — a retry re-resolves it', async () => {
    const { store, result, streamLecture } = await setUp(lecture('references'))
    let selectedWhileStreaming: string[] = []
    streamLecture.mockImplementation(async (_body, options) => {
      selectedWhileStreaming = store.getState().workspace.selectedNodeIds
      options.onError?.('the model fell over')
    })
    await act(async () => {
      await result.current.send('lecture me on the references', undefined)
    })
    // The scope was set before the turn ran, so the failure names the right
    // set; a retry resolves the stamped request again rather than reading
    // the selection, so nothing is lost by clearing it.
    expect(selectedWhileStreaming).toEqual(['r1', 'r2'])
    expect(store.getState().workspace.selectedNodeIds).toEqual([])
  })

  it('⚡ Quick response stops a working answer and asks it again with no tools, in its place', async () => {
    const { store, result, streamAsk } = await setUp(answer('citations'))
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000)
    // The first run is still searching: it has a trace and waits until stopped.
    streamAsk.mockImplementationOnce(async (_body, options) => {
      options.onTrace?.({ action: 'search', ok: true, pending: true, query: 'q' } as api.TraceEvent)
      await new Promise<void>((resolve) =>
        options.signal?.addEventListener('abort', () => resolve()),
      )
    })
    const chat = () => selectConversation(store.getState()).chat
    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = result.current.send('what do the citations say?', undefined)
    })
    await waitFor(() => expect(streamAsk).toHaveBeenCalledOnce())
    await act(async () => {
      clock.mockReturnValue(12_000)
      result.current.quickAnswer(chat().length - 1)
      await first
    })
    expect(streamAsk).toHaveBeenCalledTimes(2)
    expect(streamAsk.mock.calls[0][0].quick).toBeUndefined()
    expect(streamAsk.mock.calls[1][0]).toMatchObject({
      question: 'what do the citations say?',
      quick: true,
    })
    // The same papers as the run it replaced.
    expect(streamAsk.mock.calls[1][0].nodes).toEqual(streamAsk.mock.calls[0][0].nodes)
    // One exchange, the quick one: the stopped answer is gone, not failed.
    const questions = chat().filter((turn) => turn.role === 'user')
    expect(questions).toHaveLength(1)
    const last = chat()[chat().length - 1]
    expect(last.quickResponse).toBe(true)
    expect(last.routedTo).toBe('answer')
    expect(last.respondedIn).toBe(11_000)
    expect(last.text).toBe('An answer.')
    expect(last.failed).toBeUndefined()
  })

  it('re-asks a corrected turn for the same papers, against the graph as it stands', async () => {
    const { store, result, streamAsk, lastTurn } = await setUp(lecture('references'))
    await act(async () => {
      await result.current.send('lecture me on the references', undefined)
    })
    await act(async () => {
      result.current.reroute(1)
      await Promise.resolve()
    })
    expect(streamAsk.mock.calls[0][0].nodes.map((item) => item.id)).toEqual(['r1', 'r2'])
    expect(lastTurn().scope).toMatchObject({ source: 'message', kind: 'references' })
    expect(store.getState().workspace.selectedNodeIds).toEqual([])
  })
})

it('highlights paper references without fetching, and graph icons open or resume a thread', async () => {
  const build = vi
    .spyOn(api, 'fetchGraphStream')
    .mockImplementation(async (seed) => ({ ...graph, seed: { ...graph.seed, id: seed } }))
  const details = vi.spyOn(api, 'fetchPaperDetail')
  const store = configureStore({
    reducer: { workspace, transcript, explorations, highlight, library },
  })
  await store.dispatch(loadGraph({ seed: 'seed' }))
  const originalThread = store.getState().transcript.activeKey
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(Provider, { store }, children)
  const { result } = renderHook(() => useConversation(), { wrapper })
  build.mockClear()
  act(() => result.current.onRefClick('seed'))
  expect(store.getState().highlight.ids).toEqual(['seed'])
  expect(store.getState().transcript.activeKey).toBe(originalThread)
  act(() => result.current.onRefClick('seed'))
  expect(store.getState().highlight.ids).toEqual([])
  expect(build).not.toHaveBeenCalled()
  await act(async () => {
    result.current.onPaperSeed('another', 's2')
  })
  const nextThread = store.getState().transcript.activeKey
  expect(nextThread).not.toBe(originalThread)
  expect(store.getState().workspace.graph?.seed.id).toBe('another')
  await act(async () => {
    result.current.onPaperSeed('seed', 's2')
  })
  expect(store.getState().transcript.activeKey).toBe(originalThread)
  expect(details).not.toHaveBeenCalled()
})

describe('beside a paper, the dock’s chat (v9.0.0)', () => {
  it('tags the question with the paper, and holds a discovery for the paper once it is off screen', async () => {
    vi.spyOn(api, 'fetchGraphStream').mockResolvedValue(graph)
    vi.spyOn(api, 'routeMessage').mockResolvedValue({
      target: 'answer',
      framing: 'summary',
      scope: 'screen',
      year_from: null,
      year_to: null,
    })
    let discover: (() => void) | null = null
    vi.spyOn(api, 'streamAsk').mockImplementation(
      (_body, options) =>
        new Promise<void>((resolve) => {
          discover = () => {
            options.onDiscovery?.({
              nodes: [{ ...graph.nodes[0], id: 'found', title: 'Found', is_seed: false }],
              edges: [],
            })
            options.onToken('Done.')
            resolve()
          }
        }),
    )
    const store = configureStore({
      reducer: { workspace, transcript, explorations, highlight, library },
    })
    await store.dispatch(loadGraph({ seed: 'seed' }))
    store.dispatch(visibleNodesSet(['seed']))
    const paper = store.getState().transcript.activeKey
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(Provider, { store }, children)
    const { result } = renderHook(() => useConversation(), { wrapper })
    await act(async () => {
      void result.current.send('What came next?', undefined)
    })
    await waitFor(() => expect(discover).not.toBeNull())
    // The question went to the dock's chat, the exploration's first, not the paper.
    expect(selectConversation(store.getState()).chat[0]).toMatchObject({
      text: 'What came next?',
      tag: { threadId: paper, tool: 'graph' },
    })
    // The reader goes back to the chat before the answer finds a paper.
    await act(async () => {
      await store.dispatch(activateThread(FIRST_CHAT_KEY))
    })
    await act(async () => {
      discover?.()
    })
    expect(
      store.getState().transcript.byKey[paper].pendingDiscoveries.nodes.map((node) => node.id),
    ).toEqual(['found'])
    expect(store.getState().transcript.byKey[FIRST_CHAT_KEY].chat.at(-1)?.text).toBe('Done.')
  })
})

describe('stepping a chat lecture with Back / Next', () => {
  const paperless = {
    heading: 'Synthesis',
    text: 'It all ties together.',
    node_ids: [],
  } as api.Beat
  const setUp = async () => {
    vi.spyOn(api, 'fetchGraphStream').mockResolvedValue(graph)
    vi.spyOn(api, 'streamLecture').mockImplementation(async (_body, options) => {
      options.onBeat?.(beat)
      options.onBeat?.(paperless)
      options.onBeat?.(beat)
    })
    const store = configureStore({
      reducer: { workspace, transcript, explorations, highlight, library },
    })
    await store.dispatch(loadGraph({ seed: 'seed' }))
    store.dispatch(visibleNodesSet(['seed']))
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(Provider, { store }, children)
    const { result } = renderHook(() => useConversation(), { wrapper })
    await act(async () => {
      await result.current.lectureInChat('lecture me on these', 'summary', false)
    })
    return { store, result }
  }

  it('lands every step lit, a paperless beat included, and carries on from it', async () => {
    const { store, result } = await setUp()
    act(() => result.current.onChatBeatClick(1, 0, beat))
    expect(result.current.activeChatBeat).toEqual({ turn: 1, beat: 0 })
    expect(store.getState().highlight.ids).toEqual(['seed'])
    // Onto the synthesis: nothing to light, but it stays the marked beat.
    act(() => result.current.onChatBeatStep(1, 1, paperless))
    expect(store.getState().highlight.ids).toEqual([])
    expect(result.current.activeChatBeat).toEqual({ turn: 1, beat: 1 })
    act(() => result.current.onChatBeatStep(1, 2, beat))
    expect(result.current.activeChatBeat).toEqual({ turn: 1, beat: 2 })
    expect(store.getState().highlight.ids).toEqual(['seed'])
    // A step never toggles off, the way a second click on the same beat does.
    act(() => result.current.onChatBeatStep(1, 2, beat))
    expect(result.current.activeChatBeat).toEqual({ turn: 1, beat: 2 })
  })

  it('still un-marks the beat when the highlight is cleared from elsewhere', async () => {
    const { store, result } = await setUp()
    act(() => result.current.onChatBeatStep(1, 1, paperless))
    act(() => result.current.onChatBeatStep(1, 0, beat))
    expect(result.current.activeChatBeat).toEqual({ turn: 1, beat: 0 })
    // The graph's Esc / clear-all.
    act(() => result.current.onChatBeatClick(1, 0, beat))
    expect(result.current.activeChatBeat).toBeNull()
    act(() => result.current.onChatBeatStep(1, 0, beat))
    act(() => {
      store.dispatch(highlightSet([]))
    })
    expect(result.current.activeChatBeat).toBeNull()
  })
  it('a paperless beat counts as lit, and an emptied highlight puts it out', async () => {
    const { store, result } = await setUp()
    act(() => result.current.onChatBeatStep(1, 1, paperless))
    expect(result.current.activeChatBeat).toEqual({ turn: 1, beat: 1 })
    // What the graph's Esc reads to decide that this press is a clear.
    expect(selectMarkedUnlit(store.getState())).toBe(true)
    // The graph's Esc / clear-all, with nothing glowing.
    act(() => {
      store.dispatch(highlightSet([]))
    })
    expect(selectMarkedUnlit(store.getState())).toBe(false)
    expect(result.current.activeChatBeat).toBeNull()
  })
})
