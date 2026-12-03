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

/**
 * Draw the beaker. `currentColor` throughout, so each caller tints it (and
 * makes it glow) with its own CSS.
 *
 * @param props Component props.
 * @param props.size Its width and height in pixels.
 * @returns The icon.
 */
export default function SkylabIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      className="skylab-icon"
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
        <circle cx="10.5" cy="17" r="1" />
        <circle cx="13.6" cy="15.9" r="0.7" />
        <path d="M18.6 2.2l.5 1.2 1.2.5-1.2.5-.5 1.2-.5-1.2-1.2-.5 1.2-.5Z" />
      </g>
    </svg>
  )
}
