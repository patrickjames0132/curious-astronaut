// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Skylab's header line — busy while following earlier chats to another exploration,
 *   then where you are now, which clears itself; and a trip's scrolled-away mark, its Reader's only.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import {
  ARRIVED_MS,
  setSkylabStatus,
  setSkylabTrip,
  tripScrolledAway,
  useSkylabStatus,
  useSkylabTrip,
} from '../../src/skylab/readerTrip'

afterEach(() => {
  vi.useRealTimers()
  setSkylabStatus(null)
  setSkylabTrip(null)
})

it('keeps a busy line until replaced, and clears where you are now after a while', () => {
  vi.useFakeTimers()
  const { result } = renderHook(() => useSkylabStatus())
  act(() => setSkylabStatus({ text: 'Opening Deep RL…', busy: true }))
  act(() => vi.advanceTimersByTime(ARRIVED_MS * 2))
  expect(result.current?.text).toBe('Opening Deep RL…')
  act(() => setSkylabStatus({ text: 'Now in Deep RL', busy: false }))
  expect(result.current?.busy).toBe(false)
  act(() => vi.advanceTimersByTime(ARRIVED_MS + 1))
  expect(result.current).toBeNull()
})

it('marks the trip scrolled away only for its own Reader', () => {
  const { result } = renderHook(() => useSkylabTrip())
  act(() => setSkylabTrip({ path: 'n.ipynb', exploration: 'e', threadId: 't1' }))
  act(() => tripScrolledAway('t2'))
  expect(result.current?.scrolledAway).toBeUndefined()
  act(() => tripScrolledAway('t1'))
  expect(result.current?.scrolledAway).toBe(true)
})
