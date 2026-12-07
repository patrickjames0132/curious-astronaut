/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The PDF view's zoom steps (v8.44.0), shared by the Reader and, since
 * v9.31.0, the library's viewer (`library/SourceViewer`): − and + step
 * around fitting the pane's width.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** The PDF view's zoom steps, as multiples of fitting the pane's width. */
export const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]

/**
 * The next zoom step in or out from a zoom.
 *
 * @param zoom The zoom now.
 * @param direction 1 to zoom in, -1 to zoom out.
 * @returns The next step that way, or the last one when there's none.
 */
export function zoomStep(zoom: number, direction: 1 | -1): number {
  const steps = direction > 0 ? ZOOMS : [...ZOOMS].reverse()
  return (
    steps.find((step) => (direction > 0 ? step > zoom : step < zoom)) ?? steps[steps.length - 1]
  )
}
