/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The notebook header's line icons (v9.20.1), drawn like `BroomGlyph` on the
 * 24-unit icon grid in `currentColor`, and checked as rendered images before
 * use. When the notebook is narrow the header shows these alone (its labels
 * drop away, tooltips stay), so each has to read without words:
 * `</>` for a code cell, the Markdown mark (M↓ in a rounded box, from
 * Patrick's reference) for a Markdown cell, and an arrow out of a box for
 * "Open in…".
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { ReactNode } from 'react'

/**
 * The shared frame: a 24-unit line icon in the button's colour.
 *
 * @param props Component props.
 * @param props.children The icon's strokes.
 * @returns The icon.
 */
function LineIcon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </g>
    </svg>
  )
}

/**
 * `</>`: a code cell.
 *
 * @returns The icon.
 */
export function CodeGlyph() {
  return (
    <LineIcon>
      <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14" />
    </LineIcon>
  )
}

/**
 * The Markdown mark, M↓ in a rounded box: a Markdown cell.
 *
 * @returns The icon.
 */
export function MarkdownGlyph() {
  return (
    <LineIcon>
      <rect x="1.5" y="5" width="21" height="14" rx="2.5" />
      <path d="M5.5 15.5v-7l3 3.5 3-3.5v7M17 8.5v7M14.5 13l2.5 2.5 2.5-2.5" />
    </LineIcon>
  )
}

/**
 * An arrow leaving a box: open this somewhere else.
 *
 * @returns The icon.
 */
export function OpenGlyph() {
  return (
    <LineIcon>
      <path d="M14 4h6v6M20 4l-9 9M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
    </LineIcon>
  )
}
