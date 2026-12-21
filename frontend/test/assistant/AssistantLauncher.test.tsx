// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The floating astronaut (v9.0.0): it opens the assistant, and floats only
 * while the pointer is over it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AssistantLauncher from '../../src/assistant/AssistantLauncher'
import { sendLauncherTo, takeLauncherArrival } from '../../src/assistant/launcherBox'
import { BOB_REST_MS, THINKING_POSES, framePosition } from '../../src/assistant/launcherFrames'

afterEach(cleanup)
beforeEach(() => {
  localStorage.clear()
  // jsdom has no pointer capture; the drag only needs the call to land.
  HTMLElement.prototype.setPointerCapture = () => {}
})

it('opens the assistant on a click', () => {
  const onOpen = vi.fn()
  render(<AssistantLauncher onOpen={onOpen} />)
  fireEvent.click(screen.getByRole('button', { name: 'Open Nova' }))
  expect(onOpen).toHaveBeenCalledOnce()
})

it('shows Nova thinking, a star on his forehead, while an answer is still coming', () => {
  const onOpen = vi.fn()
  const { container, rerender } = render(<AssistantLauncher onOpen={onOpen} thinking />)
  const button = screen.getByRole('button', { name: 'Open Nova (thinking)' })
  // His thinking head, laid over his resting body.
  expect(container.querySelector('.assistant-launcher-thinking img')?.getAttribute('src')).toBe(
    '/nova-thinking.webp',
  )
  expect(container.querySelector('img')?.getAttribute('src')).toBe('/astronaut-still.png')
  expect(container.querySelector('.nova-think-star')).toBeTruthy()
  // Still a way in: a click opens the chat.
  fireEvent.click(button)
  expect(onOpen).toHaveBeenCalledOnce()
  // Done, he's back at rest.
  rerender(<AssistantLauncher onOpen={onOpen} />)
  expect(container.querySelector('img')?.getAttribute('src')).toBe('/astronaut-still.png')
  expect(container.querySelector('.assistant-launcher-thinking')).toBeNull()
  expect(container.querySelector('.nova-think-star')).toBeNull()
})

it('turns and bobs while thinking: the sheet’s body, the thinking head moved to each frame’s pose', () => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] })
  try {
    const { container } = render(<AssistantLauncher onOpen={() => {}} thinking />)
    const button = screen.getByRole('button', { name: 'Open Nova (thinking)' })
    const pose = () => {
      const style = container.querySelector<HTMLElement>('.assistant-launcher-thinking')!.style
      return {
        turn: style.getPropertyValue('--pose-turn'),
        rise: Number(style.getPropertyValue('--pose-y')),
      }
    }
    expect(pose().turn).toBe('0deg')
    fireEvent.pointerEnter(button)
    // Past the turn in, his head is turned to face us, and rises.
    act(() => vi.advanceTimersByTime(1000))
    expect(parseFloat(pose().turn)).toBeGreaterThanOrEqual(THINKING_POSES[13][0])
    expect(pose().rise).toBeLessThan(-30)
    // His body is the sheet's own frame, his thinking head laid over it.
    const body = container.querySelector<HTMLElement>('.assistant-launcher-sprite')
    expect(body?.style.backgroundImage).toContain('astronaut-frames')
    expect(container.querySelector('.assistant-launcher-thinking img')).toBeTruthy()
    // Let go, he finishes and turns back to rest.
    fireEvent.pointerLeave(button)
    act(() => vi.advanceTimersByTime(4000))
    expect(pose()).toEqual({ turn: '0deg', rise: 0 })
  } finally {
    vi.useRealTimers()
  }
})

