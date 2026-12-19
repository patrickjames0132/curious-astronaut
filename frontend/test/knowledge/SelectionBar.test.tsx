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
    canHide: true,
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
  fireEvent.click(screen.getByRole('button', { name: 'Stop 2' }))
  fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
  expect(bar.onKnown).toHaveBeenCalled()
  expect(bar.onStop).toHaveBeenCalled()
  expect(bar.onHide).toHaveBeenCalled()

  room = 800
  rerender(<SelectionBar {...bar} width={828} />)
  expect(screen.getByRole('toolbar').classList.contains('compact')).toBe(false)
  expect(screen.getByText('3 selected')).toBeTruthy()
})
