/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Chats own the conversation (v9.0.0) — which threads are chats, the dock's chat, which chats an exploration offers, mentions, and tags.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { describe, expect, it } from 'vitest'
import { tagKey } from '../../src/assistant/TagFilter'
import {
  acrossTag,
  answered,
  titlerTurns,
  placePhrase,
  chatOnScreen,
  chatTurns,
  dockChatId,
  explorationChats,
  isChat,
  mentionsChat,
  paperKeys,
  paperTag,
  searchOnly,
  tagLabel,
  tagReopening,
  tagThread,
} from '../../src/store/chats'
import { newExploration, type ThreadRecord } from '../../src/store/explorations'

/** A paper thread.
 * @param id Its id.
 * @param title Its title.
 * @returns The thread.
 */
function paperThread(id: string, title: string): ThreadRecord {
  return { id, title, identity: `s2:${id}`, data: { chat: [], layout: 'force' } }
}

/** A chat.
 * @param id Its id.
 * @param title Its title.
 * @returns The thread.
 */
function chatThread(id: string, title: string): ThreadRecord {
  return { id, title, identity: null, data: { chat: [], layout: 'timeline' } }
}

describe('chats and papers', () => {
  it('a chat is a thread with no paper', () => {
    expect(isChat(chatThread('c', 'Chat'))).toBe(true)
    expect(isChat(paperThread('p', 'PPO'))).toBe(false)
  })
  it('offers only chats, each under its title', () => {
    const record = newExploration('x')
    record.threads.push(paperThread('ppo', 'PPO'), chatThread('c2', 'Second'))
    expect(explorationChats(record).map((chat) => [chat.key, chat.label])).toEqual([
      [record.threads[0].id, 'New chat'],
      ['c2', 'Second'],
    ])
  })
  it('tells a chat only used to find a paper from a conversation', () => {
    const quiet = { pendingDiscoveries: { nodes: [], edges: [] } }
    const chat = chatThread('c', 'Chat')
    expect(searchOnly({ byKey: {} }, chat)).toBe(true)
    expect(searchOnly({ byKey: {} }, paperThread('p', 'PPO'))).toBe(false)
    const search = [
      { role: 'user' as const, text: '@ppo', searched: true },
      { role: 'assistant' as const, text: 'Found 5 papers' },
    ]
    expect(searchOnly({ byKey: { c: { ...quiet, chat: search, running: [] } } }, chat)).toBe(true)
    // A search still running isn't done finding.
    expect(searchOnly({ byKey: { c: { ...quiet, chat: search, running: ['s'] } } }, chat)).toBe(
      false,
    )
    const asked = [...search, { role: 'user' as const, text: 'why PPO?' }]
    expect(searchOnly({ byKey: { c: { ...quiet, chat: asked, running: [] } } }, chat)).toBe(false)
  })
  it('reads a chat’s live turns before its saved ones', () => {
    const thread = chatThread('c', 'Chat')
    thread.data.chat = [{ role: 'user', text: 'saved' }]
    expect(chatTurns({ byKey: {} }, thread)[0].text).toBe('saved')
    const live = { chat: [{ role: 'user' as const, text: 'live' }], running: [] }
    expect(
      chatTurns(
        { byKey: { c: { ...live, pendingDiscoveries: { nodes: [], edges: [] } } } },
        thread,
      )[0].text,
    ).toBe('live')
  })
  it('matches a chat by its mention', () => {
    const [chat] = explorationChats({ ...newExploration('x'), threads: [chatThread('c', 'DQN')] })
    expect(mentionsChat('compare @thread[DQN] with this', chat)).toBe(true)
    expect(mentionsChat('compare DQN with this', chat)).toBe(false)
  })
})

