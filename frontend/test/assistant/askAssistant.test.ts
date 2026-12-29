/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The docked assistants' engine in the dock's chat (v9.0.0): a question
 * asked beside a paper's tool lands in the chat you were last in, tagged
 * with the paper and the tool, and a new question supersedes whatever that
 * chat was answering, whichever engine started it (`assistant/inFlight`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { configureStore } from '@reduxjs/toolkit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { askAssistant, lectureAssistant, type PrepareAsk } from '../../src/assistant/askAssistant'
import { inFlight, supersede } from '../../src/assistant/inFlight'
import explorations, {
  explorationOpened,
  searchChatDropped,
  newExploration,
  type ThreadRecord,
} from '../../src/store/explorations'
import highlight from '../../src/store/highlight'
import library from '../../src/store/library'
import transcript, { selectChatKey, selectConversation } from '../../src/store/transcript'
import workspace from '../../src/store/workspace'

afterEach(() => {
  vi.restoreAllMocks()
})

/** A store with a chat and a paper, the paper on screen.
 * @returns The store, the chat's id and the paper.
 */
function setUp() {
  const store = configureStore({
    reducer: { workspace, transcript, explorations, highlight, library },
  })
  const record = newExploration('x')
  const chatId = record.threads[0].id
  const paper: ThreadRecord = {
    id: 'attention',
    title: 'Attention Is All You Need',
    identity: 's2:attention',
    data: { chat: [], layout: 'force' },
  }
  record.threads.push(paper)
  record.activeThreadId = paper.id
  store.dispatch(explorationOpened(record))
  return { store, chatId, paper }
}

/** A prepare that answers with fixed words.
 * @param words The answer.
 * @returns The prepare.
 */
const answering =
  (words: string): PrepareAsk =>
  () =>
  async (_body, handlers) => {
    handlers.onToken(words)
  }

describe('asking with no chat in the exploration', () => {
  /** The paper alone, its search chat gone.
   * @returns The store and the paper.
   */
  function chatless() {
    const { store, chatId, paper } = setUp()
    store.dispatch(searchChatDropped(chatId))
    expect(selectChatKey(store.getState())).toBe('')
    return { store, paper }
  }

  it('starts a chat for a lecture, and gives it there', async () => {
    const { store, paper } = chatless()
    await store.dispatch(
      lectureAssistant(
        'reader',
        { threadId: paper.id, question: 'Give me a lecture on this paper' },
        () => async (handlers) => {
          handlers.onBeat({ heading: 'Why', text: 'Recurrence was slow.' } as never)
        },
      ),
    )
    const key = selectChatKey(store.getState())
    expect(key).not.toBe('')
    const chat = selectConversation(store.getState()).chat
    expect(chat[0].text).toBe('Give me a lecture on this paper')
    expect(chat[1].beats).toHaveLength(1)
    // It's a chat of the exploration, on the rail; the paper stays on screen.
    const { byId, activeId } = store.getState().explorations
    expect(byId[activeId].threads.filter((thread) => !thread.identity)).toHaveLength(1)
    expect(byId[activeId].activeThreadId).toBe(paper.id)
    expect(store.getState().transcript.byKey['']).toBeUndefined()
  })

  it('starts one for a question, and keeps to it for the next', async () => {
    const { store, paper } = chatless()
    for (const question of ['Explain this', 'Simplify this'])
      await store.dispatch(
        askAssistant(
          'reader',
          { threadId: paper.id, question, provider: 's2' },
          answering('A weighting.'),
        ),
      )
    const { byId, activeId } = store.getState().explorations
    expect(byId[activeId].threads.filter((thread) => !thread.identity)).toHaveLength(1)
    expect(selectConversation(store.getState()).chat).toHaveLength(4)
  })
})

describe('asking beside a paper', () => {
  it('writes to the dock’s chat, the question tagged with the paper and the tool', async () => {
    const { store, chatId, paper } = setUp()
    expect(selectChatKey(store.getState())).toBe(chatId)
    await store.dispatch(
      askAssistant(
        'reader',
        { threadId: paper.id, question: 'What is attention?', provider: 's2' },
        answering('A weighting.'),
      ),
    )
    const chat = selectConversation(store.getState()).chat
    expect(chat.map((turn) => turn.text)).toEqual(['What is attention?', 'A weighting.'])
    expect(chat[0].tag).toEqual({
      threadId: paper.id,
      title: 'Attention Is All You Need',
      tool: 'reader',
      // The keys it's known by, to find it again (v10.12.0).
      paperKeys: expect.arrayContaining([expect.stringMatching(/^s2:/)]),
    })
    // The paper holds no conversation of its own.
    expect(store.getState().transcript.byKey[paper.id].chat).toEqual([])
  })

  it('supersedes the answer the chat was streaming, whichever view started it', async () => {
    const { store, chatId, paper } = setUp()
    // An answer the Citation Graph's engine started in the same chat.
    const graphAnswer = supersede(chatId)
    await store.dispatch(
      askAssistant(
        'knowledge',
        { threadId: paper.id, question: 'And the course?', provider: 's2' },
        answering('Start with softmax.'),
      ),
    )
    expect(graphAnswer.signal.aborted).toBe(true)
    expect(inFlight(chatId).current).toBeNull()
  })
})

describe('the Skylab hand-off (2026-12-27)', () => {
  it('sends where the question would continue in Skylab, and keeps it on the offer', async () => {
    const store = configureStore({
      reducer: { workspace, transcript, explorations, highlight, library },
    })
    const record = newExploration('x')
    const paper: ThreadRecord = {
      id: 'attention',
      title: 'Attention Is All You Need',
      identity: 's2:attention',
      data: { chat: [], layout: 'force' },
      paper: { id: 'attention', title: 'Attention Is All You Need', arxiv_id: '1706.03762' },
    }
    record.threads.push(paper)
    record.activeThreadId = paper.id
    store.dispatch(explorationOpened(record))
    let sent: unknown
    const offering: PrepareAsk = () => async (body, handlers) => {
      sent = body.skylab_home
      handlers.onToken('I’ll build it there.')
      handlers.onSkylabOffer?.({ notebook: 'attention.ipynb', task: 'Implement Eq. (1).' })
    }
    await store.dispatch(
      askAssistant(
        'reader',
        { threadId: paper.id, question: 'Implement it', provider: 's2' },
        offering,
      ),
    )
    const home = {
      exploration: { id: 'x', name: 'Untitled exploration' },
      paper: { id: 'attention', title: 'Attention Is All You Need', ref: '1706.03762' },
    }
    expect(sent).toEqual(home)
    const answer = selectConversation(store.getState()).chat[1]
    expect(answer.skylabOffer).toEqual({
      notebook: 'attention.ipynb',
      task: 'Implement Eq. (1).',
      home,
    })
  })
})
