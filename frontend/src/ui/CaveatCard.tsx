/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A yellow warning card with a close, for a view's bottom-right corner:
 * Frontier's caveats (v10.5.0), and the Knowledge Graph's warning that a
 * whole contents will have its lessons written (v10.38.0). Stack them in a
 * `.caveat-cards` element inside the view.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { ReactNode } from 'react'
import './caveatCard.css'

/**
 * A caveat's mark: a warning triangle, in the warning ink.
 *
 * @returns The icon.
 */
function WarningIcon() {
  return (
    <svg
      className="caveat-card-icon"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  )
}

/**
 * One warning card.
 *
 * @param props Component props.
 * @param props.children What it warns of.
 * @param props.onClose Close it.
 * @param props.closeTitle The close's tooltip: how long it stays closed.
 * @returns The card.
 */
export default function CaveatCard({
  children,
  onClose,
  closeTitle,
}: {
  children: ReactNode
  onClose: () => void
  closeTitle: string
}) {
  return (
    <p className="caveat-card" role="note">
      <WarningIcon />
      <span className="caveat-card-text">{children}</span>
      <button
        type="button"
        className="caveat-card-close"
        onClick={onClose}
        aria-label="Close this note"
        title={closeTitle}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path
            d="M2.5 2.5l7 7M9.5 2.5l-7 7"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </p>
  )
}