describe('the dock’s chat', () => {
  it('is the chat last in, else the first, never a paper', () => {
    const record = {
      threads: [chatThread('a', 'A'), paperThread('p', 'PPO'), chatThread('b', 'B')],
      chatId: 'b',
      activeThreadId: 'p',
    }
    expect(dockChatId(record)).toBe('b')
    expect(dockChatId({ ...record, chatId: undefined })).toBe('a')
    expect(dockChatId({ ...record, chatId: 'gone' })).toBe('a')
    expect(dockChatId({ ...record, chatId: 'p' })).toBe('a')
  })
  it('is on screen beside a paper; a chat on screen is itself', () => {
    const threads = [chatThread('a', 'A'), paperThread('p', 'PPO'), chatThread('b', 'B')]
    expect(chatOnScreen({ threads, chatId: 'b', activeThreadId: 'p' })).toBe('b')
    expect(chatOnScreen({ threads, chatId: 'b', activeThreadId: 'a' })).toBe('a')
    // With Skylab in front of a chat shown full screen, the dock's pick wins,
    // so the panel's chat picker switches it (it was locked to the chat
    // underneath).
    expect(chatOnScreen({ threads, chatId: 'b', activeThreadId: 'a' }, true)).toBe('b')
  })
})

describe('tags', () => {
  it('label a question by where it was asked, General with no tag', () => {
    const record = { threads: [paperThread('p', 'Attention')] }
    expect(tagLabel(record, undefined)).toBe('General')
    expect(tagLabel(record, paperTag(record.threads[0], 'reader'))).toBe('Attention › Reader')
    expect(tagLabel(record, paperTag(record.threads[0], 'graph'))).toBe(
      'Attention › Citation Graph',
    )
  })
  it('follow a rename, and keep the stamped title for a paper deleted since', () => {
    const tag = paperTag(paperThread('p', 'Attention'), 'knowledge')
    expect(tagLabel({ threads: [paperThread('p', 'Transformers')] }, tag)).toBe(
      'Transformers › Knowledge Graph',
    )
    expect(tagLabel({ threads: [] }, tag)).toBe('Attention › Knowledge Graph')
  })
  // The tooltips' words for a place (Patrick, 2026-10-30): each tool its own
  // way, General left to each sentence, a bridge question General too.
  it('say a place in words for a tooltip', () => {
    const record = { threads: [paperThread('p', 'Attention')] }
    const atari = paperThread('p', 'Attention')
    expect(placePhrase(record, paperTag(atari, 'graph'))).toBe('the Citation Graph of Attention')
    expect(placePhrase(record, paperTag(atari, 'knowledge'))).toBe(
      'the Knowledge Graph of Attention',
    )
    expect(placePhrase(record, paperTag(atari, 'reader'))).toBe('Attention in the Reader')
    expect(placePhrase(record, undefined)).toBeNull()
    expect(placePhrase(record, acrossTag([atari, paperThread('q', 'SAC')]))).toBeNull()
  })
  // A bridge question keeps its papers on its tag, for asking it again across
  // them, but reads as General: label and filter key alike (Patrick,
  // 2026-10-30). Its answer cites the papers.
  it('keep a bridge question’s papers, and read it as General', () => {
    const tag = acrossTag([paperThread('p', 'Attention'), paperThread('q', 'Soft Actor-Critic')])
    expect(tag).toMatchObject({ threadId: 'p', title: 'Attention', tool: 'across' })
    expect(tag.papers?.map((paper) => paper.threadId)).toEqual(['p', 'q'])
    expect(tagLabel({ threads: [paperThread('q', 'SAC')] }, tag)).toBe('General')
    expect(tagKey(tag)).toBe(tagKey(undefined))
    expect(tagKey(tag)).not.toBe(tagKey(paperTag(paperThread('p', 'Attention'), 'reader')))
  })
})

describe('a library source in front (v9.63.0; its own space until v10.7.0)', () => {
  it('shows the dock’s chat, whichever thread is underneath', () => {
    const threads = [
      { id: 'a', title: 'New chat', identity: null, data: { chat: [], layout: 'force' } },
      { id: 'b', title: 'Tensors', identity: null, data: { chat: [], layout: 'force' } },
    ] as ThreadRecord[]
    const record = { threads, chatId: 'b', activeThreadId: 'a' }
    expect(chatOnScreen(record)).toBe('a')
    expect(chatOnScreen(record, true)).toBe('b')
  })
})

