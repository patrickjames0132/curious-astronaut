/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The data-source glyph: a database cylinder, two ellipses and the sides
 * between them. Shared by the rail's data-source picker and the first-run
 * setup's data-providers page, where it sits in the header's corner as Nova
 * sits in the next page's (v9.57.0).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/**
 * Render the database glyph.
 *
 * @param props The glyph's props.
 * @param props.className Optional class, for sizing where it sits; the rail's
 *   `.rail-glyph` sizes it from outside.
 * @returns The inline SVG, drawn in currentColor.
 */
export default function DatabaseGlyph({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" focusable="false" aria-hidden="true">
      <ellipse
        cx="8"
        cy="3.9"
        rx="5.2"
        ry="2.1"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path
        d="M2.8 3.9v8.2c0 1.16 2.33 2.1 5.2 2.1s5.2-.94 5.2-2.1V3.9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path
        d="M2.8 8c0 1.16 2.33 2.1 5.2 2.1s5.2-.94 5.2-2.1"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      />
    </svg>
  )
}
