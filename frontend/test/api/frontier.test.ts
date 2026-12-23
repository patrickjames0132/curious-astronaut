/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier briefing's client (api/frontier): it reads the server's
 * event stream, passing on the summary as it grows and returning the whole,
 * or the error the stream ends on. Real `Response` bodies; no server.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, expect, it, vi } from 'vitest'
import {
  fetchFrontierBriefing,
  fetchFrontierNews,
  fetchFrontierOpen,
  peekFrontierBriefing,
  peekFrontierNews,
  peekFrontierOpen,
  type FrontierQuery,
} from '../../src/api'

const QUERY: FrontierQuery = {
  paper: { id: 'CorpusId:1' },
  provider: 's2',
  since: '2026-11-01',
  until: '2026-12-19',
  related_from: 20,
}

const DONE = { summary: 'Done [1].', sources: { '1': 'CorpusId:2' }, themes: [], read: 1, total: 1 }

/** A streamed answer, as the server sends it.
 * @param frames Each `[event, data]`.
 * @returns The response.
 */
function streamed(frames: [string, unknown][]): Response {
  const body = frames.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  return new Response(body.join(''), { headers: { 'Content-Type': 'text/event-stream' } })
}

afterEach(() => vi.unstubAllGlobals())

it('passes the summary on as it grows and returns the whole', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      streamed([
        ['summary', { text: 'Do' }],
        ['summary', { text: 'Done' }],
        ['done', DONE],
      ]),
    ),
  )
  const seen: string[] = []
  const found = await fetchFrontierBriefing(QUERY, false, (text) => seen.push(text))
  expect(seen).toEqual(['Do', 'Done'])
  expect(found).toEqual(DONE)
})

it('throws the message a stream ends on, or a refusal before it starts', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      streamed([
        ['summary', { text: 'Half' }],
        ['error', { message: 'Model down.' }],
      ]),
    ),
  )
  await expect(fetchFrontierBriefing(QUERY)).rejects.toThrow('Model down.')
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ error: 'Set up a model.' }), { status: 503 })),
  )
  await expect(fetchFrontierBriefing(QUERY)).rejects.toThrow('Set up a model.')
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => streamed([['summary', { text: 'Cut' }]])),
  )
  await expect(fetchFrontierBriefing(QUERY)).rejects.toThrow(/stopped before it was finished/)
})

it('peeks for a kept briefing: it or null, never an error', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => streamed([['done', DONE]])),
  )
  expect(await peekFrontierBriefing(QUERY)).toEqual(DONE)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => streamed([])),
  )
  expect(await peekFrontierBriefing(QUERY)).toBeNull()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 503 })),
  )
  expect(await peekFrontierBriefing(QUERY)).toBeNull()
})

it('reads open questions: progress as each paper comes, then the answer', async () => {
  const open = { questions: [], read: 0, tried: 1, arxiv: 1, total: 3 }
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      streamed([
        ['progress', { read: 0, total: 1 }],
        ['progress', { read: 1, total: 1 }],
        ['done', open],
      ]),
    ),
  )
  const seen: number[] = []
  expect(await fetchFrontierOpen(QUERY, false, (progress) => seen.push(progress.read))).toEqual(
    open,
  )
  expect(seen).toEqual([0, 1])
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => streamed([['error', { message: 'arXiv down.' }]])),
  )
  await expect(fetchFrontierOpen(QUERY)).rejects.toThrow('arXiv down.')
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => streamed([])),
  )
  expect(await peekFrontierOpen(QUERY)).toBeNull()
})

it('finds the news in one JSON request, says why it failed, and peeks quietly', async () => {
  const NEWS = { items: [], themes: ['Offline RL'], searches: 4 }
  const fetcher = vi.fn(async () => Response.json(NEWS))
  vi.stubGlobal('fetch', fetcher)
  expect(await fetchFrontierNews(QUERY, true)).toEqual(NEWS)
  const sent = JSON.parse(
    (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
  )
  expect(sent).toMatchObject({ fresh: true, since: '2026-11-01' })
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ error: 'No web search here.' }, { status: 503 })),
  )
  await expect(fetchFrontierNews(QUERY)).rejects.toThrow('No web search here.')
  expect(await peekFrontierNews(QUERY)).toBeNull()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(null)),
  )
  expect(await peekFrontierNews(QUERY)).toBeNull()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(NEWS)),
  )
  expect(await peekFrontierNews(QUERY)).toEqual(NEWS)
})
