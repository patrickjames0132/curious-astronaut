// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The "Opening …" toasts (`ui/opening`, `ui/OpeningToasts`): an open shows
 * one, in its card's ink, for as long as its work runs, and it goes
 * whether the work lands or fails; several stack; none shows nothing.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import OpeningToasts from '../../src/ui/OpeningToasts'
import { trackOpening } from '../../src/ui/opening'

/** A promise and the hands that settle it. */
function deferred() {
  let resolve: () => void = () => {}
  let reject: (error: Error) => void = () => {}
  const promise = new Promise<void>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

afterEach(cleanup)

describe('OpeningToasts', () => {
  it('shows nothing with nothing opening', () => {
    render(<OpeningToasts />)
    expect(document.querySelector('.opening-toasts')).toBeNull()
  })

  it('shows an open in its ink until it lands', async () => {
    render(<OpeningToasts />)
    const work = deferred()
    act(() => {
      void trackOpening('“Attention Is All You Need”', 'var(--frontier-ink)', work.promise)
    })
    const toast = screen.getByText('Opening “Attention Is All You Need”…').closest('.opening-toast')
    expect((toast as HTMLElement).style.getPropertyValue('--opening-ink')).toBe(
      'var(--frontier-ink)',
    )
    await act(async () => {
      work.resolve()
      await work.promise
    })
    expect(document.querySelector('.opening-toasts')).toBeNull()
  })

  it('stacks several, and takes a failed one away too', async () => {
    render(<OpeningToasts />)
    const first = deferred()
    const second = deferred()
    let failed: Promise<void> = Promise.resolve()
    act(() => {
      failed = trackOpening('the paper', 'var(--accent)', first.promise)
      void trackOpening('Figure 3', 'var(--accent)', second.promise)
    })
    expect(document.querySelectorAll('.opening-toast')).toHaveLength(2)
    await act(async () => {
      first.reject(new Error('not found'))
      await failed.catch(() => {})
    })
    expect(screen.queryByText('Opening the paper…')).toBeNull()
    expect(screen.getByText('Opening Figure 3…')).toBeTruthy()
    await act(async () => {
      second.resolve()
      await second.promise
    })
  })
})
