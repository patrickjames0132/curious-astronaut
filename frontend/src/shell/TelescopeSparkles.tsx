/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The folded rail's explorations mark while an answer is still coming: the 🔭
 * itself, with three gold sparkles about it that fade in out of nothing,
 * twinkle and glow, and fade away again, one after another (Patrick,
 * 2026-12-17, in place of a spinner; the sibling of Skylab's bubbling beaker).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** A four-point star centred on the origin, its arms `1` long: scaled per sparkle. */
const STAR = 'M0 -1Q0.16 -0.16 1 0Q0.16 0.16 0 1Q-0.16 0.16 -1 0Q-0.16 -0.16 0 -1Z'

/** Where each sparkle sits round the emoji (a 24×24 box over it) and how big. */
const SPARKLES = [
  { x: 18.2, y: 6, size: 3.2 },
  { x: 3.6, y: 13.2, size: 2.4 },
  { x: 20.6, y: 17.4, size: 2.6 },
]

/**
 * Draw the 🔭 with its sparkles. The emoji stays untouched (an emoji is the
 * font's drawing, with nothing of ours to animate); the sparkles are an SVG
 * laid over it, a little larger, animated by `shell.css`'s `telescope-sparkle`.
 *
 * @returns The icon.
 */
export default function TelescopeSparkles() {
  return (
    <span className="telescope-sparkles">
      🔭
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        {SPARKLES.map((sparkle) => (
          <g
            key={`${sparkle.x},${sparkle.y}`}
            transform={`translate(${sparkle.x} ${sparkle.y}) scale(${sparkle.size})`}
          >
            <path className="telescope-sparkle" d={STAR} />
          </g>
        ))}
      </svg>
    </span>
  )
}
