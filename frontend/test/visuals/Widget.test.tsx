// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The kit's card: every control shows what it changes, an experiment sets the controls
 * and says what to watch, the stepper steps and plays, and a widget that fails the template shows
 * a notice instead.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import Widget from '../../src/visuals/Widget'
import type { Point, Shape } from '../../src/visuals/types'

// Mafs needs a real layout (it measures its box); the card's own behaviour is
// what's under test, so the plot is a list of its handles, each a button
// that "drags" it one unit right.
vi.mock('../../src/visuals/Plot', () => ({
  default: ({
    shapes,
    onDrag,
  }: {
    shapes: Shape[]
    onDrag: (id: string, point: Point) => void
  }) => (
    <div data-testid="plot">
      {shapes.map((shape, index) =>
        shape.kind === 'handle' ? (
          <button
            key={index}
            type="button"
            onClick={() => onDrag(shape.control, [shape.at[0] + 1, shape.at[1]])}
          >
            {`drag ${shape.control}`}
          </button>
        ) : null,
      )}
    </div>
  ),
}))
import { gradientDescent } from '../../src/visuals/widgets/gradientDescent'
import { linearMap } from '../../src/visuals/widgets/linearMap'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** The readout's text. */
const readout = () => document.querySelector('.vis-readout')!.textContent ?? ''

describe('Widget', () => {
  it('shows the intro, the key, and what every control changes', () => {
    render(<Widget spec={linearMap} />)
    expect(screen.getByRole('heading', { name: linearMap.title })).toBeTruthy()
    expect(screen.getByText(linearMap.intro)).toBeTruthy()
    for (const entry of linearMap.legend) expect(screen.getByText(entry.text)).toBeTruthy()
    for (const control of linearMap.controls)
      expect(screen.getByText(control.explains)).toBeTruthy()
    expect(screen.getAllByText('drag it on the plot')).toHaveLength(3)
  })

  it('sets the controls from an experiment, and says what to watch', () => {
    render(<Widget spec={linearMap} />)
    fireEvent.click(screen.getByRole('button', { name: 'Collapse' }))
    expect(readout()).toMatch(/det A = 0/)
    expect(screen.getByText(/both columns point the same way/)).toBeTruthy()
  })

  it('animates a step, plays to the end, resets, and restarts when a point is dragged', () => {
    vi.useFakeTimers()
    render(<Widget spec={gradientDescent} />)
    expect(readout()).toMatch(/^The slope here/)
    fireEvent.click(screen.getByRole('button', { name: 'Step' }))
    act(() => vi.advanceTimersByTime(1000))
    expect(readout()).toMatch(/^Step 1:/)
    fireEvent.click(screen.getByRole('button', { name: '▶ Play' }))
    // In slices: React renders between them, as it would between frames.
    for (let slice = 0; slice < 25 * 20; slice++) act(() => vi.advanceTimersByTime(40))
    expect(readout()).toMatch(/^Step 25:/)
    expect(screen.getByRole('button', { name: '▶ Play' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(readout()).toMatch(/^The slope here/)
    fireEvent.click(screen.getByRole('button', { name: 'Step' }))
    act(() => vi.advanceTimersByTime(1000))
    fireEvent.click(screen.getByRole('button', { name: 'drag start' }))
    expect(readout()).toMatch(/^The slope here is −5\.00/)
  })

  it('shows a notice, not the widget, when the template isn’t met', () => {
    render(<Widget spec={{ ...linearMap, intro: '' }} />)
    expect(screen.getByText('This visual couldn’t be shown.')).toBeTruthy()
    expect(screen.queryByRole('slider')).toBeNull()
  })
})
