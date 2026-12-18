/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Ease a wrapping row into its new shape instead of letting it jump
 * (Patrick, 2026-12-18: the graphs' legends). A `flex-wrap` row squeezed by
 * its neighbours (the find bar opening, a panel docking, the window
 * narrowing) drops an entry onto a second line in one frame, and its box
 * grows a line taller at once. That's a layout change, which CSS can't
 * transition, so this is a FLIP: a `ResizeObserver` notices the row's box
 * change, each entry whose place in the row moved is played from where it
 * was to where it is now, and the box's height eases between the two. Only
 * transforms and the height are animated; the layout itself is real.
 *
 * Entries are measured with `offsetLeft`/`offsetTop`, which no transform
 * touches, so a measurement taken mid-glide reads the resting layout. That
 * needs the row to be the entries' offset parent (`position: relative`) and
 * its lines packed to the top (`align-content: flex-start`), or a height
 * played between two values would spread the lines and read as more
 * movement. An entry that wasn't there before (the Expanded swatch arriving)
 * has nothing to glide from and just appears.
 *
 * Reduced motion, or no animation engine (jsdom), snaps as before.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useLayoutEffect, type RefObject } from 'react'

/** How long a reflow eases: `--motion-morph`, the app's change of shape. */
const GLIDE_MS = 240

/** `--ease-rise`, the app's settle into place. */
const GLIDE_EASING = 'cubic-bezier(0.22, 0.61, 0.36, 1)'

/** An entry's resting place in the row. */
interface Place {
  left: number
  top: number
}

/**
 * Ease a wrapping row's entries and height when it reflows.
 *
 * @param ref The row (`position: relative`, `align-content: flex-start`).
 */
export function useSmoothWrap(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const row = ref.current
    if (!row || typeof ResizeObserver === 'undefined' || typeof row.animate !== 'function') return
    /**
     * Where every entry rests now.
     *
     * @returns Each entry's place.
     */
    const measure = () => {
      const now = new Map<Element, Place>()
      for (const entry of row.children) {
        if (entry instanceof HTMLElement)
          now.set(entry, { left: entry.offsetLeft, top: entry.offsetTop })
      }
      return now
    }
    let places = measure()
    let heightGlide: Animation | null = null

    const reflowed = () => {
      const before = places
      places = measure()
      // Narrowed or widened within its lines, or the height gliding: nothing
      // wrapped, so nothing moves.
      const moved = [...places].filter(([entry, place]) => {
        const was = before.get(entry)
        return !!was && (was.left !== place.left || was.top !== place.top)
      })
      if (!moved.length) return
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      for (const [entry, place] of moved) {
        const was = before.get(entry)!
        entry.animate(
          [
            { transform: `translate(${was.left - place.left}px, ${was.top - place.top}px)` },
            { transform: 'translate(0, 0)' },
          ],
          { duration: GLIDE_MS, easing: GLIDE_EASING },
        )
      }
      // From wherever the box shows now (mid-glide, its played height) to
      // where it rests, read with any glide let go.
      const shown = row.offsetHeight
      heightGlide?.cancel()
      const resting = row.offsetHeight
      if (Math.abs(shown - resting) < 1) return
      const glide = row.animate(
        [
          { height: `${shown}px`, overflow: 'hidden' },
          { height: `${resting}px`, overflow: 'hidden' },
        ],
        { duration: GLIDE_MS, easing: GLIDE_EASING },
      )
      heightGlide = glide
      glide.onfinish = () => {
        if (heightGlide === glide) heightGlide = null
      }
    }
    const observer = new ResizeObserver(reflowed)
    observer.observe(row)
    return () => {
      observer.disconnect()
      heightGlide?.cancel()
    }
  }, [ref])
}
