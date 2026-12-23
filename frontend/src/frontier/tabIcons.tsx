/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier card's tab marks, left of each tab's title (Patrick,
 * 2026-12-22); when the card is too narrow for the titles, the marks are
 * all that show. Drawn as the tools' marks are (ui/toolIcons.tsx): a 24
 * box, a 1.6 stroke in the text's colour.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** Props every mark takes. */
interface IconProps {
  /** Its width and height, in pixels. */
  size?: number
}

/** A sparkle: what's new.
 * @param props Component props.
 * @param props.size Its width and height, in pixels.
 * @returns The icon.
 */
export function NewIcon({ size = 16 }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M10 3.5l1.7 5.3 5.3 1.7-5.3 1.7L10 17.5l-1.7-5.3L3 10.5l5.3-1.7Z" />
        <path d="M18 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z" />
      </g>
    </svg>
  )
}

/** A question mark in a circle: what's still open.
 * @param props Component props.
 * @param props.size Its width and height, in pixels.
 * @returns The icon.
 */
export function OpenIcon({ size = 16 }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <circle cx="12" cy="12" r="8.5" />
        <path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6" />
      </g>
      <circle cx="12" cy="16.9" r="1" fill="currentColor" />
    </svg>
  )
}

/** A folded newspaper: in the news.
 * @param props Component props.
 * @param props.size Its width and height, in pixels.
 * @returns The icon.
 */
export function NewsIcon({ size = 16 }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 5h13v12.5A1.5 1.5 0 0 1 17.5 19H5.5A2.5 2.5 0 0 1 3 16.5V9h3" />
        <path d="M6 9v7.5a2.5 2.5 0 0 1-2.5 2.5" />
        <path d="M9.5 8.5h6M9.5 12h6M9.5 15.5h4" />
      </g>
    </svg>
  )
}
