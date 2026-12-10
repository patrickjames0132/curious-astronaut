/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The notebook bar's "Saved" ending where its buttons end once the bar
 * wraps (v9.41.0), and left at the bar's edge while it shares their line.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { expect, it } from 'vitest'
import { statusInset } from '../../../src/skylab/notebook/statusUnderActions'

/**
 * A box, as `getBoundingClientRect` gives one.
 *
 * @param left Its left edge.
 * @param top Its top edge.
 * @param width Its width.
 * @param height Its height.
 * @returns The box.
 */
function box(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  }
}

// Two wrapped rows of buttons, the farthest reaching 300px.
const BUTTONS = [box(10, 40, 80, 26), box(100, 40, 200, 26), box(10, 72, 150, 26)]

it('stands a status on its own line in to the buttons’ right end', () => {
  expect(statusInset(box(400, 110, 50, 16), BUTTONS)).toBe(150)
})

it('leaves a status on the buttons’ line at the bar’s edge', () => {
  expect(statusInset(box(400, 76, 50, 16), BUTTONS)).toBe(0)
})

it('never pushes a status out past its edge', () => {
  expect(statusInset(box(200, 110, 50, 16), BUTTONS)).toBe(0)
  expect(statusInset(box(200, 110, 50, 16), [])).toBe(0)
})
