// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Pacing an answer that arrives in one burst (v10.41.1): it comes out
 * at a readable pace, in whole words, and nothing that was already there replays.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  closeMarkup,
  REVEAL_MS,
  useReveal,
  wholeWords,
} from '../../../src/teacher/transcript/useReveal'

const ANSWER = 'Q-learning learns the value of each action, one step at a time. '.repeat(40).trim()

interface Props {
  text: string
  live: boolean
  identity?: number
}

/**
 * Mount the hook.
 *
 * @param initialProps What it starts with.
 * @returns The rendered hook.
 */
function mount(initialProps: Props) {
  return renderHook(({ text, live, identity = 1 }: Props) => useReveal(text, live, identity), {
    initialProps,
  })
}

/**
 * Let time pass.
 *
 * @param ms How long.
 */
function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  // jsdom has no animation engine, and without one nothing is paced.
  Element.prototype.getAnimations = () => []
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete (Element.prototype as Partial<Element>).getAnimations
})

describe('useReveal', () => {
  it('brings a burst out over a few seconds, even once the answer has ended', () => {
    const { result, rerender } = mount({ text: '', live: true })
    // The text and the end of the stream land in one render, as Opus's do.
    rerender({ text: ANSWER, live: false })
    expect(result.current).toEqual({ shown: '', revealing: true, fading: true })
    wait(REVEAL_MS / 2)
    const half = result.current.shown
    expect(half.length).toBeGreaterThan(ANSWER.length * 0.3)
    expect(half.length).toBeLessThan(ANSWER.length * 0.7)
    expect(ANSWER.startsWith(half)).toBe(true)
    wait(REVEAL_MS)
    expect(result.current).toMatchObject({ shown: ANSWER, revealing: false, fading: true })
    // The last words finish their fade, then the spans go.
    wait(800)
    expect(result.current.fading).toBe(false)
  })

  it('keeps up with an answer that streams steadily', () => {
    const { result, rerender } = mount({ text: '', live: true })
    for (let end = 25; end <= 1500; end += 25) {
      rerender({ text: ANSWER.slice(0, end), live: true })
      wait(50)
      expect(end - result.current.shown.length).toBeLessThan(80)
    }
  })

  it('shows a finished answer whole at once', () => {
    const { result } = mount({ text: ANSWER, live: false })
    expect(result.current).toEqual({ shown: ANSWER, revealing: false, fading: false })
  })

  it('does not replay another chat’s answer drawn in its place', () => {
    const { result, rerender } = mount({ text: '', live: true })
    rerender({ text: ANSWER, live: false, identity: 2 })
    expect(result.current).toMatchObject({ shown: ANSWER, revealing: false })
  })

  it('does not fade in a finished text opened as another is settling', () => {
    const { result, rerender } = mount({ text: '', live: true })
    rerender({ text: 'Short one.', live: false })
    wait(100)
    expect(result.current).toMatchObject({ revealing: false, fading: true })
    rerender({ text: ANSWER, live: false, identity: 2 })
    expect(result.current).toEqual({ shown: ANSWER, revealing: false, fading: false })
  })

  it('shows everything as it arrives where nothing can animate', () => {
    delete (Element.prototype as Partial<Element>).getAnimations
    const { result, rerender } = mount({ text: '', live: true })
    rerender({ text: 'Half a wor', live: true })
    expect(result.current).toEqual({ shown: 'Half a wor', revealing: false, fading: false })
  })
})

describe('wholeWords', () => {
  it('holds back a word it would break, but not text without spaces', () => {
    expect(wholeWords('one two three', 6)).toBe('one ')
    expect(wholeWords('one two three', 7)).toBe('one two')
    expect(wholeWords('学'.repeat(100), 60)).toHaveLength(60)
  })
})

describe('closeMarkup', () => {
  it('draws an open quote or bold as what it will be', () => {
    expect(closeMarkup('They say ⟦we find ')).toBe('They say ⟦we find⟧')
    expect(closeMarkup('The **value func')).toBe('The **value func**')
    expect(closeMarkup('**It says ⟦we')).toBe('**It says ⟦we⟧**')
  })

  it('holds back one with no words yet, and an unfinished citation', () => {
    expect(closeMarkup('They say ⟦')).toBe('They say ')
    expect(closeMarkup('The **')).toBe('The ')
    expect(closeMarkup('As shown [S2, ')).toBe('As shown ')
  })

  it('holds back a heading or a figure marker until it is whole', () => {
    expect(closeMarkup('Done.\n\n### How it')).toBe('Done.\n')
    expect(closeMarkup('Done.\n\n<<FIG ')).toBe('Done.\n\n')
    const whole = 'Done.\n\n### How it fits in\n\n<<FIG 1>>\n\nIt'
    expect(closeMarkup(whole)).toBe(whole)
  })

  it('leaves finished markup and code alone', () => {
    const done = 'A **bold** ⟦quote⟧ with `2 ** 3` [1].'
    expect(closeMarkup(done)).toBe(done)
    const code = '```python\nsquare = side ** 2\nrow = grid[0, '
    expect(closeMarkup(code)).toBe(code)
  })
})
