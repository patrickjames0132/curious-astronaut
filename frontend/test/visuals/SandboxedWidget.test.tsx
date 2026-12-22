// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The sandbox host (v9.107.0): a sandboxed frame with scripts only, the source sent once
 * the frame is ready, its height and verdict passed on, messages from any other window ignored, and
 * a frame that never answers given up on.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import SandboxedWidget, { VERDICT_MS } from '../../src/visuals/SandboxedWidget'
import { CHANNEL } from '../../src/visuals/frame/protocol'

afterEach(cleanup)

/**
 * Deliver a message as if a window sent it.
 *
 * @param data The message.
 * @param source The sending window.
 */
function deliver(data: object, source: Window | null) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', { data: { channel: CHANNEL, ...data }, source }),
    )
  })
}

describe('SandboxedWidget', () => {
  it('runs in a scripts-only sandbox, sends the source when ready, and passes on what it hears', () => {
    const onShown = vi.fn()
    const onProblems = vi.fn()
    const { container } = render(
      <SandboxedWidget
        source="return {}"
        title="A visual"
        onShown={onShown}
        onProblems={onProblems}
      />,
    )
    const frame = container.querySelector('iframe')!
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts')
    expect(frame.getAttribute('src')).toBe('/visual.html')
    const post = vi.spyOn(frame.contentWindow!, 'postMessage')

    // Another window's word counts for nothing.
    deliver({ type: 'ready' }, window)
    expect(post).not.toHaveBeenCalled()

    deliver({ type: 'ready' }, frame.contentWindow)
    expect(post).toHaveBeenCalledWith(
      { channel: CHANNEL, type: 'render', source: 'return {}', theme: expect.any(String) },
      '*',
    )
    deliver({ type: 'height', height: 640 }, frame.contentWindow)
    expect(frame.style.height).toBe('640px')
    deliver({ type: 'shown' }, frame.contentWindow)
    expect(onShown).toHaveBeenCalledOnce()
    deliver({ type: 'problems', problems: ['It has no title.'] }, frame.contentWindow)
    expect(onProblems).toHaveBeenCalledWith(['It has no title.'])
  })

  it('gives up on a frame that never gives a verdict', () => {
    vi.useFakeTimers()
    try {
      const onProblems = vi.fn()
      const { container } = render(
        <SandboxedWidget source="while (true) {}" title="A visual" onProblems={onProblems} />,
      )
      const frame = container.querySelector('iframe')!
      deliver({ type: 'ready' }, frame.contentWindow)
      act(() => vi.advanceTimersByTime(VERDICT_MS - 1))
      expect(onProblems).not.toHaveBeenCalled()
      act(() => vi.advanceTimersByTime(1))
      expect(onProblems).toHaveBeenCalledWith([
        expect.stringMatching(/didn’t finish drawing within 20 seconds/),
      ])
    } finally {
      vi.useRealTimers()
    }
  })
})
