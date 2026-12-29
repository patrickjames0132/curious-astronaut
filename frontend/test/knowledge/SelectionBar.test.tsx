// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The selection bar folds to its icons when it doesn't fit its row, and
 * unfolds when it does again (v9.78.0). jsdom lays nothing out, so the
 * widths it measures are stubbed: 600px laid out in full, 200 folded.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import SelectionBar, { type SelectionBarProps } from '../../src/knowledge/SelectionBar'

/** The row's width, which each test sets. */
let room = 0

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.classList.contains('compact') ? 200 : 600
  })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => room)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/**
 * The bar's props, with spies for its calls.
 *
 * @param width The canvas width.
 * @returns The props.
 */
function props(width: number): SelectionBarProps {
  return {
    count: 3,
    allKnown: false,
    onKnown: vi.fn(),
    canSynthesize: true,
    synthesizing: false,
    redundantNote: null,
    onSynthesize: vi.fn(),
    synthesisError: null,
    writingCount: 2,
    onStop: vi.fn(),
    rewriteCount: 2,
    onRewrite: vi.fn(),
    hideCount: 3,
    onHide: vi.fn(),
    onClear: vi.fn(),
    width,
  }
}

it('shows its words when it fits its row', () => {
  room = 800
  render(<SelectionBar {...props(828)} />)
  expect(screen.getByText('3 selected')).toBeTruthy()
  expect(screen.getByText('✓ I know these')).toBeTruthy()
  expect(screen.getByRole('toolbar').classList.contains('compact')).toBe(false)
})

it('folds to its icons when it does not, named all the same, and unfolds with room', () => {
  room = 400
  const bar = props(428)
  const { rerender } = render(<SelectionBar {...bar} />)
  expect(screen.getByRole('toolbar').classList.contains('compact')).toBe(true)
  expect(screen.getByText('3')).toBeTruthy()
  expect(screen.queryByText('✓ I know these')).toBeNull()
  // Folded, each is still named, for a tooltip and a screen reader.
  fireEvent.click(screen.getByRole('button', { name: '✓ I know these' }))
  fireEvent.click(screen.getByRole('button', { name: 'Rewrite, 2 of 3' }))
  fireEvent.click(screen.getByRole('button', { name: 'Stop, 2 of 3' }))
  fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
  expect(bar.onKnown).toHaveBeenCalled()
  expect(bar.onRewrite).toHaveBeenCalled()
  expect(bar.onStop).toHaveBeenCalled()
  expect(bar.onHide).toHaveBeenCalled()

  room = 800
  rerender(<SelectionBar {...bar} width={828} />)
  expect(screen.getByRole('toolbar').classList.contains('compact')).toBe(false)
  expect(screen.getByText('3 selected')).toBeTruthy()
})

it('offers Rewrite while any picked lesson isn’t being written (v9.83.0)', () => {
  room = 800
  const { rerender } = render(<SelectionBar {...props(828)} rewriteCount={1} />)
  expect(screen.getByRole('button', { name: 'Rewrite, 1 of 3' })).toBeTruthy()
  rerender(<SelectionBar {...props(828)} rewriteCount={0} />)
  expect(screen.queryByRole('button', { name: /^Rewrite/ })).toBeNull()
})

it('offers Unpin only with a pinned node picked (v10.37.0)', () => {
  room = 800
  const onUnpin = vi.fn()
  const { rerender } = render(<SelectionBar {...props(828)} />)
  expect(screen.queryByRole('button', { name: /^Unpin/ })).toBeNull()
  rerender(<SelectionBar {...props(828)} unpinCount={2} onUnpin={onUnpin} />)
  fireEvent.click(screen.getByRole('button', { name: 'Unpin, 2 of 3' }))
  expect(onUnpin).toHaveBeenCalledTimes(1)
})

it('badges a pill with how many it acts on, only when fewer than the selection (v9.83.0)', () => {
  room = 800
  const { container, rerender } = render(
    <SelectionBar
      {...props(828)}
      knownCount={2}
      synthesisCount={3}
      rewriteCount={3}
      writingCount={1}
      hideCount={2}
    />,
  )
  const badges = () =>
    [...container.querySelectorAll('.knowledge-selection-badge')].map((badge) => [
      badge.closest('button')?.getAttribute('aria-label'),
      badge.textContent,
    ])
  // Never the count in the words: ✓ I know these checks off the 2 not yet
  // known, Stop the 1 writing, Hide all but the paper; Synthesize and
  // Rewrite act on all 3, and carry none.
  expect(screen.getByText('✓ I know these')).toBeTruthy()
  expect(screen.queryByText(/Rewrite \d|Stop \d/)).toBeNull()
  expect(badges()).toEqual([
    ['✓ I know these, 2 of 3', '2'],
    ['Stop, 1 of 3', '1'],
    ['Hide, 2 of 3', '2'],
  ])
  // Every one known: the action takes them all back, unbadged.
  rerender(<SelectionBar {...props(828)} allKnown knownCount={3} writingCount={0} />)
  expect(screen.getByRole('button', { name: 'Not known' })).toBeTruthy()
})
