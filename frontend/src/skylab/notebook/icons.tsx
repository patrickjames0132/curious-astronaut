/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The notebook header's line icons (v9.20.1), drawn like `BroomGlyph` on the
 * 24-unit icon grid in `currentColor`, and checked as rendered images before
 * use. When the notebook is narrow the header shows these alone (its labels
 * drop away, tooltips stay), so each has to read without words:
 * `</>` for a code cell, the Markdown mark (M↓ in a rounded box, from
 * Patrick's reference) for a Markdown cell, an arrow out of a box for
 * "Open in…", and a circular arrow each way for Undo and Redo (v9.25.0,
 * Patrick: the ↶ ↷ text glyphs read as hooks, not circles; the note's bar
 * uses them too). Restart is an open arc with an outlined stop square in its
 * gap, as PyCharm draws it, so it doesn't pass for Redo beside it (Patrick).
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

/** A circle open at the left, its arrowhead at the top end turning back: Undo. */
const TURN_BACK = 'M5.07 8A8 8 0 1 1 5.07 16M8.83 6.63L5.07 8 4.38 4.06'

/**
 * A circular arrow turning back, anticlockwise: Undo.
 *
 * @returns The icon.
 */
export function UndoGlyph() {
  return (
    <LineIcon>
      <path d={TURN_BACK} />
    </LineIcon>
  )
}

/**
 * The same arrow, mirrored to turn clockwise: Redo.
 *
 * @returns The icon.
 */
export function RedoGlyph() {
  return (
    <LineIcon>
      <path d={TURN_BACK} transform="matrix(-1 0 0 1 24 0)" />
    </LineIcon>
  )
}

/**
 * A clockwise arrow open at its lower right, an outlined stop square in the
 * gap: stop the kernel and start it again (Restart), as PyCharm draws it
 * (Patrick's reference).
 *
 * @returns The icon.
 */
export function RestartGlyph() {
  return (
    <LineIcon>
      <path d="M17.13 6.36A8 8 0 1 0 9.61 19.38M17.26 2.56L17.13 6.36 13.37 5.83" />
      <rect x="15" y="15" width="6.5" height="6.5" rx="1.3" />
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
