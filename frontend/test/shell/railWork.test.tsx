// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The rail's working marks fade rather than pop: the telescope's sparkles and
 * the Library's letters stay mounted, marked as leaving, until their fade is
 * done, and work that starts again mid-fade brings them straight back.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import LibraryLetters from '../../src/shell/LibraryLetters'
import TelescopeSparkles from '../../src/shell/TelescopeSparkles'

beforeEach(() => {
  vi.useFakeTimers()
  // Pretend the browser can animate, which jsdom can't.
  Object.defineProperty(Element.prototype, 'getAnimations', {
    value: () => [],
    configurable: true,
  })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete (Element.prototype as { getAnimations?: unknown }).getAnimations
})

it.each([
  ['sparkles', TelescopeSparkles, '🔭'],
  ['letters', LibraryLetters, '📚'],
])('fades the %s out before they go, and back if work resumes', (_name, Mark, emoji) => {
  const { container, rerender } = render(<Mark working={false} />)
  const layer = () => container.querySelector('svg')
  expect(layer()).toBeNull()
  expect(container.textContent).toBe(emoji)

  rerender(<Mark working />)
  expect(layer()?.classList.contains('leaving')).toBe(false)

  rerender(<Mark working={false} />)
  expect(layer()?.classList.contains('leaving')).toBe(true)

  rerender(<Mark working />)
  expect(layer()?.classList.contains('leaving')).toBe(false)

  rerender(<Mark working={false} />)
  act(() => {
    vi.advanceTimersByTime(1000)
  })
  expect(layer()).toBeNull()
  expect(container.textContent).toBe(emoji)
})
