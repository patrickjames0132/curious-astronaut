/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Memory's client (api/known, 2026-12-30; named "What You Know" until
 * 2026-12-31): each call reaches its endpoint with the right method and
 * body, and a server error carries its message through.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, expect, it, vi } from 'vitest'
import {
  addKnownItem,
  fetchKnownItems,
  removeKnownItem,
  syncCourseKnown,
} from '../../src/api/known'

afterEach(() => vi.unstubAllGlobals())

it('lists the shared knowledge base', async () => {
  const fetchStub = vi.fn()
  vi.stubGlobal('fetch', fetchStub)
  fetchStub.mockResolvedValueOnce(new Response(JSON.stringify({ items: [], courses: 0 })))
  expect(await fetchKnownItems()).toEqual({ items: [], courses: 0 })
  expect(fetchStub).toHaveBeenCalledWith('/api/known', expect.objectContaining({ method: 'GET' }))
})

it('syncs a course\u2019s check-offs with a PUT keyed on its id', async () => {
  const fetchStub = vi.fn()
  vi.stubGlobal('fetch', fetchStub)
  fetchStub.mockResolvedValueOnce(new Response(JSON.stringify({ items: [], courses: 1 })))
  await syncCourseKnown('thread1', 'Attention', [{ id: 'n1', title: 'Self-attention' }])
  const [url, init] = fetchStub.mock.calls[0]
  expect(url).toBe('/api/known/course/thread1')
  expect(init.method).toBe('PUT')
  expect(JSON.parse(init.body)).toEqual({
    course_title: 'Attention',
    items: [{ id: 'n1', title: 'Self-attention' }],
  })
})

it('adds and removes an item, and passes on the server\u2019s error', async () => {
  const fetchStub = vi.fn()
  vi.stubGlobal('fetch', fetchStub)
  fetchStub.mockResolvedValueOnce(
    new Response(JSON.stringify({ id: '1', title: 'Linear algebra', kind: 'manual' })),
  )
  const item = await addKnownItem('Linear algebra')
  expect(item.kind).toBe('manual')

  fetchStub.mockResolvedValueOnce(new Response(null, { status: 204 }))
  await removeKnownItem('1')
  expect(fetchStub).toHaveBeenLastCalledWith(
    '/api/known/1',
    expect.objectContaining({ method: 'DELETE' }),
  )

  fetchStub.mockResolvedValueOnce(
    new Response(JSON.stringify({ error: 'No such item.' }), {
      status: 404,
    }),
  )
  await expect(removeKnownItem('nope')).rejects.toThrow('No such item.')
})
