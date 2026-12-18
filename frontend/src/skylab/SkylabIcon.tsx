/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Skylab's mark: a beaker with a star rising out of it. One drawing for every
 * way in (the rail, the paper's card, the view's own header), so the three read
 * as one place.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { CSSProperties } from 'react'

/**
 * Draw the beaker. `currentColor` throughout, so each caller tints it (and
 * makes it glow) with its own CSS.
 *
 * **Bubbling** (Patrick, 2026-12-17) is the folded rail's "still working": in
 * place of the two resting bubbles, three rise from the bottom through the
 * liquid and up the neck, drifting in to clear its walls, and fade out of the
 * mouth, one after another (`skylab.css`'s `skylab-bubble-rise`), bright
 * and glowing, while the beaker's own glow breathes on the same beat.
 *
 * @param props Component props.
 * @param props.size Its width and height in pixels.
 * @param props.bubbling Whether the bubbles rise.
 * @returns The icon.
 */
export default function SkylabIcon({
  size = 20,
  bubbling = false,
}: {
  size?: number
  bubbling?: boolean
}) {
  return (
    <svg
      className={`skylab-icon${bubbling ? ' skylab-bubbling' : ''}`}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M9 3.5h6M10 3.5v5.2L5.2 17.6A2 2 0 0 0 7 20.5h10a2 2 0 0 0 1.8-2.9L14 8.7V3.5" />
        <path d="M7.4 14h9.2" strokeLinecap="round" />
      </g>
      <g fill="currentColor">
        {bubbling ? (
          // Each one's sideways drift (in viewBox units) lands it inside the
          // neck, x 10–14, by the time it gets there.
          <>
            <circle
              className="skylab-bubble"
              cx="9.8"
              cy="18.5"
              r="1.1"
              style={{ '--drift': 2 } as CSSProperties}
            />
            <circle
              className="skylab-bubble"
              cx="13.3"
              cy="18.8"
              r="0.9"
              style={{ '--drift': -1 } as CSSProperties}
            />
            <circle
              className="skylab-bubble"
              cx="11.6"
              cy="18.3"
              r="0.75"
              style={{ '--drift': 0.6 } as CSSProperties}
            />
          </>
        ) : (
          <>
            <circle cx="10.5" cy="17" r="1" />
            <circle cx="13.6" cy="15.9" r="0.7" />
          </>
        )}
        <path d="M18.6 2.2l.5 1.2 1.2.5-1.2.5-.5 1.2-.5-1.2-1.2-.5 1.2-.5Z" />
      </g>
    </svg>
  )
}
