// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The house kit's playback (v9.107.0): Play advances on a timer and stops at the end,
 * Play from the end starts over, Step and Reset, and a seek stops it.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { usePlayback } from '../../../src/visuals/house/playback'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('usePlayback', () => {
  it('plays to the end, starts over from there, steps, seeks and resets', () => {
    const { result } = renderHook(() => usePlayback(3, 100))
    act(() => result.current.toggle())
    for (let tick = 0; tick < 5; tick++) act(() => vi.advanceTimersByTime(100))
    expect(result.current.step).toBe(3)
    expect(result.current.playing).toBe(false)

    act(() => result.current.toggle())
    expect(result.current.step).toBe(0)
    expect(result.current.playing).toBe(true)
    act(() => result.current.seek(2))
    expect(result.current).toMatchObject({ step: 2, playing: false })
    act(() => result.current.forward())
    act(() => result.current.forward())
    expect(result.current.step).toBe(3)
    act(() => result.current.reset())
    expect(result.current.step).toBe(0)
  })

  it('can open on the finished picture', () => {
    const { result } = renderHook(() => usePlayback(36, 100, 36))
    expect(result.current.step).toBe(36)
  })
})
