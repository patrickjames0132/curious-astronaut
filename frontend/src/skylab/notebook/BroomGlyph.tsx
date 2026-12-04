/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A broom: clearing a notebook cell's output. The second attempt (v9.20.0,
 * from Patrick's reference). The first, freehand on a 16-unit grid, read
 * oddly and was swapped for the 🧹 emoji. This one is drawn upright on the
 * 24-unit grid line icons use (handle, binding, a fanned head with two
 * bristle strands) and turned 45° so the handle runs top-right, as in the
 * reference. It's in `currentColor`, so it takes its button's colour.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/**
 * Draw the broom.
 *
 * @returns The icon.
 */
export default function BroomGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g
        transform="translate(12 12) scale(0.92) translate(-12 -12) rotate(45 12 12)"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 1.5v9.5" />
        <path d="M10 11h4a1 1 0 0 1 1 1v1.5H9V12a1 1 0 0 1 1-1z" />
        <path d="M9 13.5h6l2.2 6.8H6.8z" />
        <path d="M11 16.2l-.5 4.1M13 16.2l.5 4.1" />
      </g>
    </svg>
  )
}