it('moves while the pointer is over it, comes back to rest after leaving, and stills on a click', () => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] })
  try {
    const { container } = render(<AssistantLauncher onOpen={() => {}} />)
    const button = screen.getByRole('button', { name: 'Open Nova' })
    const still = () => container.querySelector('img')?.getAttribute('src')
    const sprite = () => container.querySelector<HTMLElement>('.assistant-launcher-sprite')
    expect(still()).toBe('/astronaut-still.png')
    fireEvent.pointerEnter(button)
    act(() => vi.advanceTimersByTime(300))
    expect(sprite()?.style.backgroundImage).toContain('/astronaut-frames.webp')
    // Long past the turn in, he is still going.
    act(() => vi.advanceTimersByTime(5000))
    expect(sprite()).not.toBeNull()
    // Hovered, he holds the rest between bobs, then rises again — caught on
    // the rest's first frame, not part way through one.
    const resting = framePosition(62)
    const until = (done: () => boolean) => {
      for (let elapsed = 0; elapsed < 6000 && !done(); elapsed += 16)
        act(() => vi.advanceTimersByTime(16))
    }
    until(() => sprite()?.style.backgroundPosition !== resting)
    until(() => sprite()?.style.backgroundPosition === resting)
    expect(sprite()?.style.backgroundPosition).toBe(resting)
    act(() => vi.advanceTimersByTime(BOB_REST_MS / 2))
    expect(sprite()?.style.backgroundPosition).toBe(resting)
    act(() => vi.advanceTimersByTime(BOB_REST_MS))
    expect(sprite()?.style.backgroundPosition).not.toBe(resting)
    // Let go, he finishes the bob and turns back to rest.
    fireEvent.pointerLeave(button)
    act(() => vi.advanceTimersByTime(3000))
    expect(sprite()).toBeNull()
    expect(still()).toBe('/astronaut-still.png')
    // A click stills him at once.
    fireEvent.pointerEnter(button)
    act(() => vi.advanceTimersByTime(300))
    fireEvent.click(button)
    expect(sprite()).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

/**
 * Render the launcher on a 600×400 canvas, as the view's overlay layer holds it.
 *
 * @param onOpen Told when it opens.
 * @returns The astronaut's button and its wrapper.
 */
function onCanvas(onOpen: () => void = () => {}) {
  const { container } = render(
    <div className="canvas">
      <AssistantLauncher onOpen={onOpen} />
    </div>,
  )
  const canvas = container.querySelector('.canvas') as HTMLElement
  const wrap = container.querySelector('.assistant-launcher-wrap') as HTMLElement
  Object.defineProperty(wrap, 'offsetParent', { get: () => canvas })
  Object.defineProperty(wrap, 'offsetWidth', { get: () => 72 })
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400)
  wrap.getBoundingClientRect = () => new DOMRect(516, 10, 72, 72)
  return { button: screen.getByRole('button', { name: 'Open Nova' }), wrap }
}

it('moves where it is dragged, remembers it, and doesn’t open', () => {
  const onOpen = vi.fn()
  const { button, wrap } = onCanvas(onOpen)
  fireEvent.pointerDown(button, { button: 0, clientX: 550, clientY: 40, pointerId: 1 })
  fireEvent.pointerMove(button, { clientX: 450, clientY: 140, pointerId: 1 })
  fireEvent.pointerUp(button, { pointerId: 1 })
  fireEvent.click(button)
  expect(onOpen).not.toHaveBeenCalled()
  expect(wrap.style.top).toContain('110px')
  expect(wrap.style.right).toContain('112px')
  expect(JSON.parse(localStorage.getItem('ca.launcherSpot') ?? 'null')).toEqual({
    top: 110,
    right: 112,
  })
  // The next click is a click again.
  fireEvent.click(button)
  expect(onOpen).toHaveBeenCalledOnce()
})

it('treats a press that barely moves as a click, and goes home on ↺', () => {
  localStorage.setItem('ca.launcherSpot', JSON.stringify({ top: 200, right: 300 }))
  const onOpen = vi.fn()
  const { button, wrap } = onCanvas(onOpen)
  expect(wrap.style.top).toContain('200px')
  fireEvent.pointerDown(button, { button: 0, clientX: 100, clientY: 100, pointerId: 1 })
  fireEvent.pointerMove(button, { clientX: 102, clientY: 101, pointerId: 1 })
  fireEvent.pointerUp(button, { pointerId: 1 })
  fireEvent.click(button)
  expect(onOpen).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Put Nova back in the corner' }))
  expect(wrap.style.top).toBe('')
  expect(localStorage.getItem('ca.launcherSpot')).toBeNull()
})

it('arrives where the floating chat sent him, and remembers it (v9.15.0)', () => {
  // jsdom lays nothing out: a 1000 × 600 canvas at (100, 50), and him 96px wide.
  const canvas = document.createElement('div')
  canvas.getBoundingClientRect = () =>
    ({ left: 100, top: 50, right: 1100, bottom: 650, width: 1000, height: 600 }) as DOMRect
  const descriptors = {
    offsetParent: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent'),
    offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'),
  }
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get: () => canvas,
  })
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 96 })
  try {
    sendLauncherTo({ left: 300, top: 450, width: 96, height: 96 })
    const { container } = render(<AssistantLauncher onOpen={() => {}} />)
    const wrap = container.querySelector('.assistant-launcher-wrap') as HTMLElement
    // 400px down the canvas, 1100 − 396 = 704px in from its right.
    expect(wrap.style.top).toBe('min(400px, calc(100% - var(--launcher-size)))')
    expect(wrap.style.right).toBe('min(704px, calc(100% - var(--launcher-size)))')
    expect(JSON.parse(localStorage.getItem('ca.launcherSpot') ?? 'null')).toEqual({
      top: 400,
      right: 704,
    })
    // Taken once: the next time he mounts, he stays where he is.
    expect(takeLauncherArrival()).toBeNull()
  } finally {
    for (const [name, descriptor] of Object.entries(descriptors))
      if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor)
  }
})
