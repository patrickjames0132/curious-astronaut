/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * `fetch` that says why it failed (api/fetch, v10.2.0): a dropped
 * connection, before an answer or in the middle of a stream, is said in
 * words rather than as the browser's "Failed to fetch"; a stop stays an
 * abort; an error answer without a reason points at the log. No server.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, expect, it, vi } from 'vitest'
import { DROPPED, noReason, request } from '../../src/api/fetch'
import { readSSE } from '../../src/api/sse'

afterEach(() => vi.unstubAllGlobals())

it('says a dropped connection in words, and leaves a stop a stop', async () => {
  const fetchStub = vi.fn()
  vi.stubGlobal('fetch', fetchStub)
  fetchStub.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  await expect(request('/api/anything')).rejects.toThrow(DROPPED)

  const controller = new AbortController()
  controller.abort()
  const stopped = new DOMException('The operation was aborted.', 'AbortError')
  fetchStub.mockRejectedValueOnce(stopped)
  await expect(request('/api/anything', { signal: controller.signal })).rejects.toBe(stopped)

  const answer = new Response('{}')
  fetchStub.mockResolvedValueOnce(answer)
  expect(await request('/api/anything')).toBe(answer)
})

it('says a stream cut off mid-answer, and an error answer without a reason', async () => {
  let sent = false
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (!sent) {
        sent = true
        controller.enqueue(new TextEncoder().encode('event: text\ndata: {"text":"Half"}\n\n'))
      } else controller.error(new TypeError('network error'))
    },
  })
  const seen: unknown[] = []
  await expect(readSSE(new Response(body), (_event, data) => seen.push(data))).rejects.toThrow(
    DROPPED,
  )
  expect(seen).toEqual([{ text: 'Half' }])

  await expect(readSSE(new Response('oops', { status: 500 }), () => {})).rejects.toThrow(
    noReason(500),
  )
})
