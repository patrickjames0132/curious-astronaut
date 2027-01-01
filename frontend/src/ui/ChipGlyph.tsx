/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Memory's mark (2026-12-31): a computer chip, pins on all four sides, drawn
 * as the house's other glyphs are (`ui/DatabaseGlyph`, `watch/SentinelGlyph`)
 * rather than an emoji — no chip glyph exists in Unicode. Replaced the 💡
 * lightbulb that stood in while the feature was still "What You Know".
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/**
 * Render the chip glyph.
 *
 * @param props Component props.
 * @param props.size Its width and height, in pixels.
 * @returns The icon, drawn in currentColor.
 */
export default function ChipGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} focusable="false" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <rect x="7" y="7" width="10" height="10" rx="1.5" />
        <path d="M9 7V3M15 7V3M9 21v-4M15 21v-4M7 9H3M7 15H3M21 9h-4M21 15h-4" />
      </g>
    </svg>
  )
}
