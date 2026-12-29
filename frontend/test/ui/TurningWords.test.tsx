// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Status words taking turns in one place (`ui/TurningWords`).
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import TurningWords, { CYCLE_MS, LEAVE_MS } from '../../src/ui/TurningWords'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/**
 * Some words, each its own id.
 * @param words The words.
 * @returns The element.
 */
const turning = (...words: string[]) => (
  <TurningWords words={words.map((word) => ({ id: word, word, ink: '--accent' }))} />
)

/**
 * Let time pass.
 * @param ms How long.
 */
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

/**
 * The word on show, not the one fading out.
 * @returns Its element.
 */
const shown = () => document.querySelector<HTMLElement>('.turning-word.is-entering')

/**
 * The word fading out, if one is.
 * @returns Its element.
 */
const leaving = () => document.querySelector<HTMLElement>('.turning-word.is-leaving')

it('shows nothing for no words, and holds one still', () => {
  const { container, rerender } = render(turning())
  expect(container.innerHTML).toBe('')
  rerender(turning('Teaching'))
  pass(CYCLE_MS * 3)
  expect(shown()?.textContent).toBe('Teaching')
  expect(leaving()).toBeNull()
})

it('takes turns in order, each word in its own colour', () => {
  render(turning('Teaching', 'Reviewing', 'Looking'))
  expect(shown()?.style.getPropertyValue('--word-ink')).toBe('var(--accent)')
  const words = [shown()?.textContent]
  for (let turn = 0; turn < 3; turn++) {
    pass(CYCLE_MS)
    words.push(shown()?.textContent)
  }
  expect(words).toEqual(['Teaching', 'Reviewing', 'Looking', 'Teaching'])
})

it('fades out the very word that was on show while the next comes in, then drops it', () => {
  render(turning('Teaching', 'Reviewing'))
  const before = shown()
  pass(CYCLE_MS)
  // The same element, or its fade would start from a fresh copy.
  expect(leaving()).toBe(before)
  expect(shown()?.textContent).toBe('Reviewing')
  pass(LEAVE_MS)
  expect(leaving()).toBeNull()
})

it('keeps its word when other work starts, and fades it when its own ends', () => {
  const { rerender } = render(turning('Looking'))
  rerender(turning('Teaching', 'Looking'))
  expect(shown()?.textContent).toBe('Looking')
  rerender(turning('Teaching'))
  expect(shown()?.textContent).toBe('Teaching')
  expect(leaving()?.textContent).toBe('Looking')
})
