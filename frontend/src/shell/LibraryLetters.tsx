/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The rail's Library mark: the 📚 itself and, while a source embeds, small letters and
 * symbols rising out of the books in warm parchment, glowing, and fading
 * away, one after another (Patrick, 2026-12-17; the sibling of Skylab's
 * bubbling beaker and the explorations' sparkling telescope).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { CSSProperties } from 'react'
import { usePresence } from '../ui/usePresence'

/** The letters, where each leaves the books (a 24×24 box over the emoji), and its sideways drift. */
const LETTERS = [
  { glyph: 'a', x: 8, drift: -1.5 },
  { glyph: '∑', x: 14.5, drift: 1.5 },
  { glyph: 'π', x: 11, drift: 0.5 },
  { glyph: 'ƒ', x: 16, drift: -1 },
]

/**
 * Draw the 📚 with its rising letters. The emoji stays untouched (it is the
 * font's drawing); the letters are an SVG laid over it, animated by
 * `shell.css`'s `library-letter-rise`.
 *
 * The letters fade in as work starts and out as it ends (Patrick,
 * 2026-12-29): they stay mounted, still moving, until the fade is done.
 *
 * @param props Component props.
 * @param props.working Whether anything is at work.
 * @returns The icon.
 */
export default function LibraryLetters({ working }: { working: boolean }) {
  const { present, closing, onAnimationEnd } = usePresence(working)
  return (
    <span className="library-letters">
      📚
      {present && (
        <svg
          className={closing ? 'leaving' : undefined}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
          onAnimationEnd={onAnimationEnd}
        >
          {LETTERS.map((letter) => (
            <text
              key={letter.glyph}
              className="library-letter"
              x={letter.x}
              y={9}
              style={{ '--drift': letter.drift } as CSSProperties}
            >
              {letter.glyph}
            </text>
          ))}
        </svg>
      )}
    </span>
  )
}
