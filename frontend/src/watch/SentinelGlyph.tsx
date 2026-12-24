/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Sentinel's mark (Nova keeps watch, v10.10.0): a beacon sending out its
 * signal, drawn as the tools' marks are (ui/toolIcons.tsx). While a check
 * runs it transmits (v10.14.0, Patrick): the arcs light in turn, inner then
 * outer, a wave leaving the centre, as the Library's letters rise and
 * Skylab's flask bubbles in the rail (`watch.css`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/**
 * The beacon.
 *
 * @param props Component props.
 * @param props.size Its width and height, in pixels.
 * @param props.transmitting Whether a check runs (its waves pulse out).
 * @returns The icon.
 */
export default function SentinelGlyph({
  size = 18,
  transmitting = false,
}: {
  size?: number
  transmitting?: boolean
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      className={`sentinel-glyph${transmitting ? ' transmitting' : ''}`}
    >
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path className="sentinel-wave" d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7" />
        <path
          className="sentinel-wave sentinel-wave-outer"
          d="M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8"
        />
      </g>
      <circle className="sentinel-core" cx="12" cy="12" r="2.2" fill="currentColor" />
    </svg>
  )
}
