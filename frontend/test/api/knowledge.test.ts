/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The visuals' client (api/knowledge, v10.1.0): a failure always comes
 * with a reason. The server's own is passed on; a dropped connection, which
 * the browser calls only "Failed to fetch", is said in words; an answer
 * without a reason points at the log; a stop stays a stop. No server.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, expect, it, vi } from 'vitest'
import { VisualDeclinedError, expandPhrase, writeWidget } from '../../src/api/knowledge'

afterEach(() => vi.unstubAllGlobals())

it('always says why a visual could not be had', async () => {
  const fetchStub = vi.fn()
  vi.stubGlobal('fetch', fetchStub)

  fetchStub.mockResolvedValueOnce(
    new Response(JSON.stringify({ error: 'Nova couldn’t draw this: the model took too long.' }), {
      status: 502,
    }),
  )
  await expect(writeWidget({ concept: 'Entropy' })).rejects.toThrow(
    'Nova couldn’t draw this: the model took too long.',
  )

  fetchStub.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  await expect(writeWidget({ concept: 'Entropy' })).rejects.toThrow(
    /connection to the server dropped .* server restarted or stopped/,
  )

  fetchStub.mockResolvedValueOnce(new Response('<html>Internal error</html>', { status: 500 }))
  await expect(writeWidget({ concept: 'Entropy' })).rejects.toThrow(
    /failed without saying why \(HTTP 500\).*curious-astronaut\.log/,
  )

  // A stop is the reader's own doing: it stays an abort.
  const controller = new AbortController()
  controller.abort()
  const stopped = new DOMException('The operation was aborted.', 'AbortError')
  fetchStub.mockRejectedValueOnce(stopped)
  await expect(writeWidget({ concept: 'Entropy' }, controller.signal)).rejects.toBe(stopped)
})

it('passes on a judgement: a declined highlight, a declined visual (v10.4.0)', async () => {
  const fetchStub = vi.fn()
  vi.stubGlobal('fetch', fetchStub)
  fetchStub.mockResolvedValueOnce(
    new Response(JSON.stringify({ child: null, declined: 'A fragment, no idea in it.' })),
  )
  const step = { title: 'Q-learning', kind: 'concept' as const }
  expect(await expandPhrase({ phrase: 'the', item: step, path: [], existing: [] })).toEqual({
    declined: 'A fragment, no idea in it.',
  })
  fetchStub.mockResolvedValueOnce(new Response(JSON.stringify({ child: null })))
  expect(await expandPhrase({ phrase: 'Q-learning', item: step, path: [], existing: [] })).toBe(
    null,
  )

  fetchStub.mockResolvedValueOnce(new Response(JSON.stringify({ declined: 'Nothing to picture.' })))
  const declined = writeWidget({ concept: 'we' })
  await expect(declined).rejects.toBeInstanceOf(VisualDeclinedError)
  await expect(declined).rejects.toThrow('Nothing to picture.')
})
