/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The tools' marks, wherever a button opens a tool: the card home's tool
 * cards and, since v9.106.0, the Criticisms and Frontier quote lines' Show
 * in Citation Graph and Open in Reader buttons, so a button wears the
 * mark of the tool it opens.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** A small node-and-edge mark: the citation graph.
 * @param props Component props.
 * @param props.size Its width and height, in pixels.
 * @returns The icon.
 */
export function GraphIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M7 7l10 3M7 7l3 10M17 10l-7 7" />
      </g>
      <g fill="currentColor">
        <circle cx="7" cy="7" r="2.6" />
        <circle cx="17" cy="10" r="2.2" />
        <circle cx="10" cy="17" r="2.2" />
      </g>
    </svg>
  )
}

/** An open book: the paper itself.
 * @param props Component props.
 * @param props.size Its width and height, in pixels.
 * @returns The icon.
 */
export function BookIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M12 6.5C10 5 7 4.6 4 5v13c3-.4 6 0 8 1.5 2-1.5 5-1.9 8-1.5V5c-3-.4-6 0-8 1.5Z" />
        <path d="M12 6.5v13" />
      </g>
    </svg>
  )
}
