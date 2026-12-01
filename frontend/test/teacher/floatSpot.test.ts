/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The floating chat window opens in the astronaut's place, pinned at his corner
 * nearest the view's own, and is kept a margin inside the view however it is dragged.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { describe, expect, it } from 'vitest'
import { besideLauncher, clampSpot, launcherInWindow, spotStyle } from '../../src/teacher/floatSpot'

// A 1200 × 800 view whose top-left is at (100, 50) on screen, and a 340 × 600 window.
const view = { left: 100, top: 50, width: 1200, height: 800 }
const panel = { width: 340, height: 600 }
const nova = (left: number, top: number) => ({
  left: view.left + left,
  top: view.top + top,
  width: 96,
  height: 96,
})

describe('besideLauncher', () => {
  it('in the corner he starts in, pins the window’s top-right corner to his', () => {
    // He stands 12px from the right and 10px from the top.
    expect(besideLauncher(view, panel, nova(1200 - 12 - 96, 10))).toEqual({ top: 12, right: 12 })
  })

  it('dragged to the bottom left, opens upward and rightward from him', () => {
    const spot = besideLauncher(view, panel, nova(40, 800 - 40 - 96))
    // Its bottom-left corner is his: left edge at 40, bottom edge at 760.
    expect(spot).toEqual({ top: 760 - 600, right: 1200 - 40 - 340 })
  })

  it('mid-left, near the top, opens downward from his top-left corner', () => {
    expect(besideLauncher(view, panel, nova(300, 100))).toEqual({
      top: 100,
      right: 1200 - 300 - 340,
    })
  })

  it('never opens past an edge of the view', () => {
    // So low on the right that his bottom-right pin would push the window past the top.
    const short = { ...view, height: 500 }
    const spot = besideLauncher(short, panel, nova(1100, 300))
    expect(spot.top).toBe(12)
    expect(spot.right).toBeGreaterThanOrEqual(12)
  })
})

describe('clampSpot', () => {
  it('keeps a dragged window a margin inside every edge', () => {
    const size = { width: view.width, height: view.height }
    expect(clampSpot({ top: -50, right: -50 }, size, panel)).toEqual({ top: 12, right: 12 })
    expect(clampSpot({ top: 5000, right: 5000 }, size, panel)).toEqual({
      top: 800 - 600 - 12,
      right: 1200 - 340 - 12,
    })
  })
})

describe('spotStyle', () => {
  it('is nothing for the corner, and a CSS-clamped top/right for a spot', () => {
    expect(spotStyle(null)).toEqual({})
    const style = spotStyle({ top: 40, right: 300 })
    expect(style.top).toBe('clamp(12px, 40px, calc(100% - var(--float-height) - 12px))')
    expect(style.right).toBe('clamp(12px, 300px, calc(100% - var(--panel-width) - 12px))')
  })
})

describe('launcherInWindow', () => {
  it('puts him at the dragged window’s corner nearest the view’s own', () => {
    // Dragged low and left: he takes its bottom-left corner.
    const low = { left: 140, top: 200, width: 340, height: 600 }
    expect(launcherInWindow(view, low, 96)).toEqual({ left: 140, top: 704, width: 96, height: 96 })
    // High and right: its top-right corner.
    const high = { left: 900, top: 70, width: 340, height: 300 }
    expect(launcherInWindow(view, high, 96)).toEqual({ left: 1144, top: 70, width: 96, height: 96 })
  })

  it('round-trips: the window opens again where it was left', () => {
    // Where a drag can leave it: inside the view's 12px margin.
    const left = { left: 140, top: 200, width: 340, height: 600 }
    const nova = launcherInWindow(view, left, 96)
    const spot = besideLauncher(view, panel, nova)
    expect(view.left + view.width - spot.right - panel.width).toBe(left.left)
    expect(view.top + spot.top).toBe(left.top)
  })
})