describe('a tag finds its paper again (v10.12.0)', () => {
  const paper = (id: string, identity: string, arxiv: string | null = null) =>
    ({
      id,
      title: 'Attention',
      identity,
      paper: arxiv === null ? undefined : { arxiv_id: arxiv },
      data: { chat: [], layout: 'force' },
    }) as unknown as ThreadRecord

  it('knows a paper by its identity, its bare arXiv id and its DOI', () => {
    expect(paperKeys(paper('t', 's2:abc', 'arXiv:1706.03762v5'))).toEqual([
      's2:abc',
      'arxiv:1706.03762',
    ])
    expect(paperKeys(paper('t', 'openalex:DOI:10.48550/arXiv.1706.03762'))).toEqual([
      'openalex:DOI:10.48550/arXiv.1706.03762',
      'doi:10.48550/arxiv.1706.03762',
      'arxiv:1706.03762',
    ])
    // A chat and a library source have no paper keys.
    expect(paperKeys({ identity: null })).toEqual([])
    expect(paperKeys({ identity: 'source:book1' })).toEqual([])
  })

  it('stamps the keys on a paper’s tag', () => {
    expect(paperTag(paper('t', 's2:abc', '1706.03762'), 'reader').paperKeys).toEqual([
      's2:abc',
      'arxiv:1706.03762',
    ])
  })

  it('finds its own thread, else another of the same paper, else none', () => {
    const tag = paperTag(paper('old', 's2:abc', '1706.03762'), 'reader')
    const own = { threads: [paper('old', 's2:abc', '1706.03762')] }
    expect(tagThread(own, tag)?.id).toBe('old')
    // Deleted and opened again: a new thread, the same paper.
    const again = { threads: [paper('new', 's2:abc', '1706.03762')] }
    expect(tagThread(again, tag)?.id).toBe('new')
    // Opened again from another provider, known by its arXiv id.
    const elsewhere = { threads: [paper('oa', 'openalex:W123', '1706.03762')] }
    expect(tagThread(elsewhere, tag)?.id).toBe('oa')
    expect(tagThread({ threads: [paper('x', 's2:zzz')] }, tag)).toBeUndefined()
    // A tag from before keys finds only its own thread.
    const { paperKeys: _keys, ...before } = tag
    expect(tagThread(again, before)).toBeUndefined()
  })

  it('reopens a paper by the identity its tag stamped, and nothing else', () => {
    const tag = paperTag(paper('t', 'openalex:W123', '1706.03762'), 'graph')
    expect(tagReopening(tag)).toEqual({ seed: 'W123', provider: 'openalex' })
    expect(tagReopening({ threadId: 'old', title: 'Old', tool: 'graph' })).toBeNull()
    expect(
      tagReopening({ threadId: '', title: 'Book', tool: 'library', sourceId: 'book1' }),
    ).toBeNull()
  })

  it('finds a source’s thread only while the exploration holds it', () => {
    const tag = { threadId: '', title: 'Feynman', tool: 'library' as const, sourceId: 'book1' }
    const held = {
      threads: [{ ...paper('source:book1#x', 'source:book1'), title: 'Feynman' }],
    }
    expect(tagThread(held, tag)?.id).toBe('source:book1#x')
    expect(tagThread({ threads: [] }, tag)).toBeUndefined()
  })
})

describe('what the titler reads (2026-12-24)', () => {
  const record = {
    threads: [
      { id: 'attn', title: 'Attention Is All You Need', identity: 's2:a', data: { chat: [] } },
    ],
  } as unknown as Parameters<typeof titlerTurns>[1]
  const lecture = [
    {
      role: 'user' as const,
      text: 'Give me a lecture on this paper',
      tag: { threadId: 'attn', title: 'Attention', tool: 'reader' as const },
    },
    {
      role: 'assistant' as const,
      text: '',
      beats: [
        { heading: 'Why attention', text: '…', node_ids: [] },
        { heading: 'The transformer', text: '…', node_ids: [] },
      ],
    },
  ]

  it('counts a lecture’s beats as an answer', () => {
    expect(answered(lecture[1])).toBe(true)
    expect(answered({ role: 'assistant', text: '' })).toBe(false)
    expect(answered(lecture[0])).toBe(false)
  })

  it('says a lecture was asked for, what about, and what it covered', () => {
    expect(titlerTurns(lecture, record)).toEqual([
      'The reader asked for a lecture. Asked about: Attention Is All You Need. Give me a lecture on this paper',
      'A lecture, in parts: Why attention; The transformer.',
    ])
    expect(titlerTurns(lecture, record, true)).toHaveLength(1)
    expect(titlerTurns([{ role: 'user', text: 'hello' }], record)).toEqual(['hello'])
  })
})
