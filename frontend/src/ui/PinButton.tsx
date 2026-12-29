/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The pin in a panel's top-right corner: hold the open node where it is, or
 * let it go. The paper's detail panel had it first (an icon since
 * v9.73.0); the lesson panel has the same one since v10.37.1, so the two
 * graphs pin alike. Solid and in the accent while pinned, it drops in on each
 * click, replaying by remounting (`key` is the click count).
 *
 * Styled by `.detail-tool` and `.tool-icon-pin` (detail/detail.css).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState } from 'react'

/**
 * Render the pin.
 *
 * @param props Component props.
 * @param props.pinned The node is held where it is.
 * @param props.noun What it calls the node ("paper", "node").
 * @param props.tour The guided tour's name for it.
 * @param props.onToggle Pin or unpin it.
 * @returns The button.
 */
export default function PinButton({
  pinned,
  noun,
  tour,
  onToggle,
}: {
  pinned: boolean
  noun: string
  tour: string
  onToggle: () => void
}) {
  const [plays, setPlays] = useState(0)
  return (
    <button
      type="button"
      className={`detail-tool${pinned ? ' on' : ''}`}
      data-tour={tour}
      aria-label={pinned ? 'Unpin' : 'Pin'}
      aria-pressed={pinned}
      title={
        pinned
          ? `Unpin: let this ${noun} drift with the layout again`
          : `Pin: hold this ${noun} where it is, so the layout leaves it there`
      }
      onClick={() => {
        setPlays((count) => count + 1)
        onToggle()
      }}
    >
      <span
        key={plays}
        className={`tool-icon tool-icon-pin${plays ? ' play' : ''}`}
        aria-hidden="true"
      >
        <svg
          width={14}
          height={14}
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.3}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 1.8h4l-.6 3.6 2.4 2.2H3.2l2.4-2.2z" fill={pinned ? 'currentColor' : 'none'} />
          <path d="M7 7.6v4.6" />
        </svg>
      </span>
    </button>
  )
}
